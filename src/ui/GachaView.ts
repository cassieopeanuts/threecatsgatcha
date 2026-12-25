import { CHAR_ASSET_URLS, getCatAssets, PAW_ASSET_URLS } from '../assets/catAssets.ts';
import { GAME_CONFIG } from '../config.ts';
import type { GameSnapshot, Rarity, TileKind } from '../core/types.ts';
import { t, type TranslationKey } from '../i18n/index.ts';

export interface GachaViewActions {
  onWatchAdForSpin: () => void;
  onPull: (count: 1 | 10) => void;
}

const RARITY_KEYS: Record<Rarity, TranslationKey> = {
  common: 'rarity.common',
  rare: 'rarity.rare',
  sr: 'rarity.sr',
  ssr: 'rarity.ssr',
};

const TILE_NAME_KEYS: Record<TileKind, TranslationKey> = {
  sun: 'tile.sun',
  mint: 'tile.mint',
  berry: 'tile.berry',
  sky: 'tile.sky',
  plum: 'tile.plum',
};

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderGachaView(
  container: HTMLElement,
  state: GameSnapshot,
  actions: GachaViewActions,
): void {
  const { locale } = state;
  const cost1 = GAME_CONFIG.gacha.singlePullCostSpins;
  const cost10 = GAME_CONFIG.gacha.tenPullCostSpins;
  const canPull1 = state.spins >= cost1;
  const canPull10 = state.spins >= cost10;

  const remainingSR = Math.max(1, GAME_CONFIG.gacha.hardPitySR - state.pity.sinceSR);
  const remainingSSR = Math.max(1, GAME_CONFIG.gacha.hardPitySSR - state.pity.sinceSSR);

  let pullsInnerHtml = '';
  if (state.lastPulls.length === 1) {
    const entry = state.lastPulls[0];
    const assets = getCatAssets(entry.cat);
    const statusBadge = entry.isNew
      ? `<span class="pull-tag pull-tag--new">${escapeHtml(t(locale, 'gacha.newCat'))}</span>`
      : `<span class="pull-tag pull-tag--dup">${escapeHtml(
          t(locale, 'gacha.duplicate', { shards: entry.shardsGranted }),
        )}</span>`;
    const pityBadge =
      entry.triggeredPity !== 'none'
        ? `<span class="pull-tag pull-tag--pity">${escapeHtml(
            t(locale, 'gacha.pityTriggered', {
              rarity: entry.triggeredPity.toUpperCase(),
            }),
          )}</span>`
        : '';

    pullsInnerHtml = `
      <article
        class="pull-hero-card pull-card--${entry.cat.rarity} pull-card--el-${entry.cat.element}"
        data-testid="pull-card-${entry.cat.id}"
      >
        <div class="pull-hero-stage pull-hero-stage--${entry.cat.element}">
          <img
            class="pull-hero-char-img"
            src="${assets.characterUrl}"
            alt="${escapeHtml(t(locale, entry.cat.nameKey))}"
          />
          <img
            class="pull-hero-paw-img"
            src="${assets.pawFrontUrl}"
            alt=""
            width="36"
            height="36"
          />
        </div>
        <div class="pull-hero-info">
          <div class="pull-hero-badges">
            <span class="cat-badge rarity-${entry.cat.rarity}">${escapeHtml(entry.cat.symbol)}</span>
            <span class="pull-element-pill pull-element-pill--${entry.cat.element}">
              ${escapeHtml(t(locale, TILE_NAME_KEYS[entry.cat.element]))}
            </span>
          </div>
          <div class="pull-hero-name">${escapeHtml(t(locale, entry.cat.nameKey))}</div>
          <div class="pull-cat-rarity">${escapeHtml(t(locale, RARITY_KEYS[entry.cat.rarity]))}</div>
          <div class="pull-hero-tagline">${escapeHtml(t(locale, entry.cat.taglineKey))}</div>
          <div class="pull-tags">${statusBadge}${pityBadge}</div>
        </div>
      </article>
    `;
  } else if (state.lastPulls.length > 1) {
    pullsInnerHtml = `
      <div class="pull-results-grid">
        ${state.lastPulls
          .map((entry) => {
            const assets = getCatAssets(entry.cat);
            const statusBadge = entry.isNew
              ? `<span class="pull-tag pull-tag--new">${escapeHtml(t(locale, 'gacha.newCat'))}</span>`
              : `<span class="pull-tag pull-tag--dup">${escapeHtml(
                  t(locale, 'gacha.duplicate', { shards: entry.shardsGranted }),
                )}</span>`;
            const pityBadge =
              entry.triggeredPity !== 'none'
                ? `<span class="pull-tag pull-tag--pity">${escapeHtml(
                    t(locale, 'gacha.pityTriggered', {
                      rarity: entry.triggeredPity.toUpperCase(),
                    }),
                  )}</span>`
                : '';

            return `
              <article
                class="pull-card pull-card--${entry.cat.rarity} pull-card--el-${entry.cat.element}"
                data-testid="pull-card-${entry.cat.id}"
              >
                <div class="pull-card-top">
                  <span class="cat-badge rarity-${entry.cat.rarity}">${escapeHtml(entry.cat.symbol)}</span>
                  <img
                    class="pull-paw-badge"
                    src="${assets.pawFrontUrl}"
                    alt=""
                    title="${escapeHtml(t(locale, TILE_NAME_KEYS[entry.cat.element]))}"
                    width="24"
                    height="24"
                  />
                </div>
                <div class="pull-portrait-stage pull-portrait-stage--${entry.cat.element}">
                  <img
                    class="pull-portrait-img"
                    src="${assets.characterUrl}"
                    alt="${escapeHtml(t(locale, entry.cat.nameKey))}"
                  />
                </div>
                <div class="pull-cat-name">${escapeHtml(t(locale, entry.cat.nameKey))}</div>
                <div class="pull-cat-rarity">${escapeHtml(t(locale, RARITY_KEYS[entry.cat.rarity]))}</div>
                <div class="pull-tags">${statusBadge}${pityBadge}</div>
              </article>
            `;
          })
          .join('')}
      </div>
    `;
  }

  const pullsHtml =
    state.lastPulls.length === 0
      ? ''
      : `
        <section class="panel-card gacha-results-card" data-testid="gacha-results">
          <h3 class="section-heading">${escapeHtml(t(locale, 'gacha.recentPulls'))}</h3>
          ${pullsInnerHtml}
        </section>
      `;

  container.innerHTML = `
    <div class="tab-scroll-inner">
      <section class="panel-card gacha-banner-card">
        <div class="gacha-showcase-stage" aria-hidden="true">
          <img class="gacha-hero-paw gacha-hero-paw--left" src="${PAW_ASSET_URLS.sun.front}" alt="" width="34" height="34" />
          <img class="gacha-hero-cat gacha-hero-cat--side" src="${CHAR_ASSET_URLS.mint}" alt="" />
          <img class="gacha-hero-cat gacha-hero-cat--center" src="${CHAR_ASSET_URLS.sun}" alt="" />
          <img class="gacha-hero-cat gacha-hero-cat--side" src="${CHAR_ASSET_URLS.plum}" alt="" />
          <img class="gacha-hero-paw gacha-hero-paw--right" src="${PAW_ASSET_URLS.plum.front}" alt="" width="34" height="34" />
        </div>
        <div class="banner-header">
          <div>
            <h2 class="banner-title">${escapeHtml(t(locale, 'gacha.bannerTitle'))}</h2>
            <p class="banner-desc">${escapeHtml(t(locale, 'gacha.bannerDesc'))}</p>
          </div>
        </div>
        <div class="banner-odds">${escapeHtml(t(locale, 'gacha.odds'))}</div>
        <div class="pity-row">
          <div class="pity-pill" data-testid="pity-sr">
            ${escapeHtml(t(locale, 'gacha.pitySR', { count: remainingSR }))}
          </div>
          <div class="pity-pill" data-testid="pity-ssr">
            ${escapeHtml(t(locale, 'gacha.pitySSR', { count: remainingSSR }))}
          </div>
          <div class="pity-pill pity-pill--spins" data-testid="gacha-spins">
            <span class="ticket-glyph" aria-hidden="true">★</span>
            ${escapeHtml(t(locale, 'hud.spins'))}: <strong>${state.spins}</strong>
          </div>
        </div>
      </section>

      <section class="panel-card gacha-actions-card">
        <button
          type="button"
          class="btn-yandex-ad"
          data-testid="watch-ad-spin-btn"
        >
          <span class="ad-badge-y" aria-hidden="true">▶</span>
          <span>${escapeHtml(t(locale, 'gacha.watchAdSpin', { count: GAME_CONFIG.gacha.spinsPerAd }))}</span>
        </button>

        <div class="pull-buttons-row">
          <button
            type="button"
            class="btn-primary pull-btn"
            data-testid="pull-1-btn"
            ${canPull1 ? '' : 'disabled'}
          >
            ${escapeHtml(t(locale, 'gacha.pull1', { cost: cost1 }))}
          </button>
          <button
            type="button"
            class="btn-secondary pull-btn"
            data-testid="pull-10-btn"
            ${canPull10 ? '' : 'disabled'}
          >
            ${escapeHtml(t(locale, 'gacha.pull10', { cost: cost10 }))}
          </button>
        </div>
        ${
          !canPull1
            ? `<p class="hint-note">${escapeHtml(t(locale, 'gacha.notEnoughSpins'))}</p>`
            : ''
        }
      </section>

      ${pullsHtml}
    </div>
  `;

  container
    .querySelector<HTMLButtonElement>('[data-testid="watch-ad-spin-btn"]')
    ?.addEventListener('click', actions.onWatchAdForSpin);

  container
    .querySelector<HTMLButtonElement>('[data-testid="pull-1-btn"]')
    ?.addEventListener('click', () => actions.onPull(1));

  container
    .querySelector<HTMLButtonElement>('[data-testid="pull-10-btn"]')
    ?.addEventListener('click', () => actions.onPull(10));
}
