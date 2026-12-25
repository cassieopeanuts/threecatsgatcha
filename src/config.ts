import type { Rarity, TileKind } from './core/types.ts';

export const GAME_CONFIG = {
  board: {
    rows: 8,
    cols: 8,
    minMatch: 3,
    tileKinds: ['sun', 'mint', 'berry', 'sky', 'plum'] as TileKind[],
  },
  rewards: {
    coinsPerTile: 5,
    comboMultiplierStep: 0.5,
    startingCoins: 300,
  },
  gacha: {
    singlePullCost: 100,
    tenPullCost: 900,
    hardPitySR: 10,
    hardPitySSR: 50,
    duplicateShards: {
      common: 5,
      rare: 15,
      sr: 40,
      ssr: 100,
    } as Record<Rarity, number>,
  },
  storageKey: 'threecatsgatcha.save.v1',
} as const;
