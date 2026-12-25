import * as THREE from 'three';
import { PAW_ASSET_URLS } from '../assets/catAssets.ts';
import type { TileKind } from '../core/types.ts';

const TEXTURE_SIZE = 512;
const BUMP_SIZE = 256;
const SHADOW_SIZE = 128;
const EDGE_BLEED_PASSES = 6;

const TILE_KINDS: readonly TileKind[] = ['sun', 'mint', 'berry', 'sky', 'plum'];

interface PlaceholderPalette {
  base: string;
  accent: string;
  pad: string;
  rgb: [number, number, number];
}

const PLACEHOLDER_PALETTES: Record<TileKind, PlaceholderPalette> = {
  sun: { base: '#fff3dc', accent: '#e59f47', pad: '#e86f60', rgb: [232, 185, 118] },
  mint: { base: '#f7dec0', accent: '#df823b', pad: '#f4a285', rgb: [223, 146, 84] },
  berry: { base: '#e5e2e6', accent: '#98949e', pad: '#f08aa8', rgb: [164, 158, 168] },
  sky: { base: '#f7f8fc', accent: '#353b4a', pad: '#f094b4', rgb: [188, 198, 224] },
  plum: { base: '#f5dec2', accent: '#9f6a3c', pad: '#9d71e8', rgb: [176, 132, 196] },
};

export interface PawTextureBank {
  front: Record<TileKind, THREE.CanvasTexture>;
  back: Record<TileKind, THREE.CanvasTexture>;
  bumpMap: THREE.CanvasTexture;
  shadowTexture: THREE.CanvasTexture;
  isReady: () => boolean;
  dispose: () => void;
}

function createCanvas2D(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for paw texture');
  }
  return [canvas, ctx];
}

function paintPlaceholder(
  ctx: CanvasRenderingContext2D,
  kind: TileKind,
  side: 'front' | 'back',
): void {
  const palette = PLACEHOLDER_PALETTES[kind];
  const s = TEXTURE_SIZE;
  const grad = ctx.createRadialGradient(s * 0.5, s * 0.5, s * 0.06, s * 0.5, s * 0.5, s * 0.6);
  grad.addColorStop(0, palette.base);
  grad.addColorStop(1, palette.accent);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);

  if (side === 'front') {
    ctx.fillStyle = palette.pad;
    ctx.beginPath();
    ctx.ellipse(s * 0.5, s * 0.58, s * 0.16, s * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function applyEdgeBleedAndFill(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  fallbackRgb: [number, number, number],
): void {
  const w = TEXTURE_SIZE;
  const h = TEXTURE_SIZE;

  const [tmpCanvas, tmpCtx] = createCanvas2D(w);
  tmpCtx.clearRect(0, 0, w, h);
  tmpCtx.drawImage(img, 0, 0, w, h);

  const srcData = tmpCtx.getImageData(0, 0, w, h);
  const src = srcData.data;
  const pixelCount = w * h;

  const origR = new Uint8Array(pixelCount);
  const origG = new Uint8Array(pixelCount);
  const origB = new Uint8Array(pixelCount);
  const origA = new Uint8Array(pixelCount);

  let workR = new Uint8Array(pixelCount);
  let workG = new Uint8Array(pixelCount);
  let workB = new Uint8Array(pixelCount);
  let filled = new Uint8Array(pixelCount);

  for (let i = 0; i < pixelCount; i++) {
    const o = i * 4;
    const r = src[o];
    const g = src[o + 1];
    const b = src[o + 2];
    const a = src[o + 3];
    origR[i] = r;
    origG[i] = g;
    origB[i] = b;
    origA[i] = a;

    // Seed dilation strictly from clean, mostly opaque edge/core pixels
    if (a >= 160) {
      workR[i] = r;
      workG[i] = g;
      workB[i] = b;
      filled[i] = 1;
    }
  }

  let nextR = new Uint8Array(workR);
  let nextG = new Uint8Array(workG);
  let nextB = new Uint8Array(workB);
  let nextFilled = new Uint8Array(filled);

  // Dilate edge colors outward ~6px so bevel seams never sample black or white
  for (let pass = 0; pass < EDGE_BLEED_PASSES; pass++) {
    for (let y = 0; y < h; y++) {
      const yMin = y > 0 ? y - 1 : 0;
      const yMax = y < h - 1 ? y + 1 : h - 1;
      const rowOffset = y * w;

      for (let x = 0; x < w; x++) {
        const idx = rowOffset + x;
        if (filled[idx] === 1) continue;

        const xMin = x > 0 ? x - 1 : 0;
        const xMax = x < w - 1 ? x + 1 : w - 1;

        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let count = 0;

        for (let ny = yMin; ny <= yMax; ny++) {
          const nRow = ny * w;
          for (let nx = xMin; nx <= xMax; nx++) {
            const nIdx = nRow + nx;
            if (filled[nIdx] === 1) {
              sumR += workR[nIdx];
              sumG += workG[nIdx];
              sumB += workB[nIdx];
              count++;
            }
          }
        }

        if (count > 0) {
          nextR[idx] = Math.round(sumR / count);
          nextG[idx] = Math.round(sumG / count);
          nextB[idx] = Math.round(sumB / count);
          nextFilled[idx] = 1;
        }
      }
    }

    workR = nextR;
    workG = nextG;
    workB = nextB;
    filled = nextFilled;

    if (pass < EDGE_BLEED_PASSES - 1) {
      nextR = new Uint8Array(workR);
      nextG = new Uint8Array(workG);
      nextB = new Uint8Array(workB);
      nextFilled = new Uint8Array(filled);
    }
  }

  // Composite anti-aliased edge pixels cleanly over the dilated color bleed
  // and fill far-exterior pixels with a warm fur-matched fallback.
  const outImage = ctx.createImageData(w, h);
  const out = outImage.data;
  const [fbR, fbG, fbB] = fallbackRgb;

  for (let i = 0; i < pixelCount; i++) {
    const o = i * 4;
    const a = origA[i];
    const bleedR = filled[i] ? workR[i] : fbR;
    const bleedG = filled[i] ? workG[i] : fbG;
    const bleedB = filled[i] ? workB[i] : fbB;

    if (a === 255) {
      out[o] = origR[i];
      out[o + 1] = origG[i];
      out[o + 2] = origB[i];
    } else if (a === 0) {
      out[o] = bleedR;
      out[o + 1] = bleedG;
      out[o + 2] = bleedB;
    } else {
      const alpha = a / 255;
      const inv = 1 - alpha;
      out[o] = Math.min(255, Math.max(0, Math.round(origR[i] * alpha + bleedR * inv)));
      out[o + 1] = Math.min(255, Math.max(0, Math.round(origG[i] * alpha + bleedG * inv)));
      out[o + 2] = Math.min(255, Math.max(0, Math.round(origB[i] * alpha + bleedB * inv)));
    }
    out[o + 3] = 255;
  }

  ctx.putImageData(outImage, 0, 0);
  tmpCanvas.width = 0;
  tmpCanvas.height = 0;
}

function createSubtleBumpTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas2D(BUMP_SIZE);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, BUMP_SIZE, BUMP_SIZE);

  // Subtle plush fur micro-grain streaks
  for (let i = 0; i < 420; i++) {
    const x = ((i * 73 + 17) % 1000) / 1000 * BUMP_SIZE;
    const y = ((i * 139 + 53) % 1000) / 1000 * BUMP_SIZE;
    const len = 5 + (i % 7);
    const bright = i % 2 === 0 ? 'rgba(210, 210, 210, 0.14)' : 'rgba(60, 60, 60, 0.12)';
    ctx.strokeStyle = bright;
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + ((i % 5) - 2) * 1.1, y + len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createSoftShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas2D(SHADOW_SIZE);
  const half = SHADOW_SIZE * 0.5;
  const grad = ctx.createRadialGradient(half, half, SHADOW_SIZE * 0.08, half, half, half);
  grad.addColorStop(0, 'rgba(92, 48, 60, 0.38)');
  grad.addColorStop(0.55, 'rgba(92, 48, 60, 0.21)');
  grad.addColorStop(1, 'rgba(92, 48, 60, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, SHADOW_SIZE, SHADOW_SIZE);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

async function decodeImageSafely(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    let settled = false;

    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    let decodeStarted = false;
    const finishDecode = () => {
      if (decodeStarted || settled) return;
      decodeStarted = true;
      if (typeof img.decode === 'function') {
        img
          .decode()
          .then(() => finish(img))
          .catch(() => {
            finish(img.naturalWidth > 0 ? img : null);
          });
      } else {
        finish(img.naturalWidth > 0 ? img : null);
      }
    };

    img.onload = finishDecode;
    img.onerror = () => finish(null);
    img.src = url;

    if (img.complete && img.naturalWidth > 0) {
      finishDecode();
    }
  });
}

export function createPawTextureBank(onTextureReady?: () => void): PawTextureBank {
  const front = {} as Record<TileKind, THREE.CanvasTexture>;
  const back = {} as Record<TileKind, THREE.CanvasTexture>;

  let disposed = false;
  let ready = false;
  const loadPromises: Promise<void>[] = [];

  for (const kind of TILE_KINDS) {
    const fallbackRgb = PLACEHOLDER_PALETTES[kind].rgb;

    const createSideTexture = (side: 'front' | 'back', url: string): THREE.CanvasTexture => {
      const [canvas, ctx] = createCanvas2D(TEXTURE_SIZE);
      paintPlaceholder(ctx, kind, side);

      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.anisotropy = 4;
      texture.needsUpdate = true;

      const task = decodeImageSafely(url)
        .then((img) => {
          if (disposed || !img) return;
          applyEdgeBleedAndFill(ctx, img, fallbackRgb);
          texture.needsUpdate = true;
          onTextureReady?.();
        })
        .catch(() => {
          // Safe fallback: retain placeholder fill without unhandled rejection
        });

      loadPromises.push(task);
      return texture;
    };

    front[kind] = createSideTexture('front', PAW_ASSET_URLS[kind].front);
    back[kind] = createSideTexture('back', PAW_ASSET_URLS[kind].back);
  }

  void Promise.allSettled(loadPromises).then(() => {
    if (!disposed) {
      ready = true;
      onTextureReady?.();
    }
  });

  const bumpMap = createSubtleBumpTexture();
  const shadowTexture = createSoftShadowTexture();

  return {
    front,
    back,
    bumpMap,
    shadowTexture,
    isReady: () => ready,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      for (const kind of TILE_KINDS) {
        front[kind].dispose();
        back[kind].dispose();
      }
      bumpMap.dispose();
      shadowTexture.dispose();
    },
  };
}

export function disposePawTextureBank(bank: PawTextureBank): void {
  bank.dispose();
}
