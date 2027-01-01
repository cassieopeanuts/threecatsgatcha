import {
  ARCADE_STAR_UNLOCK_THRESHOLD,
  GAME_DISC_BY_ID,
  GAME_DISC_CATALOG,
  getDiscControls,
  getDiscDesc,
  getDiscGenreBadge,
  getDiscLabel,
  getDiscTitle,
  type GameDiscDefinition,
} from '../arcade/catalog.ts';
import { mountMiniGame, type MiniGameController } from '../arcade/games/index.ts';
import { DISC_THUMB_URL, HOME_ITEM_URLS } from '../assets/homeAssets.ts';
import { chiptune } from '../audio/chiptune.ts';
import { musicManager } from '../audio/musicManager.ts';
import { sfx } from '../audio/sfx.ts';
import { GAME_CONFIG } from '../config.ts';
import { getTotalLevelStars } from '../core/levels.ts';
import type { GameSnapshot } from '../core/types.ts';
import { CAT_BY_ID } from '../gacha/catalog.ts';
import { t } from '../i18n/index.ts';
import { DiscCarousel3D } from '../render3d/DiscCarousel3D.ts';
import {
  getSharedSecondaryStage,
  type SharedSecondaryStage3D,
} from '../render3d/stageManager.ts';

export interface ArcadeFinishResult {
  coins: number;
  spins: number;
  isNewBest: boolean;
  won?: boolean;
  locked?: boolean;
}

export interface ArcadeConsoleActions {
  onClose: () => void;
  onFinishGame: (discId: string, score: number, won?: boolean) => ArcadeFinishResult;
  onGoToGacha: () => void;
  onBeforeStartRun?: (discId: string) => boolean;
  onModalClosed?: () => void;
}

export interface ArcadeConsoleOptions {
  unlockedOverride?: boolean;
  stage?: SharedSecondaryStage3D;
  nowMs?: () => number;
}

let activeController: MiniGameController | null = null;
let activeCarousel: DiscCarousel3D | null = null;
let activeCarouselUnbind: (() => void) | null = null;
let lockoutTimerId: ReturnType<typeof setInterval> | null = null;
let scanlinesEnabled = true;

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function clearLockoutTimer(): void {
  if (lockoutTimerId !== null) {
    clearInterval(lockoutTimerId);
    lockoutTimerId = null;
  }
}

function stopActiveGame(): void {
  if (activeController) {
    activeController.destroy();
    activeController = null;
  }
  chiptune.stop();
}

function cleanupCarouselBindings(): void {
  activeCarouselUnbind?.();
  activeCarouselUnbind = null;
}

export function getActiveDiscCarousel(): DiscCarousel3D | null {
  return activeCarousel;
}

export function unmountArcadeConsoleModal(container: HTMLElement): void {
  stopActiveGame();
  clearLockoutTimer();
  cleanupCarouselBindings();
  if (activeCarousel) {
    activeCarousel.dispose();
    activeCarousel = null;
  }
  container.innerHTML = '';
}

export function openArcadeConsoleModal(
  container: HTMLElement,
  state: GameSnapshot,
  actions: ArcadeConsoleActions,
  options: ArcadeConsoleOptions = {},
): void {
  stopActiveGame();
  clearLockoutTimer();
  cleanupCarouselBindings();

  const locale = state.locale;
  const nowFn = options.nowMs ?? (() => Date.now());
  const stage = options.stage ?? getSharedSecondaryStage();
  const totalStars = getTotalLevelStars(state.levelStars);
  const ownedDiscs = state.ownedDiscs ?? {};
  const highScores = { ...(state.discHighScores ?? {}) };
  const isUnlocked =
    Boolean(options.unlockedOverride) ||
    Boolean(state.ownedHomeItems['toy_ps1_console']) ||
    totalStars >= ARCADE_STAR_UNLOCK_THRESHOLD;

  const maxLives = GAME_CONFIG.arcade.maxLives;
  let currentLives =
    typeof state.arcadeLives === 'number'
      ? Math.max(0, Math.min(maxLives, state.arcadeLives))
      : maxLives;
  let lockedUntilMs: number | null = state.arcadeLockedUntilMs ?? null;

  if (!activeCarousel) {
    activeCarousel = new DiscCarousel3D();
  }
  const carousel = activeCarousel;
  carousel.setItems(GAME_DISC_CATALOG, ownedDiscs, locale);
  stage.registerController('arcade_carousel', carousel);

  let currentDisc: GameDiscDefinition | null = null;
  let lastResult: {
    score: number;
    coins: number;
    spins: number;
    isNewBest: boolean;
    won: boolean;
    locked: boolean;
  } | null = null;

  const syncWindowExpiration = () => {
    const now = nowFn();
    if (lockedUntilMs !== null && now >= lockedUntilMs) {
      lockedUntilMs = null;
      currentLives = maxLives;
      return true;
    }
    return false;
  };

  const isLockedNow = () => {
    syncWindowExpiration();
    return (lockedUntilMs !== null && nowFn() < lockedUntilMs) || currentLives <= 0;
  };

  const closeAll = () => {
    stopActiveGame();
    clearLockoutTimer();
    cleanupCarouselBindings();
    if (stage.getActiveMode() === 'arcade_carousel') {
      stage.deactivate();
    }
    musicManager.resume();
    container.innerHTML = '';
    actions.onModalClosed?.();
    actions.onClose();
  };

  const renderLivesMarkup = (): string => {
    const hearts = Array.from({ length: maxLives }, (_, i) =>
      i < currentLives ? '❤' : '♡',
    ).join('');
    const label = locale === 'ru' ? `Жизни: ${currentLives}/${maxLives}` : `Lives: ${currentLives}/${maxLives}`;
    return `
      <span
        data-testid="arcade-lives"
        title="${escapeHtml(label)}"
        style="display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:999px;background:#ffe7f0;color:#d62467;font-size:11px;font-weight:900;border:1.5px solid #ffb8d2;"
      >
        <span aria-hidden="true">${hearts}</span>
        <span>${currentLives}/${maxLives}</span>
      </span>
    `;
  };

  const updateSelectedCardDom = () => {
    const disc = carousel.getSelectedDisc() ?? GAME_DISC_CATALOG[0];
    if (!disc) return;
    const owned = ownedDiscs[disc.id];
    const best = highScores[disc.id] ?? 0;
    const locked = isLockedNow();

    const titleEl = container.querySelector<HTMLElement>('[data-testid="arcade-selected-title"]');
    const descEl = container.querySelector<HTMLElement>('[data-testid="arcade-selected-desc"]');
    const badgeEl = container.querySelector<HTMLElement>('[data-testid="arcade-selected-badges"]');
    const rewardEl = container.querySelector<HTMLElement>('[data-testid="arcade-win-reward"]');
    const playBtn = container.querySelector<HTMLButtonElement>('[data-testid="arcade-play-selected"]');

    if (titleEl) {
      titleEl.textContent = owned
        ? getDiscTitle(disc, locale)
        : locale === 'ru'
          ? '??? (Закрыто)'
          : '??? (Locked)';
    }
    if (descEl) {
      descEl.textContent = owned
        ? getDiscDesc(disc, locale)
        : locale === 'ru'
          ? 'Выбей этот диск из гача-рулетки!'
          : 'Pull this disc from the Gacha Roulette!';
    }
    if (badgeEl) {
      const tierChip = owned ? `<span class="disc-tier-chip" style="position:static;">T${owned.tier}</span>` : '';
      const bestChip = best > 0 ? `<span class="disc-best-pill">★ ${best}</span>` : '';
      badgeEl.innerHTML = `
        <span class="cat-badge rarity-${disc.rarity}">${disc.rarity.toUpperCase()}</span>
        <span style="padding:2px 6px;border-radius:999px;font-size:9px;font-weight:900;background:#e8f0ff;color:#2c4470;">${escapeHtml(getDiscLabel(disc, locale))}</span>
        <span style="padding:2px 6px;border-radius:999px;font-size:9px;font-weight:800;background:#f4eaff;color:#6236b8;">${escapeHtml(getDiscGenreBadge(disc.genre, locale))}</span>
        ${tierChip}
        ${bestChip}
      `;
    }
    if (rewardEl) {
      rewardEl.textContent =
        locale === 'ru'
          ? `Победа (${disc.spinScoreTarget}+ очков) → +1 крутка · 1 раз / 24 ч`
          : `Win (${disc.spinScoreTarget}+ pts) → +1 Gacha Spin · Once per 24h`;
    }
    if (playBtn) {
      playBtn.dataset.discId = disc.id;
      playBtn.disabled = !owned || locked;
      playBtn.className = `arcade-disc-play-btn ${owned && !locked ? 'btn-primary' : 'btn-secondary'}`;
      if (!owned) {
        playBtn.textContent = t(locale, 'arcade.lockedDisc');
      } else if (locked) {
        playBtn.textContent = locale === 'ru' ? 'До завтра' : 'Until Tomorrow';
      } else {
        playBtn.textContent = t(locale, 'arcade.play');
      }
    }
  };

  const renderHub = () => {
    stopActiveGame();
    clearLockoutTimer();
    cleanupCarouselBindings();
    musicManager.resume();
    currentDisc = null;
    lastResult = null;
    syncWindowExpiration();

    const ownedCount = GAME_DISC_CATALOG.filter((d) => Boolean(ownedDiscs[d.id])).length;
    const locked = isLockedNow();
    const remainingMs = lockedUntilMs !== null ? Math.max(0, lockedUntilMs - nowFn()) : 0;

    const lockoutBannerHtml = locked
      ? `
        <div
          data-testid="arcade-lockout-banner"
          style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 11px;border-radius:14px;background:#fff0f4;border:1.5px solid #ffb5c8;color:#9d1e48;font-size:11px;font-weight:800;"
        >
          <span>${escapeHtml(
            locale === 'ru'
              ? 'Доступ закрыт до завтра'
              : 'Locked until tomorrow',
          )}</span>
          <span data-testid="arcade-lockout-countdown" style="font-variant-numeric:tabular-nums;font-weight:900;">${formatCountdown(remainingMs)}</span>
        </div>
      `
      : '';

    container.innerHTML = `
      <div class="modal-backdrop arcade-modal-backdrop" data-testid="arcade-console-modal">
        <div class="arcade-shell-card" role="dialog" aria-modal="true" aria-label="${escapeHtml(t(locale, 'arcade.title'))}">
          <div class="arcade-head">
            <div class="arcade-head-left">
              <img class="arcade-console-thumb" src="${HOME_ITEM_URLS.toy_ps1_console ?? DISC_THUMB_URL}" alt="" width="42" height="42" />
              <div>
                <h2 class="arcade-title">${escapeHtml(t(locale, 'arcade.title'))}</h2>
                <div class="arcade-sub">${escapeHtml(t(locale, 'arcade.discsOwned', { owned: ownedCount, total: GAME_DISC_CATALOG.length }))}</div>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;">
              ${isUnlocked ? renderLivesMarkup() : ''}
              <button type="button" class="play-menu-close-btn" data-testid="arcade-close-btn" aria-label="${escapeHtml(t(locale, 'arcade.close'))}">✕</button>
            </div>
          </div>

          ${
            !isUnlocked
              ? `
                <div class="arcade-locked-banner">
                  <div class="arcade-locked-title">${escapeHtml(t(locale, 'arcade.lockedTitle'))}</div>
                  <p class="arcade-locked-desc">${escapeHtml(t(locale, 'arcade.lockedDesc', { stars: totalStars }))}</p>
                  <button type="button" class="btn-primary btn-modal" data-testid="arcade-goto-gacha-btn">
                    ${escapeHtml(t(locale, 'nav.gacha'))}
                  </button>
                </div>
              `
              : `
                <div class="crt-preview-strip">
                  <span class="crt-led" aria-hidden="true"></span>
                  <span class="crt-banner-copy">${escapeHtml(t(locale, 'arcade.subtitle'))}</span>
                  <button type="button" class="crt-scan-toggle ${scanlinesEnabled ? 'is-on' : ''}" data-testid="arcade-scanlines-btn">
                    ${escapeHtml(t(locale, 'arcade.scanlines'))}
                  </button>
                </div>
                ${lockoutBannerHtml}
                <div style="position:relative;border-radius:18px;overflow:hidden;background:#1d243b;height:184px;border:2px solid #354166;box-shadow:inset 0 2px 12px rgba(0,0,0,0.4);">
                  <div data-testid="arcade-carousel-host" style="position:absolute;inset:0;width:100%;height:100%;"></div>
                  <button
                    type="button"
                    data-testid="arcade-carousel-prev"
                    aria-label="${locale === 'ru' ? 'Предыдущая игра' : 'Previous game'}"
                    style="position:absolute;left:8px;top:50%;transform:translateY(-50%);z-index:4;width:32px;height:32px;border-radius:50%;background:rgba(255,255,255,0.88);color:#1d243b;font-weight:900;font-size:15px;box-shadow:0 3px 8px rgba(0,0,0,0.35);"
                  >‹</button>
                  <button
                    type="button"
                    data-testid="arcade-carousel-next"
                    aria-label="${locale === 'ru' ? 'Следующая игра' : 'Next game'}"
                    style="position:absolute;right:8px;top:50%;transform:translateY(-50%);z-index:4;width:32px;height:32px;border-radius:50%;background:rgba(255,255,255,0.88);color:#1d243b;font-weight:900;font-size:15px;box-shadow:0 3px 8px rgba(0,0,0,0.35);"
                  >›</button>
                </div>
                <div
                  data-testid="arcade-selected-card"
                  style="display:flex;flex-direction:column;gap:6px;padding:10px 12px;border-radius:18px;background:#ffffff;border:2px solid #e4eefb;box-shadow:0 3px 0 rgba(24,46,86,0.12);"
                >
                  <div data-testid="arcade-selected-badges" style="display:flex;align-items:center;flex-wrap:wrap;gap:5px;"></div>
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                    <div style="min-width:0;flex:1;">
                      <div data-testid="arcade-selected-title" class="arcade-disc-title"></div>
                      <div data-testid="arcade-selected-desc" class="arcade-disc-desc"></div>
                    </div>
                    <button
                      type="button"
                      class="arcade-disc-play-btn btn-primary"
                      data-testid="arcade-play-selected"
                    ></button>
                  </div>
                  <div
                    data-testid="arcade-win-reward"
                    style="padding:4px 9px;border-radius:10px;background:#fff7db;color:#855200;font-size:10.5px;font-weight:800;text-align:center;"
                  ></div>
                </div>
              `
          }
        </div>
      </div>
    `;

    container.querySelector('[data-testid="arcade-close-btn"]')?.addEventListener('click', closeAll);
    container.querySelector('.arcade-modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeAll();
    });
    container.querySelector('[data-testid="arcade-goto-gacha-btn"]')?.addEventListener('click', () => {
      closeAll();
      actions.onGoToGacha();
    });
    container.querySelector('[data-testid="arcade-scanlines-btn"]')?.addEventListener('click', () => {
      scanlinesEnabled = !scanlinesEnabled;
      renderHub();
    });

    if (isUnlocked) {
      const hostEl = container.querySelector<HTMLElement>('[data-testid="arcade-carousel-host"]');
      if (hostEl) {
        stage.activate('arcade_carousel', hostEl);
        activeCarouselUnbind = carousel.bindPointerEvents(
          hostEl,
          () => {
            sfx.playTap();
            updateSelectedCardDom();
          },
          (disc) => {
            if (ownedDiscs[disc.id] && !isLockedNow()) {
              launchDisc(disc.id);
            }
          },
        );
      }

      container.querySelector('[data-testid="arcade-carousel-prev"]')?.addEventListener('click', () => {
        sfx.playTap();
        carousel.stepIndex(-1);
        updateSelectedCardDom();
      });
      container.querySelector('[data-testid="arcade-carousel-next"]')?.addEventListener('click', () => {
        sfx.playTap();
        carousel.stepIndex(1);
        updateSelectedCardDom();
      });
      container.querySelector('[data-testid="arcade-play-selected"]')?.addEventListener('click', () => {
        const disc = carousel.getSelectedDisc();
        if (disc && ownedDiscs[disc.id] && !isLockedNow()) {
          launchDisc(disc.id);
        }
      });

      updateSelectedCardDom();

      if (locked && lockedUntilMs !== null) {
        lockoutTimerId = setInterval(() => {
          if (syncWindowExpiration()) {
            renderHub();
            return;
          }
          const cdEl = container.querySelector<HTMLElement>('[data-testid="arcade-lockout-countdown"]');
          if (cdEl && lockedUntilMs !== null) {
            cdEl.textContent = formatCountdown(Math.max(0, lockedUntilMs - nowFn()));
          }
        }, 1000);
      }
    }
  };

  const launchDisc = (discId: string) => {
    const disc = GAME_DISC_BY_ID.get(discId);
    if (!disc || !ownedDiscs[discId] || isLockedNow()) return;

    if (actions.onBeforeStartRun && !actions.onBeforeStartRun(discId)) {
      renderHub();
      return;
    }

    currentLives = Math.max(0, currentLives - 1);
    if (currentLives === 0 && lockedUntilMs === null) {
      lockedUntilMs = nowFn() + GAME_CONFIG.arcade.lockoutMs;
    }

    stopActiveGame();
    clearLockoutTimer();
    cleanupCarouselBindings();
    stage.setPaused(true);
    musicManager.pause();

    currentDisc = disc;
    lastResult = null;
    sfx.playPs1BootChime();

    const equippedId = state.equippedCatIds[0];
    const catElement = equippedId ? CAT_BY_ID.get(equippedId)?.element ?? disc.element : disc.element;

    container.innerHTML = `
      <div class="modal-backdrop arcade-modal-backdrop" data-testid="arcade-game-modal">
        <div class="arcade-shell-card arcade-shell-card--tv" role="dialog" aria-modal="true">
          <div class="arcade-head">
            <div class="arcade-head-left">
              <img class="arcade-disc-cd-mini is-spinning-fast" src="${DISC_THUMB_URL}" alt="" width="28" height="28" />
              <div>
                <h2 class="arcade-title">${escapeHtml(getDiscTitle(disc, locale))}</h2>
                <div class="arcade-sub">${escapeHtml(getDiscControls(disc, locale))}</div>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;">
              ${renderLivesMarkup()}
              <button type="button" class="hud-action-btn arcade-back-btn" data-testid="arcade-back-discs-btn">
                ${escapeHtml(t(locale, 'arcade.backToDiscs'))}
              </button>
            </div>
          </div>

          <div class="crt-tv-bezel">
            <div class="crt-screen-wrap ${scanlinesEnabled ? 'has-scanlines' : ''}">
              <canvas id="arcade-game-canvas" class="arcade-game-canvas" width="320" height="260"></canvas>
              <div id="arcade-result-overlay" class="arcade-result-overlay is-hidden"></div>
            </div>
            <div class="crt-tv-footer">
              <span class="crt-score-pill" data-testid="arcade-live-score">${escapeHtml(t(locale, 'arcade.score', { score: 0 }))}</span>
              <span class="crt-best-pill">${escapeHtml(t(locale, 'arcade.best', { score: highScores[disc.id] ?? 0 }))}</span>
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelector('[data-testid="arcade-back-discs-btn"]')?.addEventListener('click', renderHub);

    const canvas = container.querySelector<HTMLCanvasElement>('#arcade-game-canvas');
    const scoreEl = container.querySelector<HTMLElement>('[data-testid="arcade-live-score"]');
    const resultOverlay = container.querySelector<HTMLElement>('#arcade-result-overlay');
    if (!canvas) return;

    activeController = mountMiniGame(disc.genre, canvas, {
      catElement,
      spinScoreTarget: disc.spinScoreTarget,
      locale,
      onScoreChange: (score) => {
        if (scoreEl) scoreEl.textContent = t(locale, 'arcade.score', { score });
      },
      onGameOver: (finalScore, wonArg) => {
        const won = wonArg ?? finalScore >= disc.spinScoreTarget;
        const res = actions.onFinishGame(disc.id, finalScore, won);
        const resolvedWon = res.won ?? won;
        if (resolvedWon) {
          currentLives = Math.min(maxLives, currentLives + 1);
          lockedUntilMs = nowFn() + GAME_CONFIG.arcade.lockoutMs;
        }
        const resolvedLocked = res.locked ?? isLockedNow();
        highScores[disc.id] = Math.max(highScores[disc.id] ?? 0, finalScore);
        lastResult = {
          score: finalScore,
          coins: res.coins,
          spins: resolvedWon ? res.spins : 0,
          isNewBest: res.isNewBest,
          won: resolvedWon,
          locked: resolvedLocked,
        };

        if (resultOverlay && currentDisc) {
          resultOverlay.classList.remove('is-hidden');
          const outcomeLabel = resolvedWon
            ? locale === 'ru'
              ? 'ПОБЕДА!'
              : 'VICTORY!'
            : locale === 'ru'
              ? 'ПОРАЖЕНИЕ'
              : 'DEFEAT';
          const outcomeColor = resolvedWon ? '#149e6b' : '#d62467';
          const lockNote = resolvedLocked
            ? `<div style="font-size:10.5px;font-weight:800;color:#9d1e48;">${escapeHtml(
                locale === 'ru'
                  ? 'Приставка закрыта до завтра'
                  : 'Arcade locked until tomorrow',
              )}</div>`
            : '';

          resultOverlay.innerHTML = `
            <div class="arcade-result-box" data-testid="arcade-game-over">
              <div style="font-size:13px;font-weight:900;color:${outcomeColor};">${escapeHtml(outcomeLabel)}</div>
              ${res.isNewBest ? `<div class="arcade-new-best">${escapeHtml(t(locale, 'arcade.newBest'))}</div>` : ''}
              <div class="arcade-final-score">${escapeHtml(t(locale, 'arcade.score', { score: lastResult.score }))}</div>
              <div class="arcade-reward-row">
                <span class="result-coins-pill">${escapeHtml(t(locale, 'arcade.reward', { coins: res.coins }))}</span>
                ${lastResult.spins > 0 ? `<span class="pull-tag pull-tag--pity">${escapeHtml(t(locale, 'arcade.rewardSpin'))}</span>` : ''}
              </div>
              ${lockNote}
              <div class="arcade-result-btns">
                <button type="button" class="btn-primary btn-card" data-testid="arcade-replay-btn" ${resolvedLocked ? 'disabled' : ''}>${escapeHtml(t(locale, 'arcade.playAgain'))}</button>
                <button type="button" class="btn-secondary btn-card" data-testid="arcade-discs-btn">${escapeHtml(t(locale, 'arcade.backToDiscs'))}</button>
              </div>
            </div>
          `;
          resultOverlay.querySelector('[data-testid="arcade-replay-btn"]')?.addEventListener('click', () => {
            if (!resolvedLocked) launchDisc(disc.id);
          });
          resultOverlay.querySelector('[data-testid="arcade-discs-btn"]')?.addEventListener('click', renderHub);
        }
      },
    });
    activeController.start();
  };

  renderHub();
}
