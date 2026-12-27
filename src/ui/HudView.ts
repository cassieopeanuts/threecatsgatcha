import { getCatAssets, PAW_ASSET_URLS } from '../assets/catAssets.ts';
import { GAME_CONFIG } from '../config.ts';
import {
  getLevelById,
  getObjectiveProgress,
  isObjectiveMet,
  LEVELS,
} from '../core/levels.ts';
import type { GameSnapshot, TileKind } from '../core/types.ts';
import { CAT_BY_ID } from '../gacha/catalog.ts';
import { t, type TranslationKey } from '../i18n/index.ts';
import { icon } from './icons.ts';

export interface TopHeaderActions {
  onSelectLevel: (levelId: number) => void;
  onToggleLocale: () => void;
  onGoToGacha: () => void;
  onGoToHome?: () => void;
}

export interface PlayHudActions {
  onShuffle: () => void;
  onRestart: () => void;
  onHint?: () => void;
  onOpenHelp?: () => void;
  onShowHomeBonusInfo?: () => void;
}

export interface AbilityDockActions {
  onActivateAbility: (catId: string) => void;
  onOpenCollection: () => void;
}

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

export function renderTopHeader(
  container: HTMLElement,
  state: GameSnapshot,
  actions: TopHeaderActions,
): void {
  const { locale } = state;
  const currentLevelDef = getLevelById(state.level.levelId);

  const levelOptionsHtml = LEVELS.map((lvl) => {
    const isUnlocked = lvl.id <= state.highestUnlockedLevel;
    const isCleared = state.clearedLevelIds.includes(lvl.id);
    const isSelected = lvl.id === state.level.levelId;
    const baseLabel = t(locale, 'hud.level', { level: lvl.id });
    const suffix = !isUnlocked ? ' 🔒' : isCleared ? ' ✓' : '';

    return `<option value="${lvl.id}" ${isSelected ? 'selected' : ''} ${isUnlocked ? '' : 'disabled'}>${escapeHtml(`${baseLabel}${suffix}`)}</option>`;
  }).join('');

  container.innerHTML = `
    <div class="header-brand">
      <img class="brand-paw-img" src="${PAW_ASSET_URLS.sun.front}" alt="" width="20" height="20" />
      <span class="brand-title">${escapeHtml(t(locale, 'app.title'))}</span>
    </div>
    <div class="header-controls">
      <label class="level-select-wrap" title="${escapeHtml(t(locale, currentLevelDef.nameKey))}">
        <span class="sr-only">${escapeHtml(t(locale, 'hud.levelSelect'))}</span>
        <select class="level-select" data-testid="level-select" aria-label="${escapeHtml(t(locale, 'hud.levelSelect'))}">
          ${levelOptionsHtml}
        </select>
      </label>
      <button
        type="button"
        class="coins-pill"
        data-testid="header-coins"
        title="${escapeHtml(t(locale, 'hud.coins'))}"
      >
        ${icon('fish', 16, 'coin-glyph-svg')}
        <span class="coins-count">${state.coins}</span>
      </button>
      <button
        type="button"
        class="spins-pill"
        data-testid="header-spins"
        title="${escapeHtml(t(locale, 'hud.spins'))}"
      >
        ${icon('star', 16, 'ticket-glyph-svg')}
        <span class="spins-count">${state.spins}</span>
      </button>
      <button
        type="button"
        class="lang-btn"
        data-testid="lang-toggle"
        aria-label="${escapeHtml(t(locale, 'lang.switch'))}"
      >
        <span class="lang-current">${escapeHtml(t(locale, 'lang.current'))}</span>
        <span class="lang-sep">/</span>
        <span class="lang-next">${escapeHtml(t(locale, 'lang.switch'))}</span>
      </button>
    </div>
  `;

  const selectEl = container.querySelector<HTMLSelectElement>(
    '[data-testid="level-select"]',
  );
  selectEl?.addEventListener('change', () => {
    const levelId = Number(selectEl.value);
    if (Number.isFinite(levelId)) {
      actions.onSelectLevel(levelId);
    }
  });

  container
    .querySelector<HTMLButtonElement>('[data-testid="header-coins"]')
    ?.addEventListener('click', () => {
      if (actions.onGoToHome) {
        actions.onGoToHome();
      } else {
        actions.onGoToGacha();
      }
    });

  container
    .querySelector<HTMLButtonElement>('[data-testid="header-spins"]')
    ?.addEventListener('click', actions.onGoToGacha);

  container
    .querySelector<HTMLButtonElement>('[data-testid="lang-toggle"]')
    ?.addEventListener('click', actions.onToggleLocale);
}

export function renderPlayHud(
  container: HTMLElement,
  state: GameSnapshot,
  actions: PlayHudActions,
): void {
  const { locale, homeBonuses } = state;
  const levelDef = getLevelById(state.level.levelId);

  const objectivesHtml = levelDef.objectives
    .map((obj) => {
      const progress = getObjectiveProgress(obj, state.level);
      const met = isObjectiveMet(obj, state.level);
      if (obj.type === 'collect_paw') {
        const kindLabel = t(locale, TILE_NAME_KEYS[obj.kind]);
        const text = t(locale, 'hud.objective.collect_paw', {
          current: progress.current,
          target: progress.target,
          kind: kindLabel,
        });
        const pawUrl = getCatAssets(obj.kind).pawFrontUrl;
        return `
          <div class="objective-pill objective-pill--${obj.kind} ${met ? 'is-met' : ''}" data-objective-kind="${obj.kind}">
            <span class="objective-paw-badge objective-paw-badge--${obj.kind}">
              <img class="objective-paw-img" src="${pawUrl}" alt="" width="18" height="18" />
            </span>
            <span class="objective-text">${escapeHtml(text)}</span>
          </div>
        `;
      }

      const text = t(locale, 'hud.objective.score', {
        current: progress.current,
        target: progress.target,
      });
      return `
        <div class="objective-pill objective-pill--score ${met ? 'is-met' : ''}" data-objective-kind="score">
          <span class="score-star" aria-hidden="true">★</span>
          <span class="objective-text">${escapeHtml(text)}</span>
        </div>
      `;
    })
    .join('');

  const hasActiveHomeBonus =
    homeBonuses.scoreMultiplierPct > 0 ||
    homeBonuses.extraMoves > 0 ||
    homeBonuses.coinBonusPct > 0 ||
    homeBonuses.startingCharge > 0 ||
    homeBonuses.gachaDiscountPct > 0;

  const homeBonusBadgeHtml = hasActiveHomeBonus
    ? `<button type="button" class="home-bonus-badge" data-testid="home-bonus-badge" title="${escapeHtml(
        t(locale, 'home.bonusSummaryTitle'),
      )}">${escapeHtml(
        t(locale, 'hud.homeBonus', { score: homeBonuses.scoreMultiplierPct }),
      )}</button>`
    : '';

  const comboHtml =
    state.lastCombo > 1
      ? `<span class="combo-pill">${escapeHtml(t(locale, 'hud.combo', { count: state.lastCombo }))}</span>`
      : '';

  // Compute aggregate paw-charge % across equipped cats for the glowing attic progress bar
  let totalChargeCurrent = 0;
  let totalChargeCost = 0;
  for (const cid of state.equippedCatIds) {
    const cDef = cid ? CAT_BY_ID.get(cid) : undefined;
    if (cDef && state.collection[cid]) {
      const cCost = cDef.ability.active.chargeCost;
      totalChargeCost += cCost;
      totalChargeCurrent += Math.min(cCost, state.abilityCharges[cid] ?? 0);
    }
  }
  const pawChargePct =
    totalChargeCost > 0
      ? Math.min(100, Math.round((totalChargeCurrent / totalChargeCost) * 100))
      : 0;

  container.innerHTML = `
    <div class="hud-metrics-row">
      <div class="metric-pill metric-moves wood-sign ${state.level.movesLeft <= 3 ? 'is-low' : ''}" data-testid="hud-moves">
        <span class="metric-label">${escapeHtml(t(locale, 'hud.moves'))}</span>
        <strong class="metric-value">${state.level.movesLeft}</strong>
      </div>
      <div class="hud-paw-charge-mini" aria-label="${escapeHtml(t(locale, 'hud.pawCharge'))}">
        <span class="hud-paw-charge-label">${escapeHtml(t(locale, 'hud.pawCharge'))}</span>
        <span class="hud-paw-charge-track">
          <span class="hud-paw-charge-fill" style="width: ${pawChargePct}%"></span>
        </span>
      </div>
      <div class="metric-pill metric-score wood-sign" data-testid="hud-score">
        <span class="metric-label">${escapeHtml(t(locale, 'hud.score'))}</span>
        <strong class="metric-value">${state.level.score}</strong>
      </div>
      <div class="hud-combo-slot">
        ${comboHtml}
      </div>
    </div>
    <div class="hud-actions-row">
      <div class="hud-home-slot">
        ${homeBonusBadgeHtml}
      </div>
      <div class="hud-actions">
        <button
          type="button"
          class="hud-action-btn hud-action-btn--icon"
          data-testid="hint-btn"
          title="${escapeHtml(t(locale, 'hud.hint'))}"
          aria-label="${escapeHtml(t(locale, 'hud.hint'))}"
          ${state.level.status !== 'playing' ? 'disabled' : ''}
        >
          ${icon('hint', 17)}
        </button>
        <button
          type="button"
          class="hud-action-btn"
          data-testid="shuffle-btn"
          title="${escapeHtml(t(locale, 'hud.shuffle'))}"
          ${state.level.status !== 'playing' ? 'disabled' : ''}
        >
          ${icon('shuffle', 13)}
          <span>${escapeHtml(t(locale, 'hud.shuffle'))}</span>
        </button>
        <button
          type="button"
          class="hud-action-btn"
          data-testid="restart-btn"
          title="${escapeHtml(t(locale, 'hud.restart'))}"
        >
          ${icon('restart', 13)}
          <span>${escapeHtml(t(locale, 'hud.restart'))}</span>
        </button>
        <button
          type="button"
          class="hud-action-btn hud-action-btn--icon"
          data-testid="help-btn"
          title="${escapeHtml(t(locale, 'hud.help'))}"
          aria-label="${escapeHtml(t(locale, 'hud.help'))}"
        >
          ${icon('help', 16)}
        </button>
      </div>
    </div>
    <div class="hud-objectives-row ${levelDef.objectives.length >= 4 ? 'is-compact' : ''}" data-testid="hud-objectives">
      ${objectivesHtml}
    </div>
  `;

  container
    .querySelector<HTMLButtonElement>('[data-testid="hint-btn"]')
    ?.addEventListener('click', () => actions.onHint?.());

  container
    .querySelector<HTMLButtonElement>('[data-testid="shuffle-btn"]')
    ?.addEventListener('click', actions.onShuffle);

  container
    .querySelector<HTMLButtonElement>('[data-testid="restart-btn"]')
    ?.addEventListener('click', actions.onRestart);

  container
    .querySelector<HTMLButtonElement>('[data-testid="help-btn"]')
    ?.addEventListener('click', () => actions.onOpenHelp?.());

  container
    .querySelector<HTMLButtonElement>('[data-testid="home-bonus-badge"]')
    ?.addEventListener('click', () => actions.onShowHomeBonusInfo?.());
}

export function renderAbilityDock(
  container: HTMLElement,
  state: GameSnapshot,
  actions: AbilityDockActions,
): void {
  const { locale } = state;
  const maxSlots = GAME_CONFIG.gacha.maxEquippedCats;
  const slotsHtml: string[] = [];

  for (let i = 0; i < maxSlots; i++) {
    const catId = state.equippedCatIds[i];
    const cat = catId ? CAT_BY_ID.get(catId) : undefined;
    const owned = catId ? state.collection[catId] : undefined;

    if (!cat || !owned) {
      slotsHtml.push(`
        <button
          type="button"
          class="ability-slot ability-slot--empty"
          data-testid="ability-slot-empty-${i}"
        >
          <span class="ability-empty-plus" aria-hidden="true">+</span>
          <span class="ability-empty-label">${escapeHtml(t(locale, 'hud.emptySlot'))}</span>
        </button>
      `);
      continue;
    }

    const assets = getCatAssets(cat);
    const cost = cat.ability.active.chargeCost;
    const current = Math.min(cost, state.abilityCharges[cat.id] ?? 0);
    const isFull = current >= cost;
    const canActivate = isFull && state.level.status === 'playing';
    const pct =
      cost > 0 ? Math.min(100, Math.round((current / cost) * 100)) : 100;
    const chargeText = isFull
      ? t(locale, 'hud.skillReady')
      : t(locale, 'hud.skillCharge', { current, cost });

    slotsHtml.push(`
      <button
        type="button"
        class="ability-slot ability-slot--${cat.element} ${isFull ? 'is-ready' : ''}"
        data-testid="ability-btn-${cat.id}"
        ${canActivate ? '' : 'disabled'}
      >
        <div class="ability-portrait-frame ability-portrait--${cat.element}">
          <img class="ability-portrait-img" src="${assets.characterUrl}" alt="${escapeHtml(t(locale, cat.nameKey))}" width="44" height="44" />
        </div>
        <div class="ability-slot-body">
          <div class="ability-slot-head">
            <span class="cat-badge rarity-${cat.rarity}">${escapeHtml(cat.symbol)}</span>
            <span class="ability-cat-name">${escapeHtml(t(locale, cat.nameKey))}</span>
          </div>
          <div class="ability-skill-name">${escapeHtml(t(locale, cat.ability.nameKey))}</div>
          <div class="ability-charge-row">
            <div class="ability-charge-track">
              <div class="ability-charge-fill paw-fill--${cat.element}" style="width: ${pct}%"></div>
            </div>
            <span class="ability-charge-text">${escapeHtml(chargeText)}</span>
          </div>
        </div>
      </button>
    `);
  }

  const equippedCount = state.equippedCatIds.filter((id) =>
    Boolean(id && CAT_BY_ID.has(id) && state.collection[id]),
  ).length;

  let powerCur = 0;
  let powerMax = 0;
  for (const id of state.equippedCatIds) {
    const cDef = id ? CAT_BY_ID.get(id) : undefined;
    if (cDef && state.collection[id]) {
      powerMax += cDef.ability.active.chargeCost;
      powerCur += Math.min(cDef.ability.active.chargeCost, state.abilityCharges[id] ?? 0);
    }
  }
  const powerPct = powerMax > 0 ? Math.min(100, Math.round((powerCur / powerMax) * 100)) : 0;

  container.innerHTML = `
    <div class="ability-dock-header">
      <span class="ability-dock-title">${icon('star', 14)} ${escapeHtml(t(locale, 'hud.catPower'))}</span>
      <span class="ability-power-track" aria-hidden="true">
        <span class="ability-power-fill" style="width: ${powerPct}%"></span>
      </span>
      <span class="ability-dock-count">${equippedCount}/${maxSlots}</span>
    </div>
    <div class="ability-dock-grid">
      ${slotsHtml.join('')}
    </div>
  `;

  for (const catId of state.equippedCatIds) {
    container
      .querySelector<HTMLButtonElement>(`[data-testid="ability-btn-${catId}"]`)
      ?.addEventListener('click', () => actions.onActivateAbility(catId));
  }

  container
    .querySelectorAll<HTMLButtonElement>('[data-testid^="ability-slot-empty-"]')
    .forEach((btn) => {
      btn.addEventListener('click', actions.onOpenCollection);
    });
}
