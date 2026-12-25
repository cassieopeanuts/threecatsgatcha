import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR =
  process.env.E2E_SCREENSHOT_DIR ||
  'C:\\Users\\cass\\.gemini\\antigravity\\scratch\\teamwork_tmp\\71749b80-e9a9-4bfa-bda2-026f3ddb63d4\\screenshots';

function screenshotPath(filename: string): string {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  return path.join(SCREENSHOT_DIR, filename);
}

/**
 * Captures a PNG screenshot directly via CDP so continuous Three.js/SwiftShader
 * requestAnimationFrame loops do not stall Playwright's frame-stability wait
 * (which would otherwise take >10s per screenshot and outlast the 2.5s ad modal).
 */
async function capturePng(
  page: Page,
  filename?: string,
): Promise<Buffer> {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
    });
    const buf = Buffer.from(data, 'base64');
    if (filename) {
      fs.writeFileSync(screenshotPath(filename), buf);
    }
    return buf;
  } finally {
    await cdp.detach().catch(() => {});
  }
}

/**
 * Performs a real pointer/touch tap-tap swap using screen coordinates from
 * window.__GAME_DEBUG__.getTileScreenRect(row, col), polling for selection on
 * tile A so we never race an active 3D animation.
 */
async function performTapTapSwap(
  page: Page,
  a: { row: number; col: number },
  b: { row: number; col: number },
): Promise<void> {
  const rectA = await page.evaluate(
    ([r, c]) => window.__GAME_DEBUG__!.getTileScreenRect(r, c),
    [a.row, a.col] as const,
  );
  const rectB = await page.evaluate(
    ([r, c]) => window.__GAME_DEBUG__!.getTileScreenRect(r, c),
    [b.row, b.col] as const,
  );

  if (!rectA || !rectB) {
    throw new Error(`Missing tile screen rects for swap (${a.row},${a.col}) <-> (${b.row},${b.col})`);
  }

  const ax = rectA.x + rectA.width * 0.5;
  const ay = rectA.y + rectA.height * 0.5;
  const bx = rectB.x + rectB.width * 0.5;
  const by = rectB.y + rectB.height * 0.5;

  // Tap A (retrying briefly if previous gravity animation just finished)
  for (let attempt = 0; attempt < 15; attempt++) {
    await page.touchscreen.tap(ax, ay);
    const selected = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot().selected);
    if (selected && selected.row === a.row && selected.col === a.col) {
      break;
    }
    await page.waitForTimeout(120);
  }

  const prevSeq = await page.evaluate(
    () => window.__GAME_DEBUG__!.getSnapshot().boardMutationSeq,
  );
  await page.touchscreen.tap(bx, by);

  await page.waitForFunction(
    (seq) => window.__GAME_DEBUG__!.getSnapshot().boardMutationSeq > seq,
    prevSeq,
    { timeout: 5_000 },
  );
}

/**
 * Performs a touch/pointer drag swipe across two adjacent tiles.
 */
async function performSwipeSwap(
  page: Page,
  a: { row: number; col: number },
  b: { row: number; col: number },
): Promise<void> {
  const rectA = await page.evaluate(
    ([r, c]) => window.__GAME_DEBUG__!.getTileScreenRect(r, c),
    [a.row, a.col] as const,
  );
  const rectB = await page.evaluate(
    ([r, c]) => window.__GAME_DEBUG__!.getTileScreenRect(r, c),
    [b.row, b.col] as const,
  );

  if (!rectA || !rectB) {
    throw new Error(`Missing tile screen rects for swipe (${a.row},${a.col}) <-> (${b.row},${b.col})`);
  }

  const ax = rectA.x + rectA.width * 0.5;
  const ay = rectA.y + rectA.height * 0.5;
  const bx = rectB.x + rectB.width * 0.5;
  const by = rectB.y + rectB.height * 0.5;

  await page.mouse.move(ax, ay);
  await page.mouse.down();
  await page.mouse.move(bx, by, { steps: 6 });
  await page.mouse.up();
}

test.describe('Кото-Лапки / Three Cats Gacha — Mobile Portrait WebGL Showcase', () => {
  test('renders 3D squishy paws, flips reverse coat, activates cat ability, watches Yandex ad, pulls gacha, and switches RU/EN cleanly', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const failedResponses: string[] = [];

    page.on('pageerror', (err) => {
      pageErrors.push(err.message || String(err));
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const loc = msg.location()?.url;
        consoleErrors.push(loc ? `${msg.text()} (${loc})` : msg.text());
      }
    });
    page.on('response', (res) => {
      if (res.status() >= 400) {
        failedResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto('/?seed=42&fast=1&fresh=1', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__GAME_DEBUG__), null, {
      timeout: 15_000,
    });

    // -----------------------------------------------------------------------
    // Check 1 — Default Russian UI & Non-blank 3D WebGL Board
    // -----------------------------------------------------------------------
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await expect(page.locator('#top-header')).toContainText('Кото-Лапки');

    const canvasLocator = page.locator('#board-canvas-host canvas');
    await expect(canvasLocator).toBeVisible();

    await page.waitForFunction(
      () => {
        const m = window.__GAME_DEBUG__!.getWebGLMetrics();
        return m.drawCalls > 0 && m.meshCount > 0 && m.width > 0 && m.height > 0;
      },
      null,
      { timeout: 10_000 },
    );

    const metrics = await page.evaluate(() => window.__GAME_DEBUG__!.getWebGLMetrics());
    expect(metrics.drawCalls).toBeGreaterThan(0);
    expect(metrics.meshCount).toBeGreaterThan(0);

    // Confirm canvas pixels are non-blank via live WebGL frame screenshot + variance check
    const framePng = await capturePng(page, '01_board_idle.png');
    expect(framePng.byteLength).toBeGreaterThan(10_000);
    const sampledBytes = new Set(framePng.subarray(0, Math.min(framePng.length, 4096)));
    expect(sampledBytes.size).toBeGreaterThan(32);

    // -----------------------------------------------------------------------
    // Check 2 — Pointer/Touch Tile Swap + Mid-Flip Reverse Coat Reveal + Objective Progression
    // -----------------------------------------------------------------------
    const initialSnap = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot());
    const initialMoves = initialSnap.level.movesLeft;
    const firstMove = await page.evaluate(() => window.__GAME_DEBUG__!.getFirstValidMove());
    expect(firstMove).not.toBeNull();

    await page.evaluate(() => window.__GAME_DEBUG__!.setFlipHold(true));
    await performSwipeSwap(page, firstMove![0], firstMove![1]);

    await page.waitForFunction(
      () => {
        const flip = window.__GAME_DEBUG__!.getFlipState();
        return flip.activeFlipCount > 0 && flip.maxFlipAngleRad >= Math.PI * 0.85;
      },
      null,
      { timeout: 5_000 },
    );

    const midFlipState = await page.evaluate(() => window.__GAME_DEBUG__!.getFlipState());
    expect(midFlipState.activeFlipCount).toBeGreaterThan(0);
    expect(midFlipState.maxFlipAngleRad).toBeGreaterThanOrEqual(Math.PI * 0.85);

    await capturePng(page, '02_mid_flip.png');

    await page.evaluate(() => window.__GAME_DEBUG__!.setFlipHold(false));
    await page.waitForFunction(
      () => window.__GAME_DEBUG__!.getFlipState().activeFlipCount === 0,
      null,
      { timeout: 5_000 },
    );
    // Let gravity/settle finish cleanly
    await page.waitForTimeout(450);

    const afterFirstSwap = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot());
    expect(afterFirstSwap.level.score).toBeGreaterThan(0);
    expect(afterFirstSwap.level.movesLeft).toBe(initialMoves - 1);

    const totalCollected = Object.values(afterFirstSwap.level.collectedByKind).reduce(
      (sum, v) => sum + v,
      0,
    );
    expect(totalCollected).toBeGreaterThanOrEqual(3);

    // -----------------------------------------------------------------------
    // Check 3 — Cat Ability Activation (charge cat_tabby & activate without spending a move)
    // -----------------------------------------------------------------------
    for (let step = 0; step < 8; step++) {
      const snap = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot());
      const charge = snap.abilityCharges['cat_tabby'] ?? 0;
      if (charge >= 10 || snap.level.status !== 'playing') {
        break;
      }
      const nextMove = await page.evaluate(() => window.__GAME_DEBUG__!.getFirstValidMove());
      if (!nextMove) break;
      await performTapTapSwap(page, nextMove[0], nextMove[1]);
      await page.waitForFunction(
        () => window.__GAME_DEBUG__!.getFlipState().activeFlipCount === 0,
        null,
        { timeout: 5_000 },
      );
      await page.waitForTimeout(420);
    }

    const beforeAbilitySnap = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot());
    expect(beforeAbilitySnap.level.status).toBe('playing');
    expect(beforeAbilitySnap.abilityCharges['cat_tabby']).toBeGreaterThanOrEqual(10);

    const abilityBtn = page.getByTestId('ability-btn-cat_tabby');
    await expect(abilityBtn).toBeEnabled();
    await abilityBtn.click();

    await page.waitForFunction(
      (prevSeq) =>
        window.__GAME_DEBUG__!.getSnapshot().boardMutationSeq > prevSeq &&
        window.__GAME_DEBUG__!.getFlipState().activeFlipCount === 0,
      beforeAbilitySnap.boardMutationSeq,
      { timeout: 5_000 },
    );
    await page.waitForTimeout(420);

    const afterAbilitySnap = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot());
    expect(afterAbilitySnap.level.score).toBeGreaterThan(beforeAbilitySnap.level.score);
    expect(afterAbilitySnap.level.movesLeft).toBe(beforeAbilitySnap.level.movesLeft);
    expect(afterAbilitySnap.abilityCharges['cat_tabby']).toBe(0);

    // -----------------------------------------------------------------------
    // Check 4 — Simulated Yandex Ad -> Spin -> Gacha Pull -> Collection
    // -----------------------------------------------------------------------
    await page.getByTestId('nav-gacha').click();

    const preAdSnap = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot());
    expect(preAdSnap.activeTab).toBe('gacha');
    const spinsBeforeAd = preAdSnap.spins;

    // Hold the 2500ms ad completion callback long enough for SwiftShader CDP screenshot capture
    await page.evaluate(() => {
      const origSetTimeout = window.setTimeout.bind(window);
      let heldCallback: (() => void) | null = null;
      (window as unknown as { __RELEASE_AD__?: () => void }).__RELEASE_AD__ = () => {
        window.setTimeout = origSetTimeout;
        if (heldCallback) {
          const cb = heldCallback;
          heldCallback = null;
          cb();
        }
      };
      window.setTimeout = ((fn: TimerHandler, delay?: number, ...args: unknown[]) => {
        if (delay === 2500 && typeof fn === 'function') {
          heldCallback = () => fn(...args);
          return origSetTimeout(() => {}, 60_000);
        }
        return origSetTimeout(fn, delay, ...args);
      }) as typeof window.setTimeout;
    });

    await page.evaluate(() => window.__GAME_DEBUG__!.setFastMode(false));
    await page.getByTestId('watch-ad-spin-btn').click();

    const adOverlay = page.getByTestId('ad-overlay');
    await expect(adOverlay).toBeVisible();
    await page.waitForTimeout(300);
    await capturePng(page, '03_ad_overlay.png');

    await page.evaluate(() => {
      (window as unknown as { __RELEASE_AD__?: () => void }).__RELEASE_AD__?.();
    });
    await expect(adOverlay).toBeHidden({ timeout: 10_000 });
    await page.evaluate(() => window.__GAME_DEBUG__!.setFastMode(true));

    await page.waitForFunction(
      (expectedMin) => window.__GAME_DEBUG__!.getSnapshot().spins >= expectedMin,
      spinsBeforeAd + 1,
      { timeout: 5_000 },
    );

    const afterAdSnap = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot());
    expect(afterAdSnap.spins).toBe(spinsBeforeAd + 1);

    const pull1Btn = page.getByTestId('pull-1-btn');
    await expect(pull1Btn).toBeEnabled();
    await pull1Btn.click();

    await expect(page.getByTestId('gacha-results')).toBeVisible();
    const afterPullSnap = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot());
    expect(afterPullSnap.spins).toBe(afterAdSnap.spins - 1);
    expect(afterPullSnap.lastPulls).toHaveLength(1);

    await capturePng(page, '04_gacha.png');

    await page.getByTestId('nav-collection').click();
    await expect(page.locator('#tab-collection')).toBeVisible();
    await expect(page.getByTestId('cat-card-cat_tabby')).toBeVisible();
    await expect(page.locator('.paw-progress-track').first()).toBeVisible();

    await capturePng(page, '05_collection.png');

    // -----------------------------------------------------------------------
    // Check 5 — Language Switcher (ru <-> en) & Portrait Layout Bounds
    // -----------------------------------------------------------------------
    await page.getByTestId('nav-play').click();
    await expect(canvasLocator).toBeVisible();

    // If Check 3's ability win opened the level result modal, verify WebGL survived regardless
    const postReturnMetrics = await page.evaluate(() =>
      window.__GAME_DEBUG__!.getWebGLMetrics(),
    );
    expect(postReturnMetrics.drawCalls).toBeGreaterThan(0);
    expect(postReturnMetrics.width).toBeGreaterThan(0);

    // Switch RU -> EN
    const langToggle = page.getByTestId('lang-toggle');
    await langToggle.click();

    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('#top-header')).toContainText('Three Cats Gacha');
    await expect(page.getByTestId('nav-play')).toContainText('Play');
    await expect(page.getByTestId('nav-gacha')).toContainText('Gacha');
    await expect(page.getByTestId('nav-collection')).toContainText('Collection');

    const bodyTextEn = await page.locator('body').innerText();
    expect(bodyTextEn).not.toMatch(/\b(hud|cat|ability|nav|gacha|collection|modal)\.[a-z0-9_]+/i);

    // Switch EN -> RU
    await langToggle.click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await expect(page.locator('#top-header')).toContainText('Кото-Лапки');
    await expect(page.getByTestId('nav-play')).toContainText('Игра');

    // Verify mobile portrait layout bounds (390x844, no horizontal overflow, non-overlapping & unclipped)
    const layoutAudit = await page.evaluate(() => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const scrollWidth = document.documentElement.scrollWidth;

      const header = document.querySelector('#top-header')!.getBoundingClientRect();
      const canvasHost = document.querySelector('#board-canvas-host')!.getBoundingClientRect();
      const abilityDock = document.querySelector('#ability-dock')!.getBoundingClientRect();
      const nav = document.querySelector('#bottom-nav')!.getBoundingClientRect();

      return {
        vw,
        vh,
        scrollWidth,
        header,
        canvasHost,
        abilityDock,
        nav,
      };
    });

    expect(layoutAudit.vw).toBe(390);
    expect(layoutAudit.vh).toBe(844);
    expect(layoutAudit.scrollWidth).toBeLessThanOrEqual(layoutAudit.vw);

    // Header, board canvas, ability dock, and bottom nav sit inside viewport & don't overlap vertically
    expect(layoutAudit.header.top).toBeGreaterThanOrEqual(0);
    expect(layoutAudit.header.bottom).toBeLessThanOrEqual(layoutAudit.canvasHost.top + 8);
    expect(layoutAudit.canvasHost.width).toBeGreaterThan(200);
    expect(layoutAudit.canvasHost.height).toBeGreaterThan(200);
    expect(layoutAudit.canvasHost.right).toBeLessThanOrEqual(layoutAudit.vw + 1);
    expect(layoutAudit.canvasHost.bottom).toBeLessThanOrEqual(layoutAudit.abilityDock.top + 8);
    expect(layoutAudit.abilityDock.bottom).toBeLessThanOrEqual(layoutAudit.nav.top + 4);
    expect(layoutAudit.nav.bottom).toBeLessThanOrEqual(layoutAudit.vh + 1);

    expect(pageErrors).toEqual([]);
    expect(failedResponses, `HTTP >=400 responses: ${failedResponses.join(', ')}`).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
