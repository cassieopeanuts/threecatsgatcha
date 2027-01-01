import {
  CHAR_ASSET_URLS,
  getCatAssets,
  PAW_ASSET_URLS,
} from '../assets/catAssets.ts';
import { GAME_CONFIG } from '../config.ts';
import { getLevelById, LEVELS } from '../core/levels.ts';
import type { GameSnapshot } from '../core/types.ts';
import { CAT_BY_ID } from '../gacha/catalog.ts';
import { t } from '../i18n/index.ts';

export interface LevelResultModalActions {
  onNextLevel: () => void;
  onRetryLevel: () => void;
  onWatchAdForMoves: () => void;
  onChallengeBoss?: (biomeIndex: number) => void;
  unlockBiomesOverride?: boolean;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderLevelResultModal(
  container: HTMLElement,
  state: GameSnapshot,
  rewardGrantedThisWin: boolean,
  actions: LevelResultModalActions,
  coinsEarnedThisWin = 0,
): void {
  if (state.level.status === 'playing') {
    container.innerHTML = '';
    return;
  }

  const { locale } = state;
  const levelDef = getLevelById(state.level.levelId);
  const isWin = state.level.status === 'won';
  const hasNextLevel = state.level.levelId < LEVELS.length;

  const unlockedCatsHtml =
    isWin && state.newlyUnlockedCatIds.length > 0
      ? `
        <div class="result-unlocks-box" data-testid="unlocked-cats-notice">
          <div class="result-unlocks-title">${escapeHtml(t(locale, 'modal.unlockedCats'))}</div>
          <div class="result-unlocks-list">
            ${state.newlyUnlockedCatIds
              .map((catId) => {
                const cat = CAT_BY_ID.get(catId);
                if (!cat) return '';
                const assets = getCatAssets(cat);
                return `
                  <span class="unlock-cat-chip">
                    <img class="unlock-cat-paw" src="${assets.pawFrontUrl}" alt="" width="18" height="18" />
                    <span class="cat-badge rarity-${cat.rarity}">${escapeHtml(cat.symbol)}</span>
                    <span>${escapeHtml(t(locale, cat.nameKey))}</span>
                  </span>
                `;
              })
              .join('')}
          </div>
        </div>
      `
      : '';

  if (isWin) {
    const completedBiome = levelDef.id % 10 === 0 ? levelDef.id / 10 : 0;
    const bossPending =
      completedBiome >= 1 &&
      !Boolean(state.biomeBossCleared?.[completedBiome]);
    const canAdvanceNext =
      hasNextLevel && (!bossPending || Boolean(actions.unlockBiomesOverride));

    const spinWordRu = (n: number): string => {
      const m100 = Math.abs(n) % 100;
      const m10 = m100 % 10;
      if (m100 >= 11 && m100 <= 14) return 'круток';
      if (m10 === 1) return 'крутка';
      if (m10 >= 2 && m10 <= 4) return 'крутки';
      return 'круток';
    };
    const rewardText = rewardGrantedThisWin
      ? locale === 'ru'
        ? `Награда: +${levelDef.rewardSpins} ${spinWordRu(levelDef.rewardSpins)}`
        : t(locale, 'modal.rewardSpins', { count: levelDef.rewardSpins })
      : t(locale, 'modal.rewardAlreadyClaimed');

    const coinsPillHtml =
      coinsEarnedThisWin > 0
        ? `
          <div class="result-coins-pill" data-testid="result-coins-earned">
            <span class="coin-glyph" aria-hidden="true">🐟</span>
            <span>${escapeHtml(t(locale, 'modal.rewardCoins', { count: coinsEarnedThisWin }))}</span>
          </div>
        `
        : '';

    const bossBannerHtml =
      bossPending && actions.onChallengeBoss
        ? `<div class="result-boss-gate-note">${escapeHtml(
            t(locale, 'modal.bossGateTitle', { biome: completedBiome }),
          )}</div>`
        : '';

    container.innerHTML = `
      <div class="modal-backdrop result-modal-backdrop" data-testid="level-result-modal" role="dialog" aria-modal="true">
        <div class="modal-card result-modal-card result-modal-card--win">
          <div class="result-companion-stage result-companion-stage--win" aria-hidden="true">
            <img class="result-companion-char" src="${CHAR_ASSET_URLS.sun}" alt="" />
            <img class="result-companion-paw" src="${PAW_ASSET_URLS.sun.front}" alt="" width="34" height="34" />
          </div>
          <h2 class="result-title">${escapeHtml(t(locale, 'modal.winTitle'))}</h2>
          <p class="result-subtitle">${escapeHtml(t(locale, 'modal.winSubtitle'))}</p>

          <div class="result-stats-row">
            <div class="result-stat-pill">
              <span>${escapeHtml(t(locale, 'hud.score'))}:</span>
              <strong>${state.level.score}</strong>
            </div>
            <div class="result-stat-pill">
              <span>${escapeHtml(t(locale, 'hud.level', { level: levelDef.id }))}</span>
            </div>
          </div>

          <div class="result-rewards-stack">
            <div class="result-reward-banner ${rewardGrantedThisWin ? 'is-fresh' : 'is-claimed'}">
              <span class="ticket-glyph" aria-hidden="true">★</span>
              <span>${escapeHtml(rewardText)}</span>
            </div>
            ${coinsPillHtml}
          </div>

          ${unlockedCatsHtml}
          ${bossBannerHtml}

          <div class="result-actions">
            ${
              completedBiome >= 1 && actions.onChallengeBoss
                ? `<button type="button" class="btn-primary result-btn result-boss-btn" data-testid="result-boss-challenge-btn">👑 ${escapeHtml(
                    t(locale, 'modal.challengeBoss'),
                  )}</button>`
                : ''
            }
            ${
              canAdvanceNext
                ? `<button type="button" class="btn-primary result-btn" data-testid="next-level-btn">${escapeHtml(t(locale, 'modal.nextLevel'))}</button>`
                : ''
            }
            <button type="button" class="btn-secondary result-btn" data-testid="retry-level-btn">
              ${escapeHtml(t(locale, 'modal.retry'))}
            </button>
          </div>
        </div>
      </div>
    `;

    container
      .querySelector<HTMLButtonElement>('[data-testid="result-boss-challenge-btn"]')
      ?.addEventListener('click', () => {
        if (completedBiome >= 1) actions.onChallengeBoss?.(completedBiome);
      });

    container
      .querySelector<HTMLButtonElement>('[data-testid="next-level-btn"]')
      ?.addEventListener('click', actions.onNextLevel);

    container
      .querySelector<HTMLButtonElement>('[data-testid="retry-level-btn"]')
      ?.addEventListener('click', actions.onRetryLevel);
    return;
  }

  const extraMovesCount = GAME_CONFIG.gacha.extraMovesPerAd;
  const canWatchAdMoves = !state.usedExtraMovesAd;

  container.innerHTML = `
    <div class="modal-backdrop result-modal-backdrop" data-testid="level-result-modal" role="dialog" aria-modal="true">
      <div class="modal-card result-modal-card result-modal-card--loss">
        <div class="result-companion-stage result-companion-stage--loss" aria-hidden="true">
          <img class="result-companion-char" src="${CHAR_ASSET_URLS.berry}" alt="" />
          <img class="result-companion-paw" src="${PAW_ASSET_URLS.berry.front}" alt="" width="34" height="34" />
        </div>
        <h2 class="result-title">${escapeHtml(t(locale, 'modal.loseTitle'))}</h2>
        <p class="result-subtitle">${escapeHtml(t(locale, 'modal.loseSubtitle', { moves: extraMovesCount }))}</p>

        <div class="result-stats-row">
          <div class="result-stat-pill">
            <span>${escapeHtml(t(locale, 'hud.score'))}:</span>
            <strong>${state.level.score}</strong>
          </div>
        </div>

        <div class="result-actions">
          ${
            canWatchAdMoves
              ? `<button type="button" class="btn-yandex-ad result-btn" data-testid="watch-ad-moves-btn">
                  <span class="ad-badge-y" aria-hidden="true">▶</span>
                  <span>${escapeHtml(t(locale, 'modal.watchAdMoves', { moves: extraMovesCount }))}</span>
                </button>`
              : ''
          }
          <button type="button" class="btn-secondary result-btn" data-testid="retry-level-btn">
            ${escapeHtml(t(locale, 'modal.retry'))}
          </button>
        </div>
      </div>
    </div>
  `;

  container
    .querySelector<HTMLButtonElement>('[data-testid="watch-ad-moves-btn"]')
    ?.addEventListener('click', actions.onWatchAdForMoves);

  container
    .querySelector<HTMLButtonElement>('[data-testid="retry-level-btn"]')
    ?.addEventListener('click', actions.onRetryLevel);
}
