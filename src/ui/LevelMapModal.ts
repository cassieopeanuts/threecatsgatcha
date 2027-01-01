import { ARCADE_STAR_UNLOCK_THRESHOLD } from '../arcade/catalog.ts';
import { getBiomeEncounter } from '../battle/catalog.ts';
import {
  CHAPTER_META,
  getLevelDisplayName,
  getTotalLevelStars,
  LEVELS,
} from '../core/levels.ts';
import type { GameSnapshot } from '../core/types.ts';
import { t } from '../i18n/index.ts';

export interface LevelMapActions {
  onSelectLevel: (levelId: number) => void;
  onChallengeBoss?: (biomeIndex: number) => void;
  onEnterHome?: () => void;
  onFocusBiome?: (biomeIndex: number) => void;
  onMountStage?: (hostEl: HTMLElement) => void;
  onUnmountStage?: () => void;
  onClose: () => void;
  unlockBiomesOverride?: boolean;
}

export interface LevelMapHandle {
  close: () => void;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function openLevelMapModal(
  container: HTMLElement,
  state: GameSnapshot,
  actions: LevelMapActions,
): LevelMapHandle {
  const { locale } = state;
  const levelStars = state.levelStars ?? {};
  const totalStars = getTotalLevelStars(levelStars);
  const consoleUnlocked =
    Boolean(state.ownedHomeItems['toy_ps1_console']) ||
    totalStars >= ARCADE_STAR_UNLOCK_THRESHOLD;
  const biomeBossCleared = state.biomeBossCleared ?? {};
  const unlockBiomes = Boolean(actions.unlockBiomesOverride);

  const isBiomeAccessible = (biomeIndex: number): boolean => {
    if (biomeIndex === 1 || unlockBiomes) return true;
    return Boolean(biomeBossCleared[biomeIndex - 1]);
  };

  const canFightBoss = (biomeIndex: number): boolean => {
    if (unlockBiomes) return true;
    if (!isBiomeAccessible(biomeIndex)) return false;
    const bossLevelId = biomeIndex * 10;
    return (
      state.clearedLevelIds.includes(bossLevelId) ||
      state.highestUnlockedLevel > bossLevelId ||
      Boolean(biomeBossCleared[biomeIndex])
    );
  };

  const currentChapter = Math.max(
    1,
    Math.min(6, Math.ceil(state.level.levelId / 10)),
  );
  let activeBiomeIndex = currentChapter;

  const chaptersHtml = CHAPTER_META.map((ch) => {
    const chLevels = LEVELS.filter((l) => l.id >= ch.startLevel && l.id <= ch.endLevel);
    const chTitle = locale === 'ru' ? ch.titleRu : ch.titleEn;
    const biomeOpen = isBiomeAccessible(ch.id);
    const bossCleared = Boolean(biomeBossCleared[ch.id]);
    const bossPlayable = canFightBoss(ch.id);
    const enc = getBiomeEncounter(ch.id);

    const nodesHtml = chLevels
      .map((lvl) => {
        const isUnlocked =
          unlockBiomes || (biomeOpen && lvl.id <= state.highestUnlockedLevel);
        const isCleared = state.clearedLevelIds.includes(lvl.id);
        const isCurrent = lvl.id === state.level.levelId;
        const stars = levelStars[lvl.id] ?? 0;
        const kindClass =
          lvl.badgeKind === 'boss'
            ? 'is-boss'
            : lvl.badgeKind === 'hard'
              ? 'is-hard'
              : '';
        const starStr =
          isCleared && stars > 0
            ? '★'.repeat(stars)
            : isCleared
              ? '★'
              : '';
        const displayName = getLevelDisplayName(lvl, locale, `Lv.${lvl.id}`);

        return `
          <button
            type="button"
            class="map-compact-node ${kindClass} ${isCurrent ? 'is-current' : ''} ${isCleared ? 'is-cleared' : ''} ${isUnlocked ? 'is-unlocked' : 'is-locked'}"
            data-testid="map-level-${lvl.id}"
            title="${escapeHtml(displayName)}"
            ${isUnlocked ? '' : 'disabled'}
          >
            <span class="map-node-num">${isUnlocked ? lvl.id : '🔒'}</span>
            ${starStr ? `<span class="map-compact-stars">${starStr}</span>` : ''}
          </button>
        `;
      })
      .join('');

    const bossBtnLabel = bossCleared
      ? t(locale, 'map.bossDefeated', { biome: ch.id })
      : bossPlayable
        ? t(locale, 'map.bossChallenge', { biome: ch.id })
        : t(locale, 'map.bossLocked', { level: ch.endLevel });

    return `
      <section class="map-chapter-card map-chapter-card--compact" style="--ch-accent: ${ch.accentHex}; --ch-bg: ${ch.bgHex};" data-biome-section="${ch.id}">
        <div class="map-chapter-banner">
          <span class="map-chapter-num">${ch.startLevel}–${ch.endLevel}</span>
          <span class="map-chapter-name">${escapeHtml(chTitle)}</span>
          <button
            type="button"
            class="map-boss-inline-btn ${bossCleared ? 'is-cleared' : ''}"
            data-testid="map-boss-btn-${ch.id}"
            title="${escapeHtml(locale === 'ru' ? enc.titleRu : enc.titleEn)}"
            ${bossPlayable ? '' : 'disabled'}
          >${escapeHtml(bossBtnLabel)}</button>
        </div>
        <div class="map-compact-grid">
          ${nodesHtml}
        </div>
      </section>
    `;
  }).join('');

  const starPct = Math.min(100, Math.round((totalStars / ARCADE_STAR_UNLOCK_THRESHOLD) * 100));

  const chapterPillsHtml = CHAPTER_META.map(
    (ch) => `
      <button
        type="button"
        class="map-ch-pill ${ch.id === activeBiomeIndex ? 'is-active' : ''}"
        style="--ch-accent: ${ch.accentHex};"
        data-testid="map-biome-pill-${ch.id}"
        data-biome-jump="${ch.id}"
      >${ch.startLevel}–${ch.endLevel}</button>
    `,
  ).join('');

  const activeBossReady = canFightBoss(activeBiomeIndex);
  const activeBossCleared = Boolean(biomeBossCleared[activeBiomeIndex]);

  container.innerHTML = `
    <div class="modal-backdrop map-modal-backdrop" data-testid="level-map-modal">
      <div class="map-shell-card map-shell-card--3d" role="dialog" aria-modal="true" aria-label="${escapeHtml(t(locale, 'map.title'))}">
        <div class="arcade-head">
          <div>
            <h2 class="arcade-title">${escapeHtml(t(locale, 'map.title'))}</h2>
            <div class="arcade-sub">
              ${escapeHtml(
                consoleUnlocked
                  ? t(locale, 'map.consoleReady')
                  : t(locale, 'map.consoleGoal', { stars: totalStars }),
              )}
            </div>
          </div>
          <span class="home-comfort-pill">${escapeHtml(t(locale, 'map.starsTotal', { stars: totalStars }))}</span>
          <button type="button" class="play-menu-close-btn" data-testid="map-close-btn" aria-label="${escapeHtml(t(locale, 'map.close'))}">✕</button>
        </div>

        <div class="map-console-progress">
          <div class="map-console-fill" style="width: ${starPct}%"></div>
        </div>

        <div class="map-3d-stage-wrap">
          <div id="map-3d-stage-host" class="map-3d-stage-host" data-testid="map-3d-stage-host"></div>
          <div class="home-edge-blur-overlay map-edge-blur-overlay" data-testid="map-edge-blur-overlay" aria-hidden="true"></div>
          <div class="map-3d-stage-overlay-bar">
            <button
              type="button"
              class="map-enter-home-btn"
              data-testid="map-enter-home-btn"
            >🏠 ${escapeHtml(t(locale, 'map.enterHouse'))}</button>
            <button
              type="button"
              class="map-active-boss-btn ${activeBossCleared ? 'is-cleared' : ''}"
              data-testid="map-active-boss-btn"
              ${activeBossReady ? '' : 'disabled'}
            >👑 ${escapeHtml(
              activeBossCleared
                ? t(locale, 'map.bossDefeated', { biome: activeBiomeIndex })
                : activeBossReady
                  ? t(locale, 'map.bossChallenge', { biome: activeBiomeIndex })
                  : t(locale, 'map.bossLocked', { level: activeBiomeIndex * 10 }),
            )}</button>
          </div>
        </div>

        <div class="map-tap-hint">${escapeHtml(t(locale, 'map.tapHint'))}</div>

        <div class="map-ch-pill-strip">
          ${chapterPillsHtml}
        </div>

        <div class="map-scroll-body">
          ${chaptersHtml}
        </div>
      </div>
    </div>
  `;

  let closed = false;
  const close = (notifyClose = true) => {
    if (closed) return;
    closed = true;
    actions.onUnmountStage?.();
    container.innerHTML = '';
    if (notifyClose) {
      actions.onClose();
    }
  };

  const stageHost = container.querySelector<HTMLElement>('#map-3d-stage-host');
  if (stageHost) {
    actions.onMountStage?.(stageHost);
  }

  const updateActiveBiomeUi = (biomeIdx: number) => {
    activeBiomeIndex = biomeIdx;
    container.querySelectorAll<HTMLButtonElement>('[data-biome-jump]').forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.biomeJump) === biomeIdx);
    });
    const bossBtn = container.querySelector<HTMLButtonElement>('[data-testid="map-active-boss-btn"]');
    if (bossBtn) {
      const ready = canFightBoss(biomeIdx);
      const cleared = Boolean(biomeBossCleared[biomeIdx]);
      bossBtn.disabled = !ready;
      bossBtn.classList.toggle('is-cleared', cleared);
      bossBtn.textContent = `👑 ${
        cleared
          ? t(locale, 'map.bossDefeated', { biome: biomeIdx })
          : ready
            ? t(locale, 'map.bossChallenge', { biome: biomeIdx })
            : t(locale, 'map.bossLocked', { level: biomeIdx * 10 })
      }`;
    }
  };

  container.querySelector('[data-testid="map-close-btn"]')?.addEventListener('click', () => close(true));
  container.querySelector('.map-modal-backdrop')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) close(true);
  });

  container.querySelector('[data-testid="map-enter-home-btn"]')?.addEventListener('click', () => {
    close(false);
    actions.onEnterHome?.();
  });

  container.querySelector('[data-testid="map-active-boss-btn"]')?.addEventListener('click', () => {
    if (!canFightBoss(activeBiomeIndex)) return;
    const targetBiome = activeBiomeIndex;
    close(false);
    actions.onChallengeBoss?.(targetBiome);
  });

  for (const ch of CHAPTER_META) {
    container.querySelector(`[data-testid="map-boss-btn-${ch.id}"]`)?.addEventListener('click', () => {
      if (!canFightBoss(ch.id)) return;
      close(false);
      actions.onChallengeBoss?.(ch.id);
    });
  }

  for (const lvl of LEVELS) {
    const biomeOpen = isBiomeAccessible(lvl.chapter ?? Math.ceil(lvl.id / 10));
    const isUnlocked = unlockBiomes || (biomeOpen && lvl.id <= state.highestUnlockedLevel);
    if (!isUnlocked) continue;
    container.querySelector(`[data-testid="map-level-${lvl.id}"]`)?.addEventListener('click', () => {
      close(false);
      actions.onSelectLevel(lvl.id);
    });
  }

  container.querySelectorAll<HTMLButtonElement>('[data-biome-jump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const biomeIdx = Number(btn.dataset.biomeJump);
      if (!Number.isFinite(biomeIdx)) return;
      updateActiveBiomeUi(biomeIdx);
      actions.onFocusBiome?.(biomeIdx);
      container
        .querySelector(`[data-biome-section="${biomeIdx}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  window.setTimeout(() => {
    if (closed) return;
    container
      .querySelector(`[data-testid="map-level-${state.level.levelId}"]`)
      ?.scrollIntoView({ block: 'center' });
  }, 40);

  return { close };
}
