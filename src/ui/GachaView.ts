import { getCatAssets, PAW_ASSET_URLS } from '../assets/catAssets.ts';
import { DISC_THUMB_URL, HOME_BG_URLS, HOME_ITEM_URLS } from '../assets/homeAssets.ts';
import { GAME_CONFIG } from '../config.ts';
import type {
  CatalogItemKind,
  GameSnapshot,
  PullEntry,
  Rarity,
  TileKind,
} from '../core/types.ts';
import { getEffectiveSpinCoinCost } from '../home/bonuses.ts';
import { t, type Locale, type TranslationKey } from '../i18n/index.ts';
import { icon, renderCozyRibbonBanner } from './icons.ts';

export type GachaDisplayMode = 'machine' | 'wheel';

export interface GachaViewActions {
  onWatchAdForSpin: () => void;
  onBuySpinWithCoins: () => void;
  onPull: (count: 1 | 10) => void;
  onGoToHome: () => void;
  onModeChange?: (mode: GachaDisplayMode) => void;
  onLeverPull?: () => void;
}

export interface GachaViewHosts {
  controlsHost: HTMLElement;
  resultsHost: HTMLElement;
  machineHost?: HTMLElement;
}

const RARITY_KEYS: Record<Rarity, TranslationKey> = {
  common: 'rarity.common',
  rare: 'rarity.rare',
  sr: 'rarity.sr',
  ssr: 'rarity.ssr',
};

const RARITY_SYMBOLS: Record<Rarity, string> = {
  common: 'C',
  rare: 'R',
  sr: 'SR',
  ssr: 'SSR',
};

const TILE_NAME_KEYS: Record<TileKind, TranslationKey> = {
  sun: 'tile.sun',
  mint: 'tile.mint',
  berry: 'tile.berry',
  sky: 'tile.sky',
  plum: 'tile.plum',
};

const KIND_KEYS: Record<CatalogItemKind, TranslationKey> = {
  cat: 'gacha.itemType.cat',
  furniture: 'gacha.itemType.furniture',
  scratcher: 'gacha.itemType.scratcher',
  toy: 'gacha.itemType.toy',
  home: 'gacha.itemType.home',
  disc: 'gacha.itemType.disc',
};

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getEntryDisplayMeta(
  entry: PullEntry,
  locale: Locale,
): {
  name: string;
  desc: string;
  imageUrl: string;
  stageClass: string;
  pawUrl: string | null;
  elementLabel: string | null;
} {
  const { item } = entry;
  if (item.kind === 'cat') {
    const assets = getCatAssets(item.cat);
    return {
      name: t(locale, item.cat.nameKey),
      desc: t(locale, item.cat.taglineKey),
      imageUrl: assets.characterUrl,
      stageClass: `pull-stage--el-${item.cat.element}`,
      pawUrl: assets.pawFrontUrl,
      elementLabel: t(locale, TILE_NAME_KEYS[item.cat.element]),
    };
  }
  if (item.kind === 'home') {
    return {
      name: t(locale, item.home.nameKey),
      desc: t(locale, item.home.descKey),
      imageUrl: HOME_BG_URLS[item.id] ?? '',
      stageClass: 'pull-stage--kind-home',
      pawUrl: null,
      elementLabel: null,
    };
  }
  if (item.kind === 'disc') {
    return {
      name: locale === 'ru' ? item.discTitleRu : item.discTitleEn,
      desc: locale === 'ru' ? item.discDescRu : item.discDescEn,
      imageUrl: DISC_THUMB_URL,
      stageClass: 'pull-stage--kind-disc',
      pawUrl: null,
      elementLabel: null,
    };
  }
  return {
    name: t(locale, item.furnishing.nameKey),
    desc: t(locale, item.furnishing.descKey),
    imageUrl: HOME_ITEM_URLS[item.id] ?? '',
    stageClass: `pull-stage--kind-${item.kind}`,
    pawUrl: null,
    elementLabel: null,
  };
}

function renderEntryTags(entry: PullEntry, locale: Locale): string {
  const tags: string[] = [];

  if (entry.isNew) {
    tags.push(
      `<span class="pull-tag pull-tag--new">${escapeHtml(t(locale, 'gacha.newCat'))}</span>`,
    );
  } else if (entry.item.kind === 'cat') {
    if (entry.shardsGranted > 0) {
      tags.push(
        `<span class="pull-tag pull-tag--dup">${escapeHtml(
          t(locale, 'gacha.duplicate', { shards: entry.shardsGranted }),
        )}</span>`,
      );
    }
    if (entry.coinsGranted > 0) {
      tags.push(
        `<span class="pull-tag pull-tag--coins">${escapeHtml(
          t(locale, 'gacha.duplicateCoins', { coins: entry.coinsGranted }),
        )}</span>`,
      );
    }
  } else if (entry.upgradedTier !== null) {
    tags.push(
      `<span class="pull-tag pull-tag--tier">${escapeHtml(
        t(locale, 'gacha.tierUp', {
          tier: entry.upgradedTier,
          coins: entry.coinsGranted,
        }),
      )}</span>`,
    );
  } else if (entry.coinsGranted > 0) {
    tags.push(
      `<span class="pull-tag pull-tag--coins">${escapeHtml(
        t(locale, 'gacha.duplicateCoins', { coins: entry.coinsGranted }),
      )}</span>`,
    );
  }

  if (entry.triggeredPity !== 'none') {
    tags.push(
      `<span class="pull-tag pull-tag--pity">${escapeHtml(
        t(locale, 'gacha.pityTriggered', {
          rarity: entry.triggeredPity.toUpperCase(),
        }),
      )}</span>`,
    );
  }

  return tags.join('');
}

export function renderGachaMachineStage(
  host: HTMLElement,
  state: GameSnapshot,
  isAnimating: boolean,
  onPullLever: () => void,
  crankPos?: { xPct: number; yPct: number },
): void {
  const { locale } = state;
  const lastRarity = state.lastPulls[0]?.rarity ?? 'common';
  const canLeverPull = !isAnimating && state.spins >= GAME_CONFIG.gacha.singlePullCostSpins;
  const leverStyle = crankPos
    ? `style="left: ${crankPos.xPct.toFixed(1)}%; top: ${crankPos.yPct.toFixed(1)}%;"`
    : '';

  host.innerHTML = `
    <div
      class="gacha-machine-stage ${isAnimating ? 'is-animating' : ''}"
      data-testid="gacha-machine-stage"
    >
      <div class="gacha-3d-canvas-slot" data-testid="gacha-3d-canvas-slot"></div>
      ${renderCozyRibbonBanner(t(locale, 'nav.gacha'), 'gacha')}

      <button
        type="button"
        class="gacha-lever-hotspot ${canLeverPull ? 'is-ready' : ''}"
        ${leverStyle}
        data-testid="gacha-lever-btn"
        aria-label="${escapeHtml(t(locale, 'gacha.pullLeverHint'))}"
        title="${escapeHtml(t(locale, 'gacha.pullLeverHint'))}"
      >
        <span class="gacha-lever-ring" aria-hidden="true"></span>
        <span class="gacha-lever-glint" aria-hidden="true">${icon('sparkle', 16)}</span>
      </button>

      ${
        isAnimating
          ? `
            <div class="gacha-capsule-fx gacha-capsule-fx--${lastRarity}" aria-live="polite">
              <div class="gacha-capsule-caption">${escapeHtml(t(locale, 'gacha.capsuleOpening'))}</div>
            </div>
          `
          : ''
      }
    </div>
  `;

  host
    .querySelector<HTMLButtonElement>('[data-testid="gacha-lever-btn"]')
    ?.addEventListener('click', onPullLever);
}

export function renderGachaResults(
  resultsHost: HTMLElement,
  state: GameSnapshot,
  isSpinning: boolean,
  onGoToHome: () => void,
): void {
  const { locale, lastPulls } = state;
  if (isSpinning || lastPulls.length === 0) {
    resultsHost.innerHTML = '';
    return;
  }

  const hasHomeItem = lastPulls.some((entry) => entry.item.kind !== 'cat');
  let pullsInnerHtml = '';

  if (lastPulls.length === 1) {
    const entry = lastPulls[0];
    const meta = getEntryDisplayMeta(entry, locale);
    const kindLabel = t(locale, KIND_KEYS[entry.item.kind]);
    const symbol = entry.cat?.symbol ?? RARITY_SYMBOLS[entry.rarity];
    const isHomeBg = entry.item.kind === 'home';

    pullsInnerHtml = `
      <article
        class="pull-hero-card pull-card--${entry.rarity} card-pop-in"
        data-testid="pull-card-${entry.item.id}"
      >
        <div class="pull-hero-stage ${meta.stageClass}">
          <img
            class="pull-hero-char-img ${isHomeBg ? 'is-home-bg' : ''}"
            src="${meta.imageUrl}"
            alt="${escapeHtml(meta.name)}"
          />
          ${
            meta.pawUrl
              ? `<img class="pull-hero-paw-img" src="${meta.pawUrl}" alt="" width="34" height="34" />`
              : ''
          }
        </div>
        <div class="pull-hero-info">
          <div class="pull-hero-badges">
            <span class="cat-badge rarity-${entry.rarity}">${escapeHtml(symbol)}</span>
            <span class="pull-kind-pill pull-kind-pill--${entry.item.kind}">
              ${escapeHtml(kindLabel)}
            </span>
            ${
              meta.elementLabel && entry.cat
                ? `<span class="pull-element-pill pull-element-pill--${entry.cat.element}">
                    ${escapeHtml(meta.elementLabel)}
                  </span>`
                : ''
            }
          </div>
          <div class="pull-hero-name">${escapeHtml(meta.name)}</div>
          <div class="pull-cat-rarity">${escapeHtml(t(locale, RARITY_KEYS[entry.rarity]))}</div>
          <div class="pull-hero-tagline">${escapeHtml(meta.desc)}</div>
          <div class="pull-tags">${renderEntryTags(entry, locale)}</div>
        </div>
      </article>
    `;
  } else {
    pullsInnerHtml = `
      <div class="pull-results-grid">
        ${lastPulls
          .map((entry, idx) => {
            const meta = getEntryDisplayMeta(entry, locale);
            const kindLabel = t(locale, KIND_KEYS[entry.item.kind]);
            const symbol = entry.cat?.symbol ?? RARITY_SYMBOLS[entry.rarity];
            const isHomeBg = entry.item.kind === 'home';

            return `
              <article
                class="pull-card pull-card--${entry.rarity} card-pop-in"
                style="animation-delay: ${Math.min(idx * 35, 320)}ms"
                data-testid="pull-card-${entry.item.id}"
              >
                <div class="pull-card-top">
                  <span class="cat-badge rarity-${entry.rarity}">${escapeHtml(symbol)}</span>
                  <span class="pull-kind-pill pull-kind-pill--${entry.item.kind}">
                    ${escapeHtml(kindLabel)}
                  </span>
                </div>
                <div class="pull-portrait-stage ${meta.stageClass}">
                  <img
                    class="pull-portrait-img ${isHomeBg ? 'is-home-bg' : ''}"
                    src="${meta.imageUrl}"
                    alt="${escapeHtml(meta.name)}"
                  />
                  ${
                    meta.pawUrl
                      ? `<img class="pull-paw-badge" src="${meta.pawUrl}" alt="" width="22" height="22" />`
                      : ''
                  }
                </div>
                <div class="pull-cat-name">${escapeHtml(meta.name)}</div>
                <div class="pull-cat-rarity">${escapeHtml(t(locale, RARITY_KEYS[entry.rarity]))}</div>
                <div class="pull-tags">${renderEntryTags(entry, locale)}</div>
              </article>
            `;
          })
          .join('')}
      </div>
    `;
  }

  resultsHost.innerHTML = `
    <section class="panel-card gacha-results-card" data-testid="gacha-results">
      <div class="gacha-results-header">
        <h3 class="section-heading">${escapeHtml(t(locale, 'gacha.recentPulls'))}</h3>
        ${
          hasHomeItem
            ? `<button type="button" class="btn-inline-home" data-testid="gacha-results-home-btn">${escapeHtml(
                t(locale, 'gacha.goToHome'),
              )}</button>`
            : ''
        }
      </div>
      ${pullsInnerHtml}
    </section>
  `;

  resultsHost
    .querySelector<HTMLButtonElement>('[data-testid="gacha-results-home-btn"]')
    ?.addEventListener('click', onGoToHome);
}

export function renderGachaView(
  hosts: GachaViewHosts,
  state: GameSnapshot,
  isSpinning: boolean,
  actions: GachaViewActions,
  mode: GachaDisplayMode = 'wheel',
  crankPos?: { xPct: number; yPct: number },
): void {
  const { locale } = state;
  const cost1 = GAME_CONFIG.gacha.singlePullCostSpins;
  const cost10 = GAME_CONFIG.gacha.tenPullCostSpins;
  const canPull1 = !isSpinning && state.spins >= cost1;
  const canPull10 = !isSpinning && state.spins >= cost10;

  const coinSpinCost = getEffectiveSpinCoinCost(
    state.homeBonuses.gachaDiscountPct,
  );
  const canBuySpinWithCoins = !isSpinning && state.coins >= coinSpinCost;

  const remainingSR = Math.max(
    1,
    GAME_CONFIG.gacha.hardPitySR - state.pity.sinceSR,
  );
  const remainingSSR = Math.max(
    1,
    GAME_CONFIG.gacha.hardPitySSR - state.pity.sinceSSR,
  );

  if (hosts.machineHost) {
    hosts.machineHost.classList.toggle('is-hidden', mode !== 'machine');
    if (mode === 'machine') {
      renderGachaMachineStage(
        hosts.machineHost,
        state,
        isSpinning,
        () => actions.onLeverPull?.(),
        crankPos,
      );
    }
  }

  hosts.controlsHost.innerHTML = `
    <div class="gacha-mode-toggle" role="tablist" aria-label="${escapeHtml(t(locale, 'nav.gacha'))}">
      <button
        type="button"
        class="gacha-mode-pill ${mode === 'machine' ? 'is-active' : ''}"
        data-testid="gacha-mode-machine"
        role="tab"
        aria-selected="${mode === 'machine' ? 'true' : 'false'}"
      >
        ${icon('machine', 15)} <span>${escapeHtml(t(locale, 'gacha.modeMachine'))}</span>
      </button>
      <button
        type="button"
        class="gacha-mode-pill ${mode === 'wheel' ? 'is-active' : ''}"
        data-testid="gacha-mode-wheel"
        role="tab"
        aria-selected="${mode === 'wheel' ? 'true' : 'false'}"
      >
        ${icon('wheel', 15)} <span>${escapeHtml(t(locale, 'gacha.modeWheel'))}</span>
      </button>
    </div>

    <section class="gacha-actions-card gacha-actions-card--cozy">
      <div class="pull-buttons-row pull-buttons-row--cozy">
        <button
          type="button"
          class="btn-cozy-summon btn-cozy-summon--pink pull-btn"
          data-testid="pull-1-btn"
          ${canPull1 ? '' : 'disabled'}
        >
          <span class="btn-cozy-title">${escapeHtml(t(locale, 'gacha.pull1Cozy'))}</span>
          <span class="btn-cozy-sub">${icon('star', 13)} ${cost1}</span>
        </button>
        <div class="pull-10-wrap">
          <span class="pull-best-badge">${escapeHtml(t(locale, 'gacha.bestValue'))}</span>
          <button
            type="button"
            class="btn-cozy-summon btn-cozy-summon--gold pull-btn"
            data-testid="pull-10-btn"
            ${canPull10 ? '' : 'disabled'}
          >
            <span class="btn-cozy-title">${escapeHtml(t(locale, 'gacha.pull10Cozy'))}</span>
            <span class="btn-cozy-sub">${icon('star', 13)} ${cost10}</span>
          </button>
        </div>
      </div>

      <button
        type="button"
        class="btn-yandex-ad"
        data-testid="watch-ad-spin-btn"
      >
        ${icon('playAd', 20)}
        <span>${escapeHtml(t(locale, 'gacha.watchAdSpin', { count: GAME_CONFIG.gacha.spinsPerAd }))}</span>
      </button>

      <button
        type="button"
        class="btn-coin-exchange"
        data-testid="buy-spin-coins-btn"
        ${canBuySpinWithCoins ? '' : 'disabled'}
      >
        ${icon('fish', 16)}
        <span>${escapeHtml(
          t(locale, 'gacha.buySpinCoins', {
            cost: coinSpinCost,
            count: 1,
          }),
        )}</span>
      </button>

      ${
        state.spins < cost1 && !isSpinning
          ? `<p class="hint-note">${escapeHtml(t(locale, 'gacha.notEnoughSpins'))}</p>`
          : ''
      }
    </section>

    <section class="panel-card gacha-banner-card">
      <div class="banner-header">
        <img class="gacha-banner-paw" src="${PAW_ASSET_URLS.plum.front}" alt="" width="28" height="28" />
        <div class="banner-header-text">
          <h2 class="banner-title">${escapeHtml(t(locale, 'gacha.bannerTitle'))}</h2>
          <p class="banner-desc">${escapeHtml(t(locale, 'gacha.bannerDesc'))}</p>
        </div>
        <button
          type="button"
          class="btn-inline-home"
          data-testid="gacha-go-home-btn"
        >
          ${escapeHtml(t(locale, 'gacha.goToHome'))}
        </button>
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
          ${icon('star', 13)}
          ${escapeHtml(t(locale, 'hud.spins'))}: <strong>${state.spins}</strong>
        </div>
      </div>
      <p class="contextual-tip">${escapeHtml(t(locale, 'gacha.tip'))}</p>
    </section>
  `;

  hosts.controlsHost
    .querySelector<HTMLButtonElement>('[data-testid="gacha-mode-machine"]')
    ?.addEventListener('click', () => actions.onModeChange?.('machine'));

  hosts.controlsHost
    .querySelector<HTMLButtonElement>('[data-testid="gacha-mode-wheel"]')
    ?.addEventListener('click', () => actions.onModeChange?.('wheel'));

  hosts.controlsHost
    .querySelector<HTMLButtonElement>('[data-testid="gacha-go-home-btn"]')
    ?.addEventListener('click', actions.onGoToHome);

  hosts.controlsHost
    .querySelector<HTMLButtonElement>('[data-testid="watch-ad-spin-btn"]')
    ?.addEventListener('click', actions.onWatchAdForSpin);

  hosts.controlsHost
    .querySelector<HTMLButtonElement>('[data-testid="buy-spin-coins-btn"]')
    ?.addEventListener('click', actions.onBuySpinWithCoins);

  hosts.controlsHost
    .querySelector<HTMLButtonElement>('[data-testid="pull-1-btn"]')
    ?.addEventListener('click', () => actions.onPull(1));

  hosts.controlsHost
    .querySelector<HTMLButtonElement>('[data-testid="pull-10-btn"]')
    ?.addEventListener('click', () => actions.onPull(10));

  renderGachaResults(
    hosts.resultsHost,
    state,
    isSpinning,
    actions.onGoToHome,
  );
}
