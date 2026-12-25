import { GAME_CONFIG } from '../config.ts';
import type { Rng } from '../core/rng.ts';
import type {
  BannerDefinition,
  CatDefinition,
  GachaPityState,
  OwnedCat,
  PullEntry,
  Rarity,
} from '../core/types.ts';
import { CAT_BY_ID } from './catalog.ts';

function pickRarity(
  banner: BannerDefinition,
  pity: GachaPityState,
  rng: Rng,
): { rarity: Rarity; triggeredPity: 'none' | 'sr' | 'ssr' } {
  if (pity.sinceSSR + 1 >= GAME_CONFIG.gacha.hardPitySSR) {
    return { rarity: 'ssr', triggeredPity: 'ssr' };
  }
  if (pity.sinceSR + 1 >= GAME_CONFIG.gacha.hardPitySR) {
    return { rarity: 'sr', triggeredPity: 'sr' };
  }

  const roll = rng.next();
  const { ssr, sr, rare } = banner.rates;

  if (roll < ssr) return { rarity: 'ssr', triggeredPity: 'none' };
  if (roll < ssr + sr) return { rarity: 'sr', triggeredPity: 'none' };
  if (roll < ssr + sr + rare) return { rarity: 'rare', triggeredPity: 'none' };
  return { rarity: 'common', triggeredPity: 'none' };
}

function getPoolByRarity(banner: BannerDefinition, rarity: Rarity): CatDefinition[] {
  const matches: CatDefinition[] = [];
  for (const id of banner.pool) {
    const cat = CAT_BY_ID.get(id);
    if (cat && cat.rarity === rarity) matches.push(cat);
  }
  if (matches.length > 0) return matches;

  return banner.pool
    .map((id) => CAT_BY_ID.get(id))
    .filter((cat): cat is CatDefinition => cat !== undefined);
}

export interface PullBatchResult {
  entries: PullEntry[];
  pity: GachaPityState;
  collection: Record<string, OwnedCat>;
}

export function performPulls(
  count: number,
  banner: BannerDefinition,
  currentPity: GachaPityState,
  currentCollection: Record<string, OwnedCat>,
  rng: Rng,
): PullBatchResult {
  const pity: GachaPityState = { ...currentPity };
  const collection: Record<string, OwnedCat> = Object.fromEntries(
    Object.entries(currentCollection).map(([id, owned]) => [id, { ...owned }]),
  );
  const entries: PullEntry[] = [];

  for (let i = 0; i < count; i++) {
    const { rarity, triggeredPity } = pickRarity(banner, pity, rng);
    const pool = getPoolByRarity(banner, rarity);
    const cat = rng.pick(pool);

    pity.totalPulls++;
    if (rarity === 'ssr') {
      pity.sinceSSR = 0;
      pity.sinceSR = 0;
    } else if (rarity === 'sr') {
      pity.sinceSSR++;
      pity.sinceSR = 0;
    } else {
      pity.sinceSSR++;
      pity.sinceSR++;
    }

    const existing = collection[cat.id];
    const isNew = !existing;
    const shardsGranted = isNew ? 0 : GAME_CONFIG.gacha.duplicateShards[cat.rarity];

    collection[cat.id] = existing
      ? {
          ...existing,
          count: existing.count + 1,
          shards: existing.shards + shardsGranted,
        }
      : {
          id: cat.id,
          count: 1,
          shards: 0,
          level: 1,
          unlockedVia: 'gacha',
        };

    entries.push({ cat, isNew, shardsGranted, triggeredPity });
  }

  return { entries, pity, collection };
}

export function getUpgradeShardCost(currentLevel: number): number {
  return currentLevel * GAME_CONFIG.gacha.upgradeShardBaseCost;
}

export function canUpgradeOwnedCat(owned: OwnedCat): boolean {
  if (owned.level >= GAME_CONFIG.gacha.maxCatLevel) {
    return false;
  }
  return owned.shards >= getUpgradeShardCost(owned.level);
}

export function upgradeOwnedCat(owned: OwnedCat): OwnedCat | null {
  if (!canUpgradeOwnedCat(owned)) {
    return null;
  }
  const cost = getUpgradeShardCost(owned.level);
  return {
    ...owned,
    level: owned.level + 1,
    shards: owned.shards - cost,
  };
}
