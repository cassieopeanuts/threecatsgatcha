import { getCatAssets } from '../assets/catAssets.ts';
import { DISC_THUMB_URL, HOME_BG_URLS, HOME_ITEM_URLS } from '../assets/homeAssets.ts';
import { GAME_CONFIG } from '../config.ts';
import { createRng } from '../core/rng.ts';
import type {
  CatalogItemKind,
  Rarity,
  RouletteSlice,
  UnifiedCatalogItem,
  WheelSpinResult,
} from '../core/types.ts';
import { UNIFIED_ROULETTE_POOL } from '../gacha/catalog.ts';
import {
  buildRouletteSlices,
  computeWheelSpinTargetDeg,
  getSliceIndexAtWheelAngle,
} from '../gacha/roller.ts';
import { t, type Locale, type TranslationKey } from '../i18n/index.ts';

export interface RouletteDebugState {
  isSpinning: boolean;
  currentDeg: number;
  targetDeg: number;
  sliceCount: number;
  targetIndex: number;
  landedSliceIndex: number;
  imagesLoaded: boolean;
}

export interface RouletteWheelOptions {
  locale: Locale;
  fastMode?: boolean;
  onSpinSettled?: (spin: WheelSpinResult) => void;
  onSliceTick?: () => void;
}

const RARITY_SLICE_FILLS: Record<Rarity, [string, string]> = {
  common: ['#fff6ea', '#ffe7cf'],
  rare: ['#e8f4ff', '#cbe4ff'],
  sr: ['#f4e8ff', '#dfc2ff'],
  ssr: ['#fff6cc', '#ffd966'],
};

const RARITY_RING_COLORS: Record<Rarity, string> = {
  common: '#b39589',
  rare: '#3c8ef0',
  sr: '#954ce8',
  ssr: '#f5a623',
};

const KIND_BADGE_COLORS: Record<CatalogItemKind, string> = {
  cat: '#ff6b93',
  furniture: '#f5a623',
  scratcher: '#1cb88a',
  toy: '#2d7be8',
  home: '#8a44e8',
  disc: '#ff5ca1',
};

const KIND_KEYS: Record<CatalogItemKind, TranslationKey> = {
  cat: 'gacha.itemType.cat',
  furniture: 'gacha.itemType.furniture',
  scratcher: 'gacha.itemType.scratcher',
  toy: 'gacha.itemType.toy',
  home: 'gacha.itemType.home',
  disc: 'gacha.itemType.disc',
};

const RARITY_SHORT: Record<Rarity, string> = {
  common: 'C',
  rare: 'R',
  sr: 'SR',
  ssr: 'SSR',
};

function getItemImageUrl(item: UnifiedCatalogItem): string {
  if (item.kind === 'cat') {
    return getCatAssets(item.cat).characterUrl;
  }
  if (item.kind === 'home') {
    return HOME_BG_URLS[item.id] ?? '';
  }
  if (item.kind === 'disc') {
    return DISC_THUMB_URL;
  }
  return HOME_ITEM_URLS[item.id] ?? '';
}

function getItemDisplayName(item: UnifiedCatalogItem, locale: Locale): string {
  if (item.kind === 'cat') {
    return t(locale, item.cat.nameKey);
  }
  if (item.kind === 'home') {
    return t(locale, item.home.nameKey);
  }
  if (item.kind === 'disc') {
    return locale === 'ru' ? item.discTitleRu : item.discTitleEn;
  }
  return t(locale, item.furnishing.nameKey);
}

function createIdlePreviewSlices(): RouletteSlice[] {
  const featuredStarter =
    UNIFIED_ROULETTE_POOL.find((item) => item.id === 'cat_aurora') ??
    UNIFIED_ROULETTE_POOL[0];
  const preview = buildRouletteSlices(
    featuredStarter,
    UNIFIED_ROULETTE_POOL,
    createRng(2026),
    GAME_CONFIG.gacha.rouletteSliceCount,
  );
  return preview.slices;
}

export class RouletteWheel {
  private readonly host: HTMLElement;
  private readonly rootEl: HTMLDivElement;
  private readonly canvasEl: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly indicatorEl: HTMLDivElement;
  private readonly pointerEl: HTMLDivElement;
  private readonly onSpinSettled?: (spin: WheelSpinResult) => void;
  private readonly onSliceTick?: () => void;
  private lastTickSliceIndex = -1;

  private readonly imageCache = new Map<string, HTMLImageElement>();
  private locale: Locale;
  private fastMode: boolean;

  private slices: RouletteSlice[];
  private currentDeg = 0;
  private startDeg = 0;
  private targetDeg = 0;
  private targetIndex = 0;
  private spinning = false;
  private activeSpin: WheelSpinResult | null = null;
  private lastSettledSpin: WheelSpinResult | null = null;
  private spinStartMs = 0;
  private spinDurationMs = 2400;
  private rafId: number | null = null;
  private destroyed = false;

  private readonly cssSize = 286;

  constructor(host: HTMLElement, options: RouletteWheelOptions) {
    this.host = host;
    this.locale = options.locale;
    this.fastMode = Boolean(options.fastMode);
    this.onSpinSettled = options.onSpinSettled;
    this.onSliceTick = options.onSliceTick;
    this.slices = createIdlePreviewSlices();

    this.rootEl = document.createElement('div');
    this.rootEl.className = 'roulette-wheel-card panel-card';
    this.rootEl.setAttribute('data-testid', 'roulette-wheel');
    this.rootEl.setAttribute('data-spinning', 'false');

    const stageEl = document.createElement('div');
    stageEl.className = 'roulette-stage';

    const pointerEl = document.createElement('div');
    pointerEl.className = 'roulette-pointer';
    pointerEl.setAttribute('aria-hidden', 'true');
    this.pointerEl = pointerEl;

    this.canvasEl = document.createElement('canvas');
    this.canvasEl.className = 'roulette-canvas';
    this.canvasEl.width = this.cssSize * 2;
    this.canvasEl.height = this.cssSize * 2;
    this.canvasEl.style.width = `${this.cssSize}px`;
    this.canvasEl.style.height = `${this.cssSize}px`;

    const ctx = this.canvasEl.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to create 2D context for RouletteWheel');
    }
    this.ctx = ctx;

    this.indicatorEl = document.createElement('div');
    this.indicatorEl.className = 'roulette-spin-indicator';
    this.indicatorEl.setAttribute('data-testid', 'roulette-spin-indicator');

    const slot3DEl = document.createElement('div');
    slot3DEl.className = 'roulette-3d-canvas-slot';
    slot3DEl.setAttribute('data-testid', 'roulette-3d-canvas-slot');

    stageEl.appendChild(slot3DEl);
    stageEl.appendChild(pointerEl);
    stageEl.appendChild(this.canvasEl);
    this.rootEl.appendChild(stageEl);
    this.rootEl.appendChild(this.indicatorEl);

    this.host.innerHTML = '';
    this.host.appendChild(this.rootEl);

    this.preloadItemImages(UNIFIED_ROULETTE_POOL);
    this.preloadSliceImages(this.slices);
    this.updateIndicator();
    this.draw();
  }

  public getCanvas(): HTMLCanvasElement {
    return this.canvasEl;
  }

  public get3DSlotElement(): HTMLElement | null {
    return this.rootEl.querySelector<HTMLElement>('[data-testid="roulette-3d-canvas-slot"]');
  }

  public setLocale(locale: Locale): void {
    if (this.locale === locale) return;
    this.locale = locale;
    this.updateIndicator();
  }

  public setFastMode(enabled: boolean): void {
    this.fastMode = enabled;
  }

  public isSpinning(): boolean {
    return this.spinning;
  }

  public areAllThumbnailsReady(): boolean {
    for (const item of UNIFIED_ROULETTE_POOL) {
      const url = getItemImageUrl(item);
      if (!url) continue;
      const img = this.imageCache.get(url);
      if (!img || !img.complete || img.naturalWidth <= 0) {
        return false;
      }
    }
    return true;
  }

  public getState(): RouletteDebugState {
    const sliceCount = GAME_CONFIG.gacha.rouletteSliceCount;
    return {
      isSpinning: this.spinning,
      currentDeg: this.currentDeg,
      targetDeg: this.targetDeg,
      sliceCount,
      targetIndex: this.targetIndex,
      landedSliceIndex: getSliceIndexAtWheelAngle(this.currentDeg, sliceCount),
      imagesLoaded: this.areAllThumbnailsReady(),
    };
  }

  public showIdle(): void {
    if (this.spinning) {
      this.cancelRaf();
      this.spinning = false;
      this.rootEl.setAttribute('data-spinning', 'false');
    }
    this.activeSpin = null;
    this.lastSettledSpin = null;
    this.slices = createIdlePreviewSlices();
    this.currentDeg = 0;
    this.startDeg = 0;
    this.targetDeg = 0;
    this.targetIndex = 0;
    this.preloadSliceImages(this.slices);
    this.updateIndicator();
    this.draw();
  }

  public spinTo(spin: WheelSpinResult): void {
    if (this.destroyed) return;
    this.cancelRaf();

    this.slices = spin.slices;
    this.targetIndex = spin.targetIndex;
    this.activeSpin = spin;
    this.lastSettledSpin = null;

    const sliceCount = GAME_CONFIG.gacha.rouletteSliceCount;
    this.startDeg = this.currentDeg;
    this.targetDeg = computeWheelSpinTargetDeg(
      this.startDeg,
      spin.targetIndex,
      sliceCount,
      this.fastMode ? 2 : 5,
    );
    this.spinDurationMs = this.fastMode ? 280 : 2400;
    this.spinStartMs = performance.now();
    this.spinning = true;
    this.lastTickSliceIndex = getSliceIndexAtWheelAngle(this.currentDeg, sliceCount);

    this.rootEl.setAttribute('data-spinning', 'true');
    this.preloadSliceImages(this.slices);
    this.updateIndicator();
    this.draw();

    const tick = (now: number): void => {
      if (this.destroyed || !this.spinning) return;
      const elapsed = Math.max(0, now - this.spinStartMs);
      const tNorm =
        this.spinDurationMs > 0 ? Math.min(1, elapsed / this.spinDurationMs) : 1;
      // Quintic ease-out: 1 - (1 - t)^5
      const eased = 1 - Math.pow(1 - tNorm, 5);
      this.currentDeg =
        this.startDeg + (this.targetDeg - this.startDeg) * eased;

      const sliceIdx = getSliceIndexAtWheelAngle(this.currentDeg, sliceCount);
      if (sliceIdx !== this.lastTickSliceIndex) {
        this.lastTickSliceIndex = sliceIdx;
        this.pointerEl.classList.remove('is-ticking');
        void this.pointerEl.offsetWidth;
        this.pointerEl.classList.add('is-ticking');
        this.onSliceTick?.();
      }

      this.draw();

      if (tNorm >= 1) {
        this.finishSpin();
        return;
      }
      this.rafId = window.requestAnimationFrame(tick);
    };

    this.rafId = window.requestAnimationFrame(tick);
  }

  public settleImmediate(): void {
    if (!this.spinning) return;
    this.cancelRaf();
    this.currentDeg = this.targetDeg;
    this.finishSpin();
  }

  public destroy(): void {
    this.destroyed = true;
    this.cancelRaf();
  }

  private cancelRaf(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private finishSpin(): void {
    this.currentDeg = this.targetDeg;
    this.spinning = false;
    const settled = this.activeSpin;
    this.activeSpin = null;
    this.lastSettledSpin = settled;
    this.rootEl.setAttribute('data-spinning', 'false');
    this.updateIndicator();
    this.draw();
    if (settled && this.onSpinSettled) {
      this.onSpinSettled(settled);
    }
  }

  private updateIndicator(): void {
    if (this.spinning) {
      this.indicatorEl.className = 'roulette-spin-indicator is-spinning';
      this.indicatorEl.textContent = t(this.locale, 'gacha.spinning');
      return;
    }
    if (this.lastSettledSpin) {
      const item = this.lastSettledSpin.featuredEntry.item;
      const itemName = getItemDisplayName(item, this.locale);
      const kindLabel = t(this.locale, KIND_KEYS[item.kind]);
      this.indicatorEl.className = `roulette-spin-indicator is-landed is-${item.rarity}`;
      this.indicatorEl.textContent = `${RARITY_SHORT[item.rarity]} · ${kindLabel}: ${itemName}`;
      return;
    }
    this.indicatorEl.className = 'roulette-spin-indicator';
    this.indicatorEl.textContent = t(this.locale, 'gacha.spinWheel');
  }

  private preloadItemImages(items: readonly UnifiedCatalogItem[]): void {
    let redrawScheduled = false;
    for (const item of items) {
      const url = getItemImageUrl(item);
      if (!url || this.imageCache.has(url)) continue;
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (!this.destroyed && !redrawScheduled) {
          redrawScheduled = true;
          window.requestAnimationFrame(() => {
            redrawScheduled = false;
            if (!this.destroyed) {
              this.draw();
            }
          });
        }
      };
      img.src = url;
      this.imageCache.set(url, img);
    }
  }

  private preloadSliceImages(slices: readonly RouletteSlice[]): void {
    this.preloadItemImages(slices.map((s) => s.item));
  }

  private draw(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetPx = Math.round(this.cssSize * dpr);
    if (this.canvasEl.width !== targetPx || this.canvasEl.height !== targetPx) {
      this.canvasEl.width = targetPx;
      this.canvasEl.height = targetPx;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const size = this.cssSize;
    const cx = size / 2;
    const cy = size / 2;
    const outerRimR = size / 2 - 4;
    const wheelR = outerRimR - 11;

    ctx.clearRect(0, 0, size, size);

    // Outer cel-shaded golden bezel
    const bezelGrad = ctx.createLinearGradient(0, 0, 0, size);
    bezelGrad.addColorStop(0, '#ffe478');
    bezelGrad.addColorStop(0.5, '#f7ba32');
    bezelGrad.addColorStop(1, '#d98c16');
    ctx.beginPath();
    ctx.arc(cx, cy, outerRimR, 0, Math.PI * 2);
    ctx.fillStyle = bezelGrad;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#3a2541';
    ctx.stroke();

    // Inner wheel background disc
    ctx.beginPath();
    ctx.arc(cx, cy, wheelR, 0, Math.PI * 2);
    ctx.fillStyle = '#fff9f2';
    ctx.fill();

    const sliceCount = this.slices.length || GAME_CONFIG.gacha.rouletteSliceCount;
    const sliceDeg = 360 / sliceCount;
    const halfSliceRad = ((sliceDeg / 2) * Math.PI) / 180;

    // Draw slices according to exact angle contract:
    // canvasCenterRad = -Math.PI / 2 + ((wheelAngleDeg + i * sliceDeg) * Math.PI) / 180
    for (let i = 0; i < sliceCount; i++) {
      const slice = this.slices[i];
      const canvasCenterRad =
        -Math.PI / 2 + ((this.currentDeg + i * sliceDeg) * Math.PI) / 180;
      const startRad = canvasCenterRad - halfSliceRad;
      const endRad = canvasCenterRad + halfSliceRad;

      const [lightColor, deepColor] = RARITY_SLICE_FILLS[slice.rarity];
      const sliceGrad = ctx.createRadialGradient(
        cx,
        cy,
        24,
        cx,
        cy,
        wheelR,
      );
      sliceGrad.addColorStop(0, '#ffffff');
      sliceGrad.addColorStop(0.35, lightColor);
      sliceGrad.addColorStop(1, i % 2 === 0 ? lightColor : deepColor);

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, wheelR, startRad, endRad);
      ctx.closePath();
      ctx.fillStyle = sliceGrad;
      ctx.fill();

      // Subtle rarity outer band inside the slice
      ctx.beginPath();
      ctx.arc(cx, cy, wheelR - 3, startRad, endRad);
      ctx.strokeStyle = RARITY_RING_COLORS[slice.rarity];
      ctx.lineWidth = 4;
      ctx.stroke();

      // Crisp dark ink slice divider
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(
        cx + Math.cos(startRad) * wheelR,
        cy + Math.sin(startRad) * wheelR,
      );
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#3a2541';
      ctx.stroke();

      // Draw miniature thumbnail and category dot along the slice bisector
      const thumbDist = wheelR * 0.66;
      const thumbX = cx + Math.cos(canvasCenterRad) * thumbDist;
      const thumbY = cy + Math.sin(canvasCenterRad) * thumbDist;
      const thumbSize = slice.item.kind === 'home' ? 28 : 32;

      ctx.save();
      ctx.translate(thumbX, thumbY);
      ctx.rotate(canvasCenterRad + Math.PI / 2);

      // Clip thumbnail into a clean rounded medallion
      ctx.beginPath();
      ctx.arc(0, 0, thumbSize * 0.52, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.fill();
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = KIND_BADGE_COLORS[slice.item.kind];
      ctx.stroke();

      const url = getItemImageUrl(slice.item);
      const cachedImg = url ? this.imageCache.get(url) : undefined;
      if (cachedImg && cachedImg.complete && cachedImg.naturalWidth > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, thumbSize * 0.48, 0, Math.PI * 2);
        ctx.clip();
        if (slice.item.kind === 'home') {
          ctx.drawImage(
            cachedImg,
            -thumbSize * 0.56,
            -thumbSize * 0.48,
            thumbSize * 1.12,
            thumbSize * 0.96,
          );
        } else {
          const aspect = cachedImg.naturalWidth / cachedImg.naturalHeight;
          const drawH = thumbSize * 0.92;
          const drawW = drawH * aspect;
          ctx.drawImage(cachedImg, -drawW / 2, -drawH / 2, drawW, drawH);
        }
        ctx.restore();
      } else {
        ctx.fillStyle = KIND_BADGE_COLORS[slice.item.kind];
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(RARITY_SHORT[slice.rarity], 0, 0);
      }

      // Tiny category badge pip near outer rim
      ctx.beginPath();
      ctx.arc(0, -thumbSize * 0.64, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = KIND_BADGE_COLORS[slice.item.kind];
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#3a2541';
      ctx.stroke();

      ctx.restore();
    }

    // Outer wheel border circle
    ctx.beginPath();
    ctx.arc(cx, cy, wheelR, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#3a2541';
    ctx.stroke();

    // Rim pegs aligned to slice boundaries
    for (let i = 0; i < sliceCount; i++) {
      const pegAngle =
        -Math.PI / 2 +
        ((this.currentDeg + (i + 0.5) * sliceDeg) * Math.PI) / 180;
      const pegR = outerRimR - 5.5;
      const px = cx + Math.cos(pegAngle) * pegR;
      const py = cy + Math.sin(pegAngle) * pegR;
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#ffebf2';
      ctx.fill();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = '#3a2541';
      ctx.stroke();
    }

    // Glowing center spin hub
    const hubGlow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 34);
    hubGlow.addColorStop(0, 'rgba(255, 226, 112, 0.72)');
    hubGlow.addColorStop(1, 'rgba(255, 226, 112, 0)');
    ctx.beginPath();
    ctx.arc(cx, cy, 34, 0, Math.PI * 2);
    ctx.fillStyle = hubGlow;
    ctx.fill();

    const hubGrad = ctx.createLinearGradient(cx, cy - 22, cx, cy + 22);
    hubGrad.addColorStop(0, '#ff9bb9');
    hubGrad.addColorStop(1, '#e6456b');
    ctx.beginPath();
    ctx.arc(cx, cy, 22, 0, Math.PI * 2);
    ctx.fillStyle = hubGrad;
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#3a2541';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffe58f';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', cx, cy + 1);

    ctx.restore();
  }
}
