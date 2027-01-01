import { getCatAssets } from '../assets/catAssets.ts';
import { HOME_ITEM_URLS } from '../assets/homeAssets.ts';
import { GAME_CONFIG } from '../config.ts';
import type {
  GameSnapshot,
  HomeItemBonuses,
  Rarity,
  RoomSlotCategory,
  RoomSlotId,
} from '../core/types.ts';
import { CAT_BY_ID, CAT_CATALOG } from '../gacha/catalog.ts';
import {
  getEffectiveBonusesForTier,
  scaleComfortValue,
} from '../home/bonuses.ts';
import {
  FURNISHING_BY_ID,
  FURNISHING_CATALOG,
  HOME_CATALOG,
} from '../home/catalog.ts';
import {
  CAT_ROAM_WAYPOINTS,
  ROOM_SLOT_BY_ID,
  ROOM_SLOTS,
} from '../home/room.ts';
import { t, type Locale, type TranslationKey } from '../i18n/index.ts';
import type { CatHomeProjectedOverlays } from '../render3d/CatHomeScene3D.ts';
import { icon, renderCozyRibbonBanner } from './icons.ts';

export interface CatHomeViewActions {
  onEquipHome: (homeId: string) => void;
  onPlaceItem: (slotId: RoomSlotId, itemId: string) => void;
  onRemoveItem: (slotId: RoomSlotId) => void;
  onMoveItem: (fromSlotId: RoomSlotId, toSlotId: RoomSlotId) => void;
  onSetResidentCats: (catIds: string[]) => void;
  onPetCat: (catId: string) => void;
  onGoToGacha: () => void;
  onOpenArcade?: () => void;
  onOpenMap?: () => void;
  onSetZoom?: (zoom: number) => void;
  initialZoom?: number;
  initialBlurStrength?: number;
  onViewRendered?: () => void;
}

type TrayFilter = 'all' | RoomSlotCategory;

const RARITY_SYMBOLS: Record<Rarity, string> = {
  common: 'C',
  rare: 'R',
  sr: 'SR',
  ssr: 'SSR',
};

const SLOT_CATEGORY_ICON: Record<RoomSlotCategory, string> = {
  furniture: icon('furniture', 14),
  scratcher: icon('scratcher', 14),
  toy: icon('toy', 14),
};

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getPartnerSlot(slotId: RoomSlotId): RoomSlotId {
  switch (slotId) {
    case 'furn_left':
      return 'furn_right';
    case 'furn_right':
      return 'furn_left';
    case 'scratch_left':
      return 'scratch_right';
    case 'scratch_right':
      return 'scratch_left';
    case 'toy_center':
      return 'toy_nook';
    case 'toy_nook':
      return 'toy_center';
  }
}

function formatBonusChips(bonuses: HomeItemBonuses, locale: Locale): string {
  const chips: string[] = [];
  if (bonuses.extraMoves > 0) {
    chips.push(
      `<span class="home-mini-chip">${escapeHtml(
        t(locale, 'home.bonusMoves', { count: bonuses.extraMoves }),
      )}</span>`,
    );
  }
  if (bonuses.scoreMultiplierPct > 0) {
    chips.push(
      `<span class="home-mini-chip">${escapeHtml(
        t(locale, 'home.bonusScore', { pct: bonuses.scoreMultiplierPct }),
      )}</span>`,
    );
  }
  if (bonuses.coinBonusPct > 0) {
    chips.push(
      `<span class="home-mini-chip">${escapeHtml(
        t(locale, 'home.bonusCoins', { pct: bonuses.coinBonusPct }),
      )}</span>`,
    );
  }
  if (bonuses.startingCharge > 0) {
    chips.push(
      `<span class="home-mini-chip">${escapeHtml(
        t(locale, 'home.bonusCharge', { count: bonuses.startingCharge }),
      )}</span>`,
    );
  }
  if (bonuses.gachaDiscountPct > 0) {
    chips.push(
      `<span class="home-mini-chip">${escapeHtml(
        t(locale, 'home.bonusDiscount', { pct: bonuses.gachaDiscountPct }),
      )}</span>`,
    );
  }
  return chips.join('');
}

export class CatHomeViewController {
  private selectedSlotId: RoomSlotId = 'furn_left';
  private activeFilter: TrayFilter = 'all';
  private isSlotModalOpen = false;
  private hasUserTappedSlot = false;
  private currentZoom = 1.0;
  private currentBlurStrength = 0.0;

  public render(
    container: HTMLElement,
    state: GameSnapshot,
    actions: CatHomeViewActions,
  ): void {
    const { locale } = state;

    // Preserve horizontal strip scroll positions across re-renders
    const prevSwitcherScroll =
      container.querySelector<HTMLElement>('[data-testid="home-switcher"]')
        ?.scrollLeft ?? 0;
    const prevResidentsScroll =
      container.querySelector<HTMLElement>('[data-testid="home-residents-bar"]')
        ?.scrollLeft ?? 0;

    // 1. Home Switcher Bar
    const homePillsHtml = HOME_CATALOG.map((home) => {
      const owned = state.unlockedHomes[home.id];
      const isUnlocked = Boolean(owned);
      const isEquipped = state.equippedHomeId === home.id;
      const tier = owned?.tier ?? 1;

      return `
        <button
          type="button"
          class="home-switch-pill home-switch-pill--${home.rarity} ${isEquipped ? 'is-equipped' : ''} ${isUnlocked ? 'is-unlocked' : 'is-locked'}"
          data-testid="home-switch-btn-${home.id}"
          ${isUnlocked ? '' : 'disabled'}
          title="${escapeHtml(
            isUnlocked ? t(locale, home.descKey) : t(locale, 'home.lockedHint'),
          )}"
        >
          <span class="cat-badge rarity-${home.rarity}">${escapeHtml(RARITY_SYMBOLS[home.rarity])}</span>
          <span class="home-switch-name">${escapeHtml(t(locale, home.nameKey))}</span>
          ${
            isUnlocked
              ? `<span class="home-switch-badge">${escapeHtml(
                  isEquipped
                    ? t(locale, 'home.equipped')
                    : t(locale, 'home.tierBadge', { tier }),
                )}</span>`
              : `<span class="home-switch-lock" aria-hidden="true">${icon('lock', 12)}</span>`
          }
        </button>
      `;
    }).join('');

    // 2. Room Stage Slots
    const placedSlotByItemId = new Map<string, RoomSlotId>();
    for (const [slotKey, itemId] of Object.entries(state.placedItems)) {
      if (itemId) {
        placedSlotByItemId.set(itemId, slotKey as RoomSlotId);
      }
    }

    const roomSlotsHtml = ROOM_SLOTS.map((slot) => {
      const itemId = state.placedItems[slot.id];
      const itemDef = itemId ? FURNISHING_BY_ID.get(itemId) : undefined;
      const ownedItem = itemId ? state.ownedHomeItems[itemId] : undefined;
      const isSelected = this.selectedSlotId === slot.id;
      const isOccupied = Boolean(itemDef && ownedItem);

      const styleAttr = `left: ${slot.xPct}%; top: ${slot.yPct}%; z-index: ${slot.zIndex}; --slot-scale: ${slot.scale};`;

      if (isOccupied && itemDef && ownedItem) {
        return `
          <button
            type="button"
            class="home-room-slot is-occupied ${isSelected ? 'is-selected' : ''}"
            style="${styleAttr}"
            data-testid="home-slot-${slot.id}"
            aria-label="${escapeHtml(t(locale, slot.labelKey))}: ${escapeHtml(t(locale, itemDef.nameKey))}"
            title="${escapeHtml(t(locale, itemDef.nameKey))}"
          >
            <span class="home-slot-occupied-ring" aria-hidden="true"></span>
            ${isSelected ? `<span class="home-slot-tier-chip">T${ownedItem.tier}</span>` : ''}
          </button>
        `;
      }

      return `
        <button
          type="button"
          class="home-room-slot is-empty ${isSelected ? 'is-selected' : ''}"
          style="${styleAttr}"
          data-testid="home-slot-${slot.id}"
          aria-label="${escapeHtml(t(locale, slot.labelKey))} (${escapeHtml(t(locale, 'home.emptySlot'))})"
        >
          <span class="home-slot-empty-ring">
            <span class="home-slot-empty-icon" aria-hidden="true">${SLOT_CATEGORY_ICON[slot.category]}</span>
            <span class="home-slot-empty-plus">+</span>
          </span>
        </button>
      `;
    }).join('');

    // 3. Roaming Resident Cats on Stage (up to 6)
    const activeResidents = state.residentCatIds
      .filter((id) => Boolean(state.collection[id] && CAT_BY_ID.has(id)))
      .slice(0, GAME_CONFIG.economy.maxResidentCats);

    const roomCatsHtml = activeResidents
      .map((catId, index) => {
        const cat = CAT_BY_ID.get(catId);
        if (!cat) return '';
        const wp = CAT_ROAM_WAYPOINTS[index % CAT_ROAM_WAYPOINTS.length];

        return `
          <button
            type="button"
            class="home-room-cat"
            data-testid="home-room-cat-${cat.id}"
            style="left: ${wp.xPct}%; top: ${wp.yPct}%; z-index: ${wp.zIndex}; --cat-scale: ${wp.scale};"
            title="${escapeHtml(t(locale, cat.nameKey))}"
            aria-label="${escapeHtml(t(locale, cat.nameKey))}"
          >
            <span class="home-cat-hitbox-ring" aria-hidden="true"></span>
          </button>
        `;
      })
      .join('');

    // 4. Live Bonus Summary + Comfort Milestone Progress
    const b = state.homeBonuses;
    const nextComfortTarget = b.comfort < 50 ? 50 : b.comfort < 150 ? 150 : null;
    const nextMovesReward = b.comfort < 50 ? 1 : 2;
    const comfortPct = nextComfortTarget
      ? Math.min(100, Math.round((b.comfort / nextComfortTarget) * 100))
      : 100;
    const comfortMilestoneText = nextComfortTarget
      ? t(locale, 'home.comfortNext', {
          moves: nextMovesReward,
          current: b.comfort,
          target: nextComfortTarget,
        })
      : t(locale, 'home.comfortMax');

    const bonusSummaryHtml = `
      <section class="panel-card home-bonus-card" data-testid="home-bonus-summary">
        <div class="home-bonus-head">
          <h3 class="home-section-label">${escapeHtml(t(locale, 'home.bonusSummaryTitle'))}</h3>
          <span class="home-comfort-pill">
            ${icon('sparkle', 13)} ${escapeHtml(t(locale, 'home.comfort', { comfort: b.comfort }))}
          </span>
        </div>
        <div class="home-bonus-chips">
          <span class="home-bonus-stat">${icon('target', 13)} ${escapeHtml(t(locale, 'home.bonusMoves', { count: b.extraMoves }))}</span>
          <span class="home-bonus-stat">${icon('star', 13)} ${escapeHtml(t(locale, 'home.bonusScore', { pct: b.scoreMultiplierPct }))}</span>
          <span class="home-bonus-stat">${icon('fish', 13)} ${escapeHtml(t(locale, 'home.bonusCoins', { pct: b.coinBonusPct }))}</span>
          <span class="home-bonus-stat">${icon('bolt', 13)} ${escapeHtml(t(locale, 'home.bonusCharge', { count: b.startingCharge }))}</span>
          <span class="home-bonus-stat">${icon('ticket', 13)} ${escapeHtml(t(locale, 'home.bonusDiscount', { pct: b.gachaDiscountPct }))}</span>
        </div>
        <div class="home-comfort-milestone">
          <div class="home-comfort-milestone-text">${escapeHtml(comfortMilestoneText)}</div>
          <div class="home-comfort-milestone-track">
            <div class="home-comfort-milestone-fill" style="width: ${comfortPct}%"></div>
          </div>
        </div>
      </section>
    `;

    // 5. All Owned Cats Resident Selector (up to 27)
    const ownedCats = CAT_CATALOG.filter((cat) =>
      Boolean(state.collection[cat.id]),
    ).sort((a, bCat) => {
      const aRes = activeResidents.includes(a.id) ? 0 : 1;
      const bRes = activeResidents.includes(bCat.id) ? 0 : 1;
      return aRes - bRes;
    });

    const residentButtonsHtml = ownedCats
      .map((cat) => {
        const isActive = activeResidents.includes(cat.id);
        const assets = getCatAssets(cat);
        return `
          <button
            type="button"
            class="home-resident-btn ${isActive ? 'is-resident' : ''}"
            data-testid="home-resident-btn-${cat.id}"
            aria-pressed="${isActive ? 'true' : 'false'}"
          >
            <img
              class="home-resident-avatar"
              src="${assets.characterUrl}"
              alt="${escapeHtml(t(locale, cat.nameKey))}"
              width="34"
              height="42"
            />
            <span class="home-resident-name">${escapeHtml(t(locale, cat.nameKey))}</span>
            ${isActive ? '<span class="home-resident-check" aria-hidden="true">✓</span>' : ''}
          </button>
        `;
      })
      .join('');

    // 6. Room Tray / Furnishings Inventory
    const selectedSlotSpec = ROOM_SLOT_BY_ID.get(this.selectedSlotId) ?? ROOM_SLOTS[0];
    const selectedPlacedItemId = state.placedItems[selectedSlotSpec.id];
    const selectedPlacedItem = selectedPlacedItemId
      ? FURNISHING_BY_ID.get(selectedPlacedItemId)
      : undefined;

    const filterButtons: Array<{ id: TrayFilter; labelKey: TranslationKey }> = [
      { id: 'all', labelKey: 'home.filter.all' },
      { id: 'furniture', labelKey: 'home.filter.furniture' },
      { id: 'scratcher', labelKey: 'home.filter.scratcher' },
      { id: 'toy', labelKey: 'home.filter.toy' },
    ];

    const filtersHtml = filterButtons
      .map((f) => {
        const active = this.activeFilter === f.id;
        return `
          <button
            type="button"
            class="home-filter-pill ${active ? 'is-active' : ''}"
            data-testid="home-filter-${f.id}"
          >
            ${escapeHtml(t(locale, f.labelKey))}
          </button>
        `;
      })
      .join('');

    const ownedItems = FURNISHING_CATALOG.filter((item) => {
      if (!state.ownedHomeItems[item.id]) return false;
      if (this.activeFilter === 'all') return true;
      return item.kind === this.activeFilter;
    }).sort((a, bItem) => {
      const aCompat = a.kind === selectedSlotSpec.category ? 0 : 1;
      const bCompat = bItem.kind === selectedSlotSpec.category ? 0 : 1;
      if (aCompat !== bCompat) return aCompat - bCompat;
      return 0;
    });

    const trayItemsHtml =
      ownedItems.length === 0
        ? `
          <div class="home-empty-tray">
            <p class="home-empty-tray-text">${escapeHtml(t(locale, 'home.noItemsInCategory'))}</p>
            <button type="button" class="btn-secondary home-goto-gacha-btn" data-testid="home-goto-gacha-btn">
              ${escapeHtml(t(locale, 'nav.gacha'))}
            </button>
          </div>
        `
        : `
          <div class="home-tray-grid">
            ${ownedItems
              .map((item) => {
                const owned = state.ownedHomeItems[item.id]!;
                const scaledBonuses = getEffectiveBonusesForTier(
                  item.bonuses,
                  owned.tier,
                );
                const scaledComfort = scaleComfortValue(
                  item.comfortValue,
                  owned.tier,
                );
                const currentSlot = placedSlotByItemId.get(item.id);
                const isInSelectedSlot = currentSlot === selectedSlotSpec.id;
                const isCompatible = item.kind === selectedSlotSpec.category;

                return `
                  <article
                    class="home-item-card home-item-card--${item.rarity} ${isCompatible ? 'is-compatible' : 'is-other-cat'} ${isInSelectedSlot ? 'is-placed-here' : ''}"
                    data-testid="home-item-card-${item.id}"
                  >
                    <div class="home-item-thumb-wrap">
                      <img
                        class="home-item-thumb"
                        src="${HOME_ITEM_URLS[item.id] ?? ''}"
                        alt="${escapeHtml(t(locale, item.nameKey))}"
                      />
                      <span class="cat-badge rarity-${item.rarity}">${escapeHtml(RARITY_SYMBOLS[item.rarity])}</span>
                    </div>
                    <div class="home-item-body">
                      <div class="home-item-title-row">
                        <span class="home-item-name">${escapeHtml(t(locale, item.nameKey))}</span>
                        <span class="home-tier-pill">${escapeHtml(
                          t(locale, 'home.tierBadge', { tier: owned.tier }),
                        )}</span>
                      </div>
                      <div class="home-item-chips">
                        <span class="home-mini-chip">${icon('sparkle', 11)} +${scaledComfort}</span>
                        ${formatBonusChips(scaledBonuses, locale)}
                      </div>
                    </div>
                    <div class="home-item-action">
                      ${
                        isInSelectedSlot
                          ? `<button type="button" class="btn-card btn-equipped" data-testid="home-remove-item-${item.id}">${escapeHtml(
                              t(locale, 'home.remove'),
                            )}</button>`
                          : `<button type="button" class="btn-card btn-primary" data-testid="home-place-item-${item.id}">${escapeHtml(
                              t(locale, 'home.place'),
                            )}</button>`
                      }
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>
        `;

    const modalCompatibleItems = FURNISHING_CATALOG.filter(
      (item) => item.kind === selectedSlotSpec.category && Boolean(state.ownedHomeItems[item.id]),
    );
    const slotModalHtml = this.isSlotModalOpen
      ? `
        <div class="modal-backdrop home-slot-modal-backdrop" data-testid="home-slot-modal">
          <div class="modal-card modal-card--home-slot" role="dialog" aria-modal="true" aria-label="${escapeHtml(t(locale, selectedSlotSpec.labelKey))}">
            <div class="home-modal-head">
              <div>
                <h3 class="home-modal-title">${escapeHtml(t(locale, 'home.modalTitle'))}</h3>
                <div class="home-modal-sub">${escapeHtml(t(locale, selectedSlotSpec.labelKey))}</div>
              </div>
              <button type="button" class="hud-action-btn" data-testid="home-slot-modal-close">
                ${escapeHtml(t(locale, 'home.modalClose'))}
              </button>
            </div>
            <div class="home-modal-items">
              ${
                modalCompatibleItems.length === 0
                  ? `<p class="home-empty-tray-text">${escapeHtml(t(locale, 'home.noItemsInCategory'))}</p>`
                  : modalCompatibleItems
                      .map((item) => {
                        const owned = state.ownedHomeItems[item.id]!;
                        const inThisSlot = state.placedItems[selectedSlotSpec.id] === item.id;
                        const scaledBonuses = getEffectiveBonusesForTier(item.bonuses, owned.tier);
                        return `
                          <div class="home-modal-item ${inThisSlot ? 'is-placed' : ''}">
                            <img class="home-modal-item-img" src="${HOME_ITEM_URLS[item.id] ?? ''}" alt="${escapeHtml(t(locale, item.nameKey))}" />
                            <div class="home-modal-item-info">
                              <div class="home-item-name">${escapeHtml(t(locale, item.nameKey))} <span class="home-tier-pill">T${owned.tier}</span></div>
                              <div class="home-item-chips">${formatBonusChips(scaledBonuses, locale)}</div>
                            </div>
                            ${
                              inThisSlot
                                ? `<button type="button" class="btn-card btn-equipped" data-testid="home-modal-remove-${item.id}">${escapeHtml(t(locale, 'home.remove'))}</button>`
                                : `<button type="button" class="btn-card btn-primary" data-testid="home-modal-place-${item.id}">${escapeHtml(t(locale, 'home.place'))}</button>`
                            }
                          </div>
                        `;
                      })
                      .join('')
              }
            </div>
          </div>
        </div>
      `
      : '';

    container.innerHTML = `
      <div class="tab-scroll-inner home-tab-inner">
        ${renderCozyRibbonBanner(t(locale, 'home.title'), 'home')}

        <div class="home-switcher-wrap">
          <div class="home-switcher-bar" data-testid="home-switcher">
            ${homePillsHtml}
          </div>
        </div>

        <section class="home-stage-card cozy-wood-frame">
          <div class="home-stage-frame" data-testid="cat-home-stage">
            <div class="home-3d-canvas-slot" data-testid="home-3d-canvas-slot"></div>
            <div class="home-edge-blur-overlay" data-testid="home-edge-blur-overlay" aria-hidden="true"></div>
            <div class="home-stage-slots" data-testid="home-stage-slots">
              ${roomSlotsHtml}
            </div>
            <div class="home-stage-cats" data-testid="home-stage-cats">
              ${roomCatsHtml}
            </div>
            <div class="home-zoom-controls" data-testid="home-zoom-controls">
              <button
                type="button"
                class="home-zoom-btn"
                data-testid="home-zoom-out-btn"
                title="${escapeHtml(t(locale, 'home.zoomToMap'))}"
              >−</button>
              <input
                type="range"
                class="home-zoom-slider"
                data-testid="home-zoom-slider"
                min="0"
                max="100"
                value="${Math.round((actions.initialZoom ?? this.currentZoom) * 100)}"
                aria-label="${escapeHtml(t(locale, 'home.zoomLabel'))}"
              />
              <button
                type="button"
                class="home-zoom-btn"
                data-testid="home-zoom-in-btn"
                title="${escapeHtml(t(locale, 'home.zoomToRoom'))}"
              >+</button>
              <button
                type="button"
                class="home-return-map-btn"
                data-testid="home-return-map-btn"
              >${escapeHtml(t(locale, 'home.returnToMap'))}</button>
            </div>
            <button
              type="button"
              class="home-arcade-fab ${state.ownedHomeItems['toy_ps1_console'] ? 'is-unlocked' : 'is-locked'}"
              data-testid="home-open-arcade-btn"
              title="${escapeHtml(t(locale, 'home.arcadeBtn'))}"
            >
              <img class="home-arcade-fab-img" src="${HOME_ITEM_URLS.toy_ps1_console ?? ''}" alt="" width="24" height="24" />
              <span>${escapeHtml(t(locale, 'home.arcadeBtn'))}</span>
            </button>
          </div>
          <div class="home-slot-toolbar">
            <div class="home-slot-toolbar-info">
              <span class="home-slot-toolbar-title">${escapeHtml(t(locale, selectedSlotSpec.labelKey))}</span>
              <span class="home-slot-toolbar-sub">
                ${escapeHtml(
                  selectedPlacedItem
                    ? t(locale, selectedPlacedItem.nameKey)
                    : t(locale, 'home.selectSlotHint'),
                )}
              </span>
            </div>
            <div class="home-slot-toolbar-btns">
              <button type="button" class="hud-action-btn" data-testid="home-open-slot-modal-btn">
                ${escapeHtml(t(locale, 'home.modalTitle'))}
              </button>
              ${
                selectedPlacedItem
                  ? `<button type="button" class="hud-action-btn" data-testid="home-swap-slot-btn">
                      ${escapeHtml(t(locale, 'home.swap'))}
                    </button>
                    <button type="button" class="hud-action-btn home-btn-danger" data-testid="home-remove-slot-btn">
                      ${escapeHtml(t(locale, 'home.remove'))}
                    </button>`
                  : ''
              }
            </div>
          </div>
        </section>

        ${bonusSummaryHtml}

        <section class="panel-card home-residents-card">
          <div class="home-section-head">
            <h3 class="home-section-label">${escapeHtml(
              t(locale, 'home.residentsTitle', {
                count: activeResidents.length,
                max: GAME_CONFIG.economy.maxResidentCats,
              }),
            )}</h3>
          </div>
          <div class="home-residents-bar" data-testid="home-residents-bar">
            ${residentButtonsHtml}
          </div>
        </section>

        <section class="panel-card home-tray-card" data-testid="home-tray">
          <div class="home-tray-head">
            <h3 class="home-section-label">${escapeHtml(t(locale, 'home.inventoryTitle'))}</h3>
            <div class="home-filter-row">
              ${filtersHtml}
            </div>
          </div>
          ${trayItemsHtml}
          <p class="contextual-tip">${escapeHtml(t(locale, 'home.tip'))}</p>
        </section>
      </div>
      ${slotModalHtml}
    `;

    // Restore horizontal scroll positions
    const newSwitcher = container.querySelector<HTMLElement>(
      '[data-testid="home-switcher"]',
    );
    if (newSwitcher) newSwitcher.scrollLeft = prevSwitcherScroll;

    const newResidentsBar = container.querySelector<HTMLElement>(
      '[data-testid="home-residents-bar"]',
    );
    if (newResidentsBar) newResidentsBar.scrollLeft = prevResidentsScroll;

    // Bind Home Switcher events
    for (const home of HOME_CATALOG) {
      if (!state.unlockedHomes[home.id]) continue;
      container
        .querySelector<HTMLButtonElement>(
          `[data-testid="home-switch-btn-${home.id}"]`,
        )
        ?.addEventListener('click', () => actions.onEquipHome(home.id));
    }

    // Bind Room Slot selection events (tap once to select & filter tray; tap active slot again or toolbar button to open modal picker)
    for (const slot of ROOM_SLOTS) {
      container
        .querySelector<HTMLButtonElement>(`[data-testid="home-slot-${slot.id}"]`)
        ?.addEventListener('click', () => {
          if (this.hasUserTappedSlot && this.selectedSlotId === slot.id) {
            this.isSlotModalOpen = true;
          } else {
            this.selectedSlotId = slot.id;
            this.activeFilter = slot.category;
            this.hasUserTappedSlot = true;
          }
          this.render(container, state, actions);
        });
    }

    container
      .querySelector<HTMLButtonElement>('[data-testid="home-open-slot-modal-btn"]')
      ?.addEventListener('click', () => {
        this.isSlotModalOpen = true;
        this.render(container, state, actions);
      });

    container
      .querySelector<HTMLButtonElement>('[data-testid="home-open-arcade-btn"]')
      ?.addEventListener('click', () => {
        actions.onOpenArcade?.();
      });

    const modalEl = container.querySelector<HTMLElement>('[data-testid="home-slot-modal"]');
    modalEl?.addEventListener('click', (e) => {
      if (e.target === modalEl) {
        this.isSlotModalOpen = false;
        this.render(container, state, actions);
      }
    });
    container
      .querySelector<HTMLButtonElement>('[data-testid="home-slot-modal-close"]')
      ?.addEventListener('click', () => {
        this.isSlotModalOpen = false;
        this.render(container, state, actions);
      });
    for (const item of modalCompatibleItems) {
      container
        .querySelector<HTMLButtonElement>(`[data-testid="home-modal-place-${item.id}"]`)
        ?.addEventListener('click', () => {
          actions.onPlaceItem(this.selectedSlotId, item.id);
          this.isSlotModalOpen = false;
        });
      container
        .querySelector<HTMLButtonElement>(`[data-testid="home-modal-remove-${item.id}"]`)
        ?.addEventListener('click', () => {
          actions.onRemoveItem(this.selectedSlotId);
          this.isSlotModalOpen = false;
        });
    }

    // Bind Slot Toolbar Swap / Remove
    container
      .querySelector<HTMLButtonElement>('[data-testid="home-remove-slot-btn"]')
      ?.addEventListener('click', () => {
        actions.onRemoveItem(this.selectedSlotId);
      });

    container
      .querySelector<HTMLButtonElement>('[data-testid="home-swap-slot-btn"]')
      ?.addEventListener('click', () => {
        const partner = getPartnerSlot(this.selectedSlotId);
        actions.onMoveItem(this.selectedSlotId, partner);
        this.selectedSlotId = partner;
      });

    // Bind Tap-to-Pet on Room Cats
    for (const catId of activeResidents) {
      const catBtn = container.querySelector<HTMLButtonElement>(
        `[data-testid="home-room-cat-${catId}"]`,
      );
      catBtn?.addEventListener('click', () => {
        catBtn.classList.remove('is-petted');
        void catBtn.offsetWidth;
        catBtn.classList.add('is-petted');

        const heart = document.createElement('span');
        heart.className = 'pet-heart';
        heart.textContent = '♥';
        catBtn.appendChild(heart);
        window.setTimeout(() => {
          heart.remove();
          catBtn.classList.remove('is-petted');
        }, 850);

        actions.onPetCat(catId);
      });
    }

    // Bind Resident Cat Toggles
    for (const cat of ownedCats) {
      container
        .querySelector<HTMLButtonElement>(
          `[data-testid="home-resident-btn-${cat.id}"]`,
        )
        ?.addEventListener('click', () => {
          const current = [...activeResidents];
          const idx = current.indexOf(cat.id);
          if (idx !== -1) {
            current.splice(idx, 1);
          } else {
            if (current.length >= GAME_CONFIG.economy.maxResidentCats) {
              current.shift();
            }
            current.push(cat.id);
          }
          actions.onSetResidentCats(current);
        });
    }

    // Bind Filter Pills
    for (const f of filterButtons) {
      container
        .querySelector<HTMLButtonElement>(`[data-testid="home-filter-${f.id}"]`)
        ?.addEventListener('click', () => {
          this.activeFilter = f.id;
          this.render(container, state, actions);
        });
    }

    // Bind Inventory Item Place / Remove buttons
    for (const item of ownedItems) {
      container
        .querySelector<HTMLButtonElement>(
          `[data-testid="home-place-item-${item.id}"]`,
        )
        ?.addEventListener('click', () => {
          let targetSlot = this.selectedSlotId;
          const currentSlotSpec = ROOM_SLOT_BY_ID.get(targetSlot);
          if (!currentSlotSpec || currentSlotSpec.category !== item.kind) {
            const matchingSlot =
              ROOM_SLOTS.find(
                (s) => s.category === item.kind && !state.placedItems[s.id],
              ) ?? ROOM_SLOTS.find((s) => s.category === item.kind);
            if (matchingSlot) {
              targetSlot = matchingSlot.id;
              this.selectedSlotId = targetSlot;
            }
          }
          actions.onPlaceItem(targetSlot, item.id);
        });

      container
        .querySelector<HTMLButtonElement>(
          `[data-testid="home-remove-item-${item.id}"]`,
        )
        ?.addEventListener('click', () => {
          const slot = placedSlotByItemId.get(item.id);
          if (slot) {
            actions.onRemoveItem(slot);
          }
        });
    }

    container
      .querySelector<HTMLButtonElement>('[data-testid="home-goto-gacha-btn"]')
      ?.addEventListener('click', actions.onGoToGacha);

    container
      .querySelector<HTMLButtonElement>('[data-testid="home-zoom-out-btn"]')
      ?.addEventListener('click', () => {
        const next = Math.max(0, Number((this.currentZoom - 0.35).toFixed(2)));
        actions.onSetZoom?.(next);
      });

    container
      .querySelector<HTMLButtonElement>('[data-testid="home-zoom-in-btn"]')
      ?.addEventListener('click', () => {
        const next = Math.min(1, Number((this.currentZoom + 0.35).toFixed(2)));
        actions.onSetZoom?.(next);
      });

    const zoomSlider = container.querySelector<HTMLInputElement>(
      '[data-testid="home-zoom-slider"]',
    );
    zoomSlider?.addEventListener('input', () => {
      const val = Number(zoomSlider.value);
      if (Number.isFinite(val)) {
        actions.onSetZoom?.(Math.max(0, Math.min(1, val / 100)));
      }
    });

    container
      .querySelector<HTMLButtonElement>('[data-testid="home-return-map-btn"]')
      ?.addEventListener('click', () => {
        actions.onOpenMap?.();
      });

    this.setZoomState(
      container,
      actions.initialZoom ?? this.currentZoom,
      actions.initialBlurStrength ?? this.currentBlurStrength,
    );

    actions.onViewRendered?.();
  }

  public setZoomState(
    container: HTMLElement,
    cameraZoom: number,
    blurStrength: number,
  ): void {
    this.currentZoom = cameraZoom;
    this.currentBlurStrength = blurStrength;

    const overlaysVisible = cameraZoom >= 0.7;
    const slotsLayer = container.querySelector<HTMLElement>(
      '[data-testid="home-stage-slots"]',
    );
    const catsLayer = container.querySelector<HTMLElement>(
      '[data-testid="home-stage-cats"]',
    );
    for (const layer of [slotsLayer, catsLayer]) {
      if (!layer) continue;
      layer.classList.toggle('is-zoom-hidden', !overlaysVisible);
      layer.querySelectorAll<HTMLElement>('button').forEach((btn) => {
        btn.style.pointerEvents = overlaysVisible ? 'auto' : 'none';
        btn.style.visibility = overlaysVisible ? 'visible' : 'hidden';
        btn.style.opacity = overlaysVisible ? '1' : '0';
      });
    }

    const blurEl = container.querySelector<HTMLElement>(
      '[data-testid="home-edge-blur-overlay"]',
    );
    if (blurEl) {
      const activeBlur = cameraZoom >= 0.92 ? 0 : Math.max(0, Math.min(1, blurStrength));
      blurEl.style.setProperty('--edge-blur-strength', activeBlur.toFixed(3));
      blurEl.style.opacity = activeBlur <= 0.005 ? '0' : '1';
    }

    const slider = container.querySelector<HTMLInputElement>(
      '[data-testid="home-zoom-slider"]',
    );
    if (slider) {
      const targetVal = String(Math.round(cameraZoom * 100));
      if (slider.value !== targetVal) slider.value = targetVal;
    }

    const returnMapBtn = container.querySelector<HTMLButtonElement>(
      '[data-testid="home-return-map-btn"]',
    );
    if (returnMapBtn) {
      returnMapBtn.classList.toggle('is-visible', cameraZoom < 0.7);
    }

    const arcadeFab = container.querySelector<HTMLButtonElement>(
      '[data-testid="home-open-arcade-btn"]',
    );
    if (arcadeFab) {
      arcadeFab.classList.toggle('is-zoom-hidden', !overlaysVisible);
      arcadeFab.style.pointerEvents = overlaysVisible ? 'auto' : 'none';
      arcadeFab.style.visibility = overlaysVisible ? 'visible' : 'hidden';
      arcadeFab.style.opacity = overlaysVisible ? '1' : '0';
    }
  }

  public applyProjectedOverlays(
    container: HTMLElement,
    overlays: CatHomeProjectedOverlays,
  ): void {
    for (const slot of ROOM_SLOTS) {
      const ov = overlays.slots[slot.id];
      if (!ov) continue;
      const el = container.querySelector<HTMLElement>(
        `[data-testid="home-slot-${slot.id}"]`,
      );
      if (!el) continue;
      const nextLeft =
        ov.leftPx > 0 ? `${ov.leftPx.toFixed(1)}px` : `${ov.leftPct.toFixed(2)}%`;
      const nextTop =
        ov.topPx > 0 ? `${ov.topPx.toFixed(1)}px` : `${ov.topPct.toFixed(2)}%`;
      if (el.style.left !== nextLeft) el.style.left = nextLeft;
      if (el.style.top !== nextTop) el.style.top = nextTop;
    }

    for (const [catId, ov] of Object.entries(overlays.cats)) {
      const el = container.querySelector<HTMLElement>(
        `[data-testid="home-room-cat-${catId}"]`,
      );
      if (!el) continue;
      const nextLeft =
        ov.leftPx > 0 ? `${ov.leftPx.toFixed(1)}px` : `${ov.leftPct.toFixed(2)}%`;
      const nextTop =
        ov.topPx > 0 ? `${ov.topPx.toFixed(1)}px` : `${ov.topPct.toFixed(2)}%`;
      if (el.style.left !== nextLeft) el.style.left = nextLeft;
      if (el.style.top !== nextTop) el.style.top = nextTop;
    }
  }
}
