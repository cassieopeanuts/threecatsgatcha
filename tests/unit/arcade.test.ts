import { describe, expect, it } from 'vitest';
import {
  ARCADE_STAR_UNLOCK_THRESHOLD,
  computeArcadeReward,
  GAME_DISC_CATALOG,
  PS1_CONSOLE_ITEM_ID,
  STARTER_DISC_ID,
} from '../../src/arcade/catalog.ts';
import {
  CHAPTER_META,
  computeLevelStars,
  getChapterForLevel,
  getLevelById,
  getTotalLevelStars,
  LEVELS,
} from '../../src/core/levels.ts';
import { createRng } from '../../src/core/rng.ts';
import { UNIFIED_ITEM_BY_ID } from '../../src/gacha/catalog.ts';
import { FURNISHING_BY_ID } from '../../src/home/catalog.ts';
import { GameStore } from '../../src/state/gameState.ts';

describe('MeowStation 1 PS1 Console, Gacha Discs & 60-Level Campaign', () => {
  it('ships 60 escalating levels across 6 themed chapters with star thresholds & boss stages', () => {
    expect(LEVELS.length).toBe(60);
    expect(CHAPTER_META.length).toBe(6);

    for (let id = 1; id <= 60; id++) {
      const lvl = getLevelById(id);
      const ch = getChapterForLevel(id);
      expect(ch.id).toBe(Math.floor((id - 1) / 10) + 1);
      expect(lvl.starThresholds?.length).toBe(3);
      if (lvl.starThresholds) {
        expect(lvl.starThresholds[0]).toBeLessThan(lvl.starThresholds[1]);
        expect(lvl.starThresholds[1]).toBeLessThan(lvl.starThresholds[2]);
        expect(computeLevelStars(lvl, lvl.starThresholds[0] - 1)).toBe(0);
        expect(computeLevelStars(lvl, lvl.starThresholds[0])).toBe(1);
        expect(computeLevelStars(lvl, lvl.starThresholds[1])).toBe(2);
        expect(computeLevelStars(lvl, lvl.starThresholds[2])).toBe(3);
      }
      if (id % 10 === 0) {
        expect(lvl.badgeKind).toBe('boss');
      }
    }
    expect(getTotalLevelStars({ 1: 3, 2: 2, 3: 1 })).toBe(6);
  });

  it('registers toy_ps1_console and all 6 game discs inside the unified gacha pool', () => {
    const consoleDef = FURNISHING_BY_ID.get(PS1_CONSOLE_ITEM_ID);
    expect(consoleDef).toBeDefined();
    expect(consoleDef?.kind).toBe('toy');
    expect(UNIFIED_ITEM_BY_ID.has(PS1_CONSOLE_ITEM_ID)).toBe(true);

    expect(GAME_DISC_CATALOG.length).toBe(6);
    for (const disc of GAME_DISC_CATALOG) {
      expect(UNIFIED_ITEM_BY_ID.get(disc.id)?.kind).toBe('disc');
      const r1 = computeArcadeReward(disc, disc.spinScoreTarget - 1, 1);
      const r2 = computeArcadeReward(disc, disc.spinScoreTarget, 1);
      const r3 = computeArcadeReward(disc, disc.spinScoreTarget, 3);
      expect(r1.spins).toBe(0);
      expect(r2.spins).toBe(1);
      expect(r3.coins).toBeGreaterThan(r2.coins);
    }
  });

  it('tracks high scores, enforces 3 shared lives, anti-quit launch deduction, win-only spin, and 24h lockout', () => {
    const store = new GameStore({ rng: createRng(777), skipStorage: true });
    expect(store.isArcadeUnlocked()).toBe(false);
    expect(ARCADE_STAR_UNLOCK_THRESHOLD).toBe(15);
    expect(store.getSnapshot().ownedDiscs?.[STARTER_DISC_ID]?.tier).toBe(1);
    expect(store.getSnapshot().arcadeLives).toBe(3);

    const t0 = 1_700_000_000_000;
    const DAY_MS = 24 * 60 * 60 * 1000;

    // 1. Launch + lose keeps 1 life spent and grants 0 spins
    expect(store.canPlayArcade(STARTER_DISC_ID, t0)).toBe(true);
    expect(store.startArcadeRun(STARTER_DISC_ID, t0)).toBe(true);
    expect(store.getSnapshot().arcadeLives).toBe(2);

    const lossRes = store.recordArcadeGameResult(STARTER_DISC_ID, 120, {
      won: false,
      nowMs: t0 + 1000,
    });
    expect(lossRes.won).toBe(false);
    expect(lossRes.spins).toBe(0);
    expect(lossRes.coins).toBeGreaterThan(0);
    expect(lossRes.locked).toBe(false);
    expect(lossRes.isNewBest).toBe(true);
    expect(store.getSnapshot().arcadeLives).toBe(2);
    expect(store.getSnapshot().discHighScores?.[STARTER_DISC_ID]).toBe(120);

    // 2. Anti-quit: launching without finishing deducts 1 life permanently for the window
    expect(store.startArcadeRun(STARTER_DISC_ID, t0 + 2000)).toBe(true);
    expect(store.getSnapshot().arcadeLives).toBe(1);

    // 3. Launch + win refunds 1 launch life, grants 1 spin, and locks for 24h
    const spinsBeforeWin = store.getSnapshot().spins;
    const coinsBeforeWin = store.getSnapshot().coins;
    expect(store.startArcadeRun(STARTER_DISC_ID, t0 + 3000)).toBe(true);
    expect(store.getSnapshot().arcadeLives).toBe(0);

    const winTime = t0 + 4000;
    const winRes = store.recordArcadeGameResult(STARTER_DISC_ID, 520, {
      won: true,
      nowMs: winTime,
    });
    expect(winRes.won).toBe(true);
    expect(winRes.isNewBest).toBe(true);
    expect(winRes.spins).toBe(1);
    expect(winRes.coins).toBeGreaterThan(0);
    expect(winRes.locked).toBe(true);
    expect(store.getSnapshot().arcadeLives).toBe(1); // refunded launch life
    expect(store.getSnapshot().spins).toBe(spinsBeforeWin + 1);
    expect(store.getSnapshot().coins).toBe(coinsBeforeWin + winRes.coins);
    expect(store.getSnapshot().arcadeLockedUntilMs).toBe(winTime + DAY_MS);

    // Locked before 24h expires
    expect(store.canPlayArcade(STARTER_DISC_ID, winTime + DAY_MS - 1)).toBe(false);
    expect(store.startArcadeRun(STARTER_DISC_ID, winTime + 10_000)).toBe(false);

    // Unlocks and resets to 3 lives once 24h elapses
    expect(store.canPlayArcade(STARTER_DISC_ID, winTime + DAY_MS)).toBe(true);
    expect(store.getSnapshot().arcadeLives).toBe(3);
    expect(store.getSnapshot().arcadeLockedUntilMs).toBeNull();

    // Losing all 3 lives locks until reset window
    const t2 = winTime + DAY_MS + 1000;
    for (let i = 0; i < 3; i++) {
      expect(store.startArcadeRun(STARTER_DISC_ID, t2 + i * 100)).toBe(true);
      store.recordArcadeGameResult(STARTER_DISC_ID, 80, {
        won: false,
        nowMs: t2 + i * 100 + 50,
      });
    }
    expect(store.getSnapshot().arcadeLives).toBe(0);
    expect(store.canPlayArcade(STARTER_DISC_ID, t2 + 5000)).toBe(false);

    // Demo unlock grants PS1 console + all 6 discs
    store.unlockArcadeDemo();
    expect(store.isArcadeUnlocked()).toBe(true);
    expect(Object.keys(store.getSnapshot().ownedDiscs ?? {}).length).toBe(6);
    expect(store.getSnapshot().placedItems.toy_nook).toBe(PS1_CONSOLE_ITEM_ID);
  });
});
