import type { Rng } from '../core/rng.ts';
import type { CatDefinition, GameSnapshot } from '../core/types.ts';
import { CAT_BY_ID, CAT_CATALOG } from '../gacha/catalog.ts';
import { getCatBattleStats } from '../gacha/progression.ts';
import { t } from '../i18n/index.ts';
import { getBiomeEncounter, getPlayerSkillsForCat } from './catalog.ts';
import type {
  BattleActionEvent,
  BattleActionResult,
  BattleActorState,
  BattleOutcome,
  BattleRank,
  BattleSide,
  BattleSkill,
  BattleState,
  ResolveState,
} from './types.ts';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function toBattleRank(n: number): BattleRank {
  return clamp(Math.trunc(n), 1, 4) as BattleRank;
}

function cloneActor(actor: BattleActorState): BattleActorState {
  return {
    ...actor,
    skills: actor.skills.map((s) => ({
      ...s,
      usableRanks: [...s.usableRanks],
      targetRanks: [...s.targetRanks],
    })),
    cooldowns: { ...actor.cooldowns },
  };
}

function cloneState(state: BattleState): BattleState {
  return {
    ...state,
    turnQueue: [...state.turnQueue],
    actors: state.actors.map(cloneActor),
    log: [...state.log],
    lastAction: state.lastAction
      ? { ...state.lastAction, events: [...state.lastAction.events] }
      : null,
  };
}

export function getLivingActors(
  state: Pick<BattleState, 'actors'>,
  side?: BattleSide,
): BattleActorState[] {
  return state.actors
    .filter((a) => a.hp > 0 && (!side || a.side === side))
    .sort((a, b) => a.rank - b.rank);
}

export function getActorById(
  state: Pick<BattleState, 'actors'>,
  actorId: string | null | undefined,
): BattleActorState | undefined {
  if (!actorId) return undefined;
  return state.actors.find((a) => a.id === actorId);
}

function compactSideRanks(actors: BattleActorState[], side: BattleSide): void {
  const living = actors
    .filter((a) => a.side === side && a.hp > 0)
    .sort((a, b) => a.rank - b.rank);
  living.forEach((actor, idx) => {
    actor.rank = toBattleRank(idx + 1);
  });
}

function buildTurnQueue(actors: BattleActorState[], rng: Rng): string[] {
  const scored = actors
    .filter((a) => a.hp > 0)
    .map((actor) => ({
      id: actor.id,
      initiative: actor.speed + rng.nextInt(4),
      tieBreak: actor.side === 'player' ? 1 : 0,
      rank: actor.rank,
    }));

  scored.sort((a, b) => {
    if (b.initiative !== a.initiative) return b.initiative - a.initiative;
    if (b.tieBreak !== a.tieBreak) return b.tieBreak - a.tieBreak;
    return a.rank - b.rank;
  });

  return scored.map((s) => s.id);
}

function resolveOutcome(actors: BattleActorState[]): BattleOutcome {
  const playersAlive = actors.some((a) => a.side === 'player' && a.hp > 0);
  const enemiesAlive = actors.some((a) => a.side === 'enemy' && a.hp > 0);
  if (!enemiesAlive) return 'victory';
  if (!playersAlive) return 'defeat';
  return 'ongoing';
}

function shiftActorRank(
  actors: BattleActorState[],
  target: BattleActorState,
  delta: number,
): { from: BattleRank; to: BattleRank } {
  const from = target.rank;
  if (delta === 0 || target.hp <= 0) {
    return { from, to: from };
  }

  const sideLiving = actors
    .filter((a) => a.side === target.side && a.hp > 0)
    .sort((a, b) => a.rank - b.rank);

  const currentIdx = sideLiving.findIndex((a) => a.id === target.id);
  if (currentIdx === -1 || sideLiving.length <= 1) {
    return { from, to: from };
  }

  const nextIdx = clamp(currentIdx + delta, 0, sideLiving.length - 1);
  if (nextIdx === currentIdx) {
    return { from, to: from };
  }

  const [moved] = sideLiving.splice(currentIdx, 1);
  sideLiving.splice(nextIdx, 0, moved);
  sideLiving.forEach((actor, idx) => {
    actor.rank = toBattleRank(idx + 1);
  });

  return { from, to: target.rank };
}

export function isSkillUsable(
  actor: BattleActorState,
  skill: BattleSkill,
): boolean {
  if (actor.hp <= 0) return false;
  if ((actor.cooldowns[skill.id] ?? 0) > 0) return false;
  return skill.usableRanks.includes(actor.rank);
}

export function getValidTargetsForSkill(
  state: Pick<BattleState, 'actors'>,
  actor: BattleActorState,
  skill: BattleSkill,
): BattleActorState[] {
  if (!isSkillUsable(actor, skill)) return [];
  if (skill.targetSide === 'self') {
    return [actor];
  }
  const wantedSide: BattleSide =
    skill.targetSide === 'ally'
      ? actor.side
      : actor.side === 'player'
        ? 'enemy'
        : 'player';

  return getLivingActors(state, wantedSide).filter((candidate) =>
    skill.targetRanks.includes(candidate.rank),
  );
}

export function createBattleState(
  biomeIndex: number,
  partyCats: ReadonlyArray<string | CatDefinition>,
  snapshot: GameSnapshot,
  rng: Rng,
): BattleState {
  const encounter = getBiomeEncounter(biomeIndex);

  const requestedIds: string[] = [];
  for (const entry of partyCats) {
    const id = typeof entry === 'string' ? entry : entry.id;
    if (CAT_BY_ID.has(id) && snapshot.collection[id] && !requestedIds.includes(id)) {
      requestedIds.push(id);
    }
    if (requestedIds.length >= 4) break;
  }

  if (requestedIds.length === 0) {
    const fallbackPool = [
      ...snapshot.battleTeamIds,
      ...snapshot.equippedCatIds,
      ...Object.keys(snapshot.collection),
    ];
    for (const id of fallbackPool) {
      if (CAT_BY_ID.has(id) && snapshot.collection[id] && !requestedIds.includes(id)) {
        requestedIds.push(id);
      }
      if (requestedIds.length >= 4) break;
    }
  }

  if (requestedIds.length === 0) {
    requestedIds.push(CAT_CATALOG[0].id);
  }

  const playerActors: BattleActorState[] = requestedIds.map((catId, index) => {
    const cat = CAT_BY_ID.get(catId) ?? CAT_CATALOG[0];
    const owned = snapshot.collection[cat.id];
    const xp = snapshot.catXp[cat.id] ?? 0;
    const stats = getCatBattleStats(cat, owned, xp, snapshot.homeBonuses.comfort);
    const skills = getPlayerSkillsForCat(cat);
    const cooldowns: Record<string, number> = {};
    for (const s of skills) cooldowns[s.id] = 0;

    return {
      id: `player_${cat.id}_${index + 1}`,
      nameRu: t('ru', cat.nameKey),
      nameEn: t('en', cat.nameKey),
      side: 'player',
      catId: cat.id,
      element: cat.element,
      rank: toBattleRank(index + 1),
      hp: stats.maxHp,
      maxHp: stats.maxHp,
      attack: stats.attack,
      defense: stats.defense,
      speed: stats.speed,
      critPct: stats.critPct,
      stress: 0,
      resolveState: 'normal',
      skills,
      cooldowns,
    };
  });

  const enemySpecs = [...encounter.guards, encounter.boss]
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 4);

  const enemyActors: BattleActorState[] = enemySpecs.map((spec, index) => {
    const cooldowns: Record<string, number> = {};
    for (const s of spec.skills) cooldowns[s.id] = 0;
    return {
      id: spec.id,
      nameRu: spec.nameRu,
      nameEn: spec.nameEn,
      side: 'enemy',
      catId: spec.catId,
      element: spec.element,
      rank: toBattleRank(index + 1),
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      attack: spec.attack,
      defense: spec.defense,
      speed: spec.speed,
      critPct: spec.critPct,
      stress: 0,
      resolveState: 'normal',
      isBoss: Boolean(spec.isBoss),
      skills: spec.skills.map((s) => ({
        ...s,
        usableRanks: [...s.usableRanks],
        targetRanks: [...s.targetRanks],
      })),
      cooldowns,
    };
  });

  const actors = [...playerActors, ...enemyActors];
  const turnQueue = buildTurnQueue(actors, rng);

  return {
    biomeIndex: encounter.biomeIndex,
    encounter,
    round: 1,
    turnQueue,
    activeActorId: turnQueue[0] ?? null,
    actors,
    outcome: 'ongoing',
    log: [
      {
        round: 1,
        kind: 'system',
        textRu: `Начался бой: ${encounter.titleRu}!`,
        textEn: `Battle started: ${encounter.titleEn}!`,
      },
    ],
    lastAction: null,
  };
}

function advanceTurn(next: BattleState, rng: Rng): boolean {
  const outcome = resolveOutcome(next.actors);
  next.outcome = outcome;
  if (outcome !== 'ongoing') {
    next.turnQueue = [];
    next.activeActorId = null;
    next.log.push({
      round: next.round,
      kind: 'system',
      textRu:
        outcome === 'victory'
          ? `Победа! ${next.encounter.boss.nameRu} повержен!`
          : 'Отряд котиков отступил...',
      textEn:
        outcome === 'victory'
          ? `Victory! ${next.encounter.boss.nameEn} defeated!`
          : 'Your cat squad retreated...',
    });
    return false;
  }

  // Remove current active actor & any defeated actors from remaining turnQueue
  const aliveIds = new Set(next.actors.filter((a) => a.hp > 0).map((a) => a.id));
  const currentIdx = next.activeActorId
    ? next.turnQueue.indexOf(next.activeActorId)
    : -1;
  const remaining = (
    currentIdx >= 0 ? next.turnQueue.slice(currentIdx + 1) : next.turnQueue
  ).filter((id) => aliveIds.has(id));

  if (remaining.length > 0) {
    next.turnQueue = remaining;
    next.activeActorId = remaining[0];
    return false;
  }

  // Start next round
  next.round += 1;
  for (const actor of next.actors) {
    if (actor.hp <= 0) continue;
    for (const skillId of Object.keys(actor.cooldowns)) {
      if (actor.cooldowns[skillId] > 0) {
        actor.cooldowns[skillId] = Math.max(0, actor.cooldowns[skillId] - 1);
      }
    }
  }
  const freshQueue = buildTurnQueue(next.actors, rng);
  next.turnQueue = freshQueue;
  next.activeActorId = freshQueue[0] ?? null;
  return true;
}

export function executeBattleSkill(
  state: BattleState,
  skillId: string,
  targetActorIds: readonly string[],
  rng: Rng,
): { state: BattleState; result: BattleActionResult } {
  const reject = (reason: string): { state: BattleState; result: BattleActionResult } => ({
    state,
    result: {
      valid: false,
      reason,
      actorId: state.activeActorId ?? '',
      skillId,
      events: [],
      roundChanged: false,
      outcome: state.outcome,
    },
  });

  if (state.outcome !== 'ongoing' || !state.activeActorId) {
    return reject('battle_finished');
  }

  const next = cloneState(state);
  const actor = getActorById(next, next.activeActorId);
  if (!actor || actor.hp <= 0) {
    return reject('no_active_actor');
  }

  const skill = actor.skills.find((s) => s.id === skillId);
  if (!skill) {
    return reject('unknown_skill');
  }

  if ((actor.cooldowns[skill.id] ?? 0) > 0) {
    return reject('skill_on_cooldown');
  }

  if (!skill.usableRanks.includes(actor.rank)) {
    return reject('invalid_usable_rank');
  }

  const validTargets = getValidTargetsForSkill(next, actor, skill);
  if (validTargets.length === 0) {
    return reject('no_valid_targets');
  }

  let resolvedTargets: BattleActorState[];
  if (skill.targetSide === 'self') {
    resolvedTargets = [actor];
  } else if (skill.aoe) {
    resolvedTargets = validTargets;
  } else {
    const validIds = new Set(validTargets.map((tActor) => tActor.id));
    const uniqueRequested = Array.from(new Set(targetActorIds)).filter((id) =>
      validIds.has(id),
    );
    if (uniqueRequested.length === 0) {
      return reject('invalid_target_rank');
    }
    resolvedTargets = uniqueRequested
      .map((id) => getActorById(next, id)!)
      .filter(Boolean);
  }

  const events: BattleActionEvent[] = [];
  const atkMult =
    actor.resolveState === 'heroic'
      ? 1.2
      : actor.resolveState === 'rattled'
        ? 0.85
        : 1.0;
  const critBonus =
    actor.resolveState === 'heroic'
      ? 10
      : actor.resolveState === 'rattled'
        ? -3
        : 0;

  let anyDied = false;
  const sidesToCompact = new Set<BattleSide>();

  for (const target of resolvedTargets) {
    let damage = 0;
    let healed = 0;
    let isCrit = false;

    if (skill.powerMult > 0) {
      const variance = 0.92 + rng.next() * 0.16;
      const effectiveCrit = clamp(actor.critPct + critBonus, 0, 75);
      isCrit = rng.next() * 100 < effectiveCrit;
      const critMult = isCrit ? 1.5 : 1.0;
      const effectiveDef = Math.max(
        0,
        target.defense +
          (target.resolveState === 'heroic'
            ? 3
            : target.resolveState === 'rattled'
              ? -2
              : 0),
      );
      const raw = actor.attack * atkMult * skill.powerMult * variance * critMult;
      const mitigated = raw * (100 / (100 + effectiveDef * 1.4));
      damage = Math.max(1, Math.round(mitigated));
      target.hp = Math.max(0, target.hp - damage);
      if (target.hp === 0) {
        anyDied = true;
        sidesToCompact.add(target.side);
      }
    }

    if (skill.healRatio > 0 && target.hp > 0) {
      const healAmount = Math.max(1, Math.round(target.maxHp * skill.healRatio));
      const before = target.hp;
      target.hp = Math.min(target.maxHp, target.hp + healAmount);
      healed = target.hp - before;
    }

    let appliedStressDelta = skill.stressDelta;
    if (isCrit && skill.targetSide === 'enemy') {
      appliedStressDelta += 6;
    }
    if (appliedStressDelta > 0 && target.resolveState === 'heroic') {
      appliedStressDelta = Math.max(1, Math.floor(appliedStressDelta * 0.5));
    }

    let triggeredResolve: ResolveState | undefined;
    if (target.hp > 0 && appliedStressDelta !== 0) {
      target.stress = clamp(target.stress + appliedStressDelta, 0, 100);
      if (target.stress >= 100 && target.resolveState === 'normal') {
        const isHeroic = rng.next() < 0.35;
        target.resolveState = isHeroic ? 'heroic' : 'rattled';
        triggeredResolve = target.resolveState;
        if (isHeroic) {
          target.stress = 45;
          target.hp = Math.min(
            target.maxHp,
            target.hp + Math.max(1, Math.round(target.maxHp * 0.15)),
          );
          next.log.push({
            round: next.round,
            kind: 'resolve',
            textRu: `${target.nameRu} вдохновился: ГЕРОИЗМ!`,
            textEn: `${target.nameEn}'s resolve is tested: HEROIC!`,
          });
        } else {
          target.stress = 80;
          next.log.push({
            round: next.round,
            kind: 'resolve',
            textRu: `${target.nameRu} в смятении: РАСТЕРЯН!`,
            textEn: `${target.nameEn}'s resolve is tested: RATTLED!`,
          });
        }
      }
    }

    let shiftedFromRank: BattleRank | undefined;
    let shiftedToRank: BattleRank | undefined;
    if (skill.pushPull && skill.pushPull !== 0 && target.hp > 0) {
      const shift = shiftActorRank(next.actors, target, skill.pushPull);
      if (shift.from !== shift.to) {
        shiftedFromRank = shift.from;
        shiftedToRank = shift.to;
      }
    }

    events.push({
      targetId: target.id,
      damage,
      healed,
      stressDelta: appliedStressDelta,
      isCrit,
      shiftedFromRank,
      shiftedToRank,
      triggeredResolve,
      defeated: target.hp === 0,
    });
  }

  if (anyDied) {
    for (const side of sidesToCompact) {
      compactSideRanks(next.actors, side);
    }
  }

  // Cooldown update for active actor
  for (const s of actor.skills) {
    if (s.id === skill.id) {
      actor.cooldowns[s.id] = skill.cooldown;
    } else if ((actor.cooldowns[s.id] ?? 0) > 0) {
      actor.cooldowns[s.id] = Math.max(0, actor.cooldowns[s.id] - 1);
    }
  }

  const totalDmg = events.reduce((acc, ev) => acc + ev.damage, 0);
  const totalHeal = events.reduce((acc, ev) => acc + ev.healed, 0);
  const anyCrit = events.some((ev) => ev.isCrit);

  next.log.push({
    round: next.round,
    kind: actor.side,
    textRu:
      totalDmg > 0
        ? `${actor.nameRu} использует «${skill.nameRu}» (${totalDmg} урона${anyCrit ? ', КРИТ!' : ''}).`
        : `${actor.nameRu} использует «${skill.nameRu}» (+${totalHeal} HP).`,
    textEn:
      totalDmg > 0
        ? `${actor.nameEn} uses ${skill.nameEn} (${totalDmg} DMG${anyCrit ? ', CRIT!' : ''}).`
        : `${actor.nameEn} uses ${skill.nameEn} (+${totalHeal} HP).`,
  });
  if (next.log.length > 40) {
    next.log = next.log.slice(-40);
  }

  const roundChanged = advanceTurn(next, rng);

  const result: BattleActionResult = {
    valid: true,
    actorId: actor.id,
    skillId: skill.id,
    events,
    roundChanged,
    outcome: next.outcome,
  };
  next.lastAction = result;

  return { state: next, result };
}

export function stepEnemyTurn(
  state: BattleState,
  rng: Rng,
): { state: BattleState; result: BattleActionResult } {
  const actor = getActorById(state, state.activeActorId);
  if (state.outcome !== 'ongoing' || !actor || actor.side !== 'enemy' || actor.hp <= 0) {
    return {
      state,
      result: {
        valid: false,
        reason: 'not_enemy_turn',
        actorId: state.activeActorId ?? '',
        skillId: '',
        events: [],
        roundChanged: false,
        outcome: state.outcome,
      },
    };
  }

  const candidates: Array<{ skill: BattleSkill; targets: BattleActorState[] }> = [];
  for (const skill of actor.skills) {
    if (!isSkillUsable(actor, skill)) continue;
    const targets = getValidTargetsForSkill(state, actor, skill);
    if (targets.length === 0) continue;
    if (skill.targetSide === 'self' && actor.hp > actor.maxHp * 0.65) {
      continue;
    }
    candidates.push({ skill, targets });
  }

  if (candidates.length === 0) {
    // Displaced enemy repositions 1 rank forward and ends turn cleanly
    const next = cloneState(state);
    const liveEnemy = getActorById(next, actor.id)!;
    const shift = shiftActorRank(next.actors, liveEnemy, -1);
    next.log.push({
      round: next.round,
      kind: 'enemy',
      textRu: `${liveEnemy.nameRu} перестраивается в ряд ${shift.to}.`,
      textEn: `${liveEnemy.nameEn} repositions to Rank ${shift.to}.`,
    });
    const roundChanged = advanceTurn(next, rng);
    const result: BattleActionResult = {
      valid: true,
      actorId: liveEnemy.id,
      skillId: 'reposition',
      events: [
        {
          targetId: liveEnemy.id,
          damage: 0,
          healed: 0,
          stressDelta: 0,
          isCrit: false,
          shiftedFromRank: shift.from,
          shiftedToRank: shift.to,
        },
      ],
      roundChanged,
      outcome: next.outcome,
    };
    next.lastAction = result;
    return { state: next, result };
  }

  // Prefer AoE or higher power skills slightly, with deterministic RNG selection
  const chosen = rng.pick(candidates);
  const pickedTarget = rng.pick(chosen.targets);
  return executeBattleSkill(state, chosen.skill.id, [pickedTarget.id], rng);
}

export function swapPartyRanks(
  state: BattleState,
  actorId: string,
  delta: -1 | 1,
): BattleState {
  if (state.outcome !== 'ongoing') return state;
  const target = getActorById(state, actorId);
  if (!target || target.side !== 'player' || target.hp <= 0) {
    return state;
  }

  const next = cloneState(state);
  const liveActor = getActorById(next, actorId)!;
  const shift = shiftActorRank(next.actors, liveActor, delta);
  if (shift.from === shift.to) {
    return state;
  }

  next.log.push({
    round: next.round,
    kind: 'system',
    textRu: `${liveActor.nameRu} переходит на ${shift.to}-й ряд.`,
    textEn: `${liveActor.nameEn} moves to Rank ${shift.to}.`,
  });
  if (next.log.length > 40) {
    next.log = next.log.slice(-40);
  }
  return next;
}
