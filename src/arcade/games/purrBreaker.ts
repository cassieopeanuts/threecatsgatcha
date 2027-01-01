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

interface Brick {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  alive: boolean;
}

const BRICK_COLORS = ['#ff6da6', '#ffbe26', '#3ee0a2', '#52b6ff', '#b280ff'];

export function createPurrBreakerGame(
  canvas: HTMLCanvasElement,
  hooks: MiniGameHooks,
): MiniGameController {
  const ctx = canvas.getContext('2d');
  const W = canvas.width || 320;
  const H = canvas.height || 260;
  const winTarget = hooks.spinScoreTarget ?? 650;
  const locale = hooks.locale ?? 'en';

  let rafId = 0;
  let lastMs = 0;
  let alive = true;
  let ended = false;
  let score = 0;
  let wave = 1;
  let lives = 3;
  let shakeTime = 0;

  let paddleX = W * 0.5;
  const paddleW = 74;
  const paddleY = H - 26;

  let ballX = W * 0.5;
  let ballY = H - 46;
  let ballVx = 128;
  let ballVy = -188;
  const ballR = 7;

  let keys = { left: false, right: false };
  let bricks: Brick[] = [];
  let particles: ArcadeParticle[] = [];
  let trail: Array<{ x: number; y: number }> = [];

  const buildWave = () => {
    bricks = [];
    const cols = 7;
    const rows = 4;
    const padX = 18;
    const gap = 5;
    const bw = (W - padX * 2 - gap * (cols - 1)) / cols;
    const bh = 16;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        bricks.push({
          x: padX + c * (bw + gap),
          y: 34 + r * (bh + gap),
          w: bw,
          h: bh,
          color: BRICK_COLORS[(r + wave - 1) % BRICK_COLORS.length],
          alive: true,
        });
      }
    }
  };
  buildWave();

  const resetBall = () => {
    ballX = paddleX;
    ballY = paddleY - 18;
    ballVx = (Math.random() < 0.5 ? -1 : 1) * (122 + wave * 12);
    ballVy = -(178 + wave * 14);
    trail = [];
  };

  const setPointerX = (clientX: number) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    paddleX = Math.max(paddleW * 0.5, Math.min(W - paddleW * 0.5, ((clientX - rect.left) / rect.width) * W));
  };
  const onMove = (e: PointerEvent) => setPointerX(e.clientX);
  const onDown = (e: PointerEvent) => setPointerX(e.clientX);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = true;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = true;
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
  };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  const loop = (now: number) => {
    if (!alive) return;
    const dt = lastMs ? Math.min(0.05, (now - lastMs) / 1000) : 0.016;
    lastMs = now;

    if (!ended) {
      if (keys.left) paddleX = Math.max(paddleW * 0.5, paddleX - 260 * dt);
      if (keys.right) paddleX = Math.min(W - paddleW * 0.5, paddleX + 260 * dt);

      trail.push({ x: ballX, y: ballY });
      if (trail.length > 7) trail.shift();

      ballX += ballVx * dt;
      ballY += ballVy * dt;

      if (ballX - ballR < 4) {
        ballX = 4 + ballR;
        ballVx = Math.abs(ballVx);
      } else if (ballX + ballR > W - 4) {
        ballX = W - 4 - ballR;
        ballVx = -Math.abs(ballVx);
      }
      if (ballY - ballR < 4) {
        ballY = 4 + ballR;
        ballVy = Math.abs(ballVy);
      }

      if (
        ballVy > 0 &&
        ballY + ballR >= paddleY &&
        ballY - ballR <= paddleY + 12 &&
        ballX >= paddleX - paddleW * 0.5 - 4 &&
        ballX <= paddleX + paddleW * 0.5 + 4
      ) {
        const hitNorm = (ballX - paddleX) / (paddleW * 0.5);
        ballVx = hitNorm * 210;
        ballVy = -Math.max(165, Math.abs(ballVy));
        chiptune.playChiptuneSfx('jump');
        spawnBurstParticles(particles, ballX, paddleY, '#fff5e4', 5, 70);
      }

      for (const b of bricks) {
        if (!b.alive) continue;
        if (
          ballX + ballR > b.x &&
          ballX - ballR < b.x + b.w &&
          ballY + ballR > b.y &&
          ballY - ballR < b.y + b.h
        ) {
          b.alive = false;
          ballVy = -ballVy;
          score += 30 * wave;
          shakeTime = 0.08;
          chiptune.playChiptuneSfx('collect');
          spawnBurstParticles(particles, b.x + b.w * 0.5, b.y + b.h * 0.5, b.color, 9, 110);
          hooks.onScoreChange(score);
          break;
        }
      }

      if (bricks.every((b) => !b.alive)) {
        wave++;
        score += 120;
        chiptune.playChiptuneSfx('win');
        hooks.onScoreChange(score);
        buildWave();
        resetBall();
      }

      if (ballY > H + 12) {
        lives--;
        shakeTime = 0.24;
        if (lives <= 0) {
          ended = true;
          const won = score >= winTarget;
          chiptune.stop();
          chiptune.playChiptuneSfx(won ? 'win' : 'lose');
          hooks.onGameOver(score, won);
        } else {
          chiptune.playChiptuneSfx('hit');
          resetBall();
        }
      }
    }

    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);

    if (ctx) {
      ctx.save();
      if (shakeTime > 0) {
        const mag = shakeTime * 16;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#221a42');
      bg.addColorStop(1, '#4c3278');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      drawGridOverlay(ctx, W, H, 28, 'rgba(255, 160, 220, 0.1)', 0, now * 0.012);

      // Twinkling background stars
      for (let i = 0; i < 14; i++) {
        const sx = (i * 59 + 13) % (W - 16);
        const sy = (i * 41 + 24) % (H - 40);
        ctx.fillStyle = 'rgba(255, 240, 255, 0.45)';
        ctx.fillRect(sx, sy, 2, 2);
      }

      for (const b of bricks) {
        if (!b.alive) continue;
        ctx.fillStyle = b.color;
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, b.w, b.h, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.38)';
        ctx.fillRect(b.x + 5, b.y + 3, Math.max(0, b.w - 10), 4);
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.beginPath();
        ctx.arc(b.x + b.w * 0.5, b.y + b.h * 0.58, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Ball trail
      trail.forEach((pt, idx) => {
        ctx.fillStyle = `rgba(255, 210, 74, ${(idx + 1) / (trail.length * 2.2)})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, ballR * ((idx + 1) / trail.length), 0, Math.PI * 2);
        ctx.fill();
      });

      drawRetroCat(
        ctx,
        paddleX,
        paddleY - 6,
        12,
        hooks.catColorHex ?? ELEMENT_FUR_HEX[hooks.catElement ?? 'berry'],
        { happy: true },
      );
      ctx.fillStyle = '#fff5e4';
      ctx.strokeStyle = '#ff70a8';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.roundRect(paddleX - paddleW * 0.5, paddleY, paddleW, 12, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffd24a';
      ctx.strokeStyle = '#995c00';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(ballX, ballY, ballR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      particles = updateAndDrawParticles(ctx, particles, dt);

      ctx.fillStyle = '#ff6aa2';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText('❤'.repeat(Math.max(0, lives)), 10, 20);
      ctx.fillStyle = '#ffe59c';
      ctx.fillText(`W${wave}`, W - 36, 20);
      drawWinTargetBar(ctx, W, score, winTarget, locale);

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
      chiptune.start('breaker');
      rafId = requestAnimationFrame(loop);
    },
    destroy() {
      alive = false;
      chiptune.stop();
      cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    },
    getScore: () => score,
  };
}
