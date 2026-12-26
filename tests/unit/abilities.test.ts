import { describe, expect, it } from 'vitest';
import type { RewardedAdAdapter } from '../../src/ads/types.ts';
import { getCatAssets } from '../../src/assets/catAssets.ts';
import { createRng } from '../../src/core/rng.ts';
import type { BoardGrid, Tile, TileKind } from '../../src/core/types.ts';
import { CAT_BY_ID, CAT_CATALOG } from '../../src/gacha/catalog.ts';
import { STARTER_HOME_ID } from '../../src/home/catalog.ts';
import { GameStore } from '../../src/state/gameState.ts';

let abilityTileId = 40_000;
function tile(kind: TileKind): Tile {
  return { id: abilityTileId++, kind };
}

function overwriteGridWithPattern(grid: BoardGrid, rows: string[]): void {
  const map: Record<string, TileKind> = {
    s: 'sun',
    m: 'mint',
    b: 'berry',
    k: 'sky',
    p: 'plum',
  };
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r].length; c++) {
      grid[r][c] = tile(map[rows[r][c]]);
    }
  }
}

const ONE_SPIN_AD: RewardedAdAdapter = {
  providerId: 'test-instant',
  isAvailable: async () => true,
  showRewardedVideo: async (placement) => ({
    status: 'rewarded',
    placement,
    rewardAmount: 1,
  }),
};

/**
 * Helper: unlocks a specific cat via matching-element swaps (or pulls) so tests can equip it cleanly.
 */
async function createStoreWithUnlockedCats(
  seed: number,
  catIdsToUnlock: string[],
): Promise<GameStore> {
  const store = new GameStore({ rng: createRng(seed), skipStorage: true });

  // Grant enough spins & pull until all requested cats are owned (deterministic RNG)
  while (catIdsToUnlock.some((id) => !store.getSnapshot().collection[id])) {
    for (let i = 0; i < 10; i++) {
      await store.watchAdForSpin(ONE_SPIN_AD);
    }
    store.pull(10);
  }
  store.acknowledgeUnlocks();
  return store;
}

describe('cat abilities (catalog uniqueness, passives, and active skills)', () => {
  it('defines 27 cats in CAT_CATALOG with completely distinct IDs, ability definitions, and 20 distinct portrait URLs', () => {
    expect(CAT_CATALOG).toHaveLength(27);

    const catIds = new Set<string>();
    const abilityIds = new Set<string>();
    const nameKeys = new Set<string>();
    const descKeys = new Set<string>();
    const signatures = new Set<string>();
    const portraitUrls = new Set<string>();

    for (const cat of CAT_CATALOG) {
      expect(cat.id).toBeTruthy();
      expect(catIds.has(cat.id)).toBe(false);
      catIds.add(cat.id);

      const assets = getCatAssets(cat);
      expect(typeof assets.characterUrl).toBe('string');
      expect(assets.characterUrl.length).toBeGreaterThan(0);
      portraitUrls.add(assets.characterUrl);

      const { ability } = cat;
      expect(ability.id).toBeTruthy();
      expect(abilityIds.has(ability.id)).toBe(false);
      abilityIds.add(ability.id);

      expect(nameKeys.has(ability.nameKey)).toBe(false);
      nameKeys.add(ability.nameKey);

      expect(descKeys.has(ability.descriptionKey)).toBe(false);
      descKeys.add(ability.descriptionKey);

      const sig = JSON.stringify({
        passive: ability.passive,
        active: ability.active,
      });
      expect(signatures.has(sig)).toBe(false);
      signatures.add(sig);
    }

    expect(portraitUrls.size).toBe(20);
  });

  it('starter home_sunny_attic preserves baselineMoves === 15 and abilityCharges === 0 on startLevel(1)', () => {
    const store = new GameStore({ rng: createRng(799), skipStorage: true });
    const initialSnap = store.getSnapshot();
    expect(initialSnap.equippedHomeId).toBe(STARTER_HOME_ID);
    expect(initialSnap.abilityCharges.cat_tabby).toBe(0);

    store.unequipCat('cat_tabby');
    store.startLevel(1);
    const baselineSnap = store.getSnapshot();
    expect(baselineSnap.equippedHomeId).toBe(STARTER_HOME_ID);
    expect(baselineSnap.level.maxMoves).toBe(15);
    expect(baselineSnap.level.movesLeft).toBe(15);

    store.equipCat('cat_tabby');
    store.startLevel(1);
    expect(store.getSnapshot().abilityCharges.cat_tabby).toBe(0);
  });

  it('equipped passive bonuses (bonus_moves, score_multiplier, element_score_boost, paw_yield_boost) produce measurable gameplay differences', async () => {
    // 1. bonus_moves: cat_sky (+1) and cat_calico (+2) increase maxMoves & movesLeft on startLevel
    const moveStore = await createStoreWithUnlockedCats(801, ['cat_sky', 'cat_calico']);
    moveStore.unequipCat('cat_tabby');
    moveStore.startLevel(1);
    const baselineMoves = moveStore.getSnapshot().level.maxMoves;
    expect(baselineMoves).toBe(15);

    moveStore.equipCat('cat_sky');
    moveStore.equipCat('cat_calico');
    moveStore.startLevel(1);
    const boostedSnap = moveStore.getSnapshot();
    expect(boostedSnap.level.maxMoves).toBe(baselineMoves + 3);
    expect(boostedSnap.level.movesLeft).toBe(baselineMoves + 3);

    // 2. score_multiplier & element_score_boost: compare identical board + identical swap
    // Synchronize RNG consumption across all 3 stores via identical pull batches so cascades match identically
    const noCatStore = new GameStore({ rng: createRng(805), skipStorage: true });
    const scoreMultStore = new GameStore({ rng: createRng(805), skipStorage: true });
    const elemBoostStore = new GameStore({ rng: createRng(805), skipStorage: true });

    while (!elemBoostStore.getSnapshot().collection.cat_berry) {
      for (const s of [noCatStore, scoreMultStore, elemBoostStore]) {
        for (let i = 0; i < 10; i++) {
          await s.watchAdForSpin(ONE_SPIN_AD);
        }
        s.pull(10);
      }
    }

    noCatStore.startLevel(1);
    scoreMultStore.startLevel(1);
    elemBoostStore.startLevel(1);

    noCatStore.unequipCat('cat_tabby');
    elemBoostStore.unequipCat('cat_tabby');
    elemBoostStore.equipCat('cat_berry');

    const testBoardPattern = [
      'bbpbpmkp',
      'kpbmkpmk',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
    ];
    overwriteGridWithPattern(noCatStore.getSnapshot().board, testBoardPattern);
    overwriteGridWithPattern(scoreMultStore.getSnapshot().board, testBoardPattern);
    overwriteGridWithPattern(elemBoostStore.getSnapshot().board, testBoardPattern);

    noCatStore.attemptSwap({ row: 0, col: 2 }, { row: 1, col: 2 });
    scoreMultStore.attemptSwap({ row: 0, col: 2 }, { row: 1, col: 2 });
    elemBoostStore.attemptSwap({ row: 0, col: 2 }, { row: 1, col: 2 });

    const baseScore = noCatStore.getSnapshot().level.score;
    const multScore = scoreMultStore.getSnapshot().level.score;
    const elemScore = elemBoostStore.getSnapshot().level.score;

    expect(baseScore).toBeGreaterThanOrEqual(150);
    expect(multScore).toBeGreaterThan(baseScore);
    expect(elemScore).toBeGreaterThan(multScore); // +25% on berry > +10% global

    // 3. paw_yield_boost: cat_mint (+1 mint paw yield) doubles mint collectedByKind & unowned mint pawProgress per tile
    const baseMintStore = new GameStore({ rng: createRng(803), skipStorage: true });
    const mintBoostStore = new GameStore({ rng: createRng(803), skipStorage: true });
    while (!mintBoostStore.getSnapshot().collection.cat_mint) {
      for (const s of [baseMintStore, mintBoostStore]) {
        for (let i = 0; i < 10; i++) {
          await s.watchAdForSpin(ONE_SPIN_AD);
        }
        s.pull(10);
      }
    }
    baseMintStore.startLevel(1);
    mintBoostStore.startLevel(1);

    baseMintStore.unequipCat('cat_tabby');
    mintBoostStore.unequipCat('cat_tabby');
    mintBoostStore.equipCat('cat_mint');

    const mintPattern = [
      'mmpkpmkp',
      'kpmmkpmk',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
    ];
    overwriteGridWithPattern(baseMintStore.getSnapshot().board, mintPattern);
    overwriteGridWithPattern(mintBoostStore.getSnapshot().board, mintPattern);

    baseMintStore.attemptSwap({ row: 0, col: 2 }, { row: 1, col: 2 });
    mintBoostStore.attemptSwap({ row: 0, col: 2 }, { row: 1, col: 2 });

    const baseMintCollected = baseMintStore.getSnapshot().level.collectedByKind.mint;
    const boostedMintCollected = mintBoostStore.getSnapshot().level.collectedByKind.mint;
    expect(boostedMintCollected).toBe(baseMintCollected * 2);
    if (!mintBoostStore.getSnapshot().collection.cat_sage) {
      expect(mintBoostStore.getSnapshot().pawProgress.cat_sage).toBeGreaterThanOrEqual(
        boostedMintCollected,
      );
    }
  });

  it('active skills charge via matching paws (+2 matching, +1 other) and execute clear_row, clear_color, bomb_3x3, convert_color, and add_moves with measurable effects', async () => {
    const store = await createStoreWithUnlockedCats(900, [
      'cat_tabby', // clear_row (sun, cost 10)
      'cat_plum', // clear_color (plum, cost 13)
      'cat_berry', // bomb_3x3 (berry, cost 12)
      'cat_mint', // convert_color (mint, cost 11)
      'cat_sky', // add_moves (sky, cost 12)
    ]);

    const chargeCatToFull = (catId: string) => {
      const cat = CAT_BY_ID.get(catId)!;
      store.unequipCat(store.getSnapshot().equippedCatIds[0] ?? '');
      if (store.getSnapshot().equippedCatIds[0]) {
        store.unequipCat(store.getSnapshot().equippedCatIds[0]);
      }
      store.equipCat(catId);
      store.startLevel(1);

      // Cannot activate while uncharged
      expect(store.activateCatAbility(catId)).toBeNull();

      // Match paws until charged
      const elemCode: Record<TileKind, string> = {
        sun: 's',
        mint: 'm',
        berry: 'b',
        sky: 'k',
        plum: 'p',
      };
      const code = elemCode[cat.element];
      const fillerA = cat.element === 'sky' ? 'm' : 'k';
      const fillerB = cat.element === 'plum' ? 'b' : 'p';

      let guard = 0;
      while (
        (store.getSnapshot().abilityCharges[catId] ?? 0) < cat.ability.active.chargeCost &&
        guard < 10
      ) {
        guard++;
        const rowA = `${fillerA}${fillerB}${fillerA}${fillerB}${fillerA}${fillerB}${fillerA}${fillerB}`;
        const rowB = `${fillerB}${fillerA}${fillerB}${fillerA}${fillerB}${fillerA}${fillerB}${fillerA}`;
        overwriteGridWithPattern(store.getSnapshot().board, [
          rowA,
          rowB,
          rowA,
          rowB,
          rowA,
          rowB,
          `${fillerA}${fillerB}${code}${fillerA}${fillerB}${fillerA}${fillerB}${fillerA}`,
          `${code}${code}${fillerA}${fillerB}${fillerA}${fillerB}${fillerA}${fillerB}`,
        ]);
        store.attemptSwap({ row: 7, col: 2 }, { row: 6, col: 2 });
      }
      expect(store.getSnapshot().abilityCharges[catId]).toBe(cat.ability.active.chargeCost);
    };

    // 1. clear_row (cat_tabby)
    chargeCatToFull('cat_tabby');
    let before = store.getSnapshot();
    let res = store.activateCatAbility('cat_tabby');
    expect(res).not.toBeNull();
    expect(res!.steps.length).toBeGreaterThanOrEqual(1);
    expect(res!.totalCleared).toBeGreaterThanOrEqual(8);
    expect(store.getSnapshot().level.score).toBeGreaterThan(before.level.score);
    expect(store.getSnapshot().level.movesLeft).toBe(before.level.movesLeft); // active skill costs 0 moves
    expect(store.getSnapshot().abilityCharges.cat_tabby).toBe(0);

    // 2. bomb_3x3 (cat_berry)
    chargeCatToFull('cat_berry');
    before = store.getSnapshot();
    res = store.activateCatAbility('cat_berry');
    expect(res).not.toBeNull();
    expect(res!.totalCleared).toBeGreaterThanOrEqual(9);
    expect(store.getSnapshot().level.score).toBeGreaterThan(before.level.score);
    expect(store.getSnapshot().level.movesLeft).toBe(before.level.movesLeft);
    expect(store.getSnapshot().abilityCharges.cat_berry).toBe(0);

    // 3. clear_color (cat_plum)
    chargeCatToFull('cat_plum');
    overwriteGridWithPattern(store.getSnapshot().board, [
      'kpkmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'pmkpmkpm',
      'kpmkpmkp',
    ]);
    before = store.getSnapshot();
    const plumCount = before.board.flat().filter((t) => t?.kind === 'plum').length;
    expect(plumCount).toBeGreaterThan(0);
    res = store.activateCatAbility('cat_plum');
    expect(res).not.toBeNull();
    expect(res!.totalCleared).toBeGreaterThanOrEqual(plumCount);
    expect(store.getSnapshot().level.collectedByKind.plum).toBeGreaterThanOrEqual(
      before.level.collectedByKind.plum + plumCount,
    );
    expect(store.getSnapshot().abilityCharges.cat_plum).toBe(0);

    // 4. convert_color (cat_mint)
    chargeCatToFull('cat_mint');
    // Ensure board has plenty of non-mint tiles with deterministic conversion outcome
    overwriteGridWithPattern(store.getSnapshot().board, [
      'kpkmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'kpmkpmkp',
      'mmpbkpms',
    ]);
    const mintBeforeConvert = store
      .getSnapshot()
      .board.flat()
      .filter((t) => t?.kind === 'mint').length;
    const scoreBeforeConvert = store.getSnapshot().level.score;
    res = store.activateCatAbility('cat_mint');
    expect(res).not.toBeNull();
    expect(res!.valid).toBe(true);
    const mintAfterConvert = store
      .getSnapshot()
      .board.flat()
      .filter((t) => t?.kind === 'mint').length;
    // Either converted tiles increased mint count on board OR formed a match and raised score/cleared
    expect(
      mintAfterConvert !== mintBeforeConvert ||
        store.getSnapshot().level.score > scoreBeforeConvert,
    ).toBe(true);
    expect(store.getSnapshot().abilityCharges.cat_mint).toBe(0);

    // 5. add_moves (cat_sky)
    chargeCatToFull('cat_sky');
    before = store.getSnapshot();
    res = store.activateCatAbility('cat_sky');
    expect(res).not.toBeNull();
    expect(store.getSnapshot().level.movesLeft).toBe(
      before.level.movesLeft + CAT_BY_ID.get('cat_sky')!.ability.active.basePower,
    );
    expect(store.getSnapshot().abilityCharges.cat_sky).toBe(0);
  });
});
