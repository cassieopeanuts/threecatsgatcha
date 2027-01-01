import { getLevelById, LEVELS } from '../core/levels.ts';
import type { GameSnapshot } from '../core/types.ts';
import { t } from '../i18n/index.ts';
import { icon } from './icons.ts';

export interface PlayMenuDrawerActions {
  onClose: () => void;
  onSelectLevel: (levelId: number) => void;
  onHint: () => void;
  onShuffle: () => void;
  onRestart: () => void;
  onOpenHelp: () => void;
  onToggleSound: () => void;
  onToggleLocale: () => void;
  onGoToHome: () => void;
  onGoToGacha: () => void;
  onOpenMap?: () => void;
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

function formatBonusChips(state: GameSnapshot): string[] {
  const { locale, homeBonuses } = state;
  const chips: string[] = [];
  if (homeBonuses.extraMoves > 0) {
    chips.push(t(locale, 'home.bonusMoves', { count: homeBonuses.extraMoves }));
  }
  if (homeBonuses.scoreMultiplierPct > 0) {
    chips.push(
      t(locale, 'home.bonusScore', { pct: homeBonuses.scoreMultiplierPct }),
    );
  }
  if (homeBonuses.coinBonusPct > 0) {
    chips.push(t(locale, 'home.bonusCoins', { pct: homeBonuses.coinBonusPct }));
  }
  if (homeBonuses.startingCharge > 0) {
    chips.push(
      t(locale, 'home.bonusCharge', { count: homeBonuses.startingCharge }),
    );
  }
  if (homeBonuses.gachaDiscountPct > 0) {
    chips.push(
      t(locale, 'home.bonusDiscount', { pct: homeBonuses.gachaDiscountPct }),
    );
  }
  return chips;
}

export function renderPlayMenuDrawer(
  container: HTMLElement,
  open: boolean,
  state: GameSnapshot,
  isMuted: boolean,
  actions: PlayMenuDrawerActions,
): void {
  if (!open || state.activeTab !== 'play') {
    container.innerHTML = '';
    return;
  }

  const { locale, homeBonuses } = state;
  const currentLevelDef = getLevelById(state.level.levelId);
  const isPlaying = state.level.status === 'playing';

  const currentBiome = Math.max(
    1,
    Math.min(6, currentLevelDef.chapter ?? Math.ceil(currentLevelDef.id / 10)),
  );
  const bossLevelId = currentBiome * 10;
  const canFightCurrentBoss =
    Boolean(actions.unlockBiomesOverride) ||
    state.clearedLevelIds.includes(bossLevelId) ||
    state.highestUnlockedLevel > bossLevelId ||
    Boolean(state.biomeBossCleared?.[currentBiome]);

  const mapAndBossHtml =
    actions.onOpenMap || (canFightCurrentBoss && actions.onChallengeBoss)
      ? `
        <div class="play-menu-utility-row">
          ${
            actions.onOpenMap
              ? `<button type="button" class="play-menu-util-btn" data-testid="menu-map-btn">
                  🗺 ${escapeHtml(t(locale, 'menu.openMap'))}
                </button>`
              : ''
          }
          ${
            canFightCurrentBoss && actions.onChallengeBoss
              ? `<button type="button" class="play-menu-util-btn play-menu-boss-btn" data-testid="menu-boss-btn">
                  👑 ${escapeHtml(t(locale, 'menu.challengeBoss', { biome: currentBiome }))}
                </button>`
              : ''
          }
        </div>
      `
      : '';

  const levelOptionsHtml = LEVELS.map((lvl) => {
    const reqBiome = Math.floor((lvl.id - 1) / 10);
    const biomeOpen =
      reqBiome === 0 ||
      Boolean(actions.unlockBiomesOverride) ||
      Boolean(state.biomeBossCleared?.[reqBiome]);
    const isUnlocked =
      Boolean(actions.unlockBiomesOverride) ||
      (biomeOpen && lvl.id <= state.highestUnlockedLevel);
    const isCleared = state.clearedLevelIds.includes(lvl.id);
    const isSelected = lvl.id === state.level.levelId;
    const baseLabel = t(locale, 'hud.level', { level: lvl.id });
    const nameLabel = t(locale, lvl.nameKey);
    const suffix = !isUnlocked
      ? ` (${t(locale, 'hud.levelLocked')})`
      : isCleared
        ? ' ✓'
        : '';

    return `<option value="${lvl.id}" ${isSelected ? 'selected' : ''} ${
      isUnlocked ? '' : 'disabled'
    }>${escapeHtml(`${baseLabel} — ${nameLabel}${suffix}`)}</option>`;
  }).join('');

  const bonusChips = formatBonusChips(state);
  const hasActiveHomeBonus = bonusChips.length > 0;

  const homeBonusCardHtml = hasActiveHomeBonus
    ? `
      <button
        type="button"
        class="play-menu-home-card is-active"
        data-testid="home-bonus-badge"
      >
        <div class="play-menu-home-head">
          <span class="play-menu-home-title">${icon('navHome', 18)} ${escapeHtml(
            t(locale, 'hud.homeBonus', { score: homeBonuses.scoreMultiplierPct }),
          )}</span>
          <span class="play-menu-home-link">${escapeHtml(t(locale, 'menu.visitHome'))}</span>
        </div>
        <div class="play-menu-home-chips">
          ${bonusChips
            .map((chip) => `<span class="play-menu-bonus-chip">${escapeHtml(chip)}</span>`)
            .join('')}
        </div>
      </button>
    `
    : `
      <button
        type="button"
        class="play-menu-home-card"
        data-testid="play-menu-home-link"
      >
        <div class="play-menu-home-head">
          <span class="play-menu-home-title">${icon('navHome', 18)} ${escapeHtml(
            t(locale, 'menu.homeBonusesNone'),
          )}</span>
          <span class="play-menu-home-link">${escapeHtml(t(locale, 'menu.visitHome'))}</span>
        </div>
      </button>
    `;

  container.innerHTML = `
    <div class="play-menu-backdrop" data-testid="play-menu-backdrop">
      <div
        class="play-menu-drawer cozy-wood-frame"
        data-testid="play-menu-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="${escapeHtml(t(locale, 'menu.title'))}"
      >
        <div class="play-menu-header">
          <div class="play-menu-title-wrap">
            ${icon('paw', 18)}
            <h2 class="play-menu-title">${escapeHtml(t(locale, 'menu.title'))}</h2>
          </div>
          <button
            type="button"
            class="play-menu-close-btn"
            data-testid="play-menu-close-btn"
            aria-label="${escapeHtml(t(locale, 'menu.close'))}"
          >
            ${icon('close', 18)}
          </button>
        </div>

        <div class="play-menu-section">
          <label class="play-menu-field-label" for="play-menu-level-select">
            <span>${escapeHtml(t(locale, 'menu.levelLabel'))}</span>
            <span class="play-menu-level-sub">${escapeHtml(
              t(locale, currentLevelDef.nameKey),
            )}</span>
          </label>
          <select
            id="play-menu-level-select"
            class="play-menu-level-select"
            data-testid="level-select"
            aria-label="${escapeHtml(t(locale, 'hud.levelSelect'))}"
          >
            ${levelOptionsHtml}
          </select>
        </div>

        <div class="play-menu-actions-grid">
          <button
            type="button"
            class="play-menu-action-btn"
            data-testid="hint-btn"
            ${isPlaying ? '' : 'disabled'}
          >
            ${icon('hint', 18)}
            <span>${escapeHtml(t(locale, 'hud.hint'))}</span>
          </button>
          <button
            type="button"
            class="play-menu-action-btn"
            data-testid="shuffle-btn"
            ${isPlaying ? '' : 'disabled'}
          >
            ${icon('shuffle', 18)}
            <span>${escapeHtml(t(locale, 'hud.shuffle'))}</span>
          </button>
          <button
            type="button"
            class="play-menu-action-btn"
            data-testid="restart-btn"
          >
            ${icon('restart', 18)}
            <span>${escapeHtml(t(locale, 'hud.restart'))}</span>
          </button>
          <button
            type="button"
            class="play-menu-action-btn"
            data-testid="help-btn"
          >
            ${icon('help', 18)}
            <span>${escapeHtml(t(locale, 'hud.help'))}</span>
          </button>
        </div>

        <div class="play-menu-utility-row">
          <button
            type="button"
            class="play-menu-util-btn ${isMuted ? 'is-muted' : 'is-on'}"
            data-testid="menu-sound-toggle"
          >
            ${icon(isMuted ? 'soundOff' : 'soundOn', 17)}
            <span>${escapeHtml(t(locale, isMuted ? 'hud.soundOff' : 'hud.soundOn'))}</span>
          </button>
          <button
            type="button"
            class="play-menu-util-btn"
            data-testid="lang-toggle"
            aria-label="${escapeHtml(t(locale, 'lang.switch'))}"
          >
            ${icon('globe', 17)}
            <span class="lang-current">${escapeHtml(t(locale, 'lang.current'))}</span>
            <span class="lang-sep">/</span>
            <span class="lang-next">${escapeHtml(t(locale, 'lang.switch'))}</span>
          </button>
        </div>

        ${mapAndBossHtml}

        <div class="play-menu-currency-row">
          <button
            type="button"
            class="play-menu-currency-btn play-menu-currency-btn--coins"
            data-testid="menu-coins"
          >
            ${icon('fish', 18)}
            <span class="play-menu-currency-label">${escapeHtml(t(locale, 'hud.coins'))}</span>
            <strong class="play-menu-currency-val">${state.coins}</strong>
          </button>
          <button
            type="button"
            class="play-menu-currency-btn play-menu-currency-btn--spins"
            data-testid="menu-spins"
          >
            ${icon('star', 18)}
            <span class="play-menu-currency-label">${escapeHtml(t(locale, 'hud.spins'))}</span>
            <strong class="play-menu-currency-val">${state.spins}</strong>
          </button>
        </div>

        ${homeBonusCardHtml}
      </div>
    </div>
  `;

  const backdrop = container.querySelector<HTMLElement>(
    '[data-testid="play-menu-backdrop"]',
  );
  backdrop?.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      actions.onClose();
    }
  });

  container
    .querySelector<HTMLButtonElement>('[data-testid="play-menu-close-btn"]')
    ?.addEventListener('click', actions.onClose);

  const selectEl = container.querySelector<HTMLSelectElement>(
    '[data-testid="level-select"]',
  );
  selectEl?.addEventListener('change', () => {
    const levelId = Number(selectEl.value);
    if (Number.isFinite(levelId)) {
      actions.onSelectLevel(levelId);
      actions.onClose();
    }
  });

  container
    .querySelector<HTMLButtonElement>('[data-testid="hint-btn"]')
    ?.addEventListener('click', () => {
      actions.onClose();
      actions.onHint();
    });

  container
    .querySelector<HTMLButtonElement>('[data-testid="shuffle-btn"]')
    ?.addEventListener('click', () => {
      actions.onClose();
      actions.onShuffle();
    });

  container
    .querySelector<HTMLButtonElement>('[data-testid="restart-btn"]')
    ?.addEventListener('click', () => {
      actions.onClose();
      actions.onRestart();
    });

  container
    .querySelector<HTMLButtonElement>('[data-testid="help-btn"]')
    ?.addEventListener('click', () => {
      actions.onClose();
      actions.onOpenHelp();
    });

  container
    .querySelector<HTMLButtonElement>('[data-testid="menu-sound-toggle"]')
    ?.addEventListener('click', actions.onToggleSound);

  container
    .querySelector<HTMLButtonElement>('[data-testid="lang-toggle"]')
    ?.addEventListener('click', actions.onToggleLocale);

  container
    .querySelector<HTMLButtonElement>('[data-testid="menu-map-btn"]')
    ?.addEventListener('click', () => {
      actions.onClose();
      actions.onOpenMap?.();
    });

  container
    .querySelector<HTMLButtonElement>('[data-testid="menu-boss-btn"]')
    ?.addEventListener('click', () => {
      actions.onClose();
      actions.onChallengeBoss?.(currentBiome);
    });

  container
    .querySelector<HTMLButtonElement>('[data-testid="menu-coins"]')
    ?.addEventListener('click', () => {
      actions.onClose();
      actions.onGoToHome();
    });

  container
    .querySelector<HTMLButtonElement>('[data-testid="menu-spins"]')
    ?.addEventListener('click', () => {
      actions.onClose();
      actions.onGoToGacha();
    });

  container
    .querySelector<HTMLButtonElement>(
      '[data-testid="home-bonus-badge"], [data-testid="play-menu-home-link"]',
    )
    ?.addEventListener('click', () => {
      actions.onClose();
      actions.onGoToHome();
    });
}
