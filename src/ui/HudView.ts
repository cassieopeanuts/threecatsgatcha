import { getCatAssets, PAW_ASSET_URLS } from '../assets/catAssets.ts';
import { GAME_CONFIG } from '../config.ts';
import {
  getLevelById,
  getObjectiveProgress,
  isObjectiveMet,
  LEVELS,
} from '../core/levels.ts';
import type { BlockerKind, GameSnapshot, TileKind } from '../core/types.ts';
import { CAT_BY_ID } from '../gacha/catalog.ts';
import { t, type TranslationKey } from '../i18n/index.ts';
import { icon, renderCozyRibbonBanner } from './icons.ts';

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
  onOpenMenu?: () => void;
  onOpenLevelMap?: () => void;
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

const BLOCKER_NAME_KEYS: Record<BlockerKind, TranslationKey> = {
  ice: 'blocker.ice',
  crate: 'blocker.crate',
  yarn_lock: 'blocker.yarn_lock',
  honey: 'blocker.honey',
  crust: 'blocker.crust',
};

const BLOCKER_GLYPHS: Record<BlockerKind, string> = {
  ice: '❄',
  crate: '📦',
  yarn_lock: '🧶',
  honey: '🍯',
  crust: '🍪',
};

let trackedObjLevelId: number | null = null;
let trackedObjMutationSeq = -1;
let prevObjectivesMet: boolean[] = [];
let justMetObjectiveIndices = new Set<number>();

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

    return `<option value="${lvl.id}" ${isSelected ? 'selected' : ''} ${
      isUnlocked ? '' : 'disabled'
    }>${escapeHtml(`${baseLabel}${suffix}`)}</option>`;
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

  const nextMet = levelDef.objectives.map((obj) =>
    isObjectiveMet(obj, state.level),
  );
  const isLevelReset =
    trackedObjLevelId !== state.level.levelId ||
    state.boardMutationSeq < trackedObjMutationSeq ||
    (state.level.score === 0 &&
      state.lastCombo === 0 &&
      state.lastCleared === 0);

  if (isLevelReset) {
    trackedObjLevelId = state.level.levelId;
    trackedObjMutationSeq = state.boardMutationSeq;
    prevObjectivesMet = nextMet;
    justMetObjectiveIndices = new Set<number>();
  } else if (state.boardMutationSeq !== trackedObjMutationSeq) {
    trackedObjMutationSeq = state.boardMutationSeq;
    const newlyMet = new Set<number>();
    nextMet.forEach((met, idx) => {
      if (met && !prevObjectivesMet[idx]) {
        newlyMet.add(idx);
      }
    });
    prevObjectivesMet = nextMet;
    justMetObjectiveIndices = newlyMet;
  }

  const objectivesHtml = levelDef.objectives
    .map((obj, idx) => {
      const progress = getObjectiveProgress(obj, state.level);
      const met = nextMet[idx] ?? false;
      const justMetClass = justMetObjectiveIndices.has(idx) ? 'is-just-met' : '';
      if (obj.type === 'collect_paw') {
        const kindLabel = t(locale, TILE_NAME_KEYS[obj.kind]);
        const text = t(locale, 'hud.objective.collect_paw', {
          current: progress.current,
          target: progress.target,
          kind: kindLabel,
        });
        const pawUrl = getCatAssets(obj.kind).pawFrontUrl;
        return `
          <div class="objective-pill objective-pill--${obj.kind} ${met ? 'is-met' : ''} ${justMetClass}" data-objective-kind="${obj.kind}">
            <span class="objective-paw-badge objective-paw-badge--${obj.kind}">
              <img class="objective-paw-img" src="${pawUrl}" alt="" width="15" height="15" />
            </span>
            <span class="objective-text">${escapeHtml(text)}</span>
          </div>
        `;
      }

      if (obj.type === 'clear_blocker') {
        const blockerLabel = t(locale, BLOCKER_NAME_KEYS[obj.blocker]);
        const text = t(locale, 'hud.objective.clear_blocker', {
          current: progress.current,
          target: progress.target,
          blocker: blockerLabel,
        });
        return `
          <div class="objective-pill objective-pill--blocker ${met ? 'is-met' : ''} ${justMetClass}" data-objective-kind="blocker-${obj.blocker}">
            <span class="objective-blocker-glyph" aria-hidden="true">${BLOCKER_GLYPHS[obj.blocker]}</span>
            <span class="objective-text">${escapeHtml(text)}</span>
          </div>
        `;
      }

      if (obj.type === 'trigger_special') {
        const text = t(locale, 'hud.objective.trigger_special', {
          current: progress.current,
          target: progress.target,
        });
        return `
          <div class="objective-pill objective-pill--special ${met ? 'is-met' : ''} ${justMetClass}" data-objective-kind="trigger_special">
            <span class="objective-special-glyph" aria-hidden="true">✦</span>
            <span class="objective-text">${escapeHtml(text)}</span>
          </div>
        `;
      }

      const text = t(locale, 'hud.objective.score', {
        current: progress.current,
        target: progress.target,
      });
      return `
        <div class="objective-pill objective-pill--score ${met ? 'is-met' : ''} ${justMetClass}" data-objective-kind="score">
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

  const comboHtml =
    state.lastCombo > 1
      ? `<div class="hud-combo-floating" data-testid="hud-combo">
          <span class="combo-pill">${escapeHtml(t(locale, 'hud.combo', { count: state.lastCombo }))}</span>
        </div>`
      : '';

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
  const isChargeReady = totalChargeCost > 0 && pawChargePct >= 100;

  container.innerHTML = `
    ${comboHtml}
    <div class="hud-attic-grid">
      <div class="hud-flank-col hud-flank-col--left">
        <div class="hanging-sign-wrap">
          <div class="hanging-chains" aria-hidden="true">
            <span class="sign-chain"></span>
            <span class="sign-chain"></span>
          </div>
          <div
            class="wood-signboard wood-signboard--moves ${state.level.movesLeft <= 3 ? 'is-low' : ''}"
            data-testid="hud-moves"
          >
            <span class="signboard-label">${escapeHtml(t(locale, 'hud.movesColon'))}</span>
            <strong class="signboard-value">${state.level.movesLeft}</strong>
          </div>
        </div>
      </div>

      <div class="hud-center-col">
        <div class="hud-ribbon-wrap">
          ${renderCozyRibbonBanner(t(locale, 'app.title'), 'gacha')}
          <button
            type="button"
            class="play-level-badge"
            data-testid="play-level-badge"
            title="${escapeHtml(t(locale, 'map.title'))}"
          >
            ${escapeHtml(t(locale, 'hud.levelUpper', { level: state.level.levelId }))} ▾
          </button>
        </div>
        <div
          class="hud-paw-charge ${isChargeReady ? 'is-ready' : ''}"
          data-testid="hud-paw-charge"
          aria-label="${escapeHtml(t(locale, 'hud.pawCharge'))}"
        >
          <span class="hud-paw-charge-title">${escapeHtml(t(locale, 'hud.pawCharge'))}</span>
          <div class="hud-paw-charge-track">
            <span class="hud-paw-charge-fill" style="width: ${pawChargePct}%"></span>
            <span class="hud-paw-charge-pct">${pawChargePct}%</span>
            ${isChargeReady ? '<span class="hud-paw-charge-glint" aria-hidden="true"></span>' : ''}
          </div>
        </div>
      </div>

      <div class="hud-flank-col hud-flank-col--right">
        <button
          type="button"
          class="play-menu-btn ${hasActiveHomeBonus ? 'has-home-bonus' : ''}"
          data-testid="play-menu-btn"
          title="${escapeHtml(t(locale, 'hud.openMenu'))}"
          aria-label="${escapeHtml(t(locale, 'hud.openMenu'))}"
        >
          ${icon('menu', 18)}
          ${hasActiveHomeBonus ? '<span class="play-menu-bonus-dot" aria-hidden="true"></span>' : ''}
        </button>
        <div class="hanging-sign-wrap">
          <div class="hanging-chains" aria-hidden="true">
            <span class="sign-chain"></span>
            <span class="sign-chain"></span>
          </div>
          <div class="wood-signboard wood-signboard--score" data-testid="hud-score">
            <span class="signboard-label">${escapeHtml(t(locale, 'hud.scoreColon'))}</span>
            <strong class="signboard-value">${state.level.score}</strong>
            <span class="signboard-star" aria-hidden="true">${icon('star', 15)}</span>
          </div>
        </div>
      </div>
    </div>

    <div class="hud-objectives-row ${levelDef.objectives.length >= 4 ? 'is-compact' : ''}" data-testid="hud-objectives">
      ${objectivesHtml}
    </div>
  `;

  container
    .querySelector<HTMLButtonElement>('[data-testid="play-menu-btn"]')
    ?.addEventListener('click', () => {
      if (actions.onOpenMenu) {
        actions.onOpenMenu();
      } else {
        actions.onOpenHelp?.();
      }
    });

  container
    .querySelector<HTMLButtonElement>('[data-testid="play-level-badge"]')
    ?.addEventListener('click', () => {
      actions.onOpenLevelMap?.();
    });
}

export function renderAbilityDock(
  container: HTMLElement,
  state: GameSnapshot,
  actions: AbilityDockActions,
): void {
  const { locale } = state;
  const maxSlots = GAME_CONFIG.gacha.maxEquippedCats;
  const equippedCats = state.equippedCatIds
    .map((id) => ({
      id,
      cat: CAT_BY_ID.get(id),
      owned: state.collection[id],
    }))
    .filter(
      (
        entry,
      ): entry is {
        id: string;
        cat: NonNullable<typeof entry.cat>;
        owned: NonNullable<typeof entry.owned>;
      } => Boolean(entry.id && entry.cat && entry.owned),
    )
    .slice(0, maxSlots);

  if (equippedCats.length === 0) {
    container.innerHTML = `
      <div class="ability-dock-empty-wrap">
        <button
          type="button"
          class="ability-dock-collection-pill"
          data-testid="ability-dock-open-collection"
        >
          ${icon('navCollection', 20)}
          <span>${escapeHtml(t(locale, 'hud.openCollection'))}</span>
        </button>
      </div>
    `;
    container
      .querySelector<HTMLButtonElement>('[data-testid="ability-dock-open-collection"]')
      ?.addEventListener('click', actions.onOpenCollection);
    return;
  }

  if (equippedCats.length === 1) {
    const { cat } = equippedCats[0];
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

    container.innerHTML = `
      <div class="ability-dock-grid ability-dock-grid--single">
        <button
          type="button"
          class="ability-bar-single ability-slot--${cat.element} ${isFull ? 'is-ready' : ''}"
          data-testid="ability-btn-${cat.id}"
          ${canActivate ? '' : 'disabled'}
        >
          <span class="ability-single-star" aria-hidden="true">
            ${icon('star', 20)}
          </span>
          <span class="ability-single-center">
            <span class="ability-single-title-row">
              <span class="ability-single-cat">${escapeHtml(t(locale, cat.nameKey))} · ${escapeHtml(t(locale, cat.ability.nameKey))}</span>
            </span>
            <span class="ability-single-track-row">
              <span class="ability-single-kicker">${escapeHtml(t(locale, 'hud.catPower'))}</span>
              <span class="ability-charge-track ability-charge-track--single">
                <span class="ability-charge-fill paw-fill--${cat.element}" style="width: ${pct}%"></span>
              </span>
              <span class="ability-charge-text">${escapeHtml(chargeText)}</span>
            </span>
          </span>
          <span class="ability-single-badge ability-portrait--${cat.element}">
            <img class="ability-single-portrait" src="${assets.characterUrl}" alt="${escapeHtml(t(locale, cat.nameKey))}" width="32" height="32" />
          </span>
        </button>
      </div>
    `;

    container
      .querySelector<HTMLButtonElement>(`[data-testid="ability-btn-${cat.id}"]`)
      ?.addEventListener('click', () => actions.onActivateAbility(cat.id));
    return;
  }

  const cardsHtml = equippedCats
    .map(({ cat }) => {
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

      return `
        <button
          type="button"
          class="ability-slot ability-slot--slim ability-slot--${cat.element} ${isFull ? 'is-ready' : ''}"
          data-testid="ability-btn-${cat.id}"
          ${canActivate ? '' : 'disabled'}
        >
          <div class="ability-portrait-frame ability-portrait-frame--slim ability-portrait--${cat.element}">
            <img class="ability-portrait-img" src="${assets.characterUrl}" alt="${escapeHtml(t(locale, cat.nameKey))}" width="36" height="36" />
          </div>
          <div class="ability-slot-body">
            <div class="ability-slot-head">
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
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="ability-dock-grid ability-dock-grid--double">
      ${cardsHtml}
    </div>
  `;

  for (const { cat } of equippedCats) {
    container
      .querySelector<HTMLButtonElement>(`[data-testid="ability-btn-${cat.id}"]`)
      ?.addEventListener('click', () => actions.onActivateAbility(cat.id));
  }
}
