import { GAME_CONFIG } from '../config.ts';
import type { Rng } from '../core/rng.ts';
import type {
  BannerDefinition,
  CatalogItemKind,
  GachaPityState,
  OwnedCat,
  OwnedGameDisc,
  OwnedHome,
  OwnedHomeItem,
  PullEntry,
  Rarity,
  RouletteSlice,
  UnifiedCatalogItem,
} from '../core/types.ts';
import { STARTER_HOME_ID } from '../home/catalog.ts';
import { UNIFIED_ITEM_BY_ID, UNIFIED_ROULETTE_POOL } from './catalog.ts';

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

function getPoolByRarity(
  banner: BannerDefinition,
  rarity: Rarity,
): UnifiedCatalogItem[] {
  const matches: UnifiedCatalogItem[] = [];
  for (const id of banner.pool) {
    const item = UNIFIED_ITEM_BY_ID.get(id);
    if (item && item.rarity === rarity) matches.push(item);
  }
  if (matches.length > 0) return matches;

  return banner.pool
    .map((id) => UNIFIED_ITEM_BY_ID.get(id))
    .filter((item): item is UnifiedCatalogItem => item !== undefined);
}

export interface PullHomeStateInput {
  ownedHomeItems?: Record<string, OwnedHomeItem>;
  unlockedHomes?: Record<string, OwnedHome>;
  ownedDiscs?: Record<string, OwnedGameDisc>;
}

export interface PullBatchResult {
  entries: PullEntry[];
  pity: GachaPityState;
  collection: Record<string, OwnedCat>;
  ownedHomeItems: Record<string, OwnedHomeItem>;
  unlockedHomes: Record<string, OwnedHome>;
  ownedDiscs: Record<string, OwnedGameDisc>;
  totalCoinsGranted: number;
}

export function performPulls(
  count: number,
  banner: BannerDefinition,
  currentPity: GachaPityState,
  currentCollection: Record<string, OwnedCat>,
  rng: Rng,
  homeState?: PullHomeStateInput,
): PullBatchResult {
  const pity: GachaPityState = { ...currentPity };
  const collection: Record<string, OwnedCat> = Object.fromEntries(
    Object.entries(currentCollection).map(([id, owned]) => [id, { ...owned }]),
  );
  const ownedHomeItems: Record<string, OwnedHomeItem> = Object.fromEntries(
    Object.entries(homeState?.ownedHomeItems ?? {}).map(([id, owned]) => [
      id,
      { ...owned },
    ]),
  );
  const rawHomes = homeState?.unlockedHomes ?? {
    [STARTER_HOME_ID]: { id: STARTER_HOME_ID, tier: 1 },
  };
  const unlockedHomes: Record<string, OwnedHome> = Object.fromEntries(
    Object.entries(rawHomes).map(([id, owned]) => [id, { ...owned }]),
  );
  if (!unlockedHomes[STARTER_HOME_ID]) {
    unlockedHomes[STARTER_HOME_ID] = { id: STARTER_HOME_ID, tier: 1 };
  }
  const ownedDiscs: Record<string, OwnedGameDisc> = Object.fromEntries(
    Object.entries(homeState?.ownedDiscs ?? {}).map(([id, owned]) => [
      id,
      { ...owned },
    ]),
  );

  const entries: PullEntry[] = [];
  let totalCoinsGranted = 0;
  const maxItemTier = GAME_CONFIG.economy.maxItemTier;

  for (let i = 0; i < count; i++) {
    const { rarity, triggeredPity } = pickRarity(banner, pity, rng);
    const pool = getPoolByRarity(banner, rarity);
    const item = rng.pick(pool);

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

    let isNew = false;
    let shardsGranted = 0;
    let coinsGranted = 0;
    let upgradedTier: number | null = null;

    if (item.kind === 'cat') {
      const existing = collection[item.id];
      isNew = !existing;
      if (existing) {
        shardsGranted = GAME_CONFIG.gacha.duplicateShards[item.rarity];
        coinsGranted = GAME_CONFIG.economy.duplicateCatCoins[item.rarity];
        collection[item.id] = {
          ...existing,
          count: existing.count + 1,
          shards: existing.shards + shardsGranted,
        };
      } else {
        collection[item.id] = {
          id: item.id,
          count: 1,
          shards: 0,
          level: 1,
          unlockedVia: 'gacha',
        };
      }
    } else if (item.kind === 'home') {
      const existing = unlockedHomes[item.id];
      isNew = !existing;
      if (!existing) {
        unlockedHomes[item.id] = { id: item.id, tier: 1 };
      } else if (existing.tier < maxItemTier) {
        const nextTier = existing.tier + 1;
        upgradedTier = nextTier;
        coinsGranted = GAME_CONFIG.economy.duplicateItemCoins[item.rarity];
        unlockedHomes[item.id] = { ...existing, tier: nextTier };
      } else {
        coinsGranted = Math.round(
          GAME_CONFIG.economy.duplicateItemCoins[item.rarity] * 1.5,
        );
      }
    } else if (item.kind === 'disc') {
      const existing = ownedDiscs[item.id];
      isNew = !existing;
      if (!existing) {
        ownedDiscs[item.id] = { id: item.id, tier: 1 };
      } else if (existing.tier < maxItemTier) {
        const nextTier = existing.tier + 1;
        upgradedTier = nextTier;
        coinsGranted = GAME_CONFIG.economy.duplicateItemCoins[item.rarity];
        ownedDiscs[item.id] = { ...existing, tier: nextTier };
      } else {
        coinsGranted = Math.round(
          GAME_CONFIG.economy.duplicateItemCoins[item.rarity] * 1.5,
        );
      }
    } else {
      const existing = ownedHomeItems[item.id];
      isNew = !existing;
      if (!existing) {
        ownedHomeItems[item.id] = { id: item.id, tier: 1 };
      } else if (existing.tier < maxItemTier) {
        const nextTier = existing.tier + 1;
        upgradedTier = nextTier;
        coinsGranted = GAME_CONFIG.economy.duplicateItemCoins[item.rarity];
        ownedHomeItems[item.id] = { ...existing, tier: nextTier };
      } else {
        coinsGranted = Math.round(
          GAME_CONFIG.economy.duplicateItemCoins[item.rarity] * 1.5,
        );
      }
    }

    totalCoinsGranted += coinsGranted;

    entries.push({
      cat: item.kind === 'cat' ? item.cat : undefined,
      rarity: item.rarity,
      item,
      isNew,
      shardsGranted,
      coinsGranted,
      upgradedTier,
      triggeredPity,
    });
  }

  return {
    entries,
    pity,
    collection,
    ownedHomeItems,
    unlockedHomes,
    ownedDiscs,
    totalCoinsGranted,
  };
}

const RARITY_RANK: Record<Rarity, number> = {
  common: 1,
  rare: 2,
  sr: 3,
  ssr: 4,
};

export function selectFeaturedPullEntry(entries: readonly PullEntry[]): PullEntry {
  if (entries.length === 0) {
    throw new Error('selectFeaturedPullEntry requires at least one entry');
  }
  let best = entries[0];
  for (let i = 1; i < entries.length; i++) {
    const candidate = entries[i];
    const rankDiff = RARITY_RANK[candidate.rarity] - RARITY_RANK[best.rarity];
    if (rankDiff > 0) {
      best = candidate;
      continue;
    }
    if (rankDiff === 0 && candidate.isNew && !best.isNew) {
      best = candidate;
    }
  }
  return best;
}

export function buildRouletteSlices(
  awardedItem: UnifiedCatalogItem,
  pool: readonly UnifiedCatalogItem[] = UNIFIED_ROULETTE_POOL,
  rng: Rng,
  sliceCount = GAME_CONFIG.gacha.rouletteSliceCount,
): { slices: RouletteSlice[]; targetIndex: number } {
  const effectivePool = pool.length > 0 ? pool : [awardedItem];
  const targetIndex = rng.nextInt(sliceCount);

  const byKind: Record<CatalogItemKind, UnifiedCatalogItem[]> = {
    cat: [],
    furniture: [],
    scratcher: [],
    toy: [],
    home: [],
    disc: [],
  };
  for (const item of effectivePool) {
    byKind[item.kind].push(item);
  }

  const pickFiller = (
    preferredKinds: readonly CatalogItemKind[],
    usedIds: Set<string>,
  ): UnifiedCatalogItem => {
    for (const kind of preferredKinds) {
      const candidates = byKind[kind].filter(
        (it) => it.id !== awardedItem.id && !usedIds.has(it.id),
      );
      if (candidates.length > 0) {
        return rng.pick(candidates);
      }
    }
    const anyUnused = effectivePool.filter(
      (it) => it.id !== awardedItem.id && !usedIds.has(it.id),
    );
    if (anyUnused.length > 0) {
      return rng.pick(anyUnused);
    }
    return rng.pick(effectivePool);
  };

  // Balanced category template for filler slots so the wheel always displays the mixed pool
  const desiredKindSchedule: CatalogItemKind[] = [
    'cat',
    'furniture',
    'disc',
    'scratcher',
    'toy',
    'home',
    'cat',
    'disc',
    'cat',
    'toy',
    'scratcher',
    'home',
  ];

  const fillers: UnifiedCatalogItem[] = [];
  const usedIds = new Set<string>([awardedItem.id]);
  for (let i = 0; i < sliceCount - 1; i++) {
    const preferred = desiredKindSchedule[i % desiredKindSchedule.length];
    const picked = pickFiller(
      [preferred, 'cat', 'furniture', 'scratcher', 'toy', 'home'],
      usedIds,
    );
    usedIds.add(picked.id);
    fillers.push(picked);
  }

  // Deterministic Fisher-Yates shuffle on fillers so slice placement isn't predictable
  for (let i = fillers.length - 1; i > 0; i--) {
    const j = rng.nextInt(i + 1);
    const tmp = fillers[i];
    fillers[i] = fillers[j];
    fillers[j] = tmp;
  }

  const slices: RouletteSlice[] = [];
  let fillerIdx = 0;
  for (let i = 0; i < sliceCount; i++) {
    const sliceItem = i === targetIndex ? awardedItem : fillers[fillerIdx++];
    slices.push({
      index: i,
      item: sliceItem,
      rarity: sliceItem.rarity,
    });
  }

  return { slices, targetIndex };
}

export function computeWheelSpinTargetDeg(
  currentDeg: number,
  targetIndex: number,
  sliceCount = GAME_CONFIG.gacha.rouletteSliceCount,
  extraSpins = 5,
): number {
  const sliceDeg = 360 / sliceCount;
  const normalizedIndex = ((targetIndex % sliceCount) + sliceCount) % sliceCount;
  const normTarget = (360 - ((normalizedIndex * sliceDeg) % 360)) % 360;
  const currentMod = ((currentDeg % 360) + 360) % 360;
  const deltaForward = (normTarget - currentMod + 360) % 360;
  return currentDeg + extraSpins * 360 + deltaForward;
}

export function getSliceIndexAtWheelAngle(
  angleDeg: number,
  sliceCount = GAME_CONFIG.gacha.rouletteSliceCount,
): number {
  const sliceDeg = 360 / sliceCount;
  const offsetDeg = (((-angleDeg) % 360) + 360) % 360;
  return Math.round(offsetDeg / sliceDeg) % sliceCount;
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
