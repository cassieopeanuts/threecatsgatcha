import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STARTER_DISC_ID } from '../../src/arcade/catalog.ts';
import { ChiptuneEngine, type ChiptuneGenre, type ChiptuneSfxKind } from '../../src/audio/chiptune.ts';
import {
  ALL_MUSIC_SLOTS,
  MusicManager,
  type MusicManifest,
} from '../../src/audio/musicManager.ts';
import {
  createBattleState,
  executeBattleSkill,
  getActorById,
  getLivingActors,
  getValidTargetsForSkill,
  stepEnemyTurn,
  swapPartyRanks,
} from '../../src/battle/engine.ts';
import { GAME_CONFIG } from '../../src/config.ts';
import {
  applyBoardEffect,
  cloneHazards,
  createInitialPlayableBoard,
  findMatches,
  findValidMoves,
  shuffleBoard,
  trySwap,
  type BoardOptions,
} from '../../src/core/board.ts';
import { getLevelById, LEVELS } from '../../src/core/levels.ts';
import { createRng, type Rng } from '../../src/core/rng.ts';
import type { BoardGrid, HazardGrid, Tile, TileKind } from '../../src/core/types.ts';
import {
  BASE_PAW_POINTS,
  CAT_BY_ID,
  CAT_CATALOG,
  PAW_XP_MAX_CAP,
} from '../../src/gacha/catalog.ts';
import { getCatBattleStats } from '../../src/gacha/progression.ts';
import { GameStore } from '../../src/state/gameState.ts';

let probeTileId = 90_000;
function makeTile(kind: TileKind, special?: Tile['special']): Tile {
  const t: Tile = { id: probeTileId++, kind };
  if (special && special !== 'none') t.special = special;
  return t;
}

function buildPatternGrid(rows: string[]): BoardGrid {
  const map: Record<string, TileKind> = {
    s: 'sun',
    m: 'mint',
    b: 'berry',
    k: 'sky',
    p: 'plum',
  };
  return rows.map((row) => row.split('').map((ch) => makeTile(map[ch])));
}

function assertBoardHazardInvariants(
  grid: BoardGrid,
  hazards: HazardGrid | undefined,
  context: string,
): void {
  const seenIds = new Set<number>();
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      const h = hazards?.[r]?.[c];
      const cell = grid[r][c];
      const isVoidOrCrate =
        Boolean(h?.blocked) || (h?.blocker === 'crate' && (h.layers ?? 1) > 0);
      if (isVoidOrCrate) {
        expect(cell, `${context} (${r},${c}) void/crate must be null`).toBeNull();
      } else {
        expect(cell, `${context} (${r},${c}) playable cell must not be null`).not.toBeNull();
        expect(seenIds.has(cell!.id), `${context} duplicate tile id ${cell!.id}`).toBe(false);
        seenIds.add(cell!.id);
      }
    }
  }
}

function makeMockWindow(search: string, initialStorage?: Record<string, string>) {
  const storage = new Map<string, string>(Object.entries(initialStorage ?? {}));
  return {
    location: { search },
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
      clear: () => {
        storage.clear();
      },
    },
  };
}

function makeFixedRng(values: number[]): Rng {
  let idx = 0;
  const next = () => {
    const v = values[idx % values.length];
    idx++;
    return v;
  };
  return {
    next,
    nextInt(maxExclusive: number) {
      return Math.floor(next() * maxExclusive);
    },
    pick<T>(items: readonly T[]): T {
      return items[Math.floor(next() * items.length)];
    },
  };
}

describe('Gate 2 Challenger Empirical Probes', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  });

  // ---------------------------------------------------------------------------
  // 1. Match-3 Hazard & Special Stability
  // ---------------------------------------------------------------------------
  describe('1. Match-3 Hazard & Special Stability', () => {
    it('completes 60+ random swaps, cascades, and shuffles across boss levels 10/20/30/40/50/60 with zero holes or infinite loops', () => {
      const bossLevels = [10, 20, 30, 40, 50, 60];
      for (const lvlId of bossLevels) {
        const levelDef = getLevelById(lvlId);
        let hazards = cloneHazards(levelDef.hazards, levelDef.rows, levelDef.cols);
        const rng = createRng(lvlId * 1009);
        const options: BoardOptions = {
          rows: levelDef.rows,
          cols: levelDef.cols,
          minMatch: GAME_CONFIG.board.minMatch,
          tileKinds: GAME_CONFIG.board.tileKinds,
          hazards,
        };

        let board = createInitialPlayableBoard(options, rng, hazards);
        assertBoardHazardInvariants(board, hazards, `lvl ${lvlId} init`);
        expect(findMatches(board, 3, hazards)).toEqual([]);

        // Snapshot initial ice/yarn_lock/blocked/crate before shuffle
        const lockedBefore: Array<{ r: number; c: number; id: number | null; kind: TileKind | null }> = [];
        for (let r = 0; r < levelDef.rows; r++) {
          for (let c = 0; c < levelDef.cols; c++) {
            const h = hazards[r][c];
            if (h?.blocked || h?.blocker === 'crate' || h?.blocker === 'ice' || h?.blocker === 'yarn_lock') {
              lockedBefore.push({
                r,
                c,
                id: board[r][c]?.id ?? null,
                kind: board[r][c]?.kind ?? null,
              });
            }
          }
        }

        const shuffledInit = shuffleBoard(board, options, rng, hazards);
        assertBoardHazardInvariants(shuffledInit, hazards, `lvl ${lvlId} shuffleInit`);
        for (const snap of lockedBefore) {
          expect(shuffledInit[snap.r][snap.c]?.id ?? null).toBe(snap.id);
          expect(shuffledInit[snap.r][snap.c]?.kind ?? null).toBe(snap.kind);
        }
        board = shuffledInit;

        for (let step = 0; step < 12; step++) {
          let moves = findValidMoves(board, 3, hazards);
          if (moves.length === 0) {
            board = shuffleBoard(board, options, rng, hazards);
            moves = findValidMoves(board, 3, hazards);
            expect(moves.length).toBeGreaterThan(0);
          }

          const picked = moves[rng.nextInt(moves.length)];
          const res = trySwap(board, picked[0], picked[1], options, rng, hazards);
          expect(res.valid).toBe(true);
          board = res.board;
          hazards = res.hazards ?? hazards;
          assertBoardHazardInvariants(board, hazards, `lvl ${lvlId} step ${step}`);
          expect(findMatches(board, 3, hazards)).toEqual([]);
        }
      }
    });

    it('verifies all 60 levels initialize playably and every clear_blocker objective does not exceed available blockers', () => {
      for (const lvl of LEVELS) {
        const rng = createRng(lvl.id * 73);
        const hazards = cloneHazards(lvl.hazards, lvl.rows, lvl.cols);
        const options: BoardOptions = {
          rows: lvl.rows,
          cols: lvl.cols,
          minMatch: 3,
          tileKinds: GAME_CONFIG.board.tileKinds,
          hazards,
        };
        const board = createInitialPlayableBoard(options, rng, hazards);
        assertBoardHazardInvariants(board, hazards, `lvl ${lvl.id}`);
        expect(findValidMoves(board, 3, hazards).length).toBeGreaterThan(0);

        for (const obj of lvl.objectives) {
          if (obj.type === 'clear_blocker') {
            let available = 0;
            for (const row of hazards) {
              for (const cell of row) {
                if (cell && !cell.blocked && cell.blocker === obj.blocker) {
                  available++;
                }
              }
            }
            expect(
              available,
              `Level ${lvl.id} requires clearing ${obj.target} ${obj.blocker} but only ${available} exist`,
            ).toBeGreaterThanOrEqual(obj.target);
          }
        }
      }
    });

    it('handles circular multi-special chain detonations (bomb+bomb, prism+prism, line_h+line_v, cyclic ring) without infinite recursion', () => {
      const options: BoardOptions = {
        rows: 8,
        cols: 8,
        minMatch: 3,
        tileKinds: GAME_CONFIG.board.tileKinds,
      };

      // Build a board with a cyclic web of bombs & line specials across the grid
      const grid = buildPatternGrid([
        'mkpmkpmk',
        'pmkpmkpm',
        'kpmkpmkp',
        'mkpmkpmk',
        'pmkpmkpm',
        'kpmkpmkp',
        'mkpmkpmk',
        'pmkpmkpm',
      ]);
      grid[3][3] = makeTile('sun', 'line_h');
      grid[3][4] = makeTile('mint', 'line_v');
      grid[3][0] = makeTile('berry', 'bomb');
      grid[2][0] = makeTile('sky', 'line_v');
      grid[7][0] = makeTile('plum', 'line_h');
      grid[7][4] = makeTile('sun', 'bomb');

      const hazards: HazardGrid = Array.from({ length: 8 }, () =>
        Array.from({ length: 8 }, () => null),
      );
      hazards[3][2] = { blocker: 'crust', layers: 1 };
      hazards[3][6] = { blocker: 'honey', layers: 1 };
      hazards[6][4] = { blocker: 'yarn_lock', layers: 1 };

      const res = trySwap(
        grid,
        { row: 3, col: 3 },
        { row: 3, col: 4 },
        options,
        createRng(42),
        hazards,
      );
      expect(res.valid).toBe(true);
      // 6 specials in the chain: line_h(3,3)+line_v(3,4) -> bomb(3,0) -> line_v(2,0) -> line_h(7,0) -> bomb(7,4)
      expect(res.specialsTriggered).toBeGreaterThanOrEqual(6);
      expect(res.clearedBlockersByKind?.crust).toBe(1);
      expect(res.clearedBlockersByKind?.honey).toBe(1);
      expect(res.clearedBlockersByKind?.yarn_lock).toBe(1);
      assertBoardHazardInvariants(res.board, res.hazards, 'cyclic special chain');
    });

    it('PROBE: prism + bomb swap should detonate the partner bomb even when partner is the only tile of its kind', () => {
      const options: BoardOptions = {
        rows: 8,
        cols: 8,
        minMatch: 3,
        tileKinds: GAME_CONFIG.board.tileKinds,
      };
      // Board with ONLY sun/mint/sky/plum except (3,4) which is a 'berry' bomb!
      const grid = buildPatternGrid([
        'smkpsmkp',
        'kpsmkpsm',
        'mkpsmkps',
        'psmkpsmk',
        'smkpsmkp',
        'kpsmkpsm',
        'mkpsmkps',
        'psmkpsmk',
      ]);
      grid[3][3] = makeTile('sun', 'prism');
      grid[3][4] = makeTile('berry', 'bomb');

      const res = trySwap(
        grid,
        { row: 3, col: 3 },
        { row: 3, col: 4 },
        options,
        createRng(55),
      );
      expect(res.valid).toBe(true);
      // Partner bomb moves to (3,3) and explodes 3x3 (rows 2..4, cols 2..4), which also contains prism at (3,4) = 9 unique cells
      expect(res.steps[0].clearedCount).toBe(9);
      expect(res.specialsTriggered).toBeGreaterThanOrEqual(2);

      // Also verify multi-tile conversion when a second 'berry' tile sits outside the 3x3 at (0,0)
      const gridMulti = buildPatternGrid([
        'smkpsmkp',
        'kpsmkpsm',
        'mkpsmkps',
        'psmkpsmk',
        'smkpsmkp',
        'kpsmkpsm',
        'mkpsmkps',
        'psmkpsmk',
      ]);
      gridMulti[0][0] = makeTile('berry');
      gridMulti[3][3] = makeTile('sun', 'prism');
      gridMulti[3][4] = makeTile('berry', 'bomb');

      const resMulti = trySwap(
        gridMulti,
        { row: 3, col: 3 },
        { row: 3, col: 4 },
        options,
        createRng(56),
      );
      expect(resMulti.valid).toBe(true);
      // 3x3 around (3,3) = 9 cells + 2x2 corner around (0,0) = 4 cells -> 13 unique cells
      expect(resMulti.steps[0].clearedCount).toBeGreaterThanOrEqual(13);
      expect(resMulti.specialsTriggered).toBeGreaterThanOrEqual(3);
    });

    it('PROBE: shuffleBoard must preserve ice and yarn_lock tiles even when movable cells are constrained and permutations deadlock', () => {
      const hazards: HazardGrid = Array.from({ length: 8 }, () =>
        Array.from({ length: 8 }, () => null),
      );
      const grid: BoardGrid = Array.from({ length: 8 }, () =>
        Array.from({ length: 8 }, () => null),
      );
      // Fill rows 0..7 with ice except 3 movable cells in row 0: (0,2), (0,5), (0,6)
      // Wait: place pairs of identical ice tiles next to every movable slot so naive re-roll creates 3-matches,
      // and use distinct kinds on movable slots so NO valid move exists (forcing fallback!).
      const kinds: TileKind[] = ['sun', 'mint', 'berry', 'sky', 'plum'];
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          hazards[r][c] = { blocker: 'ice', layers: 1 };
          grid[r][c] = makeTile(kinds[(r * 2 + c) % 4]); // deadlocked 4-kind pattern
        }
      }
      // Make (0,0) and (0,1) movable, and (0,2),(0,3) ice 'sun' so picking 'sun' at (0,1) matches;
      // actually only 2 movable cells means findValidMoves is ALWAYS 0 regardless of permutation/reroll!
      hazards[0][0] = null;
      hazards[0][1] = null;
      grid[0][0] = makeTile('plum');
      grid[0][1] = makeTile('berry');

      const iceIdsBefore = new Map<string, number>();
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          if (hazards[r][c]?.blocker === 'ice') {
            iceIdsBefore.set(`${r},${c}`, grid[r][c]!.id);
          }
        }
      }

      const options: BoardOptions = {
        rows: 8,
        cols: 8,
        minMatch: 3,
        tileKinds: GAME_CONFIG.board.tileKinds,
        hazards,
      };

      const shuffled = shuffleBoard(grid, options, createRng(77), hazards);
      for (const [key, id] of iceIdsBefore.entries()) {
        const [r, c] = key.split(',').map(Number);
        expect(shuffled[r][c]?.id, `ice tile at (${r},${c}) was overwritten by shuffleBoard`).toBe(id);
      }
    });

    it('PROBE: applyBoardEffect bomb_3x3 centered on a special tile should trigger that special', () => {
      const options: BoardOptions = {
        rows: 8,
        cols: 8,
        minMatch: 3,
        tileKinds: GAME_CONFIG.board.tileKinds,
      };
      const grid = buildPatternGrid([
        'mkpmkpmk',
        'pmkpmkpm',
        'kpmkpmkp',
        'mkpmkpmk',
        'pmkpmkpm',
        'kpmkpmkp',
        'mkpmkpmk',
        'pmkpmkpm',
      ]);
      // Place a line_h special right at the bomb_3x3 center (3,3)
      grid[3][3] = makeTile('sun', 'line_h');

      const res = applyBoardEffect(
        grid,
        { kind: 'bomb_3x3', center: { row: 3, col: 3 } },
        options,
        createRng(88),
      );
      expect(res.valid).toBe(true);
      expect(res.specialsTriggered).toBeGreaterThanOrEqual(1);
      // 3x3 (9 cells) + remaining 5 cells of row 3 = 14 cells cleared
      expect(res.steps[0].clearedCount).toBeGreaterThanOrEqual(14);
    });
  });

  // ---------------------------------------------------------------------------
  // 2. R1 Large-Limit Progression & Migration
  // ---------------------------------------------------------------------------
  describe('2. R1 Large-Limit Progression & Save Migration', () => {
    it('clamps catXp strictly at PAW_XP_MAX_CAP = 250_000 on unlock overflow, subsequent clears, and save load', () => {
      const saved = JSON.stringify({
        version: 4,
        locale: 'en',
        highestUnlockedLevel: 1,
        clearedLevelIds: [],
        spins: 0,
        coins: 0,
        pity: { sinceSR: 0, sinceSSR: 0, totalPulls: 0 },
        collection: {
          cat_tabby: { id: 'cat_tabby', count: 1, shards: 0, level: 1, unlockedVia: 'starter' },
        },
        pawProgress: { cat_mint: 490 },
        catXp: { cat_tabby: PAW_XP_MAX_CAP - 10, cat_mint: 999_999 },
        equippedCatIds: ['cat_tabby'],
        currentLevelId: 1,
      });

      (globalThis as Record<string, unknown>).window = makeMockWindow('', {
        [GAME_CONFIG.storageKey]: saved,
      });
      const store = new GameStore({ rng: createRng(12), skipStorage: false });
      expect(store.getSnapshot().catXp.cat_mint).toBe(PAW_XP_MAX_CAP);

      // Force a sun match with cat_tabby tiles -> cat_tabby must clamp at 250_000
      const setSwapBoard = (catId: string) => {
        const curBoard = store.getSnapshot().board;
        const rows = ['sspkpmkp', 'kpsmkpmk', 'mkpmkpmk', 'pmkpmkpm', 'kpmkpmkp', 'mkpmkpmk', 'pmkpmkpm', 'kpmkpmkp'];
        const map: Record<string, TileKind> = { s: 'sun', m: 'mint', b: 'berry', k: 'sky', p: 'plum' };
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            curBoard[r][c] = makeTile(map[rows[r][c]]);
          }
        }
        curBoard[0][0]!.catId = catId;
        curBoard[0][1]!.catId = catId;
        curBoard[1][2]!.catId = catId;
      };
      setSwapBoard('cat_tabby');
      expect(store.attemptSwap({ row: 0, col: 2 }, { row: 1, col: 2 }).valid).toBe(true);
      expect(store.getSnapshot().catXp.cat_tabby).toBe(PAW_XP_MAX_CAP);

      // Test fresh unowned cat_honey with 490 -> surplus 20 into catXp.cat_honey = 20
      store.getSnapshot().pawProgress.cat_honey = 490;
      if (store.getSnapshot().level.status !== 'playing') store.retryLevel();
      setSwapBoard('cat_honey');
      expect(store.attemptSwap({ row: 0, col: 2 }, { row: 1, col: 2 }).valid).toBe(true);
      const afterUnlock = store.getSnapshot();
      expect(afterUnlock.collection.cat_honey).toBeDefined();
      expect(afterUnlock.pawProgress.cat_honey).toBe(500);
      expect(afterUnlock.catXp.cat_honey).toBe(3 * BASE_PAW_POINTS - 10);
    });

    it('enforces monotonic getCatBattleStats scaling across 0..250_000 XP for all 27 cats and handles invalid inputs safely', () => {
      const xpPoints = [0, 250, 1500, 13750, 52500, 116250, 205000, PAW_XP_MAX_CAP, PAW_XP_MAX_CAP * 2];
      for (const cat of CAT_CATALOG) {
        const owned = { id: cat.id, count: 1, shards: 0, level: 3, unlockedVia: 'gacha' as const };
        let prev = getCatBattleStats(cat, owned, -500, -10);
        expect(prev.pawRank).toBe(0);
        for (const xp of xpPoints) {
          const cur = getCatBattleStats(cat, owned, xp, 100);
          expect(cur.maxHp).toBeGreaterThanOrEqual(prev.maxHp);
          expect(cur.attack).toBeGreaterThanOrEqual(prev.attack);
          expect(cur.defense).toBeGreaterThanOrEqual(prev.defense);
          expect(cur.speed).toBeGreaterThanOrEqual(prev.speed);
          expect(cur.critPct).toBeGreaterThanOrEqual(prev.critPct);
          expect(cur.pawRank).toBeGreaterThanOrEqual(prev.pawRank);
          expect(cur.powerScore).toBeGreaterThanOrEqual(prev.powerScore);
          prev = cur;
        }
        const nanStats = getCatBattleStats(cat, owned, Number.NaN, Number.NaN);
        expect(Number.isFinite(nanStats.powerScore)).toBe(true);
        expect(nanStats.pawRank).toBe(0);
      }
    });

    it('migrates v2 and v3 saves accurately at biome boundaries (10, 11, 20, 21, 60)', () => {
      const cases: Array<{ version: 2 | 3; highestUnlockedLevel: number; expectedBiomes: number[] }> = [
        { version: 2, highestUnlockedLevel: 10, expectedBiomes: [] },
        { version: 2, highestUnlockedLevel: 11, expectedBiomes: [1] },
        { version: 3, highestUnlockedLevel: 20, expectedBiomes: [1] },
        { version: 3, highestUnlockedLevel: 21, expectedBiomes: [1, 2] },
        { version: 3, highestUnlockedLevel: 60, expectedBiomes: [1, 2, 3, 4, 5] },
      ];

      for (const tc of cases) {
        const payload = JSON.stringify({
          version: tc.version,
          locale: 'ru',
          highestUnlockedLevel: tc.highestUnlockedLevel,
          clearedLevelIds: [],
          spins: 1,
          pity: { sinceSR: 0, sinceSSR: 0, totalPulls: 0 },
          collection: {
            cat_tabby: { id: 'cat_tabby', count: 1, shards: 0, level: 1, unlockedVia: 'starter' },
          },
          pawProgress: {},
          equippedCatIds: ['cat_tabby'],
          currentLevelId: tc.highestUnlockedLevel,
        });
        (globalThis as Record<string, unknown>).window = makeMockWindow('', {
          [GAME_CONFIG.storageKey]: payload,
        });
        const store = new GameStore({ rng: createRng(19), skipStorage: false });
        const cleared = store.getSnapshot().biomeBossCleared;
        for (let b = 1; b <= 6; b++) {
          if (tc.expectedBiomes.includes(b)) {
            expect(cleared[b]).toBe(true);
          } else {
            expect(cleared[b]).toBeUndefined();
          }
        }
      }
    });
  });

  // ---------------------------------------------------------------------------
  // 3. R3.2 Darkest Dungeon Edge Cases
  // ---------------------------------------------------------------------------
  describe('3. R3.2 Darkest Dungeon Edge Cases', () => {
    function assertContiguousRanks(state: ReturnType<typeof createBattleState>): void {
      for (const side of ['player', 'enemy'] as const) {
        const living = getLivingActors(state, side);
        const ranks = living.map((a) => a.rank);
        const expected = living.map((_, i) => i + 1);
        expect(ranks).toEqual(expected);
      }
    }

    it('keeps ranks 1..N contiguous on push/pull and deaths for 1-cat and 4-cat parties', () => {
      const store = new GameStore({ rng: createRng(55), skipStorage: true });
      const snap = store.getSnapshot();
      for (const id of ['cat_tabby', 'cat_mint', 'cat_berry', 'cat_sky']) {
        snap.collection[id] = { id, count: 1, shards: 0, level: 2, unlockedVia: 'gacha' };
        snap.catXp[id] = 20_000;
      }

      // 1-cat party vs Biome 1: push/pull on 1-cat side is a safe no-op, enemy push/pull compacts cleanly
      let solo = createBattleState(1, ['cat_tabby'], snap, createRng(1));
      assertContiguousRanks(solo);
      const swappedSolo = swapPartyRanks(solo, getLivingActors(solo, 'player')[0].id, 1);
      assertContiguousRanks(swappedSolo);
      expect(getLivingActors(swappedSolo, 'player')[0].rank).toBe(1);

      // 4-cat party vs Biome 6: test push/pull on full (4) and partial (3, 2, 1) enemy formation
      let full = createBattleState(6, ['cat_tabby', 'cat_mint', 'cat_berry', 'cat_sky'], snap, createRng(2));
      assertContiguousRanks(full);
      const p1 = getLivingActors(full, 'player')[0];
      const p4 = getLivingActors(full, 'player')[3];
      full = swapPartyRanks(full, p4.id, -1); // 4 -> 3
      assertContiguousRanks(full);
      expect(getActorById(full, p4.id)!.rank).toBe(3);

      // Push enemy Rank 1 -> 2 on full 4-enemy formation using cat_mint's pushPull: 1
      const mint = getLivingActors(full, 'player').find((a) => a.catId === 'cat_mint')!;
      const mintPush = mint.skills.find((s) => (s.pushPull ?? 0) === 1)!;
      full = { ...full, turnQueue: [mint.id], activeActorId: mint.id };
      if (!mintPush.usableRanks.includes(mint.rank)) {
        full = swapPartyRanks(full, mint.id, 1);
      }
      const enemy1 = getLivingActors(full, 'enemy').find((e) => e.rank === 1)!;
      const pushRes = executeBattleSkill(full, mintPush.id, [enemy1.id], createRng(3));
      expect(pushRes.result.valid).toBe(true);
      assertContiguousRanks(pushRes.state);

      // Kill 2 enemies and verify partial ranks compact to [1, 2]
      const partial: typeof full = {
        ...pushRes.state,
        actors: pushRes.state.actors.map((a) =>
          a.side === 'enemy' && (a.rank === 1 || a.rank === 3) ? { ...a, hp: 0 } : a,
        ),
      };
      // Trigger compaction via one hit on remaining enemy
      const livePlayer = getLivingActors(partial, 'player')[0];
      const liveEnemy = getLivingActors(partial, 'enemy')[0];
      const hitSkill = livePlayer.skills[0];
      const partialState = {
        ...partial,
        turnQueue: [livePlayer.id],
        activeActorId: livePlayer.id,
        actors: partial.actors.map((a) =>
          a.side === 'enemy' && a.hp > 0 ? { ...a, rank: a.rank === 2 ? 1 : 2 as 1 | 2 } : a,
        ),
      };
      const hitRes = executeBattleSkill(partialState, hitSkill.id, [liveEnemy.id], createRng(4));
      assertContiguousRanks(hitRes.state);
      expect(getLivingActors(hitRes.state, 'player').length).toBeGreaterThan(0);
      expect(p1.id).toBeDefined();
    });

    it('triggers Purr-Resolve check at Stress 100 ONLY ONCE per actor', () => {
      const store = new GameStore({ rng: createRng(66), skipStorage: true });
      let state = createBattleState(1, ['cat_tabby'], store.getSnapshot(), createRng(1));
      const player = getLivingActors(state, 'player')[0];
      const enemy = getLivingActors(state, 'enemy')[0];
      const stressSkill = enemy.skills.find((s) => s.stressDelta > 0)!;

      state = {
        ...state,
        turnQueue: [enemy.id, enemy.id],
        activeActorId: enemy.id,
        actors: state.actors.map((a) =>
          a.id === player.id ? { ...a, hp: 9999, maxHp: 9999, stress: 98 } : a,
        ),
      };

      // Force Rattled (resolve roll 0.9 >= 0.35), setting stress=80, resolveState='rattled'
      const r1 = executeBattleSkill(state, stressSkill.id, [player.id], makeFixedRng([0.5, 0.9, 0.9]));
      expect(r1.result.valid).toBe(true);
      expect(r1.result.events[0].triggeredResolve).toBe('rattled');
      expect(getActorById(r1.state, player.id)!.stress).toBe(80);

      // Push stress back to 100+ -> resolveState MUST stay 'rattled' and triggeredResolve must be undefined
      const state2 = {
        ...r1.state,
        turnQueue: [enemy.id],
        activeActorId: enemy.id,
        actors: r1.state.actors.map((a) =>
          a.id === player.id ? { ...a, stress: 99 } : a,
        ),
      };
      const r2 = executeBattleSkill(state2, stressSkill.id, [player.id], makeFixedRng([0.5, 0.9, 0.1]));
      expect(r2.result.valid).toBe(true);
      expect(r2.result.events[0].triggeredResolve).toBeUndefined();
      expect(getActorById(r2.state, player.id)!.resolveState).toBe('rattled');
      expect(getActorById(r2.state, player.id)!.stress).toBe(100);
    });

    it('runs full automated playthroughs against Biomes 1 and 6 maintaining contiguous ranks every turn', () => {
      const store = new GameStore({ rng: createRng(77), skipStorage: true });
      const snap = store.getSnapshot();
      const team = ['cat_sol', 'cat_nebula', 'cat_aurora', 'cat_amethyst'];
      for (const id of team) {
        snap.collection[id] = { id, count: 1, shards: 0, level: 3, unlockedVia: 'gacha' };
        snap.catXp[id] = 160_000;
      }

      for (const biome of [1, 6] as const) {
        const rng = createRng(biome * 313);
        let state = createBattleState(biome, team, snap, rng);
        let steps = 0;
        while (state.outcome === 'ongoing' && steps < 250) {
          steps++;
          assertContiguousRanks(state);
          const active = getActorById(state, state.activeActorId)!;
          if (active.side === 'enemy') {
            const step = stepEnemyTurn(state, rng);
            expect(step.result.valid).toBe(true);
            state = step.state;
          } else {
            const usable = active.skills
              .map((skill) => ({
                skill,
                targets: getValidTargetsForSkill(state, active, skill),
              }))
              .filter((e) => e.targets.length > 0)
              .sort((a, b) => b.skill.powerMult - a.skill.powerMult);
            expect(usable.length).toBeGreaterThan(0);
            const res = executeBattleSkill(
              state,
              usable[0].skill.id,
              [usable[0].targets[0].id],
              rng,
            );
            expect(res.result.valid).toBe(true);
            state = res.state;
          }
        }
        expect(state.outcome).toBe('victory');
      }
    });
  });

  // ---------------------------------------------------------------------------
  // 4. R4.3 Arcade 3-Lives & 24h Lockout Anti-Cheat
  // ---------------------------------------------------------------------------
  describe('4. R4.3 Arcade 3-Lives & 24h Lockout Anti-Cheat', () => {
    it('prevents mid-game quit bypass across reloads, enforces win lockout, rejects blocked calls, and unlocks cleanly at +24h', () => {
      const DAY_MS = 24 * 60 * 60 * 1000;
      const t0 = 1_800_000_000_000;

      const winMock = makeMockWindow('');
      (globalThis as Record<string, unknown>).window = winMock;
      vi.spyOn(Date, 'now').mockReturnValue(t0);

      // 3 mid-game quits (each launching and reloading without calling recordArcadeGameResult)
      for (let attempt = 0; attempt < 3; attempt++) {
        const s = new GameStore({ rng: createRng(10 + attempt), skipStorage: false });
        expect(s.getSnapshot().arcadeLives).toBe(3 - attempt);
        expect(s.startArcadeRun(STARTER_DISC_ID, t0 + attempt * 1000)).toBe(true);
        expect(s.getSnapshot().arcadeLives).toBe(2 - attempt);
      }

      // Reload after 3rd mid-game quit -> 0 lives & locked for 24h
      const lockedStore = new GameStore({ rng: createRng(14), skipStorage: false });
      expect(lockedStore.getSnapshot().arcadeLives).toBe(0);
      expect(lockedStore.getSnapshot().arcadeLockedUntilMs).toBe(t0 + DAY_MS);
      expect(lockedStore.canPlayArcade(STARTER_DISC_ID, t0 + 5000)).toBe(false);
      expect(lockedStore.startArcadeRun(STARTER_DISC_ID, t0 + 5000)).toBe(false);

      const blockedResult = lockedStore.recordArcadeGameResult(STARTER_DISC_ID, 9999, {
        won: true,
        nowMs: t0 + 5000,
      });
      expect(blockedResult).toEqual({
        coins: 0,
        spins: 0,
        isNewBest: false,
        won: false,
        locked: true,
      });

      // Deterministic unlock at exact t0 + 24h
      expect(lockedStore.canPlayArcade(STARTER_DISC_ID, t0 + DAY_MS - 1)).toBe(false);
      expect(lockedStore.canPlayArcade(STARTER_DISC_ID, t0 + DAY_MS)).toBe(true);
      expect(lockedStore.getSnapshot().arcadeLives).toBe(3);
      expect(lockedStore.getSnapshot().arcadeLockedUntilMs).toBeNull();

      // Win refunds launch life (3 -> 2 -> 3) and immediately locks for 24h
      const winTime = t0 + DAY_MS + 500;
      const spinsBefore = lockedStore.getSnapshot().spins;
      expect(lockedStore.startArcadeRun(STARTER_DISC_ID, winTime)).toBe(true);
      expect(lockedStore.getSnapshot().arcadeLives).toBe(2);

      const winRes = lockedStore.recordArcadeGameResult(STARTER_DISC_ID, 600, {
        won: true,
        nowMs: winTime + 200,
      });
      expect(winRes.won).toBe(true);
      expect(winRes.spins).toBe(1);
      expect(winRes.locked).toBe(true);
      expect(lockedStore.getSnapshot().arcadeLives).toBe(3);
      expect(lockedStore.getSnapshot().spins).toBe(spinsBefore + 1);
      expect(lockedStore.getSnapshot().arcadeLockedUntilMs).toBe(winTime + 200 + DAY_MS);

      // Duplicate finish / blocked call after win returns { locked: true, coins: 0, spins: 0 }
      const dupRes = lockedStore.recordArcadeGameResult(STARTER_DISC_ID, 600, {
        won: true,
        nowMs: winTime + 300,
      });
      expect(dupRes).toEqual({
        coins: 0,
        spins: 0,
        isNewBest: false,
        won: false,
        locked: true,
      });
      expect(lockedStore.getSnapshot().spins).toBe(spinsBefore + 1);
    });
  });

  // ---------------------------------------------------------------------------
  // 5. R5 Zero-404 Manifest & Node Safety
  // ---------------------------------------------------------------------------
  describe('5. R5 Zero-404 Manifest & Node Safety', () => {
    it('matches manifest.json populated flags against actual files in public/audio/music/ across all 15 slots', () => {
      const musicDir = resolve(process.cwd(), 'public/audio/music');
      const manifest = JSON.parse(
        readFileSync(resolve(musicDir, 'manifest.json'), 'utf8'),
      ) as MusicManifest;

      const expectedSlots = [
        'home',
        'map',
        'gacha',
        'biome_1',
        'biome_2',
        'biome_3',
        'biome_4',
        'biome_5',
        'biome_6',
        'battle_1',
        'battle_2',
        'battle_3',
        'battle_4',
        'battle_5',
        'battle_6',
      ];
      expect(Object.keys(manifest).sort()).toEqual([...expectedSlots].sort());
      expect(ALL_MUSIC_SLOTS).toHaveLength(15);

      for (const slot of expectedSlots) {
        const entry = manifest[slot as keyof MusicManifest];
        const fileOnDisk = resolve(musicDir, `${slot}.mp3`);
        expect(entry.populated).toBe(existsSync(fileOnDisk));
      }

      const files = readdirSync(musicDir);
      expect(files).toContain('manifest.json');
    });

    it('runs all 15 musicManager slots and all 6 chiptune genres safely without WebAudio or when AudioContext throws', async () => {
      const mgr = new MusicManager();
      for (const slot of ALL_MUSIC_SLOTS) {
        await expect(mgr.playSlot(slot)).resolves.toBeUndefined();
        expect(mgr.getStatus().currentSlot).toBe(slot);
        expect(mgr.getStatus().source).toBe('procedural');
      }
      mgr.stop();

      const chip = new ChiptuneEngine();
      const genres: ChiptuneGenre[] = ['runner', 'catcher', 'reflex', 'memory', 'stacker', 'breaker'];
      const sfxKinds: ChiptuneSfxKind[] = ['jump', 'collect', 'hit', 'match', 'win', 'lose'];
      for (const g of genres) {
        expect(() => chip.start(g)).not.toThrow();
        for (const s of sfxKinds) {
          expect(() => chip.playChiptuneSfx(s)).not.toThrow();
        }
      }
      chip.stop();

      // Also verify safety if window exists with a throwing AudioContext
      vi.stubGlobal('window', {
        location: { protocol: 'http:' },
        AudioContext: class {
          constructor() {
            throw new Error('AudioContext disabled');
          }
        },
        addEventListener: () => {},
      });
      const throwingMgr = new MusicManager();
      await expect(throwingMgr.playSlot('battle_6')).resolves.toBeUndefined();
      throwingMgr.stop();

      const throwingChip = new ChiptuneEngine();
      expect(() => throwingChip.start('runner')).not.toThrow();
      expect(() => throwingChip.playChiptuneSfx('win')).not.toThrow();
      throwingChip.stop();
    });
  });
});
