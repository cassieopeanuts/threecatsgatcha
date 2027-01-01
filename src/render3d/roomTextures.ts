import * as THREE from 'three';

/**
 * Procedural CanvasTexture helpers (`src/render3d/roomTextures.ts`)
 * -----------------------------------------------------------------
 * Generates warm storybook surface grain, braided rugs, subtle wallpaper,
 * cobblestone paths, grass/moss terrain, roof shingles, framed cat portraits,
 * procedural bump & roughness maps, soft corner/baseboard ambient-occlusion decals,
 * sunlit floor projections, and deep parallax exterior sky gradients.
 */

export interface PbrCanvasTextureSet {
  map: THREE.Texture;
  bumpMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

function makeCanvas(
  w: number,
  h: number,
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

function makeFallbackTexture(
  hex: string,
  alpha = 255,
  linear = false,
): THREE.DataTexture {
  const c = new THREE.Color(hex);
  const data = new Uint8Array([
    Math.round(c.r * 255),
    Math.round(c.g * 255),
    Math.round(c.b * 255),
    alpha,
  ]);
  const tex = new THREE.DataTexture(data, 1, 1);
  tex.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function finalizeCanvasTexture(
  canvas: HTMLCanvasElement,
  options: {
    linear?: boolean;
    repeatX?: number;
    repeatY?: number;
    wrap?: boolean;
  } = {},
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (options.wrap) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
  }
  tex.needsUpdate = true;
  return tex;
}

export function createWoodPlankTexture(
  baseHex: string,
  grainHex: string,
  seamHex: string,
): THREE.Texture {
  const size = 512;
  const made = makeCanvas(size, size);
  if (!made) return makeFallbackTexture(baseHex);
  const { canvas, ctx } = made;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const plankCount = 8;
  const plankH = size / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const y = i * plankH;
    // Slight warm brightness alternation per plank
    ctx.fillStyle =
      i % 2 === 0 ? 'rgba(255,248,235,0.08)' : 'rgba(65,34,14,0.075)';
    ctx.fillRect(0, y, size, plankH);

    // Subtle knot rings on alternate planks
    if (i % 3 === 1) {
      const kx = ((i * 197 + 120) % (size - 120)) + 60;
      const ky = y + plankH * 0.52;
      ctx.strokeStyle = grainHex;
      ctx.globalAlpha = 0.24;
      for (let r = 4; r <= 12; r += 4) {
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(kx, ky, r * 1.9, r * 0.65, 0.08, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // Organic horizontal wood grain streaks
    ctx.strokeStyle = grainHex;
    ctx.globalAlpha = 0.24;
    for (let g = 0; g < 14; g++) {
      const gy = y + 3 + (g * plankH) / 14 + Math.sin(i * 3.1 + g) * 2.5;
      ctx.lineWidth = 1.1 + (g % 3) * 0.7;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(
        size * 0.33,
        gy + Math.sin(i + g * 1.3) * 3.5,
        size * 0.66,
        gy - Math.cos(i * 1.7 + g) * 3.0,
        size,
        gy,
      );
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Horizontal plank bevel seam
    ctx.fillStyle = seamHex;
    ctx.globalAlpha = 0.48;
    ctx.fillRect(0, y, size, 3);
    ctx.fillStyle = 'rgba(255,250,238,0.18)';
    ctx.fillRect(0, y + 3, size, 1.5);
    ctx.globalAlpha = 1;

    // Staggered vertical plank butt-joints
    const jointX = ((i * 173 + 90) % (size - 80)) + 40;
    ctx.fillStyle = seamHex;
    ctx.globalAlpha = 0.38;
    ctx.fillRect(jointX, y, 2.5, plankH);
    ctx.globalAlpha = 1;
  }

  return finalizeCanvasTexture(canvas, { wrap: true, repeatX: 2, repeatY: 2 });
}

export function createWoodPlankSurfaceMaps(): {
  bumpMap: THREE.Texture;
  roughnessMap: THREE.Texture;
} {
  const size = 256;
  const madeBump = makeCanvas(size, size);
  const madeRough = makeCanvas(size, size);
  if (!madeBump || !madeRough) {
    return {
      bumpMap: makeFallbackTexture('#808080', 255, true),
      roughnessMap: makeFallbackTexture('#7a7a7a', 255, true),
    };
  }

  const { canvas: bCan, ctx: bCtx } = madeBump;
  const { canvas: rCan, ctx: rCtx } = madeRough;

  bCtx.fillStyle = '#a8a8a8';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#707070';
  rCtx.fillRect(0, 0, size, size);

  const plankCount = 8;
  const plankH = size / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const y = i * plankH;
    // Slight roughness variation across planks
    rCtx.fillStyle = i % 2 === 0 ? '#686868' : '#7a7a7a';
    rCtx.fillRect(0, y, size, plankH);

    // Subtle grain height & roughness streaks
    for (let g = 0; g < 10; g++) {
      const gy = y + 3 + (g * plankH) / 10;
      bCtx.strokeStyle = g % 2 === 0 ? '#909090' : '#bababa';
      bCtx.lineWidth = 1.2;
      bCtx.beginPath();
      bCtx.moveTo(0, gy);
      bCtx.lineTo(size, gy + Math.sin(i + g) * 2);
      bCtx.stroke();

      rCtx.strokeStyle = g % 2 === 0 ? '#8a8a8a' : '#5c5c5c';
      rCtx.lineWidth = 1.0;
      rCtx.beginPath();
      rCtx.moveTo(0, gy);
      rCtx.lineTo(size, gy + Math.sin(i + g) * 2);
      rCtx.stroke();
    }

    // Deep recessed plank seam (dark bump = recessed, bright roughness = matte crevice)
    bCtx.fillStyle = '#242424';
    bCtx.fillRect(0, y, size, 2.5);
    rCtx.fillStyle = '#d4d4d4';
    rCtx.fillRect(0, y, size, 2.5);

    const jointX = ((i * 86 + 45) % (size - 40)) + 20;
    bCtx.fillStyle = '#2c2c2c';
    bCtx.fillRect(jointX, y, 2, plankH);
    rCtx.fillStyle = '#cccccc';
    rCtx.fillRect(jointX, y, 2, plankH);
  }

  return {
    bumpMap: finalizeCanvasTexture(bCan, {
      linear: true,
      wrap: true,
      repeatX: 2,
      repeatY: 2,
    }),
    roughnessMap: finalizeCanvasTexture(rCan, {
      linear: true,
      wrap: true,
      repeatX: 2,
      repeatY: 2,
    }),
  };
}

export function createWallpaperTexture(
  baseHex: string,
  stripeHex: string,
): THREE.Texture {
  const size = 256;
  const made = makeCanvas(size, size);
  if (!made) return makeFallbackTexture(baseHex);
  const { canvas, ctx } = made;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle vertical storybook stripes with delicate edge trim
  ctx.fillStyle = stripeHex;
  ctx.globalAlpha = 0.16;
  for (let x = 0; x < size; x += 32) {
    ctx.fillRect(x, 0, 14, size);
    ctx.fillRect(x + 16, 0, 2, size);
  }

  // Soft plaster stipple & woven linen texture
  for (let i = 0; i < 260; i++) {
    const px = (i * 73) % size;
    const py = (i * 137) % size;
    ctx.fillStyle =
      i % 2 === 0 ? 'rgba(255,255,255,0.24)' : 'rgba(90,56,30,0.09)';
    ctx.fillRect(px, py, 2, 2);
  }
  ctx.globalAlpha = 1;

  return finalizeCanvasTexture(canvas, { wrap: true, repeatX: 3, repeatY: 2 });
}

export function createWallpaperSurfaceMaps(): {
  bumpMap: THREE.Texture;
  roughnessMap: THREE.Texture;
} {
  const size = 128;
  const madeBump = makeCanvas(size, size);
  const madeRough = makeCanvas(size, size);
  if (!madeBump || !madeRough) {
    return {
      bumpMap: makeFallbackTexture('#808080', 255, true),
      roughnessMap: makeFallbackTexture('#c8c8c8', 255, true),
    };
  }
  const { canvas: bCan, ctx: bCtx } = madeBump;
  const { canvas: rCan, ctx: rCtx } = madeRough;

  bCtx.fillStyle = '#848484';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#c4c4c4';
  rCtx.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 16) {
    bCtx.fillStyle = '#929292';
    bCtx.fillRect(x, 0, 7, size);
    rCtx.fillStyle = '#b4b4b4';
    rCtx.fillRect(x, 0, 7, size);
  }

  for (let i = 0; i < 200; i++) {
    const px = (i * 47) % size;
    const py = (i * 89) % size;
    bCtx.fillStyle = i % 2 === 0 ? '#9c9c9c' : '#6c6c6c';
    bCtx.fillRect(px, py, 2, 2);
  }

  return {
    bumpMap: finalizeCanvasTexture(bCan, {
      linear: true,
      wrap: true,
      repeatX: 3,
      repeatY: 2,
    }),
    roughnessMap: finalizeCanvasTexture(rCan, {
      linear: true,
      wrap: true,
      repeatX: 3,
      repeatY: 2,
    }),
  };
}

export function createBraidedRugTexture(
  baseHex: string,
  ringLightHex: string,
  ringDarkHex: string,
): THREE.Texture {
  const size = 512;
  const made = makeCanvas(size, size);
  if (!made) return makeFallbackTexture(baseHex);
  const { canvas, ctx } = made;
  const half = size * 0.5;

  const rad = ctx.createRadialGradient(half, half, 12, half, half, half);
  rad.addColorStop(0, ringLightHex);
  rad.addColorStop(0.58, baseHex);
  rad.addColorStop(0.86, ringDarkHex);
  rad.addColorStop(1, ringLightHex);
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);

  // Concentric braided knit rings
  for (let r = 24; r < half - 8; r += 20) {
    ctx.beginPath();
    ctx.arc(half, half, r, 0, Math.PI * 2);
    ctx.strokeStyle =
      r % 40 === 0 ? 'rgba(255,255,255,0.24)' : 'rgba(70,38,20,0.14)';
    ctx.lineWidth = 4.5;
    ctx.setLineDash([11, 6]);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  return finalizeCanvasTexture(canvas);
}

export function createBraidedRugSurfaceMaps(): {
  bumpMap: THREE.Texture;
  roughnessMap: THREE.Texture;
} {
  const size = 256;
  const madeBump = makeCanvas(size, size);
  const madeRough = makeCanvas(size, size);
  if (!madeBump || !madeRough) {
    return {
      bumpMap: makeFallbackTexture('#808080', 255, true),
      roughnessMap: makeFallbackTexture('#d0d0d0', 255, true),
    };
  }
  const { canvas: bCan, ctx: bCtx } = madeBump;
  const { canvas: rCan, ctx: rCtx } = madeRough;
  const half = size * 0.5;

  bCtx.fillStyle = '#6e6e6e';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#cfcfcf';
  rCtx.fillRect(0, 0, size, size);

  for (let r = 12; r < half - 4; r += 10) {
    bCtx.beginPath();
    bCtx.arc(half, half, r, 0, Math.PI * 2);
    bCtx.strokeStyle = '#bcbcbc';
    bCtx.lineWidth = 3;
    bCtx.setLineDash([6, 4]);
    bCtx.stroke();

    rCtx.beginPath();
    rCtx.arc(half, half, r, 0, Math.PI * 2);
    rCtx.strokeStyle = '#e6e6e6';
    rCtx.lineWidth = 2.5;
    rCtx.setLineDash([6, 4]);
    rCtx.stroke();
  }
  bCtx.setLineDash([]);
  rCtx.setLineDash([]);

  return {
    bumpMap: finalizeCanvasTexture(bCan, { linear: true }),
    roughnessMap: finalizeCanvasTexture(rCan, { linear: true }),
  };
}

/**
 * Procedural cobblestone path & courtyard textures (diffuse + bump + roughness).
 */
export function createCobblestoneTextures(
  stoneHex = '#cbbba4',
  mortarHex = '#7c6a58',
  repeatX = 2,
  repeatY = 2,
): PbrCanvasTextureSet {
  const size = 256;
  const madeDiff = makeCanvas(size, size);
  const madeBump = makeCanvas(size, size);
  const madeRough = makeCanvas(size, size);
  if (!madeDiff || !madeBump || !madeRough) {
    return {
      map: makeFallbackTexture(stoneHex),
      bumpMap: makeFallbackTexture('#808080', 255, true),
      roughnessMap: makeFallbackTexture('#b8b8b8', 255, true),
    };
  }

  const { canvas: dCan, ctx: dCtx } = madeDiff;
  const { canvas: bCan, ctx: bCtx } = madeBump;
  const { canvas: rCan, ctx: rCtx } = madeRough;

  dCtx.fillStyle = mortarHex;
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#282828';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e2e2e2';
  rCtx.fillRect(0, 0, size, size);

  const stoneCol = new THREE.Color(stoneHex);
  const rows = 5;
  const cols = 4;
  const cellH = size / rows;
  const cellW = size / cols;

  for (let row = 0; row < rows; row++) {
    const offset = row % 2 === 1 ? cellW * 0.5 : 0;
    for (let col = -1; col <= cols; col++) {
      const seed = ((row * 31 + (col + 2) * 17) % 13) / 13;
      const cx = col * cellW + offset + cellW * 0.5 + (seed - 0.5) * 6;
      const cy = row * cellH + cellH * 0.5 + (seed - 0.5) * 4;
      const rx = cellW * (0.37 + seed * 0.06);
      const ry = cellH * (0.36 + (1 - seed) * 0.05);

      const tinted = stoneCol.clone();
      tinted.offsetHSL((seed - 0.5) * 0.03, 0, (seed - 0.5) * 0.12);
      dCtx.fillStyle = `#${tinted.getHexString()}`;
      dCtx.beginPath();
      dCtx.ellipse(cx, cy, rx, ry, (seed - 0.5) * 0.25, 0, Math.PI * 2);
      dCtx.fill();

      // Highlight bevel on top edge
      dCtx.strokeStyle = 'rgba(255,248,236,0.28)';
      dCtx.lineWidth = 2;
      dCtx.stroke();

      // Bump: raised stone dome
      const bGrad = bCtx.createRadialGradient(cx, cy, rx * 0.2, cx, cy, rx);
      bGrad.addColorStop(0, '#dadada');
      bGrad.addColorStop(0.8, '#a0a0a0');
      bGrad.addColorStop(1, '#3c3c3c');
      bCtx.fillStyle = bGrad;
      bCtx.beginPath();
      bCtx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      bCtx.fill();

      // Roughness: polished top of cobbles vs matte mortar
      rCtx.fillStyle = `rgb(${120 + Math.round(seed * 35)},${120 + Math.round(seed * 35)},${120 + Math.round(seed * 35)})`;
      rCtx.beginPath();
      rCtx.ellipse(cx, cy, rx * 0.9, ry * 0.9, 0, 0, Math.PI * 2);
      rCtx.fill();
    }
  }

  return {
    map: finalizeCanvasTexture(dCan, { wrap: true, repeatX, repeatY }),
    bumpMap: finalizeCanvasTexture(bCan, {
      linear: true,
      wrap: true,
      repeatX,
      repeatY,
    }),
    roughnessMap: finalizeCanvasTexture(rCan, {
      linear: true,
      wrap: true,
      repeatX,
      repeatY,
    }),
  };
}

/**
 * Procedural grass & moss terrain textures (diffuse + bump + roughness).
 */
export function createGrassMossTextures(
  baseHex = '#7bc47f',
  mossHex = '#59a667',
  repeatX = 3,
  repeatY = 3,
): PbrCanvasTextureSet {
  const size = 256;
  const madeDiff = makeCanvas(size, size);
  const madeBump = makeCanvas(size, size);
  const madeRough = makeCanvas(size, size);
  if (!madeDiff || !madeBump || !madeRough) {
    return {
      map: makeFallbackTexture(baseHex),
      bumpMap: makeFallbackTexture('#808080', 255, true),
      roughnessMap: makeFallbackTexture('#d8d8d8', 255, true),
    };
  }

  const { canvas: dCan, ctx: dCtx } = madeDiff;
  const { canvas: bCan, ctx: bCtx } = madeBump;
  const { canvas: rCan, ctx: rCtx } = madeRough;

  dCtx.fillStyle = baseHex;
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);

  // Soft mossy patches
  for (let i = 0; i < 24; i++) {
    const px = ((i * 89 + 31) % size);
    const py = ((i * 131 + 17) % size);
    const rad = 18 + (i % 5) * 8;
    dCtx.fillStyle = mossHex;
    dCtx.globalAlpha = 0.25 + (i % 3) * 0.08;
    dCtx.beginPath();
    dCtx.arc(px, py, rad, 0, Math.PI * 2);
    dCtx.fill();

    bCtx.fillStyle = i % 2 === 0 ? '#9c9c9c' : '#646464';
    bCtx.globalAlpha = 0.35;
    bCtx.beginPath();
    bCtx.arc(px, py, rad * 0.85, 0, Math.PI * 2);
    bCtx.fill();
  }
  dCtx.globalAlpha = 1;
  bCtx.globalAlpha = 1;

  // Stylized grass tufts & clover flecks
  for (let i = 0; i < 160; i++) {
    const gx = (i * 53 + 11) % size;
    const gy = (i * 97 + 29) % size;
    dCtx.strokeStyle =
      i % 3 === 0 ? 'rgba(255,250,210,0.34)' : 'rgba(34,88,42,0.28)';
    dCtx.lineWidth = 1.6;
    dCtx.beginPath();
    dCtx.moveTo(gx, gy);
    dCtx.lineTo(gx - 2, gy - 6);
    dCtx.moveTo(gx, gy);
    dCtx.lineTo(gx + 3, gy - 5);
    dCtx.stroke();

    bCtx.fillStyle = '#bababa';
    bCtx.fillRect(gx, gy - 4, 2, 4);
  }

  return {
    map: finalizeCanvasTexture(dCan, { wrap: true, repeatX, repeatY }),
    bumpMap: finalizeCanvasTexture(bCan, {
      linear: true,
      wrap: true,
      repeatX,
      repeatY,
    }),
    roughnessMap: finalizeCanvasTexture(rCan, {
      linear: true,
      wrap: true,
      repeatX,
      repeatY,
    }),
  };
}

/**
 * Procedural scalloped clay/slate roof shingle textures (diffuse + bump + roughness).
 */
export function createRoofShingleTextures(
  shingleHex = '#c8644f',
  shadowHex = '#8c3b2c',
  repeatX = 3,
  repeatY = 3,
): PbrCanvasTextureSet {
  const size = 256;
  const madeDiff = makeCanvas(size, size);
  const madeBump = makeCanvas(size, size);
  const madeRough = makeCanvas(size, size);
  if (!madeDiff || !madeBump || !madeRough) {
    return {
      map: makeFallbackTexture(shingleHex),
      bumpMap: makeFallbackTexture('#808080', 255, true),
      roughnessMap: makeFallbackTexture('#a8a8a8', 255, true),
    };
  }

  const { canvas: dCan, ctx: dCtx } = madeDiff;
  const { canvas: bCan, ctx: bCtx } = madeBump;
  const { canvas: rCan, ctx: rCtx } = madeRough;

  dCtx.fillStyle = shingleHex;
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#a0a0a0';
  rCtx.fillRect(0, 0, size, size);

  const baseCol = new THREE.Color(shingleHex);
  const rows = 8;
  const cols = 6;
  const rowH = size / rows;
  const colW = size / cols;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const offset = r % 2 === 1 ? colW * 0.5 : 0;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      const seed = ((r * 19 + (c + 2) * 29) % 11) / 11;
      const tileCol = baseCol.clone();
      tileCol.offsetHSL((seed - 0.5) * 0.02, 0, (seed - 0.5) * 0.1);
      dCtx.fillStyle = `#${tileCol.getHexString()}`;
      dCtx.beginPath();
      dCtx.moveTo(x + 1, y);
      dCtx.lineTo(x + colW - 1, y);
      dCtx.lineTo(x + colW - 1, y + rowH * 0.72);
      dCtx.arc(
        x + colW * 0.5,
        y + rowH * 0.72,
        colW * 0.48,
        0,
        Math.PI,
      );
      dCtx.closePath();
      dCtx.fill();

      dCtx.strokeStyle = shadowHex;
      dCtx.lineWidth = 2;
      dCtx.stroke();

      // Bump gradient top-to-bottom per shingle for overlapping step feel
      const bGrad = bCtx.createLinearGradient(0, y, 0, y + rowH);
      bGrad.addColorStop(0, '#5a5a5a');
      bGrad.addColorStop(0.75, '#cecece');
      bGrad.addColorStop(1, '#262626');
      bCtx.fillStyle = bGrad;
      bCtx.fillRect(x + 1, y, colW - 2, rowH - 1);

      rCtx.fillStyle = seed > 0.5 ? '#969696' : '#aeaeae';
      rCtx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
    }
  }

  return {
    map: finalizeCanvasTexture(dCan, { wrap: true, repeatX, repeatY }),
    bumpMap: finalizeCanvasTexture(bCan, {
      linear: true,
      wrap: true,
      repeatX,
      repeatY,
    }),
    roughnessMap: finalizeCanvasTexture(rCan, {
      linear: true,
      wrap: true,
      repeatX,
      repeatY,
    }),
  };
}

/**
 * Framed cozy cat portrait wall art canvas texture.
 */
export function createFramedCatPortraitTexture(
  bgHex = '#fff1dd',
  coatHex = '#eb9b4f',
  accentHex = '#eb6b8d',
): THREE.Texture {
  const size = 256;
  const made = makeCanvas(size, size);
  if (!made) return makeFallbackTexture(bgHex);
  const { canvas, ctx } = made;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(130, 82, 46, 0.28)';
  ctx.lineWidth = 8;
  ctx.strokeRect(14, 14, size - 28, size - 28);

  // Little scarf/collar accent
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.ellipse(128, 198, 44, 24, 0, Math.PI, Math.PI * 2);
  ctx.fill();

  // Ears
  ctx.fillStyle = coatHex;
  ctx.beginPath();
  ctx.moveTo(74, 114);
  ctx.lineTo(84, 58);
  ctx.lineTo(116, 94);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(182, 114);
  ctx.lineTo(172, 58);
  ctx.lineTo(140, 94);
  ctx.closePath();
  ctx.fill();

  // Inner ears
  ctx.fillStyle = '#f5a9bc';
  ctx.beginPath();
  ctx.moveTo(82, 108);
  ctx.lineTo(88, 72);
  ctx.lineTo(108, 94);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(174, 108);
  ctx.lineTo(168, 72);
  ctx.lineTo(148, 94);
  ctx.closePath();
  ctx.fill();

  // Head
  ctx.fillStyle = coatHex;
  ctx.beginPath();
  ctx.ellipse(128, 134, 56, 48, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyes & cute nose
  ctx.fillStyle = '#33221a';
  ctx.beginPath();
  ctx.arc(106, 130, 7, 0, Math.PI * 2);
  ctx.arc(150, 130, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(104, 128, 2.5, 0, Math.PI * 2);
  ctx.arc(148, 128, 2.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f07894';
  ctx.beginPath();
  ctx.ellipse(128, 144, 6, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  return finalizeCanvasTexture(canvas);
}

/**
 * Linear alpha-gradient ambient occlusion decal (dark at v=0, transparent at v=1).
 * Place along wall-floor seams, wall corners, and ceiling edges for instant 3D depth!
 */
export function createCornerAoTexture(
  tintRgb = '42, 20, 12',
  maxAlpha = 0.36,
): THREE.Texture {
  const w = 32;
  const h = 128;
  const made = makeCanvas(w, h);
  if (!made) return makeFallbackTexture('#000000', 0);
  const { canvas, ctx } = made;

  const grad = ctx.createLinearGradient(0, h, 0, 0);
  grad.addColorStop(0, `rgba(${tintRgb}, ${maxAlpha})`);
  grad.addColorStop(0.35, `rgba(${tintRgb}, ${maxAlpha * 0.42})`);
  grad.addColorStop(1, `rgba(${tintRgb}, 0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft radial light pool texture projected onto the floor under windows or lamps.
 */
export function createLightPoolTexture(
  innerRgba: string,
  outerRgba: string,
): THREE.Texture {
  const size = 256;
  const made = makeCanvas(size, size);
  if (!made) return makeFallbackTexture('#ffffff', 0);
  const { canvas, ctx } = made;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 10, half, half, half);
  grad.addColorStop(0, innerRgba);
  grad.addColorStop(0.55, outerRgba);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  return finalizeCanvasTexture(canvas);
}

/**
 * Smooth vertical sky gradient texture for the deep 3D window diorama backdrop.
 */
export function createSkyGradientTexture(
  topHex: string,
  midHex: string,
  bottomHex: string,
): THREE.Texture {
  const w = 64;
  const h = 256;
  const made = makeCanvas(w, h);
  if (!made) return makeFallbackTexture(midHex);
  const { canvas, ctx } = made;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, topHex);
  grad.addColorStop(0.58, midHex);
  grad.addColorStop(1, bottomHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  return finalizeCanvasTexture(canvas);
}

/**
 * Framed cozy paw-print wall art canvas texture.
 */
export function createPawArtTexture(
  bgHex: string,
  accentHex: string,
): THREE.Texture {
  const size = 256;
  const made = makeCanvas(size, size);
  if (!made) return makeFallbackTexture(bgHex);
  const { canvas, ctx } = made;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, size - 36, size - 36);

  ctx.fillStyle = accentHex;
  // Palm pad
  ctx.beginPath();
  ctx.ellipse(128, 152, 42, 34, 0, 0, Math.PI * 2);
  ctx.fill();
  // 4 toe beans
  const toes: Array<[number, number, number, number, number]> = [
    [80, 108, 15, 20, -0.35],
    [112, 86, 15, 21, -0.12],
    [146, 86, 15, 21, 0.12],
    [176, 108, 15, 20, 0.35],
  ];
  for (const [tx, ty, rx, ry, rot] of toes) {
    ctx.beginPath();
    ctx.ellipse(tx, ty, rx, ry, rot, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeCanvasTexture(canvas);
}
