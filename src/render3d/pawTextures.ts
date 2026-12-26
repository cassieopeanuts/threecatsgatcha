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
  sun: { base: '#ffd24d', accent: '#f5b82e', pad: '#ff9f1c', rgb: [245, 184, 46] },
  mint: { base: '#36d9a6', accent: '#1cb88a', pad: '#129972', rgb: [28, 184, 138] },
  berry: { base: '#ff85a6', accent: '#e6456b', pad: '#e63963', rgb: [230, 69, 107] },
  sky: { base: '#2c4982', accent: '#2d7be8', pad: '#5ec2ff', rgb: [45, 123, 232] },
  plum: { base: '#b07aff', accent: '#8a44e8', pad: '#782ce0', rgb: [138, 68, 232] },
};

interface GradeSpec {
  rimRgb: [number, number, number];
  inkRgb: [number, number, number];
  initialSwatchRgb: [number, number, number];
}

const GRADE_SPECS: Record<TileKind, GradeSpec> = {
  sun: {
    rimRgb: [245, 184, 46],
    inkRgb: [74, 40, 0],
    initialSwatchRgb: [255, 210, 77],
  },
  mint: {
    rimRgb: [28, 184, 138],
    inkRgb: [8, 59, 44],
    initialSwatchRgb: [54, 217, 166],
  },
  berry: {
    rimRgb: [230, 69, 107],
    inkRgb: [79, 11, 31],
    initialSwatchRgb: [255, 133, 166],
  },
  sky: {
    rimRgb: [45, 123, 232],
    inkRgb: [12, 30, 71],
    initialSwatchRgb: [44, 73, 130],
  },
  plum: {
    rimRgb: [138, 68, 232],
    inkRgb: [38, 10, 77],
    initialSwatchRgb: [176, 122, 255],
  },
};

export interface PawTextureBank {
  front: Record<TileKind, THREE.CanvasTexture>;
  back: Record<TileKind, THREE.CanvasTexture>;
  bumpMap: THREE.CanvasTexture;
  shadowTexture: THREE.CanvasTexture;
  getBackSwatchRgbs: () => Record<TileKind, [number, number, number]>;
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

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clampByte(v: number): number {
  const r = Math.round(v);
  return r < 0 ? 0 : r > 255 ? 255 : r;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function rgbToHsl(rByte: number, gByte: number, bByte: number): [number, number, number] {
  const r = rByte / 255;
  const g = gByte / 255;
  const b = bByte / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) * 0.5;
  const d = max - min;
  if (d < 1e-5) {
    return [0, 0, l];
  }
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) {
    h = (g - b) / d + (g < b ? 6 : 0);
  } else if (max === g) {
    h = (b - r) / d + 2;
  } else {
    h = (r - g) / d + 4;
  }
  h *= 60;
  return [h, s, l];
}

function hueToRgb(p: number, q: number, tInput: number): number {
  let t = tInput;
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

function hslToRgb(hDeg: number, s: number, l: number): [number, number, number] {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  const sc = clamp01(s);
  const lc = clamp01(l);
  if (sc < 1e-5) {
    const v = clampByte(lc * 255);
    return [v, v, v];
  }
  const q = lc < 0.5 ? lc * (1 + sc) : lc + sc - lc * sc;
  const p = 2 * lc - q;
  return [
    clampByte(hueToRgb(p, q, h + 1 / 3) * 255),
    clampByte(hueToRgb(p, q, h) * 255),
    clampByte(hueToRgb(p, q, h - 1 / 3) * 255),
  ];
}

function lerpHue(hFrom: number, hTo: number, t: number): number {
  let diff = ((hTo - hFrom + 540) % 360) - 180;
  return (hFrom + diff * t + 360) % 360;
}

function gradePixelByKind(
  kind: TileKind,
  side: 'front' | 'back',
  r: number,
  g: number,
  b: number,
  u: number,
  v: number,
): [number, number, number] {
  const [h, s, l] = rgbToHsl(r, g, b);

  // Preserve crisp dark linework inside the sprite (except sky's dark tuxedo fur)
  if (kind !== 'sky' && l <= 0.14) {
    return [r, g, b];
  }

  // Preserve bright white specular highlights on front jelly pads and bells/crowns
  if (side === 'front' && l >= 0.93 && s <= 0.18) {
    return [r, g, b];
  }

  if (kind === 'sun') {
    const isPad =
      side === 'front' &&
      v < 0.72 &&
      s > 0.30 &&
      (h >= 345 || h <= 22) &&
      l >= 0.25 &&
      l <= 0.86;
    if (isPad) {
      return hslToRgb(29, clamp01(Math.max(0.78, s * 1.12 + 0.12)), clamp01(l * 0.96));
    }
    const isCrownOrSash = v >= 0.72 && u >= 0.22 && u <= 0.78 && s > 0.35;
    if (isCrownOrSash) {
      return hslToRgb(h, clamp01(s * 1.08), l);
    }
    // Sunny golden yellow fur (including sun_paw_back dorsal coat)
    if (l >= 0.56 && s < 0.48) {
      const targetL = clamp01(lerpNum(0.56, 0.78, (l - 0.56) / 0.44));
      const targetS = clamp01(lerpNum(0.88, 0.76, (l - 0.56) / 0.44));
      return hslToRgb(44, targetS, targetL);
    }
    return hslToRgb(
      lerpHue(h, 40, 0.78),
      clamp01(Math.max(0.72, s * 1.12)),
      clamp01(lerpNum(0.36, 0.74, l)),
    );
  }

  if (kind === 'mint') {
    const isTealCollar = v >= 0.58 && h >= 145 && h <= 200 && s > 0.30;
    if (isTealCollar) {
      return hslToRgb(165, clamp01(Math.max(0.68, s * 1.10)), clamp01(l * 1.02));
    }
    const isKnitGold = v >= 0.58 && h >= 38 && h <= 64 && s > 0.45 && l > 0.36;
    if (isKnitGold) {
      return hslToRgb(h, clamp01(s * 1.06), l);
    }
    const isLeatherBuckle = v >= 0.60 && u >= 0.34 && u <= 0.66 && l < 0.42 && h >= 14 && h <= 38;
    if (isLeatherBuckle) {
      return [r, g, b];
    }
    const isPad =
      side === 'front' &&
      v < 0.74 &&
      s > 0.28 &&
      (h >= 342 || h <= 24) &&
      l >= 0.28 &&
      l <= 0.86;
    if (isPad) {
      return hslToRgb(
        162,
        clamp01(Math.max(0.76, s * 1.15 + 0.16)),
        clamp01(lerpNum(0.24, 0.52, l)),
      );
    }
    // Fresh Mint / Emerald-Jade fur & tabby stripes
    if (l >= 0.78 && s < 0.35) {
      return hslToRgb(158, 0.68, clamp01(lerpNum(0.60, 0.76, (l - 0.78) / 0.22)));
    }
    return hslToRgb(
      160,
      clamp01(Math.max(0.64, s * 1.06 + 0.18)),
      clamp01(lerpNum(0.26, 0.62, l)),
    );
  }

  if (kind === 'berry') {
    const isGoldBell =
      side === 'front' &&
      v >= 0.68 &&
      u >= 0.42 &&
      u <= 0.58 &&
      h >= 32 &&
      h <= 62 &&
      s > 0.38;
    if (isGoldBell) {
      return hslToRgb(h, clamp01(s * 1.08), l);
    }
    const isRedBowOrCollar = v >= 0.64 && s > 0.45 && (h >= 338 || h <= 16);
    if (isRedBowOrCollar) {
      return hslToRgb(346, clamp01(Math.max(0.78, s * 1.12)), clamp01(l * 0.90));
    }
    const isPad =
      side === 'front' &&
      v < 0.74 &&
      s > 0.22 &&
      (h >= 320 || h <= 20) &&
      l >= 0.30 &&
      l <= 0.86;
    if (isPad) {
      return hslToRgb(
        345,
        clamp01(Math.max(0.80, s * 1.25 + 0.22)),
        clamp01(lerpNum(0.28, 0.60, l)),
      );
    }
    // Strawberry Rose-Crimson fur & tabby stripes
    if (l >= 0.74) {
      return hslToRgb(344, 0.76, clamp01(lerpNum(0.64, 0.80, (l - 0.74) / 0.26)));
    }
    return hslToRgb(
      344,
      clamp01(0.58 + (0.74 - l) * 0.32),
      clamp01(lerpNum(0.26, 0.70, l)),
    );
  }

  if (kind === 'sky') {
    if (l <= 0.08) {
      return [10, 24, 58];
    }
    const isBlueBowOrCollar = v >= 0.64 && h >= 200 && h <= 252 && s > 0.32;
    if (isBlueBowOrCollar) {
      return hslToRgb(216, clamp01(Math.max(0.76, s * 1.10)), clamp01(lerpNum(0.32, 0.62, l)));
    }
    const isPad =
      side === 'front' &&
      v < 0.72 &&
      s > 0.22 &&
      (h >= 320 || h <= 24) &&
      l >= 0.30 &&
      l <= 0.88;
    if (isPad) {
      return hslToRgb(
        203,
        clamp01(Math.max(0.88, s * 1.20 + 0.28)),
        clamp01(lerpNum(0.46, 0.76, l)),
      );
    }
    // Crisp cool ice-white / frost toe tips
    if (l >= 0.64 && s < 0.38) {
      return hslToRgb(204, 0.54, clamp01(lerpNum(0.72, 0.92, (l - 0.64) / 0.36)));
    }
    // Obsidian-Cobalt tuxedo fur (shifted clearly blue-cobalt and lifted off espresso floor)
    return hslToRgb(220, 0.54, clamp01(lerpNum(0.22, 0.44, clamp01((l - 0.08) / 0.56))));
  }

  // kind === 'plum'
  const isGoldStarOrTrim =
    side === 'front' &&
    v >= 0.48 &&
    v <= 0.78 &&
    u >= 0.22 &&
    u <= 0.78 &&
    h >= 36 &&
    h <= 62 &&
    s > 0.48 &&
    l > 0.42;
  if (isGoldStarOrTrim) {
    return hslToRgb(h, clamp01(s * 1.08), l);
  }
  const isPad = side === 'front' && v < 0.74 && h >= 245 && h <= 312 && s > 0.26;
  if (isPad) {
    return hslToRgb(
      266,
      clamp01(Math.max(0.78, s * 1.15 + 0.10)),
      clamp01(lerpNum(0.32, 0.60, l)),
    );
  }
  // Royal Amethyst-Violet fur, cream highlights, and deep amethyst leopard spots
  if (l < 0.44) {
    return hslToRgb(268, 0.70, clamp01(lerpNum(0.18, 0.38, l / 0.44)));
  }
  if (l >= 0.76 && s < 0.42) {
    return hslToRgb(264, 0.68, clamp01(lerpNum(0.64, 0.80, (l - 0.76) / 0.24)));
  }
  return hslToRgb(265, 0.80, clamp01(lerpNum(0.46, 0.74, (l - 0.44) / 0.56)));
}

function gradeAndOutlinePawImage(
  img: HTMLImageElement,
  kind: TileKind,
  side: 'front' | 'back',
): { imageData: ImageData; backSwatchRgb: [number, number, number] | null } {
  const w = TEXTURE_SIZE;
  const h = TEXTURE_SIZE;

  const [tmpCanvas, tmpCtx] = createCanvas2D(w);
  tmpCtx.clearRect(0, 0, w, h);
  tmpCtx.drawImage(img, 0, 0, w, h);

  const srcData = tmpCtx.getImageData(0, 0, w, h);
  const data = srcData.data;
  const pixelCount = w * h;

  // Step 1: Deterministic pixel-level color grading across interior & anti-aliased edge
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const rowOffset = y * w;
    for (let x = 0; x < w; x++) {
      const idx = rowOffset + x;
      const o = idx * 4;
      const a = data[o + 3];
      if (a < 16) continue;
      const [nr, ng, nb] = gradePixelByKind(
        kind,
        side,
        data[o],
        data[o + 1],
        data[o + 2],
        x / w,
        v,
      );
      data[o] = nr;
      data[o + 1] = ng;
      data[o + 2] = nb;
    }
  }

  // Step 2: 2-pass Chamfer distance transform from silhouette edge (alpha < 160)
  const dist = new Float32Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    dist[i] = data[i * 4 + 3] < 160 ? 0 : 1e6;
  }

  const DIAG = 1.41421356;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      let d = dist[i];
      if (d === 0) continue;
      if (x > 0) d = Math.min(d, dist[i - 1] + 1);
      if (y > 0) {
        const up = i - w;
        d = Math.min(d, dist[up] + 1);
        if (x > 0) d = Math.min(d, dist[up - 1] + DIAG);
        if (x < w - 1) d = Math.min(d, dist[up + 1] + DIAG);
      }
      dist[i] = d;
    }
  }

  for (let y = h - 1; y >= 0; y--) {
    const row = y * w;
    for (let x = w - 1; x >= 0; x--) {
      const i = row + x;
      let d = dist[i];
      if (d === 0) continue;
      if (x < w - 1) d = Math.min(d, dist[i + 1] + 1);
      if (y < h - 1) {
        const down = i + w;
        d = Math.min(d, dist[down] + 1);
        if (x > 0) d = Math.min(d, dist[down - 1] + DIAG);
        if (x < w - 1) d = Math.min(d, dist[down + 1] + DIAG);
      }
      dist[i] = d;
    }
  }

  // Step 3: Paint crisp dark ink outline (0..2.2 px) + 6-8 px inner silhouette rim accent (2.2..8.6 px)
  const spec = GRADE_SPECS[kind];
  const [rimR, rimG, rimB] = spec.rimRgb;
  const [inkR, inkG, inkB] = spec.inkRgb;

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let swatchCount = 0;
  const boxMin = Math.floor(w * 0.25);
  const boxMax = Math.floor(w * 0.75);

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      const o = i * 4;
      const a = data[o + 3];
      if (a < 24) continue;

      const d = dist[i];
      const baseR = data[o];
      const baseG = data[o + 1];
      const baseB = data[o + 2];

      if (d <= 2.3) {
        // Crisp dark ink outline with smooth sub-pixel transition into the rim accent
        const rimT = d <= 1.6 ? 0 : (d - 1.6) / 0.7;
        data[o] = clampByte(lerpNum(inkR, rimR, rimT));
        data[o + 1] = clampByte(lerpNum(inkG, rimG, rimT));
        data[o + 2] = clampByte(lerpNum(inkB, rimB, rimT));
      } else if (d <= 8.6) {
        // 6-8px inner silhouette rim accent preserving subtle fur-tuft shading
        const lum = (0.2126 * baseR + 0.7152 * baseG + 0.0722 * baseB) / 255;
        const shade = 0.80 + 0.28 * lum;
        const targetRimR = Math.min(255, rimR * shade);
        const targetRimG = Math.min(255, rimG * shade);
        const targetRimB = Math.min(255, rimB * shade);
        const weight = d <= 6.6 ? 0.88 : 0.88 * (1 - (d - 6.6) / 2.0);
        data[o] = clampByte(lerpNum(baseR, targetRimR, weight));
        data[o + 1] = clampByte(lerpNum(baseG, targetRimG, weight));
        data[o + 2] = clampByte(lerpNum(baseB, targetRimB, weight));
      } else if (
        side === 'back' &&
        a >= 200 &&
        x >= boxMin &&
        x < boxMax &&
        y >= boxMin &&
        y < boxMax
      ) {
        sumR += data[o];
        sumG += data[o + 1];
        sumB += data[o + 2];
        swatchCount++;
      }
    }
  }

  let backSwatchRgb: [number, number, number] | null = null;
  if (side === 'back') {
    backSwatchRgb =
      swatchCount > 0
        ? [
            Math.round(sumR / swatchCount),
            Math.round(sumG / swatchCount),
            Math.round(sumB / swatchCount),
          ]
        : [...spec.initialSwatchRgb];
  }

  tmpCanvas.width = 0;
  tmpCanvas.height = 0;
  return { imageData: srcData, backSwatchRgb };
}

function applyEdgeBleedAndFill(
  ctx: CanvasRenderingContext2D,
  srcData: ImageData,
  fallbackRgb: [number, number, number],
): void {
  const w = TEXTURE_SIZE;
  const h = TEXTURE_SIZE;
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

    // Seed dilation strictly from clean, mostly opaque graded edge/core pixels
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
  // and fill far-exterior pixels with the graded edge-matched fallback.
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
  grad.addColorStop(0, 'rgba(18, 10, 10, 0.54)');
  grad.addColorStop(0.55, 'rgba(18, 10, 10, 0.30)');
  grad.addColorStop(1, 'rgba(18, 10, 10, 0)');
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
  const backSwatchRgbs = {} as Record<TileKind, [number, number, number]>;

  let disposed = false;
  let ready = false;
  const loadPromises: Promise<void>[] = [];

  for (const kind of TILE_KINDS) {
    const fallbackRgb = PLACEHOLDER_PALETTES[kind].rgb;
    backSwatchRgbs[kind] = [...GRADE_SPECS[kind].initialSwatchRgb];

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
          const { imageData, backSwatchRgb } = gradeAndOutlinePawImage(img, kind, side);
          if (backSwatchRgb) {
            backSwatchRgbs[kind] = backSwatchRgb;
          }
          applyEdgeBleedAndFill(ctx, imageData, fallbackRgb);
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
    getBackSwatchRgbs: () => ({
      sun: [...backSwatchRgbs.sun],
      mint: [...backSwatchRgbs.mint],
      berry: [...backSwatchRgbs.berry],
      sky: [...backSwatchRgbs.sky],
      plum: [...backSwatchRgbs.plum],
    }),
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
