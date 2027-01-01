import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR =
  process.env.E2E_SCREENSHOT_DIR ||
  'C:\\Users\\cass\\.gemini\\antigravity\\scratch\\teamwork_tmp\\cafd1c3f-8c16-417c-a5bc-280f90ad06d8\\e2e-shots';

const TILE_KINDS = ['sun', 'mint', 'berry', 'sky', 'plum'] as const;
type TileKind = (typeof TILE_KINDS)[number];
type RgbTuple = readonly [number, number, number];
type LabTuple = readonly [number, number, number];

interface SampleRegion {
  group: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

function srgbToLinear(c255: number): number {
  const u = c255 / 255;
  return u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4;
}

function rgbToLab([r, g, b]: RgbTuple): LabTuple {
  const rl = srgbToLinear(r);
  const gl = srgbToLinear(g);
  const bl = srgbToLinear(b);

  // sRGB D65 -> XYZ
  const x = (0.4124564 * rl + 0.3575761 * gl + 0.1804375 * bl) / 0.95047;
  const y = (0.2126729 * rl + 0.7151522 * gl + 0.072175 * bl) / 1.0;
  const z = (0.0193339 * rl + 0.119192 * gl + 0.9503041 * bl) / 1.08883;

  const eps = 216 / 24389;
  const kappa = 24389 / 27;
  const f = (t: number): number =>
    t > eps ? Math.cbrt(t) : (kappa * t + 16) / 116;

  const fx = f(x);
  const fy = f(y);
  const fz = f(z);

  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function deltaE76(a: LabTuple, b: LabTuple): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function formatLab(lab: LabTuple): string {
  return `(${lab[0].toFixed(1)}, ${lab[1].toFixed(1)}, ${lab[2].toFixed(1)})`;
}

async function sampleRegionsFromPng(
  page: Page,
  pngBuffer: Buffer,
  regions: SampleRegion[],
): Promise<{
  dpr: number;
  width: number;
  height: number;
  means: Record<string, [number, number, number]>;
}> {
  const pngBase64 = pngBuffer.toString('base64');
  return page.evaluate(
    async ({ base64, boxes }) => {
      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }

      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const bw = bitmap.width;
      const bh = bitmap.height;
      const canvas = document.createElement('canvas');
      canvas.width = bw;
      canvas.height = bh;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        bitmap.close();
        throw new Error('Failed to create 2D context for PNG sampling');
      }
      ctx.drawImage(bitmap, 0, 0);
      const imageData = ctx.getImageData(0, 0, bw, bh).data;
      bitmap.close();

      const dpr = window.devicePixelRatio || 2;
      const scaleX = bw / window.innerWidth;
      const scaleY = bh / window.innerHeight;
      const accum: Record<string, { r: number; g: number; b: number; n: number }> = {};

      for (const box of boxes) {
        const x0 = Math.max(0, Math.min(bw - 1, Math.round(box.x * scaleX)));
        const y0 = Math.max(0, Math.min(bh - 1, Math.round(box.y * scaleY)));
        const x1 = Math.max(x0 + 1, Math.min(bw, Math.round((box.x + box.width) * scaleX)));
        const y1 = Math.max(y0 + 1, Math.min(bh, Math.round((box.y + box.height) * scaleY)));

        let bucket = accum[box.group];
        if (!bucket) {
          bucket = { r: 0, g: 0, b: 0, n: 0 };
          accum[box.group] = bucket;
        }

        for (let py = y0; py < y1; py++) {
          const rowOffset = py * bw * 4;
          for (let px = x0; px < x1; px++) {
            const idx = rowOffset + px * 4;
            bucket.r += imageData[idx];
            bucket.g += imageData[idx + 1];
            bucket.b += imageData[idx + 2];
            bucket.n += 1;
          }
        }
      }

      const means: Record<string, [number, number, number]> = {};
      for (const [group, bucket] of Object.entries(accum)) {
        if (bucket.n > 0) {
          means[group] = [
            bucket.r / bucket.n,
            bucket.g / bucket.n,
            bucket.b / bucket.n,
          ];
        }
      }

      return { dpr, width: bw, height: bh, means };
    },
    { base64: pngBase64, boxes: regions },
  );
}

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
      return (imgs.length > 0 || scope.querySelectorAll('svg').length > 0) && imgs.every((img) => img.complete && img.naturalWidth > 0);
    },
    scopeSelector,
    { polling: 100, timeout: 15_000 },
  );

  const report = await page.evaluate((sel) => {
    const scope = document.querySelector(sel);
    if (!scope) return { found: false, broken: [] as string[], count: 0, svgCount: 0 };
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
    const svgCount = scope.querySelectorAll('svg').length;
    const broken = imgs
      .filter((img) => !img.complete || img.naturalWidth <= 0)
      .map((img) => `${img.className || 'img'} (${img.getAttribute('src')?.slice(0, 80) ?? ''})`);
    return { found: true, broken, count: imgs.length, svgCount };
  }, scopeSelector);

  expect(report.found, `Scope ${scopeSelector} not found`).toBe(true);
  expect(report.count + report.svgCount, `Expected visible <img> or <svg> elements in ${scopeSelector}`).toBeGreaterThan(0);
  expect(report.broken, `Broken images in ${scopeSelector}: ${report.broken.join(', ')}`).toEqual([]);
}

async function assertChromeBounds(page: Page): Promise<void> {
  const audit = await page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scrollWidth = document.documentElement.scrollWidth;
    const headerEl = document.querySelector('#top-header')!;
    const navEl = document.querySelector('#bottom-nav')!;
    const tabPlayEl = document.querySelector('#tab-play')!;
    const isPlayTab = !tabPlayEl.classList.contains('is-hidden');
    const header = headerEl.getBoundingClientRect();
    const headerHidden = headerEl.classList.contains('is-hidden');
    const nav = navEl.getBoundingClientRect();

    const uniqueTestIds = [
      'level-select',
      'lang-toggle',
      'header-coins',
      'header-spins',
      'menu-coins',
      'menu-spins',
      'play-menu-btn',
      'play-menu-drawer',
    ];
    const duplicateTestIds = uniqueTestIds.filter(
      (id) => document.querySelectorAll(`[data-testid="${id}"]`).length > 1,
    );

    const headerControls = Array.from(headerEl.querySelectorAll('select, button')).map((el) => {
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

    const navControls = Array.from(navEl.querySelectorAll('button')).map((el) => {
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

    return {
      vw,
      vh,
      scrollWidth,
      isPlayTab,
      header,
      headerHidden,
      nav,
      headerControls,
      navControls,
      duplicateTestIds,
    };
  });

  expect(audit.vw).toBe(390);
  expect(audit.vh).toBe(844);
  expect(audit.scrollWidth).toBeLessThanOrEqual(audit.vw);
  expect(audit.duplicateTestIds, `Duplicate data-testids: ${audit.duplicateTestIds.join(', ')}`).toEqual([]);
  expect(audit.navControls).toHaveLength(4);

  if (audit.isPlayTab) {
    expect(audit.headerHidden, '#top-header must be hidden on Play tab').toBe(true);
    expect(audit.header.height, '#top-header height on Play tab').toBe(0);
    expect(audit.headerControls).toHaveLength(0);
  } else {
    expect(audit.headerHidden, '#top-header must be visible on non-Play tabs').toBe(false);
    expect(audit.header.height, '#top-header height on non-Play tabs').toBeGreaterThan(28);
    expect(audit.headerControls.length).toBeGreaterThanOrEqual(3);
  }

  for (const ctrl of [...audit.headerControls, ...audit.navControls]) {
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

  for (let i = 1; i < audit.navControls.length; i++) {
    expect(
      audit.navControls[i - 1].right,
      `Bottom nav overlap: ${audit.navControls[i - 1].id} vs ${audit.navControls[i].id}`,
    ).toBeLessThanOrEqual(audit.navControls[i].left + 1);
  }
}

interface PlayLayoutAuditResult {
  hudHeight: number;
  canvasHostWidth: number;
  canvasHostHeight: number;
  gridWidth: number;
  gridHeight: number;
  hudToCanvasGap: number;
  canvasToDockGap: number;
  hudToCell00Gap: number;
  cell77ToDockGap: number;
}

async function assertPlayLayoutBounds(
  page: Page,
  label = 'play',
): Promise<PlayLayoutAuditResult> {
  await assertChromeBounds(page);
  const audit = await page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scrollWidth = document.documentElement.scrollWidth;

    const playHudEl = document.querySelector('#play-hud')!;
    const canvasHostEl = document.querySelector('#board-canvas-host')!;
    const abilityDockEl = document.querySelector('#ability-dock')!;
    const navEl = document.querySelector('#bottom-nav')!;

    const playHud = playHudEl.getBoundingClientRect();
    const canvasHost = canvasHostEl.getBoundingClientRect();
    const abilityDock = abilityDockEl.getBoundingClientRect();
    const nav = navEl.getBoundingClientRect();

    const cell00 = window.__GAME_DEBUG__!.getTileScreenRect(0, 0);
    const cell77 = window.__GAME_DEBUG__!.getTileScreenRect(7, 7);

    const emptySlotBoxes = document.querySelectorAll('[data-testid^="ability-slot-empty-"]').length;
    const abilityBtnIds = Array.from(
      abilityDockEl.querySelectorAll<HTMLElement>('[data-testid^="ability-btn-"]'),
    ).map((el) => el.getAttribute('data-testid')!.replace('ability-btn-', ''));

    const snap = window.__GAME_DEBUG__!.getSnapshot();
    const expectedEquippedIds = snap.equippedCatIds
      .filter((id) => Boolean(id && snap.collection[id]))
      .slice(0, 2);

    const overflowCheckSelectors = [
      '.hud-objectives-row',
      '.hud-paw-charge',
      '.hud-ribbon-wrap',
    ];
    const overflowChecks = [
      {
        sel: '#play-hud',
        scrollWidth: playHudEl.scrollWidth,
        clientWidth: playHudEl.clientWidth,
      },
      ...overflowCheckSelectors
        .map((sel) => {
          const el = playHudEl.querySelector<HTMLElement>(sel);
          if (!el) return null;
          return {
            sel,
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
    ];

    const atticColumns = [
      playHudEl.querySelector<HTMLElement>('[data-testid="hud-moves"]'),
      playHudEl.querySelector<HTMLElement>('.hud-center-col'),
      playHudEl.querySelector<HTMLElement>('[data-testid="hud-score"]'),
    ]
      .filter((el): el is HTMLElement => el !== null)
      .map((el) => {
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

    const menuBtn = playHudEl.querySelector<HTMLElement>('[data-testid="play-menu-btn"]');
    const menuBtnRect = menuBtn ? menuBtn.getBoundingClientRect() : null;
    const scoreRect = playHudEl
      .querySelector<HTMLElement>('[data-testid="hud-score"]')
      ?.getBoundingClientRect() ?? null;

    const controls = [
      ...Array.from(playHudEl.querySelectorAll('button')),
      ...Array.from(abilityDockEl.querySelectorAll('button')),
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

    return {
      vw,
      vh,
      scrollWidth,
      playHud,
      canvasHost,
      abilityDock,
      nav,
      cell00,
      cell77,
      emptySlotBoxes,
      abilityBtnIds,
      expectedEquippedIds,
      overflowChecks,
      atticColumns,
      menuBtnRect,
      scoreRect,
      controls,
    };
  });

  expect(audit.scrollWidth).toBeLessThanOrEqual(390);
  expect(audit.emptySlotBoxes, `${label}: zero ability-slot-empty-* dashed boxes`).toBe(0);
  expect(audit.abilityBtnIds, `${label}: ability-dock matches equipped cats`).toEqual(
    audit.expectedEquippedIds,
  );
  expect(audit.playHud.top).toBeGreaterThanOrEqual(0);
  expect(audit.playHud.height, `${label}: #play-hud height <= 165px`).toBeLessThanOrEqual(165);
  expect(audit.canvasHost.top).toBeLessThanOrEqual(1);
  expect(audit.canvasHost.bottom).toBeGreaterThanOrEqual(840);
  expect(audit.canvasHost.width).toBeGreaterThanOrEqual(376);
  expect(audit.canvasHost.height).toBeGreaterThanOrEqual(400);
  expect(audit.canvasHost.left).toBeGreaterThanOrEqual(-1);
  expect(audit.canvasHost.right).toBeLessThanOrEqual(audit.vw + 1);
  expect(audit.abilityDock.height, `${label}: #ability-dock height <= 82px`).toBeLessThanOrEqual(82);
  expect(audit.abilityDock.bottom).toBeLessThanOrEqual(audit.nav.top + 4);
  expect(audit.nav.bottom).toBeLessThanOrEqual(844);

  expect(audit.cell00, `${label}: cell(0,0) rect missing`).not.toBeNull();
  expect(audit.cell77, `${label}: cell(7,7) rect missing`).not.toBeNull();
  const cell00 = audit.cell00!;
  const cell77 = audit.cell77!;

  const gridWidth = cell77.x + cell77.width - cell00.x;
  const gridHeight = cell77.y + cell77.height - cell00.y;
  const hudToCanvasGap = audit.canvasHost.top - audit.playHud.bottom;
  const canvasToDockGap = audit.abilityDock.top - audit.canvasHost.bottom;
  const hudToCell00Gap = cell00.y - audit.playHud.bottom;
  const cell77ToDockGap = audit.abilityDock.top - (cell77.y + cell77.height);

  expect(gridWidth, `${label}: 8x8 grid width >= 335`).toBeGreaterThanOrEqual(335);
  expect(gridHeight, `${label}: 8x8 grid height >= 330`).toBeGreaterThanOrEqual(330);
  expect(
    hudToCell00Gap,
    `${label}: cell00.y - playHud.bottom >= 110 for prominent 3D companion cats + bench`,
  ).toBeGreaterThanOrEqual(110);
  expect(cell77ToDockGap, `${label}: abilityDock.top - cell77.bottom >= 0`).toBeGreaterThanOrEqual(
    0,
  );
  expect(cell77ToDockGap, `${label}: abilityDock.top - cell77.bottom <= 75`).toBeLessThanOrEqual(
    75,
  );

  for (const ov of audit.overflowChecks) {
    expect(
      ov.scrollWidth,
      `${label}: horizontal clipping on ${ov.sel} (scrollWidth=${ov.scrollWidth}, clientWidth=${ov.clientWidth})`,
    ).toBeLessThanOrEqual(ov.clientWidth + 1);
  }

  for (let i = 0; i < audit.atticColumns.length; i++) {
    const item = audit.atticColumns[i];
    expect(item.left, `${label}: ${item.id} left`).toBeGreaterThanOrEqual(-1);
    expect(item.right, `${label}: ${item.id} right`).toBeLessThanOrEqual(audit.vw + 1);
    if (i > 0) {
      expect(
        audit.atticColumns[i - 1].right,
        `${label}: HUD overlap ${audit.atticColumns[i - 1].id} vs ${item.id}`,
      ).toBeLessThanOrEqual(item.left + 2);
    }
  }

  if (audit.menuBtnRect && audit.scoreRect) {
    expect(audit.menuBtnRect.bottom).toBeLessThanOrEqual(audit.scoreRect.top + 2);
  }

  for (const ctrl of audit.controls) {
    expect(ctrl.width, `${ctrl.id} width`).toBeGreaterThan(0);
    expect(ctrl.height, `${ctrl.id} height`).toBeGreaterThan(0);
    expect(ctrl.left, `${ctrl.id} left clipped`).toBeGreaterThanOrEqual(-1);
    expect(ctrl.right, `${ctrl.id} right clipped`).toBeLessThanOrEqual(audit.vw + 1);
    expect(ctrl.top, `${ctrl.id} top clipped`).toBeGreaterThanOrEqual(-1);
    expect(ctrl.bottom, `${ctrl.id} bottom clipped`).toBeLessThanOrEqual(audit.vh + 1);
  }

  const result: PlayLayoutAuditResult = {
    hudHeight: Number(audit.playHud.height.toFixed(1)),
    canvasHostWidth: Number(audit.canvasHost.width.toFixed(1)),
    canvasHostHeight: Number(audit.canvasHost.height.toFixed(1)),
    gridWidth: Number(gridWidth.toFixed(1)),
    gridHeight: Number(gridHeight.toFixed(1)),
    hudToCanvasGap: Number(hudToCanvasGap.toFixed(1)),
    canvasToDockGap: Number(canvasToDockGap.toFixed(1)),
    hudToCell00Gap: Number(hudToCell00Gap.toFixed(1)),
    cell77ToDockGap: Number(cell77ToDockGap.toFixed(1)),
  };
  console.log(`[layout:${label}]`, JSON.stringify(result));
  return result;
}

async function openPlayMenu(page: Page): Promise<void> {
  await page.getByTestId('play-menu-btn').click();
  const drawer = page.getByTestId('play-menu-drawer');
  await expect(drawer).toBeVisible();
  await assertChromeBounds(page);
  const drawerAudit = await page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scrollWidth = document.documentElement.scrollWidth;
    const drawerEl = document.querySelector<HTMLElement>('[data-testid="play-menu-drawer"]')!;
    const rect = drawerEl.getBoundingClientRect();
    const controls = Array.from(drawerEl.querySelectorAll('button, select')).map((el) => {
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
    return { vw, vh, scrollWidth, rect, controls };
  });
  expect(drawerAudit.scrollWidth).toBeLessThanOrEqual(drawerAudit.vw);
  expect(drawerAudit.rect.left).toBeGreaterThanOrEqual(0);
  expect(drawerAudit.rect.right).toBeLessThanOrEqual(drawerAudit.vw);
  expect(drawerAudit.rect.top).toBeGreaterThanOrEqual(0);
  expect(drawerAudit.rect.bottom).toBeLessThanOrEqual(drawerAudit.vh);
  for (const c of drawerAudit.controls) {
    expect(c.width, `drawer ${c.id} width`).toBeGreaterThan(0);
    expect(c.height, `drawer ${c.id} height`).toBeGreaterThan(0);
    expect(c.left, `drawer ${c.id} left`).toBeGreaterThanOrEqual(drawerAudit.rect.left - 1);
    expect(c.right, `drawer ${c.id} right`).toBeLessThanOrEqual(drawerAudit.rect.right + 1);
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
  await assertChromeBounds(page);
  const audit = await page.evaluate(() => {
    const vw = window.innerWidth;
    const scrollWidth = document.documentElement.scrollWidth;
    const tab = document.querySelector('#tab-gacha')!.getBoundingClientRect();
    const nav = document.querySelector('#bottom-nav')!.getBoundingClientRect();
    const header = document.querySelector('#top-header')!.getBoundingClientRect();
    const wheel = document.querySelector('[data-testid="roulette-wheel"]')?.getBoundingClientRect() ?? null;
    const banner = document.querySelector('.gacha-banner-card')!.getBoundingClientRect();
    const actions = document.querySelector('.gacha-actions-card')!.getBoundingClientRect();
    const watchAd = document.querySelector('[data-testid="watch-ad-spin-btn"]')!.getBoundingClientRect();
    const buyCoins = document.querySelector('[data-testid="buy-spin-coins-btn"]')!.getBoundingClientRect();
    const pull1 = document.querySelector('[data-testid="pull-1-btn"]')!.getBoundingClientRect();
    const pull10 = document.querySelector('[data-testid="pull-10-btn"]')!.getBoundingClientRect();
    const results = document.querySelector('[data-testid="gacha-results"]')?.getBoundingClientRect() ?? null;
    const pullCards = Array.from(
      document.querySelectorAll('[data-testid^="pull-card-"]'),
    ).map((el) => el.getBoundingClientRect());
    return {
      vw,
      scrollWidth,
      tab,
      nav,
      header,
      wheel,
      banner,
      actions,
      watchAd,
      buyCoins,
      pull1,
      pull10,
      results,
      pullCards,
    };
  });

  expect(audit.scrollWidth).toBeLessThanOrEqual(audit.vw);
  expect(audit.tab.left).toBeGreaterThanOrEqual(-1);
  expect(audit.tab.right).toBeLessThanOrEqual(audit.vw + 1);
  expect(audit.tab.top).toBeGreaterThanOrEqual(-1);
  expect(audit.tab.bottom).toBeLessThanOrEqual(845);
  expect(audit.wheel).not.toBeNull();
  expect(audit.header.bottom).toBeLessThanOrEqual(audit.wheel!.top + 2);

  for (const rect of [
    audit.wheel!,
    audit.banner,
    audit.actions,
    audit.watchAd,
    audit.buyCoins,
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

async function assertHomeLayout(page: Page): Promise<void> {
  await assertChromeBounds(page);
  const audit = await page.evaluate(() => {
    const vw = window.innerWidth;
    const scrollWidth = document.documentElement.scrollWidth;
    const tab = document.querySelector('#tab-home')!.getBoundingClientRect();
    const nav = document.querySelector('#bottom-nav')!.getBoundingClientRect();
    const header = document.querySelector('#top-header')!.getBoundingClientRect();
    const stage = document.querySelector('[data-testid="cat-home-stage"]')!.getBoundingClientRect();
    const bonus = document.querySelector('[data-testid="home-bonus-summary"]')!.getBoundingClientRect();
    const tray = document.querySelector('[data-testid="home-tray"]')!.getBoundingClientRect();
    const arcadeFabEl = document.querySelector<HTMLElement>('[data-testid="home-open-arcade-btn"]');
    const zoomCtrlEl = document.querySelector<HTMLElement>('[data-testid="home-zoom-controls"]');
    const arcadeFab =
      arcadeFabEl && window.getComputedStyle(arcadeFabEl).visibility !== 'hidden'
        ? arcadeFabEl.getBoundingClientRect()
        : null;
    const zoomControls = zoomCtrlEl ? zoomCtrlEl.getBoundingClientRect() : null;
    const slots = Array.from(document.querySelectorAll('[data-testid^="home-slot-"]')).map((el) =>
      el.getBoundingClientRect(),
    );
    const cats = Array.from(document.querySelectorAll('[data-testid^="home-room-cat-"]')).map((el) =>
      el.getBoundingClientRect(),
    );
    return { vw, scrollWidth, tab, nav, header, stage, bonus, tray, arcadeFab, zoomControls, slots, cats };
  });

  expect(audit.scrollWidth).toBeLessThanOrEqual(audit.vw);
  expect(audit.tab.left).toBeGreaterThanOrEqual(-1);
  expect(audit.tab.right).toBeLessThanOrEqual(audit.vw + 1);
  expect(audit.tab.top).toBeGreaterThanOrEqual(-1);
  expect(audit.tab.bottom).toBeLessThanOrEqual(845);
  expect(audit.header.bottom).toBeLessThanOrEqual(audit.bonus.top + 2);
  expect(audit.stage.bottom).toBeLessThanOrEqual(audit.nav.top + 2);

  expect(audit.stage.width).toBeGreaterThan(250);
  expect(audit.stage.height).toBeGreaterThan(180);

  if (audit.zoomControls) {
    expect(audit.zoomControls.left).toBeGreaterThanOrEqual(0);
    expect(audit.zoomControls.right).toBeLessThanOrEqual(audit.vw + 1);
    expect(audit.zoomControls.top).toBeGreaterThanOrEqual(audit.header.bottom - 2);
  }
  if (audit.arcadeFab && audit.zoomControls) {
    const separatedX =
      audit.arcadeFab.right <= audit.zoomControls.left + 1 ||
      audit.zoomControls.right <= audit.arcadeFab.left + 1;
    const separatedY =
      audit.arcadeFab.bottom <= audit.zoomControls.top + 1 ||
      audit.zoomControls.bottom <= audit.arcadeFab.top + 1;
    expect(
      separatedX || separatedY,
      `home-arcade-fab and home-zoom-controls overlap`,
    ).toBe(true);
  }

  for (const rect of [audit.stage, audit.bonus, audit.tray, ...audit.slots, ...audit.cats]) {
    expect(rect.width).toBeGreaterThan(0);
    expect(rect.height).toBeGreaterThan(0);
    expect(rect.left).toBeGreaterThanOrEqual(0);
    expect(rect.right).toBeLessThanOrEqual(audit.vw + 1);
  }
}

async function assertCollectionLayout(page: Page, expectedMinCards = 27): Promise<void> {
  await assertChromeBounds(page);
  const audit = await page.evaluate(() => {
    const vw = window.innerWidth;
    const scrollWidth = document.documentElement.scrollWidth;
    const tab = document.querySelector('#tab-collection')!.getBoundingClientRect();
    const nav = document.querySelector('#bottom-nav')!.getBoundingClientRect();
    const header = document.querySelector('#top-header')!.getBoundingClientRect();
    const filterButtons = Array.from(
      document.querySelectorAll('[data-testid^="collection-filter-"]'),
    ).map((b) => b.getBoundingClientRect());
    const cards = Array.from(document.querySelectorAll('[data-testid^="cat-card-"]')).map(
      (card) => {
        const r = card.getBoundingClientRect();
        const portrait = card.querySelector('.cozy-tile-frame')?.getBoundingClientRect();
        const info = card.querySelector('.cozy-tile-name')?.getBoundingClientRect();
        const actions = Array.from(card.querySelectorAll('.cozy-tile-mini-actions button')).map((b) =>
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
    const heroCard = document.querySelector('[data-testid="collection-hero-card"]')?.getBoundingClientRect() ?? null;
    const heroFooter = document.querySelector('.cozy-hero-footer')?.getBoundingClientRect() ?? null;
    return { vw, scrollWidth, tab, nav, header, filterButtons, cards, heroCard, heroFooter };
  });

  expect(audit.scrollWidth).toBeLessThanOrEqual(audit.vw);
  expect(audit.tab.left).toBeGreaterThanOrEqual(-1);
  expect(audit.tab.right).toBeLessThanOrEqual(audit.vw + 1);
  expect(audit.tab.top).toBeGreaterThanOrEqual(-1);
  expect(audit.tab.bottom).toBeLessThanOrEqual(845);
  expect(audit.heroCard).not.toBeNull();
  expect(audit.heroFooter).not.toBeNull();
  expect(audit.header.bottom).toBeLessThanOrEqual(audit.heroFooter!.top + 2);
  expect(audit.heroCard!.width).toBeGreaterThan(280);
  expect(audit.cards.length).toBeGreaterThanOrEqual(expectedMinCards);

  for (const fb of audit.filterButtons) {
    expect(fb.left).toBeGreaterThanOrEqual(0);
    expect(fb.right).toBeLessThanOrEqual(audit.vw + 1);
  }

  for (const card of audit.cards) {
    expect(card.rect.width, `${card.id} width`).toBeGreaterThan(90);
    expect(card.rect.left, `${card.id} left`).toBeGreaterThanOrEqual(0);
    expect(card.rect.right, `${card.id} right`).toBeLessThanOrEqual(audit.vw + 1);
    if (card.portrait && card.info) {
      expect(card.portrait.bottom, `${card.id} portrait overlaps name`).toBeLessThanOrEqual(
        card.info.top + 4,
      );
    }
    if (card.actions.length === 2) {
      expect(card.actions[0].right, `${card.id} buttons overlap`).toBeLessThanOrEqual(
        card.actions[1].left + 2,
      );
    }
  }
}

async function assertNoRawTranslationKeys(page: Page): Promise<void> {
  const bodyText = await page.locator('body').innerText();
  expect(bodyText).not.toMatch(/\b(hud|cat|ability|nav|gacha|collection|modal|home|item)\.[a-z0-9_]+/i);
}

async function waitForTabSettled(page: Page, selector: string): Promise<void> {
  await page.waitForFunction(
    (sel) => {
      const el = document.querySelector(sel);
      if (!el || el.classList.contains('is-hidden')) return false;
      const st = window.getComputedStyle(el);
      return st.transform === 'none' || st.transform === 'matrix(1, 0, 0, 1, 0, 0)';
    },
    selector,
    { polling: 30, timeout: 5_000 },
  );
}

/**
 * Captures a PNG screenshot directly via CDP so continuous Three.js/SwiftShader
 * requestAnimationFrame loops do not stall Playwright's frame-stability wait.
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

  await page.waitForFunction(
    () => !window.__GAME_DEBUG__!.getWebGLMetrics().isAnimating,
    null,
    { polling: 40, timeout: 25_000 },
  );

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

async function assertCanvasVisible(page: Page, slotSelector: string): Promise<void> {
  const canvas = page.locator(`${slotSelector} canvas`);
  await expect(canvas).toBeVisible();
  const dims = await page.evaluate((sel) => {
    const el = document.querySelector<HTMLCanvasElement>(`${sel} canvas`);
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return {
      rectWidth: rect.width,
      rectHeight: rect.height,
      bufferWidth: el.width,
      bufferHeight: el.height,
    };
  }, slotSelector);
  expect(dims, `Canvas missing in ${slotSelector}`).not.toBeNull();
  expect(dims!.rectWidth, `${slotSelector} canvas CSS width`).toBeGreaterThan(0);
  expect(dims!.rectHeight, `${slotSelector} canvas CSS height`).toBeGreaterThan(0);
  expect(dims!.bufferWidth, `${slotSelector} canvas buffer width`).toBeGreaterThan(0);
  expect(dims!.bufferHeight, `${slotSelector} canvas buffer height`).toBeGreaterThan(0);
}

async function assertSecondaryStageActive(
  page: Page,
  expectedMode: 'gacha' | 'home' | 'collection' | 'map' | 'battle' | 'arcade_carousel',
): Promise<void> {
  await page.waitForFunction(
    (mode) => {
      const m = window.__GAME_DEBUG__!.getSecondaryStageMetrics();
      return (
        m.hasRenderer === true &&
        m.activeMode === mode &&
        m.isPaused === false &&
        m.contextLost === false &&
        m.drawCalls > 0 &&
        m.width > 0 &&
        m.height > 0
      );
    },
    expectedMode,
    { polling: 50, timeout: 15_000 },
  );
  const metrics = await page.evaluate(() =>
    window.__GAME_DEBUG__!.getSecondaryStageMetrics(),
  );
  expect(metrics.hasRenderer).toBe(true);
  expect(metrics.activeMode).toBe(expectedMode);
  expect(metrics.isPaused).toBe(false);
  expect(metrics.contextLost).toBe(false);
  expect(metrics.drawCalls).toBeGreaterThan(0);
}

test.describe('Кото-Лапки / Three Cats Gacha — Mobile Portrait WebGL & Roulette Showcase', () => {
  test('renders 3D board, flips reverse coat, activates ability, watches Yandex ad, spins roulette wheel, checks 27-cat Collection, and switches RU/EN cleanly', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const webglWarnings: string[] = [];
    const failedResponses: string[] = [];

    page.on('pageerror', (err) => {
      pageErrors.push(err.message || String(err));
    });
    page.on('console', (msg) => {
      const text = msg.text();
      if (/too many active webgl contexts|webglcontextlost/i.test(text)) {
        webglWarnings.push(`[${msg.type()}] ${text}`);
      }
      if (msg.type() === 'error') {
        const loc = msg.location()?.url;
        consoleErrors.push(loc ? `${text} (${loc})` : text);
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
    // Check 1 — Default Russian UI, Hidden Top Header, Cozy Attic Play HUD & Play Menu Drawer
    // -----------------------------------------------------------------------
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await expect(page.locator('#top-header')).toHaveClass(/is-hidden/);
    await expect(page.locator('#play-hud')).toContainText('Кото-Лапки');
    await expect(page.getByTestId('play-level-badge')).toContainText('УРОВЕНЬ 1');
    await expect(page.getByTestId('nav-home')).toContainText('Кото-дом');

    const canvasLocator = page.locator('#board-canvas-host canvas');
    await expect(canvasLocator).toBeVisible();

    await page.waitForFunction(
      () => {
        const m = window.__GAME_DEBUG__!.getWebGLMetrics();
        return (
          window.__GAME_DEBUG__!.areTexturesReady() &&
          m.drawCalls > 0 &&
          m.meshCount > 0 &&
          m.companionCats === 1 &&
          m.width > 0 &&
          m.height > 0
        );
      },
      null,
      { polling: 100, timeout: 25_000 },
    );

    await assertVisibleImagesLoaded(page, '#play-hud');
    await assertVisibleImagesLoaded(page, '#ability-dock');
    await assertVisibleImagesLoaded(page, '#bottom-nav');
    const idleLayout = await assertPlayLayoutBounds(page, 'L1_RU_idle');
    await assertNoRawTranslationKeys(page);

    const metrics = await page.evaluate(() => window.__GAME_DEBUG__!.getWebGLMetrics());
    expect(metrics.drawCalls).toBeGreaterThan(0);
    expect(metrics.meshCount).toBeGreaterThan(0);
    expect(metrics.companionCats).toBe(1);
    expect(metrics.paused).toBe(false);
    expect(metrics.contextLost).toBe(false);
    expect(metrics.cameraImpactIntensity ?? 0).toBe(0);
    await expect(page.locator('#ability-dock .ability-bar-single')).toBeVisible();

    const tileCatIds = await page.evaluate(() => window.__GAME_DEBUG__!.getTileCatIds());
    expect(tileCatIds.length, `Expected >= 3 distinct catId 3D paws on board, got: ${tileCatIds.join(', ')}`).toBeGreaterThanOrEqual(3);
    const initialMusic = await page.evaluate(() => window.__GAME_DEBUG__!.getMusicStatus());
    expect(initialMusic.currentSlot).toBe('biome_1');
    expect(initialMusic.slotCount).toBe(15);

    const framePng = await capturePng(page, '01_board_idle.png');
    expect(framePng.byteLength).toBeGreaterThan(10_000);
    const sampledBytes = new Set(framePng.subarray(0, Math.min(framePng.length, 4096)));
    expect(sampledBytes.size).toBeGreaterThan(32);

    // Open Play Menu Drawer, verify secondary controls & capture play_menu_drawer.png, then verify tab-switch auto-close
    await openPlayMenu(page);
    await expect(page.getByTestId('menu-coins')).toContainText('0');
    await expect(page.getByTestId('menu-spins')).toBeVisible();
    await expect(page.getByTestId('level-select')).toBeVisible();
    await expect(page.getByTestId('lang-toggle')).toBeVisible();
    await capturePng(page, 'play_menu_drawer.png');

    // Auto-close on drawer navigation (menu-spins -> Gacha) and verify drawer stays closed when returning via #bottom-nav
    await page.getByTestId('menu-spins').click();
    await expect(page.getByTestId('play-menu-drawer')).toHaveCount(0);
    await expect(page.locator('#tab-gacha')).toBeVisible();
    await assertChromeBounds(page);
    await page.getByTestId('nav-play').click();
    await expect(page.getByTestId('play-menu-drawer')).toHaveCount(0);
    await waitForTabSettled(page, '#tab-play');
    await page.waitForFunction(
      () => {
        const m = window.__GAME_DEBUG__!.getWebGLMetrics();
        return !m.paused && m.drawCalls > 0;
      },
      null,
      { polling: 50, timeout: 10_000 },
    );

    // Programmatic CIE L*a*b* contrast check on 01_board_idle.png (2x DPR)
    const idleBoardData = await page.evaluate(() => {
      const snap = window.__GAME_DEBUG__!.getSnapshot();
      const rects: Array<{
        row: number;
        col: number;
        kind: string | null;
        rect: { x: number; y: number; width: number; height: number } | null;
      }> = [];
      for (let r = 0; r < snap.board.length; r++) {
        for (let c = 0; c < snap.board[r].length; c++) {
          rects.push({
            row: r,
            col: c,
            kind: snap.board[r][c]?.kind ?? null,
            rect: window.__GAME_DEBUG__!.getTileScreenRect(r, c),
          });
        }
      }
      return rects;
    });

    const idleRegions: SampleRegion[] = [];
    const rectGrid = new Map<string, { x: number; y: number; width: number; height: number }>();
    for (const cell of idleBoardData) {
      if (!cell.rect) continue;
      rectGrid.set(`${cell.row},${cell.col}`, cell.rect);
      if (cell.kind) {
        idleRegions.push({
          group: cell.kind,
          x: cell.rect.x + cell.rect.width * 0.25,
          y: cell.rect.y + cell.rect.height * 0.25,
          width: cell.rect.width * 0.5,
          height: cell.rect.height * 0.5,
        });
      }
    }

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 7; c++) {
        const leftRect = rectGrid.get(`${r},${c}`);
        const rightRect = rectGrid.get(`${r},${c + 1}`);
        if (!leftRect || !rightRect) continue;
        const gapX = leftRect.x + leftRect.width;
        const gapW = rightRect.x - gapX;
        if (gapW > 1) {
          idleRegions.push({
            group: 'socket',
            x: gapX,
            y: leftRect.y + leftRect.height * 0.25,
            width: gapW,
            height: leftRect.height * 0.5,
          });
        }
      }
    }

    const idleSample = await sampleRegionsFromPng(page, framePng, idleRegions);
    expect(idleSample.dpr).toBe(2);
    expect(idleSample.means['socket']).toBeDefined();
    const idleSocketLab = rgbToLab(idleSample.means['socket']);
    const idleLabs: Record<TileKind, LabTuple> = {} as Record<TileKind, LabTuple>;

    let minIdleVsSocket = Infinity;
    for (const kind of TILE_KINDS) {
      const rgb = idleSample.means[kind];
      expect(rgb, `Idle board missing sampled pixels for kind "${kind}"`).toBeDefined();
      idleLabs[kind] = rgbToLab(rgb);
      const dE = deltaE76(idleLabs[kind], idleSocketLab);
      if (dE < minIdleVsSocket) minIdleVsSocket = dE;
    }

    const idlePairwise: Record<string, number> = {};
    let minIdlePairwise = Infinity;
    for (let i = 0; i < TILE_KINDS.length; i++) {
      for (let j = i + 1; j < TILE_KINDS.length; j++) {
        const a = TILE_KINDS[i];
        const b = TILE_KINDS[j];
        const dE = deltaE76(idleLabs[a], idleLabs[b]);
        idlePairwise[`${a}-${b}`] = Number(dE.toFixed(2));
        if (dE < minIdlePairwise) minIdlePairwise = dE;
      }
    }

    console.log(
      '[contrast:idle]',
      JSON.stringify({
        socketLab: formatLab(idleSocketLab),
        tileLabs: Object.fromEntries(TILE_KINDS.map((k) => [k, formatLab(idleLabs[k])])),
        vsSocket: Object.fromEntries(
          TILE_KINDS.map((k) => [k, Number(deltaE76(idleLabs[k], idleSocketLab).toFixed(2))]),
        ),
        minVsSocket: Number(minIdleVsSocket.toFixed(2)),
        pairwise: idlePairwise,
        minPairwise: Number(minIdlePairwise.toFixed(2)),
      }),
    );

    expect(minIdlePairwise, 'Idle pairwise DeltaE76 across all 5 paw types').toBeGreaterThanOrEqual(
      18.0,
    );
    expect(minIdleVsSocket, 'Idle paw vs socket DeltaE76').toBeGreaterThanOrEqual(22.0);

    // -----------------------------------------------------------------------
    // Check 2 — Pointer/Touch Tile Swap + Mid-Flip Reverse Coat Reveal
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
    expect(midFlipState.flippedCoords.length).toBeGreaterThan(0);

    const midFlipLayout = await assertPlayLayoutBounds(page, 'L1_RU_midFlip');
    expect(
      Math.abs(midFlipLayout.hudHeight - idleLayout.hudHeight),
      `#play-hud height jumped between idle (${idleLayout.hudHeight}) and mid-flip (${midFlipLayout.hudHeight})`,
    ).toBeLessThanOrEqual(1);

    const midFlipPng = await capturePng(page, '02_mid_flip.png');

    // Programmatic contrast check on 02_mid_flip.png (flipped tiles vs socket) & all 5 back textures
    const midFlipRegions: SampleRegion[] = [];
    const flippedGroups: string[] = [];
    for (let i = 0; i < midFlipState.flippedCoords.length; i++) {
      const coord = midFlipState.flippedCoords[i];
      const r = rectGrid.get(`${coord.row},${coord.col}`);
      expect(r, `Missing rect for flipped coord (${coord.row},${coord.col})`).toBeDefined();
      const group = `flip_${i}`;
      flippedGroups.push(group);
      midFlipRegions.push({
        group,
        x: r!.x + r!.width * 0.25,
        y: r!.y + r!.height * 0.25,
        width: r!.width * 0.5,
        height: r!.height * 0.5,
      });
    }

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 7; c++) {
        const nearFlip = midFlipState.flippedCoords.some(
          (fc) => Math.abs(fc.row - r) <= 1 && (Math.abs(fc.col - c) <= 1 || Math.abs(fc.col - (c + 1)) <= 1),
        );
        if (nearFlip) continue;
        const leftRect = rectGrid.get(`${r},${c}`);
        const rightRect = rectGrid.get(`${r},${c + 1}`);
        if (!leftRect || !rightRect) continue;
        const gapX = leftRect.x + leftRect.width;
        const gapW = rightRect.x - gapX;
        if (gapW > 1) {
          midFlipRegions.push({
            group: 'socket',
            x: gapX,
            y: leftRect.y + leftRect.height * 0.25,
            width: gapW,
            height: leftRect.height * 0.5,
          });
        }
      }
    }

    const midFlipSample = await sampleRegionsFromPng(page, midFlipPng, midFlipRegions);
    expect(midFlipSample.means['socket']).toBeDefined();
    const midFlipSocketLab = rgbToLab(midFlipSample.means['socket']);
    const flippedVsSocket: Record<string, number> = {};
    let minFlippedVsSocket = Infinity;
    for (let i = 0; i < flippedGroups.length; i++) {
      const group = flippedGroups[i];
      const coord = midFlipState.flippedCoords[i];
      const rgb = midFlipSample.means[group];
      expect(rgb, `Missing sampled pixels for ${group}`).toBeDefined();
      const dE = deltaE76(rgbToLab(rgb), midFlipSocketLab);
      flippedVsSocket[`(${coord.row},${coord.col})`] = Number(dE.toFixed(2));
      if (dE < minFlippedVsSocket) minFlippedVsSocket = dE;
    }
    expect(minFlippedVsSocket, 'Mid-flip tile interior vs socket DeltaE76').toBeGreaterThanOrEqual(
      18.0,
    );

    const backSwatchRgbs = await page.evaluate(() => window.__GAME_DEBUG__!.getBackSwatchRgbs());
    const backLabs: Record<TileKind, LabTuple> = {} as Record<TileKind, LabTuple>;
    let minBackVsSocket = Infinity;
    for (const kind of TILE_KINDS) {
      backLabs[kind] = rgbToLab(backSwatchRgbs[kind]);
      const dE = deltaE76(backLabs[kind], midFlipSocketLab);
      if (dE < minBackVsSocket) minBackVsSocket = dE;
    }

    const backPairwise: Record<string, number> = {};
    let minBackPairwise = Infinity;
    for (let i = 0; i < TILE_KINDS.length; i++) {
      for (let j = i + 1; j < TILE_KINDS.length; j++) {
        const a = TILE_KINDS[i];
        const b = TILE_KINDS[j];
        const dE = deltaE76(backLabs[a], backLabs[b]);
        backPairwise[`${a}-${b}`] = Number(dE.toFixed(2));
        if (dE < minBackPairwise) minBackPairwise = dE;
      }
    }

    console.log(
      '[contrast:midflip-and-backs]',
      JSON.stringify({
        midFlipSocketLab: formatLab(midFlipSocketLab),
        flippedVsSocket,
        minFlippedVsSocket: Number(minFlippedVsSocket.toFixed(2)),
        backLabs: Object.fromEntries(TILE_KINDS.map((k) => [k, formatLab(backLabs[k])])),
        backVsSocket: Object.fromEntries(
          TILE_KINDS.map((k) => [k, Number(deltaE76(backLabs[k], midFlipSocketLab).toFixed(2))]),
        ),
        minBackVsSocket: Number(minBackVsSocket.toFixed(2)),
        backPairwise,
        minBackPairwise: Number(minBackPairwise.toFixed(2)),
      }),
    );

    expect(minBackVsSocket, 'All 5 back textures vs socket DeltaE76').toBeGreaterThanOrEqual(18.0);
    expect(minBackPairwise, 'All 5 back textures pairwise DeltaE76').toBeGreaterThanOrEqual(18.0);

    await page.evaluate(() => window.__GAME_DEBUG__!.setFlipHold(false));
    await page.waitForFunction(
      () => window.__GAME_DEBUG__!.getFlipState().activeFlipCount === 0,
      null,
      { polling: 50, timeout: 30_000 },
    );
    await page.waitForTimeout(450);

    const afterFirstSwap = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot());
    expect(afterFirstSwap.level.score).toBeGreaterThan(0);
    expect(afterFirstSwap.level.movesLeft).toBe(initialMoves - 1);
    expect(afterFirstSwap.coins).toBeGreaterThan(0);

    // -----------------------------------------------------------------------
    // Check 3 — Cat Ability Activation, 3D Companion Power Cast VFX & Camera Impact
    // -----------------------------------------------------------------------
    let observedComboHudHeightDelta: number | null = null;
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
        { polling: 50, timeout: 30_000 },
      );
      const comboVisible = (await page.locator('[data-testid="hud-combo"]').count()) > 0;
      if (comboVisible) {
        const comboHudHeight = await page.evaluate(
          () => document.querySelector('#play-hud')!.getBoundingClientRect().height,
        );
        observedComboHudHeightDelta = Math.abs(comboHudHeight - idleLayout.hudHeight);
        expect(
          observedComboHudHeightDelta,
          `hud-combo changed #play-hud height by ${observedComboHudHeightDelta}px`,
        ).toBeLessThanOrEqual(1);
      }
      await page.waitForTimeout(420);
    }
    void observedComboHudHeightDelta;

    const beforeAbilitySnap = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot());
    expect(beforeAbilitySnap.level.status).toBe('playing');
    expect(beforeAbilitySnap.abilityCharges['cat_tabby']).toBeGreaterThanOrEqual(10);

    const abilityBtn = page.getByTestId('ability-btn-cat_tabby');
    await expect(abilityBtn).toBeEnabled();
    await abilityBtn.click();

    // Wait briefly for 3D companion cast animation, energy beam/trails & camera impact to kick in
    await page.waitForFunction(
      () => {
        const m = window.__GAME_DEBUG__!.getWebGLMetrics();
        return (
          m.activeCastType === 'clear_row' &&
          ((m.activeTrailCount ?? 0) > 0 || m.activeOrbs > 0)
        );
      },
      null,
      { polling: 20, timeout: 5_000 },
    );

    const duringCastMetrics = await page.evaluate(() =>
      window.__GAME_DEBUG__!.getWebGLMetrics(),
    );
    expect(duringCastMetrics.activeCastType).toBe('clear_row');
    expect(
      (duringCastMetrics.activeTrailCount ?? 0) + duringCastMetrics.activeOrbs,
    ).toBeGreaterThan(0);
    await capturePng(page, 'power_cast_vfx.png');

    await page.waitForFunction(
      (prevSeq) =>
        window.__GAME_DEBUG__!.getSnapshot().boardMutationSeq > prevSeq &&
        window.__GAME_DEBUG__!.getFlipState().activeFlipCount === 0 &&
        window.__GAME_DEBUG__!.getWebGLMetrics().isAnimating === false,
      beforeAbilitySnap.boardMutationSeq,
      { polling: 50, timeout: 30_000 },
    );
    // Allow camera impact spring (~350ms) and cast state (~950ms) to settle cleanly back to rest
    await page.waitForFunction(
      () => {
        const m = window.__GAME_DEBUG__!.getWebGLMetrics();
        return m.activeCastType === null && (m.cameraImpactIntensity ?? 0) === 0;
      },
      null,
      { polling: 40, timeout: 5_000 },
    );
    const settledCastMetrics = await page.evaluate(() =>
      window.__GAME_DEBUG__!.getWebGLMetrics(),
    );
    expect(settledCastMetrics.cameraImpactIntensity ?? 0).toBe(0);
    expect(settledCastMetrics.activeCastType).toBeNull();

    const afterAbilitySnap = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot());
    expect(afterAbilitySnap.level.score).toBeGreaterThan(beforeAbilitySnap.level.score);
    expect(afterAbilitySnap.level.movesLeft).toBe(beforeAbilitySnap.level.movesLeft);
    expect(afterAbilitySnap.abilityCharges['cat_tabby']).toBe(0);

    const afterAbilityLayout = await assertPlayLayoutBounds(page, 'L1_RU_afterAbility');
    expect(
      Math.abs(afterAbilityLayout.hudHeight - idleLayout.hudHeight),
      `#play-hud height changed at score=${afterAbilitySnap.level.score} (idle=${idleLayout.hudHeight}, afterAbility=${afterAbilityLayout.hudHeight})`,
    ).toBeLessThanOrEqual(1);

    // -----------------------------------------------------------------------
    // Check 4 — Simulated Yandex Ad -> Spin -> Spinning Roulette Wheel -> Reveal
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

    await page.waitForFunction(
      (expectedMin) => window.__GAME_DEBUG__!.getSnapshot().spins >= expectedMin,
      spinsBeforeAd + 1,
      { polling: 50, timeout: 8_000 },
    );

    const afterAdSnap = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot());
    expect(afterAdSnap.spins).toBe(spinsBeforeAd + 1);

    // Capture the cozy Gacha Capsule Machine 3D view first (roulette wheel hidden)
    await expect(page.getByTestId('gacha-machine-stage')).toBeVisible();
    await expect(page.getByTestId('roulette-wheel')).toBeHidden();
    await assertCanvasVisible(page, '[data-testid="gacha-3d-canvas-slot"]');
    await assertSecondaryStageActive(page, 'gacha');
    expect(await page.evaluate(() => window.__GAME_DEBUG__!.getWebGLMetrics().paused)).toBe(true);
    await page.evaluate(() => {
      const el =
        document.querySelector('#tab-gacha .tab-scroll-inner') ??
        document.querySelector('#tab-gacha');
      if (el) el.scrollTop = 0;
    });
    await waitForTabSettled(page, '#tab-gacha');
    await assertVisibleImagesLoaded(page, '#tab-gacha');
    await capturePng(page, '04a_gacha_machine.png');

    // Trigger a 3D Gacha Capsule pull via the machine lever and capture mid-reveal
    await page.getByTestId('gacha-lever-btn').click();
    await page.waitForFunction(
      () => {
        const m = window.__GAME_DEBUG__!.getGachaSceneMetrics();
        return m.isAnimating === true && (m.pullStage === 'wobble' || m.pullStage === 'open');
      },
      null,
      { polling: 30, timeout: 5_000 },
    );
    const machineAnimMetrics = await page.evaluate(() =>
      window.__GAME_DEBUG__!.getGachaSceneMetrics(),
    );
    expect(machineAnimMetrics.isAnimating).toBe(true);
    expect(machineAnimMetrics.drawCalls).toBeGreaterThan(0);
    await capturePng(page, '04b_gacha_capsule_reveal.png');

    await expect(page.getByTestId('gacha-results')).toBeVisible({ timeout: 10_000 });
    await page.waitForFunction(
      () => window.__GAME_DEBUG__!.getGachaSceneMetrics().isAnimating === false,
      null,
      { polling: 50, timeout: 5_000 },
    );

    // Grant 1 more spin quickly via fast-mode ad so the Roulette Wheel spin check still has a spin
    await page.evaluate(() => window.__GAME_DEBUG__!.setFastMode(true));
    const spinsBeforeWheelAd = await page.evaluate(
      () => window.__GAME_DEBUG__!.getSnapshot().spins,
    );
    await page.getByTestId('watch-ad-spin-btn').click();
    await page.waitForFunction(
      (expectedMin) => window.__GAME_DEBUG__!.getSnapshot().spins >= expectedMin,
      spinsBeforeWheelAd + 1,
      { polling: 50, timeout: 10_000 },
    );
    await expect(adOverlay).toBeHidden({ timeout: 5_000 });
    await page.evaluate(() => window.__GAME_DEBUG__!.setFastMode(false));

    // Switch to the real spinning Roulette Wheel mode for the spin check
    await page.getByTestId('gacha-mode-wheel').click();
    await expect(page.getByTestId('roulette-wheel')).toBeVisible();
    await expect(page.getByTestId('gacha-machine-stage')).toBeHidden();
    expect(
      await page.evaluate(() => window.__GAME_DEBUG__!.getSecondaryStageMetrics().isPaused),
    ).toBe(true);

    // Ensure all 45 unified roulette thumbnails are loaded before spinning
    await page.waitForFunction(
      () => window.__GAME_DEBUG__?.getRouletteState()?.imagesLoaded === true,
      null,
      { polling: 50, timeout: 10_000 },
    );
    const preSpinRoulette = await page.evaluate(() => window.__GAME_DEBUG__!.getRouletteState());
    expect(preSpinRoulette.imagesLoaded).toBe(true);

    const spinsBeforeWheelPull = await page.evaluate(
      () => window.__GAME_DEBUG__!.getSnapshot().spins,
    );

    // Keep fastMode=false during spin so we capture the spinning roulette wheel mid-animation!
    const pull1Btn = page.getByTestId('pull-1-btn');
    await expect(pull1Btn).toBeEnabled();
    await pull1Btn.click();

    const wheelLocator = page.getByTestId('roulette-wheel');
    await page.waitForFunction(
      () =>
        document.querySelector('[data-testid="roulette-wheel"]')?.getAttribute('data-spinning') ===
          'true' &&
        document.querySelectorAll('[data-testid="gacha-results"]').length === 0 &&
        Boolean(document.querySelector<HTMLButtonElement>('[data-testid="pull-1-btn"]')?.disabled),
      null,
      { polling: 30, timeout: 5_000 },
    );
    await capturePng(page, '04_gacha_roulette_spinning.png');

    // Wait for spin to settle naturally onto targetIndex
    await expect(wheelLocator).toHaveAttribute('data-spinning', 'false', { timeout: 10_000 });
    await expect(page.getByTestId('gacha-results')).toBeVisible();

    const rouletteState = await page.evaluate(() => window.__GAME_DEBUG__!.getRouletteState());
    expect(rouletteState.imagesLoaded).toBe(true);
    expect(rouletteState.isSpinning).toBe(false);
    expect(rouletteState.landedSliceIndex).toBe(rouletteState.targetIndex);

    const afterPullSnap = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot());
    expect(afterPullSnap.spins).toBe(spinsBeforeWheelPull - 1);
    expect(afterPullSnap.lastPulls).toHaveLength(1);

    await assertVisibleImagesLoaded(page, '#tab-gacha');
    await assertGachaLayout(page);
    await assertNoRawTranslationKeys(page);
    await page.getByTestId('gacha-results').scrollIntoViewIfNeeded();
    await capturePng(page, '05_gacha_reveal.png');

    await page.evaluate(() => window.__GAME_DEBUG__!.setFastMode(true));

    // -----------------------------------------------------------------------
    // Check 5 — Cat Home fresh-start check (RU)
    // -----------------------------------------------------------------------
    await page.getByTestId('nav-home').click();
    await expect(page.locator('#tab-home')).toBeVisible();
    await expect(page.getByTestId('cat-home-stage')).toBeVisible();
    await waitForTabSettled(page, '#tab-home');
    await assertCanvasVisible(page, '[data-testid="home-3d-canvas-slot"]');
    await assertSecondaryStageActive(page, 'home');
    await assertVisibleImagesLoaded(page, '#tab-home');
    await assertHomeLayout(page);
    await assertNoRawTranslationKeys(page);

    // -----------------------------------------------------------------------
    // Check 6 — 27-Cat Collection View + 3D Hero Stage + Filters + Portrait Verification (RU)
    // -----------------------------------------------------------------------
    await page.getByTestId('nav-collection').click();
    await expect(page.locator('#tab-collection')).toBeVisible();
    await expect(page.getByTestId('cat-card-cat_tabby')).toBeVisible();
    await expect(page.getByTestId('cat-card-cat_aurora')).toBeVisible();
    await expect(page.getByTestId('cat-card-cat_amethyst')).toBeVisible();
    await expect(page.locator('[data-testid^="cat-card-"]')).toHaveCount(27);
    await expect(page.locator('.cozy-tile-prog').first()).toBeVisible();
    await waitForTabSettled(page, '#tab-collection');

    await assertCanvasVisible(page, '[data-testid="collection-hero-3d-slot"]');
    await assertSecondaryStageActive(page, 'collection');
    const heroMetrics = await page.evaluate(() =>
      window.__GAME_DEBUG__!.getCollectionSceneMetrics(),
    );
    expect(heroMetrics.catId).toBe('cat_tabby');
    expect(heroMetrics.meshCount).toBeGreaterThan(0);

    // Drag horizontally on the 3D hero stage to orbit & tap to pet, then confirm vertical scroll still works
    const heroSlotBox = await page.getByTestId('collection-hero-3d-slot').boundingBox();
    expect(heroSlotBox).not.toBeNull();
    const hx = heroSlotBox!.x + heroSlotBox!.width * 0.5;
    const hy = heroSlotBox!.y + heroSlotBox!.height * 0.5;
    await page.mouse.move(hx, hy);
    await page.mouse.down();
    await page.mouse.move(hx + 60, hy, { steps: 6 });
    await page.mouse.up();
    await page.mouse.click(hx, hy);
    await page.waitForTimeout(100);

    const scrolledCollection = await page.evaluate(() => {
      const el = document.querySelector('#tab-collection .tab-scroll-inner');
      if (!el) return 0;
      el.scrollTop = 120;
      const actual = el.scrollTop;
      el.scrollTop = 0;
      return actual;
    });
    expect(scrolledCollection).toBeGreaterThan(0);

    await assertVisibleImagesLoaded(page, '#tab-collection');
    await assertCollectionLayout(page, 27);
    await assertNoRawTranslationKeys(page);
    await capturePng(page, '07_collection.png');

    // Test Owned / Locked / All filters
    await page.getByTestId('collection-filter-owned').click();
    const ownedCount = await page.locator('[data-testid^="cat-card-"]').count();
    expect(ownedCount).toBeGreaterThanOrEqual(1);
    expect(ownedCount).toBeLessThan(27);
    await assertCollectionLayout(page, 1);

    await page.getByTestId('collection-filter-locked').click();
    const lockedCount = await page.locator('[data-testid^="cat-card-"]').count();
    expect(ownedCount + lockedCount).toBe(27);
    await assertCollectionLayout(page, 1);

    await page.getByTestId('collection-filter-all').click();
    await expect(page.locator('[data-testid^="cat-card-"]')).toHaveCount(27);

    // -----------------------------------------------------------------------
    // Check 7 — Live Language Switcher (RU <-> EN) across all 4 tabs + 08_board_en.png
    // -----------------------------------------------------------------------
    const langToggle = page.getByTestId('lang-toggle');
    await langToggle.click();

    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('#top-header')).toContainText('Three Cats Gacha');
    await expect(page.getByTestId('nav-play')).toContainText('Play');
    await expect(page.getByTestId('nav-gacha')).toContainText('Gacha');
    await expect(page.getByTestId('nav-home')).toContainText('Cat Home');
    await expect(page.getByTestId('nav-collection')).toContainText('Collection');

    await assertCollectionLayout(page, 27);
    await assertNoRawTranslationKeys(page);

    await page.getByTestId('nav-home').click();
    await waitForTabSettled(page, '#tab-home');
    await assertSecondaryStageActive(page, 'home');
    await assertHomeLayout(page);
    await assertNoRawTranslationKeys(page);

    await page.getByTestId('nav-gacha').click();
    await waitForTabSettled(page, '#tab-gacha');
    await assertGachaLayout(page);
    await assertNoRawTranslationKeys(page);

    await page.getByTestId('nav-play').click();
    await expect(canvasLocator).toBeVisible();
    await waitForTabSettled(page, '#tab-play');
    await page.waitForFunction(
      () => {
        const m = window.__GAME_DEBUG__!.getWebGLMetrics();
        return !m.paused && m.drawCalls > 0 && m.width > 0;
      },
      null,
      { polling: 50, timeout: 10_000 },
    );
    const postReturnMetrics = await page.evaluate(() =>
      window.__GAME_DEBUG__!.getWebGLMetrics(),
    );
    expect(postReturnMetrics.drawCalls).toBeGreaterThan(0);
    expect(postReturnMetrics.width).toBeGreaterThan(0);
    expect(postReturnMetrics.paused).toBe(false);
    expect(postReturnMetrics.contextLost).toBe(false);
    expect(postReturnMetrics.companionCats).toBeGreaterThanOrEqual(1);
    const secondaryPausedOnPlay = await page.evaluate(() =>
      window.__GAME_DEBUG__!.getSecondaryStageMetrics(),
    );
    expect(secondaryPausedOnPlay.isPaused).toBe(true);
    expect(secondaryPausedOnPlay.contextLost).toBe(false);

    await assertPlayLayoutBounds(page, 'L1_EN');
    await expect(page.locator('#top-header')).toHaveClass(/is-hidden/);
    await expect(page.locator('#play-hud')).toContainText('Three Cats Gacha');
    await expect(page.getByTestId('play-level-badge')).toContainText('LEVEL 1');
    await assertNoRawTranslationKeys(page);
    await capturePng(page, '08_board_en.png');

    // Switch back EN -> RU via Play Menu Drawer (auto-close check)
    await openPlayMenu(page);
    await page.getByTestId('lang-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await page.getByTestId('play-menu-close-btn').click();
    await expect(page.getByTestId('play-menu-drawer')).toHaveCount(0);
    await expect(page.locator('#play-hud')).toContainText('Кото-Лапки');
    await expect(page.getByTestId('play-level-badge')).toContainText('УРОВЕНЬ 1');
    await expect(page.getByTestId('nav-play')).toContainText('Игра');
    await assertPlayLayoutBounds(page, 'L1_RU_return');
    await assertNoRawTranslationKeys(page);

    expect(pageErrors).toEqual([]);
    expect(failedResponses, `HTTP >=400 responses: ${failedResponses.join(', ')}`).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(webglWarnings).toEqual([]);
  });

  test('interactive Cat Home switches homes, places furniture/scratcher/toy, pets roaming cats, toggles residents, exchanges coins for spins, and reflects bonuses in Play HUD', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const failedResponses: string[] = [];

    page.on('pageerror', (err) => pageErrors.push(err.message || String(err)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('response', (res) => {
      if (res.status() >= 400) failedResponses.push(`${res.status()} ${res.url()}`);
    });

    await page.addInitScript(() => {
      window.localStorage.setItem(
        'threecatsgatcha.save.v2',
        JSON.stringify({
          version: 3,
          locale: 'ru',
          highestUnlockedLevel: 3,
          clearedLevelIds: [1, 2],
          spins: 1,
          coins: 150,
          pity: { sinceSR: 0, sinceSSR: 0, totalPulls: 0 },
          collection: {
            cat_tabby: { id: 'cat_tabby', count: 1, shards: 0, level: 2, unlockedVia: 'starter' },
            cat_mint: { id: 'cat_mint', count: 1, shards: 0, level: 1, unlockedVia: 'gacha' },
            cat_berry: { id: 'cat_berry', count: 1, shards: 0, level: 1, unlockedVia: 'gacha' },
            cat_honey: { id: 'cat_honey', count: 1, shards: 0, level: 1, unlockedVia: 'gacha' },
            cat_aurora: { id: 'cat_aurora', count: 1, shards: 0, level: 1, unlockedVia: 'gacha' },
          },
          pawProgress: {},
          equippedCatIds: ['cat_tabby', 'cat_aurora'],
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
          residentCatIds: ['cat_tabby', 'cat_mint', 'cat_berry'],
        }),
      );
    });

    await page.goto('/?fast=1', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__GAME_DEBUG__), null, {
      polling: 100,
      timeout: 25_000,
    });

    const initialMoves = await page.evaluate(
      () => window.__GAME_DEBUG__!.getSnapshot().level.maxMoves,
    );

    // Navigate to Cat Home
    await page.getByTestId('nav-home').click();
    await expect(page.getByTestId('cat-home-stage')).toBeVisible();
    await waitForTabSettled(page, '#tab-home');

    const initialSummaryText = await page.getByTestId('home-bonus-summary').innerText();

    // 1. Switch unlocked home to home_starlight_observatory
    await page.getByTestId('home-switch-btn-home_starlight_observatory').click();
    await expect
      .poll(() =>
        page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot().equippedHomeId),
      )
      .toBe('home_starlight_observatory');

    // 2. Place furniture, scratcher, and toy into room slots
    await page.getByTestId('home-slot-furn_left').click();
    await page.getByTestId('home-place-item-furn_royal_canopy').click();

    await page.getByTestId('home-slot-scratch_left').click();
    await page.getByTestId('home-place-item-scratch_celestial_castle').click();

    await page.getByTestId('home-slot-toy_center').click();
    await page.getByTestId('home-place-item-toy_laser_orb').click();

    // 3. Toggle resident cat_aurora into room
    await page.getByTestId('home-resident-btn-cat_aurora').click();
    await expect(page.getByTestId('home-room-cat-cat_aurora')).toBeVisible();

    const updatedSummaryText = await page.getByTestId('home-bonus-summary').innerText();
    expect(updatedSummaryText).not.toBe(initialSummaryText);

    await assertCanvasVisible(page, '[data-testid="home-3d-canvas-slot"]');
    await assertSecondaryStageActive(page, 'home');
    await page.waitForFunction(
      () => {
        const m = window.__GAME_DEBUG__!.getHomeSceneMetrics();
        return (
          m.roomId === 'home_starlight_observatory' &&
          m.slotActorCount >= 3 &&
          m.residentCatCount >= 4 &&
          m.drawCalls > 0
        );
      },
      null,
      { polling: 50, timeout: 10_000 },
    );
    const homeMetrics = await page.evaluate(() =>
      window.__GAME_DEBUG__!.getHomeSceneMetrics(),
    );
    expect(homeMetrics.slotActorCount).toBeGreaterThanOrEqual(3);
    expect(homeMetrics.residentCatCount).toBeGreaterThanOrEqual(4);
    expect(homeMetrics.roomId).toBe('home_starlight_observatory');
    expect(homeMetrics.cameraZoom).toBe(1);
    expect(homeMetrics.exteriorOpacity).toBe(0);
    expect(homeMetrics.blurStrength).toBe(0);

    // Reset Cat Home scroll to top before asserting layout & capturing furnished 3D stage
    await page.evaluate(() => {
      const el =
        document.querySelector('#tab-home .tab-scroll-inner') ??
        document.querySelector('#tab-home');
      if (el) el.scrollTop = 0;
    });
    await page.waitForTimeout(120);

    await assertVisibleImagesLoaded(page, '#tab-home');
    await assertHomeLayout(page);
    await assertNoRawTranslationKeys(page);

    await capturePng(page, '06_cat_home.png');

    // Verify seamless zoom-out onto the 3D exterior + Biome Map, circular edge blur mid-zoom, and overlay hiding
    await page.evaluate(() => window.__GAME_DEBUG__!.setHomeZoom(0.55));
    const midZoomMetrics = await page.evaluate(() => window.__GAME_DEBUG__!.getHomeSceneMetrics());
    expect(midZoomMetrics.blurStrength).toBeGreaterThan(0.2);
    expect(midZoomMetrics.exteriorOpacity).toBeGreaterThan(0.3);
    await expect(page.locator('[data-testid="home-stage-slots"]')).toHaveClass(/is-zoom-hidden/);
    await expect(page.getByTestId('home-return-map-btn')).toBeVisible();

    // Check zoomed-out 0.3 layout in RU: arcade-fab hidden and zoom-controls cleanly inside 390px without overlap
    await page.evaluate(() => window.__GAME_DEBUG__!.setHomeZoom(0.3));
    await expect(page.getByTestId('home-return-map-btn')).toBeVisible();
    await expect(page.getByTestId('home-open-arcade-btn')).toHaveClass(/is-zoom-hidden/);
    const zoom03Audit = await page.evaluate(() => {
      const zc = document.querySelector<HTMLElement>('[data-testid="home-zoom-controls"]')!.getBoundingClientRect();
      const hdr = document.querySelector<HTMLElement>('#top-header')!.getBoundingClientRect();
      return { vw: window.innerWidth, zc, hdr };
    });
    expect(zoom03Audit.zc.left).toBeGreaterThanOrEqual(0);
    expect(zoom03Audit.zc.right).toBeLessThanOrEqual(zoom03Audit.vw);
    expect(zoom03Audit.zc.top).toBeGreaterThanOrEqual(zoom03Audit.hdr.bottom - 2);
    await page.waitForTimeout(120);
    await capturePng(page, '16_home_zoomed_out.png');

    await page.evaluate(() => window.__GAME_DEBUG__!.setHomeZoom(0.0));
    const mapZoomMetrics = await page.evaluate(() => window.__GAME_DEBUG__!.getHomeSceneMetrics());
    expect(mapZoomMetrics.exteriorOpacity).toBe(1);

    await page.evaluate(() => window.__GAME_DEBUG__!.setHomeZoom(1.0));
    const restoredZoomMetrics = await page.evaluate(() => window.__GAME_DEBUG__!.getHomeSceneMetrics());
    expect(restoredZoomMetrics.blurStrength).toBe(0);
    expect(restoredZoomMetrics.exteriorOpacity).toBe(0);
    await expect(page.locator('[data-testid="home-stage-slots"]')).not.toHaveClass(/is-zoom-hidden/);
    await expect(page.getByTestId('home-open-arcade-btn')).not.toHaveClass(/is-zoom-hidden/);

    // 4. Test modular slot modal picker opens & closes cleanly
    await page.getByTestId('home-open-slot-modal-btn').click();
    await expect(page.getByTestId('home-slot-modal')).toBeVisible();
    await page.getByTestId('home-slot-modal-close').click();
    await expect(page.getByTestId('home-slot-modal')).toBeHidden();

    // 5. Pet a roaming cat -> floating heart & toast
    await page.getByTestId('home-room-cat-cat_aurora').click();
    await expect(page.locator('#toast-root .toast-banner')).toBeVisible();

    // Also verify Cat Home in EN mode
    await page.getByTestId('lang-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await assertHomeLayout(page);
    await assertNoRawTranslationKeys(page);
    await page.getByTestId('lang-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');

    // 5. Exchange Fish Coins for a Gacha spin (with live home gachaDiscountPct)
    await page.getByTestId('nav-gacha').click();
    const beforeCoinBuy = await page.evaluate(() => ({
      coins: window.__GAME_DEBUG__!.getSnapshot().coins,
      spins: window.__GAME_DEBUG__!.getSnapshot().spins,
      discount: window.__GAME_DEBUG__!.getSnapshot().homeBonuses.gachaDiscountPct,
    }));
    expect(beforeCoinBuy.discount).toBeGreaterThan(0);

    const buyBtn = page.getByTestId('buy-spin-coins-btn');
    await expect(buyBtn).toBeEnabled();
    await buyBtn.click();

    const afterCoinBuy = await page.evaluate(() => ({
      coins: window.__GAME_DEBUG__!.getSnapshot().coins,
      spins: window.__GAME_DEBUG__!.getSnapshot().spins,
    }));
    expect(afterCoinBuy.spins).toBe(beforeCoinBuy.spins + 1);
    expect(afterCoinBuy.coins).toBeLessThan(beforeCoinBuy.coins);

    // 6. Return to Play tab (2 equipped cats: cat_tabby & cat_aurora), restart level via Play Menu Drawer,
    //    and verify 2-cat staging + active home-bonus-badge inside drawer
    await page.getByTestId('nav-play').click();
    await waitForTabSettled(page, '#tab-play');
    await openPlayMenu(page);
    await page.getByTestId('restart-btn').click();
    await expect(page.getByTestId('play-menu-drawer')).toHaveCount(0);

    await page.waitForFunction(
      () => {
        const m = window.__GAME_DEBUG__!.getWebGLMetrics();
        return !m.paused && m.companionCats === 2 && m.drawCalls > 0;
      },
      null,
      { polling: 50, timeout: 10_000 },
    );

    const twoCatMetrics = await page.evaluate(() => window.__GAME_DEBUG__!.getWebGLMetrics());
    expect(twoCatMetrics.companionCats).toBe(2);
    await expect(page.locator('#ability-dock [data-testid^="ability-btn-"]')).toHaveCount(2);
    await expect(page.getByTestId('ability-btn-cat_tabby')).toBeVisible();
    await expect(page.getByTestId('ability-btn-cat_aurora')).toBeVisible();
    await expect(page.locator('#play-hud .play-menu-btn.has-home-bonus')).toBeVisible();

    const playSnap = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot());
    expect(playSnap.level.maxMoves).toBeGreaterThan(initialMoves);
    expect(playSnap.abilityCharges.cat_tabby).toBeGreaterThan(0);
    await assertPlayLayoutBounds(page, 'L1_RU_twoCats');
    await capturePng(page, 'two_cats_board.png');

    // Verify home-bonus-badge, currency links, and level-select interaction inside Play Menu Drawer
    await openPlayMenu(page);
    await expect(page.getByTestId('home-bonus-badge')).toBeVisible();
    await expect(page.getByTestId('menu-coins')).toBeVisible();
    await expect(page.getByTestId('menu-spins')).toBeVisible();
    await page.getByTestId('level-select').selectOption('2');
    await expect(page.getByTestId('play-menu-drawer')).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot().level.levelId),
      )
      .toBe(2);
    await assertPlayLayoutBounds(page, 'L2_RU_viaDrawer');

    expect(pageErrors).toEqual([]);
    expect(failedResponses).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Level 5 four-objective HUD with home-bonus-badge keeps 390px viewport overflow-free and board >= 200x200 in RU and EN', async ({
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
          version: 3,
          locale: 'ru',
          highestUnlockedLevel: 5,
          clearedLevelIds: [1, 2, 3, 4],
          spins: 2,
          coins: 80,
          pity: { sinceSR: 0, sinceSSR: 0, totalPulls: 0 },
          collection: {
            cat_tabby: { id: 'cat_tabby', count: 1, shards: 0, level: 1, unlockedVia: 'starter' },
          },
          pawProgress: {},
          equippedCatIds: ['cat_tabby'],
          currentLevelId: 5,
          unlockedHomes: {
            home_sunny_attic: { id: 'home_sunny_attic', tier: 1 },
          },
          equippedHomeId: 'home_sunny_attic',
          ownedHomeItems: {
            furn_wicker_basket: { id: 'furn_wicker_basket', tier: 1 },
          },
          placedItems: {
            furn_left: 'furn_wicker_basket',
          },
          residentCatIds: ['cat_tabby'],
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
          m.companionCats >= 1 &&
          m.width > 0 &&
          m.height > 0
        );
      },
      null,
      { polling: 100, timeout: 25_000 },
    );

    const snap = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot());
    expect(snap.level.levelId).toBe(5);
    const l5Metrics = await page.evaluate(() => window.__GAME_DEBUG__!.getWebGLMetrics());
    expect(l5Metrics.drawCalls).toBeGreaterThan(0);
    expect(l5Metrics.companionCats).toBe(1);
    await expect(page.locator('[data-testid="hud-objectives"] .objective-pill')).toHaveCount(4);
    await expect(page.locator('#play-hud .play-menu-btn.has-home-bonus')).toBeVisible();

    await assertVisibleImagesLoaded(page, '#play-hud');
    await assertVisibleImagesLoaded(page, '#ability-dock');
    await assertVisibleImagesLoaded(page, '#bottom-nav');
    await assertPlayLayoutBounds(page, 'L5_RU');
    await assertNoRawTranslationKeys(page);
    await capturePng(page, '12_level5_board.png');

    // Open Play Menu Drawer, confirm home-bonus-badge, and switch to EN -> re-verify Level 5 4-objective HUD
    await openPlayMenu(page);
    await expect(page.getByTestId('home-bonus-badge')).toBeVisible();
    await page.getByTestId('lang-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByTestId('home-bonus-badge')).toBeVisible();
    await page.getByTestId('play-menu-close-btn').click();
    await expect(page.getByTestId('play-menu-drawer')).toHaveCount(0);

    await assertPlayLayoutBounds(page, 'L5_EN');
    await assertNoRawTranslationKeys(page);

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
        await openPlayMenu(page);
        await page.getByTestId('shuffle-btn').click();
        await expect(page.getByTestId('play-menu-drawer')).toHaveCount(0);
        nextMove = await page.evaluate(() => window.__GAME_DEBUG__!.getFirstValidMove());
      }
      expect(nextMove, `Expected valid move at step ${move}`).not.toBeNull();

      await performTapTapSwap(page, nextMove![0], nextMove![1]);
      await page.waitForFunction(
        () =>
          window.__GAME_DEBUG__!.getWebGLMetrics().isAnimating === false &&
          window.__GAME_DEBUG__!.getFlipState().activeFlipCount === 0,
        null,
        { polling: 40, timeout: 30_000 },
      );
      await page.waitForTimeout(120);
    }

    const endSnap = await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot());
    expect(endSnap.level.status).not.toBe('playing');

    const resultModal = page.getByTestId('level-result-modal');
    await expect(resultModal).toBeVisible();

    await assertVisibleImagesLoaded(page, '[data-testid="level-result-modal"]');
    await assertLevelResultModalLayout(page);
    await capturePng(page, '09_level_result.png');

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

  test('opens Play Menu Drawer for hint, level-select, menu-coins/menu-spins navigation, How-to-Play guide modal, sound toggle, and Cat Lore codex with interactive paw flip', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message || String(err)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/?seed=42&fast=1&fresh=1', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__GAME_DEBUG__), null, {
      polling: 100,
      timeout: 25_000,
    });

    // Trigger manual 3D hint via Play Menu Drawer & confirm drawer auto-closes
    await openPlayMenu(page);
    await page.getByTestId('hint-btn').click();
    await expect(page.getByTestId('play-menu-drawer')).toHaveCount(0);

    // Navigate via menu-coins -> Cat Home and menu-spins -> Gacha, confirming drawer auto-closes
    await openPlayMenu(page);
    await page.getByTestId('menu-coins').click();
    await expect(page.getByTestId('play-menu-drawer')).toHaveCount(0);
    await expect(page.locator('#tab-home')).toBeVisible();

    await page.getByTestId('nav-play').click();
    await waitForTabSettled(page, '#tab-play');
    await openPlayMenu(page);
    await page.getByTestId('menu-spins').click();
    await expect(page.getByTestId('play-menu-drawer')).toHaveCount(0);
    await expect(page.locator('#tab-gacha')).toBeVisible();

    await page.getByTestId('nav-play').click();
    await waitForTabSettled(page, '#tab-play');

    // Open How-to-Play Guide modal from Play Menu Drawer & toggle sound
    await openPlayMenu(page);
    await page.getByTestId('help-btn').click();
    await expect(page.getByTestId('play-menu-drawer')).toHaveCount(0);
    const helpModal = page.getByTestId('help-modal');
    await expect(helpModal).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await assertNoRawTranslationKeys(page);
    await capturePng(page, '10_help_modal.png');

    const soundBtn = page.getByTestId('help-sound-toggle');
    await expect(soundBtn).toContainText('Звук вкл.');
    await soundBtn.click();
    await expect(soundBtn).toContainText('Звук выкл.');
    await soundBtn.click();
    await expect(soundBtn).toContainText('Звук вкл.');

    await page.getByTestId('help-close-btn').click();
    await expect(helpModal).toBeHidden();

    // Open Collection -> Cat Lore Codex modal & flip double-sided paw
    await page.getByTestId('nav-collection').click();
    await page.getByTestId('cat-lore-chip-cat_tabby').click();
    const loreModal = page.getByTestId('cat-detail-modal');
    await expect(loreModal).toBeVisible();
    await assertVisibleImagesLoaded(page, '[data-testid="cat-detail-modal"]');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await assertNoRawTranslationKeys(page);

    const sideLabel = page.getByTestId('lore-paw-side-label');
    await expect(sideLabel).toHaveText('Подушечки');
    await page.getByTestId('lore-paw-flip-btn').click();
    await expect(sideLabel).toHaveText('Спинка окраса');
    await capturePng(page, '11_cat_lore_modal.png');

    await page.getByTestId('cat-detail-close-btn').click();
    await expect(loreModal).toBeHidden();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('renders 3D Biome Map, executes Darkest Dungeon Biome Boss Battle skill turn, and showcases 3D Arcade Box Carousel with shared 3 lives and zero 404s', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const failedResponses: string[] = [];
    const webglWarnings: string[] = [];

    page.on('pageerror', (err) => pageErrors.push(err.message || String(err)));
    page.on('console', (msg) => {
      const text = msg.text();
      if (/too many active webgl contexts|webglcontextlost/i.test(text)) {
        webglWarnings.push(`[${msg.type()}] ${text}`);
      }
      if (msg.type() === 'error') {
        const loc = msg.location()?.url;
        consoleErrors.push(loc ? `${text} (${loc})` : text);
      }
    });
    page.on('response', (res) => {
      if (res.status() >= 400) {
        failedResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto('/?seed=42&fast=1&fresh=1&unlockArcade=1&unlockBiomes=1', {
      waitUntil: 'domcontentloaded',
    });
    await page.waitForFunction(() => Boolean(window.__GAME_DEBUG__), null, {
      polling: 100,
      timeout: 25_000,
    });

    // 1. Open 3D Biome Map from Play HUD badge
    await page.getByTestId('play-level-badge').click();
    const mapModal = page.getByTestId('level-map-modal');
    await expect(mapModal).toBeVisible();
    await assertCanvasVisible(page, '[data-testid="map-3d-stage-host"]');
    await assertSecondaryStageActive(page, 'map');
    expect((await page.evaluate(() => window.__GAME_DEBUG__!.getMusicStatus())).currentSlot).toBe('map');
    await assertNoRawTranslationKeys(page);
    await page.waitForTimeout(120);
    await capturePng(page, '15_3d_biome_map.png');

    // Jump to Biome 2 and then launch Biome 1 Boss Battle from map
    await page.getByTestId('map-biome-pill-2').click();
    await page.getByTestId('map-boss-btn-1').click();
    await expect(mapModal).toBeHidden();

    // 2. Darkest Dungeon Biome Boss Battle + BattleScene3D
    const battleModal = page.getByTestId('battle-modal');
    await expect(battleModal).toBeVisible();
    await assertCanvasVisible(page, '[data-testid="battle-stage-host"]');
    await assertSecondaryStageActive(page, 'battle');
    expect((await page.evaluate(() => window.__GAME_DEBUG__!.getMusicStatus())).currentSlot).toBe('battle_1');
    await expect(page.locator('[data-testid^="battle-actor-"]')).toHaveCount(4);

    // Execute a player skill turn against the first valid enemy target
    const firstSkillBtn = page.locator('[data-testid^="battle-skill-"]:not([disabled])').first();
    await expect(firstSkillBtn).toBeVisible();
    await firstSkillBtn.click();
    const validTarget = page.locator('.battle-actor-card.is-valid-target').first();
    if ((await validTarget.count()) > 0) {
      await validTarget.click();
    } else {
      await firstSkillBtn.click();
    }
    await page.waitForTimeout(300);
    await capturePng(page, '13_boss_battle.png');

    await page.getByTestId('battle-retreat-btn').click();
    await expect(battleModal).toBeHidden();

    // 3. Navigate to Cat Home -> open MeowStation 1 3D Game Box Carousel
    await page.getByTestId('nav-home').click();
    await waitForTabSettled(page, '#tab-home');
    await assertSecondaryStageActive(page, 'home');

    await page.getByTestId('home-open-arcade-btn').click();
    const arcadeModal = page.getByTestId('arcade-console-modal');
    await expect(arcadeModal).toBeVisible();
    await assertCanvasVisible(page, '[data-testid="arcade-carousel-host"]');
    await assertSecondaryStageActive(page, 'arcade_carousel');

    await expect(page.getByTestId('arcade-lives')).toContainText('3/3');
    const carouselMetrics = await page.evaluate(() =>
      window.__GAME_DEBUG__!.getCarouselMetrics(),
    );
    expect(carouselMetrics).not.toBeNull();
    expect(carouselMetrics!.itemCount).toBe(6);
    expect(carouselMetrics!.unlockedCount).toBe(6);

    await page.getByTestId('arcade-carousel-next').click();
    const afterStepMetrics = await page.evaluate(() =>
      window.__GAME_DEBUG__!.getCarouselMetrics(),
    );
    expect(afterStepMetrics!.selectedIndex).toBe(1);
    await capturePng(page, '14_arcade_carousel.png');

    // Launch selected minigame -> music pauses & lives deduct cleanly, then close cleanly
    await page.getByTestId('arcade-play-selected').click();
    await expect(page.getByTestId('arcade-game-modal')).toBeVisible();
    expect((await page.evaluate(() => window.__GAME_DEBUG__!.getSnapshot())).arcadeLives).toBe(2);

    await page.getByTestId('arcade-back-discs-btn').click();
    await expect(page.getByTestId('arcade-console-modal')).toBeVisible();
    await page.getByTestId('arcade-close-btn').click();
    await expect(page.getByTestId('arcade-console-modal')).toBeHidden();

    await assertSecondaryStageActive(page, 'home');
    expect((await page.evaluate(() => window.__GAME_DEBUG__!.getMusicStatus())).currentSlot).toBe('home');

    expect(pageErrors).toEqual([]);
    expect(failedResponses, `HTTP >=400 responses: ${failedResponses.join(', ')}`).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(webglWarnings).toEqual([]);
  });
});
