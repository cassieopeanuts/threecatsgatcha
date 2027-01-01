import { getCatAssets } from '../assets/catAssets.ts';
import { hasReady3DModel } from '../assets/modelRegistry.ts';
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
import { getCatBattleStats, getNextRankXp } from '../gacha/progression.ts';
import { canUpgradeOwnedCat, getUpgradeShardCost } from '../gacha/roller.ts';
import { t, type TranslationKey } from '../i18n/index.ts';
import { icon, renderCozyRibbonBanner } from './icons.ts';

export interface FeaturedHeroState {
  catId: string;
  rarity: Rarity;
  element: TileKind;
  isOwned: boolean;
}

export interface CollectionViewActions {
  onEquipToggle: (catId: string, currentlyEquipped: boolean) => void;
  onUpgrade: (catId: string) => void;
  onOpenLore?: (catId: string) => void;
  onViewRendered?: (hero: FeaturedHeroState) => void;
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

const RARITY_BASE_STARS: Record<Rarity, number> = {
  common: 2,
  rare: 3,
  sr: 4,
  ssr: 5,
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
let featuredCatId: string | null = null;

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderStars(count: number): string {
  const clamped = Math.max(1, Math.min(5, count));
  return `<span class="cozy-stars" aria-label="${clamped} stars">${'★'.repeat(clamped)}</span>`;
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

export function getFeaturedHeroState(state: GameSnapshot): FeaturedHeroState {
  const sorted = [...CAT_CATALOG]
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

  const fallbackHero =
    CAT_CATALOG.find((c) => c.id === state.equippedCatIds[0]) ??
    sorted[0] ??
    CAT_CATALOG[0];
  const heroCat =
    (featuredCatId && CAT_CATALOG.find((c) => c.id === featuredCatId)) ||
    fallbackHero;

  return {
    catId: heroCat.id,
    rarity: heroCat.rarity,
    element: heroCat.element,
    isOwned: Boolean(state.collection[heroCat.id]),
  };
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

  // Resolve featured hero cat sitting on the sunlit cushion stage
  const fallbackHero =
    CAT_CATALOG.find((c) => c.id === state.equippedCatIds[0]) ??
    sortedCats[0] ??
    CAT_CATALOG[0];
  const heroCat =
    (featuredCatId && CAT_CATALOG.find((c) => c.id === featuredCatId)) ||
    fallbackHero;
  featuredCatId = heroCat.id;

  const heroAssets = getCatAssets(heroCat);
  const heroOwned = state.collection[heroCat.id];
  const heroIsOwned = Boolean(heroOwned);
  const heroIsEquipped = state.equippedCatIds.includes(heroCat.id);
  const heroLevel = heroOwned?.level ?? 1;
  const heroStars = Math.min(5, RARITY_BASE_STARS[heroCat.rarity] + (heroLevel >= 4 ? 1 : 0));
  const heroAbilityDesc = formatAbilityDescription(heroCat, heroLevel, locale);
  const heroIs3D = hasReady3DModel(heroCat.id);

  let heroActionHtml = '';
  const heroXp = state.catXp?.[heroCat.id] ?? 0;
  const heroStats = getCatBattleStats(
    heroCat,
    heroOwned,
    heroXp,
    state.homeBonuses.comfort,
  );
  const heroNextXp = getNextRankXp(heroXp);

  if (heroIsOwned && heroOwned) {
    const isMaxLevel = heroOwned.level >= GAME_CONFIG.gacha.maxCatLevel;
    const upgradeCost = getUpgradeShardCost(heroOwned.level);
    const canUpgrade = canUpgradeOwnedCat(heroOwned);
    const xpPct =
      heroNextXp > 0 ? Math.min(100, Math.round((heroXp / heroNextXp) * 100)) : 100;
    heroActionHtml = `
      <div class="paw-unlock-box" data-testid="hero-xp-box">
        <div class="paw-unlock-row">
          <span class="hero-pwr-pill" data-testid="hero-power-rank">${escapeHtml(
            t(locale, 'collection.powerRank', {
              rank: heroStats.pawRank,
              power: heroStats.powerScore,
            }),
          )}</span>
          <span class="paw-progress-text">${escapeHtml(
            t(locale, 'collection.pawXp', {
              current: heroXp,
              target: heroNextXp,
            }),
          )}</span>
        </div>
        <div class="paw-progress-track">
          <div class="paw-progress-fill paw-fill--${heroCat.element}" style="width: ${xpPct}%"></div>
        </div>
        <div class="hero-battle-stats" data-testid="hero-battle-stats">
          ${escapeHtml(
            t(locale, 'collection.battleStats', {
              hp: heroStats.maxHp,
              atk: heroStats.attack,
              def: heroStats.defense,
              spd: heroStats.speed,
            }),
          )}
        </div>
      </div>
      <div class="hero-cat-meta-strip">
        <span>${escapeHtml(t(locale, 'collection.shards', { count: heroOwned.shards }))}</span>
        <span class="unlock-via-tag">${escapeHtml(t(locale, UNLOCK_VIA_KEYS[heroOwned.unlockedVia] ?? UNLOCK_VIA_KEYS.gacha))}</span>
        ${heroIs3D ? `<span class="model-tag is-3d">${escapeHtml(t(locale, 'collection.model3dReady'))}</span>` : ''}
      </div>
      <div class="hero-cat-actions">
        <button
          type="button"
          class="btn-card ${heroIsEquipped ? 'btn-equipped' : 'btn-primary'}"
          data-testid="hero-equip-btn"
        >
          ${escapeHtml(t(locale, heroIsEquipped ? 'collection.unequip' : 'collection.equip'))}
        </button>
        <button
          type="button"
          class="btn-card btn-secondary"
          data-testid="hero-upgrade-btn"
          ${canUpgrade ? '' : 'disabled'}
        >
          ${escapeHtml(isMaxLevel ? t(locale, 'collection.maxLevel') : t(locale, 'collection.upgrade', { cost: upgradeCost }))}
        </button>
        <button
          type="button"
          class="btn-card btn-lore-hero"
          data-testid="hero-lore-btn"
        >
          ${escapeHtml(t(locale, 'lore.button'))}
        </button>
      </div>
    `;
  } else {
    const pawCurrent = Math.min(
      heroCat.pawUnlockTarget,
      state.pawProgress[heroCat.id] ?? 0,
    );
    const pawPct = Math.min(
      100,
      Math.round((pawCurrent / heroCat.pawUnlockTarget) * 100),
    );
    heroActionHtml = `
      <div class="paw-unlock-box">
        <div class="paw-unlock-row">
          <span class="locked-pill">${escapeHtml(t(locale, 'collection.locked'))}</span>
          <span class="paw-progress-text">${escapeHtml(
            t(locale, 'collection.unlockProgress', {
              current: pawCurrent,
              target: heroCat.pawUnlockTarget,
            }),
          )}</span>
        </div>
        <div class="paw-progress-track">
          <div class="paw-progress-fill paw-fill--${heroCat.element}" style="width: ${pawPct}%"></div>
        </div>
      </div>
      <div class="hero-cat-actions">
        <button
          type="button"
          class="btn-card btn-lore-hero"
          data-testid="hero-lore-btn"
        >
          ${escapeHtml(t(locale, 'lore.button'))}
        </button>
      </div>
    `;
  }

  const filters: Array<{
    id: CollectionFilter;
    labelKey: TranslationKey;
    count: number;
  }> = [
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
      const isHero = heroCat.id === cat.id;
      const effectiveLevel = owned?.level ?? 1;
      const stars = Math.min(5, RARITY_BASE_STARS[cat.rarity] + (effectiveLevel >= 4 ? 1 : 0));

      const pawCurrent = Math.min(
        cat.pawUnlockTarget,
        state.pawProgress[cat.id] ?? 0,
      );
      const pawPct = Math.min(
        100,
        Math.round((pawCurrent / cat.pawUnlockTarget) * 100),
      );
      const catXp = state.catXp?.[cat.id] ?? 0;
      const catStats = getCatBattleStats(
        cat,
        owned,
        catXp,
        state.homeBonuses.comfort,
      );

      return `
        <article
          class="cozy-cat-tile cozy-cat-tile--${cat.rarity} cozy-cat-tile--el-${cat.element} ${isOwned ? 'is-owned' : 'is-locked'} ${isEquipped ? 'is-equipped' : ''} ${isHero ? 'is-hero' : ''}"
          data-testid="cat-card-${cat.id}"
        >
          <button
            type="button"
            class="cozy-tile-select-btn"
            data-testid="cat-select-${cat.id}"
            aria-label="${escapeHtml(t(locale, cat.nameKey))}"
          >
            <div class="cozy-tile-frame cozy-tile-frame--${cat.element} ${isOwned ? '' : 'is-frosted'}">
              <img
                class="cozy-tile-img"
                src="${assets.characterUrl}"
                alt="${escapeHtml(t(locale, cat.nameKey))}"
                width="74"
                height="92"
              />
              ${isEquipped ? `<span class="cozy-tile-eq" aria-hidden="true">${icon('check', 10)}</span>` : ''}
              ${isOwned ? `<span class="cozy-tile-lv">Lv.${effectiveLevel}</span>` : `<span class="cozy-tile-lock" aria-hidden="true">${icon('lock', 10)}</span>`}
              <img
                class="cozy-tile-paw"
                src="${assets.pawFrontUrl}"
                alt=""
                width="20"
                height="20"
              />
            </div>
            <div class="cozy-tile-name">${escapeHtml(t(locale, cat.nameKey))}</div>
            ${
              isOwned
                ? `${renderStars(stars)}<div class="cozy-tile-pwr">PWR ${catStats.powerScore}</div>`
                : `<div class="cozy-tile-prog"><span class="paw-fill--${cat.element}" style="width: ${pawPct}%"></span></div><div class="cozy-tile-prog-num">${pawCurrent}/${cat.pawUnlockTarget}</div>`
            }
          </button>

          <div class="cozy-tile-mini-actions">
            ${
              isOwned && owned
                ? `<button
                    type="button"
                    class="cozy-mini-btn ${isEquipped ? 'is-eq' : ''}"
                    data-testid="equip-btn-${cat.id}"
                  >${escapeHtml(t(locale, isEquipped ? 'collection.unequip' : 'collection.equip'))}</button>`
                : ''
            }
            <button
              type="button"
              class="cozy-mini-btn cozy-mini-btn--lore"
              data-testid="cat-lore-chip-${cat.id}"
            >${escapeHtml(t(locale, 'lore.button'))}</button>
          </div>
          ${
            isOwned && owned
              ? `<button
                  type="button"
                  class="sr-only"
                  data-testid="upgrade-btn-${cat.id}"
                  ${canUpgradeOwnedCat(owned) ? '' : 'disabled'}
                >${escapeHtml(t(locale, 'collection.upgrade', { cost: getUpgradeShardCost(owned.level) }))}</button>`
              : ''
          }
          <button
            type="button"
            class="sr-only"
            data-testid="cat-lore-btn-${cat.id}"
          >${escapeHtml(t(locale, 'lore.button'))}</button>
        </article>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="tab-scroll-inner collection-cozy-inner">
      ${renderCozyRibbonBanner(t(locale, 'nav.collection'), 'wood')}

      <section
        class="cozy-hero-card cozy-wood-frame cozy-hero-card--${heroCat.rarity}"
        data-testid="collection-hero-card"
      >
        <div class="cozy-hero-stage">
          <div class="collection-hero-3d-slot" data-testid="collection-hero-3d-slot"></div>
          <div class="cozy-hero-top-left">
            <span class="cozy-hero-name-pill">${escapeHtml(t(locale, heroCat.nameKey))}</span>
            ${renderStars(heroStars)}
          </div>
          <div class="cozy-hero-top-right">
            <span class="cozy-hero-lv-pill">${icon('paw', 12)} ${escapeHtml(t(locale, 'collection.level', { level: heroLevel, max: GAME_CONFIG.gacha.maxCatLevel }))}</span>
            <span class="cozy-hero-skill-pill">
              <img src="${heroAssets.pawFrontUrl}" alt="" width="14" height="14" />
              ${escapeHtml(t(locale, heroCat.ability.nameKey))}
            </span>
          </div>

          <div class="cozy-hero-bottom-left">
            <span class="cozy-hero-rarity-pill rarity-${heroCat.rarity}">
              ${escapeHtml(t(locale, RARITY_KEYS[heroCat.rarity]))} · ${escapeHtml(t(locale, TILE_NAME_KEYS[heroCat.element]))}
            </span>
          </div>
          <div class="cozy-hero-bottom-right">
            ${
              heroIsEquipped
                ? `<span class="cozy-hero-eq-pill">${icon('check', 11)} ${escapeHtml(t(locale, 'collection.heroEquipped'))}</span>`
                : `<span class="cozy-hero-eq-pill is-idle">${escapeHtml(t(locale, 'collection.heroFeatured'))}</span>`
            }
          </div>
        </div>

        <div class="cozy-hero-footer">
          <div class="cozy-hero-ability-desc">${escapeHtml(heroAbilityDesc)}</div>
          ${heroActionHtml}
        </div>
      </section>

      <div class="cozy-wood-frame collection-roster-panel">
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
        <div class="cozy-cat-grid">
          ${cardsHtml}
        </div>
      </div>
    </div>
  `;

  // Hero card actions
  container
    .querySelector<HTMLButtonElement>('[data-testid="hero-equip-btn"]')
    ?.addEventListener('click', () => {
      if (heroIsOwned) {
        actions.onEquipToggle(heroCat.id, heroIsEquipped);
      }
    });
  container
    .querySelector<HTMLButtonElement>('[data-testid="hero-upgrade-btn"]')
    ?.addEventListener('click', () => actions.onUpgrade(heroCat.id));
  container
    .querySelector<HTMLButtonElement>('[data-testid="hero-lore-btn"]')
    ?.addEventListener('click', () => actions.onOpenLore?.(heroCat.id));

  // Filters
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

  // Grid interactions
  for (const cat of sortedCats) {
    container
      .querySelector<HTMLButtonElement>(`[data-testid="cat-select-${cat.id}"]`)
      ?.addEventListener('click', () => {
        featuredCatId = cat.id;
        renderCollectionView(container, state, actions);
      });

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

  actions.onViewRendered?.({
    catId: heroCat.id,
    rarity: heroCat.rarity,
    element: heroCat.element,
    isOwned: heroIsOwned,
  });
}
