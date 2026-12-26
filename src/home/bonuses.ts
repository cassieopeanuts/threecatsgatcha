import { GAME_CONFIG } from '../config.ts';
import type {
  CatHomeBonusSummary,
  HomeItemBonuses,
  OwnedCat,
  OwnedHome,
  OwnedHomeItem,
  RoomSlotId,
} from '../core/types.ts';
import { FURNISHING_BY_ID, HOME_BY_ID, STARTER_HOME_ID } from './catalog.ts';
import { ROOM_SLOT_BY_ID } from './room.ts';

export interface HomeBonusStateInput {
  collection: Record<string, OwnedCat>;
  unlockedHomes: Record<string, OwnedHome>;
  equippedHomeId: string;
  ownedHomeItems: Record<string, OwnedHomeItem>;
  placedItems: Partial<Record<RoomSlotId, string>>;
}

function clampTier(tier: number | undefined): number {
  if (typeof tier !== 'number' || !Number.isFinite(tier)) return 1;
  return Math.max(1, Math.min(GAME_CONFIG.economy.maxItemTier, Math.trunc(tier)));
}

export function scaleComfortValue(baseComfort: number, tier: number): number {
  const clampedTier = clampTier(tier);
  if (clampedTier <= 1) return baseComfort;
  return (
    baseComfort +
    (clampedTier - 1) * Math.max(3, Math.round(baseComfort * 0.4))
  );
}

export function scalePercentageBonus(basePct: number, tier: number): number {
  if (basePct <= 0) return 0;
  const clampedTier = clampTier(tier);
  if (clampedTier <= 1) return basePct;
  return (
    basePct +
    (clampedTier - 1) * Math.max(2, Math.round(basePct * 0.35))
  );
}

export function getEffectiveBonusesForTier(
  baseBonuses: HomeItemBonuses,
  tier: number,
): HomeItemBonuses {
  return {
    extraMoves: baseBonuses.extraMoves,
    scoreMultiplierPct: scalePercentageBonus(
      baseBonuses.scoreMultiplierPct,
      tier,
    ),
    coinBonusPct: scalePercentageBonus(baseBonuses.coinBonusPct, tier),
    startingCharge: baseBonuses.startingCharge,
    gachaDiscountPct: scalePercentageBonus(baseBonuses.gachaDiscountPct, tier),
  };
}

export function getHomeComfortScore(state: HomeBonusStateInput): number {
  let comfort = 0;

  // 1. Owned cats contribute 2 + (level - 1) each
  for (const owned of Object.values(state.collection)) {
    const level = Math.max(1, Math.trunc(owned.level || 1));
    comfort += 2 + (level - 1);
  }

  // 2. Equipped home contributes scaled comfort
  const homeDef =
    HOME_BY_ID.get(state.equippedHomeId) ?? HOME_BY_ID.get(STARTER_HOME_ID);
  if (homeDef) {
    const homeTier = clampTier(state.unlockedHomes[homeDef.id]?.tier);
    comfort += scaleComfortValue(homeDef.comfortValue, homeTier);
  }

  // 3. Placed furnishings (deduplicated across slots) contribute scaled comfort
  const seenItemIds = new Set<string>();
  for (const [slotKey, itemId] of Object.entries(state.placedItems)) {
    if (!itemId || seenItemIds.has(itemId)) continue;
    const slotSpec = ROOM_SLOT_BY_ID.get(slotKey as RoomSlotId);
    const itemDef = FURNISHING_BY_ID.get(itemId);
    const ownedItem = state.ownedHomeItems[itemId];
    if (!slotSpec || !itemDef || !ownedItem) continue;
    if (itemDef.kind !== slotSpec.category) continue;

    seenItemIds.add(itemId);
    comfort += scaleComfortValue(itemDef.comfortValue, ownedItem.tier);
  }

  return comfort;
}

export function computeCatHomeBonuses(
  state: HomeBonusStateInput,
): CatHomeBonusSummary {
  const comfort = getHomeComfortScore(state);
  const comfortMoveTier: 0 | 1 | 2 =
    comfort >= 150 ? 2 : comfort >= 50 ? 1 : 0;

  let extraMoves = comfortMoveTier;
  let scoreMultiplierPct = Math.floor(comfort / 10);
  let coinBonusPct = 0;
  let startingCharge = 0;
  let gachaDiscountPct = 0;

  const homeDef =
    HOME_BY_ID.get(state.equippedHomeId) ?? HOME_BY_ID.get(STARTER_HOME_ID);
  if (homeDef) {
    const homeTier = clampTier(state.unlockedHomes[homeDef.id]?.tier);
    const scaled = getEffectiveBonusesForTier(homeDef.bonuses, homeTier);
    extraMoves += scaled.extraMoves;
    scoreMultiplierPct += scaled.scoreMultiplierPct;
    coinBonusPct += scaled.coinBonusPct;
    startingCharge += scaled.startingCharge;
    gachaDiscountPct += scaled.gachaDiscountPct;
  }

  const seenItemIds = new Set<string>();
  for (const [slotKey, itemId] of Object.entries(state.placedItems)) {
    if (!itemId || seenItemIds.has(itemId)) continue;
    const slotSpec = ROOM_SLOT_BY_ID.get(slotKey as RoomSlotId);
    const itemDef = FURNISHING_BY_ID.get(itemId);
    const ownedItem = state.ownedHomeItems[itemId];
    if (!slotSpec || !itemDef || !ownedItem) continue;
    if (itemDef.kind !== slotSpec.category) continue;

    seenItemIds.add(itemId);
    const scaled = getEffectiveBonusesForTier(itemDef.bonuses, ownedItem.tier);
    extraMoves += scaled.extraMoves;
    scoreMultiplierPct += scaled.scoreMultiplierPct;
    coinBonusPct += scaled.coinBonusPct;
    startingCharge += scaled.startingCharge;
    gachaDiscountPct += scaled.gachaDiscountPct;
  }

  return {
    comfort,
    comfortMoveTier,
    extraMoves,
    scoreMultiplierPct,
    coinBonusPct,
    startingCharge,
    gachaDiscountPct: Math.min(
      GAME_CONFIG.economy.maxGachaDiscountPct,
      gachaDiscountPct,
    ),
  };
}

export function getEffectiveSpinCoinCost(gachaDiscountPct: number): number {
  const clampedPct = Math.max(
    0,
    Math.min(GAME_CONFIG.economy.maxGachaDiscountPct, gachaDiscountPct),
  );
  return Math.max(
    GAME_CONFIG.economy.minSpinCoinCost,
    Math.round(GAME_CONFIG.economy.spinCoinCost * (1 - clampedPct / 100)),
  );
}
