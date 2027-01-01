import { describe, expect, it } from 'vitest';
import { GAME_CONFIG } from '../../src/config.ts';
import {
  applyBoardEffect,
  areAdjacent,
  cloneBoard,
  createInitialBoard,
  createInitialPlayableBoard,
  findMatches,
  findValidMoves,
  pickCatIdForElement,
  shuffleBoard,
  trySwap,
  type BoardOptions,
} from '../../src/core/board.ts';
import { createRng } from '../../src/core/rng.ts';
import type { BoardGrid, HazardGrid, Tile, TileKind } from '../../src/core/types.ts';
import { CAT_BY_ID } from '../../src/gacha/catalog.ts';

const DEFAULT_OPTIONS: BoardOptions = {
  rows: GAME_CONFIG.board.rows,
  cols: GAME_CONFIG.board.cols,
  minMatch: GAME_CONFIG.board.minMatch,
  tileKinds: GAME_CONFIG.board.tileKinds,
};

let testTileId = 10_000;
function makeTile(kind: TileKind): Tile {
  return { id: testTileId++, kind };
}

/**
 * Builds an 8x8 deterministic board from 1-char kind codes:
 * s=sun, m=mint, b=berry, k=sky, p=plum
 */
function buildBoardFromPattern(rows: string[]): BoardGrid {
  const map: Record<string, TileKind> = {
    s: 'sun',
    m: 'mint',
    b: 'berry',
    k: 'sky',
    p: 'plum',
  };
  return rows.map((row) =>
    row.split('').map((ch) => {
      const kind = map[ch];
      if (!kind) throw new Error(`Unknown tile code: ${ch}`);
      return makeTile(kind);
    }),
  );
}

/**
 * Creates an 8x8 board with zero matches and zero valid swaps (deadlock).
 * Uses (row * 2 + col) % 4 over 4 tile kinds so every 4-cell horizontal span
 * is all-distinct and every column alternates pairs (a, b, a, b...), making
 * any 3-in-a-row impossible after any single adjacent swap.
 */
function buildDeadlockedBoard(): BoardGrid {
  const codes = ['s', 'm', 'k', 'p'];
  const pattern: string[] = [];
  for (let r = 0; r < 8; r++) {
    let row = '';
    for (let c = 0; c < 8; c++) {
      row += codes[(r * 2 + c) % 4];
    }
    pattern.push(row);
  }
  return buildBoardFromPattern(pattern);
}

describe('board core mechanics', () => {
  it('createInitialPlayableBoard produces an 8x8 board with zero initial matches and >=1 valid move', () => {
    for (let seed = 1; seed <= 15; seed++) {
      const rng = createRng(seed);
      const board = createInitialPlayableBoard(DEFAULT_OPTIONS, rng);

      expect(board).toHaveLength(DEFAULT_OPTIONS.rows);
      for (const row of board) {
        expect(row).toHaveLength(DEFAULT_OPTIONS.cols);
        for (const tile of row) {
          expect(tile).not.toBeNull();
          expect(DEFAULT_OPTIONS.tileKinds).toContain(tile!.kind);
        }
      }

      expect(findMatches(board, DEFAULT_OPTIONS.minMatch)).toEqual([]);
      expect(findValidMoves(board, DEFAULT_OPTIONS.minMatch).length).toBeGreaterThan(0);
    }
  });

  it('areAdjacent accepts orthogonal neighbors and rejects diagonals, identical, or distant cells', () => {
    expect(areAdjacent({ row: 2, col: 3 }, { row: 2, col: 4 })).toBe(true);
    expect(areAdjacent({ row: 2, col: 3 }, { row: 3, col: 3 })).toBe(true);
    expect(areAdjacent({ row: 2, col: 3 }, { row: 2, col: 3 })).toBe(false);
    expect(areAdjacent({ row: 2, col: 3 }, { row: 3, col: 4 })).toBe(false);
    expect(areAdjacent({ row: 0, col: 0 }, { row: 0, col: 2 })).toBe(false);
  });

  it('trySwap rejects non-adjacent, same-kind, out-of-bounds, and non-matching swaps without mutating input', () => {
    const board = createInitialPlayableBoard(DEFAULT_OPTIONS, createRng(42));
    const snapshotBefore = cloneBoard(board);

    // Non-adjacent
    const nonAdj = trySwap(
      board,
      { row: 0, col: 0 },
      { row: 0, col: 2 },
      DEFAULT_OPTIONS,
      createRng(42),
    );
    expect(nonAdj.valid).toBe(false);
    expect(nonAdj.steps).toEqual([]);
    expect(nonAdj.totalCleared).toBe(0);

    // Out-of-bounds
    const oob = trySwap(
      board,
      { row: 0, col: 0 },
      { row: -1, col: 0 },
      DEFAULT_OPTIONS,
      createRng(42),
    );
    expect(oob.valid).toBe(false);

    // Find an adjacent pair that is NOT a valid move
    const validSet = new Set(
      findValidMoves(board, DEFAULT_OPTIONS.minMatch).flatMap(([a, b]) => [
        `${a.row},${a.col}->${b.row},${b.col}`,
        `${b.row},${b.col}->${a.row},${a.col}`,
      ]),
    );

    let invalidPair: [{ row: number; col: number }, { row: number; col: number }] | null = null;
    for (let r = 0; r < DEFAULT_OPTIONS.rows && !invalidPair; r++) {
      for (let c = 0; c < DEFAULT_OPTIONS.cols - 1 && !invalidPair; c++) {
        const key = `${r},${c}->${r},${c + 1}`;
        if (!validSet.has(key)) {
          invalidPair = [
            { row: r, col: c },
            { row: r, col: c + 1 },
          ];
        }
      }
    }
    expect(invalidPair).not.toBeNull();

    const rejected = trySwap(
      board,
      invalidPair![0],
      invalidPair![1],
      DEFAULT_OPTIONS,
      createRng(42),
    );
    expect(rejected.valid).toBe(false);
    expect(rejected.steps).toEqual([]);
    expect(rejected.totalCleared).toBe(0);
    expect(board).toEqual(snapshotBefore);
  });

  it('trySwap resolves a valid swap, records accurate clearedTiles on every CascadeStep, and refills the board', () => {
    // Construct a controlled 8x8 board where swapping (7,2) berry and (6,2) sun forms a 3-sun match at row 7 cols 0..2
    const board = buildBoardFromPattern([
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'bmsmkpmk',
      'ssbmkpmp',
    ]);
    // Verify no pre-existing matches
    expect(findMatches(board, 3)).toEqual([]);

    const tileAt70 = board[7][0]!;
    const tileAt71 = board[7][1]!;
    const tileAt62 = board[6][2]!; // 's' that swaps into (7,2)

    const result = trySwap(
      board,
      { row: 7, col: 2 },
      { row: 6, col: 2 },
      DEFAULT_OPTIONS,
      createRng(99),
    );

    expect(result.valid).toBe(true);
    expect(result.steps.length).toBeGreaterThanOrEqual(1);
    expect(result.totalCleared).toBeGreaterThanOrEqual(3);

    const firstStep = result.steps[0];
    expect(firstStep.comboIndex).toBe(1);
    expect(firstStep.clearedCount).toBe(firstStep.clearedTiles.length);
    expect(firstStep.clearedTiles.length).toBeGreaterThanOrEqual(3);

    // Every cleared tile in step 1 must match the 3 sun tiles at (7,0), (7,1), (7,2)
    const clearedIds = new Set(firstStep.clearedTiles.map((ct) => ct.tile.id));
    expect(clearedIds.has(tileAt70.id)).toBe(true);
    expect(clearedIds.has(tileAt71.id)).toBe(true);
    expect(clearedIds.has(tileAt62.id)).toBe(true);

    for (const ct of firstStep.clearedTiles) {
      expect(ct.tile.kind).toBe('sun');
      expect(ct.coord.row).toBe(7);
      expect(ct.coord.col).toBeGreaterThanOrEqual(0);
      expect(ct.coord.col).toBeLessThanOrEqual(2);
    }

    // Verify all steps have consistent comboIndex, non-null refilled grid, and accurate clearedTiles
    let sumCleared = 0;
    result.steps.forEach((step, idx) => {
      expect(step.comboIndex).toBe(idx + 1);
      expect(step.clearedTiles.length).toBe(step.clearedCount);
      expect(step.clearedCount).toBeGreaterThanOrEqual(3);
      sumCleared += step.clearedCount;

      for (const row of step.gridAfterRefill) {
        for (const cell of row) {
          expect(cell).not.toBeNull();
        }
      }
    });
    expect(result.totalCleared).toBe(sumCleared);
    // Final settled board has no lingering matches
    expect(findMatches(result.board, 3)).toEqual([]);
  });

  it('trySwap resolves multi-step cascades when gravity creates a follow-up match', () => {
    // Swap (3,2) 'm' with (3,3) 's':
    // - Step 1 clears vertical col 2 at rows 3..5 ('s','s','s').
    // - Gravity drops (2,2)='m' into (5,2), joining (5,0)='m' and (5,1)='m'.
    // - Step 2 automatically clears row 5 cols 0..2 ('m','m','m')!
    const board = buildBoardFromPattern([
      'kpkmkpmk',
      'pmkpmkpm',
      'pkmpkpmk', // (2,2)='m'
      'kpmskpmk', // (3,2)='m', (3,3)='s'
      'pmskpmkp', // (4,2)='s'
      'mmspmkpm', // (5,0)='m', (5,1)='m', (5,2)='s'
      'kpkmkpmk',
      'pmkpmkpm',
    ]);
    expect(findMatches(board, 3)).toEqual([]);

    const result = trySwap(
      board,
      { row: 3, col: 2 },
      { row: 3, col: 3 },
      DEFAULT_OPTIONS,
      createRng(7),
    );

    expect(result.valid).toBe(true);
    expect(result.steps.length).toBeGreaterThanOrEqual(2);
    expect(result.steps[0].comboIndex).toBe(1);
    expect(result.steps[0].clearedTiles.map((c) => c.tile.kind)).toEqual(['sun', 'sun', 'sun']);
    expect(result.steps[1].comboIndex).toBe(2);
    expect(
      result.steps[1].clearedTiles.some(
        (c) => c.tile.kind === 'mint' && c.coord.row === 5,
      ),
    ).toBe(true);
    expect(result.totalCleared).toBeGreaterThanOrEqual(6);
  });

  it('findValidMoves detects deadlocks and shuffleBoard recovers into a playable board with no immediate matches', () => {
    const deadlocked = buildDeadlockedBoard();
    expect(findMatches(deadlocked, DEFAULT_OPTIONS.minMatch)).toEqual([]);
    expect(findValidMoves(deadlocked, DEFAULT_OPTIONS.minMatch)).toEqual([]);

    const recovered = shuffleBoard(deadlocked, DEFAULT_OPTIONS, createRng(123));
    expect(recovered).toHaveLength(DEFAULT_OPTIONS.rows);
    expect(findMatches(recovered, DEFAULT_OPTIONS.minMatch)).toEqual([]);
    expect(findValidMoves(recovered, DEFAULT_OPTIONS.minMatch).length).toBeGreaterThan(0);

    // Same total tile count (64)
    const flatRecovered = recovered.flat().filter(Boolean);
    expect(flatRecovered).toHaveLength(64);
  });

  it('applyBoardEffect executes clear_row, bomb_3x3, clear_color, convert_color, and shuffle_board with accurate clearedTiles', () => {
    const board = createInitialPlayableBoard(DEFAULT_OPTIONS, createRng(321));

    // 1. clear_row
    const rowRes = applyBoardEffect(
      board,
      { kind: 'clear_row', center: { row: 3, col: 0 } },
      DEFAULT_OPTIONS,
      createRng(1),
    );
    expect(rowRes.valid).toBe(true);
    expect(rowRes.steps.length).toBeGreaterThanOrEqual(1);
    expect(rowRes.steps[0].clearedCount).toBe(8);
    expect(rowRes.steps[0].clearedTiles).toHaveLength(8);
    expect(rowRes.steps[0].clearedTiles.every((c) => c.coord.row === 3)).toBe(true);
    expect(findMatches(rowRes.board, 3)).toEqual([]);

    // 2. bomb_3x3 (interior center -> 9 cleared initially)
    const bombRes = applyBoardEffect(
      board,
      { kind: 'bomb_3x3', center: { row: 4, col: 4 } },
      DEFAULT_OPTIONS,
      createRng(2),
    );
    expect(bombRes.valid).toBe(true);
    expect(bombRes.steps[0].clearedCount).toBe(9);
    expect(bombRes.steps[0].clearedTiles).toHaveLength(9);
    for (const ct of bombRes.steps[0].clearedTiles) {
      expect(Math.abs(ct.coord.row - 4)).toBeLessThanOrEqual(1);
      expect(Math.abs(ct.coord.col - 4)).toBeLessThanOrEqual(1);
    }

    // 3. clear_color
    const sunCountBefore = board.flat().filter((t) => t?.kind === 'sun').length;
    const colorRes = applyBoardEffect(
      board,
      { kind: 'clear_color', targetKind: 'sun' },
      DEFAULT_OPTIONS,
      createRng(3),
    );
    expect(colorRes.valid).toBe(true);
    expect(colorRes.steps[0].clearedCount).toBe(sunCountBefore);
    expect(colorRes.steps[0].clearedTiles.every((c) => c.tile.kind === 'sun')).toBe(true);

    // 4. convert_color
    const convertRes = applyBoardEffect(
      board,
      { kind: 'convert_color', targetKind: 'plum', count: 5 },
      DEFAULT_OPTIONS,
      createRng(4),
    );
    expect(convertRes.valid).toBe(true);
    expect(findMatches(convertRes.board, 3)).toEqual([]);

    // 5. shuffle_board
    const shuffleRes = applyBoardEffect(
      board,
      { kind: 'shuffle_board' },
      DEFAULT_OPTIONS,
      createRng(5),
    );
    expect(shuffleRes.valid).toBe(true);
    expect(shuffleRes.steps).toEqual([]);
    expect(shuffleRes.totalCleared).toBe(0);
    expect(findMatches(shuffleRes.board, 3)).toEqual([]);
    expect(findValidMoves(shuffleRes.board, 3).length).toBeGreaterThan(0);
  });

  it('createInitialBoard respects custom options and avoids 3-in-a-row', () => {
    const customOptions: BoardOptions = {
      rows: 6,
      cols: 6,
      minMatch: 3,
      tileKinds: ['sun', 'mint', 'berry', 'sky'],
    };
    const board = createInitialBoard(customOptions, createRng(77));
    expect(board).toHaveLength(6);
    expect(board[0]).toHaveLength(6);
    expect(findMatches(board, 3)).toEqual([]);

    // Every tile is assigned a catId matching its element
    for (const row of board) {
      for (const tile of row) {
        expect(tile?.catId).toBeDefined();
        expect(CAT_BY_ID.get(tile!.catId!)?.element).toBe(tile!.kind);
      }
    }
    const picked = pickCatIdForElement('plum', createRng(5));
    expect(CAT_BY_ID.get(picked)?.element).toBe('plum');
  });

  it('spawns line_h, line_v, bomb, and prism specials on match-4, L/T, and match-5 swaps', () => {
    // Match-4 horizontal at row 0 cols 0..3 -> spawns line_v at (0,2)
    const h4Board = buildBoardFromPattern([
      'sspsmkpm',
      'kmsmkpmk',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
    ]);
    const h4Res = trySwap(
      h4Board,
      { row: 0, col: 2 },
      { row: 1, col: 2 },
      DEFAULT_OPTIONS,
      createRng(11),
    );
    expect(h4Res.valid).toBe(true);
    expect(h4Res.board.flat().some((t) => t?.special === 'line_v')).toBe(true);

    // Match-4 vertical at col 0 rows 0..3 -> spawns line_h
    const v4Board = buildBoardFromPattern([
      'smkpmkpm',
      'smkpmkpm',
      'pmkpmkpm',
      'spmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
    ]);
    // Swap (2,0) 'p' with (2,1) 'm' doesn't make 's'; use (2,0) 'p' <-> (2,1) 's'
    v4Board[2][1] = makeTile('sun');
    v4Board[2][2] = makeTile('plum');
    const v4Res = trySwap(
      v4Board,
      { row: 2, col: 0 },
      { row: 2, col: 1 },
      DEFAULT_OPTIONS,
      createRng(12),
    );
    expect(v4Res.valid).toBe(true);
    expect(v4Res.board.flat().some((t) => t?.special === 'line_h')).toBe(true);

    // Match-5 horizontal at row 0 cols 0..4 -> spawns prism
    const m5Board = buildBoardFromPattern([
      'sspssmpk',
      'kmsmkpmk',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
    ]);
    const m5Res = trySwap(
      m5Board,
      { row: 0, col: 2 },
      { row: 1, col: 2 },
      DEFAULT_OPTIONS,
      createRng(13),
    );
    expect(m5Res.valid).toBe(true);
    expect(m5Res.board.flat().some((t) => t?.special === 'prism')).toBe(true);

    // L/T intersection -> spawns bomb
    const ltBoard = buildBoardFromPattern([
      'sspkpmkp',
      'kpsmkpmk',
      'kpsmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
    ]);
    // Swap (0,2) 'p' <-> (0,3) 'k' no; put 's' at (0,3): swap (0,2) 'p' <-> (0,3) 's' -> (0,0..2) 's' AND (0..2,2) 's'
    ltBoard[0][3] = makeTile('sun');
    const ltRes = trySwap(
      ltBoard,
      { row: 0, col: 3 },
      { row: 0, col: 2 },
      DEFAULT_OPTIONS,
      createRng(14),
    );
    expect(ltRes.valid).toBe(true);
    expect(ltRes.board.flat().some((t) => t?.special === 'bomb')).toBe(true);
  });

  it('executes special+special combos, prism swaps, and finite chain detonations without infinite recursion', () => {
    // 1. Two adjacent bombs + prism chain guard
    const comboBoard = buildBoardFromPattern([
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
    ]);
    comboBoard[3][3] = { ...makeTile('sun'), special: 'bomb' };
    comboBoard[3][4] = { ...makeTile('berry'), special: 'bomb' };
    comboBoard[4][4] = { ...makeTile('sky'), special: 'line_h' }; // chain inside 5x5

    expect(
      findValidMoves(comboBoard, 3).some(
        ([a, b]) =>
          (a.row === 3 && a.col === 3 && b.row === 3 && b.col === 4),
      ),
    ).toBe(true);

    const bombComboRes = trySwap(
      comboBoard,
      { row: 3, col: 3 },
      { row: 3, col: 4 },
      DEFAULT_OPTIONS,
      createRng(21),
    );
    expect(bombComboRes.valid).toBe(true);
    expect(bombComboRes.specialsTriggered).toBeGreaterThanOrEqual(3);
    expect(bombComboRes.totalCleared).toBeGreaterThanOrEqual(25);

    // 2. Prism + regular tile clears all tiles of partner's kind
    const prismBoard = cloneBoard(comboBoard);
    prismBoard[3][3] = { ...makeTile('sun'), special: 'prism' };
    prismBoard[3][4] = makeTile('mint');
    prismBoard[4][4] = makeTile('sky');
    const mintBefore = prismBoard.flat().filter((t) => t?.kind === 'mint').length;
    const prismColorRes = trySwap(
      prismBoard,
      { row: 3, col: 3 },
      { row: 3, col: 4 },
      DEFAULT_OPTIONS,
      createRng(22),
    );
    expect(prismColorRes.valid).toBe(true);
    expect(prismColorRes.specialsTriggered).toBeGreaterThanOrEqual(1);
    expect(prismColorRes.steps[0].clearedCount).toBeGreaterThanOrEqual(mintBefore + 1);

    // 3. Prism + Prism clears all playable tiles
    const ppBoard = buildBoardFromPattern([
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
    ]);
    ppBoard[2][2] = { ...makeTile('sun'), special: 'prism' };
    ppBoard[2][3] = { ...makeTile('plum'), special: 'prism' };
    const ppRes = trySwap(
      ppBoard,
      { row: 2, col: 2 },
      { row: 2, col: 3 },
      DEFAULT_OPTIONS,
      createRng(23),
    );
    expect(ppRes.valid).toBe(true);
    expect(ppRes.steps[0].clearedCount).toBe(64);
  });

  it('handles all 5 blocker types, void cutouts, obstacle-aware gravity, and shuffle exclusions', () => {
    const hazards: HazardGrid = Array.from({ length: 8 }, () =>
      Array.from({ length: 8 }, () => null),
    );
    hazards[0][0] = { blocked: true };
    hazards[1][3] = { blocker: 'crate', layers: 1 };
    hazards[3][3] = { blocker: 'ice', layers: 2 };
    hazards[3][4] = { blocker: 'yarn_lock', layers: 1 };
    hazards[1][2] = { blocker: 'crust', layers: 1 };
    hazards[1][1] = { blocker: 'honey', layers: 1 };

    const grid = buildBoardFromPattern([
      'mkpmkpmk',
      'sspkpmkp', // (1,0..1) sun, (1,2) plum
      'kpsmkpmk', // (2,2) sun -> swap (1,2) with (2,2) matches (1,0..2) sun, adjacent to crate at (1,3)!
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
    ]);
    grid[0][0] = null; // blocked void
    grid[1][3] = null; // crate

    // Ice at (3,3) and yarn_lock at (3,4) must NOT be swappable
    const lockedSwap = trySwap(
      grid,
      { row: 3, col: 3 },
      { row: 3, col: 4 },
      DEFAULT_OPTIONS,
      createRng(31),
      hazards,
    );
    expect(lockedSwap.valid).toBe(false);

    // Swap (1,2) 'p' with (2,2) 's' -> clears (1,0..2) sun, breaks honey at (1,1), crust at (1,2), and crate at (1,3)!
    const swapRes = trySwap(
      grid,
      { row: 1, col: 2 },
      { row: 2, col: 2 },
      DEFAULT_OPTIONS,
      createRng(32),
      hazards,
    );
    expect(swapRes.valid).toBe(true);
    expect(swapRes.clearedBlockersByKind?.honey).toBe(1);
    expect(swapRes.clearedBlockersByKind?.crust).toBe(1);
    expect(swapRes.clearedBlockersByKind?.crate).toBe(1);
    // Blocked void remains null, crate cell got refilled after breaking!
    expect(swapRes.board[0][0]).toBeNull();
    expect(swapRes.board[1][3]).not.toBeNull();

    // Ice (layers=2) and yarn_lock remain untouched on shuffleBoard
    const iceTileBefore = grid[3][3];
    const yarnTileBefore = grid[3][4];
    const shuffled = shuffleBoard(grid, DEFAULT_OPTIONS, createRng(33), hazards);
    expect(shuffled[0][0]).toBeNull();
    expect(shuffled[1][3]).toBeNull();
    expect(shuffled[3][3]?.id).toBe(iceTileBefore?.id);
    expect(shuffled[3][4]?.id).toBe(yarnTileBefore?.id);

    // applyBoardEffect bomb_3x3 hits 2-layer ice -> drops to 1 layer (tile remains encased) and breaks 1-layer yarn_lock
    // Also place a crate inside the 3x3 at (2,3) on the post-swap board/hazards
    const postHazards = swapRes.hazards!;
    const postGrid = swapRes.board;
    postHazards[2][3] = { blocker: 'crate', layers: 1 };
    postGrid[2][3] = null;
    const bombRes = applyBoardEffect(
      postGrid,
      { kind: 'bomb_3x3', center: { row: 3, col: 3 } },
      DEFAULT_OPTIONS,
      createRng(34),
      postHazards,
    );
    expect(bombRes.valid).toBe(true);
    expect(bombRes.hazards?.[3][3]?.blocker).toBe('ice');
    expect(bombRes.hazards?.[3][3]?.layers).toBe(1);
    expect(bombRes.clearedBlockersByKind?.yarn_lock).toBe(1);
    expect(bombRes.clearedBlockersByKind?.crate).toBe(1);

    // Diagonal gravity / refill below permanent blocked barrier leaves zero null holes on playable cells
    const barrierHazards: HazardGrid = Array.from({ length: 8 }, () =>
      Array.from({ length: 8 }, () => null),
    );
    barrierHazards[2][4] = { blocked: true };
    const barrierGrid = createInitialPlayableBoard(
      DEFAULT_OPTIONS,
      createRng(35),
      barrierHazards,
    );
    expect(barrierGrid[2][4]).toBeNull();
    const belowRes = applyBoardEffect(
      barrierGrid,
      { kind: 'clear_row', center: { row: 3, col: 0 } },
      DEFAULT_OPTIONS,
      createRng(36),
      barrierHazards,
    );
    expect(belowRes.valid).toBe(true);
    expect(belowRes.board[2][4]).toBeNull();
    expect(belowRes.board[3][4]).not.toBeNull();
  });
});
