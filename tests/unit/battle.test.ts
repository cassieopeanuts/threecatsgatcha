import { describe, expect, it } from 'vitest';
import {
  BIOME_ENCOUNTERS,
  getBiomeEncounter,
} from '../../src/battle/catalog.ts';
import {
  createBattleState,
  executeBattleSkill,
  getActorById,
  getLivingActors,
  getValidTargetsForSkill,
  stepEnemyTurn,
  swapPartyRanks,
} from '../../src/battle/engine.ts';
import type { BattleState } from '../../src/battle/types.ts';
import { createRng, type Rng } from '../../src/core/rng.ts';
import { CAT_CATALOG } from '../../src/gacha/catalog.ts';
import { BattleScene3D } from '../../src/render3d/BattleScene3D.ts';
import { GameStore } from '../../src/state/gameState.ts';

function createStoreWithOwnedCats(catIds: string[], xpPerCat = 0): GameStore {
  const store = new GameStore({
    rng: createRng(101),
    skipStorage: true,
    initialLocale: 'en',
  });
  const snap = store.getSnapshot();
  for (const id of catIds) {
    if (!snap.collection[id]) {
      snap.collection[id] = {
        id,
        count: 1,
        shards: 0,
        level: 1,
        unlockedVia: 'gacha',
      };
    }
    snap.catXp[id] = xpPerCat;
  }
  return store;
}

function makeFixedRng(values: number[]): Rng {
  let idx = 0;
  const next = () => {
    const v = values[idx % values.length];
    idx++;
    return v;
  };
  return {
    next,
    nextInt(maxExclusive: number) {
      return Math.floor(next() * maxExclusive);
    },
    pick<T>(items: readonly T[]): T {
      return items[Math.floor(next() * items.length)];
    },
  };
}

describe('Darkest Dungeon 4-rank boss battle engine & encounters', () => {
  it('defines all 6 biome boss encounters with valid catalog cat IDs and scaling difficulty', () => {
    expect(BIOME_ENCOUNTERS).toHaveLength(6);
    const catalogIds = new Set(CAT_CATALOG.map((c) => c.id));

    let prevBossHp = 0;
    for (let b = 1; b <= 6; b++) {
      const enc = getBiomeEncounter(b);
      expect(enc.biomeIndex).toBe(b);
      expect(enc.boss.isBoss).toBe(true);
      expect(catalogIds.has(enc.boss.catId)).toBe(true);
      expect(enc.guards.length).toBeGreaterThanOrEqual(2);
      for (const g of enc.guards) {
        expect(catalogIds.has(g.catId)).toBe(true);
      }
      expect(enc.boss.maxHp).toBeGreaterThan(prevBossHp);
      prevBossHp = enc.boss.maxHp;
      expect(enc.rewards.coins).toBeGreaterThan(0);
      expect(enc.rewards.spins).toBeGreaterThan(0);
      expect(enc.rewards.bonusXp).toBeGreaterThan(0);
    }
  });

  it('supports 1-cat starter squad (no softlock) and 4-cat full squad', () => {
    const store = new GameStore({
      rng: createRng(7),
      skipStorage: true,
      initialLocale: 'en',
    });
    const snap = store.getSnapshot();

    const soloState = createBattleState(1, ['cat_tabby'], snap, createRng(11));
    expect(getLivingActors(soloState, 'player')).toHaveLength(1);
    expect(getLivingActors(soloState, 'player')[0].rank).toBe(1);
    expect(getLivingActors(soloState, 'enemy')).toHaveLength(3);

    // Empty party input falls back to owned starter cat instead of softlocking
    const fallbackState = createBattleState(1, [], snap, createRng(11));
    expect(getLivingActors(fallbackState, 'player')).toHaveLength(1);

    // 4-cat squad populates ranks 1..4 cleanly
    const fullStore = createStoreWithOwnedCats([
      'cat_tabby',
      'cat_mint',
      'cat_berry',
      'cat_sky',
    ]);
    const fullState = createBattleState(
      3,
      ['cat_tabby', 'cat_mint', 'cat_berry', 'cat_sky'],
      fullStore.getSnapshot(),
      createRng(12),
    );
    const players = getLivingActors(fullState, 'player');
    expect(players).toHaveLength(4);
    expect(players.map((p) => p.rank)).toEqual([1, 2, 3, 4]);
    expect(getLivingActors(fullState, 'enemy').map((e) => e.rank)).toEqual([
      1, 2, 3, 4,
    ]);
  });

  it('scales battle actor HP, attack, defense, and speed from R1 catXp', () => {
    const lowXpStore = createStoreWithOwnedCats(['cat_tabby'], 0);
    const highXpStore = createStoreWithOwnedCats(['cat_tabby'], 60_000);

    const lowBattle = createBattleState(
      1,
      ['cat_tabby'],
      lowXpStore.getSnapshot(),
      createRng(1),
    );
    const highBattle = createBattleState(
      1,
      ['cat_tabby'],
      highXpStore.getSnapshot(),
      createRng(1),
    );

    const lowCat = getLivingActors(lowBattle, 'player')[0];
    const highCat = getLivingActors(highBattle, 'player')[0];

    expect(highCat.maxHp).toBeGreaterThan(lowCat.maxHp);
    expect(highCat.attack).toBeGreaterThan(lowCat.attack);
    expect(highCat.defense).toBeGreaterThan(lowCat.defense);
    expect(highCat.speed).toBeGreaterThan(lowCat.speed);
  });

  it('enforces usableRanks and targetRanks restrictions and supports pushPull rank shifts', () => {
    const store = createStoreWithOwnedCats([
      'cat_tabby',
      'cat_mint',
      'cat_berry',
      'cat_sky',
    ]);
    const rng = makeFixedRng([0.5, 0.5, 0.5, 0.5]);
    let state = createBattleState(
      2,
      ['cat_tabby', 'cat_mint', 'cat_berry', 'cat_sky'],
      store.getSnapshot(),
      rng,
    );

    // Put cat_sky (Rank 4) as active actor
    const backlineCat = getLivingActors(state, 'player').find((a) => a.rank === 4)!;
    state = {
      ...state,
      turnQueue: [backlineCat.id],
      activeActorId: backlineCat.id,
    };

    // Melee strike usableRanks: [1, 2] -> rejected when actor is in Rank 4
    const meleeSkill = backlineCat.skills.find((s) => !s.usableRanks.includes(4))!;
    const invalidRankRes = executeBattleSkill(
      state,
      meleeSkill.id,
      [getLivingActors(state, 'enemy')[0].id],
      rng,
    );
    expect(invalidRankRes.result.valid).toBe(false);
    expect(invalidRankRes.result.reason).toBe('invalid_usable_rank');

    // Push/pull skill usable from Rank 4 targeting Rank 1..3
    const pushSkill = backlineCat.skills.find((s) => (s.pushPull ?? 0) !== 0)!;
    const enemyRank1 = getLivingActors(state, 'enemy').find((e) => e.rank === 1)!;
    const enemyRank4 = getLivingActors(state, 'enemy').find((e) => e.rank === 4)!;

    // Targeting Rank 4 enemy when targetRanks is [1, 2, 3] is rejected
    if (!pushSkill.targetRanks.includes(4)) {
      const badTarget = executeBattleSkill(state, pushSkill.id, [enemyRank4.id], rng);
      expect(badTarget.result.valid).toBe(false);
      expect(badTarget.result.reason).toBe('invalid_target_rank');
    }

    // Valid push on Rank 1 enemy moves it to Rank 2 and shifts Rank 2 -> Rank 1
    const pushRes = executeBattleSkill(state, pushSkill.id, [enemyRank1.id], rng);
    expect(pushRes.result.valid).toBe(true);
    const shiftedEnemy = getActorById(pushRes.state, enemyRank1.id)!;
    expect(shiftedEnemy.rank).toBe(2);
    expect(getLivingActors(pushRes.state, 'enemy').map((e) => e.rank)).toEqual([
      1, 2, 3, 4,
    ]);
  });

  it('swaps adjacent player party ranks cleanly via swapPartyRanks', () => {
    const store = createStoreWithOwnedCats(['cat_tabby', 'cat_mint', 'cat_berry']);
    const state = createBattleState(
      1,
      ['cat_tabby', 'cat_mint', 'cat_berry'],
      store.getSnapshot(),
      createRng(4),
    );
    const rank1 = getLivingActors(state, 'player').find((a) => a.rank === 1)!;
    const rank2 = getLivingActors(state, 'player').find((a) => a.rank === 2)!;

    const swapped = swapPartyRanks(state, rank1.id, 1);
    expect(getActorById(swapped, rank1.id)!.rank).toBe(2);
    expect(getActorById(swapped, rank2.id)!.rank).toBe(1);
  });

  it('triggers Purr-Resolve check (Heroic or Rattled) when Stress reaches 100', () => {
    const store = createStoreWithOwnedCats(['cat_tabby']);
    let baseState: BattleState = createBattleState(
      1,
      ['cat_tabby'],
      store.getSnapshot(),
      createRng(5),
    );

    const player = getLivingActors(baseState, 'player')[0];
    const enemy = getLivingActors(baseState, 'enemy')[0];
    const stressSkill = enemy.skills.find((s) => s.stressDelta > 0)!;

    // Set player stress near 100 and force enemy turn with guaranteed Heroic (< 0.35)
    baseState = {
      ...baseState,
      turnQueue: [enemy.id, player.id],
      activeActorId: enemy.id,
      actors: baseState.actors.map((a) =>
        a.id === player.id
          ? { ...a, hp: a.maxHp * 2, maxHp: a.maxHp * 2, stress: 96 }
          : a,
      ),
    };

    // rng returns 0.2 -> non-crit variance 0.95, crit roll fails (0.2*100 >= critPct), resolve roll 0.2 < 0.35 => HEROIC
    const heroicRng = makeFixedRng([0.5, 0.9, 0.2]);
    const heroicRes = executeBattleSkill(
      baseState,
      stressSkill.id,
      [player.id],
      heroicRng,
    );
    expect(heroicRes.result.valid).toBe(true);
    const heroicPlayer = getActorById(heroicRes.state, player.id)!;
    expect(heroicPlayer.resolveState).toBe('heroic');
    expect(heroicPlayer.stress).toBe(45);

    // Now test Rattled (>= 0.35)
    const rattledRng = makeFixedRng([0.5, 0.9, 0.8]);
    const rattledRes = executeBattleSkill(
      baseState,
      stressSkill.id,
      [player.id],
      rattledRng,
    );
    expect(rattledRes.result.valid).toBe(true);
    const rattledPlayer = getActorById(rattledRes.state, player.id)!;
    expect(rattledPlayer.resolveState).toBe('rattled');
    expect(rattledPlayer.stress).toBe(80);
  });

  it('executes enemy AI turns and resolves victory & defeat outcomes across biomes 1-6', () => {
    const store = createStoreWithOwnedCats(
      ['cat_sol', 'cat_nebula', 'cat_aurora', 'cat_amethyst'],
      180_000,
    );
    const rng = createRng(99);

    for (let biome = 1; biome <= 6; biome++) {
      let state = createBattleState(
        biome,
        ['cat_sol', 'cat_nebula', 'cat_aurora', 'cat_amethyst'],
        store.getSnapshot(),
        rng,
      );

      let safetySteps = 0;
      while (state.outcome === 'ongoing' && safetySteps < 200) {
        safetySteps++;
        const active = getActorById(state, state.activeActorId)!;
        if (active.side === 'enemy') {
          const step = stepEnemyTurn(state, rng);
          expect(step.result.valid).toBe(true);
          state = step.state;
        } else {
          // Pick highest power usable offensive skill (or fallback usable skill)
          const usable = active.skills
            .map((skill) => ({
              skill,
              targets: getValidTargetsForSkill(state, active, skill),
            }))
            .filter((entry) => entry.targets.length > 0)
            .sort((a, b) => b.skill.powerMult - a.skill.powerMult);

          expect(usable.length).toBeGreaterThan(0);
          const chosen = usable[0];
          const res = executeBattleSkill(
            state,
            chosen.skill.id,
            [chosen.targets[0].id],
            rng,
          );
          expect(res.result.valid).toBe(true);
          state = res.state;
        }
      }

      expect(state.outcome).toBe('victory');
      const recorded = store.recordBiomeBossVictory(biome, state.encounter.rewards);
      expect(recorded).toBe(true);
      expect(store.getSnapshot().biomeBossCleared[biome]).toBe(true);
    }

    // Verify defeat condition when weak squad faces Biome 6 boss
    const weakStore = createStoreWithOwnedCats(['cat_tabby'], 0);
    let weakState = createBattleState(
      6,
      ['cat_tabby'],
      weakStore.getSnapshot(),
      createRng(42),
    );
    let defeatSteps = 0;
    while (weakState.outcome === 'ongoing' && defeatSteps < 40) {
      defeatSteps++;
      const active = getActorById(weakState, weakState.activeActorId)!;
      if (active.side === 'enemy') {
        weakState = stepEnemyTurn(weakState, createRng(defeatSteps)).state;
      } else {
        const usable = active.skills
          .map((s) => ({
            s,
            targets: getValidTargetsForSkill(weakState, active, s),
          }))
          .find((e) => e.targets.length > 0)!;
        weakState = executeBattleSkill(
          weakState,
          usable.s.id,
          [usable.targets[0].id],
          createRng(defeatSteps),
        ).state;
      }
    }
    expect(weakState.outcome).toBe('defeat');
  });

  it('repositions displaced enemy units safely via stepEnemyTurn without deadlocking', () => {
    const store = createStoreWithOwnedCats(['cat_tabby', 'cat_mint']);
    let state = createBattleState(
      2,
      ['cat_tabby', 'cat_mint'],
      store.getSnapshot(),
      createRng(3),
    );

    const guardEnemy = getLivingActors(state, 'enemy').find((e) => e.rank === 4)!;
    // Restrict guard skill to Rank 1 only so from Rank 4 it must reposition forward to Rank 3
    state = {
      ...state,
      turnQueue: [guardEnemy.id],
      activeActorId: guardEnemy.id,
      actors: state.actors.map((a) => {
        if (a.id === guardEnemy.id) {
          return {
            ...a,
            skills: [
              {
                ...a.skills[0],
                usableRanks: [1],
                targetRanks: [1],
              },
            ],
          };
        }
        return a;
      }),
    };

    const res = stepEnemyTurn(state, createRng(8));
    expect(res.result.valid).toBe(true);
    expect(res.result.skillId).toBe('reposition');
    expect(getActorById(res.state, guardEnemy.id)!.rank).toBe(3);
  });

  it('constructs BattleScene3D, syncs state, animates attacks, and disposes cleanly', () => {
    const store = createStoreWithOwnedCats(['cat_tabby', 'cat_mint'], 5000);
    const battleState = createBattleState(
      4,
      ['cat_tabby', 'cat_mint'],
      store.getSnapshot(),
      createRng(17),
    );

    const scene3d = new BattleScene3D();
    scene3d.onResize(390, 220, 2);
    scene3d.syncBattleState(battleState);

    const enemy = getLivingActors(battleState, 'enemy')[0];
    const player = getLivingActors(battleState, 'player')[0];
    scene3d.triggerAttackVisual(player.id, [enemy.id], true);
    scene3d.onUpdate(0.016, 0.5);

    const metrics = scene3d.getMetrics();
    expect(metrics.biomeIndex).toBe(4);
    expect(metrics.playerActorCount).toBe(2);
    expect(metrics.enemyActorCount).toBe(4);
    expect(metrics.width).toBe(390);
    expect(metrics.height).toBe(220);

    scene3d.dispose();
  });
});
