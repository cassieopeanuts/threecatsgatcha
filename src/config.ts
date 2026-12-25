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
    duplicateShards: {
      common: 5,
      rare: 15,
      sr: 40,
      ssr: 100,
    } as Record<Rarity, number>,
  },
  storageKey: 'threecatsgatcha.save.v2',
} as const;
