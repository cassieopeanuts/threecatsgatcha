import { afterEach, describe, expect, it } from 'vitest';
import { GAME_CONFIG } from '../../src/config.ts';
import {
  applyBoardEffect,
  createInitialPlayableBoard,
  findMatches,
  findValidMoves,
  trySwap,
  type BoardOptions,
} from '../../src/core/board.ts';
import { createRng } from '../../src/core/rng.ts';
import type { BoardGrid, GachaPityState, OwnedCat, Tile, TileKind } from '../../src/core/types.ts';
import { STANDARD_BANNER } from '../../src/gacha/catalog.ts';
import { performPulls } from '../../src/gacha/roller.ts';
import { GameStore } from '../../src/state/gameState.ts';

let regTileId = 70_000;
function makeTile(kind: TileKind): Tile {
  return { id: regTileId++, kind };
}

function buildGrid(rows: string[]): BoardGrid {
  const map: Record<string, TileKind> = {
    s: 'sun',
    m: 'mint',
    b: 'berry',
    k: 'sky',
    p: 'plum',
  };
  return rows.map((row) => row.split('').map((ch) => makeTile(map[ch])));
}

function createMockWindow(search: string, initialStorage?: Record<string, string>) {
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

describe('Gate 2 regression suite', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  });

  it('GameStore.load() preserves explicit ?lang=en / ?lang=ru query param over saved localStorage locale', () => {
    const savedPayload = JSON.stringify({
      version: 2,
      locale: 'ru',
      highestUnlockedLevel: 2,
      clearedLevelIds: [1],
      spins: 3,
      pity: { sinceSR: 2, sinceSSR: 12, totalPulls: 12 },
      collection: {
        cat_tabby: { id: 'cat_tabby', count: 1, shards: 0, level: 1, unlockedVia: 'starter' },
      },
      pawProgress: {},
      equippedCatIds: ['cat_tabby'],
      currentLevelId: 1,
    });

    // 1. Explicit ?lang=en must win over persisted locale: 'ru'
    (globalThis as Record<string, unknown>).window = createMockWindow('?lang=en', {
      [GAME_CONFIG.storageKey]: savedPayload,
    });
    const storeEn = new GameStore({ rng: createRng(101), skipStorage: false });
    expect(storeEn.getSnapshot().locale).toBe('en');
    expect(storeEn.getSnapshot().spins).toBe(3);
    expect(storeEn.getSnapshot().coins).toBe(0);
    expect(storeEn.getSnapshot().equippedHomeId).toBe('home_sunny_attic');
    expect(storeEn.getSnapshot().unlockedHomes).toEqual({
      home_sunny_attic: { id: 'home_sunny_attic', tier: 1 },
    });
    expect(storeEn.getSnapshot().ownedHomeItems).toEqual({});
    expect(storeEn.getSnapshot().placedItems).toEqual({});
    expect(storeEn.getSnapshot().lastWheelSpin).toBeNull();

    // 2. Explicit ?lang=ru must win over persisted locale: 'en'
    const savedEnPayload = JSON.stringify({
      ...JSON.parse(savedPayload),
      locale: 'en',
    });
    (globalThis as Record<string, unknown>).window = createMockWindow('?lang=ru', {
      [GAME_CONFIG.storageKey]: savedEnPayload,
    });
    const storeRu = new GameStore({ rng: createRng(102), skipStorage: false });
    expect(storeRu.getSnapshot().locale).toBe('ru');

    // 3. Without ?lang= query param, persisted locale: 'en' restores cleanly
    (globalThis as Record<string, unknown>).window = createMockWindow('', {
      [GAME_CONFIG.storageKey]: savedEnPayload,
    });
    const storeRestored = new GameStore({ rng: createRng(103), skipStorage: false });
    expect(storeRestored.getSnapshot().locale).toBe('en');
  });

  it('GameStore.load() deduplicates equippedCatIds and filters unowned or non-string entries from localStorage', () => {
    const tamperedPayload = JSON.stringify({
      version: 2,
      locale: 'ru',
      highestUnlockedLevel: 1,
      clearedLevelIds: [],
      spins: 0,
      pity: { sinceSR: 0, sinceSSR: 0, totalPulls: 0 },
      collection: {
        cat_tabby: { id: 'cat_tabby', count: 1, shards: 0, level: 1, unlockedVia: 'starter' },
        cat_mint: { id: 'cat_mint', count: 1, shards: 0, level: 1, unlockedVia: 'gacha' },
      },
      pawProgress: {},
      equippedCatIds: ['cat_tabby', 'cat_tabby', 42, 'cat_unowned', 'cat_mint', 'cat_mint'],
      currentLevelId: 1,
    });

    (globalThis as Record<string, unknown>).window = createMockWindow('', {
      [GAME_CONFIG.storageKey]: tamperedPayload,
    });

    const store = new GameStore({ rng: createRng(202), skipStorage: false });
    expect(store.getSnapshot().equippedCatIds).toEqual(['cat_tabby', 'cat_mint']);
  });

  it('trySwap preserves swap-partner tile identity and cascade grid invariants without duplicate IDs or null holes', () => {
    const options: BoardOptions = {
      rows: 8,
      cols: 8,
      minMatch: 3,
      tileKinds: GAME_CONFIG.board.tileKinds,
    };

    // Single-match swap where upper-id tile at (0,2) 'm' swaps down into (1,2) 's'
    // and forms a match at row 1 (or (0,2) 's' into (1,2) 'm').
    // Specifically: row 0 = 'mmspmkpm', row 1 = 'kpsmkpmk' -> swap (0,2) 's' <-> (1,2) 'm'
    // Wait: (0,2)='s' moving to (1,2) joins (1,0..1) if 'ss'; let's put 'ssmkpmkp' at row 1 and 'mmspmkpm' at row 0:
    // Swap (0,2) 's' (earlier tile ID) with (1,2) 'm' (later tile ID):
    // - tileA ('s' at 0,2) moves to (1,2), matching (1,0),(1,1),(1,2) 's'
    // - tileB ('m' at 1,2) moves to (0,2), matching (0,0),(0,1),(0,2) 'm'!
    // Also test a one-sided swap: row 0 = 'kpsmkpmk', row 1 = 'ssmkpmkp', swap (0,2) 's' <-> (1,2) 'm':
    // - tileA ('s' at 0,2) moves to (1,2), matching (1,0),(1,1),(1,2) 's'
    // - tileB ('m' at 1,2) moves to (0,2) and does NOT match; it must remain in gridAfterRefill at (0,2)!
    const grid = buildGrid([
      'kpsmkpmk',
      'ssmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
    ]);
    expect(findMatches(grid, 3)).toEqual([]);

    const movedMatchTile = grid[0][2]!; // earlier ID
    const partnerTile = grid[1][2]!; // later ID
    expect(movedMatchTile.id).toBeLessThan(partnerTile.id);

    const res = trySwap(grid, { row: 0, col: 2 }, { row: 1, col: 2 }, options, createRng(303));
    expect(res.valid).toBe(true);
    expect(res.steps.length).toBeGreaterThanOrEqual(1);

    const step1 = res.steps[0];
    // Cleared tile must be recorded at its post-swap destination (1,2)
    expect(
      step1.clearedTiles.some(
        (c) => c.tile.id === movedMatchTile.id && c.coord.row === 1 && c.coord.col === 2,
      ),
    ).toBe(true);
    // Partner tile swapped upward into (0,2), then dropped by gravity into cleared (1,2)
    expect(step1.gridAfterRefill[1][2]?.id).toBe(partnerTile.id);

    // Also verify horizontal one-sided swap: (0,2) 'm' <-> (0,3) 's' on 'ssmkpmkp' at row 0
    const horizGrid = buildGrid([
      'ssmsmkpm',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
    ]);
    expect(findMatches(horizGrid, 3)).toEqual([]);
    const horizMovedMatch = horizGrid[0][3]!; // 's' moves left to (0,2) and matches (0,0..2)
    const horizPartner = horizGrid[0][2]!; // 'm' moves right to (0,3) and stays at (0,3)
    const horizRes = trySwap(
      horizGrid,
      { row: 0, col: 3 },
      { row: 0, col: 2 },
      options,
      createRng(304),
    );
    expect(horizRes.valid).toBe(true);
    expect(
      horizRes.steps[0].clearedTiles.some(
        (c) => c.tile.id === horizMovedMatch.id && c.coord.row === 0 && c.coord.col === 2,
      ),
    ).toBe(true);
    expect(horizRes.steps[0].gridAfterRefill[0][3]?.id).toBe(horizPartner.id);

    // Verify zero duplicate tile IDs and zero null holes in every cascade step
    for (const step of res.steps) {
      const ids = new Set<number>();
      for (const row of step.gridAfterRefill) {
        for (const cell of row) {
          expect(cell).not.toBeNull();
          expect(ids.has(cell!.id)).toBe(false);
          ids.add(cell!.id);
        }
      }
      expect(ids.size).toBe(64);
    }
  });

  it('maintains hard SR/SSR pity bounds across 5,000 gacha pulls and 100-seed board/effect stability', () => {
    let pity: GachaPityState = { sinceSR: 0, sinceSSR: 0, totalPulls: 0 };
    let collection: Record<string, OwnedCat> = {};
    const gachaRng = createRng(133742);

    for (let i = 0; i < 5000; i++) {
      const res = performPulls(1, STANDARD_BANNER, pity, collection, gachaRng);
      pity = res.pity;
      collection = res.collection;
      expect(pity.sinceSR).toBeLessThan(GAME_CONFIG.gacha.hardPitySR);
      expect(pity.sinceSSR).toBeLessThan(GAME_CONFIG.gacha.hardPitySSR);
    }

    const options: BoardOptions = {
      rows: 8,
      cols: 8,
      minMatch: 3,
      tileKinds: GAME_CONFIG.board.tileKinds,
    };

    for (let seed = 1; seed <= 100; seed++) {
      const rng = createRng(seed * 997);
      let board = createInitialPlayableBoard(options, rng);
      const moves = findValidMoves(board, 3);
      expect(moves.length).toBeGreaterThan(0);

      const swapRes = trySwap(board, moves[0][0], moves[0][1], options, rng);
      expect(swapRes.valid).toBe(true);
      expect(findMatches(swapRes.board, 3)).toEqual([]);
      board = swapRes.board;

      const effectRes = applyBoardEffect(
        board,
        { kind: 'convert_color', targetKind: 'plum', count: 5 },
        options,
        rng,
      );
      expect(effectRes.valid).toBe(true);
      expect(findMatches(effectRes.board, 3)).toEqual([]);
      for (const row of effectRes.board) {
        for (const cell of row) {
          expect(cell).not.toBeNull();
        }
      }
    }
  });

  it('migrates v2/v3 saves to v4 with biomeBossCleared auto-unlock, catXp, battleTeamIds, and expired arcade window reset', () => {
    const pastTs = Date.now() - 10_000;
    const v3Payload = JSON.stringify({
      version: 3,
      locale: 'en',
      highestUnlockedLevel: 23,
      clearedLevelIds: [1, 10, 20, 22],
      spins: 2,
      coins: 150,
      pity: { sinceSR: 1, sinceSSR: 5, totalPulls: 5 },
      collection: {
        cat_tabby: { id: 'cat_tabby', count: 1, shards: 0, level: 2, unlockedVia: 'starter' },
        cat_mint: { id: 'cat_mint', count: 1, shards: 0, level: 1, unlockedVia: 'gacha' },
      },
      pawProgress: { cat_sage: 320 },
      equippedCatIds: ['cat_tabby', 'cat_mint'],
      currentLevelId: 23,
      arcadeLives: 99,
      arcadeLockedUntilMs: pastTs,
      arcadeResetAtMs: pastTs,
    });

    (globalThis as Record<string, unknown>).window = createMockWindow('', {
      [GAME_CONFIG.storageKey]: v3Payload,
    });

    const store = new GameStore({ rng: createRng(515), skipStorage: false });
    const snap = store.getSnapshot();
    expect(snap.biomeBossCleared[1]).toBe(true);
    expect(snap.biomeBossCleared[2]).toBe(true);
    expect(snap.biomeBossCleared[3]).toBeUndefined();
    expect(snap.battleTeamIds).toEqual(['cat_tabby', 'cat_mint']);
    expect(snap.catXp.cat_tabby).toBe(0);
    // Expired lockout resets arcadeLives back to 3 on load
    expect(snap.arcadeLives).toBe(3);
    expect(snap.arcadeLockedUntilMs).toBeNull();
    expect(store.isBiomeUnlocked(1)).toBe(true);
    expect(store.isBiomeUnlocked(2)).toBe(true);
    expect(store.isBiomeUnlocked(3)).toBe(true);
    expect(store.isBiomeUnlocked(4)).toBe(false);
  });

  it('enforces biome boss gating after Level 10 until recordBiomeBossVictory (or ?unlockBiomes=1)', () => {
    const v4AtLevel10 = JSON.stringify({
      version: 4,
      locale: 'en',
      highestUnlockedLevel: 10,
      clearedLevelIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      biomeBossCleared: {},
      spins: 0,
      coins: 0,
      pity: { sinceSR: 0, sinceSSR: 0, totalPulls: 0 },
      collection: {
        cat_tabby: { id: 'cat_tabby', count: 1, shards: 0, level: 1, unlockedVia: 'starter' },
      },
      pawProgress: {},
      equippedCatIds: ['cat_tabby'],
      battleTeamIds: ['cat_tabby'],
      currentLevelId: 10,
    });

    (globalThis as Record<string, unknown>).window = createMockWindow('', {
      [GAME_CONFIG.storageKey]: v4AtLevel10,
    });
    const store = new GameStore({ rng: createRng(616), skipStorage: false });
    expect(store.isBiomeUnlocked(1)).toBe(true);
    expect(store.isBiomeUnlocked(2)).toBe(false);
    expect(store.canChallengeBiomeBoss(1)).toBe(true);
    expect(store.startLevel(11)).toBe(false);

    expect(
      store.recordBiomeBossVictory(1, { coins: 120, spins: 2, bonusXp: 300 }),
    ).toBe(true);
    const afterBoss = store.getSnapshot();
    expect(afterBoss.biomeBossCleared[1]).toBe(true);
    expect(afterBoss.highestUnlockedLevel).toBe(11);
    expect(afterBoss.coins).toBe(120);
    expect(afterBoss.spins).toBe(2);
    expect(afterBoss.catXp.cat_tabby).toBe(300);
    expect(store.isBiomeUnlocked(2)).toBe(true);
    expect(store.startLevel(11)).toBe(true);

    // ?unlockBiomes=1 allows starting Biome 2+ without boss clear
    (globalThis as Record<string, unknown>).window = createMockWindow('?unlockBiomes=1', {
      [GAME_CONFIG.storageKey]: JSON.stringify({
        ...JSON.parse(v4AtLevel10),
        highestUnlockedLevel: 21,
      }),
    });
    const debugStore = new GameStore({ rng: createRng(717), skipStorage: false });
    expect(debugStore.isBiomeUnlocked(2)).toBe(true);
    expect(debugStore.isBiomeUnlocked(3)).toBe(true);
    expect(debugStore.startLevel(11)).toBe(true);
  });
});
