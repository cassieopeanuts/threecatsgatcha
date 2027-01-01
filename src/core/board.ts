import { CAT_CATALOG } from '../gacha/catalog.ts';
import type { Rng } from './rng.ts';
import type {
  BlockerKind,
  BoardEffectKind,
  BoardGrid,
  CascadeStep,
  CellCoord,
  CellHazard,
  ClearedTileInfo,
  HazardGrid,
  MatchGroup,
  SwapResult,
  Tile,
  TileKind,
  TileSpecial,
} from './types.ts';

export interface BoardOptions {
  rows: number;
  cols: number;
  minMatch: number;
  tileKinds: readonly TileKind[];
  hazards?: HazardGrid;
}

export interface BoardEffectRequest {
  kind: BoardEffectKind;
  targetKind?: TileKind;
  center?: CellCoord;
  count?: number;
}

let nextTileId = 1;

const CATS_BY_ELEMENT: Record<TileKind, readonly string[]> = {
  sun: CAT_CATALOG.filter((c) => c.element === 'sun').map((c) => c.id),
  mint: CAT_CATALOG.filter((c) => c.element === 'mint').map((c) => c.id),
  berry: CAT_CATALOG.filter((c) => c.element === 'berry').map((c) => c.id),
  sky: CAT_CATALOG.filter((c) => c.element === 'sky').map((c) => c.id),
  plum: CAT_CATALOG.filter((c) => c.element === 'plum').map((c) => c.id),
};

export function pickCatIdForElement(kind: TileKind, rng?: Rng): string {
  const candidates = CATS_BY_ELEMENT[kind];
  if (!candidates || candidates.length === 0) {
    return CAT_CATALOG[0]?.id ?? 'cat_tabby';
  }
  if (rng) {
    return rng.pick(candidates);
  }
  return candidates[0];
}

function createTile(
  kind: TileKind,
  rng?: Rng,
  special: TileSpecial = 'none',
): Tile {
  const tile: Tile = {
    id: nextTileId++,
    kind,
    catId: pickCatIdForElement(kind, rng),
  };
  if (special !== 'none') {
    tile.special = special;
  }
  return tile;
}

export function cloneBoard(grid: BoardGrid): BoardGrid {
  return grid.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

export function cloneHazards(
  hazards?: HazardGrid,
  rows = 8,
  cols = 8,
): HazardGrid {
  if (!hazards || hazards.length === 0) {
    return Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => null),
    );
  }
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => {
      const cell = hazards[r]?.[c];
      return cell ? { ...cell } : null;
    }),
  );
}

function isBlockedVoid(h: CellHazard | null | undefined): boolean {
  return Boolean(h?.blocked);
}

function isActiveCrate(h: CellHazard | null | undefined): boolean {
  return h?.blocker === 'crate' && (h.layers ?? 1) > 0;
}

function isActiveIce(h: CellHazard | null | undefined): boolean {
  return h?.blocker === 'ice' && (h.layers ?? 1) > 0;
}

function isActiveYarnLock(h: CellHazard | null | undefined): boolean {
  return h?.blocker === 'yarn_lock' && (h.layers ?? 1) > 0;
}

function isImmovableBarrier(
  r: number,
  c: number,
  hazards?: HazardGrid,
): boolean {
  const h = hazards?.[r]?.[c];
  return (
    isBlockedVoid(h) ||
    isActiveCrate(h) ||
    isActiveIce(h) ||
    isActiveYarnLock(h)
  );
}

function isNonTileCell(
  r: number,
  c: number,
  hazards?: HazardGrid,
): boolean {
  const h = hazards?.[r]?.[c];
  return isBlockedVoid(h) || isActiveCrate(h);
}

function canSwapCell(
  r: number,
  c: number,
  grid: BoardGrid,
  hazards?: HazardGrid,
): boolean {
  const tile = grid[r]?.[c];
  if (!tile) return false;
  return !isImmovableBarrier(r, c, hazards);
}

function resolveHazards(
  options: { rows?: number; cols?: number; hazards?: HazardGrid },
  hazardsArg: HazardGrid | undefined,
  rows: number,
  cols: number,
): HazardGrid {
  return cloneHazards(hazardsArg ?? options.hazards, rows, cols);
}

function addClearedBlocker(
  counts: Partial<Record<BlockerKind, number>>,
  kind: BlockerKind,
): void {
  counts[kind] = (counts[kind] ?? 0) + 1;
}

function mergeBlockerCounts(
  target: Partial<Record<BlockerKind, number>>,
  delta: Partial<Record<BlockerKind, number>>,
): void {
  for (const [k, v] of Object.entries(delta) as Array<[BlockerKind, number]>) {
    if (v > 0) {
      target[k] = (target[k] ?? 0) + v;
    }
  }
}

/**
 * Applies 1 layer of damage to a blocker at (r, c).
 * Returns { damaged, clearedKind, tileProtectedByIce }.
 * - `tileProtectedByIce` is true when an `ice` blocker dropped from 2 -> 1 (so the encased tile remains!).
 */
function damageBlockerAt(
  r: number,
  c: number,
  hazards: HazardGrid,
  clearedBlockers: Partial<Record<BlockerKind, number>>,
): { damaged: boolean; tileProtectedByIce: boolean } {
  const h = hazards[r]?.[c];
  if (!h || h.blocked || !h.blocker) {
    return { damaged: false, tileProtectedByIce: false };
  }
  const currentLayers = h.layers ?? 1;
  if (currentLayers <= 0) {
    hazards[r][c] = null;
    return { damaged: false, tileProtectedByIce: false };
  }

  const nextLayers = currentLayers - 1;
  if (nextLayers <= 0) {
    addClearedBlocker(clearedBlockers, h.blocker);
    hazards[r][c] = null;
    return { damaged: true, tileProtectedByIce: false };
  }

  hazards[r][c] = { ...h, layers: nextLayers };
  return {
    damaged: true,
    tileProtectedByIce: h.blocker === 'ice',
  };
}

export function areAdjacent(a: CellCoord, b: CellCoord): boolean {
  const dr = Math.abs(a.row - b.row);
  const dc = Math.abs(a.col - b.col);
  return dr + dc === 1;
}

export function createInitialBoard(
  options: BoardOptions,
  rng: Rng,
  hazardsArg?: HazardGrid,
): BoardGrid {
  const { rows, cols, tileKinds } = options;
  const hazards = hazardsArg ?? options.hazards;
  const grid: BoardGrid = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => null),
  );

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (isNonTileCell(r, c, hazards)) {
        grid[r][c] = null;
        continue;
      }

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
      grid[r][c] = createTile(kind, rng);
    }
  }

  return grid;
}

export function findMatches(
  grid: BoardGrid,
  minMatch = 3,
  hazards?: HazardGrid,
): MatchGroup[] {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const groups: MatchGroup[] = [];

  // Horizontal runs (prisms do not passively 3-match by color)
  for (let r = 0; r < rows; r++) {
    let c = 0;
    while (c < cols) {
      const tile = grid[r][c];
      if (!tile || tile.special === 'prism' || isNonTileCell(r, c, hazards)) {
        c++;
        continue;
      }
      let end = c + 1;
      while (
        end < cols &&
        !isNonTileCell(r, end, hazards) &&
        grid[r][end]?.kind === tile.kind &&
        grid[r][end]?.special !== 'prism'
      ) {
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
      if (!tile || tile.special === 'prism' || isNonTileCell(r, c, hazards)) {
        r++;
        continue;
      }
      let end = r + 1;
      while (
        end < rows &&
        !isNonTileCell(end, c, hazards) &&
        grid[end][c]?.kind === tile.kind &&
        grid[end][c]?.special !== 'prism'
      ) {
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
  hazards?: HazardGrid,
): Array<[CellCoord, CellCoord]> {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const validMoves: Array<[CellCoord, CellCoord]> = [];

  const testSwap = (r1: number, c1: number, r2: number, c2: number): boolean => {
    if (!canSwapCell(r1, c1, grid, hazards) || !canSwapCell(r2, c2, grid, hazards)) {
      return false;
    }
    const t1 = grid[r1]?.[c1];
    const t2 = grid[r2]?.[c2];
    if (!t1 || !t2) return false;

    const sp1 = t1.special ?? 'none';
    const sp2 = t2.special ?? 'none';

    if (sp1 === 'prism' || sp2 === 'prism') {
      return true;
    }
    if (sp1 !== 'none' && sp2 !== 'none') {
      return true;
    }
    if (t1.kind === t2.kind) return false;

    grid[r1][c1] = t2;
    grid[r2][c2] = t1;
    const matched = findMatches(grid, minMatch, hazards).length > 0;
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
  hazardsArg?: HazardGrid,
): BoardGrid {
  const hazards = hazardsArg ?? options.hazards;
  for (let attempt = 0; attempt < 80; attempt++) {
    const grid = createInitialBoard(options, rng, hazards);
    if (
      findMatches(grid, options.minMatch, hazards).length === 0 &&
      findValidMoves(grid, options.minMatch, hazards).length > 0
    ) {
      return grid;
    }
  }

  // Deterministic playable fallback if random boards repeatedly deadlocked
  const grid = createInitialBoard(options, rng, hazards);
  if (
    options.rows >= 2 &&
    options.cols >= 3 &&
    options.tileKinds.length >= 2 &&
    findValidMoves(grid, options.minMatch, hazards).length === 0
  ) {
    const kindA = options.tileKinds[0];
    const kindB = options.tileKinds[1];
    if (
      !isImmovableBarrier(0, 0, hazards) &&
      !isImmovableBarrier(0, 1, hazards) &&
      !isImmovableBarrier(0, 2, hazards) &&
      !isImmovableBarrier(1, 1, hazards)
    ) {
      grid[0][0] = createTile(kindA, rng);
      grid[0][1] = createTile(kindB, rng);
      grid[0][2] = createTile(kindA, rng);
      grid[1][1] = createTile(kindA, rng);
    }
    if (
      findMatches(grid, options.minMatch, hazards).length > 0 ||
      findValidMoves(grid, options.minMatch, hazards).length === 0
    ) {
      for (let i = 0; i < 40; i++) {
        const retry = createInitialBoard(options, rng, hazards);
        if (
          findMatches(retry, options.minMatch, hazards).length === 0 &&
          findValidMoves(retry, options.minMatch, hazards).length > 0
        ) {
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
  hazardsArg?: HazardGrid,
): BoardGrid {
  const hazards = hazardsArg ?? options.hazards;
  const rows = currentGrid.length;
  const cols = currentGrid[0]?.length ?? 0;

  const movableCoords: CellCoord[] = [];
  const movableTiles: Tile[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (isImmovableBarrier(r, c, hazards)) continue;
      const tile = currentGrid[r][c];
      if (tile) {
        movableCoords.push({ row: r, col: c });
        movableTiles.push({ ...tile });
      }
    }
  }

  if (movableCoords.length === 0) {
    return cloneBoard(currentGrid);
  }

  let hasLockedCells = false;
  if (hazards) {
    for (let r = 0; r < rows && !hasLockedCells; r++) {
      for (let c = 0; c < cols; c++) {
        if (isImmovableBarrier(r, c, hazards)) {
          hasLockedCells = true;
          break;
        }
      }
    }
  }

  // Legacy full-board check when no locked/blocked hazards exist and cells are missing
  if (!hasLockedCells && movableTiles.length < rows * cols) {
    return createInitialPlayableBoard(options, rng, hazards);
  }

  for (let attempt = 0; attempt < 50; attempt++) {
    const pool = movableTiles.map((t) => ({ ...t }));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = rng.nextInt(i + 1);
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }

    const candidate = cloneBoard(currentGrid);
    for (let idx = 0; idx < movableCoords.length; idx++) {
      const { row, col } = movableCoords[idx];
      candidate[row][col] = pool[idx];
    }

    if (
      findMatches(candidate, options.minMatch, hazards).length === 0 &&
      findValidMoves(candidate, options.minMatch, hazards).length > 0
    ) {
      return candidate;
    }
  }

  const kindAt = (grid: BoardGrid, r: number, c: number): TileKind | null => {
    if (r < 0 || r >= rows || c < 0 || c >= cols) return null;
    if (isNonTileCell(r, c, hazards)) return null;
    const t = grid[r]?.[c];
    if (!t || t.special === 'prism') return null;
    return t.kind;
  };

  const wouldCreateMatchAt = (
    grid: BoardGrid,
    r: number,
    c: number,
    kind: TileKind,
  ): boolean => {
    // Horizontal checks: left-2, right-2, straddle
    if (kindAt(grid, r, c - 1) === kind && kindAt(grid, r, c - 2) === kind) return true;
    if (kindAt(grid, r, c + 1) === kind && kindAt(grid, r, c + 2) === kind) return true;
    if (kindAt(grid, r, c - 1) === kind && kindAt(grid, r, c + 1) === kind) return true;
    // Vertical checks: up-2, down-2, straddle
    if (kindAt(grid, r - 1, c) === kind && kindAt(grid, r - 2, c) === kind) return true;
    if (kindAt(grid, r + 1, c) === kind && kindAt(grid, r + 2, c) === kind) return true;
    if (kindAt(grid, r - 1, c) === kind && kindAt(grid, r + 1, c) === kind) return true;
    return false;
  };

  // Re-roll only movable tiles while preserving immovable ice/yarn_lock/crate/blocked cells
  let bestMatchFreeCandidate: BoardGrid | null = null;
  for (let attempt = 0; attempt < 40; attempt++) {
    const candidate = cloneBoard(currentGrid);
    for (const { row, col } of movableCoords) {
      const existing = candidate[row][col];
      if (existing?.special === 'prism') continue;
      const choices = options.tileKinds.filter(
        (k) => !wouldCreateMatchAt(candidate, row, col, k),
      );
      const kind = rng.pick(choices.length > 0 ? choices : options.tileKinds);
      candidate[row][col] = createTile(kind, rng, existing?.special ?? 'none');
    }
    if (findMatches(candidate, options.minMatch, hazards).length === 0) {
      if (!bestMatchFreeCandidate) {
        bestMatchFreeCandidate = candidate;
      }
      if (findValidMoves(candidate, options.minMatch, hazards).length > 0) {
        return candidate;
      }
    }
  }

  if (hasLockedCells) {
    return bestMatchFreeCandidate ?? cloneBoard(currentGrid);
  }

  return createInitialPlayableBoard(options, rng, hazards);
}

interface SpawnedSpecial {
  coord: CellCoord;
  kind: TileKind;
  special: TileSpecial;
}

function analyzeMatchSpawns(
  matches: MatchGroup[],
  preferredCoords: CellCoord[],
): SpawnedSpecial[] {
  if (matches.length === 0) return [];

  const runs = matches.map((m) => {
    const isHorizontal =
      m.cells.length >= 2 && m.cells[0].row === m.cells[1].row;
    const isVertical =
      m.cells.length >= 2 && m.cells[0].col === m.cells[1].col;
    return {
      kind: m.kind,
      cells: m.cells,
      isHorizontal,
      isVertical,
    };
  });

  // Build adjacency of runs sharing at least one cell with the same kind
  const cellToRunIndices = new Map<string, number[]>();
  runs.forEach((run, idx) => {
    for (const cell of run.cells) {
      const key = `${cell.row},${cell.col}`;
      const list = cellToRunIndices.get(key);
      if (list) list.push(idx);
      else cellToRunIndices.set(key, [idx]);
    }
  });

  const visitedRuns = new Set<number>();
  const spawns: SpawnedSpecial[] = [];

  for (let i = 0; i < runs.length; i++) {
    if (visitedRuns.has(i)) continue;
    const kind = runs[i].kind;
    const compRunIndices: number[] = [];
    const queue = [i];
    visitedRuns.add(i);

    while (queue.length > 0) {
      const cur = queue.shift()!;
      compRunIndices.push(cur);
      for (const cell of runs[cur].cells) {
        const neighbors = cellToRunIndices.get(`${cell.row},${cell.col}`) ?? [];
        for (const nIdx of neighbors) {
          if (!visitedRuns.has(nIdx) && runs[nIdx].kind === kind) {
            visitedRuns.add(nIdx);
            queue.push(nIdx);
          }
        }
      }
    }

    let maxH = 0;
    let maxV = 0;
    const hCellKeys = new Set<string>();
    const vCellKeys = new Set<string>();
    const uniqueCellsMap = new Map<string, CellCoord>();

    for (const idx of compRunIndices) {
      const run = runs[idx];
      if (run.isHorizontal && run.cells.length > maxH) maxH = run.cells.length;
      if (run.isVertical && run.cells.length > maxV) maxV = run.cells.length;
      for (const c of run.cells) {
        const key = `${c.row},${c.col}`;
        uniqueCellsMap.set(key, c);
        if (run.isHorizontal) hCellKeys.add(key);
        if (run.isVertical) vCellKeys.add(key);
      }
    }

    const intersections: CellCoord[] = [];
    for (const key of hCellKeys) {
      if (vCellKeys.has(key)) {
        const coord = uniqueCellsMap.get(key);
        if (coord) intersections.push(coord);
      }
    }

    let special: TileSpecial = 'none';
    if (maxH >= 5 || maxV >= 5) {
      special = 'prism';
    } else if (maxH >= 3 && maxV >= 3 && uniqueCellsMap.size >= 5 && intersections.length > 0) {
      special = 'bomb';
    } else if (maxH === 4) {
      special = 'line_v';
    } else if (maxV === 4) {
      special = 'line_h';
    }

    if (special === 'none') continue;

    // Choose spawn coordinate
    let spawnCoord: CellCoord | undefined;
    for (const pref of preferredCoords) {
      const key = `${pref.row},${pref.col}`;
      if (intersections.some((c) => c.row === pref.row && c.col === pref.col)) {
        spawnCoord = pref;
        break;
      }
      if (!spawnCoord && uniqueCellsMap.has(key)) {
        spawnCoord = pref;
      }
    }

    if (!spawnCoord) {
      if (intersections.length > 0) {
        spawnCoord = intersections[0];
      } else {
        const allCells = Array.from(uniqueCellsMap.values());
        spawnCoord = allCells[Math.floor(allCells.length / 2)];
      }
    }

    if (spawnCoord) {
      spawns.push({ coord: { ...spawnCoord }, kind, special });
    }
  }

  return spawns;
}

function findMostAbundantKind(
  grid: BoardGrid,
  fallback: TileKind,
): TileKind {
  const counts = new Map<TileKind, number>();
  for (const row of grid) {
    for (const tile of row) {
      if (tile && tile.special !== 'prism') {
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

function getSpecialTargetCoords(
  special: TileSpecial,
  origin: CellCoord,
  grid: BoardGrid,
  hazards: HazardGrid,
  fallbackKind: TileKind,
): CellCoord[] {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const targets: CellCoord[] = [];

  if (special === 'line_h') {
    for (let c = 0; c < cols; c++) {
      if (!isBlockedVoid(hazards[origin.row]?.[c])) {
        targets.push({ row: origin.row, col: c });
      }
    }
  } else if (special === 'line_v') {
    for (let r = 0; r < rows; r++) {
      if (!isBlockedVoid(hazards[r]?.[origin.col])) {
        targets.push({ row: r, col: origin.col });
      }
    }
  } else if (special === 'bomb') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const r = origin.row + dr;
        const c = origin.col + dc;
        if (
          r >= 0 &&
          r < rows &&
          c >= 0 &&
          c < cols &&
          !isBlockedVoid(hazards[r]?.[c])
        ) {
          targets.push({ row: r, col: c });
        }
      }
    }
  } else if (special === 'prism') {
    const targetKind = findMostAbundantKind(grid, fallbackKind);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!isBlockedVoid(hazards[r]?.[c]) && grid[r][c]?.kind === targetKind) {
          targets.push({ row: r, col: c });
        }
      }
    }
  }

  return targets;
}

interface ResolutionOutcome {
  clearedTiles: ClearedTileInfo[];
  clearedBlockers: Partial<Record<BlockerKind, number>>;
  specialsTriggered: number;
}

/**
 * Resolves clearing a set of matched/targeted cells, including:
 * - adjacent `crate` damage from `matchCells`
 * - special chain detonations guarded by `visited`
 * - blocker damage (ice, crate, yarn_lock, crust, honey)
 * - preserving `spawnedSpecials` on the board
 */
function resolveCellClearsAndChains(
  grid: BoardGrid,
  hazards: HazardGrid,
  opts: {
    initialTargetCells: CellCoord[];
    matchCellsForCrateDamage?: CellCoord[];
    spawnedSpecials?: SpawnedSpecial[];
    extraDetonationSeeds?: Array<{ coord: CellCoord; targets: CellCoord[] }>;
    preVisitedKeys?: Set<string>;
    initialSpecialsTriggered?: number;
    rng: Rng;
  },
): ResolutionOutcome {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;

  const clearedTiles: ClearedTileInfo[] = [];
  const clearedTileKeys = new Set<string>();
  const clearedBlockers: Partial<Record<BlockerKind, number>> = {};
  const visitedSpecials = new Set<string>(opts.preVisitedKeys ?? []);
  let specialsTriggered = opts.initialSpecialsTriggered ?? 0;

  const spawnMap = new Map<string, SpawnedSpecial>();
  for (const sp of opts.spawnedSpecials ?? []) {
    spawnMap.set(`${sp.coord.row},${sp.coord.col}`, sp);
  }

  // Track which blockers were damaged by normal match vs detonation so one match doesn't double-hit a crate
  const matchDamagedCrates = new Set<string>();
  if (opts.matchCellsForCrateDamage && opts.matchCellsForCrateDamage.length > 0) {
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    for (const cell of opts.matchCellsForCrateDamage) {
      for (const [dr, dc] of dirs) {
        const nr = cell.row + dr;
        const nc = cell.col + dc;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
        const key = `${nr},${nc}`;
        if (matchDamagedCrates.has(key)) continue;
        if (isActiveCrate(hazards[nr]?.[nc])) {
          matchDamagedCrates.add(key);
          damageBlockerAt(nr, nc, hazards, clearedBlockers);
        }
      }
    }
  }

  // Queue of cells to clear/hit; track whether hit comes from a detonation (so crates/2-layer ice get hit)
  const hitQueue: Array<{ coord: CellCoord; fromDetonation: boolean }> = [];
  const queuedMatchKeys = new Set<string>();
  const queuedDetonationKeys = new Set<string>();

  for (const coord of opts.initialTargetCells) {
    const key = `${coord.row},${coord.col}`;
    if (!queuedMatchKeys.has(key)) {
      queuedMatchKeys.add(key);
      hitQueue.push({ coord, fromDetonation: false });
    }
  }

  for (const seed of opts.extraDetonationSeeds ?? []) {
    if (seed.coord.row >= 0 && seed.coord.col >= 0) {
      visitedSpecials.add(`${seed.coord.row},${seed.coord.col}`);
    }
    for (const target of seed.targets) {
      const key = `${target.row},${target.col}`;
      if (!queuedDetonationKeys.has(key)) {
        queuedDetonationKeys.add(key);
        hitQueue.push({ coord: target, fromDetonation: true });
      }
    }
  }

  while (hitQueue.length > 0) {
    const { coord, fromDetonation } = hitQueue.shift()!;
    const { row: r, col: c } = coord;
    if (r < 0 || r >= rows || c < 0 || c >= cols) continue;

    const h = hazards[r]?.[c];
    if (isBlockedVoid(h)) continue;

    const key = `${r},${c}`;

    // Crates are only damaged directly here if hit by detonation (normal match adjacency was handled above)
    if (isActiveCrate(h)) {
      if (fromDetonation) {
        damageBlockerAt(r, c, hazards, clearedBlockers);
      }
      continue;
    }

    // Damage non-crate blocker on this cell
    let tileProtectedByIce = false;
    if (h?.blocker) {
      const dmg = damageBlockerAt(r, c, hazards, clearedBlockers);
      tileProtectedByIce = dmg.tileProtectedByIce;
    }

    const tile = grid[r][c];
    if (!tile) continue;

    // If 2-layer ice absorbed the hit down to 1 layer, keep the encased tile
    if (tileProtectedByIce) continue;

    const spawnHere = spawnMap.get(key);
    const tileSpecial = tile.special ?? 'none';

    // Trigger pre-existing special on this cell (if not already detonated)
    if (tileSpecial !== 'none' && !visitedSpecials.has(key)) {
      visitedSpecials.add(key);
      specialsTriggered++;
      const targets = getSpecialTargetCoords(
        tileSpecial,
        coord,
        grid,
        hazards,
        tile.kind,
      );
      for (const t of targets) {
        const tKey = `${t.row},${t.col}`;
        if (!queuedDetonationKeys.has(tKey)) {
          queuedDetonationKeys.add(tKey);
          hitQueue.push({ coord: t, fromDetonation: true });
        }
      }
    }

    // If this cell is spawning a new special from the match, replace rather than clearing to null
    if (spawnHere && !fromDetonation) {
      continue;
    }

    if (!clearedTileKeys.has(key)) {
      clearedTileKeys.add(key);
      clearedTiles.push({
        coord: { row: r, col: c },
        tile: { ...tile },
      });
      grid[r][c] = null;
    }
  }

  // Place newly spawned special tiles on the board so they survive this step
  for (const sp of opts.spawnedSpecials ?? []) {
    const { row, col } = sp.coord;
    if (!isNonTileCell(row, col, hazards)) {
      grid[row][col] = createTile(sp.kind, opts.rng, sp.special);
    }
  }

  return {
    clearedTiles,
    clearedBlockers,
    specialsTriggered,
  };
}

function applyGravityAndRefill(
  grid: BoardGrid,
  tileKinds: readonly TileKind[],
  rng: Rng,
  hazards?: HazardGrid,
): void {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;

  const isPlayableEmpty = (r: number, c: number): boolean => {
    if (r < 0 || r >= rows || c < 0 || c >= cols) return false;
    if (isNonTileCell(r, c, hazards)) return false;
    return grid[r][c] === null;
  };

  const isMovableTile = (r: number, c: number): boolean => {
    if (r < 0 || r >= rows || c < 0 || c >= cols) return false;
    if (isImmovableBarrier(r, c, hazards)) return false;
    return grid[r][c] !== null;
  };

  const maxPasses = rows * cols + 2;
  for (let pass = 0; pass < maxPasses; pass++) {
    // Step A: Vertical gravity per column segment (segmented by immovable barriers)
    for (let c = 0; c < cols; c++) {
      let segBottom = rows - 1;
      while (segBottom >= 0) {
        while (segBottom >= 0 && isImmovableBarrier(segBottom, c, hazards)) {
          segBottom--;
        }
        if (segBottom < 0) break;

        let segTop = segBottom;
        while (segTop > 0 && !isImmovableBarrier(segTop - 1, c, hazards)) {
          segTop--;
        }

        let writeRow = segBottom;
        for (let r = segBottom; r >= segTop; r--) {
          const tile = grid[r][c];
          if (tile !== null) {
            if (writeRow !== r) {
              grid[writeRow][c] = tile;
              grid[r][c] = null;
            }
            writeRow--;
          }
        }

        // Only segments open to the top of the board refill directly from above
        if (segTop === 0) {
          for (let r = writeRow; r >= 0; r--) {
            grid[r][c] = createTile(rng.pick(tileKinds), rng);
          }
        }

        segBottom = segTop - 1;
      }
    }

    // Step B: Diagonal gravity slide into shadowed empty cells below barriers
    let movedDiagonally = false;
    for (let r = 1; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!isPlayableEmpty(r, c)) continue;
        if (isMovableTile(r - 1, c - 1)) {
          grid[r][c] = grid[r - 1][c - 1];
          grid[r - 1][c - 1] = null;
          movedDiagonally = true;
        } else if (isMovableTile(r - 1, c + 1)) {
          grid[r][c] = grid[r - 1][c + 1];
          grid[r - 1][c + 1] = null;
          movedDiagonally = true;
        }
      }
    }

    if (!movedDiagonally) {
      break;
    }
  }

  // Step C: Side-portal refill for any completely shadowed playable pockets
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (isPlayableEmpty(r, c)) {
        grid[r][c] = createTile(rng.pick(tileKinds), rng);
      }
    }
  }
}

function runCascadeLoop(
  grid: BoardGrid,
  hazards: HazardGrid,
  options: BoardOptions,
  rng: Rng,
  initialSteps: CascadeStep[] = [],
  initialCleared = 0,
  preferredCoords: CellCoord[] = [],
): {
  steps: CascadeStep[];
  totalCleared: number;
  clearedBlockersByKind: Partial<Record<BlockerKind, number>>;
  specialsTriggered: number;
} {
  const steps: CascadeStep[] = [...initialSteps];
  let totalCleared = initialCleared;
  const totalBlockers: Partial<Record<BlockerKind, number>> = {};
  let totalSpecialsTriggered = 0;

  for (const s of initialSteps) {
    if (s.clearedBlockersByKind) {
      mergeBlockerCounts(totalBlockers, s.clearedBlockersByKind);
    }
    if (s.specialsTriggered) {
      totalSpecialsTriggered += s.specialsTriggered;
    }
  }

  let comboIndex = initialSteps.length;
  let matches = findMatches(grid, options.minMatch, hazards);

  while (matches.length > 0) {
    comboIndex++;
    const stepPrefs = comboIndex === 1 ? preferredCoords : [];
    const spawns = analyzeMatchSpawns(matches, stepPrefs);
    const matchCells: CellCoord[] = [];
    for (const g of matches) {
      for (const cell of g.cells) {
        matchCells.push(cell);
      }
    }

    const outcome = resolveCellClearsAndChains(grid, hazards, {
      initialTargetCells: matchCells,
      matchCellsForCrateDamage: matchCells,
      spawnedSpecials: spawns,
      rng,
    });

    const clearedCount = outcome.clearedTiles.length;
    totalCleared += clearedCount;
    mergeBlockerCounts(totalBlockers, outcome.clearedBlockers);
    totalSpecialsTriggered += outcome.specialsTriggered;

    applyGravityAndRefill(grid, options.tileKinds, rng, hazards);

    steps.push({
      matches,
      clearedCount,
      clearedTiles: outcome.clearedTiles,
      comboIndex,
      gridAfterRefill: cloneBoard(grid),
      hazardsAfterStep: cloneHazards(hazards, grid.length, grid[0]?.length ?? 0),
      clearedBlockersByKind: outcome.clearedBlockers,
      specialsTriggered: outcome.specialsTriggered,
    });

    matches = findMatches(grid, options.minMatch, hazards);
  }

  return {
    steps,
    totalCleared,
    clearedBlockersByKind: totalBlockers,
    specialsTriggered: totalSpecialsTriggered,
  };
}

function buildMatchesFromCleared(clearedTiles: ClearedTileInfo[]): MatchGroup[] {
  const byKind = new Map<TileKind, CellCoord[]>();
  for (const ct of clearedTiles) {
    const list = byKind.get(ct.tile.kind);
    if (list) list.push({ ...ct.coord });
    else byKind.set(ct.tile.kind, [{ ...ct.coord }]);
  }
  return Array.from(byKind.entries()).map(([kind, cells]) => ({ kind, cells }));
}

export function trySwap(
  currentGrid: BoardGrid,
  a: CellCoord,
  b: CellCoord,
  options: BoardOptions,
  rng: Rng,
  hazardsArg?: HazardGrid,
): SwapResult {
  const rows = currentGrid.length;
  const cols = currentGrid[0]?.length ?? 0;
  const hazards = resolveHazards(options, hazardsArg, rows, cols);

  if (!areAdjacent(a, b)) {
    return { valid: false, steps: [], totalCleared: 0, board: currentGrid };
  }

  if (!canSwapCell(a.row, a.col, currentGrid, hazards) || !canSwapCell(b.row, b.col, currentGrid, hazards)) {
    return { valid: false, steps: [], totalCleared: 0, board: currentGrid };
  }

  const grid = cloneBoard(currentGrid);
  const tileA = grid[a.row]?.[a.col];
  const tileB = grid[b.row]?.[b.col];
  if (!tileA || !tileB) {
    return { valid: false, steps: [], totalCleared: 0, board: currentGrid };
  }

  const spA = tileA.special ?? 'none';
  const spB = tileB.special ?? 'none';

  // Special + Special OR Prism + any playable tile
  if ((spA !== 'none' && spB !== 'none') || spA === 'prism' || spB === 'prism') {
    grid[a.row][a.col] = tileB;
    grid[b.row][b.col] = tileA;

    const targetCells: CellCoord[] = [];
    const extraSeeds: Array<{ coord: CellCoord; targets: CellCoord[] }> = [];
    const preVisited = new Set<string>();
    let specialsTriggered = 0;

    if (spA === 'prism' && spB === 'prism') {
      specialsTriggered = 2;
      preVisited.add(`${a.row},${a.col}`);
      preVisited.add(`${b.row},${b.col}`);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (!isBlockedVoid(hazards[r]?.[c])) {
            targetCells.push({ row: r, col: c });
          }
        }
      }
      // Note: prism+prism uses detonation mode so crates take 1 damage too
      extraSeeds.push({ coord: b, targets: targetCells.splice(0) });
    } else if (spA === 'prism' || spB === 'prism') {
      const prismCoord = spA === 'prism' ? b : a; // after swap, tileA is at b and tileB is at a
      const partnerCoord = spA === 'prism' ? a : b;
      const partnerTile = spA === 'prism' ? tileB : tileA;
      const partnerSpecial = partnerTile.special ?? 'none';
      const targetKind = partnerTile.kind;

      preVisited.add(`${prismCoord.row},${prismCoord.col}`);
      targetCells.push(prismCoord);
      if (partnerSpecial !== 'none' && partnerSpecial !== 'prism') {
        specialsTriggered = 1; // partnerCoord detonates in resolveCellClearsAndChains
        const convertedCoords: CellCoord[] = [partnerCoord];
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const cellTile = grid[r][c];
            if (!cellTile || isBlockedVoid(hazards[r]?.[c])) continue;
            if (
              cellTile.kind === targetKind &&
              !(r === prismCoord.row && c === prismCoord.col) &&
              !(r === partnerCoord.row && c === partnerCoord.col)
            ) {
              const assignedSpecial: TileSpecial =
                partnerSpecial === 'line_h' || partnerSpecial === 'line_v'
                  ? (r + c) % 2 === 0
                    ? 'line_h'
                    : 'line_v'
                  : 'bomb';
              grid[r][c] = { ...cellTile, special: assignedSpecial };
              convertedCoords.push({ row: r, col: c });
            }
          }
        }
        // Clear prism itself + trigger partner & all converted specials via queue
        extraSeeds.push({ coord: prismCoord, targets: [prismCoord, ...convertedCoords] });
      } else {
        specialsTriggered = 1;
        const matchingCoords: CellCoord[] = [prismCoord];
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            if (!isBlockedVoid(hazards[r]?.[c]) && grid[r][c]?.kind === targetKind) {
              matchingCoords.push({ row: r, col: c });
            }
          }
        }
        extraSeeds.push({ coord: prismCoord, targets: matchingCoords });
      }
    } else {
      // Two non-prism specials combined at b
      specialsTriggered = 2;
      preVisited.add(`${a.row},${a.col}`);
      preVisited.add(`${b.row},${b.col}`);
      const isLineA = spA === 'line_h' || spA === 'line_v';
      const isLineB = spB === 'line_h' || spB === 'line_v';
      const comboTargets: CellCoord[] = [];

      if (isLineA && isLineB) {
        // Cross clear: full row b.row + full col b.col
        for (let c = 0; c < cols; c++) {
          if (!isBlockedVoid(hazards[b.row]?.[c])) comboTargets.push({ row: b.row, col: c });
        }
        for (let r = 0; r < rows; r++) {
          if (!isBlockedVoid(hazards[r]?.[b.col])) comboTargets.push({ row: r, col: b.col });
        }
      } else if ((isLineA && spB === 'bomb') || (spA === 'bomb' && isLineB)) {
        // Mega cross: 3 rows + 3 cols centered on b
        for (let dr = -1; dr <= 1; dr++) {
          const r = b.row + dr;
          if (r < 0 || r >= rows) continue;
          for (let c = 0; c < cols; c++) {
            if (!isBlockedVoid(hazards[r]?.[c])) comboTargets.push({ row: r, col: c });
          }
        }
        for (let dc = -1; dc <= 1; dc++) {
          const c = b.col + dc;
          if (c < 0 || c >= cols) continue;
          for (let r = 0; r < rows; r++) {
            if (!isBlockedVoid(hazards[r]?.[c])) comboTargets.push({ row: r, col: c });
          }
        }
      } else {
        // bomb + bomb: 5x5 blast centered on b
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const r = b.row + dr;
            const c = b.col + dc;
            if (r >= 0 && r < rows && c >= 0 && c < cols && !isBlockedVoid(hazards[r]?.[c])) {
              comboTargets.push({ row: r, col: c });
            }
          }
        }
      }
      extraSeeds.push({ coord: b, targets: comboTargets });
    }

    const outcome = resolveCellClearsAndChains(grid, hazards, {
      initialTargetCells: [],
      extraDetonationSeeds: extraSeeds,
      preVisitedKeys: preVisited,
      initialSpecialsTriggered: specialsTriggered,
      rng,
    });

    applyGravityAndRefill(grid, options.tileKinds, rng, hazards);

    const firstStep: CascadeStep = {
      matches: buildMatchesFromCleared(outcome.clearedTiles),
      clearedCount: outcome.clearedTiles.length,
      clearedTiles: outcome.clearedTiles,
      comboIndex: 1,
      gridAfterRefill: cloneBoard(grid),
      hazardsAfterStep: cloneHazards(hazards, rows, cols),
      clearedBlockersByKind: outcome.clearedBlockers,
      specialsTriggered: outcome.specialsTriggered,
    };

    const cascade = runCascadeLoop(
      grid,
      hazards,
      options,
      rng,
      [firstStep],
      outcome.clearedTiles.length,
    );

    return {
      valid: true,
      steps: cascade.steps,
      totalCleared: cascade.totalCleared,
      board: grid,
      hazards,
      clearedBlockersByKind: cascade.clearedBlockersByKind,
      specialsTriggered: cascade.specialsTriggered,
    };
  }

  if (tileA.kind === tileB.kind) {
    return { valid: false, steps: [], totalCleared: 0, board: currentGrid };
  }

  grid[a.row][a.col] = tileB;
  grid[b.row][b.col] = tileA;

  const initialMatches = findMatches(grid, options.minMatch, hazards);
  if (initialMatches.length === 0) {
    return { valid: false, steps: [], totalCleared: 0, board: currentGrid };
  }

  const cascade = runCascadeLoop(
    grid,
    hazards,
    options,
    rng,
    [],
    0,
    [b, a],
  );

  return {
    valid: true,
    steps: cascade.steps,
    totalCleared: cascade.totalCleared,
    board: grid,
    hazards,
    clearedBlockersByKind: cascade.clearedBlockersByKind,
    specialsTriggered: cascade.specialsTriggered,
  };
}

export function applyBoardEffect(
  currentGrid: BoardGrid,
  effect: BoardEffectRequest,
  options: BoardOptions,
  rng: Rng,
  hazardsArg?: HazardGrid,
): SwapResult {
  const rows = currentGrid.length;
  const cols = currentGrid[0]?.length ?? 0;
  const hazards = resolveHazards(options, hazardsArg, rows, cols);

  if (effect.kind === 'shuffle_board') {
    const shuffled = shuffleBoard(currentGrid, options, rng, hazards);
    return {
      valid: true,
      steps: [],
      totalCleared: 0,
      board: shuffled,
      hazards,
      clearedBlockersByKind: {},
      specialsTriggered: 0,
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
        if (isImmovableBarrier(r, c, hazards)) continue;
        const tile = grid[r][c];
        if (!tile || tile.kind === targetKind || tile.special === 'prism') continue;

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
      const prevSpecial = grid[coord.row][coord.col]?.special ?? 'none';
      grid[coord.row][coord.col] = createTile(targetKind, rng, prevSpecial);
    }

    const cascade = runCascadeLoop(grid, hazards, options, rng);
    return {
      valid: true,
      steps: cascade.steps,
      totalCleared: cascade.totalCleared,
      board: grid,
      hazards,
      clearedBlockersByKind: cascade.clearedBlockersByKind,
      specialsTriggered: cascade.specialsTriggered,
    };
  }

  const coordsToHit: CellCoord[] = [];

  if (effect.kind === 'clear_row') {
    const targetRow = Math.max(0, Math.min(rows - 1, effect.center?.row ?? 0));
    for (let c = 0; c < cols; c++) {
      if (!isBlockedVoid(hazards[targetRow]?.[c])) {
        coordsToHit.push({ row: targetRow, col: c });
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
        if (
          r >= 0 &&
          r < rows &&
          c >= 0 &&
          c < cols &&
          !isBlockedVoid(hazards[r]?.[c])
        ) {
          coordsToHit.push({ row: r, col: c });
        }
      }
    }
  } else if (effect.kind === 'clear_color') {
    let targetKind = effect.targetKind ?? findMostAbundantKind(grid, options.tileKinds[0]);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!isBlockedVoid(hazards[r]?.[c]) && grid[r][c]?.kind === targetKind) {
          coordsToHit.push({ row: r, col: c });
        }
      }
    }
    if (coordsToHit.length === 0) {
      targetKind = findMostAbundantKind(grid, options.tileKinds[0]);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (!isBlockedVoid(hazards[r]?.[c]) && grid[r][c]?.kind === targetKind) {
            coordsToHit.push({ row: r, col: c });
          }
        }
      }
    }
  }

  if (coordsToHit.length === 0) {
    return {
      valid: true,
      steps: [],
      totalCleared: 0,
      board: grid,
      hazards,
      clearedBlockersByKind: {},
      specialsTriggered: 0,
    };
  }

  const outcome = resolveCellClearsAndChains(grid, hazards, {
    initialTargetCells: [],
    extraDetonationSeeds: [
      {
        coord: { row: -1, col: -1 },
        targets: coordsToHit,
      },
    ],
    rng,
  });

  const anyBlockerDamaged = Object.keys(outcome.clearedBlockers).length > 0;
  if (outcome.clearedTiles.length === 0 && !anyBlockerDamaged) {
    return {
      valid: true,
      steps: [],
      totalCleared: 0,
      board: grid,
      hazards,
      clearedBlockersByKind: {},
      specialsTriggered: 0,
    };
  }

  applyGravityAndRefill(grid, options.tileKinds, rng, hazards);
  const initialStep: CascadeStep = {
    matches: buildMatchesFromCleared(outcome.clearedTiles),
    clearedCount: outcome.clearedTiles.length,
    clearedTiles: outcome.clearedTiles,
    comboIndex: 1,
    gridAfterRefill: cloneBoard(grid),
    hazardsAfterStep: cloneHazards(hazards, rows, cols),
    clearedBlockersByKind: outcome.clearedBlockers,
    specialsTriggered: outcome.specialsTriggered,
  };

  const cascade = runCascadeLoop(
    grid,
    hazards,
    options,
    rng,
    [initialStep],
    outcome.clearedTiles.length,
  );

  return {
    valid: true,
    steps: cascade.steps,
    totalCleared: cascade.totalCleared,
    board: grid,
    hazards,
    clearedBlockersByKind: cascade.clearedBlockersByKind,
    specialsTriggered: cascade.specialsTriggered,
  };
}
