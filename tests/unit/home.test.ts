import { afterEach, describe, expect, it } from 'vitest';
import type { RewardedAdAdapter } from '../../src/ads/types.ts';
import { GAME_CONFIG } from '../../src/config.ts';
import { createRng } from '../../src/core/rng.ts';
import type { BoardGrid, Tile, TileKind } from '../../src/core/types.ts';
import { CAT_CATALOG } from '../../src/gacha/catalog.ts';
import {
  computeCatHomeBonuses,
  getEffectiveSpinCoinCost,
  scaleComfortValue,
  scalePercentageBonus,
} from '../../src/home/bonuses.ts';
import {
  FURNISHING_CATALOG,
  HOME_CATALOG,
  STARTER_HOME_ID,
} from '../../src/home/catalog.ts';
import { GameStore } from '../../src/state/gameState.ts';

let homeTileId = 80_000;
function tile(kind: TileKind): Tile {
  return { id: homeTileId++, kind };
}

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
      grid[r][c] = tile(map[rows[r][c]]);
    }
  }
}

function createMockWindow(initialStorage?: Record<string, string>) {
  const storage = new Map<string, string>(Object.entries(initialStorage ?? {}));
  return {
    location: { search: '' },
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

const ONE_SPIN_AD: RewardedAdAdapter = {
  providerId: 'test-instant',
  isAvailable: async () => true,
  showRewardedVideo: async (placement) => ({
    status: 'rewarded',
    placement,
    rewardAmount: 1,
  }),
};

describe('Cat Home room management, bonus scaling, coin spins, and save sanitization', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  });

  it('equipHome, placeHomeItem (including single-copy move), removeHomeItem, moveHomeItem, and setResidentCats enforce ownership, categories, and caps', () => {
    const unlockedSave = {
      version: 3,
      locale: 'ru',
      highestUnlockedLevel: 1,
      clearedLevelIds: [],
      spins: 0,
      coins: 0,
      pity: { sinceSR: 0, sinceSSR: 0, totalPulls: 0 },
      collection: Object.fromEntries(
        CAT_CATALOG.slice(0, 8).map((c) => [
          c.id,
          { id: c.id, count: 1, shards: 0, level: 1, unlockedVia: 'gacha' },
        ]),
      ),
      pawProgress: {},
      equippedCatIds: ['cat_tabby'],
      currentLevelId: 1,
      unlockedHomes: {
        home_sunny_attic: { id: 'home_sunny_attic', tier: 1 },
        home_matcha_veranda: { id: 'home_matcha_veranda', tier: 1 },
      },
      equippedHomeId: 'home_sunny_attic',
      ownedHomeItems: {
        furn_wicker_basket: { id: 'furn_wicker_basket', tier: 1 },
        furn_pastel_sofa: { id: 'furn_pastel_sofa', tier: 1 },
        scratch_sisal_post: { id: 'scratch_sisal_post', tier: 1 },
        toy_yarn_ball: { id: 'toy_yarn_ball', tier: 1 },
      },
      placedItems: {},
      residentCatIds: ['cat_tabby'],
    };

    (globalThis as Record<string, unknown>).window = createMockWindow({
      [GAME_CONFIG.storageKey]: JSON.stringify(unlockedSave),
    });

    const store = new GameStore({ rng: createRng(101), skipStorage: false });

    // equipHome
    expect(store.equipHome('home_starlight_observatory')).toBe(false); // locked
    expect(store.equipHome('home_nonexistent')).toBe(false);
    expect(store.equipHome('home_matcha_veranda')).toBe(true);
    expect(store.getSnapshot().equippedHomeId).toBe('home_matcha_veranda');

    // placeHomeItem validation & single-copy move across slots
    expect(store.placeHomeItem('furn_left', 'furn_royal_canopy')).toBe(false); // unowned
    expect(store.placeHomeItem('toy_center', 'furn_wicker_basket')).toBe(false); // wrong category
    expect(store.placeHomeItem('furn_left', 'furn_wicker_basket')).toBe(true);
    expect(store.getSnapshot().placedItems.furn_left).toBe('furn_wicker_basket');

    // Placing the same single-copy item into furn_right moves it out of furn_left
    expect(store.placeHomeItem('furn_right', 'furn_wicker_basket')).toBe(true);
    expect(store.getSnapshot().placedItems.furn_left).toBeUndefined();
    expect(store.getSnapshot().placedItems.furn_right).toBe('furn_wicker_basket');

    // Place second furniture in furn_left, then moveHomeItem swaps same-category slots
    expect(store.placeHomeItem('furn_left', 'furn_pastel_sofa')).toBe(true);
    expect(store.moveHomeItem('furn_left', 'furn_right')).toBe(true);
    expect(store.getSnapshot().placedItems.furn_left).toBe('furn_wicker_basket');
    expect(store.getSnapshot().placedItems.furn_right).toBe('furn_pastel_sofa');

    // Invalid moves
    expect(store.moveHomeItem('furn_left', 'furn_left')).toBe(false);
    expect(store.moveHomeItem('scratch_left', 'scratch_right')).toBe(false); // empty source
    expect(store.moveHomeItem('furn_left', 'toy_center')).toBe(false); // cross-category

    // removeHomeItem
    expect(store.removeHomeItem('toy_center')).toBe(false); // already empty
    expect(store.removeHomeItem('furn_right')).toBe(true);
    expect(store.getSnapshot().placedItems.furn_right).toBeUndefined();

    // Move to empty partner slot
    expect(store.moveHomeItem('furn_left', 'furn_right')).toBe(true);
    expect(store.getSnapshot().placedItems.furn_left).toBeUndefined();
    expect(store.getSnapshot().placedItems.furn_right).toBe('furn_wicker_basket');

    // setResidentCats: deduplicated, filtered against owned collection, capped at 6
    const all8Ids = CAT_CATALOG.slice(0, 8).map((c) => c.id);
    expect(
      store.setResidentCats([
        'cat_tabby',
        'cat_tabby',
        'cat_unowned_fake',
        ...all8Ids,
      ]),
    ).toBe(true);
    const residents = store.getSnapshot().residentCatIds;
    expect(residents).toHaveLength(GAME_CONFIG.economy.maxResidentCats);
    expect(new Set(residents).size).toBe(6);
    expect(residents).not.toContain('cat_unowned_fake');
    expect(residents).toEqual(all8Ids.slice(0, 6));
  });

  it('scales comfort and percentage bonuses strictly from Tier 1 -> 2 -> 3 across homes and furnishings', () => {
    expect(scalePercentageBonus(0, 1)).toBe(0);
    expect(scalePercentageBonus(0, 3)).toBe(0);

    for (const home of HOME_CATALOG) {
      const c1 = scaleComfortValue(home.comfortValue, 1);
      const c2 = scaleComfortValue(home.comfortValue, 2);
      const c3 = scaleComfortValue(home.comfortValue, 3);
      expect(c2).toBeGreaterThan(c1);
      expect(c3).toBeGreaterThan(c2);
    }

    for (const item of FURNISHING_CATALOG) {
      const c1 = scaleComfortValue(item.comfortValue, 1);
      const c2 = scaleComfortValue(item.comfortValue, 2);
      const c3 = scaleComfortValue(item.comfortValue, 3);
      expect(c2).toBeGreaterThan(c1);
      expect(c3).toBeGreaterThan(c2);

      if (item.bonuses.scoreMultiplierPct > 0) {
        const s1 = scalePercentageBonus(item.bonuses.scoreMultiplierPct, 1);
        const s2 = scalePercentageBonus(item.bonuses.scoreMultiplierPct, 2);
        const s3 = scalePercentageBonus(item.bonuses.scoreMultiplierPct, 3);
        expect(s2).toBeGreaterThan(s1);
        expect(s3).toBeGreaterThan(s2);
      }
      if (item.bonuses.coinBonusPct > 0) {
        const k1 = scalePercentageBonus(item.bonuses.coinBonusPct, 1);
        const k2 = scalePercentageBonus(item.bonuses.coinBonusPct, 2);
        const k3 = scalePercentageBonus(item.bonuses.coinBonusPct, 3);
        expect(k2).toBeGreaterThan(k1);
        expect(k3).toBeGreaterThan(k2);
      }
      if (item.bonuses.gachaDiscountPct > 0) {
        const d1 = scalePercentageBonus(item.bonuses.gachaDiscountPct, 1);
        const d2 = scalePercentageBonus(item.bonuses.gachaDiscountPct, 2);
        const d3 = scalePercentageBonus(item.bonuses.gachaDiscountPct, 3);
        expect(d2).toBeGreaterThan(d1);
        expect(d3).toBeGreaterThan(d2);
      }
    }

    const baseState = {
      collection: {
        cat_tabby: { id: 'cat_tabby', count: 1, shards: 0, level: 1, unlockedVia: 'starter' as const },
      },
      equippedHomeId: 'home_berry_patisserie',
      ownedHomeItems: {
        furn_tea_table: { id: 'furn_tea_table', tier: 1 },
        scratch_mushroom_house: { id: 'scratch_mushroom_house', tier: 1 },
        toy_fish_pillow: { id: 'toy_fish_pillow', tier: 1 },
      },
      placedItems: {
        furn_left: 'furn_tea_table' as const,
        scratch_left: 'scratch_mushroom_house' as const,
        toy_center: 'toy_fish_pillow' as const,
      },
    };

    const t1 = computeCatHomeBonuses({
      ...baseState,
      unlockedHomes: {
        home_sunny_attic: { id: 'home_sunny_attic', tier: 1 },
        home_berry_patisserie: { id: 'home_berry_patisserie', tier: 1 },
      },
    });
    const t2 = computeCatHomeBonuses({
      ...baseState,
      unlockedHomes: {
        home_sunny_attic: { id: 'home_sunny_attic', tier: 1 },
        home_berry_patisserie: { id: 'home_berry_patisserie', tier: 2 },
      },
      ownedHomeItems: {
        furn_tea_table: { id: 'furn_tea_table', tier: 2 },
        scratch_mushroom_house: { id: 'scratch_mushroom_house', tier: 2 },
        toy_fish_pillow: { id: 'toy_fish_pillow', tier: 2 },
      },
    });
    const t3 = computeCatHomeBonuses({
      ...baseState,
      unlockedHomes: {
        home_sunny_attic: { id: 'home_sunny_attic', tier: 1 },
        home_berry_patisserie: { id: 'home_berry_patisserie', tier: 3 },
      },
      ownedHomeItems: {
        furn_tea_table: { id: 'furn_tea_table', tier: 3 },
        scratch_mushroom_house: { id: 'scratch_mushroom_house', tier: 3 },
        toy_fish_pillow: { id: 'toy_fish_pillow', tier: 3 },
      },
    });

    expect(t2.comfort).toBeGreaterThan(t1.comfort);
    expect(t3.comfort).toBeGreaterThan(t2.comfort);
    expect(t2.scoreMultiplierPct).toBeGreaterThan(t1.scoreMultiplierPct);
    expect(t3.scoreMultiplierPct).toBeGreaterThan(t2.scoreMultiplierPct);
    expect(t2.coinBonusPct).toBeGreaterThan(t1.coinBonusPct);
    expect(t3.coinBonusPct).toBeGreaterThan(t2.coinBonusPct);
    expect(t2.gachaDiscountPct).toBeGreaterThan(t1.gachaDiscountPct);
    expect(t3.gachaDiscountPct).toBeGreaterThan(t2.gachaDiscountPct);
  });

  it('buySpinWithCoins validates integer count and applies gachaDiscountPct (max 40%, min 50 coins)', () => {
    expect(getEffectiveSpinCoinCost(0)).toBe(100);
    expect(getEffectiveSpinCoinCost(25)).toBe(75);
    expect(getEffectiveSpinCoinCost(40)).toBe(60);
    expect(getEffectiveSpinCoinCost(99)).toBe(60); // clamped to maxGachaDiscountPct=40
    expect(GAME_CONFIG.economy.minSpinCoinCost).toBe(50);
    expect(GAME_CONFIG.economy.maxGachaDiscountPct).toBe(40);

    // Tier-3 SSR home + furnishings provide high gacha discount (capped at 40% -> 60 coins)
    const discountedSave = {
      version: 3,
      locale: 'ru',
      highestUnlockedLevel: 1,
      clearedLevelIds: [],
      spins: 0,
      coins: 200,
      pity: { sinceSR: 0, sinceSSR: 0, totalPulls: 0 },
      collection: {
        cat_tabby: { id: 'cat_tabby', count: 1, shards: 0, level: 1, unlockedVia: 'starter' },
      },
      pawProgress: {},
      equippedCatIds: ['cat_tabby'],
      currentLevelId: 1,
      unlockedHomes: {
        home_sunny_attic: { id: 'home_sunny_attic', tier: 1 },
        home_starlight_observatory: { id: 'home_starlight_observatory', tier: 3 },
      },
      equippedHomeId: 'home_starlight_observatory',
      ownedHomeItems: {
        furn_royal_canopy: { id: 'furn_royal_canopy', tier: 3 },
        toy_laser_orb: { id: 'toy_laser_orb', tier: 3 },
      },
      placedItems: {
        furn_left: 'furn_royal_canopy',
        toy_center: 'toy_laser_orb',
      },
      residentCatIds: ['cat_tabby'],
    };

    (globalThis as Record<string, unknown>).window = createMockWindow({
      [GAME_CONFIG.storageKey]: JSON.stringify(discountedSave),
    });

    const store = new GameStore({ rng: createRng(202), skipStorage: false });
    expect(store.getSnapshot().homeBonuses.gachaDiscountPct).toBe(40);

    // Invalid integer counts rejected without changing coins/spins
    expect(store.buySpinWithCoins(0)).toBe(false);
    expect(store.buySpinWithCoins(-2)).toBe(false);
    expect(store.buySpinWithCoins(1.5)).toBe(false);
    expect(store.buySpinWithCoins(Number.NaN)).toBe(false);
    expect(store.getSnapshot().coins).toBe(200);
    expect(store.getSnapshot().spins).toBe(0);

    // Buying 4 spins costs 240 > 200 -> rejected
    expect(store.buySpinWithCoins(4)).toBe(false);

    // Buying 2 spins costs 120 -> accepted, 80 coins left
    expect(store.buySpinWithCoins(2)).toBe(true);
    expect(store.getSnapshot().coins).toBe(80);
    expect(store.getSnapshot().spins).toBe(2);

    // Buying 1 more costs 60 -> accepted, 20 coins left
    expect(store.buySpinWithCoins(1)).toBe(true);
    expect(store.getSnapshot().coins).toBe(20);
    expect(store.getSnapshot().spins).toBe(3);

    // Buying 1 more fails (20 < 60)
    expect(store.buySpinWithCoins(1)).toBe(false);
  });

  it('Home bonuses produce measurable effects on startLevel (extraMoves, startingCharge) and live swaps/rewards (scoreMultiplierPct, coinBonusPct)', () => {
    const baseSave = {
      version: 3,
      locale: 'ru',
      highestUnlockedLevel: 1,
      clearedLevelIds: [],
      spins: 0,
      coins: 0,
      pity: { sinceSR: 0, sinceSSR: 0, totalPulls: 0 },
      collection: {
        cat_tabby: { id: 'cat_tabby', count: 1, shards: 0, level: 1, unlockedVia: 'starter' },
      },
      pawProgress: {},
      equippedCatIds: ['cat_tabby'],
      currentLevelId: 1,
      unlockedHomes: {
        home_sunny_attic: { id: 'home_sunny_attic', tier: 1 },
        home_starlight_observatory: { id: 'home_starlight_observatory', tier: 1 },
      },
      equippedHomeId: 'home_sunny_attic',
      ownedHomeItems: {
        furn_royal_canopy: { id: 'furn_royal_canopy', tier: 1 },
        scratch_celestial_castle: { id: 'scratch_celestial_castle', tier: 1 },
        toy_laser_orb: { id: 'toy_laser_orb', tier: 1 },
      },
      placedItems: {},
      residentCatIds: ['cat_tabby'],
    };

    (globalThis as Record<string, unknown>).window = createMockWindow({
      [GAME_CONFIG.storageKey]: JSON.stringify(baseSave),
    });
    const baseStore = new GameStore({ rng: createRng(303), skipStorage: false });

    (globalThis as Record<string, unknown>).window = createMockWindow({
      [GAME_CONFIG.storageKey]: JSON.stringify(baseSave),
    });
    const boostedStore = new GameStore({ rng: createRng(303), skipStorage: false });

    boostedStore.equipHome('home_starlight_observatory');
    boostedStore.placeHomeItem('furn_left', 'furn_royal_canopy');
    boostedStore.placeHomeItem('scratch_left', 'scratch_celestial_castle');
    boostedStore.placeHomeItem('toy_center', 'toy_laser_orb');

    // Before startLevel(), extraMoves / startingCharge do NOT mutate active level mid-run
    expect(boostedStore.getSnapshot().level.maxMoves).toBe(
      baseStore.getSnapshot().level.maxMoves,
    );

    // startLevel() snapshots extraMoves and startingCharge
    baseStore.startLevel(1);
    boostedStore.startLevel(1);

    const baseSnap = baseStore.getSnapshot();
    const boostedSnap = boostedStore.getSnapshot();
    expect(boostedSnap.homeBonuses.extraMoves).toBeGreaterThan(0);
    expect(boostedSnap.homeBonuses.startingCharge).toBeGreaterThan(0);
    expect(boostedSnap.level.maxMoves).toBe(
      baseSnap.level.maxMoves - baseSnap.homeBonuses.extraMoves + boostedSnap.homeBonuses.extraMoves,
    );
    expect(boostedSnap.abilityCharges.cat_tabby).toBe(
      boostedSnap.homeBonuses.startingCharge,
    );
    expect(baseSnap.abilityCharges.cat_tabby).toBe(0);

    // Identical swap: live scoreMultiplierPct & coinBonusPct apply immediately
    const pattern = [
      'mmpkpmkp',
      'kpmmkpmk',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
    ];
    overwriteGridWithPattern(baseStore.getSnapshot().board, pattern);
    overwriteGridWithPattern(boostedStore.getSnapshot().board, pattern);

    baseStore.attemptSwap({ row: 0, col: 2 }, { row: 1, col: 2 });
    boostedStore.attemptSwap({ row: 0, col: 2 }, { row: 1, col: 2 });

    expect(boostedStore.getSnapshot().level.score).toBeGreaterThan(
      baseStore.getSnapshot().level.score,
    );
    expect(boostedStore.getSnapshot().coins).toBeGreaterThan(
      baseStore.getSnapshot().coins,
    );

    // Also verify coinBonusPct scales level win rewards
    const winPattern = [
      'ssbsbbmk',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
    ];
    // Drive both stores to win Level 1
    for (const s of [baseStore, boostedStore]) {
      for (let i = 0; i < 4; i++) {
        overwriteGridWithPattern(s.getSnapshot().board, winPattern);
        s.attemptSwap({ row: 0, col: 2 }, { row: 0, col: 3 });
      }
      expect(s.getSnapshot().level.status).toBe('won');
    }
    expect(boostedStore.getSnapshot().coins).toBeGreaterThan(
      baseStore.getSnapshot().coins,
    );
  });

  it('sanitizes tampered v2/v3 saves on load and never persists transient lastWheelSpin', async () => {
    const tamperedV3 = JSON.stringify({
      version: 3,
      locale: 'en',
      highestUnlockedLevel: 1,
      clearedLevelIds: [],
      spins: -5,
      coins: -999.75,
      pity: { sinceSR: 0, sinceSSR: 0, totalPulls: 0 },
      collection: {
        cat_tabby: { id: 'cat_tabby', count: 1, shards: 0, level: 1, unlockedVia: 'starter' },
        cat_mint: { id: 'cat_mint', count: 1, shards: 0, level: 1, unlockedVia: 'gacha' },
      },
      pawProgress: {},
      equippedCatIds: ['cat_tabby'],
      currentLevelId: 1,
      unlockedHomes: {
        // Missing STARTER_HOME_ID, invalid home ID, out-of-range tier
        home_bogus_invalid: { id: 'home_bogus_invalid', tier: 99 },
        home_matcha_veranda: { id: 'home_matcha_veranda', tier: 99 },
      },
      equippedHomeId: 'home_locked_or_missing',
      ownedHomeItems: {
        furn_wicker_basket: { id: 'furn_wicker_basket', tier: 0 },
        furn_pastel_sofa: { id: 'furn_pastel_sofa', tier: 12 },
        item_bogus: { id: 'item_bogus', tier: 2 },
      },
      placedItems: {
        furn_left: 'furn_wicker_basket',
        furn_right: 'furn_wicker_basket', // duplicate across slots -> first valid wins
        toy_center: 'furn_pastel_sofa', // wrong slot category -> dropped
        scratch_left: 'scratch_sisal_post', // unowned -> dropped
      },
      residentCatIds: [
        'cat_tabby',
        'cat_tabby',
        'cat_unowned',
        'cat_mint',
      ],
      lastWheelSpin: { spinId: 999 },
    });

    (globalThis as Record<string, unknown>).window = createMockWindow({
      [GAME_CONFIG.storageKey]: tamperedV3,
    });

    const store = new GameStore({ rng: createRng(404), skipStorage: false });
    const snap = store.getSnapshot();

    expect(snap.coins).toBe(0);
    expect(snap.spins).toBe(0);
    expect(snap.unlockedHomes[STARTER_HOME_ID]).toEqual({
      id: STARTER_HOME_ID,
      tier: 1,
    });
    expect(snap.unlockedHomes.home_bogus_invalid).toBeUndefined();
    expect(snap.unlockedHomes.home_matcha_veranda.tier).toBe(3);
    expect(snap.equippedHomeId).toBe(STARTER_HOME_ID);

    expect(snap.ownedHomeItems.furn_wicker_basket.tier).toBe(1);
    expect(snap.ownedHomeItems.furn_pastel_sofa.tier).toBe(3);
    expect(snap.ownedHomeItems.item_bogus).toBeUndefined();

    expect(snap.placedItems).toEqual({ furn_left: 'furn_wicker_basket' });
    expect(snap.residentCatIds).toEqual(['cat_tabby', 'cat_mint']);
    expect(snap.lastWheelSpin).toBeNull();

    // Perform a spin & pull, then verify persisted payload is version 4 and excludes lastWheelSpin
    await store.watchAdForSpin(ONE_SPIN_AD);
    store.pull(1);
    expect(store.getSnapshot().lastWheelSpin).not.toBeNull();

    const persistedRaw = (
      globalThis as unknown as { window: { localStorage: { getItem: (k: string) => string | null } } }
    ).window.localStorage.getItem(GAME_CONFIG.storageKey);
    expect(persistedRaw).not.toBeNull();
    const persisted = JSON.parse(persistedRaw!);
    expect(persisted.version).toBe(4);
    expect(persisted.lastWheelSpin).toBeUndefined();
  });
});
