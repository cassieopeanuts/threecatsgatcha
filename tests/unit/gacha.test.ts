import { describe, expect, it } from 'vitest';
import { GAME_CONFIG } from '../../src/config.ts';
import { createRng } from '../../src/core/rng.ts';
import type {
  BoardGrid,
  GachaPityState,
  OwnedCat,
  OwnedHome,
  OwnedHomeItem,
  PullEntry,
  Rarity,
  Tile,
  TileKind,
} from '../../src/core/types.ts';
import {
  CAT_CATALOG,
  PAW_UNLOCK_TARGETS,
  STANDARD_BANNER,
  UNIFIED_ITEM_BY_ID,
  UNIFIED_ROULETTE_POOL,
} from '../../src/gacha/catalog.ts';
import {
  buildRouletteSlices,
  canUpgradeOwnedCat,
  computeWheelSpinTargetDeg,
  getSliceIndexAtWheelAngle,
  getUpgradeShardCost,
  performPulls,
  selectFeaturedPullEntry,
  upgradeOwnedCat,
} from '../../src/gacha/roller.ts';
import {
  FURNISHING_CATALOG,
  HOME_CATALOG,
  STARTER_HOME_ID,
} from '../../src/home/catalog.ts';
import { GameStore } from '../../src/state/gameState.ts';

let gachaTileId = 30_000;
function tile(kind: TileKind): Tile {
  return { id: gachaTileId++, kind };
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

describe('gacha, paw-progress unlocking, pity, and upgrades', () => {
  it('enforces strict rarity unlock threshold ordering: common < rare < sr < ssr across all catalog cats', () => {
    const byRarity = {
      common: CAT_CATALOG.filter((c) => c.rarity === 'common'),
      rare: CAT_CATALOG.filter((c) => c.rarity === 'rare'),
      sr: CAT_CATALOG.filter((c) => c.rarity === 'sr'),
      ssr: CAT_CATALOG.filter((c) => c.rarity === 'ssr'),
    };

    expect(byRarity.common.length).toBeGreaterThan(0);
    expect(byRarity.rare.length).toBeGreaterThan(0);
    expect(byRarity.sr.length).toBeGreaterThan(0);
    expect(byRarity.ssr.length).toBeGreaterThan(0);

    const maxCommon = Math.max(...byRarity.common.map((c) => c.pawUnlockTarget));
    const minRare = Math.min(...byRarity.rare.map((c) => c.pawUnlockTarget));
    const maxRare = Math.max(...byRarity.rare.map((c) => c.pawUnlockTarget));
    const minSR = Math.min(...byRarity.sr.map((c) => c.pawUnlockTarget));
    const maxSR = Math.max(...byRarity.sr.map((c) => c.pawUnlockTarget));
    const minSSR = Math.min(...byRarity.ssr.map((c) => c.pawUnlockTarget));

    expect(maxCommon).toBeLessThan(minRare);
    expect(maxRare).toBeLessThan(minSR);
    expect(maxSR).toBeLessThan(minSSR);

    // Every rare > every common, every sr > every rare, every ssr > every sr
    for (const rareCat of byRarity.rare) {
      for (const commonCat of byRarity.common) {
        expect(rareCat.pawUnlockTarget).toBeGreaterThan(commonCat.pawUnlockTarget);
      }
    }
    for (const srCat of byRarity.sr) {
      for (const rareCat of byRarity.rare) {
        expect(srCat.pawUnlockTarget).toBeGreaterThan(rareCat.pawUnlockTarget);
      }
    }
    for (const ssrCat of byRarity.ssr) {
      for (const srCat of byRarity.sr) {
        expect(ssrCat.pawUnlockTarget).toBeGreaterThan(srCat.pawUnlockTarget);
      }
    }

    expect(PAW_UNLOCK_TARGETS).toEqual({
      common: 20,
      rare: 60,
      sr: 180,
      ssr: 500,
    });
  });

  it('increments pawProgress only for unowned matching-element cats, unlocks at threshold, acknowledges, and persists across losses', () => {
    const store = new GameStore({ rng: createRng(505), skipStorage: true });
    const startSnap = store.getSnapshot();

    // Starter state: cat_tabby owned & equipped, others unowned at 0
    expect(startSnap.collection.cat_tabby).toBeDefined();
    expect(startSnap.collection.cat_tabby.unlockedVia).toBe('starter');
    expect(startSnap.collection.cat_mint).toBeUndefined();
    expect(startSnap.pawProgress.cat_mint).toBe(0);

    // Clear 3 'mint' paws at row 0 -> only mint-element unowned cats (cat_mint, cat_sage) should advance,
    // and already-owned cat_tabby or non-mint cats (cat_berry, cat_sky, cat_plum) should remain 0.
    const setTopRowMintClear = () => {
      overwriteGridWithPattern(store.getSnapshot().board, [
        'mmpkpmkp',
        'kpmmkpmk',
        'mkpmkpmk',
        'pmkpmkpm',
        'kpmkpmkp',
        'mkpmkpmk',
        'pmkpmkpm',
        'kpmkpmkp',
      ]);
    };
    setTopRowMintClear();
    const res = store.attemptSwap({ row: 0, col: 2 }, { row: 1, col: 2 });
    expect(res.valid).toBe(true);

    const afterMintSwap = store.getSnapshot();
    const mintCleared = afterMintSwap.level.collectedByKind.mint;
    expect(mintCleared).toBeGreaterThanOrEqual(3);
    expect(afterMintSwap.pawProgress.cat_mint).toBe(mintCleared);
    expect(afterMintSwap.pawProgress.cat_sage).toBe(mintCleared);
    expect(afterMintSwap.pawProgress.cat_tabby).toBe(0); // already owned -> stays 0
    expect(afterMintSwap.pawProgress.cat_berry).toBe(afterMintSwap.level.collectedByKind.berry);

    // Now drive mint clears until cat_mint reaches >= 20 (PAW_UNLOCK_TARGETS.common)
    // and verify it unlocks, then keep losing the level to verify pawProgress persists across loss & retry.
    while (!store.getSnapshot().collection.cat_mint && store.getSnapshot().level.movesLeft > 0) {
      setTopRowMintClear();
      store.attemptSwap({ row: 0, col: 2 }, { row: 1, col: 2 });
    }

    const unlockedSnap = store.getSnapshot();
    expect(unlockedSnap.collection.cat_mint).toBeDefined();
    expect(unlockedSnap.collection.cat_mint.unlockedVia).toBe('paws');
    expect(unlockedSnap.collection.cat_mint.level).toBe(1);
    expect(unlockedSnap.newlyUnlockedCatIds).toContain('cat_mint');
    expect(unlockedSnap.pawProgress.cat_sage).toBeGreaterThanOrEqual(20);
    expect(unlockedSnap.collection.cat_sage).toBeUndefined(); // rare requires 60

    store.acknowledgeUnlocks();
    expect(store.getSnapshot().newlyUnlockedCatIds).toEqual([]);

    // Spend remaining moves on mint at row 0 so Level 1 is lost (0 sun, 0 berry)
    while (store.getSnapshot().level.status === 'playing') {
      setTopRowMintClear();
      store.attemptSwap({ row: 0, col: 2 }, { row: 1, col: 2 });
    }

    const lostSnap = store.getSnapshot();
    expect(lostSnap.level.status).toBe('lost');
    const sageProgressAtLoss = lostSnap.pawProgress.cat_sage;
    expect(sageProgressAtLoss).toBeGreaterThanOrEqual(20);

    // Retry level -> pawProgress and unlocked collection persist!
    expect(store.retryLevel()).toBe(true);
    const retrySnap = store.getSnapshot();
    expect(retrySnap.level.status).toBe('playing');
    expect(retrySnap.pawProgress.cat_sage).toBe(sageProgressAtLoss);
    expect(retrySnap.collection.cat_mint).toBeDefined();
  });

  it('defines a 45-item unified mixed pool (27 cats + 18 unlockable homes/furnishings) with cats and non-cats in every rarity', () => {
    expect(CAT_CATALOG).toHaveLength(27);
    expect(FURNISHING_CATALOG).toHaveLength(15);
    expect(HOME_CATALOG).toHaveLength(4);
    expect(UNIFIED_ROULETTE_POOL).toHaveLength(45);
    expect(STANDARD_BANNER.pool).toHaveLength(45);
    expect(UNIFIED_ITEM_BY_ID.has(STARTER_HOME_ID)).toBe(false);

    const rarities: Rarity[] = ['common', 'rare', 'sr', 'ssr'];
    for (const rarity of rarities) {
      const items = UNIFIED_ROULETTE_POOL.filter((it) => it.rarity === rarity);
      expect(items.some((it) => it.kind === 'cat')).toBe(true);
      expect(items.some((it) => it.kind !== 'cat')).toBe(true);
    }
  });

  it('performPulls enforces weighted rarity rates, mixed-pool draws, SR/SSR hard pity, shards, coins, and tier 1->2->3 upgrades', () => {
    // 1. Weighted rarity sanity across 400 pulls with deterministic RNG
    const counts = { common: 0, rare: 0, sr: 0, ssr: 0 };
    const kinds = new Set<string>();
    const batch = performPulls(
      400,
      STANDARD_BANNER,
      { sinceSR: 0, sinceSSR: 0, totalPulls: 0 },
      {},
      createRng(2025),
    );
    expect(batch.entries).toHaveLength(400);
    expect(typeof batch.totalCoinsGranted).toBe('number');
    expect(batch.ownedHomeItems).toBeDefined();
    expect(batch.unlockedHomes[STARTER_HOME_ID]).toEqual({ id: STARTER_HOME_ID, tier: 1 });

    for (const entry of batch.entries) {
      counts[entry.rarity]++;
      kinds.add(entry.item.kind);
      expect(entry.rarity).toBe(entry.item.rarity);
      if (entry.item.kind === 'cat') {
        expect(entry.cat?.id).toBe(entry.item.id);
      } else {
        expect(entry.cat).toBeUndefined();
      }
    }
    expect(kinds.has('cat')).toBe(true);
    expect(kinds.has('furniture')).toBe(true);
    expect(kinds.has('scratcher')).toBe(true);
    expect(kinds.has('toy')).toBe(true);
    expect(kinds.has('home')).toBe(true);

    expect(batch.pity.totalPulls).toBe(400);
    expect(counts.common).toBeGreaterThan(counts.rare);
    expect(counts.rare).toBeGreaterThan(counts.sr);
    expect(counts.sr).toBeGreaterThan(0);
    expect(counts.ssr).toBeGreaterThanOrEqual(8); // 400/50 >= 8 via SSR hard pity alone

    // 2. SR hard pity triggers on 10th pull when sinceSR === 9 and sinceSSR < 49
    const srPityState: GachaPityState = { sinceSR: 9, sinceSSR: 9, totalPulls: 9 };
    const srResult = performPulls(
      1,
      STANDARD_BANNER,
      srPityState,
      {},
      createRng(1),
    );
    expect(srResult.entries[0].rarity).toBe('sr');
    expect(srResult.entries[0].triggeredPity).toBe('sr');
    expect(srResult.pity.sinceSR).toBe(0);
    expect(srResult.pity.sinceSSR).toBe(10);

    // 3. SSR hard pity triggers on 50th pull (takes precedence over SR pity)
    const ssrPityState: GachaPityState = { sinceSR: 9, sinceSSR: 49, totalPulls: 49 };
    const ssrResult = performPulls(
      1,
      STANDARD_BANNER,
      ssrPityState,
      {},
      createRng(1),
    );
    expect(ssrResult.entries[0].rarity).toBe('ssr');
    expect(ssrResult.entries[0].triggeredPity).toBe('ssr');
    expect(ssrResult.pity.sinceSSR).toBe(0);
    expect(ssrResult.pity.sinceSR).toBe(0);

    // 4. Duplicate conversion for BOTH cats and non-cat items (tier 1 -> 2 -> 3 + 1.5x max compensation)
    const allOwnedCats: Record<string, OwnedCat> = Object.fromEntries(
      CAT_CATALOG.map((cat) => [
        cat.id,
        { id: cat.id, count: 1, shards: 0, level: 1, unlockedVia: 'gacha' as const },
      ]),
    );
    const allOwnedTier1Items: Record<string, OwnedHomeItem> = Object.fromEntries(
      FURNISHING_CATALOG.map((item) => [item.id, { id: item.id, tier: 1 }]),
    );
    const allUnlockedTier1Homes: Record<string, OwnedHome> = Object.fromEntries(
      HOME_CATALOG.map((home) => [home.id, { id: home.id, tier: 1 }]),
    );

    const dupBatchTierUp = performPulls(
      60,
      STANDARD_BANNER,
      { sinceSR: 0, sinceSSR: 0, totalPulls: 0 },
      allOwnedCats,
      createRng(909),
      {
        ownedHomeItems: allOwnedTier1Items,
        unlockedHomes: allUnlockedTier1Homes,
      },
    );

    let sawCatDup = false;
    let sawItemTierUp = false;
    let expectedCoinsSum = 0;

    // Track per-item tiers as we inspect batch entries sequentially
    const tierTracker: Record<string, number> = Object.fromEntries([
      ...FURNISHING_CATALOG.map((it) => [it.id, 1]),
      ...HOME_CATALOG.map((h) => [h.id, 1]),
    ]);

    for (const entry of dupBatchTierUp.entries) {
      expect(entry.isNew).toBe(false);
      expectedCoinsSum += entry.coinsGranted;

      if (entry.item.kind === 'cat') {
        sawCatDup = true;
        expect(entry.shardsGranted).toBe(GAME_CONFIG.gacha.duplicateShards[entry.rarity]);
        expect(entry.coinsGranted).toBe(GAME_CONFIG.economy.duplicateCatCoins[entry.rarity]);
        expect(entry.upgradedTier).toBeNull();
      } else {
        const curTier = tierTracker[entry.item.id];
        const baseDupCoins = GAME_CONFIG.economy.duplicateItemCoins[entry.rarity];
        if (curTier < GAME_CONFIG.economy.maxItemTier) {
          sawItemTierUp = true;
          expect(entry.upgradedTier).toBe(curTier + 1);
          expect(entry.coinsGranted).toBe(baseDupCoins);
          tierTracker[entry.item.id] = curTier + 1;
        } else {
          expect(entry.upgradedTier).toBeNull();
          expect(entry.coinsGranted).toBe(Math.round(baseDupCoins * 1.5));
        }
      }
    }
    expect(sawCatDup).toBe(true);
    expect(sawItemTierUp).toBe(true);
    expect(dupBatchTierUp.totalCoinsGranted).toBe(expectedCoinsSum);

    // 5. All non-cat items already at max tier 3 -> always 1.5x coin compensation and null upgradedTier
    const allOwnedTier3Items: Record<string, OwnedHomeItem> = Object.fromEntries(
      FURNISHING_CATALOG.map((item) => [item.id, { id: item.id, tier: 3 }]),
    );
    const allUnlockedTier3Homes: Record<string, OwnedHome> = Object.fromEntries(
      HOME_CATALOG.map((home) => [home.id, { id: home.id, tier: 3 }]),
    );
    const maxTierDupBatch = performPulls(
      40,
      STANDARD_BANNER,
      { sinceSR: 0, sinceSSR: 0, totalPulls: 0 },
      allOwnedCats,
      createRng(910),
      {
        ownedHomeItems: allOwnedTier3Items,
        unlockedHomes: allUnlockedTier3Homes,
      },
    );
    let sawMaxNonCatDup = false;
    for (const entry of maxTierDupBatch.entries) {
      expect(entry.isNew).toBe(false);
      expect(entry.upgradedTier).toBeNull();
      if (entry.item.kind !== 'cat') {
        sawMaxNonCatDup = true;
        expect(entry.coinsGranted).toBe(
          Math.round(GAME_CONFIG.economy.duplicateItemCoins[entry.rarity] * 1.5),
        );
      }
    }
    expect(sawMaxNonCatDup).toBe(true);
  });

  it('buildRouletteSlices, selectFeaturedPullEntry, and wheel angle landing math are exact across all slices and boundary angles', () => {
    const awardedItem = UNIFIED_ITEM_BY_ID.get('cat_aurora')!;
    const { slices, targetIndex } = buildRouletteSlices(
      awardedItem,
      UNIFIED_ROULETTE_POOL,
      createRng(1234),
      12,
    );
    expect(slices).toHaveLength(12);
    expect(targetIndex).toBeGreaterThanOrEqual(0);
    expect(targetIndex).toBeLessThan(12);
    expect(slices[targetIndex].item.id).toBe(awardedItem.id);

    const sliceKinds = new Set(slices.map((s) => s.item.kind));
    expect(sliceKinds.has('cat')).toBe(true);
    expect(sliceKinds.has('furniture')).toBe(true);
    expect(sliceKinds.has('scratcher')).toBe(true);
    expect(sliceKinds.has('toy')).toBe(true);
    expect(sliceKinds.has('home')).toBe(true);

    // selectFeaturedPullEntry: highest rarity wins, tie-broken by isNew, then earliest index
    const commonOld: PullEntry = {
      rarity: 'common',
      item: UNIFIED_ITEM_BY_ID.get('cat_tabby')!,
      cat: UNIFIED_ITEM_BY_ID.get('cat_tabby')!.kind === 'cat'
        ? (UNIFIED_ITEM_BY_ID.get('cat_tabby') as { cat: NonNullable<PullEntry['cat']> }).cat
        : undefined,
      isNew: false,
      shardsGranted: 5,
      coinsGranted: 15,
      upgradedTier: null,
      triggeredPity: 'none',
    };
    const srDup: PullEntry = {
      rarity: 'sr',
      item: UNIFIED_ITEM_BY_ID.get('furn_tea_table')!,
      isNew: false,
      shardsGranted: 0,
      coinsGranted: 120,
      upgradedTier: 2,
      triggeredPity: 'none',
    };
    const srNew: PullEntry = {
      rarity: 'sr',
      item: UNIFIED_ITEM_BY_ID.get('home_berry_patisserie')!,
      isNew: true,
      shardsGranted: 0,
      coinsGranted: 0,
      upgradedTier: null,
      triggeredPity: 'sr',
    };
    const srNewSecond: PullEntry = {
      rarity: 'sr',
      item: UNIFIED_ITEM_BY_ID.get('cat_bamboo')!,
      isNew: true,
      shardsGranted: 0,
      coinsGranted: 0,
      upgradedTier: null,
      triggeredPity: 'none',
    };
    expect(selectFeaturedPullEntry([commonOld, srDup, srNew, srNewSecond])).toBe(srNew);

    // Wheel landing math across all 0..11 slices and boundary/floating-point angles
    const startAngles = [0, 47.5, 180, 359.999999, -45];
    for (const startDeg of startAngles) {
      for (let idx = 0; idx < 12; idx++) {
        const targetDeg = computeWheelSpinTargetDeg(startDeg, idx, 12, 5);
        expect(targetDeg).toBeGreaterThan(startDeg);
        expect(getSliceIndexAtWheelAngle(targetDeg, 12)).toBe(idx);
      }
    }

    // Explicit boundary/floating-point angle checks for getSliceIndexAtWheelAngle
    expect(getSliceIndexAtWheelAngle(0, 12)).toBe(0);
    expect(getSliceIndexAtWheelAngle(359.999999, 12)).toBe(0);
    expect(getSliceIndexAtWheelAngle(-0.000001, 12)).toBe(0);
    expect(getSliceIndexAtWheelAngle(180, 12)).toBe(6);
    expect(getSliceIndexAtWheelAngle(-45, 12)).toBe(2); // +45deg offset from slice 0 -> rounds to slice 2 (60deg) or slice 1 (30deg); Math.round(45/30) = 2
    expect(getSliceIndexAtWheelAngle(-30, 12)).toBe(1);
    expect(getSliceIndexAtWheelAngle(30, 12)).toBe(11);
  });

  it('GameStore.pull requires enough spins, deducts spins, and upgradeCat deducts shards from level 1 -> 5', () => {
    const store = new GameStore({ rng: createRng(606), skipStorage: true });
    expect(store.pull(1)).toBeNull();
    expect(store.pull(10)).toBeNull();

    // Verify upgradeOwnedCat math from level 1 -> 5 (10 + 20 + 30 + 40 = 100 shards total)
    let owned: OwnedCat = {
      id: 'cat_tabby',
      count: 1,
      shards: 100,
      level: 1,
      unlockedVia: 'starter',
    };
    for (let lvl = 1; lvl < GAME_CONFIG.gacha.maxCatLevel; lvl++) {
      expect(getUpgradeShardCost(lvl)).toBe(lvl * 10);
      expect(canUpgradeOwnedCat(owned)).toBe(true);
      const next = upgradeOwnedCat(owned);
      expect(next).not.toBeNull();
      owned = next!;
      expect(owned.level).toBe(lvl + 1);
    }
    expect(owned.level).toBe(5);
    expect(owned.shards).toBe(0);
    expect(canUpgradeOwnedCat(owned)).toBe(false);
    expect(upgradeOwnedCat(owned)).toBeNull();

    // Also test GameStore.upgradeCat with duplicate shards generated by GameStore.pull
    // Give spins via simulated ad watches (10 spins) and pull 10, then if needed pull more until a cat has >=10 shards
    const ssrStore = new GameStore({ rng: createRng(707), skipStorage: true });
    // Grant spins by using a mock rewarded adapter
    const grantSpins = async (n: number) => {
      for (let i = 0; i < n; i++) {
        await ssrStore.watchAdForSpin({
          providerId: 'test',
          isAvailable: async () => true,
          showRewardedVideo: async (placement) => ({
            status: 'rewarded',
            placement,
            rewardAmount: 1,
          }),
        });
      }
    };

    return grantSpins(30).then(() => {
      expect(ssrStore.getSnapshot().spins).toBe(30);
      const p10 = ssrStore.pull(10);
      expect(p10).toHaveLength(10);
      expect(ssrStore.getSnapshot().spins).toBe(20);

      ssrStore.pull(10);
      ssrStore.pull(10);
      expect(ssrStore.getSnapshot().spins).toBe(0);

      const snap = ssrStore.getSnapshot();
      const upgradable = Object.values(snap.collection).find((c) => canUpgradeOwnedCat(c));
      expect(upgradable).toBeDefined();
      const prevShards = upgradable!.shards;
      const prevLevel = upgradable!.level;

      expect(ssrStore.upgradeCat(upgradable!.id)).toBe(true);
      const afterUpgrade = ssrStore.getSnapshot().collection[upgradable!.id];
      expect(afterUpgrade.level).toBe(prevLevel + 1);
      expect(afterUpgrade.shards).toBe(prevShards - getUpgradeShardCost(prevLevel));
    });
  });
});
