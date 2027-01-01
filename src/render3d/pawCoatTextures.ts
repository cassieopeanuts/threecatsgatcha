import * as THREE from 'three';
import type { TileKind } from '../core/types.ts';
import { CAT_CATALOG } from '../gacha/catalog.ts';
import {
  CAT_VISUAL_RECIPES,
  type CatCoatPattern,
  type CatVisualRecipe,
} from './proceduralCats.ts';

export const PAW_COAT_TEXTURE_SIZE = 256;
const BUMP_SIZE = 128;
const SHADOW_SIZE = 128;

const TILE_KINDS: readonly TileKind[] = ['sun', 'mint', 'berry', 'sky', 'plum'];

export interface ElementColorAnchor {
  kind: TileKind;
  base: string;
  pad: string;
  highlight: string;
  rim: string;
  ink: string;
  furTint: string;
  swatchRgb: [number, number, number];
}

export const ELEMENT_COLOR_ANCHORS: Record<TileKind, ElementColorAnchor> = {
  sun: {
    kind: 'sun',
    base: '#ffc933',
    pad: '#ff9600',
    highlight: '#fff4ba',
    rim: '#f5b82e',
    ink: '#5c3200',
    furTint: '#ffd85c',
    swatchRgb: [255, 198, 52],
  },
  mint: {
    kind: 'mint',
    base: '#2ee6ad',
    pad: '#0fb07e',
    highlight: '#c8fff0',
    rim: '#1cb88a',
    ink: '#084231',
    furTint: '#54e3b6',
    swatchRgb: [46, 224, 170],
  },
  berry: {
    kind: 'berry',
    base: '#ff6690',
    pad: '#e6295d',
    highlight: '#ffd9e5',
    rim: '#e6456b',
    ink: '#570a23',
    furTint: '#ff7ea2',
    swatchRgb: [248, 86, 132],
  },
  sky: {
    kind: 'sky',
    base: '#4da6ff',
    pad: '#1f74e8',
    highlight: '#d6eeff',
    rim: '#2d7be8',
    ink: '#0d2654',
    furTint: '#6eb8ff',
    swatchRgb: [68, 162, 248],
  },
  plum: {
    kind: 'plum',
    base: '#b36eff',
    pad: '#7e2ee6',
    highlight: '#eedcff',
    rim: '#8a44e8',
    ink: '#2d0b59',
    furTint: '#ba7eff',
    swatchRgb: [168, 98, 248],
  },
};

export interface PawCoatDescriptor {
  catId: string;
  element: TileKind;
  pattern: CatCoatPattern;
  coatPrimary: string;
  coatSecondary: string;
  bellyColor: string;
  noseColor: string;
  accentColor: string;
  harmonizedBaseHex: string;
  frontSwatchRgb: [number, number, number];
  backSwatchRgb: [number, number, number];
}

export interface PawCoatTexturePair {
  catId: string;
  element: TileKind;
  front: THREE.Texture;
  back: THREE.Texture;
  descriptor: PawCoatDescriptor;
}

export interface PawCoatTextureBank {
  getCatTextures: (catId: string | undefined, kind: TileKind) => PawCoatTexturePair;
  getDescriptor: (catId: string | undefined, kind: TileKind) => PawCoatDescriptor;
  getAllDescriptors: () => PawCoatDescriptor[];
  getBackSwatchRgbs: () => Record<TileKind, [number, number, number]>;
  getFrontSwatchRgbs: () => Record<TileKind, [number, number, number]>;
  bumpMap: THREE.Texture;
  shadowTexture: THREE.Texture;
  isReady: () => boolean;
  dispose: () => void;
}

type RgbTuple = [number, number, number];
type LabTuple = [number, number, number];

const PRIMARY_CAT_BY_ELEMENT: Record<TileKind, string> = (() => {
  const result = {} as Record<TileKind, string>;
  for (const kind of TILE_KINDS) {
    const first = CAT_CATALOG.find((c) => c.element === kind);
    result[kind] = first?.id ?? 'cat_tabby';
  }
  return result;
})();

export function getPrimaryCatIdForElement(kind: TileKind): string {
  return PRIMARY_CAT_BY_ELEMENT[kind];
}

export function resolveCatRecipe(catId: string | undefined, kind: TileKind): CatVisualRecipe {
  if (catId && CAT_VISUAL_RECIPES[catId]) {
    const rec = CAT_VISUAL_RECIPES[catId];
    if (rec.element === kind) return rec;
  }
  const fallbackId = getPrimaryCatIdForElement(kind);
  return CAT_VISUAL_RECIPES[fallbackId] ?? CAT_VISUAL_RECIPES.cat_tabby;
}

function parseHexRgb(hex: string): RgbTuple {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r, g, b];
  }
  const num = parseInt(clean.slice(0, 6), 16);
  if (!Number.isFinite(num)) return [200, 200, 200];
  return [(num >> 16) & 0xff, (num >> 8) & 0xff, num & 0xff];
}

function clampByte(n: number): number {
  const v = Math.round(n);
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function rgbToHex([r, g, b]: RgbTuple): string {
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixRgb(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  const u = Math.max(0, Math.min(1, t));
  return [
    clampByte(a[0] + (b[0] - a[0]) * u),
    clampByte(a[1] + (b[1] - a[1]) * u),
    clampByte(a[2] + (b[2] - a[2]) * u),
  ];
}

function mixHex(a: string, b: string, t: number): string {
  return rgbToHex(mixRgb(parseHexRgb(a), parseHexRgb(b), t));
}

function relativeLuminance([r, g, b]: RgbTuple): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function harmonizeCoatBase(coatHex: string, kind: TileKind, blendWeight = 0.36): string {
  const anchor = ELEMENT_COLOR_ANCHORS[kind];
  let rgb = parseHexRgb(coatHex);
  const tintRgb = parseHexRgb(anchor.furTint);
  // Lift very dark coats slightly off the dark espresso tray socket so silhouette & contrast stay crisp
  if (relativeLuminance(rgb) < 0.24) {
    rgb = mixRgb(rgb, tintRgb, 0.48);
  }
  const mixed = mixRgb(rgb, tintRgb, blendWeight);
  return rgbToHex(mixed);
}

function hashSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function nextRand(state: { s: number }): number {
  state.s = (Math.imul(state.s, 1664525) + 1013904223) >>> 0;
  return state.s / 4294967296;
}

export function rgbToLab(rgb: RgbTuple): LabTuple {
  const toLinear = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const r = toLinear(rgb[0]);
  const g = toLinear(rgb[1]);
  const b = toLinear(rgb[2]);

  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = (0.2126729 * r + 0.7151522 * g + 0.072175 * b) / 1.0;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;

  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);

  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function deltaE76(a: LabTuple, b: LabTuple): number {
  const dl = a[0] - b[0];
  const da = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dl * dl + da * da + db * db);
}

function computeAnalyticalSwatches(
  recipe: CatVisualRecipe,
  kind: TileKind,
): { front: RgbTuple; back: RgbTuple } {
  const anchor = ELEMENT_COLOR_ANCHORS[kind];
  const baseRgb = parseHexRgb(harmonizeCoatBase(recipe.coatPrimary, kind, 0.36));
  const secRgb = parseHexRgb(harmonizeCoatBase(recipe.coatSecondary, kind, 0.25));
  const padRgb = parseHexRgb(anchor.pad);
  const baseElementRgb = parseHexRgb(anchor.base);
  const rimRgb = parseHexRgb(anchor.rim);

  // Central 50% of front combines prominent element pads (~48%) + harmonized coat (~42%) + accent/highlight (~10%)
  const coatMix = mixRgb(baseRgb, secRgb, 0.22);
  const padMix = mixRgb(padRgb, baseElementRgb, 0.42);
  const front = mixRgb(coatMix, padMix, 0.56);

  // Central 50% of back combines dorsal pattern (~46%) + central element crest/emblem (~54%)
  const emblemMix = mixRgb(baseElementRgb, rimRgb, 0.35);
  const back = mixRgb(coatMix, emblemMix, 0.58);
  return { front, back };
}

export function buildPawCoatDescriptor(catId: string, kind: TileKind): PawCoatDescriptor {
  const recipe = resolveCatRecipe(catId, kind);
  const swatches = computeAnalyticalSwatches(recipe, kind);
  return {
    catId: recipe.id,
    element: kind,
    pattern: recipe.pattern,
    coatPrimary: recipe.coatPrimary,
    coatSecondary: recipe.coatSecondary,
    bellyColor: recipe.bellyColor,
    noseColor: recipe.noseColor,
    accentColor: recipe.accentColor,
    harmonizedBaseHex: harmonizeCoatBase(recipe.coatPrimary, kind, 0.36),
    frontSwatchRgb: swatches.front,
    backSwatchRgb: swatches.back,
  };
}

function createCanvas2D(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  return [canvas, ctx];
}

function drawFurStrokes(
  ctx: CanvasRenderingContext2D,
  size: number,
  color: string,
  seedStr: string,
  count: number,
  alpha: number,
): void {
  const rng = { s: hashSeed(seedStr) };
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = Math.max(1.2, size * 0.008);
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const x = nextRand(rng) * size;
    const y = nextRand(rng) * size;
    const len = size * (0.025 + nextRand(rng) * 0.035);
    const tilt = (nextRand(rng) - 0.5) * 0.45;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.sin(tilt) * len, y + Math.cos(tilt) * len);
    ctx.stroke();
  }
  ctx.restore();
}

function paintCatCoatPattern(
  ctx: CanvasRenderingContext2D,
  size: number,
  recipe: CatVisualRecipe,
  kind: TileKind,
  side: 'front' | 'back',
): void {
  const anchor = ELEMENT_COLOR_ANCHORS[kind];
  const baseHex = harmonizeCoatBase(recipe.coatPrimary, kind, 0.36);
  const secondaryHex = harmonizeCoatBase(recipe.coatSecondary, kind, 0.22);
  const bellyHex = mixHex(recipe.bellyColor, anchor.furTint, 0.24);
  const accentHex = recipe.accentColor;

  // Base gradient fill across entire UV space (also serves as clean edge bleed)
  const bgGrad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.46,
    size * 0.08,
    size * 0.5,
    size * 0.5,
    size * 0.65,
  );
  bgGrad.addColorStop(0, mixHex(baseHex, '#ffffff', 0.12));
  bgGrad.addColorStop(0.7, baseHex);
  bgGrad.addColorStop(1, mixHex(baseHex, anchor.rim, 0.38));
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  const rng = { s: hashSeed(`${recipe.id}_${side}`) };

  switch (recipe.pattern) {
    case 'tabby': {
      ctx.save();
      ctx.fillStyle = secondaryHex;
      ctx.strokeStyle = secondaryHex;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.72;
      // Curved tiger stripes radiating from sides toward spine/palm
      const stripeYs = [0.22, 0.35, 0.48, 0.62, 0.76];
      for (let i = 0; i < stripeYs.length; i++) {
        const y = size * stripeYs[i];
        ctx.lineWidth = size * (i % 2 === 0 ? 0.045 : 0.032);
        // Left stripe
        ctx.beginPath();
        ctx.moveTo(size * 0.06, y - size * 0.04);
        ctx.quadraticCurveTo(size * 0.24, y + size * 0.02, size * 0.36, y - size * 0.01);
        ctx.stroke();
        // Right stripe
        ctx.beginPath();
        ctx.moveTo(size * 0.94, y - size * 0.04);
        ctx.quadraticCurveTo(size * 0.76, y + size * 0.02, size * 0.64, y - size * 0.01);
        ctx.stroke();
      }
      if (side === 'back') {
        // Dorsal spine stripe + M-mark
        ctx.lineWidth = size * 0.05;
        ctx.beginPath();
        ctx.moveTo(size * 0.5, size * 0.18);
        ctx.lineTo(size * 0.5, size * 0.84);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case 'calico': {
      ctx.save();
      // Large warm orange & dark-chocolate organic patches
      const patches: Array<[number, number, number, number, string, number]> = [
        [0.24, 0.28, 0.18, 0.14, secondaryHex, -0.3],
        [0.74, 0.34, 0.17, 0.15, mixHex(accentHex, '#4a2a18', 0.45), 0.4],
        [0.28, 0.72, 0.2, 0.15, mixHex(secondaryHex, '#5c3416', 0.5), 0.2],
        [0.72, 0.7, 0.16, 0.14, secondaryHex, -0.25],
      ];
      ctx.globalAlpha = 0.82;
      for (const [px, py, rx, ry, col, rot] of patches) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.ellipse(size * px, size * py, size * rx, size * ry, rot, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      break;
    }

    case 'tuxedo': {
      ctx.save();
      // Crisp white/belly toe tips and wrist cuff over sleek dark tuxedo coat
      ctx.fillStyle = bellyHex;
      ctx.globalAlpha = 0.92;
      const toeTips: Array<[number, number]> = [
        [0.22, 0.24],
        [0.4, 0.16],
        [0.6, 0.16],
        [0.78, 0.24],
      ];
      for (const [tx, ty] of toeTips) {
        ctx.beginPath();
        ctx.ellipse(size * tx, size * ty, size * 0.09, size * 0.075, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Tuxedo V-bib at bottom wrist
      ctx.beginPath();
      ctx.moveTo(size * 0.28, size * 0.94);
      ctx.lineTo(size * 0.5, size * 0.68);
      ctx.lineTo(size * 0.72, size * 0.94);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'siamese': {
      ctx.save();
      // Soft darker colourpoint shading on upper toes & lower edges
      const pointGrad = ctx.createRadialGradient(
        size * 0.5,
        size * 0.58,
        size * 0.15,
        size * 0.5,
        size * 0.5,
        size * 0.55,
      );
      pointGrad.addColorStop(0, mixHex(bellyHex, baseHex, 0.5));
      pointGrad.addColorStop(0.58, baseHex);
      pointGrad.addColorStop(1, secondaryHex);
      ctx.fillStyle = pointGrad;
      ctx.fillRect(0, 0, size, size);

      // Toes dipped in rich point hue
      ctx.fillStyle = secondaryHex;
      ctx.globalAlpha = 0.72;
      for (const [tx, ty] of [
        [0.22, 0.22],
        [0.4, 0.15],
        [0.6, 0.15],
        [0.78, 0.22],
      ] as const) {
        ctx.beginPath();
        ctx.ellipse(size * tx, size * ty, size * 0.1, size * 0.08, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      break;
    }

    case 'rosette': {
      ctx.save();
      const spots: Array<[number, number, number]> = [
        [0.24, 0.26, 0.065],
        [0.74, 0.26, 0.065],
        [0.5, 0.22, 0.055],
        [0.2, 0.5, 0.072],
        [0.8, 0.5, 0.072],
        [0.3, 0.74, 0.068],
        [0.7, 0.74, 0.068],
        [0.5, 0.78, 0.06],
      ];
      for (const [sx, sy, sr] of spots) {
        ctx.strokeStyle = secondaryHex;
        ctx.lineWidth = size * 0.024;
        ctx.fillStyle = mixHex(baseHex, secondaryHex, 0.35);
        ctx.beginPath();
        ctx.arc(size * sx, size * sy, size * sr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case 'galaxy': {
      ctx.save();
      // Cosmic swirl + glowing stars
      const nebGrad = ctx.createLinearGradient(0, 0, size, size);
      nebGrad.addColorStop(0, mixHex(secondaryHex, anchor.rim, 0.4));
      nebGrad.addColorStop(0.5, baseHex);
      nebGrad.addColorStop(1, mixHex(accentHex, anchor.base, 0.35));
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = nebGrad;
      ctx.fillRect(0, 0, size, size);

      // Stardust speckles & 4-point stars
      for (let i = 0; i < 24; i++) {
        const sx = (0.12 + nextRand(rng) * 0.76) * size;
        const sy = (0.12 + nextRand(rng) * 0.76) * size;
        const sr = size * (0.008 + nextRand(rng) * 0.015);
        ctx.fillStyle = i % 3 === 0 ? '#ffe878' : '#ffffff';
        ctx.globalAlpha = 0.75 + nextRand(rng) * 0.25;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      break;
    }

    case 'gradient': {
      ctx.save();
      const grad = ctx.createLinearGradient(0, size * 0.1, 0, size * 0.9);
      grad.addColorStop(0, secondaryHex);
      grad.addColorStop(0.45, baseHex);
      grad.addColorStop(1, bellyHex);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      ctx.restore();
      break;
    }

    case 'solid':
    default: {
      ctx.save();
      // Plush velvety highlight sheen + subtle belly fade
      const sheen = ctx.createRadialGradient(
        size * 0.42,
        size * 0.36,
        size * 0.04,
        size * 0.5,
        size * 0.5,
        size * 0.55,
      );
      sheen.addColorStop(0, mixHex(baseHex, '#ffffff', 0.24));
      sheen.addColorStop(0.65, baseHex);
      sheen.addColorStop(1, secondaryHex);
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, size, size);
      ctx.restore();
      break;
    }
  }

  // Soft plush fur texture strokes so every paw looks furry up close
  drawFurStrokes(ctx, size, mixHex(baseHex, '#ffffff', 0.35), `${recipe.id}_hi`, 70, 0.22);
  drawFurStrokes(ctx, size, mixHex(secondaryHex, anchor.ink, 0.35), `${recipe.id}_lo`, 55, 0.18);

  // Subtle accessory/collar stripe near bottom wrist
  ctx.save();
  ctx.fillStyle = accentHex;
  ctx.globalAlpha = 0.78;
  ctx.fillRect(size * 0.22, size * 0.85, size * 0.56, size * 0.055);
  ctx.restore();
}

function paintElementBeanPad(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rotation: number,
  anchor: ElementColorAnchor,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);

  // Dark crisp outline around pad
  ctx.fillStyle = anchor.ink;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 1.12, ry * 1.14, 0, 0, Math.PI * 2);
  ctx.fill();

  // Glossy element gradient fill
  const grad = ctx.createRadialGradient(-rx * 0.2, -ry * 0.28, rx * 0.1, 0, 0, Math.max(rx, ry));
  grad.addColorStop(0, anchor.highlight);
  grad.addColorStop(0.32, anchor.base);
  grad.addColorStop(1, anchor.pad);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Specular jelly shine dot
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.beginPath();
  ctx.ellipse(-rx * 0.28, -ry * 0.32, rx * 0.26, ry * 0.18, -0.35, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function paintElementRimBorder(
  ctx: CanvasRenderingContext2D,
  size: number,
  anchor: ElementColorAnchor,
): void {
  ctx.save();
  ctx.strokeStyle = anchor.rim;
  ctx.lineWidth = size * 0.064;
  ctx.globalAlpha = 0.88;
  ctx.strokeRect(size * 0.032, size * 0.032, size * 0.936, size * 0.936);

  ctx.strokeStyle = anchor.ink;
  ctx.lineWidth = size * 0.015;
  ctx.globalAlpha = 0.7;
  ctx.strokeRect(size * 0.072, size * 0.072, size * 0.856, size * 0.856);
  ctx.restore();
}

function paintFrontPawCoat(
  ctx: CanvasRenderingContext2D,
  size: number,
  recipe: CatVisualRecipe,
  kind: TileKind,
): void {
  const anchor = ELEMENT_COLOR_ANCHORS[kind];
  paintCatCoatPattern(ctx, size, recipe, kind, 'front');
  paintElementRimBorder(ctx, size, anchor);

  // 4 plump element-keyed toe-bean pads
  const toes: Array<[number, number, number, number, number]> = [
    [0.24, 0.37, 0.068, 0.086, -0.22],
    [0.41, 0.28, 0.068, 0.09, -0.08],
    [0.59, 0.28, 0.068, 0.09, 0.08],
    [0.76, 0.37, 0.068, 0.086, 0.22],
  ];
  for (const [tx, ty, rx, ry, rot] of toes) {
    paintElementBeanPad(ctx, size * tx, size * ty, size * rx, size * ry, rot, anchor);
  }

  // Prominent central metacarpal palm pad (occupies central 50% cleanly for element readability)
  const cx = size * 0.5;
  const cy = size * 0.58;
  const prx = size * 0.175;
  const pry = size * 0.145;

  ctx.save();
  ctx.fillStyle = anchor.ink;
  ctx.beginPath();
  ctx.ellipse(cx, cy, prx * 1.09, pry * 1.1, 0, 0, Math.PI * 2);
  ctx.ellipse(cx - prx * 0.45, cy + pry * 0.28, prx * 0.56, pry * 0.56, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + prx * 0.45, cy + pry * 0.28, prx * 0.56, pry * 0.56, 0, 0, Math.PI * 2);
  ctx.fill();

  const palmGrad = ctx.createRadialGradient(
    cx - prx * 0.2,
    cy - pry * 0.25,
    prx * 0.12,
    cx,
    cy,
    prx * 1.1,
  );
  palmGrad.addColorStop(0, anchor.highlight);
  palmGrad.addColorStop(0.28, anchor.base);
  palmGrad.addColorStop(1, anchor.pad);
  ctx.fillStyle = palmGrad;
  ctx.beginPath();
  ctx.ellipse(cx, cy, prx, pry, 0, 0, Math.PI * 2);
  ctx.ellipse(cx - prx * 0.44, cy + pry * 0.26, prx * 0.5, pry * 0.5, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + prx * 0.44, cy + pry * 0.26, prx * 0.5, pry * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Glossy jelly highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.beginPath();
  ctx.ellipse(cx - prx * 0.28, cy - pry * 0.34, prx * 0.32, pry * 0.18, -0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function paintBackPawCoat(
  ctx: CanvasRenderingContext2D,
  size: number,
  recipe: CatVisualRecipe,
  kind: TileKind,
): void {
  const anchor = ELEMENT_COLOR_ANCHORS[kind];
  paintCatCoatPattern(ctx, size, recipe, kind, 'back');
  paintElementRimBorder(ctx, size, anchor);

  // Cute dorsal knuckle fur-tuft lines near top toes
  ctx.save();
  ctx.strokeStyle = anchor.ink;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = size * 0.015;
  ctx.lineCap = 'round';
  for (const xFrac of [0.33, 0.5, 0.67]) {
    ctx.beginPath();
    ctx.moveTo(size * xFrac, size * 0.17);
    ctx.lineTo(size * xFrac, size * 0.27);
    ctx.stroke();
  }
  ctx.restore();

  // Compact element-keyed crest medallion near wrist so the cat's actual fur pattern dominates the back flip!
  const cx = size * 0.5;
  const cy = size * 0.62;
  const r = size * 0.125;

  ctx.save();
  // Outer ink & rim ring
  ctx.fillStyle = anchor.ink;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.12, 0, Math.PI * 2);
  ctx.fill();

  const medGrad = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.25, r * 0.1, cx, cy, r);
  medGrad.addColorStop(0, anchor.highlight);
  medGrad.addColorStop(0.38, anchor.base);
  medGrad.addColorStop(1, anchor.pad);
  ctx.fillStyle = medGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Inner mini paw emblem in crisp highlight
  ctx.fillStyle = anchor.highlight;
  ctx.globalAlpha = 0.92;
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.18, r * 0.34, r * 0.26, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const [dx, dy] of [
    [-0.36, -0.14],
    [-0.13, -0.34],
    [0.13, -0.34],
    [0.36, -0.14],
  ] as const) {
    ctx.beginPath();
    ctx.arc(cx + r * dx, cy + r * dy, r * 0.11, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function sampleCentralBoxRgb(
  ctx: CanvasRenderingContext2D,
  size: number,
  fallback: RgbTuple,
): RgbTuple {
  const min = Math.floor(size * 0.25);
  const span = Math.max(1, Math.floor(size * 0.5));
  try {
    const img = ctx.getImageData(min, min, span, span);
    const data = img.data;
    let sr = 0;
    let sg = 0;
    let sb = 0;
    const count = span * span;
    for (let i = 0; i < count; i++) {
      const o = i * 4;
      sr += data[o];
      sg += data[o + 1];
      sb += data[o + 2];
    }
    return [Math.round(sr / count), Math.round(sg / count), Math.round(sb / count)];
  } catch {
    return [...fallback];
  }
}

function createFallbackDataTexture(rgb: RgbTuple): THREE.DataTexture {
  const data = new Uint8Array([rgb[0], rgb[1], rgb[2], 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createBumpMapTexture(): THREE.Texture {
  const pair = createCanvas2D(BUMP_SIZE);
  if (!pair) {
    const data = new Uint8Array([128, 128, 128, 255]);
    const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }
  const [canvas, ctx] = pair;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, BUMP_SIZE, BUMP_SIZE);
  for (let i = 0; i < 240; i++) {
    const x = (((i * 73 + 17) % 1000) / 1000) * BUMP_SIZE;
    const y = (((i * 139 + 53) % 1000) / 1000) * BUMP_SIZE;
    const len = 3 + (i % 5);
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(210,210,210,0.16)' : 'rgba(60,60,60,0.14)';
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + ((i % 5) - 2) * 0.9, y + len);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createShadowDiscTexture(): THREE.Texture {
  const pair = createCanvas2D(SHADOW_SIZE);
  if (!pair) {
    const data = new Uint8Array([18, 10, 10, 128]);
    const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }
  const [canvas, ctx] = pair;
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

export function createPawCoatTextureBank(): PawCoatTextureBank {
  const cache = new Map<string, PawCoatTexturePair>();
  const bumpMap = createBumpMapTexture();
  const shadowTexture = createShadowDiscTexture();
  let disposed = false;

  const buildPair = (catId: string, kind: TileKind): PawCoatTexturePair => {
    const recipe = resolveCatRecipe(catId, kind);
    const descriptor = buildPawCoatDescriptor(recipe.id, kind);

    let front: THREE.Texture;
    let back: THREE.Texture;

    const frontCanvas = createCanvas2D(PAW_COAT_TEXTURE_SIZE);
    const backCanvas = createCanvas2D(PAW_COAT_TEXTURE_SIZE);

    if (frontCanvas && backCanvas) {
      const [fc, fctx] = frontCanvas;
      const [bc, bctx] = backCanvas;
      paintFrontPawCoat(fctx, PAW_COAT_TEXTURE_SIZE, recipe, kind);
      paintBackPawCoat(bctx, PAW_COAT_TEXTURE_SIZE, recipe, kind);

      descriptor.frontSwatchRgb = sampleCentralBoxRgb(fctx, PAW_COAT_TEXTURE_SIZE, descriptor.frontSwatchRgb);
      descriptor.backSwatchRgb = sampleCentralBoxRgb(bctx, PAW_COAT_TEXTURE_SIZE, descriptor.backSwatchRgb);

      const fTex = new THREE.CanvasTexture(fc);
      fTex.colorSpace = THREE.SRGBColorSpace;
      fTex.wrapS = THREE.ClampToEdgeWrapping;
      fTex.wrapT = THREE.ClampToEdgeWrapping;
      fTex.anisotropy = 4;
      fTex.needsUpdate = true;

      const bTex = new THREE.CanvasTexture(bc);
      bTex.colorSpace = THREE.SRGBColorSpace;
      bTex.wrapS = THREE.ClampToEdgeWrapping;
      bTex.wrapT = THREE.ClampToEdgeWrapping;
      bTex.anisotropy = 4;
      bTex.needsUpdate = true;

      front = fTex;
      back = bTex;
    } else {
      front = createFallbackDataTexture(descriptor.frontSwatchRgb);
      back = createFallbackDataTexture(descriptor.backSwatchRgb);
    }

    return {
      catId: recipe.id,
      element: kind,
      front,
      back,
      descriptor,
    };
  };

  // Pre-build textures for all 27 catalog cats synchronously (256x256 Canvas2D takes ~15-40ms total)
  for (const cat of CAT_CATALOG) {
    const key = `${cat.id}:${cat.element}`;
    if (!cache.has(key)) {
      cache.set(key, buildPair(cat.id, cat.element));
    }
  }

  const getCatTextures = (catId: string | undefined, kind: TileKind): PawCoatTexturePair => {
    const recipe = resolveCatRecipe(catId, kind);
    const key = `${recipe.id}:${kind}`;
    let existing = cache.get(key);
    if (!existing) {
      existing = buildPair(recipe.id, kind);
      cache.set(key, existing);
    }
    return existing;
  };

  const getDescriptor = (catId: string | undefined, kind: TileKind): PawCoatDescriptor => {
    return getCatTextures(catId, kind).descriptor;
  };

  const computeAverageElementSwatches = (
    side: 'front' | 'back',
  ): Record<TileKind, [number, number, number]> => {
    const result = {} as Record<TileKind, [number, number, number]>;
    for (const kind of TILE_KINDS) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let count = 0;
      for (const pair of cache.values()) {
        if (pair.element !== kind) continue;
        const rgb = side === 'front' ? pair.descriptor.frontSwatchRgb : pair.descriptor.backSwatchRgb;
        sr += rgb[0];
        sg += rgb[1];
        sb += rgb[2];
        count++;
      }
      if (count > 0) {
        result[kind] = [Math.round(sr / count), Math.round(sg / count), Math.round(sb / count)];
      } else {
        result[kind] = [...ELEMENT_COLOR_ANCHORS[kind].swatchRgb];
      }
    }
    return result;
  };

  return {
    getCatTextures,
    getDescriptor,
    getAllDescriptors: () => Array.from(cache.values()).map((p) => p.descriptor),
    getBackSwatchRgbs: () => computeAverageElementSwatches('back'),
    getFrontSwatchRgbs: () => computeAverageElementSwatches('front'),
    bumpMap,
    shadowTexture,
    isReady: () => !disposed,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      for (const pair of cache.values()) {
        pair.front.dispose();
        pair.back.dispose();
      }
      cache.clear();
      bumpMap.dispose();
      shadowTexture.dispose();
    },
  };
}

export function disposePawCoatTextureBank(bank: PawCoatTextureBank): void {
  bank.dispose();
}
