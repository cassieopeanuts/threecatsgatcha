import { isObjectiveMet } from '../core/levels.ts';
import type { BoardEffectRequest } from '../core/board.ts';
import type {
  ActiveSkillKind,
  BoardGrid,
  CatAbility,
  CatDefinition,
  CellCoord,
  LevelDefinition,
  LevelState,
  OwnedCat,
  PassiveBonusKind,
  TileKind,
} from '../core/types.ts';

export type { ActiveSkillKind, CatAbility, PassiveBonusKind };

export interface EquippedPassiveTotals {
  bonusMoves: number;
  scoreMultiplier: number;
  elementScoreBoosts: Record<TileKind, number>;
  pawYieldBoostByKind: Record<TileKind, number>;
}

export function getEffectivePassiveValue(
  ability: CatAbility,
  level: number,
): number {
  const clampedLevel = Math.max(1, level);
  return (
    ability.passive.baseValue +
    (clampedLevel - 1) * ability.passive.perLevelValue
  );
}

export function getEffectiveActivePower(
  ability: CatAbility,
  level: number,
): number {
  const clampedLevel = Math.max(1, level);
  if (ability.active.kind === 'add_moves' || ability.active.kind === 'convert_color') {
    return Math.round(ability.active.basePower + (clampedLevel - 1) * 0.5);
  }
  return ability.active.basePower;
}

export function aggregateEquippedPassives(
  equippedCatIds: readonly string[],
  collection: Record<string, OwnedCat>,
  catById: ReadonlyMap<string, CatDefinition>,
): EquippedPassiveTotals {
  const totals: EquippedPassiveTotals = {
    bonusMoves: 0,
    scoreMultiplier: 1,
    elementScoreBoosts: {
      sun: 0,
      mint: 0,
      berry: 0,
      sky: 0,
      plum: 0,
    },
    pawYieldBoostByKind: {
      sun: 0,
      mint: 0,
      berry: 0,
      sky: 0,
      plum: 0,
    },
  };

  for (const catId of equippedCatIds) {
    const owned = collection[catId];
    const cat = catById.get(catId);
    if (!owned || !cat) continue;

    const value = getEffectivePassiveValue(cat.ability, owned.level);
    const { kind, targetKind } = cat.ability.passive;

    switch (kind) {
      case 'bonus_moves':
        totals.bonusMoves += Math.round(value);
        break;
      case 'score_multiplier':
        totals.scoreMultiplier += value;
        break;
      case 'element_score_boost':
        if (targetKind) {
          totals.elementScoreBoosts[targetKind] += value;
        } else {
          for (const tileKind of Object.keys(totals.elementScoreBoosts) as TileKind[]) {
            totals.elementScoreBoosts[tileKind] += value;
          }
        }
        break;
      case 'paw_yield_boost': {
        const boost = Math.round(value);
        if (targetKind) {
          totals.pawYieldBoostByKind[targetKind] += boost;
        } else {
          for (const tileKind of Object.keys(totals.pawYieldBoostByKind) as TileKind[]) {
            totals.pawYieldBoostByKind[tileKind] += boost;
          }
        }
        break;
      }
    }
  }

  return totals;
}

function getUnmetObjectiveKinds(
  level: LevelDefinition,
  levelState: LevelState,
): Set<TileKind> {
  const kinds = new Set<TileKind>();
  for (const obj of level.objectives) {
    if (obj.type === 'collect_paw' && !isObjectiveMet(obj, levelState)) {
      kinds.add(obj.kind);
    }
  }
  return kinds;
}

export function chooseBestRowForClear(
  grid: BoardGrid,
  level: LevelDefinition,
  levelState: LevelState,
): number {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const wantedKinds = getUnmetObjectiveKinds(level, levelState);

  let bestRow = 0;
  let bestWanted = -1;
  let bestTotal = -1;

  for (let r = 0; r < rows; r++) {
    let wantedCount = 0;
    let totalCount = 0;
    for (let c = 0; c < cols; c++) {
      const tile = grid[r]?.[c];
      if (!tile) continue;
      totalCount++;
      if (wantedKinds.has(tile.kind)) {
        wantedCount++;
      }
    }
    if (
      wantedCount > bestWanted ||
      (wantedCount === bestWanted && totalCount > bestTotal)
    ) {
      bestRow = r;
      bestWanted = wantedCount;
      bestTotal = totalCount;
    }
  }

  return bestRow;
}

export function chooseBestBomb3x3Center(
  grid: BoardGrid,
  level: LevelDefinition,
  levelState: LevelState,
): CellCoord {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const wantedKinds = getUnmetObjectiveKinds(level, levelState);

  let bestCenter: CellCoord = { row: 0, col: 0 };
  let bestWanted = -1;
  let bestTotal = -1;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let wantedCount = 0;
      let totalCount = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
          const tile = grid[nr]?.[nc];
          if (!tile) continue;
          totalCount++;
          if (wantedKinds.has(tile.kind)) {
            wantedCount++;
          }
        }
      }
      if (
        wantedCount > bestWanted ||
        (wantedCount === bestWanted && totalCount > bestTotal)
      ) {
        bestCenter = { row: r, col: c };
        bestWanted = wantedCount;
        bestTotal = totalCount;
      }
    }
  }

  return bestCenter;
}

export type ResolvedActiveSkill =
  | { kind: 'add_moves'; moves: number }
  | { kind: 'board_effect'; request: BoardEffectRequest };

export function resolveActiveSkillEffect(
  cat: CatDefinition,
  ownedLevel: number,
  grid: BoardGrid,
  level: LevelDefinition,
  levelState: LevelState,
): ResolvedActiveSkill {
  const { active } = cat.ability;

  switch (active.kind) {
    case 'add_moves':
      return {
        kind: 'add_moves',
        moves: getEffectiveActivePower(cat.ability, ownedLevel),
      };
    case 'clear_row':
      return {
        kind: 'board_effect',
        request: {
          kind: 'clear_row',
          center: {
            row: chooseBestRowForClear(grid, level, levelState),
            col: 0,
          },
        },
      };
    case 'bomb_3x3':
      return {
        kind: 'board_effect',
        request: {
          kind: 'bomb_3x3',
          center: chooseBestBomb3x3Center(grid, level, levelState),
        },
      };
    case 'clear_color':
      return {
        kind: 'board_effect',
        request: {
          kind: 'clear_color',
          targetKind: active.targetKind ?? cat.element,
        },
      };
    case 'convert_color':
      return {
        kind: 'board_effect',
        request: {
          kind: 'convert_color',
          targetKind: active.targetKind ?? cat.element,
          count: getEffectiveActivePower(cat.ability, ownedLevel),
        },
      };
  }
}
