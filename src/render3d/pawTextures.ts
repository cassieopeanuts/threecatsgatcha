import * as THREE from 'three';
import type { TileKind } from '../core/types.ts';

const TEXTURE_SIZE = 512;

function createCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for paw coat texture');
  }
  return [canvas, ctx];
}

function drawSunTabby(ctx: CanvasRenderingContext2D): void {
  const s = TEXTURE_SIZE;
  const grad = ctx.createRadialGradient(s * 0.5, s * 0.52, s * 0.06, s * 0.5, s * 0.5, s * 0.65);
  grad.addColorStop(0, '#ffe29c');
  grad.addColorStop(0.55, '#ffb247');
  grad.addColorStop(1, '#f07b16');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);

  // Soft cream belly sheen
  ctx.fillStyle = 'rgba(255, 245, 214, 0.45)';
  ctx.beginPath();
  ctx.ellipse(s * 0.5, s * 0.64, s * 0.2, s * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();

  // Bold curved ginger-russet tabby stripes from both sides
  ctx.lineCap = 'round';
  const stripeYs = [0.24, 0.38, 0.54, 0.7, 0.84];
  for (let i = 0; i < stripeYs.length; i++) {
    const y = s * stripeYs[i];
    const width = i % 2 === 0 ? 28 : 20;
    ctx.strokeStyle = i % 2 === 0 ? '#a83c05' : '#c9510c';
    ctx.lineWidth = width;

    // Left tabby arc
    ctx.beginPath();
    ctx.moveTo(s * 0.04, y - 24);
    ctx.quadraticCurveTo(s * 0.24, y - 6, s * 0.38, y + 18);
    ctx.stroke();

    // Right tabby arc
    ctx.beginPath();
    ctx.moveTo(s * 0.96, y - 24);
    ctx.quadraticCurveTo(s * 0.76, y - 6, s * 0.62, y + 18);
    ctx.stroke();
  }

  // Classic tabby "M" chevron at upper palm
  ctx.strokeStyle = '#8f2e02';
  ctx.lineWidth = 22;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(s * 0.34, s * 0.34);
  ctx.lineTo(s * 0.42, s * 0.22);
  ctx.lineTo(s * 0.5, s * 0.31);
  ctx.lineTo(s * 0.58, s * 0.22);
  ctx.lineTo(s * 0.66, s * 0.34);
  ctx.stroke();
}

function drawMintSpots(ctx: CanvasRenderingContext2D): void {
  const s = TEXTURE_SIZE;
  const grad = ctx.createLinearGradient(0, 0, s, s);
  grad.addColorStop(0, '#f7fcf7');
  grad.addColorStop(0.55, '#e8f9ef');
  grad.addColorStop(1, '#c9f0dd');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);

  const spots: Array<{ x: number; y: number; r: number; color: string }> = [
    { x: 0.22, y: 0.24, r: 0.085, color: '#27a376' },
    { x: 0.5, y: 0.2, r: 0.07, color: '#4dc99b' },
    { x: 0.78, y: 0.26, r: 0.08, color: '#1b855e' },
    { x: 0.34, y: 0.44, r: 0.095, color: '#37b889' },
    { x: 0.66, y: 0.42, r: 0.09, color: '#22966c' },
    { x: 0.16, y: 0.58, r: 0.075, color: '#61d4a8' },
    { x: 0.5, y: 0.6, r: 0.105, color: '#1e8a62' },
    { x: 0.84, y: 0.58, r: 0.075, color: '#44c293' },
    { x: 0.28, y: 0.8, r: 0.088, color: '#2ca679' },
    { x: 0.58, y: 0.84, r: 0.072, color: '#58cfa2' },
    { x: 0.76, y: 0.78, r: 0.085, color: '#1d7d59' },
  ];

  for (const spot of spots) {
    const cx = spot.x * s;
    const cy = spot.y * s;
    const radius = spot.r * s;

    ctx.fillStyle = spot.color;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    // Subtle cream inner highlight crescent
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.beginPath();
    ctx.arc(cx - radius * 0.26, cy - radius * 0.26, radius * 0.32, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBerryCalico(ctx: CanvasRenderingContext2D): void {
  const s = TEXTURE_SIZE;
  // Warm cream base
  ctx.fillStyle = '#fff3e8';
  ctx.fillRect(0, 0, s, s);

  const drawOrganicPatch = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    rot: number,
    color: string,
  ) => {
    ctx.save();
    ctx.translate(cx * s, cy * s);
    ctx.rotate(rot);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * s, ry * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(rx * s * 0.45, ry * s * 0.2, rx * s * 0.55, ry * s * 0.65, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Strawberry-ginger calico patches
  drawOrganicPatch(0.24, 0.28, 0.19, 0.14, -0.35, '#ff6a8d');
  drawOrganicPatch(0.75, 0.72, 0.2, 0.15, 0.45, '#f27830');
  drawOrganicPatch(0.42, 0.78, 0.16, 0.12, -0.2, '#ff85a1');

  // Deep espresso-obsidian calico patches
  drawOrganicPatch(0.74, 0.28, 0.18, 0.14, 0.3, '#2b1c2c');
  drawOrganicPatch(0.22, 0.68, 0.17, 0.15, -0.5, '#332134');
  drawOrganicPatch(0.54, 0.46, 0.11, 0.09, 0.2, '#241726');

  // Accent warm caramel dots
  drawOrganicPatch(0.5, 0.18, 0.09, 0.07, 0.1, '#f48c42');
}

function drawSkyMarble(ctx: CanvasRenderingContext2D): void {
  const s = TEXTURE_SIZE;
  const grad = ctx.createLinearGradient(0, 0, s, s);
  grad.addColorStop(0, '#eef9ff');
  grad.addColorStop(0.5, '#cceeff');
  grad.addColorStop(1, '#9cd9ff');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);

  const drawWave = (
    yBase: number,
    amp: number,
    freq: number,
    phase: number,
    thickness: number,
    color: string,
  ) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = thickness;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let x = -20; x <= s + 20; x += 12) {
      const t = x / s;
      const y = yBase * s + Math.sin(t * Math.PI * freq + phase) * (amp * s);
      if (x === -20) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };

  drawWave(0.18, 0.08, 2.2, 0.4, 34, 'rgba(30, 136, 229, 0.65)');
  drawWave(0.32, 0.1, 1.8, 1.7, 26, 'rgba(255, 255, 255, 0.85)');
  drawWave(0.46, 0.09, 2.4, 2.6, 40, 'rgba(14, 165, 233, 0.72)');
  drawWave(0.58, 0.07, 2.0, 0.9, 20, 'rgba(255, 255, 255, 0.9)');
  drawWave(0.72, 0.09, 2.1, 3.3, 36, 'rgba(37, 99, 235, 0.58)');
  drawWave(0.86, 0.07, 2.5, 1.4, 24, 'rgba(56, 189, 248, 0.75)');
}

function drawPlumGalaxy(ctx: CanvasRenderingContext2D): void {
  const s = TEXTURE_SIZE;
  const grad = ctx.createRadialGradient(s * 0.5, s * 0.5, s * 0.04, s * 0.5, s * 0.5, s * 0.68);
  grad.addColorStop(0, '#441a75');
  grad.addColorStop(0.5, '#241046');
  grad.addColorStop(1, '#100723');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);

  // Swirling nebula ribbons
  ctx.save();
  ctx.translate(s * 0.5, s * 0.5);
  for (let arm = 0; arm < 3; arm++) {
    ctx.save();
    ctx.rotate((arm * Math.PI * 2) / 3);
    const armGrad = ctx.createLinearGradient(0, 0, s * 0.45, 0);
    armGrad.addColorStop(0, 'rgba(232, 121, 249, 0.72)');
    armGrad.addColorStop(0.6, 'rgba(139, 92, 246, 0.48)');
    armGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.strokeStyle = armGrad;
    ctx.lineWidth = 42;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let t = 0.05; t <= 1; t += 0.05) {
      const angle = t * 2.7;
      const r = t * s * 0.44;
      const x = Math.cos(angle) * r;
      const y = Math.sin(angle) * r;
      if (t === 0.05) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Crisp 4-point sparkles & stars
  const drawStar = (x: number, y: number, size: number, color: string) => {
    const cx = x * s;
    const cy = y * s;
    const r = size * s;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.quadraticCurveTo(cx, cy, cx + r, cy);
    ctx.quadraticCurveTo(cx, cy, cx, cy + r);
    ctx.quadraticCurveTo(cx, cy, cx - r, cy);
    ctx.quadraticCurveTo(cx, cy, cx, cy - r);
    ctx.fill();
  };

  const stars: Array<[number, number, number, string]> = [
    [0.24, 0.28, 0.045, '#fff3b0'],
    [0.72, 0.24, 0.05, '#e0f7ff'],
    [0.5, 0.5, 0.06, '#ffffff'],
    [0.3, 0.7, 0.048, '#ffd6ff'],
    [0.76, 0.68, 0.042, '#fff3b0'],
    [0.42, 0.34, 0.03, '#c4f1ff'],
    [0.62, 0.58, 0.032, '#fff9d6'],
    [0.2, 0.48, 0.028, '#ffffff'],
    [0.82, 0.46, 0.028, '#f5d0fe'],
    [0.48, 0.82, 0.034, '#bae6fd'],
  ];

  for (const [x, y, sz, col] of stars) {
    drawStar(x, y, sz, col);
  }

  // Fine stardust dots
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  for (let i = 0; i < 36; i++) {
    const px = ((i * 73 + 19) % 100) / 100;
    const py = ((i * 137 + 41) % 100) / 100;
    const r = 1.5 + (i % 3) * 1.1;
    ctx.beginPath();
    ctx.arc(px * s, py * s, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function createPawCoatTexture(kind: TileKind): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas();

  switch (kind) {
    case 'sun':
      drawSunTabby(ctx);
      break;
    case 'mint':
      drawMintSpots(ctx);
      break;
    case 'berry':
      drawBerryCalico(ctx);
      break;
    case 'sky':
      drawSkyMarble(ctx);
      break;
    case 'plum':
      drawPlumGalaxy(ctx);
      break;
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
