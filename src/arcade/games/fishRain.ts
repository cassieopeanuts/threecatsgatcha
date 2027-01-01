import { chiptune } from '../../audio/chiptune.ts';
import {
  drawEndFeedbackOverlay,
  drawFishSprite,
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

interface DropItem {
  x: number;
  y: number;
  vy: number;
  kind: 'fish' | 'gold' | 'sushi' | 'cucumber';
}

export function createFishRainGame(
  canvas: HTMLCanvasElement,
  hooks: MiniGameHooks,
): MiniGameController {
  const ctx = canvas.getContext('2d');
  const W = canvas.width || 320;
  const H = canvas.height || 260;
  const fur = hooks.catColorHex ?? ELEMENT_FUR_HEX[hooks.catElement ?? 'sky'];
  const winTarget = hooks.spinScoreTarget ?? 420;
  const locale = hooks.locale ?? 'en';

  let rafId = 0;
  let lastMs = 0;
  let alive = true;
  let ended = false;
  let catX = W * 0.5;
  let score = 0;
  let combo = 0;
  let lives = 3;
  let timeLeft = 32;
  let spawnTimer = 0.45;
  let shakeTime = 0;
  let keys = { left: false, right: false };
  let items: DropItem[] = [
    { x: 96, y: 58, vy: 112, kind: 'gold' },
    { x: 205, y: 24, vy: 108, kind: 'sushi' },
    { x: 258, y: 84, vy: 102, kind: 'fish' },
  ];
  let flashText: { text: string; x: number; y: number; life: number; color: string }[] = [];
  let particles: ArcadeParticle[] = [];

  const setPointerX = (clientX: number) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    catX = Math.max(26, Math.min(W - 26, ((clientX - rect.left) / rect.width) * W));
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

  const finish = () => {
    if (ended) return;
    ended = true;
    const won = score >= winTarget;
    chiptune.stop();
    chiptune.playChiptuneSfx(won ? 'win' : 'lose');
    hooks.onGameOver(score, won);
  };

  const loop = (now: number) => {
    if (!alive) return;
    const dt = lastMs ? Math.min(0.05, (now - lastMs) / 1000) : 0.016;
    lastMs = now;

    if (!ended) {
      timeLeft -= dt;
      if (timeLeft <= 0) {
        timeLeft = 0;
        finish();
      }
      if (keys.left) catX = Math.max(26, catX - 260 * dt);
      if (keys.right) catX = Math.min(W - 26, catX + 260 * dt);

      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        const r = Math.random();
        const kind: DropItem['kind'] =
          r < 0.22 ? 'cucumber' : r < 0.36 ? 'gold' : r < 0.62 ? 'sushi' : 'fish';
        items.push({
          x: 24 + Math.random() * (W - 48),
          y: -18,
          vy: 105 + Math.random() * 65 + (32 - timeLeft) * 2.2,
          kind,
        });
        spawnTimer = Math.max(0.28, 0.68 - (32 - timeLeft) * 0.01);
      }

      const catY = H - 36;
      for (const it of items) {
        it.y += it.vy * dt;
        if (Math.hypot(it.x - catX, it.y - catY) < 30) {
          it.y = H + 99;
          if (it.kind === 'cucumber') {
            lives--;
            combo = 0;
            shakeTime = 0.22;
            chiptune.playChiptuneSfx('hit');
            spawnBurstParticles(particles, catX, catY, '#ff4252', 10, 120);
            flashText.push({ text: '✖', x: catX, y: catY - 22, life: 0.6, color: '#ff4252' });
            if (lives <= 0) finish();
          } else {
            combo++;
            const base = it.kind === 'gold' ? 45 : it.kind === 'sushi' ? 25 : 15;
            const gained = base + Math.min(20, combo * 2);
            score += gained;
            chiptune.playChiptuneSfx('collect');
            spawnBurstParticles(
              particles,
              catX,
              catY - 12,
              it.kind === 'gold' ? '#ffd93d' : '#92e6ff',
              8,
              95,
            );
            hooks.onScoreChange(score);
            flashText.push({
              text: `+${gained}`,
              x: catX,
              y: catY - 24,
              life: 0.55,
              color: it.kind === 'gold' ? '#ffd93d' : '#ffffff',
            });
          }
        }
      }
      items = items.filter((it) => it.y < H + 30);
      for (const ft of flashText) {
        ft.y -= 28 * dt;
        ft.life -= dt;
      }
      flashText = flashText.filter((f) => f.life > 0);
    }

    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);

    if (ctx) {
      ctx.save();
      if (shakeTime > 0) {
        const mag = shakeTime * 16;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#4ea8f5');
      bg.addColorStop(0.76, '#c7f0ff');
      bg.addColorStop(1, '#ffe4be');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      drawGridOverlay(ctx, W, H, 32, 'rgba(255,255,255,0.16)', now * 0.01, now * 0.015);

      // Distant wave silhouettes
      ctx.fillStyle = 'rgba(72, 168, 224, 0.25)';
      ctx.beginPath();
      ctx.moveTo(0, H - 16);
      for (let x = 0; x <= W; x += 24) {
        ctx.lineTo(x, H - 38 + Math.sin(x * 0.04 + now * 0.003) * 6);
      }
      ctx.lineTo(W, H - 16);
      ctx.closePath();
      ctx.fill();

      // Pier deck
      ctx.fillStyle = '#c88b52';
      ctx.fillRect(0, H - 16, W, 16);

      // Drops
      for (const it of items) {
        if (it.kind === 'fish') drawFishSprite(ctx, it.x, it.y, 11, '#ff7d47');
        else if (it.kind === 'gold') drawFishSprite(ctx, it.x, it.y, 13, '#ffd238');
        else if (it.kind === 'sushi') {
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#3a2210';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.roundRect(it.x - 11, it.y - 6, 22, 12, 5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ff7066';
          ctx.fillRect(it.x - 9, it.y - 8, 18, 5);
        } else {
          ctx.save();
          ctx.translate(it.x, it.y);
          ctx.rotate(0.45);
          ctx.fillStyle = '#40b868';
          ctx.strokeStyle = '#18542c';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(-6, -13, 12, 26, 6);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      drawRetroCat(ctx, catX, H - 36, 21, fur, { happy: combo > 0 });
      particles = updateAndDrawParticles(ctx, particles, dt);

      // HUD hearts + timer + Win Target bar
      ctx.fillStyle = '#ff4b7c';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText('❤'.repeat(Math.max(0, lives)), 10, 20);
      ctx.fillStyle = '#1b3556';
      ctx.fillText(`${Math.ceil(timeLeft)}s`, W - 36, 20);
      if (combo >= 3) {
        ctx.fillStyle = '#ff7b00';
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.fillText(`×${combo}`, 10, 38);
      }

      drawWinTargetBar(ctx, W, score, winTarget, locale);

      for (const ft of flashText) {
        ctx.globalAlpha = Math.max(0, ft.life / 0.55);
        ctx.fillStyle = ft.color;
        ctx.font = 'bold 14px system-ui, sans-serif';
        ctx.fillText(ft.text, ft.x - 10, ft.y);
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
      chiptune.start('catcher');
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
