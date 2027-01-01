import { getCatAssets } from '../assets/catAssets.ts';
import { GAME_CONFIG } from '../config.ts';
import type {
  CatDefinition,
  GameSnapshot,
  Rarity,
  TileKind,
} from '../core/types.ts';
import {
  getEffectiveActivePower,
  getEffectivePassiveValue,
} from '../gacha/abilities.ts';
import { CAT_BY_ID } from '../gacha/catalog.ts';
import { getCatBattleStats, getNextRankXp } from '../gacha/progression.ts';
import { t, type TranslationKey } from '../i18n/index.ts';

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

function getLoreKey(catId: string): TranslationKey {
  return `cat.${catId}.lore` as TranslationKey;
}

function formatPassiveChip(cat: CatDefinition, level: number): string {
  const raw = getEffectivePassiveValue(cat.ability, level);
  const isPct =
    cat.ability.passive.kind === 'score_multiplier' ||
    cat.ability.passive.kind === 'element_score_boost';
  return isPct ? `+${Math.round(raw * 100)}%` : `+${Math.round(raw)}`;
}

export interface CatDetailModalActions {
  onClose: () => void;
  onFlipPaw?: () => void;
}

export function renderCatDetailModal(
  container: HTMLElement,
  catId: string | null,
  state: GameSnapshot,
  actions: CatDetailModalActions,
): void {
  if (!catId) {
    container.innerHTML = '';
    return;
  }

  const cat = CAT_BY_ID.get(catId);
  if (!cat) {
    container.innerHTML = '';
    return;
  }

  const { locale } = state;
  const assets = getCatAssets(cat);
  const owned = state.collection[cat.id];
  const isOwned = Boolean(owned);
  const effectiveLevel = owned?.level ?? 1;
  const elementLabel = t(locale, TILE_NAME_KEYS[cat.element]);
  const breedCoat = t(locale, 'collection.breedCoat', {
    breed: t(locale, cat.breedKey),
    coat: t(locale, cat.coatKey),
  });

  const rawPassive = getEffectivePassiveValue(cat.ability, effectiveLevel);
  const isPercent =
    cat.ability.passive.kind === 'score_multiplier' ||
    cat.ability.passive.kind === 'element_score_boost';
  const abilityDesc = t(locale, cat.ability.descriptionKey, {
    passive: isPercent ? Math.round(rawPassive * 100) : Math.round(rawPassive),
    power: getEffectiveActivePower(cat.ability, effectiveLevel),
  });

  const scalingHtml = Array.from(
    { length: GAME_CONFIG.gacha.maxCatLevel },
    (_, idx) => {
      const lv = idx + 1;
      const isCurrent = isOwned && lv === effectiveLevel;
      return `
        <div class="lore-scale-pill ${isCurrent ? 'is-current' : ''}">
          <span class="lore-scale-lv">Lv.${lv}</span>
          <strong>${escapeHtml(formatPassiveChip(cat, lv))}</strong>
        </div>
      `;
    },
  ).join('');

  const unlockTip = isOwned
    ? t(locale, 'lore.unlockTipOwned')
    : t(locale, 'lore.unlockTipLocked', { element: elementLabel });

  const catXp = state.catXp?.[cat.id] ?? 0;
  const stats = getCatBattleStats(cat, owned, catXp, state.homeBonuses.comfort);
  const nextXp = getNextRankXp(catXp);
  const pawCurrent = Math.min(
    cat.pawUnlockTarget,
    state.pawProgress[cat.id] ?? 0,
  );
  const progPct = isOwned
    ? nextXp > 0
      ? Math.min(100, Math.round((catXp / nextXp) * 100))
      : 100
    : Math.min(100, Math.round((pawCurrent / cat.pawUnlockTarget) * 100));

  const progressionHtml = isOwned
    ? `
      <div class="lore-section">
        <div class="lore-section-title">${escapeHtml(
          t(locale, 'collection.powerRank', {
            rank: stats.pawRank,
            power: stats.powerScore,
          }),
        )}</div>
        <div class="lore-ability-desc">${escapeHtml(
          t(locale, 'collection.pawXp', { current: catXp, target: nextXp }),
        )}</div>
        <div class="paw-progress-track" style="margin:4px 0;">
          <div class="paw-progress-fill paw-fill--${cat.element}" style="width: ${progPct}%"></div>
        </div>
        <div class="lore-ability-desc">${escapeHtml(
          t(locale, 'collection.battleStats', {
            hp: stats.maxHp,
            atk: stats.attack,
            def: stats.defense,
            spd: stats.speed,
          }),
        )}</div>
      </div>
    `
    : `
      <div class="lore-section">
        <div class="lore-section-title">${escapeHtml(
          t(locale, 'collection.unlockProgress', {
            current: pawCurrent,
            target: cat.pawUnlockTarget,
          }),
        )}</div>
        <div class="paw-progress-track" style="margin:4px 0;">
          <div class="paw-progress-fill paw-fill--${cat.element}" style="width: ${progPct}%"></div>
        </div>
      </div>
    `;

  container.innerHTML = `
    <div class="modal-backdrop" data-testid="cat-detail-modal">
      <div class="modal-card modal-card--lore modal-card--${cat.rarity}" role="dialog" aria-modal="true" aria-label="${escapeHtml(t(locale, cat.nameKey))}">
        <div class="lore-modal-head">
          <div class="lore-portrait-box cat-portrait-frame--${cat.element} cat-portrait-frame--${cat.rarity}">
            <img
              class="lore-portrait-img"
              src="${assets.characterUrl}"
              alt="${escapeHtml(t(locale, cat.nameKey))}"
            />
          </div>
          <div class="lore-head-meta">
            <div class="lore-head-badges">
              <span class="cat-badge rarity-${cat.rarity}">${escapeHtml(cat.symbol)}</span>
              <span class="pull-element-pill pull-element-pill--${cat.element}">${escapeHtml(elementLabel)}</span>
            </div>
            <h2 class="lore-cat-name">${escapeHtml(t(locale, cat.nameKey))}</h2>
            <div class="lore-cat-rarity">${escapeHtml(t(locale, RARITY_KEYS[cat.rarity]))}</div>
            <div class="lore-cat-breed">${escapeHtml(breedCoat)}</div>
          </div>
        </div>

        <div class="lore-section">
          <div class="lore-section-title">${escapeHtml(t(locale, 'lore.storyTitle'))}</div>
          <p class="lore-story-text">${escapeHtml(t(locale, getLoreKey(cat.id)))}</p>
        </div>

        <div class="lore-paw-section">
          <div class="lore-paw-copy">
            <div class="lore-section-title">${escapeHtml(t(locale, 'lore.pawPreviewTitle'))}</div>
            <div class="lore-paw-hint">${escapeHtml(t(locale, 'lore.pawFlipHint'))}</div>
            <div class="lore-paw-side-label" data-testid="lore-paw-side-label">
              ${escapeHtml(t(locale, 'lore.pawFront'))}
            </div>
          </div>
          <button
            type="button"
            class="lore-paw-flip-btn"
            data-testid="lore-paw-flip-btn"
            aria-label="${escapeHtml(t(locale, 'lore.pawFlipHint'))}"
          >
            <span class="lore-paw-flip-inner">
              <span class="lore-paw-face lore-paw-face--front">
                <img src="${assets.pawFrontUrl}" alt="" width="62" height="62" />
              </span>
              <span class="lore-paw-face lore-paw-face--back">
                <img src="${assets.pawBackUrl}" alt="" width="62" height="62" />
              </span>
            </span>
          </button>
        </div>

        <div class="lore-section">
          <div class="lore-section-title">${escapeHtml(t(locale, cat.ability.nameKey))} · ⚡${cat.ability.active.chargeCost}</div>
          <p class="lore-ability-desc">${escapeHtml(abilityDesc)}</p>
          <div class="lore-scale-row" aria-label="${escapeHtml(t(locale, 'lore.scalingTitle'))}">
            ${scalingHtml}
          </div>
        </div>

        ${progressionHtml}

        <p class="lore-unlock-tip">${escapeHtml(unlockTip)}</p>

        <button type="button" class="btn-modal btn-primary" data-testid="cat-detail-close-btn">
          ${escapeHtml(t(locale, 'modal.close'))}
        </button>
      </div>
    </div>
  `;

  let flipped = false;
  const flipBtn = container.querySelector<HTMLButtonElement>('[data-testid="lore-paw-flip-btn"]');
  const sideLabel = container.querySelector<HTMLElement>('[data-testid="lore-paw-side-label"]');
  flipBtn?.addEventListener('click', () => {
    flipped = !flipped;
    flipBtn.classList.toggle('is-flipped', flipped);
    if (sideLabel) {
      sideLabel.textContent = t(locale, flipped ? 'lore.pawBack' : 'lore.pawFront');
    }
    actions.onFlipPaw?.();
  });

  const backdrop = container.querySelector<HTMLElement>('[data-testid="cat-detail-modal"]');
  backdrop?.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      actions.onClose();
    }
  });

  container
    .querySelector<HTMLButtonElement>('[data-testid="cat-detail-close-btn"]')
    ?.addEventListener('click', actions.onClose);
}
