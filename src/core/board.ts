import type { Rng } from './rng.ts';
import type {
  BoardEffectKind,
  BoardGrid,
  CascadeStep,
  CellCoord,
  ClearedTileInfo,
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

export interface BoardEffectRequest {
  kind: BoardEffectKind;
  targetKind?: TileKind;
  center?: CellCoord;
  count?: number;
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

export function findValidMoves(
  grid: BoardGrid,
  minMatch = 3,
): Array<[CellCoord, CellCoord]> {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const validMoves: Array<[CellCoord, CellCoord]> = [];

  const testSwap = (r1: number, c1: number, r2: number, c2: number): boolean => {
    const t1 = grid[r1]?.[c1];
    const t2 = grid[r2]?.[c2];
    if (!t1 || !t2 || t1.kind === t2.kind) return false;

    grid[r1][c1] = t2;
    grid[r2][c2] = t1;
    const matched = findMatches(grid, minMatch).length > 0;
    grid[r1][c1] = t1;
    grid[r2][c2] = t2;
    return matched;
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (c + 1 < cols && testSwap(r, c, r, c + 1)) {
        validMoves.push([
          { row: r, col: c },
          { row: r, col: c + 1 },
        ]);
      }
      if (r + 1 < rows && testSwap(r, c, r + 1, c)) {
        validMoves.push([
          { row: r, col: c },
          { row: r + 1, col: c },
        ]);
      }
    }
  }

  return validMoves;
}

export function createInitialPlayableBoard(
  options: BoardOptions,
  rng: Rng,
): BoardGrid {
  for (let attempt = 0; attempt < 50; attempt++) {
    const grid = createInitialBoard(options, rng);
    if (
      findMatches(grid, options.minMatch).length === 0 &&
      findValidMoves(grid, options.minMatch).length > 0
    ) {
      return grid;
    }
  }

  // Deterministic playable fallback if random boards repeatedly deadlocked
  const grid = createInitialBoard(options, rng);
  if (
    options.rows >= 2 &&
    options.cols >= 3 &&
    options.tileKinds.length >= 2 &&
    findValidMoves(grid, options.minMatch).length === 0
  ) {
    const kindA = options.tileKinds[0];
    const kindB = options.tileKinds[1];
    grid[0][0] = createTile(kindA);
    grid[0][1] = createTile(kindB);
    grid[0][2] = createTile(kindA);
    grid[1][1] = createTile(kindA);
    // Ensure placing kindA/kindB didn't create an accidental match
    const matches = findMatches(grid, options.minMatch);
    if (matches.length > 0) {
      for (let i = 0; i < 10; i++) {
        const retry = createInitialBoard(options, rng);
        if (findValidMoves(retry, options.minMatch).length > 0) {
          return retry;
        }
      }
    }
  }
  return grid;
}

export function shuffleBoard(
  currentGrid: BoardGrid,
  options: BoardOptions,
  rng: Rng,
): BoardGrid {
  const rows = currentGrid.length;
  const cols = currentGrid[0]?.length ?? 0;
  const tiles: Tile[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tile = currentGrid[r][c];
      if (tile) {
        tiles.push({ ...tile });
      }
    }
  }

  if (tiles.length < rows * cols) {
    return createInitialPlayableBoard(options, rng);
  }

  for (let attempt = 0; attempt < 40; attempt++) {
    const pool = tiles.map((t) => ({ ...t }));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = rng.nextInt(i + 1);
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }

    const candidate: BoardGrid = Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (_, c) => pool[r * cols + c]),
    );

    if (
      findMatches(candidate, options.minMatch).length === 0 &&
      findValidMoves(candidate, options.minMatch).length > 0
    ) {
      return candidate;
    }
  }

  return createInitialPlayableBoard(options, rng);
}

function clearMatches(grid: BoardGrid, matches: MatchGroup[]): ClearedTileInfo[] {
  const seen = new Set<string>();
  const clearedTiles: ClearedTileInfo[] = [];

  for (const group of matches) {
    for (const cell of group.cells) {
      const key = `${cell.row},${cell.col}`;
      if (!seen.has(key)) {
        seen.add(key);
        const tile = grid[cell.row]?.[cell.col];
        if (tile) {
          clearedTiles.push({
            coord: { row: cell.row, col: cell.col },
            tile: { ...tile },
          });
          grid[cell.row][cell.col] = null;
        }
      }
    }
  }

  return clearedTiles;
}

function clearSpecificCoords(
  grid: BoardGrid,
  coords: CellCoord[],
): { clearedTiles: ClearedTileInfo[]; matches: MatchGroup[] } {
  const seen = new Set<string>();
  const clearedTiles: ClearedTileInfo[] = [];
  const byKind = new Map<TileKind, CellCoord[]>();

  for (const coord of coords) {
    const key = `${coord.row},${coord.col}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const tile = grid[coord.row]?.[coord.col];
    if (!tile) continue;

    clearedTiles.push({
      coord: { row: coord.row, col: coord.col },
      tile: { ...tile },
    });

    const list = byKind.get(tile.kind);
    if (list) {
      list.push({ row: coord.row, col: coord.col });
    } else {
      byKind.set(tile.kind, [{ row: coord.row, col: coord.col }]);
    }

    grid[coord.row][coord.col] = null;
  }

  const matches: MatchGroup[] = Array.from(byKind.entries()).map(
    ([kind, cells]) => ({ kind, cells }),
  );

  return { clearedTiles, matches };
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

function runCascadeLoop(
  grid: BoardGrid,
  options: BoardOptions,
  rng: Rng,
  initialSteps: CascadeStep[] = [],
  initialCleared = 0,
): { steps: CascadeStep[]; totalCleared: number } {
  const steps: CascadeStep[] = [...initialSteps];
  let totalCleared = initialCleared;
  let comboIndex = initialSteps.length;
  let matches = findMatches(grid, options.minMatch);

  while (matches.length > 0) {
    comboIndex++;
    const clearedTiles = clearMatches(grid, matches);
    const clearedCount = clearedTiles.length;
    totalCleared += clearedCount;
    applyGravityAndRefill(grid, options.tileKinds, rng);
    steps.push({
      matches,
      clearedCount,
      clearedTiles,
      comboIndex,
      gridAfterRefill: cloneBoard(grid),
    });
    matches = findMatches(grid, options.minMatch);
  }

  return { steps, totalCleared };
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

  const initialMatches = findMatches(grid, options.minMatch);
  if (initialMatches.length === 0) {
    return { valid: false, steps: [], totalCleared: 0, board: currentGrid };
  }

  const { steps, totalCleared } = runCascadeLoop(grid, options, rng);

  return {
    valid: true,
    steps,
    totalCleared,
    board: grid,
  };
}

function findMostAbundantKind(
  grid: BoardGrid,
  fallback: TileKind,
): TileKind {
  const counts = new Map<TileKind, number>();
  for (const row of grid) {
    for (const tile of row) {
      if (tile) {
        counts.set(tile.kind, (counts.get(tile.kind) ?? 0) + 1);
      }
    }
  }
  let bestKind = fallback;
  let bestCount = -1;
  for (const [kind, count] of counts.entries()) {
    if (count > bestCount) {
      bestCount = count;
      bestKind = kind;
    }
  }
  return bestKind;
}

export function applyBoardEffect(
  currentGrid: BoardGrid,
  effect: BoardEffectRequest,
  options: BoardOptions,
  rng: Rng,
): SwapResult {
  const rows = currentGrid.length;
  const cols = currentGrid[0]?.length ?? 0;

  if (effect.kind === 'shuffle_board') {
    const shuffled = shuffleBoard(currentGrid, options, rng);
    return {
      valid: true,
      steps: [],
      totalCleared: 0,
      board: shuffled,
    };
  }

  const grid = cloneBoard(currentGrid);

  if (effect.kind === 'convert_color') {
    const targetKind = effect.targetKind ?? options.tileKinds[0];
    const maxConvert = Math.max(1, effect.count ?? 5);

    const adjacentCandidates: CellCoord[] = [];
    const otherCandidates: CellCoord[] = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tile = grid[r][c];
        if (!tile || tile.kind === targetKind) continue;

        const hasAdjacentTarget =
          grid[r - 1]?.[c]?.kind === targetKind ||
          grid[r + 1]?.[c]?.kind === targetKind ||
          grid[r]?.[c - 1]?.kind === targetKind ||
          grid[r]?.[c + 1]?.kind === targetKind;

        if (hasAdjacentTarget) {
          adjacentCandidates.push({ row: r, col: c });
        } else {
          otherCandidates.push({ row: r, col: c });
        }
      }
    }

    const toConvert = [...adjacentCandidates, ...otherCandidates].slice(0, maxConvert);
    for (const coord of toConvert) {
      grid[coord.row][coord.col] = createTile(targetKind);
    }

    const { steps, totalCleared } = runCascadeLoop(grid, options, rng);
    return {
      valid: true,
      steps,
      totalCleared,
      board: grid,
    };
  }

  const coordsToClear: CellCoord[] = [];

  if (effect.kind === 'clear_row') {
    const targetRow = Math.max(0, Math.min(rows - 1, effect.center?.row ?? 0));
    for (let c = 0; c < cols; c++) {
      if (grid[targetRow]?.[c]) {
        coordsToClear.push({ row: targetRow, col: c });
      }
    }
  } else if (effect.kind === 'bomb_3x3') {
    const centerRow = Math.max(
      0,
      Math.min(rows - 1, effect.center?.row ?? Math.floor(rows / 2)),
    );
    const centerCol = Math.max(
      0,
      Math.min(cols - 1, effect.center?.col ?? Math.floor(cols / 2)),
    );
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const r = centerRow + dr;
        const c = centerCol + dc;
        if (r >= 0 && r < rows && c >= 0 && c < cols && grid[r][c]) {
          coordsToClear.push({ row: r, col: c });
        }
      }
    }
  } else if (effect.kind === 'clear_color') {
    let targetKind = effect.targetKind ?? findMostAbundantKind(grid, options.tileKinds[0]);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (grid[r][c]?.kind === targetKind) {
          coordsToClear.push({ row: r, col: c });
        }
      }
    }
    if (coordsToClear.length === 0) {
      targetKind = findMostAbundantKind(grid, options.tileKinds[0]);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (grid[r][c]?.kind === targetKind) {
            coordsToClear.push({ row: r, col: c });
          }
        }
      }
    }
  }

  const { clearedTiles, matches } = clearSpecificCoords(grid, coordsToClear);
  if (clearedTiles.length === 0) {
    return {
      valid: true,
      steps: [],
      totalCleared: 0,
      board: grid,
    };
  }

  applyGravityAndRefill(grid, options.tileKinds, rng);
  const initialStep: CascadeStep = {
    matches,
    clearedCount: clearedTiles.length,
    clearedTiles,
    comboIndex: 1,
    gridAfterRefill: cloneBoard(grid),
  };

  const { steps, totalCleared } = runCascadeLoop(
    grid,
    options,
    rng,
    [initialStep],
    clearedTiles.length,
  );

  return {
    valid: true,
    steps,
    totalCleared,
    board: grid,
  };
}
