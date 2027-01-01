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

interface MemCard {
  pairId: number;
  x: number;
  y: number;
  w: number;
  h: number;
  flipped: boolean;
  matched: boolean;
  flipAnim: number;
}

const PAIR_COLORS = [
  '#ffbe26',
  '#27d493',
  '#ff5ca1',
  '#359bff',
  '#9d68ff',
  '#ff7a45',
  '#36d1d8',
  '#ff6eb4',
];

const PAIR_ICONS = ['🐾', '🐟', '🧶', '⭐', '🍓', '👑', '🌙', '🎀'];

export function createPawMemoryGame(
  canvas: HTMLCanvasElement,
  hooks: MiniGameHooks,
): MiniGameController {
  const ctx = canvas.getContext('2d');
  const W = canvas.width || 320;
  const H = canvas.height || 260;
  const winTarget = hooks.spinScoreTarget ?? 480;
  const locale = hooks.locale ?? 'en';

  let rafId = 0;
  let lastMs = 0;
  let alive = true;
  let ended = false;
  let score = 0;
  let timeLeft = 42;
  let round = 1;
  let lockTimer = 0;
  let shakeTime = 0;
  let flippedIds: number[] = [];
  let cards: MemCard[] = [];
  let particles: ArcadeParticle[] = [];

  const dealRound = () => {
    const cols = 4;
    const rows = round >= 2 ? 4 : 3;
    const pairCount = (cols * rows) / 2;
    const deck: number[] = [];
    for (let i = 0; i < pairCount; i++) deck.push(i, i);
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    const padX = 24;
    const padTop = 36;
    const gap = 8;
    const cw = Math.floor((W - padX * 2 - gap * (cols - 1)) / cols);
    const ch = Math.floor((H - padTop - 16 - gap * (rows - 1)) / rows);
    cards = deck.map((pairId, idx) => ({
      pairId,
      x: padX + (idx % cols) * (cw + gap),
      y: padTop + Math.floor(idx / cols) * (ch + gap),
      w: cw,
      h: ch,
      flipped: false,
      matched: false,
      flipAnim: 0,
    }));
    flippedIds = [];
    lockTimer = 0;
  };
  dealRound();

  const onDown = (e: PointerEvent) => {
    if (ended || lockTimer > 0) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const py = ((e.clientY - rect.top) / rect.height) * H;
    const idx = cards.findIndex(
      (c) => !c.matched && !c.flipped && px >= c.x && px <= c.x + c.w && py >= c.y && py <= c.y + c.h,
    );
    if (idx < 0) return;
    cards[idx].flipped = true;
    cards[idx].flipAnim = 1;
    flippedIds.push(idx);
    chiptune.playChiptuneSfx('jump');

    if (flippedIds.length === 2) {
      const [a, b] = flippedIds;
      if (cards[a].pairId === cards[b].pairId) {
        cards[a].matched = true;
        cards[b].matched = true;
        flippedIds = [];
        score += 65 + round * 15;
        chiptune.playChiptuneSfx('match');
        spawnBurstParticles(
          particles,
          cards[a].x + cards[a].w * 0.5,
          cards[a].y + cards[a].h * 0.5,
          PAIR_COLORS[cards[a].pairId % PAIR_COLORS.length],
          8,
          90,
        );
        spawnBurstParticles(
          particles,
          cards[b].x + cards[b].w * 0.5,
          cards[b].y + cards[b].h * 0.5,
          PAIR_COLORS[cards[b].pairId % PAIR_COLORS.length],
          8,
          90,
        );
        hooks.onScoreChange(score);
        if (cards.every((c) => c.matched)) {
          score += Math.ceil(timeLeft) * 4;
          hooks.onScoreChange(score);
          round++;
          timeLeft = Math.min(45, timeLeft + 18);
          chiptune.playChiptuneSfx('win');
          setTimeout(() => {
            if (alive && !ended) dealRound();
          }, 320);
        }
      } else {
        lockTimer = 0.52;
        shakeTime = 0.14;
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
      if (lockTimer > 0) {
        lockTimer -= dt;
        if (lockTimer <= 0) {
          for (const id of flippedIds) {
            cards[id].flipped = false;
            cards[id].flipAnim = 0.8;
          }
          flippedIds = [];
        }
      }
      for (const c of cards) {
        if (c.flipAnim > 0) c.flipAnim = Math.max(0, c.flipAnim - dt * 5);
      }
    }

    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);

    if (ctx) {
      ctx.save();
      if (shakeTime > 0) {
        const mag = shakeTime * 12;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#b5eed8');
      bg.addColorStop(1, '#e6fbf3');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      drawGridOverlay(ctx, W, H, 28, 'rgba(24, 89, 66, 0.08)', now * 0.005, now * 0.005);

      ctx.fillStyle = '#185942';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText(`R${round}`, 12, 20);
      ctx.fillText(`${Math.ceil(timeLeft)}s`, W - 36, 20);

      for (const c of cards) {
        ctx.save();
        if (c.matched) ctx.globalAlpha = 0.5;
        const cx = c.x + c.w * 0.5;
        const cy = c.y + c.h * 0.5;
        const squash = 1 - Math.sin(c.flipAnim * Math.PI) * 0.35;
        ctx.translate(cx, cy);
        ctx.scale(squash, 1);

        // Card drop shadow
        ctx.fillStyle = 'rgba(20, 66, 50, 0.16)';
        ctx.beginPath();
        ctx.roundRect(-c.w * 0.5, -c.h * 0.5 + 3, c.w, c.h, 10);
        ctx.fill();

        ctx.fillStyle = c.flipped || c.matched ? PAIR_COLORS[c.pairId % PAIR_COLORS.length] : '#fff4df';
        ctx.strokeStyle = c.flipped || c.matched ? '#ffffff' : '#8a5c32';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h, 10);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 20px system-ui, sans-serif';
        if (c.flipped || c.matched) {
          ctx.fillText(PAIR_ICONS[c.pairId % PAIR_ICONS.length], 0, 2);
        } else {
          ctx.fillStyle = '#d4a373';
          ctx.font = 'bold 18px system-ui, sans-serif';
          ctx.fillText('?', 0, 2);
        }
        ctx.restore();
      }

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
      chiptune.start('memory');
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
