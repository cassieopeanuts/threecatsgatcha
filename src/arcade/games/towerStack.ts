import { chiptune } from '../../audio/chiptune.ts';
import {
  drawEndFeedbackOverlay,
  drawGridOverlay,
  drawRetroCat,
  drawWinTargetBar,
  ELEMENT_FUR_HEX,
  spawnBurstParticles,
  updateAndDrawParticles,
  type ArcadeParticle,
  type MiniGameController,
  type MiniGameHooks,
} from './types.ts';

interface StackSlab {
  x: number;
  w: number;
  color: string;
}

const SLAB_COLORS = ['#ff7eb3', '#ffd15c', '#5ce1a8', '#68b9ff', '#b98cff', '#ff9b6b'];

export function createTowerStackGame(
  canvas: HTMLCanvasElement,
  hooks: MiniGameHooks,
): MiniGameController {
  const ctx = canvas.getContext('2d');
  const W = canvas.width || 320;
  const H = canvas.height || 260;
  const slabH = 22;
  const winTarget = hooks.spinScoreTarget ?? 360;
  const locale = hooks.locale ?? 'en';

  let rafId = 0;
  let lastMs = 0;
  let alive = true;
  let ended = false;
  let score = 0;
  let combo = 0;
  let stack: StackSlab[] = [{ x: W * 0.5 - 70, w: 140, color: '#c4834b' }];
  let curX = 20;
  let curW = 140;
  let curDir = 1;
  let curSpeed = 145;
  let shakeTime = 0;
  let flashText: { text: string; y: number; life: number } | null = null;
  let particles: ArcadeParticle[] = [];

  const drop = () => {
    if (ended) return;
    const prev = stack[stack.length - 1];
    const left = Math.max(curX, prev.x);
    const right = Math.min(curX + curW, prev.x + prev.w);
    const overlap = right - left;

    if (overlap <= 6) {
      ended = true;
      shakeTime = 0.28;
      const won = score >= winTarget;
      chiptune.stop();
      chiptune.playChiptuneSfx(won ? 'win' : 'hit');
      hooks.onGameOver(score, won);
      return;
    }

    const diff = Math.abs(curX - prev.x);
    let nextX = left;
    let nextW = overlap;
    const dropScreenY = H - 24 - (stack.length + 1) * slabH + Math.max(0, (stack.length - 6) * slabH);
    if (diff <= 6) {
      nextX = prev.x;
      nextW = Math.min(148, prev.w + 4);
      combo++;
      score += 45 + combo * 10;
      flashText = { text: `PURR-FECT! ×${combo}`, y: H * 0.45, life: 0.75 };
      chiptune.playChiptuneSfx('match');
      spawnBurstParticles(particles, nextX + nextW * 0.5, Math.max(60, dropScreenY), '#ffe55c', 12, 115);
    } else {
      combo = 0;
      score += 25;
      chiptune.playChiptuneSfx('collect');
      spawnBurstParticles(particles, nextX + nextW * 0.5, Math.max(60, dropScreenY), '#ffffff', 6, 75);
    }

    stack.push({
      x: nextX,
      w: nextW,
      color: SLAB_COLORS[stack.length % SLAB_COLORS.length],
    });
    curW = nextW;
    curX = Math.random() < 0.5 ? 8 : Math.max(8, W - curW - 8);
    curDir = curX < W * 0.5 ? 1 : -1;
    curSpeed = Math.min(310, 145 + stack.length * 9);
    hooks.onScoreChange(score);
  };

  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    drop();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      drop();
    }
  };

  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('keydown', onKey);

  const loop = (now: number) => {
    if (!alive) return;
    const dt = lastMs ? Math.min(0.05, (now - lastMs) / 1000) : 0.016;
    lastMs = now;

    if (!ended) {
      curX += curDir * curSpeed * dt;
      if (curX <= 4) {
        curX = 4;
        curDir = 1;
      } else if (curX + curW >= W - 4) {
        curX = W - 4 - curW;
        curDir = -1;
      }
      if (flashText) {
        flashText.life -= dt;
        flashText.y -= 24 * dt;
        if (flashText.life <= 0) flashText = null;
      }
    }

    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);

    if (ctx) {
      ctx.save();
      if (shakeTime > 0) {
        const mag = shakeTime * 18;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      const t = Math.min(1, stack.length / 20);
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, t > 0.5 ? '#231b52' : '#7367d9');
      bg.addColorStop(1, t > 0.5 ? '#5e3d8c' : '#ffbad6');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      drawGridOverlay(ctx, W, H, 32, 'rgba(255,255,255,0.1)', 0, stack.length * 6);

      // Moon glow + twinkling stars
      ctx.fillStyle = 'rgba(255, 245, 194, 0.28)';
      ctx.beginPath();
      ctx.arc(W - 44, 42, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff5c2';
      ctx.beginPath();
      ctx.arc(W - 44, 42, 16, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < 16; i++) {
        const sx = (i * 53 + 17) % (W - 20);
        const sy = (i * 37 + 12) % (H * 0.6);
        const sr = 1.4 + Math.sin(now * 0.004 + i) * 0.9;
        ctx.fillStyle = 'rgba(255,255,235,0.85)';
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(0.5, sr), 0, Math.PI * 2);
        ctx.fill();
      }

      const baseScreenY = H - 24;
      const camShift = Math.max(0, (stack.length - 6) * slabH);

      for (let i = 0; i < stack.length; i++) {
        const s = stack[i];
        const sy = baseScreenY - (i + 1) * slabH + camShift;
        if (sy > H + 30) continue;
        ctx.fillStyle = s.color;
        ctx.strokeStyle = 'rgba(255,255,255,0.88)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(s.x, sy, s.w, slabH - 2, 9);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.38)';
        ctx.fillRect(s.x + 10, sy + 4, Math.max(0, s.w - 20), 4);
      }

      const topSlab = stack[stack.length - 1];
      const topY = baseScreenY - stack.length * slabH + camShift;
      const catColor = hooks.catColorHex ?? ELEMENT_FUR_HEX[hooks.catElement ?? 'plum'];
      if (!ended) {
        const movingY = baseScreenY - (stack.length + 1) * slabH + camShift - 18;
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(curX, movingY + slabH);
        ctx.lineTo(curX, topY);
        ctx.moveTo(curX + curW, movingY + slabH);
        ctx.lineTo(curX + curW, topY);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = SLAB_COLORS[stack.length % SLAB_COLORS.length];
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(curX, movingY, curW, slabH - 2, 9);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.36)';
        ctx.fillRect(curX + 10, movingY + 4, Math.max(0, curW - 20), 4);

        drawRetroCat(ctx, curX + curW * 0.5, movingY - 11, 13, catColor, {
          happy: combo > 0,
          hop: Math.abs(Math.sin(now * 0.006)) * 2,
        });
      } else {
        drawRetroCat(ctx, topSlab.x + topSlab.w * 0.5, topY - 12, 14, catColor, {
          happy: false,
          hop: 0,
        });
      }

      particles = updateAndDrawParticles(ctx, particles, dt);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText(`▲ ${stack.length - 1}`, 10, 20);
      drawWinTargetBar(ctx, W, score, winTarget, locale);

      if (flashText) {
        ctx.globalAlpha = Math.max(0, flashText.life / 0.75);
        ctx.fillStyle = '#ffe55c';
        ctx.font = 'bold 15px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(flashText.text, W * 0.5, flashText.y);
        ctx.textAlign = 'left';
        ctx.globalAlpha = 1;
      }

      if (ended) {
        drawEndFeedbackOverlay(ctx, W, H, score >= winTarget, score, winTarget, locale);
      }

      ctx.restore();
    }

    rafId = requestAnimationFrame(loop);
  };

  return {
    start() {
      lastMs = 0;
      chiptune.start('stacker');
      rafId = requestAnimationFrame(loop);
    },
    destroy() {
      alive = false;
      chiptune.stop();
      cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    },
    getScore: () => score,
  };
}
