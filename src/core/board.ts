import type { Rng } from './rng.ts';
import type {
  BoardGrid,
  CascadeStep,
  CellCoord,
  MatchGroup,
  SwapResult,
  Tile,
  TileKind,
} from './types.ts';

export interface BoardOptions {
  rows: number;
  cols: number;
  minMatch: number;
  tileKinds: readonly TileKind[];
}

let nextTileId = 1;

function createTile(kind: TileKind): Tile {
  return { id: nextTileId++, kind };
}

export function cloneBoard(grid: BoardGrid): BoardGrid {
  return grid.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

export function areAdjacent(a: CellCoord, b: CellCoord): boolean {
  const dr = Math.abs(a.row - b.row);
  const dc = Math.abs(a.col - b.col);
  return dr + dc === 1;
}

export function createInitialBoard(options: BoardOptions, rng: Rng): BoardGrid {
  const { rows, cols, tileKinds } = options;
  const grid: BoardGrid = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => null),
  );

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const forbidden = new Set<TileKind>();

      if (c >= 2) {
        const left1 = grid[r][c - 1]?.kind;
        const left2 = grid[r][c - 2]?.kind;
        if (left1 && left1 === left2) forbidden.add(left1);
      }

      if (r >= 2) {
        const up1 = grid[r - 1][c]?.kind;
        const up2 = grid[r - 2][c]?.kind;
        if (up1 && up1 === up2) forbidden.add(up1);
      }

      const candidates = tileKinds.filter((k) => !forbidden.has(k));
      const kind = rng.pick(candidates.length > 0 ? candidates : tileKinds);
      grid[r][c] = createTile(kind);
    }
  }

  return grid;
}

export function findMatches(grid: BoardGrid, minMatch = 3): MatchGroup[] {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const groups: MatchGroup[] = [];

  // Horizontal runs
  for (let r = 0; r < rows; r++) {
    let c = 0;
    while (c < cols) {
      const tile = grid[r][c];
      if (!tile) {
        c++;
        continue;
      }
      let end = c + 1;
      while (end < cols && grid[r][end]?.kind === tile.kind) {
        end++;
      }
      if (end - c >= minMatch) {
        const cells: CellCoord[] = [];
        for (let k = c; k < end; k++) {
          cells.push({ row: r, col: k });
        }
        groups.push({ kind: tile.kind, cells });
      }
      c = end;
    }
  }

  // Vertical runs
  for (let c = 0; c < cols; c++) {
    let r = 0;
    while (r < rows) {
      const tile = grid[r][c];
      if (!tile) {
        r++;
        continue;
      }
      let end = r + 1;
      while (end < rows && grid[end][c]?.kind === tile.kind) {
        end++;
      }
      if (end - r >= minMatch) {
        const cells: CellCoord[] = [];
        for (let k = r; k < end; k++) {
          cells.push({ row: k, col: c });
        }
        groups.push({ kind: tile.kind, cells });
      }
      r = end;
    }
  }

  return groups;
}

function clearMatches(grid: BoardGrid, matches: MatchGroup[]): number {
  const seen = new Set<string>();
  for (const group of matches) {
    for (const cell of group.cells) {
      const key = `${cell.row},${cell.col}`;
      if (!seen.has(key)) {
        seen.add(key);
        grid[cell.row][cell.col] = null;
      }
    }
  }
  return seen.size;
}

function applyGravityAndRefill(
  grid: BoardGrid,
  tileKinds: readonly TileKind[],
  rng: Rng,
): void {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;

  for (let c = 0; c < cols; c++) {
    let writeRow = rows - 1;
    for (let r = rows - 1; r >= 0; r--) {
      const tile = grid[r][c];
      if (tile !== null) {
        if (writeRow !== r) {
          grid[writeRow][c] = tile;
          grid[r][c] = null;
        }
        writeRow--;
      }
    }
    for (let r = writeRow; r >= 0; r--) {
      grid[r][c] = createTile(rng.pick(tileKinds));
    }
  }
}

export function trySwap(
  currentGrid: BoardGrid,
  a: CellCoord,
  b: CellCoord,
  options: BoardOptions,
  rng: Rng,
): SwapResult {
  if (!areAdjacent(a, b)) {
    return { valid: false, steps: [], totalCleared: 0, board: currentGrid };
  }

  const grid = cloneBoard(currentGrid);
  const tileA = grid[a.row]?.[a.col];
  const tileB = grid[b.row]?.[b.col];
  if (!tileA || !tileB || tileA.kind === tileB.kind) {
    return { valid: false, steps: [], totalCleared: 0, board: currentGrid };
  }

  grid[a.row][a.col] = tileB;
  grid[b.row][b.col] = tileA;

  let matches = findMatches(grid, options.minMatch);
  if (matches.length === 0) {
    return { valid: false, steps: [], totalCleared: 0, board: currentGrid };
  }

  const steps: CascadeStep[] = [];
  let totalCleared = 0;
  let comboIndex = 0;

  while (matches.length > 0) {
    comboIndex++;
    const clearedCount = clearMatches(grid, matches);
    totalCleared += clearedCount;
    applyGravityAndRefill(grid, options.tileKinds, rng);
    steps.push({
      matches,
      clearedCount,
      comboIndex,
      gridAfterRefill: cloneBoard(grid),
    });
    matches = findMatches(grid, options.minMatch);
  }

  return {
    valid: true,
    steps,
    totalCleared,
    board: grid,
  };
}
