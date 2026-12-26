import { getCatAssets } from '../assets/catAssets.ts';
import { GAME_CONFIG } from '../config.ts';
import type {
  CatDefinition,
  GameSnapshot,
  OwnedCat,
  Rarity,
  TileKind,
} from '../core/types.ts';
import {
  getEffectiveActivePower,
  getEffectivePassiveValue,
} from '../gacha/abilities.ts';
import { CAT_CATALOG } from '../gacha/catalog.ts';
import { canUpgradeOwnedCat, getUpgradeShardCost } from '../gacha/roller.ts';
import { t, type TranslationKey } from '../i18n/index.ts';

export interface CollectionViewActions {
  onEquipToggle: (catId: string, currentlyEquipped: boolean) => void;
  onUpgrade: (catId: string) => void;
  onOpenLore?: (catId: string) => void;
}

type CollectionFilter = 'all' | 'owned' | 'locked';

const RARITY_KEYS: Record<Rarity, TranslationKey> = {
  common: 'rarity.common',
  rare: 'rarity.rare',
  sr: 'rarity.sr',
  ssr: 'rarity.ssr',
};

const RARITY_ORDER: Record<Rarity, number> = {
  ssr: 4,
  sr: 3,
  rare: 2,
  common: 1,
};

const TILE_NAME_KEYS: Record<TileKind, TranslationKey> = {
  sun: 'tile.sun',
  mint: 'tile.mint',
  berry: 'tile.berry',
  sky: 'tile.sky',
  plum: 'tile.plum',
};

const UNLOCK_VIA_KEYS: Record<OwnedCat['unlockedVia'], TranslationKey> = {
  starter: 'collection.unlockedViaStarter',
  paws: 'collection.unlockedViaPaws',
  gacha: 'collection.unlockedViaGacha',
};

let activeCollectionFilter: CollectionFilter = 'all';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatAbilityDescription(
  cat: CatDefinition,
  level: number,
  locale: GameSnapshot['locale'],
): string {
  const rawPassive = getEffectivePassiveValue(cat.ability, level);
  const isPercent =
    cat.ability.passive.kind === 'score_multiplier' ||
    cat.ability.passive.kind === 'element_score_boost';
  const passiveDisplay = isPercent
    ? Math.round(rawPassive * 100)
    : Math.round(rawPassive);
  const powerDisplay = getEffectiveActivePower(cat.ability, level);

  return t(locale, cat.ability.descriptionKey, {
    passive: passiveDisplay,
    power: powerDisplay,
  });
}

export function renderCollectionView(
  container: HTMLElement,
  state: GameSnapshot,
  actions: CollectionViewActions,
): void {
  const { locale } = state;
  const ownedCount = Object.keys(state.collection).length;
  const totalCount = CAT_CATALOG.length;

  const sortedCats = [...CAT_CATALOG]
    .filter((cat) => {
      const isOwned = Boolean(state.collection[cat.id]);
      if (activeCollectionFilter === 'owned') return isOwned;
      if (activeCollectionFilter === 'locked') return !isOwned;
      return true;
    })
    .sort((a, b) => {
      const ownedA = Boolean(state.collection[a.id]);
      const ownedB = Boolean(state.collection[b.id]);
      if (ownedA !== ownedB) return ownedA ? -1 : 1;

      if (ownedA && ownedB) {
        const eqA = state.equippedCatIds.includes(a.id);
        const eqB = state.equippedCatIds.includes(b.id);
        if (eqA !== eqB) return eqA ? -1 : 1;
        return RARITY_ORDER[b.rarity] - RARITY_ORDER[a.rarity];
      }

      return a.pawUnlockTarget - b.pawUnlockTarget;
    });

  const filters: Array<{ id: CollectionFilter; labelKey: TranslationKey; count: number }> = [
    { id: 'all', labelKey: 'collection.filter.all', count: totalCount },
    { id: 'owned', labelKey: 'collection.filter.owned', count: ownedCount },
    {
      id: 'locked',
      labelKey: 'collection.filter.locked',
      count: Math.max(0, totalCount - ownedCount),
    },
  ];

  const filtersHtml = filters
    .map((f) => {
      const active = activeCollectionFilter === f.id;
      return `
        <button
          type="button"
          class="collection-filter-pill ${active ? 'is-active' : ''}"
          data-testid="collection-filter-${f.id}"
        >
          ${escapeHtml(t(locale, f.labelKey))} (${f.count})
        </button>
      `;
    })
    .join('');

  const cardsHtml = sortedCats
    .map((cat) => {
      const assets = getCatAssets(cat);
      const owned = state.collection[cat.id];
      const isOwned = Boolean(owned);
      const isEquipped = state.equippedCatIds.includes(cat.id);
      const effectiveLevel = owned?.level ?? 1;
      const breedCoatText = t(locale, 'collection.breedCoat', {
        breed: t(locale, cat.breedKey),
        coat: t(locale, cat.coatKey),
      });
      const abilityDesc = formatAbilityDescription(cat, effectiveLevel, locale);

      const pawCurrent = Math.min(
        cat.pawUnlockTarget,
        state.pawProgress[cat.id] ?? 0,
      );
      const pawPct = Math.min(
        100,
        Math.round((pawCurrent / cat.pawUnlockTarget) * 100),
      );

      let footerHtml = '';
      if (isOwned && owned) {
        const isMaxLevel = owned.level >= GAME_CONFIG.gacha.maxCatLevel;
        const upgradeCost = getUpgradeShardCost(owned.level);
        const canUpgrade = canUpgradeOwnedCat(owned);

        footerHtml = `
          <div class="cat-owned-meta">
            <span>${escapeHtml(
              t(locale, 'collection.level', {
                level: owned.level,
                max: GAME_CONFIG.gacha.maxCatLevel,
              }),
            )}</span>
            <span>${escapeHtml(
              t(locale, 'collection.shards', { count: owned.shards }),
            )}</span>
            <span class="unlock-via-tag">${escapeHtml(
              t(locale, UNLOCK_VIA_KEYS[owned.unlockedVia]),
            )}</span>
          </div>
          <div class="cat-card-actions">
            <button
              type="button"
              class="btn-card ${isEquipped ? 'btn-equipped' : 'btn-primary'}"
              data-testid="equip-btn-${cat.id}"
            >
              ${escapeHtml(
                t(
                  locale,
                  isEquipped ? 'collection.unequip' : 'collection.equip',
                ),
              )}
            </button>
            <button
              type="button"
              class="btn-card btn-secondary"
              data-testid="upgrade-btn-${cat.id}"
              ${canUpgrade ? '' : 'disabled'}
            >
              ${escapeHtml(
                isMaxLevel
                  ? t(locale, 'collection.maxLevel')
                  : t(locale, 'collection.upgrade', { cost: upgradeCost }),
              )}
            </button>
          </div>
        `;
      } else {
        footerHtml = `
          <div class="paw-unlock-box">
            <div class="paw-unlock-row">
              <span class="locked-pill">${escapeHtml(t(locale, 'collection.locked'))}</span>
              <span class="paw-progress-text">${escapeHtml(
                t(locale, 'collection.pawProgress', {
                  current: pawCurrent,
                  target: cat.pawUnlockTarget,
                }),
              )}</span>
            </div>
            <div class="paw-progress-track">
              <div class="paw-progress-fill paw-fill--${cat.element}" style="width: ${pawPct}%"></div>
            </div>
          </div>
        `;
      }

      return `
        <article
          class="panel-card cat-card cat-card--${cat.rarity} cat-card--el-${cat.element} cat-card--${cat.id} ${isOwned ? 'is-owned' : 'is-locked'} ${isEquipped ? 'is-equipped' : ''}"
          data-testid="cat-card-${cat.id}"
        >
          <div class="cat-card-head">
            <button
              type="button"
              class="cat-portrait-frame cat-portrait-frame--btn cat-portrait-frame--${cat.element} cat-portrait-frame--${cat.rarity} ${isOwned ? '' : 'is-frosted'}"
              data-testid="cat-lore-btn-${cat.id}"
              title="${escapeHtml(t(locale, 'lore.button'))}"
            >
              <img
                class="cat-portrait-img"
                src="${assets.characterUrl}"
                alt="${escapeHtml(t(locale, cat.nameKey))}"
                width="82"
                height="104"
              />
              <img
                class="cat-corner-paw"
                src="${assets.pawFrontUrl}"
                alt=""
                width="26"
                height="26"
              />
              ${isOwned ? '' : '<span class="cat-lock-badge" aria-hidden="true">🔒</span>'}
            </button>
            <div class="cat-head-info">
              <div class="cat-title-row">
                <span class="cat-badge rarity-${cat.rarity}">${escapeHtml(cat.symbol)}</span>
                <h3 class="cat-card-name">${escapeHtml(t(locale, cat.nameKey))}</h3>
                ${
                  isEquipped
                    ? `<span class="equipped-chip">${escapeHtml(t(locale, 'collection.equipped'))}</span>`
                    : ''
                }
                <button
                  type="button"
                  class="lore-chip-btn"
                  data-testid="cat-lore-chip-${cat.id}"
                >
                  ${escapeHtml(t(locale, 'lore.button'))}
                </button>
              </div>
              <div class="cat-rarity-row">
                <span class="rarity-label rarity-label--${cat.rarity}">${escapeHtml(t(locale, RARITY_KEYS[cat.rarity]))}</span>
                <span>&middot;</span>
                <img class="mini-paw-img" src="${assets.pawFrontUrl}" alt="" width="15" height="15" />
                <span>${escapeHtml(t(locale, TILE_NAME_KEYS[cat.element]))}</span>
              </div>
              <div class="cat-breed-coat">${escapeHtml(breedCoatText)}</div>
              <p class="cat-tagline">${escapeHtml(t(locale, cat.taglineKey))}</p>
            </div>
          </div>

          <div class="cat-ability-box">
            <div class="cat-ability-title">
              <span>${escapeHtml(t(locale, 'collection.activeLabel'))}:</span>
              <strong>${escapeHtml(t(locale, cat.ability.nameKey))}</strong>
              <span class="charge-chip">⚡${cat.ability.active.chargeCost}</span>
            </div>
            <div class="cat-ability-desc">${escapeHtml(abilityDesc)}</div>
          </div>

          ${footerHtml}
        </article>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="tab-scroll-inner">
      <div class="collection-header-bar">
        <h2 class="section-heading">${escapeHtml(
          t(locale, 'collection.title', {
            owned: ownedCount,
            total: totalCount,
          }),
        )}</h2>
      </div>
      <div class="collection-filter-bar" data-testid="collection-filters">
        ${filtersHtml}
      </div>
      <div class="collection-grid">
        ${cardsHtml}
      </div>
    </div>
  `;

  for (const f of filters) {
    container
      .querySelector<HTMLButtonElement>(
        `[data-testid="collection-filter-${f.id}"]`,
      )
      ?.addEventListener('click', () => {
        activeCollectionFilter = f.id;
        renderCollectionView(container, state, actions);
      });
  }

  for (const cat of sortedCats) {
    const openLore = () => actions.onOpenLore?.(cat.id);
    container
      .querySelector<HTMLButtonElement>(`[data-testid="cat-lore-btn-${cat.id}"]`)
      ?.addEventListener('click', openLore);
    container
      .querySelector<HTMLButtonElement>(`[data-testid="cat-lore-chip-${cat.id}"]`)
      ?.addEventListener('click', openLore);

    const owned = state.collection[cat.id];
    if (!owned) continue;
    const isEquipped = state.equippedCatIds.includes(cat.id);

    container
      .querySelector<HTMLButtonElement>(`[data-testid="equip-btn-${cat.id}"]`)
      ?.addEventListener('click', () =>
        actions.onEquipToggle(cat.id, isEquipped),
      );

    container
      .querySelector<HTMLButtonElement>(`[data-testid="upgrade-btn-${cat.id}"]`)
      ?.addEventListener('click', () => actions.onUpgrade(cat.id));
  }
}
