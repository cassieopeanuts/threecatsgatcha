import type { CatDefinition, OwnedCat, Rarity, TileKind } from '../core/types.ts';
import { PAW_XP_MAX_CAP } from './catalog.ts';

export interface CatBattleStats {
  maxHp: number;
  attack: number;
  defense: number;
  speed: number;
  critPct: number;
  pawRank: number;
  powerScore: number;
}

const RARITY_BASE_STATS: Record<
  Rarity,
  { hp: number; atk: number; def: number; spd: number; crit: number }
> = {
  common: { hp: 90, atk: 16, def: 8, spd: 5, crit: 6 },
  rare: { hp: 105, atk: 19, def: 10, spd: 6, crit: 8 },
  sr: { hp: 122, atk: 23, def: 12, spd: 7, crit: 11 },
  ssr: { hp: 142, atk: 28, def: 14, spd: 8, crit: 14 },
};

const ELEMENT_STAT_BONUS: Record<
  TileKind,
  { hp: number; atk: number; def: number; spd: number; crit: number }
> = {
  sun: { hp: 0, atk: 2, def: 0, spd: 0, crit: 2 },
  mint: { hp: 10, atk: 0, def: 2, spd: 0, crit: 0 },
  berry: { hp: 0, atk: 3, def: 0, spd: 1, crit: 0 },
  sky: { hp: 0, atk: 0, def: 0, spd: 2, crit: 2 },
  plum: { hp: 0, atk: 2, def: 2, spd: 0, crit: 0 },
};

export function xpForPowerRank(rank: number): number {
  const n = Math.max(0, Math.floor(rank));
  return (250 * n * (n + 1)) / 2;
}

export function getPowerRankFromXp(xp: number): number {
  const safeXp = Math.max(
    0,
    Math.min(PAW_XP_MAX_CAP, Number.isFinite(xp) ? Math.floor(xp) : 0),
  );
  let rank = Math.floor((-1 + Math.sqrt(1 + (8 * safeXp) / 250)) / 2);
  while (xpForPowerRank(rank + 1) <= safeXp) {
    rank++;
  }
  while (rank > 0 && xpForPowerRank(rank) > safeXp) {
    rank--;
  }
  return rank;
}

export function getNextRankXp(xp: number): number {
  const rank = getPowerRankFromXp(xp);
  return Math.min(PAW_XP_MAX_CAP, xpForPowerRank(rank + 1));
}

export function getCatBattleStats(
  cat: CatDefinition,
  owned: OwnedCat | undefined,
  xp: number,
  homeComfort: number,
): CatBattleStats {
  const base = RARITY_BASE_STATS[cat.rarity];
  const elem = ELEMENT_STAT_BONUS[cat.element];
  const catLevel = Math.max(1, owned?.level ?? 1);
  const pawRank = getPowerRankFromXp(xp);
  const safeComfort = Math.max(0, Number.isFinite(homeComfort) ? homeComfort : 0);

  const levelMult = 1 + (catLevel - 1) * 0.14;
  const comfortMult = 1 + Math.min(0.35, safeComfort * 0.0015);

  const maxHp = Math.round(
    (base.hp + elem.hp + pawRank * 6) * levelMult * comfortMult,
  );
  const attack = Math.round(
    (base.atk + elem.atk + pawRank * 1.4) * levelMult * comfortMult,
  );
  const defense = Math.round(
    (base.def + elem.def + pawRank * 0.65) * levelMult * comfortMult,
  );
  const speed = Math.round(
    base.spd +
      elem.spd +
      Math.floor((catLevel - 1) * 0.5) +
      Math.floor(pawRank / 6) +
      Math.floor(safeComfort / 80),
  );
  const critPct = Math.min(
    45,
    Math.round(
      (base.crit +
        elem.crit +
        (catLevel - 1) * 1.5 +
        pawRank * 0.35 +
        Math.min(6, safeComfort * 0.03)) *
        10,
    ) / 10,
  );

  const powerScore = Math.round(
    maxHp * 0.8 + attack * 6 + defense * 4 + speed * 5 + critPct * 2,
  );

  return {
    maxHp,
    attack,
    defense,
    speed,
    critPct,
    pawRank,
    powerScore,
  };
}
