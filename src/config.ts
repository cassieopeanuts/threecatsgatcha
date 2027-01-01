import type { Rarity, TileKind } from './core/types.ts';

export const GAME_CONFIG = {
  board: {
    rows: 8,
    cols: 8,
    minMatch: 3,
    tileKinds: ['sun', 'mint', 'berry', 'sky', 'plum'] as TileKind[],
  },
  rewards: {
    scorePerTile: 50,
    comboMultiplierStep: 0.5,
  },
  gacha: {
    spinsPerAd: 1,
    extraMovesPerAd: 5,
    singlePullCostSpins: 1,
    tenPullCostSpins: 10,
    hardPitySR: 10,
    hardPitySSR: 50,
    maxCatLevel: 5,
    maxEquippedCats: 2,
    upgradeShardBaseCost: 10, // cost = level * 10 shards
    rouletteSliceCount: 12,
    duplicateShards: {
      common: 5,
      rare: 15,
      sr: 40,
      ssr: 100,
    } as Record<Rarity, number>,
  },
  economy: {
    startingCoins: 0,
    coinsPerClearedTile: 2,
    levelFirstClearCoinMultiplier: 25,
    levelRepeatWinCoins: 15,
    spinCoinCost: 100,
    minSpinCoinCost: 50,
    maxItemTier: 3,
    maxResidentCats: 6,
    maxGachaDiscountPct: 40,
    duplicateCatCoins: {
      common: 15,
      rare: 35,
      sr: 80,
      ssr: 200,
    } as Record<Rarity, number>,
    duplicateItemCoins: {
      common: 20,
      rare: 50,
      sr: 120,
      ssr: 300,
    } as Record<Rarity, number>,
  },
  progression: {
    basePawPoints: 10,
    pawXpMaxCap: 250_000,
  },
  arcade: {
    maxLives: 3,
    lockoutMs: 24 * 60 * 60 * 1000,
  },
  storageKey: 'threecatsgatcha.save.v2',
} as const;
