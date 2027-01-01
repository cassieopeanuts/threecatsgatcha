import { chiptune } from '../../audio/chiptune.ts';
import {
  drawEndFeedbackOverlay,
  drawGridOverlay,
  drawRetroCat,
  drawFishSprite,
  drawWinTargetBar,
  ELEMENT_FUR_HEX,
  spawnBurstParticles,
  updateAndDrawParticles,
  type ArcadeParticle,
  type MiniGameController,
  type MiniGameHooks,
} from './types.ts';

interface Obstacle {
  x: number;
  w: number;
  h: number;
  kind: 'yarn' | 'vacuum';
  passed: boolean;
}

interface Pickup {
  x: number;
  y: number;
  golden: boolean;
  taken: boolean;
}

export function createYarnDashGame(
  canvas: HTMLCanvasElement,
  hooks: MiniGameHooks,
): MiniGameController {
  const ctx = canvas.getContext('2d');
  const W = canvas.width || 320;
  const H = canvas.height || 260;
  const groundY = H - 46;
  const fur = hooks.catColorHex ?? ELEMENT_FUR_HEX[hooks.catElement ?? 'sun'];
  const winTarget = hooks.spinScoreTarget ?? 450;
  const locale = hooks.locale ?? 'en';

  let rafId = 0;
  let lastMs = 0;
  let alive = true;
  let ended = false;
  let score = 0;
  let dist = 0;
  let speed = 175;
  let spawnTimer = 1.05;
  let fishTimer = 0.8;
  let catY = groundY - 22;
  let catVy = 0;
  let jumpsLeft = 2;
  let shakeTime = 0;
  let clouds = [
    { x: 50, y: 48, s: 1.0 },
    { x: 195, y: 70, s: 0.78 },
    { x: 300, y: 42, s: 0.9 },
  ];
  let obstacles: Obstacle[] = [
    { x: W - 40, w: 26, h: 24, kind: 'yarn', passed: false },
  ];
  let pickups: Pickup[] = [
    { x: 185, y: groundY - 68, golden: true, taken: false },
    { x: 245, y: groundY - 46, golden: false, taken: false },
  ];
  let particles: ArcadeParticle[] = [];

  const doJump = () => {
    if (ended || jumpsLeft <= 0) return;
    catVy = jumpsLeft === 2 ? -335 : -295;
    jumpsLeft--;
    chiptune.playChiptuneSfx('jump');
    spawnBurstParticles(particles, 68, catY + 16, '#fff6d4', 6, 75);
  };

  const onPointer = (e: PointerEvent) => {
    e.preventDefault();
    doJump();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      e.preventDefault();
      doJump();
    }
  };

  canvas.addEventListener('pointerdown', onPointer);
  window.addEventListener('keydown', onKey);

  const finish = () => {
    if (ended) return;
    ended = true;
    const won = score >= winTarget;
    shakeTime = 0.25;
    chiptune.stop();
    chiptune.playChiptuneSfx(won ? 'win' : 'hit');
    hooks.onGameOver(score, won);
  };

  const loop = (now: number) => {
    if (!alive) return;
    const dt = lastMs ? Math.min(0.05, (now - lastMs) / 1000) : 0.016;
    lastMs = now;

    if (!ended) {
      speed = Math.min(340, 175 + dist * 0.032);
      dist += speed * dt;
      const nextScore = Math.max(score, Math.floor(dist * 0.12));
      if (nextScore > score) score = nextScore;

      catVy += 890 * dt;
      catY += catVy * dt;
      if (catY >= groundY - 22) {
        catY = groundY - 22;
        catVy = 0;
        jumpsLeft = 2;
      }

      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        const isVacuum = Math.random() < 0.36;
        obstacles.push({
          x: W + 24,
          w: isVacuum ? 30 : 26,
          h: isVacuum ? 32 : 24,
          kind: isVacuum ? 'vacuum' : 'yarn',
          passed: false,
        });
        spawnTimer = Math.max(0.75, 1.55 - (speed - 175) * 0.0032) + Math.random() * 0.42;
      }

      fishTimer -= dt;
      if (fishTimer <= 0) {
        pickups.push({
          x: W + 20,
          y: groundY - 38 - Math.random() * 82,
          golden: Math.random() < 0.25,
          taken: false,
        });
        fishTimer = 0.72 + Math.random() * 0.65;
      }

      for (const c of clouds) {
        c.x -= speed * 0.18 * dt;
        if (c.x < -55) c.x = W + 55;
      }

      for (const ob of obstacles) {
        ob.x -= speed * dt;
        const cx = 68;
        const cy = catY;
        const hitX = cx + 12 > ob.x + 4 && cx - 12 < ob.x + ob.w - 4;
        const hitY = cy + 16 > groundY - ob.h + 4;
        if (hitX && hitY) {
          spawnBurstParticles(particles, cx, cy, '#ff6b98', 12, 130);
          finish();
        }
        if (!ob.passed && ob.x + ob.w < 46) {
          ob.passed = true;
          score += 20;
          hooks.onScoreChange(score);
        }
      }
      obstacles = obstacles.filter((o) => o.x > -48);

      for (const p of pickups) {
        p.x -= speed * dt;
        if (!p.taken && Math.hypot(p.x - 68, p.y - catY) < 28) {
          p.taken = true;
          const pts = p.golden ? 60 : 25;
          score += pts;
          dist += pts * 0.2;
          chiptune.playChiptuneSfx('collect');
          hooks.onScoreChange(score);
          spawnBurstParticles(
            particles,
            p.x,
            p.y,
            p.golden ? '#ffe04d' : '#ff9bc0',
            9,
            110,
          );
        }
      }
      pickups = pickups.filter((p) => !p.taken && p.x > -30);
      hooks.onScoreChange(score);
    }

    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);

    if (ctx) {
      ctx.save();
      if (shakeTime > 0) {
        const mag = shakeTime * 18;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      // Layer 1: Sunlit attic gradient + sun glow + faint retro grid
      const skyGrad = ctx.createLinearGradient(0, 0, 0, groundY);
      skyGrad.addColorStop(0, '#5bb5f2');
      skyGrad.addColorStop(1, '#fff0cc');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, W, H);

      drawGridOverlay(ctx, W, groundY, 32, 'rgba(255,255,255,0.14)', -(dist * 0.15), 0);

      // Sun halo
      ctx.fillStyle = 'rgba(255, 240, 160, 0.45)';
      ctx.beginPath();
      ctx.arc(W - 44, 46, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe57a';
      ctx.beginPath();
      ctx.arc(W - 44, 46, 16, 0, Math.PI * 2);
      ctx.fill();

      // Layer 2: Multi-puff drifting clouds
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      for (const c of clouds) {
        const puffs: Array<[number, number, number, number]> = [
          [c.x, c.y, 24 * c.s, 13 * c.s],
          [c.x - 16 * c.s, c.y + 4 * c.s, 15 * c.s, 10 * c.s],
          [c.x + 17 * c.s, c.y + 4 * c.s, 16 * c.s, 10 * c.s],
          [c.x - 4 * c.s, c.y - 7 * c.s, 14 * c.s, 10 * c.s],
        ];
        for (const [px, py, rx, ry] of puffs) {
          ctx.beginPath();
          ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Layer 3: Distant pastel hills + rooftop silhouettes
      const hillOffset = (dist * 0.32) % 160;
      ctx.fillStyle = '#87d4a3';
      for (let x = -hillOffset - 80; x < W + 120; x += 160) {
        ctx.beginPath();
        ctx.ellipse(x + 80, groundY + 8, 95, 38, 0, Math.PI, 0);
        ctx.fill();
      }
      const roofOffset = (dist * 0.52) % 140;
      ctx.fillStyle = 'rgba(130, 108, 164, 0.32)';
      for (let x = -roofOffset - 60; x < W + 140; x += 140) {
        ctx.fillRect(x, groundY - 26, 44, 26);
        ctx.beginPath();
        ctx.moveTo(x - 6, groundY - 26);
        ctx.lineTo(x + 22, groundY - 46);
        ctx.lineTo(x + 50, groundY - 26);
        ctx.closePath();
        ctx.fill();
      }

      // Layer 4: Wooden plank floor
      ctx.fillStyle = '#c88b52';
      ctx.fillRect(0, groundY, W, H - groundY);
      ctx.fillStyle = '#8b5329';
      ctx.fillRect(0, groundY, W, 6);
      ctx.fillStyle = 'rgba(84,42,16,0.28)';
      const offset = (dist * 0.85) % 44;
      for (let x = -offset; x < W; x += 44) {
        ctx.fillRect(x, groundY + 6, 2, H - groundY);
      }

      // Pickups
      for (const p of pickups) {
        drawFishSprite(
          ctx,
          p.x,
          p.y + Math.sin(now * 0.008 + p.x) * 4,
          p.golden ? 12 : 10,
          p.golden ? '#ffd238' : '#ff7b52',
        );
      }

      // Obstacles
      for (const ob of obstacles) {
        if (ob.kind === 'yarn') {
          const r = ob.h * 0.56;
          const cx = ob.x + ob.w * 0.5;
          const cy = groundY - r;
          ctx.fillStyle = '#ff5c9e';
          ctx.strokeStyle = '#6e1d40';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = '#ffc7df';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(cx - 2, cy - 1, r * 0.68, -0.5, 2.0);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(cx + 3, cy + 2, r * 0.52, 2.4, 5.2);
          ctx.stroke();
        } else {
          ctx.fillStyle = '#4e73a8';
          ctx.strokeStyle = '#1f304d';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(ob.x, groundY - ob.h, ob.w, ob.h, [12, 12, 4, 4]);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ff4b5c';
          ctx.beginPath();
          ctx.arc(ob.x + ob.w * 0.5, groundY - ob.h + 10, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#1f304d';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(ob.x + ob.w * 0.5, groundY - ob.h);
          ctx.lineTo(ob.x + ob.w + 4, groundY - ob.h - 14);
          ctx.stroke();
        }
      }

      // Cat shadow + sprite
      const heightAbove = Math.max(0, groundY - 22 - catY);
      ctx.fillStyle = 'rgba(40,22,10,0.22)';
      ctx.beginPath();
      ctx.ellipse(68, groundY + 2, Math.max(8, 20 - heightAbove * 0.12), 5, 0, 0, Math.PI * 2);
      ctx.fill();
      drawRetroCat(ctx, 68, catY, 19, fur, {
        happy: !ended && jumpsLeft < 2,
        hop: Math.abs(Math.sin(dist * 0.05)) * (catY >= groundY - 22 ? 3 : 0),
      });

      particles = updateAndDrawParticles(ctx, particles, dt);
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
      chiptune.start('runner');
      rafId = requestAnimationFrame(loop);
    },
    destroy() {
      alive = false;
      chiptune.stop();
      cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('keydown', onKey);
    },
    getScore: () => score,
  };
}
