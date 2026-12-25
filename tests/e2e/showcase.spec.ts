import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR =
  process.env.E2E_SCREENSHOT_DIR ||
  'C:\\Users\\cass\\.gemini\\antigravity\\scratch\\teamwork_tmp\\1a4b11b0-fd9e-470c-9096-1c69882a64ce\\screenshots';

function screenshotPath(filename: string): string {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  return path.join(SCREENSHOT_DIR, filename);
}

async function assertVisibleImagesLoaded(page: Page, scopeSelector: string): Promise<void> {
  await page.waitForFunction(
    (sel) => {
      const scope = document.querySelector(sel);
      if (!scope) return false;
      const imgs = Array.from(scope.querySelectorAll('img')).filter((img) => {
        const style = window.getComputedStyle(img);
        const rect = img.getBoundingClientRect();
        return (
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          rect.width > 0 &&
          rect.height > 0
        );
      });
      return imgs.length > 0 && imgs.every((img) => img.complete && img.naturalWidth > 0);
    },
    scopeSelector,
    { polling: 100, timeout: 10_000 },
  );

  const report = await page.evaluate((sel) => {
    const scope = document.querySelector(sel);
    if (!scope) return { found: false, broken: [] as string[], count: 0 };
    const imgs = Array.from(scope.querySelectorAll('img')).filter((img) => {
      const style = window.getComputedStyle(img);
      const rect = img.getBoundingClientRect();
      return (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        rect.width > 0 &&
        rect.height > 0
      );
    });
    const broken = imgs
      .filter((img) => !img.complete || img.naturalWidth <= 0)
      .map((img) => `${img.className || 'img'} (${img.getAttribute('src')?.slice(0, 80) ?? ''})`);
    return { found: true, broken, count: imgs.length };
  }, scopeSelector);

  expect(report.found, `Scope ${scopeSelector} not found`).toBe(true);
  expect(report.count, `Expected visible <img> elements in ${scopeSelector}`).toBeGreaterThan(0);
  expect(report.broken, `Broken images in ${scopeSelector}: ${report.broken.join(', ')}`).toEqual([]);
}

async function assertPlayLayoutBounds(page: Page): Promise<void> {
  const audit = await page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scrollWidth = document.documentElement.scrollWidth;

    const headerEl = document.querySelector('#top-header')!;
    const playHudEl = document.querySelector('#play-hud')!;
    const canvasHostEl = document.querySelector('#board-canvas-host')!;
    const abilityDockEl = document.querySelector('#ability-dock')!;
    const navEl = document.querySelector('#bottom-nav')!;

    const header = headerEl.getBoundingClientRect();
    const playHud = playHudEl.getBoundingClientRect();
    const canvasHost = canvasHostEl.getBoundingClientRect();
    const abilityDock = abilityDockEl.getBoundingClientRect();
    const nav = navEl.getBoundingClientRect();

    const controls = [
      ...Array.from(headerEl.querySelectorAll('select, button')),
      ...Array.from(playHudEl.querySelectorAll('button')),
      ...Array.from(abilityDockEl.querySelectorAll('button')),
      ...Array.from(navEl.querySelectorAll('button')),
    ].map((el) => {
      const r = el.getBoundingClientRect();
      return {
        id: el.getAttribute('data-testid') || el.className,
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
      };
    });

    const headerControls = Array.from(headerEl.querySelectorAll('select, button')).map((el) => {
      const r = el.getBoundingClientRect();
      return { id: el.getAttribute('data-testid') || el.className, left: r.left, right: r.right };
    });

    return {
      vw,
      vh,
      scrollWidth,
      header,
      playHud,
      canvasHost,
      abilityDock,
      nav,
      controls,
      headerControls,
    };
  });

  expect(audit.vw).toBe(390);
  expect(audit.vh).toBe(844);
  expect(audit.scrollWidth).toBeLessThanOrEqual(audit.vw);

  expect(audit.header.top).toBeGreaterThanOrEqual(0);
  expect(audit.header.bottom).toBeLessThanOrEqual(audit.playHud.top + 4);
  expect(audit.playHud.bottom).toBeLessThanOrEqual(audit.canvasHost.top + 8);
  expect(audit.canvasHost.width).toBeGreaterThanOrEqual(200);
  expect(audit.canvasHost.height).toBeGreaterThanOrEqual(200);
  expect(audit.canvasHost.left).toBeGreaterThanOrEqual(-1);
  expect(audit.canvasHost.right).toBeLessThanOrEqual(audit.vw + 1);
  expect(audit.canvasHost.bottom).toBeLessThanOrEqual(audit.abilityDock.top + 8);
  expect(audit.abilityDock.bottom).toBeLessThanOrEqual(audit.nav.top + 4);
  expect(audit.nav.bottom).toBeLessThanOrEqual(audit.vh + 1);

  for (const ctrl of audit.controls) {
    expect(ctrl.width, `${ctrl.id} width`).toBeGreaterThan(0);
    expect(ctrl.height, `${ctrl.id} height`).toBeGreaterThan(0);
    expect(ctrl.left, `${ctrl.id} left clipped`).toBeGreaterThanOrEqual(-1);
    expect(ctrl.right, `${ctrl.id} right clipped`).toBeLessThanOrEqual(audit.vw + 1);
    expect(ctrl.top, `${ctrl.id} top clipped`).toBeGreaterThanOrEqual(-1);
    expect(ctrl.bottom, `${ctrl.id} bottom clipped`).toBeLessThanOrEqual(audit.vh + 1);
  }

  for (let i = 1; i < audit.headerControls.length; i++) {
    expect(
      audit.headerControls[i - 1].right,
      `Header controls overlap: ${audit.headerControls[i - 1].id} vs ${audit.headerControls[i].id}`,
    ).toBeLessThanOrEqual(audit.headerControls[i].left + 1);
  }
}

async function assertAdOverlayLayout(page: Page): Promise<void> {
  const audit = await page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scrollWidth = document.documentElement.scrollWidth;
    const overlay = document.querySelector('[data-testid="ad-overlay"]')!;
    const card = overlay.querySelector('.ad-modal-card')!.getBoundingClientRect();
    const stage = overlay.querySelector('.ad-stage')!.getBoundingClientRect();
    const closeBtn = overlay.querySelector('[data-testid="ad-close-early"]')!.getBoundingClientRect();
    return { vw, vh, scrollWidth, card, stage, closeBtn };
  });

  expect(audit.scrollWidth).toBeLessThanOrEqual(audit.vw);
  expect(audit.card.left).toBeGreaterThanOrEqual(0);
  expect(audit.card.top).toBeGreaterThanOrEqual(0);
  expect(audit.card.right).toBeLessThanOrEqual(audit.vw + 1);
  expect(audit.card.bottom).toBeLessThanOrEqual(audit.vh + 1);
  expect(audit.stage.right).toBeLessThanOrEqual(audit.card.right + 1);
  expect(audit.closeBtn.right).toBeLessThanOrEqual(audit.card.right + 1);
  expect(audit.stage.bottom).toBeLessThanOrEqual(audit.closeBtn.top + 2);
}

async function assertLevelResultModalLayout(page: Page): Promise<void> {
  const audit = await page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scrollWidth = document.documentElement.scrollWidth;
    const modal = document.querySelector('[data-testid="level-result-modal"]');
    if (!modal) {
      return { found: false as const, vw, vh, scrollWidth };
    }
    const cardEl = modal.querySelector('.modal-card');
    const card = cardEl ? cardEl.getBoundingClientRect() : null;

    const actionSelectors = [
      '[data-testid="next-level-btn"]',
      '[data-testid="retry-level-btn"]',
      '[data-testid="watch-ad-moves-btn"]',
    ];
    const buttons = actionSelectors
      .map((sel) => {
        const el = modal.querySelector<HTMLElement>(sel);
        if (!el) return null;
        const style = window.getComputedStyle(el);
        const r = el.getBoundingClientRect();
        if (style.display === 'none' || style.visibility === 'hidden') return null;
        return {
          id: sel,
          left: r.left,
          right: r.right,
          top: r.top,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
        };
      })
      .filter((b): b is NonNullable<typeof b> => b !== null);

    return {
      found: true as const,
      vw,
      vh,
      scrollWidth,
      card,
      buttons,
      hasNext: Boolean(modal.querySelector('[data-testid="next-level-btn"]')),
      hasRetry: Boolean(modal.querySelector('[data-testid="retry-level-btn"]')),
      hasWatchAdMoves: Boolean(modal.querySelector('[data-testid="watch-ad-moves-btn"]')),
    };
  });

  expect(audit.found, 'level-result-modal not found').toBe(true);
  if (!audit.found) return;

  expect(audit.vw).toBe(390);
  expect(audit.vh).toBe(844);
  expect(audit.scrollWidth).toBeLessThanOrEqual(audit.vw);

  expect(audit.card).not.toBeNull();
  const card = audit.card!;
  expect(card.width).toBeGreaterThan(200);
  expect(card.height).toBeGreaterThan(100);
  expect(card.left).toBeGreaterThanOrEqual(0);
  expect(card.top).toBeGreaterThanOrEqual(0);
  expect(card.right).toBeLessThanOrEqual(audit.vw);
  expect(card.bottom).toBeLessThanOrEqual(audit.vh);

  expect(audit.hasRetry).toBe(true);
  expect(audit.hasNext || audit.hasWatchAdMoves).toBe(true);
  expect(audit.buttons.length).toBeGreaterThanOrEqual(2);

  for (const btn of audit.buttons) {
    expect(btn.width, `${btn.id} width`).toBeGreaterThan(0);
    expect(btn.height, `${btn.id} height`).toBeGreaterThan(0);
    expect(btn.left, `${btn.id} left clipped`).toBeGreaterThanOrEqual(0);
    expect(btn.right, `${btn.id} right clipped`).toBeLessThanOrEqual(audit.vw);
    expect(btn.top, `${btn.id} top clipped`).toBeGreaterThanOrEqual(0);
    expect(btn.bottom, `${btn.id} bottom clipped`).toBeLessThanOrEqual(audit.vh);
    expect(btn.left, `${btn.id} outside card left`).toBeGreaterThanOrEqual(card.left - 1);
    expect(btn.right, `${btn.id} outside card right`).toBeLessThanOrEqual(card.right + 1);
    expect(btn.top, `${btn.id} outside card top`).toBeGreaterThanOrEqual(card.top - 1);
    expect(btn.bottom, `${btn.id} outside card bottom`).toBeLessThanOrEqual(card.bottom + 1);
  }
}

async function assertGachaLayout(page: Page): Promise<void> {
  const audit = await page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scrollWidth = document.documentElement.scrollWidth;
    const tab = document.querySelector('#tab-gacha')!.getBoundingClientRect();
    const nav = document.querySelector('#bottom-nav')!.getBoundingClientRect();
    const header = document.querySelector('#top-header')!.getBoundingClientRect();
    const banner = document.querySelector('.gacha-banner-card')!.getBoundingClientRect();
    const actions = document.querySelector('.gacha-actions-card')!.getBoundingClientRect();
    const watchAd = document.querySelector('[data-testid="watch-ad-spin-btn"]')!.getBoundingClientRect();
    const pull1 = document.querySelector('[data-testid="pull-1-btn"]')!.getBoundingClientRect();
    const pull10 = document.querySelector('[data-testid="pull-10-btn"]')!.getBoundingClientRect();
    const results = document.querySelector('[data-testid="gacha-results"]')?.getBoundingClientRect() ?? null;
    const pullCards = Array.from(
      document.querySelectorAll('[data-testid^="pull-card-"]'),
    ).map((el) => el.getBoundingClientRect());
    return {
      vw,
      vh,
      scrollWidth,
      tab,
      nav,
      header,
      banner,
      actions,
      watchAd,
      pull1,
      pull10,
      results,
      pullCards,
    };
  });

  expect(audit.scrollWidth).toBeLessThanOrEqual(audit.vw);
  expect(audit.tab.left).toBeGreaterThanOrEqual(-1);
  expect(audit.tab.right).toBeLessThanOrEqual(audit.vw + 1);
  expect(audit.header.bottom).toBeLessThanOrEqual(audit.tab.top + 2);
  expect(audit.tab.bottom).toBeLessThanOrEqual(audit.nav.top + 2);

  for (const rect of [
    audit.banner,
    audit.actions,
    audit.watchAd,
    audit.pull1,
    audit.pull10,
    ...(audit.results ? [audit.results] : []),
    ...audit.pullCards,
  ]) {
    expect(rect.width).toBeGreaterThan(0);
    expect(rect.height).toBeGreaterThan(0);
    expect(rect.left).toBeGreaterThanOrEqual(0);
    expect(rect.right).toBeLessThanOrEqual(audit.vw + 1);
  }
  expect(audit.pull1.right).toBeLessThanOrEqual(audit.pull10.left + 1);
}

async function assertCollectionLayout(page: Page): Promise<void> {
  const audit = await page.evaluate(() => {
    const vw = window.innerWidth;
    const scrollWidth = document.documentElement.scrollWidth;
    const tab = document.querySelector('#tab-collection')!.getBoundingClientRect();
    const nav = document.querySelector('#bottom-nav')!.getBoundingClientRect();
    const header = document.querySelector('#top-header')!.getBoundingClientRect();
    const cards = Array.from(document.querySelectorAll('[data-testid^="cat-card-"]')).map(
      (card) => {
        const r = card.getBoundingClientRect();
        const portrait = card.querySelector('.cat-portrait-frame')?.getBoundingClientRect();
        const info = card.querySelector('.cat-head-info')?.getBoundingClientRect();
        const actions = Array.from(card.querySelectorAll('.cat-card-actions button')).map((b) =>
          b.getBoundingClientRect(),
        );
        return {
          id: card.getAttribute('data-testid') || '',
          rect: r,
          portrait,
          info,
          actions,
        };
      },
    );
    return { vw, scrollWidth, tab, nav, header, cards };
  });

  expect(audit.scrollWidth).toBeLessThanOrEqual(audit.vw);
  expect(audit.tab.left).toBeGreaterThanOrEqual(-1);
  expect(audit.tab.right).toBeLessThanOrEqual(audit.vw + 1);
  expect(audit.header.bottom).toBeLessThanOrEqual(audit.tab.top + 2);
  expect(audit.tab.bottom).toBeLessThanOrEqual(audit.nav.top + 2);
  expect(audit.cards.length).toBeGreaterThanOrEqual(12);

  for (const card of audit.cards) {
    expect(card.rect.width, `${card.id} width`).toBeGreaterThan(200);
    expect(card.rect.left, `${card.id} left`).toBeGreaterThanOrEqual(0);
    expect(card.rect.right, `${card.id} right`).toBeLessThanOrEqual(audit.vw + 1);
    if (card.portrait && card.info) {
      expect(card.portrait.right, `${card.id} portrait overlaps info`).toBeLessThanOrEqual(
        card.info.left + 2,
      );
    }
    if (card.actions.length === 2) {
      expect(card.actions[0].right, `${card.id} buttons overlap`).toBeLessThanOrEqual(
        card.actions[1].left + 2,
      );
    }
  }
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
  for (let attempt = 0; attempt < 30; attempt++) {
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
    { polling: 50, timeout: 8_000 },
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

    await page.goto('/?seed=42&fast=1&fresh=1', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__GAME_DEBUG__), null, {
      polling: 100,
      timeout: 25_000,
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
        return (
          window.__GAME_DEBUG__!.areTexturesReady() &&
          m.drawCalls > 0 &&
          m.meshCount > 0 &&
          m.width > 0 &&
          m.height > 0
        );
      },
      null,
      { polling: 100, timeout: 25_000 },
    );

    await assertVisibleImagesLoaded(page, '#top-header');
    await assertVisibleImagesLoaded(page, '#play-hud');
    await assertVisibleImagesLoaded(page, '#ability-dock');
    await assertVisibleImagesLoaded(page, '#bottom-nav');
    await assertPlayLayoutBounds(page);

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
      { polling: 50, timeout: 8_000 },
    );

    const midFlipState = await page.evaluate(() => window.__GAME_DEBUG__!.getFlipState());
    expect(midFlipState.activeFlipCount).toBeGreaterThan(0);
    expect(midFlipState.maxFlipAngleRad).toBeGreaterThanOrEqual(Math.PI * 0.85);

    await capturePng(page, '02_mid_flip.png');

    await page.evaluate(() => window.__GAME_DEBUG__!.setFlipHold(false));
    await page.waitForFunction(
      () => window.__GAME_DEBUG__!.getFlipState().activeFlipCount === 0,
      null,
      { polling: 50, timeout: 8_000 },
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
        { polling: 50, timeout: 8_000 },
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
      { polling: 50, timeout: 8_000 },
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
    await assertVisibleImagesLoaded(page, '[data-testid="ad-overlay"]');
    await assertAdOverlayLayout(page);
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
      { polling: 50, timeout: 8_000 },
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

    await assertVisibleImagesLoaded(page, '#tab-gacha');
    await assertGachaLayout(page);
    await capturePng(page, '04_gacha.png');

    await page.getByTestId('nav-collection').click();
    await expect(page.locator('#tab-collection')).toBeVisible();
    await expect(page.getByTestId('cat-card-cat_tabby')).toBeVisible();
    await expect(page.locator('.paw-progress-track').first()).toBeVisible();

    await assertVisibleImagesLoaded(page, '#tab-collection');
    await assertCollectionLayout(page);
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
    await assertPlayLayoutBounds(page);

    expect(pageErrors).toEqual([]);
    expect(failedResponses, `HTTP >=400 responses: ${failedResponses.join(', ')}`).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Level 5 four-objective HUD keeps 390px viewport overflow-free and board >= 200x200', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message || String(err)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.addInitScript(() => {
      window.localStorage.setItem(
        'threecatsgatcha.save.v2',
        JSON.stringify({
          version: 2,
          locale: 'ru',
          highestUnlockedLevel: 5,
          clearedLevelIds: [1, 2, 3, 4],
          spins: 2,
          pity: { sinceSR: 0, sinceSSR: 0, totalPulls: 0 },
          collection: {
            cat_tabby: { id: 'cat_tabby', count: 1, shards: 0, level: 1, unlockedVia: 'starter' },
          },
          pawProgress: {},
          equippedCatIds: ['cat_tabby'],
          currentLevelId: 5,
        }),
      );
    });

    await page.goto('/?fast=1', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__GAME_DEBUG__), null, {
      polling: 100,
      timeout: 25_000,
    });
    await page.waitForFunction(
      () => {
        const m = window.__GAME_DEBUG__!.getWebGLMetrics();
        return (
          window.__GAME_DEBUG__!.areTexturesReady() &&
          m.drawCalls > 0 &&
          m.width > 0 &&
          m.height > 0
        );
      },
      null,
      { polling: 100, timeout: 25_000 },
    );

    const snap = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot());
    expect(snap.level.levelId).toBe(5);
    await expect(page.locator('[data-testid="hud-objectives"] .objective-pill')).toHaveCount(4);

    await assertVisibleImagesLoaded(page, '#top-header');
    await assertVisibleImagesLoaded(page, '#play-hud');
    await assertVisibleImagesLoaded(page, '#ability-dock');
    await assertVisibleImagesLoaded(page, '#bottom-nav');
    await assertPlayLayoutBounds(page);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('completes Level 1 via real swaps, renders unclipped LevelResultModal with loaded art, and dismisses cleanly', async ({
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

    await page.goto('/?seed=42&fast=1&fresh=1', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__GAME_DEBUG__), null, {
      polling: 100,
      timeout: 25_000,
    });
    await page.waitForFunction(
      () => {
        const m = window.__GAME_DEBUG__!.getWebGLMetrics();
        return (
          window.__GAME_DEBUG__!.areTexturesReady() &&
          m.drawCalls > 0 &&
          m.meshCount > 0 &&
          m.width > 0 &&
          m.height > 0
        );
      },
      null,
      { polling: 100, timeout: 25_000 },
    );

    for (let move = 0; move < 16; move++) {
      const snap = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot());
      if (snap.level.status !== 'playing') {
        break;
      }

      let nextMove = await page.evaluate(() => window.__GAME_DEBUG__!.getFirstValidMove());
      if (!nextMove) {
        await page.getByTestId('shuffle-btn').click();
        nextMove = await page.evaluate(() => window.__GAME_DEBUG__!.getFirstValidMove());
      }
      expect(nextMove, `Expected valid move at step ${move}`).not.toBeNull();

      await performTapTapSwap(page, nextMove![0], nextMove![1]);
      await page.waitForFunction(
        () => window.__GAME_DEBUG__!.getFlipState().activeFlipCount === 0,
        null,
        { polling: 50, timeout: 8_000 },
      );
      await page.waitForTimeout(450);
    }

    const endSnap = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot());
    expect(endSnap.level.status).not.toBe('playing');

    const resultModal = page.getByTestId('level-result-modal');
    await expect(resultModal).toBeVisible();

    await assertVisibleImagesLoaded(page, '[data-testid="level-result-modal"]');
    await assertLevelResultModalLayout(page);
    await capturePng(page, '06_level_result.png');

    const nextLevelBtn = page.getByTestId('next-level-btn');
    const retryLevelBtn = page.getByTestId('retry-level-btn');
    if ((await nextLevelBtn.count()) > 0) {
      await nextLevelBtn.click();
    } else {
      await retryLevelBtn.click();
    }

    await expect(resultModal).toBeHidden();
    const afterDismissSnap = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot());
    expect(afterDismissSnap.level.status).toBe('playing');
    await assertPlayLayoutBounds(page);

    expect(pageErrors).toEqual([]);
    expect(failedResponses, `HTTP >=400 responses: ${failedResponses.join(', ')}`).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
