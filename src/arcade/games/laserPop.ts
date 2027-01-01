import { chiptune } from '../../audio/chiptune.ts';
import {
  drawEndFeedbackOverlay,
  drawGridOverlay,
  drawWinTargetBar,
  spawnBurstParticles,
  updateAndDrawParticles,
  type ArcadeParticle,
  type MiniGameController,
  type MiniGameHooks,
} from './types.ts';

interface CushionTarget {
  x: number;
  y: number;
  kind: 'none' | 'laser' | 'mouse' | 'moth' | 'cucumber';
  timer: number;
}

export function createLaserPopGame(
  canvas: HTMLCanvasElement,
  hooks: MiniGameHooks,
): MiniGameController {
  const ctx = canvas.getContext('2d');
  const W = canvas.width || 320;
  const H = canvas.height || 260;
  const winTarget = hooks.spinScoreTarget ?? 500;
  const locale = hooks.locale ?? 'en';

  const holes: CushionTarget[] = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      holes.push({
        x: 68 + c * 92,
        y: 80 + r * 66,
        kind: 'none',
        timer: 0,
      });
    }
  }
  holes[1].kind = 'laser';
  holes[1].timer = 1.6;
  holes[5].kind = 'moth';
  holes[5].timer = 1.5;

  let rafId = 0;
  let lastMs = 0;
  let alive = true;
  let ended = false;
  let score = 0;
  let timeLeft = 28;
  let spawnTimer = 0.25;
  let combo = 0;
  let shakeTime = 0;
  let bursts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];
  let particles: ArcadeParticle[] = [];

  const onDown = (e: PointerEvent) => {
    if (ended) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const py = ((e.clientY - rect.top) / rect.height) * H;
    for (const h of holes) {
      if (h.kind === 'none') continue;
      if (Math.hypot(px - h.x, py - h.y) <= 34) {
        if (h.kind === 'cucumber') {
          score = Math.max(0, score - 20);
          combo = 0;
          shakeTime = 0.2;
          chiptune.playChiptuneSfx('hit');
          spawnBurstParticles(particles, h.x, h.y, '#ff4252', 10, 120);
          bursts.push({ x: h.x, y: h.y - 10, text: '-20', color: '#ff4252', life: 0.55 });
        } else {
          combo++;
          const base = h.kind === 'moth' ? 75 : h.kind === 'mouse' ? 35 : 25;
          const pts = base + Math.min(25, combo * 3);
          score += pts;
          chiptune.playChiptuneSfx('collect');
          spawnBurstParticles(
            particles,
            h.x,
            h.y,
            h.kind === 'moth' ? '#ffe04d' : '#ff5ca1',
            9,
            105,
          );
          bursts.push({
            x: h.x,
            y: h.y - 10,
            text: `+${pts}`,
            color: h.kind === 'moth' ? '#ffe04d' : '#ffffff',
            life: 0.55,
          });
        }
        h.kind = 'none';
        h.timer = 0;
        hooks.onScoreChange(score);
        break;
      }
    }
  };

  canvas.addEventListener('pointerdown', onDown);

  const loop = (now: number) => {
    if (!alive) return;
    const dt = lastMs ? Math.min(0.05, (now - lastMs) / 1000) : 0.016;
    lastMs = now;

    if (!ended) {
      timeLeft -= dt;
      if (timeLeft <= 0) {
        timeLeft = 0;
        ended = true;
        const won = score >= winTarget;
        chiptune.stop();
        chiptune.playChiptuneSfx(won ? 'win' : 'lose');
        hooks.onGameOver(score, won);
      }

      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        const empty = holes.filter((h) => h.kind === 'none');
        if (empty.length > 0) {
          const picked = empty[Math.floor(Math.random() * empty.length)];
          const r = Math.random();
          picked.kind =
            r < 0.14 ? 'moth' : r < 0.30 ? 'cucumber' : r < 0.62 ? 'mouse' : 'laser';
          picked.timer = picked.kind === 'moth' ? 1.05 : 1.35;
        }
        spawnTimer = Math.max(0.3, 0.72 - (28 - timeLeft) * 0.013);
      }

      for (const h of holes) {
        if (h.kind !== 'none') {
          h.timer -= dt;
          if (h.timer <= 0) {
            if (h.kind !== 'cucumber') combo = 0;
            h.kind = 'none';
          }
        }
      }
      for (const b of bursts) {
        b.y -= 26 * dt;
        b.life -= dt;
      }
      bursts = bursts.filter((b) => b.life > 0);
    }

    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);

    if (ctx) {
      ctx.save();
      if (shakeTime > 0) {
        const mag = shakeTime * 15;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#ffd8ea');
      bg.addColorStop(1, '#f4b5d3');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      drawGridOverlay(ctx, W, H, 28, 'rgba(255,255,255,0.22)', now * 0.008, 0);

      const CUSHION_PALETTE = ['#ffd4e5', '#ffe9b8', '#d0f5e3', '#d4ebff', '#e7d6ff'];
      holes.forEach((h, idx) => {
        ctx.fillStyle = 'rgba(110, 42, 74, 0.16)';
        ctx.beginPath();
        ctx.ellipse(h.x, h.y + 13, 35, 16, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = CUSHION_PALETTE[idx % CUSHION_PALETTE.length];
        ctx.strokeStyle = '#8e4c6b';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(h.x, h.y + 7, 34, 17, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(h.x, h.y + 6, 26, 11, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#c47b9c';
        ctx.beginPath();
        ctx.arc(h.x, h.y + 7, 3.2, 0, Math.PI * 2);
        ctx.fill();

        if (h.kind === 'laser') {
          const pulse = Math.sin(now * 0.022) * 3.5;
          ctx.fillStyle = 'rgba(255, 30, 68, 0.28)';
          ctx.beginPath();
          ctx.arc(h.x, h.y + 4, 20 + pulse, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(255, 50, 88, 0.55)';
          ctx.beginPath();
          ctx.arc(h.x, h.y + 4, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ff1c42';
          ctx.beginPath();
          ctx.arc(h.x, h.y + 4, 7.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(h.x - 2, h.y + 2, 2.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (h.kind === 'mouse') {
          ctx.strokeStyle = '#6c7a8c';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(h.x + 12, h.y + 2);
          ctx.quadraticCurveTo(h.x + 26, h.y - 4, h.x + 22, h.y - 12);
          ctx.stroke();
          ctx.fillStyle = '#9aa8b8';
          ctx.strokeStyle = '#3b4654';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(h.x, h.y - 2, 14, 11, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ff9bb8';
          ctx.beginPath();
          ctx.arc(h.x - 8, h.y - 11, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(h.x + 8, h.y - 11, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#2d1c12';
          ctx.beginPath();
          ctx.arc(h.x - 5, h.y - 3, 2, 0, Math.PI * 2);
          ctx.arc(h.x + 5, h.y - 3, 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ff6b98';
          ctx.beginPath();
          ctx.arc(h.x, h.y + 1, 2.6, 0, Math.PI * 2);
          ctx.fill();
        } else if (h.kind === 'moth') {
          const flap = Math.sin(now * 0.028) * 3;
          const hue = (now * 0.25) % 360;
          ctx.fillStyle = `hsl(${hue}, 92%, 68%)`;
          ctx.strokeStyle = '#4e2d5e';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.ellipse(h.x - 11, h.y - 12 + flap * 0.3, 11, 8, -0.45, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.ellipse(h.x + 11, h.y - 12 + flap * 0.3, 11, 8, 0.45, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = `hsl(${(hue + 55) % 360}, 92%, 74%)`;
          ctx.beginPath();
          ctx.ellipse(h.x - 8, h.y - 3, 7, 5, -0.25, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.ellipse(h.x + 8, h.y - 3, 7, 5, 0.25, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#5c346e';
          ctx.beginPath();
          ctx.ellipse(h.x, h.y - 8, 3, 9, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (h.kind === 'cucumber') {
          ctx.fillStyle = '#3eb868';
          ctx.strokeStyle = '#18542c';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(h.x - 8, h.y - 20, 16, 28, 8);
          ctx.fill();
          ctx.stroke();
        }
      });

      particles = updateAndDrawParticles(ctx, particles, dt);

      ctx.fillStyle = '#5c2842';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText(`${Math.ceil(timeLeft)}s`, 12, 20);
      if (combo >= 2) {
        ctx.fillStyle = '#d82b72';
        ctx.fillText(`×${combo}`, W - 36, 20);
      }

      drawWinTargetBar(ctx, W, score, winTarget, locale);

      for (const b of bursts) {
        ctx.globalAlpha = Math.max(0, b.life / 0.55);
        ctx.fillStyle = b.color;
        ctx.font = 'bold 15px system-ui, sans-serif';
        ctx.fillText(b.text, b.x - 12, b.y);
      }
      ctx.globalAlpha = 1;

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
      chiptune.start('reflex');
      rafId = requestAnimationFrame(loop);
    },
    destroy() {
      alive = false;
      chiptune.stop();
      cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointerdown', onDown);
    },
    getScore: () => score,
  };
}
