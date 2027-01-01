import type { TileKind } from '../../core/types.ts';

export interface MiniGameHooks {
  onScoreChange: (score: number) => void;
  onGameOver: (finalScore: number, won?: boolean) => void;
  catColorHex?: string;
  catElement?: TileKind;
  spinScoreTarget?: number;
  locale?: 'ru' | 'en';
}

export interface MiniGameController {
  start(): void;
  destroy(): void;
  getScore(): number;
  getTitle?(): string;
}

export interface ArcadeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export const ELEMENT_FUR_HEX: Record<TileKind, string> = {
  sun: '#ffb95e',
  mint: '#88dfc0',
  berry: '#ffa0c4',
  sky: '#8fc8ff',
  plum: '#c69eff',
};

export function spawnBurstParticles(
  list: ArcadeParticle[],
  x: number,
  y: number,
  color: string,
  count = 8,
  speed = 95,
): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const spd = speed * (0.45 + Math.random() * 0.75);
    const maxLife = 0.32 + Math.random() * 0.24;
    list.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      life: maxLife,
      maxLife,
      size: 2.2 + Math.random() * 2.5,
      color,
    });
  }
}

export function updateAndDrawParticles(
  ctx: CanvasRenderingContext2D,
  list: ArcadeParticle[],
  dt: number,
): ArcadeParticle[] {
  const alive: ArcadeParticle[] = [];
  for (const pt of list) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 120 * dt;
    pt.life -= dt;
    if (pt.life > 0) {
      alive.push(pt);
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  return alive;
}

export function drawGridOverlay(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  step = 28,
  color = 'rgba(255, 255, 255, 0.14)',
  offsetX = 0,
  offsetY = 0,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  const sx = ((offsetX % step) + step) % step;
  const sy = ((offsetY % step) + step) % step;
  for (let x = -step + sx; x < W + step; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = -step + sy; y < H + step; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws the on-canvas Win Target progress bar at the top center of the CRT screen.
 */
export function drawWinTargetBar(
  ctx: CanvasRenderingContext2D,
  W: number,
  score: number,
  target: number,
  locale: 'ru' | 'en' = 'en',
): void {
  const safeTarget = Math.max(1, target);
  const ratio = Math.min(1, Math.max(0, score / safeTarget));
  const won = score >= safeTarget;
  const barW = Math.min(156, W * 0.5);
  const barH = 12;
  const bx = (W - barW) * 0.5;
  const by = 8;

  ctx.save();
  ctx.fillStyle = 'rgba(16, 24, 42, 0.62)';
  ctx.beginPath();
  ctx.roundRect(bx - 2, by - 2, barW + 4, barH + 4, 9);
  ctx.fill();

  const fillGrad = ctx.createLinearGradient(bx, by, bx + barW, by);
  if (won) {
    fillGrad.addColorStop(0, '#3ee8a6');
    fillGrad.addColorStop(1, '#ffd447');
  } else {
    fillGrad.addColorStop(0, '#ff6ea8');
    fillGrad.addColorStop(1, '#ffbe26');
  }
  ctx.fillStyle = fillGrad;
  if (ratio > 0) {
    ctx.beginPath();
    ctx.roundRect(bx, by, Math.max(6, barW * ratio), barH, 7);
    ctx.fill();
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 9.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = won
    ? locale === 'ru'
      ? `★ ЦЕЛЬ ${safeTarget} ✓`
      : `★ TARGET ${safeTarget} ✓`
    : locale === 'ru'
      ? `ЦЕЛЬ: ${score}/${safeTarget}`
      : `GOAL: ${score}/${safeTarget}`;
  ctx.fillText(label, W * 0.5, by + barH * 0.5 + 0.5);
  ctx.restore();
}

export function drawEndFeedbackOverlay(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  won: boolean,
  score: number,
  target: number,
  locale: 'ru' | 'en' = 'en',
): void {
  ctx.save();
  ctx.fillStyle = won ? 'rgba(18, 62, 48, 0.42)' : 'rgba(54, 18, 32, 0.42)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = '900 18px system-ui, sans-serif';
  ctx.fillStyle = won ? '#7affc2' : '#ff98b4';
  const title = won
    ? locale === 'ru'
      ? 'ПОБЕДА!'
      : 'VICTORY!'
    : locale === 'ru'
      ? 'ПОРАЖЕНИЕ'
      : 'DEFEAT';
  ctx.fillText(title, W * 0.5, H * 0.42);
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${score} / ${target}`, W * 0.5, H * 0.52);
  ctx.restore();
}

/**
 * Draws a cute chubby animated retro-toy cat face/body on Canvas.
 */
export function drawRetroCat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  furHex = '#ffb95e',
  opts: { facing?: 1 | -1; blink?: boolean; happy?: boolean; hop?: number } = {},
): void {
  const facing = opts.facing ?? 1;
  ctx.save();
  ctx.translate(x, y - (opts.hop ?? 0));
  ctx.scale(facing, 1);

  // Soft drop aura
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.06, 0, Math.PI * 2);
  ctx.fill();

  // Tail wag
  ctx.strokeStyle = furHex;
  ctx.lineWidth = Math.max(3, r * 0.3);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-r * 0.72, r * 0.25);
  ctx.quadraticCurveTo(-r * 1.25, -r * 0.1, -r * 1.05, -r * 0.65);
  ctx.stroke();

  // Ears
  ctx.fillStyle = furHex;
  ctx.strokeStyle = '#4e2d18';
  ctx.lineWidth = 2;
  const ear = (ex: number) => {
    ctx.beginPath();
    ctx.moveTo(ex - r * 0.34, -r * 0.35);
    ctx.lineTo(ex, -r * 1.12);
    ctx.lineTo(ex + r * 0.34, -r * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ff9bb8';
    ctx.beginPath();
    ctx.moveTo(ex - r * 0.16, -r * 0.44);
    ctx.lineTo(ex, -r * 0.86);
    ctx.lineTo(ex + r * 0.16, -r * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = furHex;
  };
  ear(-r * 0.45);
  ear(r * 0.45);

  // Body / head blob
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.96, r * 0.82, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Belly patch
  ctx.fillStyle = '#fff5e4';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.28, r * 0.52, r * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyes
  ctx.fillStyle = '#2d1c12';
  if (opts.happy) {
    ctx.strokeStyle = '#2d1c12';
    ctx.lineWidth = 2.2;
    [-r * 0.32, r * 0.32].forEach((ex) => {
      ctx.beginPath();
      ctx.arc(ex, -r * 0.08, r * 0.14, Math.PI, 0);
      ctx.stroke();
    });
  } else if (opts.blink) {
    ctx.fillRect(-r * 0.42, -r * 0.12, r * 0.22, 2.5);
    ctx.fillRect(r * 0.2, -r * 0.12, r * 0.22, 2.5);
  } else {
    ctx.beginPath();
    ctx.arc(-r * 0.3, -r * 0.12, r * 0.13, 0, Math.PI * 2);
    ctx.arc(r * 0.3, -r * 0.12, r * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-r * 0.34, -r * 0.17, r * 0.05, 0, Math.PI * 2);
    ctx.arc(r * 0.26, -r * 0.17, r * 0.05, 0, Math.PI * 2);
    ctx.fill();
  }

  // Blush cheeks
  ctx.fillStyle = 'rgba(255, 118, 155, 0.55)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.52, r * 0.06, r * 0.16, r * 0.09, 0, 0, Math.PI * 2);
  ctx.ellipse(r * 0.52, r * 0.06, r * 0.16, r * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();

  // Nose
  ctx.fillStyle = '#ff6b98';
  ctx.beginPath();
  ctx.moveTo(-r * 0.09, r * 0.03);
  ctx.lineTo(r * 0.09, r * 0.03);
  ctx.lineTo(0, r * 0.13);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

export function drawFishSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color = '#ff8c42',
): void {
  ctx.save();
  ctx.translate(x, y);
  // Subtle glow halo
  ctx.fillStyle = 'rgba(255, 255, 210, 0.25)';
  ctx.beginPath();
  ctx.arc(0, 0, size * 1.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = color;
  ctx.strokeStyle = '#5a2d12';
  ctx.lineWidth = 1.8;
  // Tail
  ctx.beginPath();
  ctx.moveTo(-size * 0.65, 0);
  ctx.lineTo(-size * 1.15, -size * 0.45);
  ctx.lineTo(-size * 1.15, size * 0.45);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Body
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 0.72, size * 0.44, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Highlight stripe
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.ellipse(0, -size * 0.16, size * 0.42, size * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  // Eye
  ctx.fillStyle = '#26140a';
  ctx.beginPath();
  ctx.arc(size * 0.34, -size * 0.08, Math.max(1.5, size * 0.12), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
