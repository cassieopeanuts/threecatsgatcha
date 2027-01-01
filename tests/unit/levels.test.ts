import { describe, expect, it } from 'vitest';
import { GAME_CONFIG } from '../../src/config.ts';
import {
  createInitialPlayableBoard,
  findMatches,
  findValidMoves,
} from '../../src/core/board.ts';
import {
  areAllObjectivesMet,
  createInitialLevelState,
  evaluateLevelStatus,
  getLevelById,
  getObjectiveProgress,
  isObjectiveMet,
  LEVELS,
} from '../../src/core/levels.ts';
import { createRng } from '../../src/core/rng.ts';
import type { BoardGrid, CellCoord, Tile, TileKind } from '../../src/core/types.ts';
import { GameStore } from '../../src/state/gameState.ts';

let levelTestTileId = 20_000;
function tile(kind: TileKind): Tile {
  return { id: levelTestTileId++, kind };
}

/**
 * Replaces the rows of a target BoardGrid in-place (on a freshly constructed
 * GameStore for test orchestration) so exact last-move win / loss scenarios can
 * be driven strictly through GameStore.attemptSwap.
 */
function overwriteGridWithPattern(grid: BoardGrid, rows: string[]): void {
  const map: Record<string, TileKind> = {
    s: 'sun',
    m: 'mint',
    b: 'berry',
    k: 'sky',
    p: 'plum',
  };
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r].length; c++) {
      const ch = rows[r][c];
      grid[r][c] = tile(map[ch]);
    }
  }
}

/**
 * Builds an 8x8 board that clears 3 tiles of `clearChar` at row 0 cols 0..2
 * when swapping (0,2)<->(1,2), while keeping rows 1..7 in a strict period-3
 * Latin pattern so gravity never cascades vertically into accidental objectives.
 */
function setTopRowClearPattern(grid: BoardGrid, clearChar: 's' | 'm' | 'b'): void {
  const c0 = clearChar;
  const rows = [
    `${c0}${c0}pkpmkp`,
    `kp${c0}mkpmk`,
    'mkpmkpmk',
    'pmkpmkpm',
    'kpmkpmkp',
    'mkpmkpmk',
    'pmkpmkpm',
    'kpmkpmkp',
  ];
  overwriteGridWithPattern(grid, rows);
}

function findInvalidSwap(board: BoardGrid): [CellCoord, CellCoord] {
  const validSet = new Set(
    findValidMoves(board, GAME_CONFIG.board.minMatch).flatMap(([a, b]) => [
      `${a.row},${a.col}->${b.row},${b.col}`,
      `${b.row},${b.col}->${a.row},${a.col}`,
    ]),
  );
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[0].length - 1; c++) {
      if (!validSet.has(`${r},${c}->${r},${c + 1}`)) {
        return [
          { row: r, col: c },
          { row: r, col: c + 1 },
        ];
      }
    }
  }
  throw new Error('Expected at least one invalid adjacent swap');
}

describe('levels and GameStore progression', () => {
  it('defines 60 curated & chaptered Candy Crush levels with valid objectives, move limits, star thresholds, and positive rewardSpins', () => {
    expect(LEVELS.length).toBe(60);
    for (let i = 0; i < LEVELS.length; i++) {
      const lvl = LEVELS[i];
      expect(lvl.id).toBe(i + 1);
      expect(lvl.rows).toBe(8);
      expect(lvl.cols).toBe(8);
      expect(lvl.maxMoves).toBeGreaterThan(0);
      expect(lvl.objectives.length).toBeGreaterThan(0);
      expect(lvl.rewardSpins).toBeGreaterThan(0);
      expect(getLevelById(lvl.id)).toBe(lvl);
    }
  });

  it('pure objective & status evaluators handle progress, win-on-last-move, and loss correctly', () => {
    const lvl1 = getLevelById(1);
    const state = createInitialLevelState(lvl1);
    expect(state.status).toBe('playing');
    expect(state.movesLeft).toBe(lvl1.maxMoves);

    // Partial progress
    state.score = 300;
    state.collectedByKind.sun = 4;
    expect(getObjectiveProgress(lvl1.objectives[0], state)).toEqual({
      current: 4,
      target: 10,
    });
    expect(isObjectiveMet(lvl1.objectives[0], state)).toBe(false);
    expect(areAllObjectivesMet(lvl1, state)).toBe(false);
    expect(evaluateLevelStatus(lvl1, state)).toBe('playing');

    // Out of moves with unmet objectives -> lost
    state.movesLeft = 0;
    expect(evaluateLevelStatus(lvl1, state)).toBe('lost');

    // Winning on the exact last move (movesLeft === 0 AND all objectives met) -> won!
    state.collectedByKind.sun = 10;
    state.collectedByKind.berry = 10;
    state.score = 600;
    expect(areAllObjectivesMet(lvl1, state)).toBe(true);
    expect(evaluateLevelStatus(lvl1, state)).toBe('won');
  });

  it('GameStore decrements movesLeft only on valid swaps and refuses invalid swaps without decrement', () => {
    const store = new GameStore({ rng: createRng(101), skipStorage: true });
    const initial = store.getSnapshot();
    const startingMoves = initial.level.movesLeft;

    const invalidPair = findInvalidSwap(initial.board);
    const invalidRes = store.attemptSwap(invalidPair[0], invalidPair[1]);
    expect(invalidRes.valid).toBe(false);
    expect(store.getSnapshot().level.movesLeft).toBe(startingMoves);
    expect(store.getSnapshot().level.movesUsed).toBe(0);

    const validMoves = findValidMoves(store.getSnapshot().board, GAME_CONFIG.board.minMatch);
    expect(validMoves.length).toBeGreaterThan(0);

    const validRes = store.attemptSwap(validMoves[0][0], validMoves[0][1]);
    expect(validRes.valid).toBe(true);
    expect(store.getSnapshot().level.movesLeft).toBe(startingMoves - 1);
    expect(store.getSnapshot().level.movesUsed).toBe(1);
    expect(store.getSnapshot().level.score).toBeGreaterThan(0);
  });

  it('gates highestUnlockedLevel, wins on last move, refuses swaps after win, and grants rewardSpins on first clear only', () => {
    const store = new GameStore({ rng: createRng(202), skipStorage: true });
    expect(store.getSnapshot().highestUnlockedLevel).toBe(1);
    expect(store.getSnapshot().spins).toBe(0);

    // Level 2 is locked initially
    expect(store.startLevel(2)).toBe(false);
    expect(store.getSnapshot().level.levelId).toBe(1);

    // Level 1 needs: 10 sun, 10 berry, 600 score in 15 moves.
    // Spend 3 moves clearing 3 sun each (9 sun), 3 moves clearing 3 berry each (9 berry),
    // and 8 moves clearing 3 mint each (movesUsed = 14, movesLeft = 1, objectives still unmet).
    const freshStore = new GameStore({ rng: createRng(303), skipStorage: true });
    for (let i = 0; i < 3; i++) {
      setTopRowClearPattern(freshStore.getSnapshot().board, 's');
      expect(freshStore.attemptSwap({ row: 0, col: 2 }, { row: 1, col: 2 }).valid).toBe(true);
    }
    for (let i = 0; i < 3; i++) {
      setTopRowClearPattern(freshStore.getSnapshot().board, 'b');
      expect(freshStore.attemptSwap({ row: 0, col: 2 }, { row: 1, col: 2 }).valid).toBe(true);
    }
    for (let i = 0; i < 8; i++) {
      setTopRowClearPattern(freshStore.getSnapshot().board, 'm');
      expect(freshStore.attemptSwap({ row: 0, col: 2 }, { row: 1, col: 2 }).valid).toBe(true);
    }

    const beforeLastMove = freshStore.getSnapshot();
    expect(beforeLastMove.level.movesLeft).toBe(1);
    expect(beforeLastMove.level.status).toBe('playing');

    // Move 15 (the very last move): swap (0,2) 'b' with (0,3) 's' in 'ssbsbbmk' -> clears 3 sun AND 3 berry!
    overwriteGridWithPattern(freshStore.getSnapshot().board, [
      'ssbsbbmk',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
    ]);
    const finalSwap = freshStore.attemptSwap({ row: 0, col: 2 }, { row: 0, col: 3 });
    expect(finalSwap.valid).toBe(true);

    const wonSnap = freshStore.getSnapshot();
    expect(wonSnap.level.movesLeft).toBe(0);
    expect(wonSnap.level.status).toBe('won');
    expect(wonSnap.level.collectedByKind.sun).toBeGreaterThanOrEqual(10);
    expect(wonSnap.level.collectedByKind.berry).toBeGreaterThanOrEqual(10);
    expect(wonSnap.level.score).toBeGreaterThanOrEqual(600);
    expect(wonSnap.highestUnlockedLevel).toBe(2);
    expect(wonSnap.clearedLevelIds).toContain(1);
    expect(wonSnap.spins).toBe(LEVELS[0].rewardSpins);

    // Refuses swaps when status !== 'playing'
    const anyValid = findValidMoves(wonSnap.board, 3)[0];
    if (anyValid) {
      const blocked = freshStore.attemptSwap(anyValid[0], anyValid[1]);
      expect(blocked.valid).toBe(false);
    }
    expect(freshStore.selectCell({ row: 0, col: 0 })).toBe(false);

    // Level 2 is now unlocked
    expect(freshStore.startLevel(2)).toBe(true);
    expect(freshStore.getSnapshot().level.levelId).toBe(2);

    // Replaying and winning Level 1 again does NOT grant rewardSpins a second time
    expect(freshStore.startLevel(1)).toBe(true);
    for (let i = 0; i < 4; i++) {
      setTopRowClearPattern(freshStore.getSnapshot().board, 's');
      freshStore.attemptSwap({ row: 0, col: 2 }, { row: 1, col: 2 });
    }
    for (let i = 0; i < 4; i++) {
      setTopRowClearPattern(freshStore.getSnapshot().board, 'b');
      freshStore.attemptSwap({ row: 0, col: 2 }, { row: 1, col: 2 });
    }
    expect(freshStore.getSnapshot().level.status).toBe('won');
    expect(freshStore.getSnapshot().spins).toBe(LEVELS[0].rewardSpins);
  });

  it('transitions to lost when movesLeft reaches 0 with unmet objectives and refuses further swaps', () => {
    const store = new GameStore({ rng: createRng(404), skipStorage: true });
    const totalMoves = store.getSnapshot().level.maxMoves;

    // Spend all moves clearing 'mint' at row 0 (not a Level 1 objective)
    for (let i = 0; i < totalMoves; i++) {
      setTopRowClearPattern(store.getSnapshot().board, 'm');
      const res = store.attemptSwap({ row: 0, col: 2 }, { row: 1, col: 2 });
      expect(res.valid).toBe(true);
    }

    const lostSnap = store.getSnapshot();
    expect(lostSnap.level.movesLeft).toBe(0);
    expect(lostSnap.level.status).toBe('lost');
    expect(lostSnap.highestUnlockedLevel).toBe(1);
    expect(lostSnap.spins).toBe(0);

    // Swaps must be refused while status === 'lost'
    setTopRowClearPattern(store.getSnapshot().board, 's');
    const blocked = store.attemptSwap({ row: 0, col: 2 }, { row: 1, col: 2 });
    expect(blocked.valid).toBe(false);
    expect(store.getSnapshot().level.movesLeft).toBe(0);
  });

  it('keeps Level 1 clean, verifies all 60 levels are initially playable, and evaluates clear_blocker & trigger_special objectives', () => {
    expect(LEVELS[0].hazards).toBeUndefined();

    for (const lvl of LEVELS) {
      const options = {
        rows: lvl.rows,
        cols: lvl.cols,
        minMatch: GAME_CONFIG.board.minMatch,
        tileKinds: GAME_CONFIG.board.tileKinds,
        hazards: lvl.hazards,
      };
      const board = createInitialPlayableBoard(options, createRng(1000 + lvl.id), lvl.hazards);
      expect(findMatches(board, options.minMatch, lvl.hazards)).toEqual([]);
      expect(findValidMoves(board, options.minMatch, lvl.hazards).length).toBeGreaterThan(0);

      for (const obj of lvl.objectives) {
        if (obj.type === 'clear_blocker') {
          let available = 0;
          for (const row of lvl.hazards ?? []) {
            for (const cell of row) {
              if (cell && !cell.blocked && cell.blocker === obj.blocker) {
                available++;
              }
            }
          }
          expect(available).toBeGreaterThanOrEqual(obj.target);
        }
      }
    }

    const lvl5 = getLevelById(5);
    const st = createInitialLevelState(lvl5);
    expect(st.clearedBlockersByKind.crate).toBe(0);
    expect(st.specialsTriggered).toBe(0);

    const crateObj = lvl5.objectives.find((o) => o.type === 'clear_blocker')!;
    const specialObj = lvl5.objectives.find((o) => o.type === 'trigger_special')!;
    expect(isObjectiveMet(crateObj, st)).toBe(false);
    expect(isObjectiveMet(specialObj, st)).toBe(false);

    st.clearedBlockersByKind.crate = 4;
    st.specialsTriggered = 1;
    expect(getObjectiveProgress(crateObj, st)).toEqual({ current: 4, target: 4 });
    expect(getObjectiveProgress(specialObj, st)).toEqual({ current: 1, target: 1 });
    expect(isObjectiveMet(crateObj, st)).toBe(true);
    expect(isObjectiveMet(specialObj, st)).toBe(true);
  });
});
