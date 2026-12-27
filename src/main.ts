import { SimulatedYandexAdsAdapter } from './ads/simulatedYandexAdapter.ts';
import { getCatAssets } from './assets/catAssets.ts';
import { UI_ART_URLS } from './assets/uiAssets.ts';
import { sfx } from './audio/sfx.ts';
import { GAME_CONFIG } from './config.ts';
import { findValidMoves } from './core/board.ts';
import { createRng } from './core/rng.ts';
import type { CellCoord, GameSnapshot, TileKind } from './core/types.ts';
import { CAT_BY_ID } from './gacha/catalog.ts';
import { t, type TranslationKey } from './i18n/index.ts';
import {
  BoardScene3D,
  type FlipStateSnapshot,
  type TileScreenRect,
  type WebGLMetrics,
} from './render3d/index.ts';
import { GameStore } from './state/gameState.ts';
import './styles.css';
import { createAdOverlayPresenter } from './ui/AdOverlayModal.ts';
import { renderCatDetailModal } from './ui/CatDetailModal.ts';
import { CatHomeViewController } from './ui/CatHomeView.ts';
import { renderCollectionView } from './ui/CollectionView.ts';
import {
  type GachaDisplayMode,
  renderGachaView,
} from './ui/GachaView.ts';
import { renderHelpModal } from './ui/HelpModal.ts';
import {
  renderAbilityDock,
  renderPlayHud,
  renderTopHeader,
} from './ui/HudView.ts';
import { icon } from './ui/icons.ts';
import { renderLevelResultModal } from './ui/LevelResultModal.ts';
import {
  type RouletteDebugState,
  RouletteWheel,
} from './ui/RouletteWheel.ts';

export interface GameDebugApi {
  getSnapshot(): GameSnapshot;
  getFirstValidMove(): [CellCoord, CellCoord] | null;
  getTileScreenRect(row: number, col: number): TileScreenRect | null;
  getFlipState(): FlipStateSnapshot;
  setFlipHold(holdAtPi: boolean): void;
  setFastMode(enabled: boolean): void;
  getWebGLMetrics(): WebGLMetrics;
  areTexturesReady(): boolean;
  getBackSwatchRgbs(): Record<TileKind, [number, number, number]>;
  getRouletteState(): RouletteDebugState;
}

declare global {
  interface Window {
    __GAME_DEBUG__?: GameDebugApi;
  }
}

const appRoot = document.querySelector<HTMLDivElement>('#app');
if (!appRoot) {
  throw new Error('Missing #app root element');
}

const urlParams = new URLSearchParams(window.location.search);
const seedParam = urlParams.get('seed');
const parsedSeed =
  seedParam !== null && seedParam.trim() !== '' ? Number(seedParam) : NaN;
const hasValidSeed = Number.isFinite(parsedSeed);
const isFresh = urlParams.get('fresh') === '1';
const isFastMode = urlParams.get('fast') === '1';

const store = new GameStore({
  rng: hasValidSeed ? createRng(Math.trunc(parsedSeed)) : undefined,
  skipStorage: hasValidSeed || isFresh,
});

// Build persistent DOM skeleton once so #board-canvas-host and #roulette-wheel-host are never destroyed.
appRoot.innerHTML = `
  <div class="app-shell">
    <header id="top-header" class="top-header"></header>
    <main id="main-content" class="main-content">
      <section id="tab-play" class="tab-panel tab-play" style="--play-attic-bg: url('${UI_ART_URLS.playAtticBg}')">
        <div id="play-hud" class="play-hud"></div>
        <div class="board-stage">
          <div id="attic-motes-layer" class="ambient-motes-layer" aria-hidden="true">
            <span class="mote m1"></span><span class="mote m2"></span><span class="mote m3"></span><span class="mote m4"></span>
            <span class="mote m5"></span><span class="mote m6"></span><span class="mote m7"></span><span class="mote m8"></span>
          </div>
          <div id="companion-cats-layer" class="companion-cats-layer" aria-hidden="true"></div>
          <div id="board-canvas-host" class="board-canvas-host"></div>
          <div id="energy-trails-layer" class="energy-trails-layer" aria-hidden="true"></div>
        </div>
        <div id="ability-dock" class="ability-dock"></div>
      </section>
      <section id="tab-gacha" class="tab-panel tab-gacha is-hidden">
        <div class="tab-scroll-inner gacha-tab-inner">
          <div id="gacha-machine-host" class="gacha-machine-host"></div>
          <div id="roulette-wheel-host" class="roulette-wheel-host"></div>
          <div id="gacha-controls-host" class="gacha-controls-host"></div>
          <div id="gacha-results-host" class="gacha-results-host"></div>
        </div>
      </section>
      <section id="tab-home" class="tab-panel tab-home is-hidden"></section>
      <section id="tab-collection" class="tab-panel tab-collection is-hidden"></section>
    </main>
    <nav id="bottom-nav" class="bottom-nav" aria-label="Navigation">
      <button type="button" class="nav-btn is-active" data-testid="nav-play" data-tab="play">
        <span class="nav-icon" aria-hidden="true">${icon('navPlay', 30)}</span>
        <span class="nav-label"></span>
      </button>
      <button type="button" class="nav-btn" data-testid="nav-gacha" data-tab="gacha">
        <span class="nav-icon" aria-hidden="true">${icon('navGacha', 30)}</span>
        <span class="nav-label"></span>
      </button>
      <button type="button" class="nav-btn" data-testid="nav-home" data-tab="home">
        <span class="nav-icon" aria-hidden="true">${icon('navHome', 30)}</span>
        <span class="nav-label"></span>
      </button>
      <button type="button" class="nav-btn" data-testid="nav-collection" data-tab="collection">
        <span class="nav-icon" aria-hidden="true">${icon('navCollection', 30)}</span>
        <span class="nav-label"></span>
      </button>
    </nav>
    <div id="modal-root">
      <div id="level-result-root"></div>
      <div id="ad-modal-root"></div>
      <div id="cat-detail-root"></div>
      <div id="help-modal-root"></div>
    </div>
    <div id="toast-root" class="toast-root" aria-live="polite"></div>
  </div>
`;

const topHeaderEl = appRoot.querySelector<HTMLElement>('#top-header')!;
const tabPlayEl = appRoot.querySelector<HTMLElement>('#tab-play')!;
const playHudEl = appRoot.querySelector<HTMLElement>('#play-hud')!;
const companionCatsLayerEl = appRoot.querySelector<HTMLElement>('#companion-cats-layer')!;
const boardCanvasHostEl = appRoot.querySelector<HTMLElement>('#board-canvas-host')!;
const energyTrailsLayerEl = appRoot.querySelector<HTMLElement>('#energy-trails-layer')!;
const abilityDockEl = appRoot.querySelector<HTMLElement>('#ability-dock')!;
const tabGachaEl = appRoot.querySelector<HTMLElement>('#tab-gacha')!;
const gachaMachineHostEl = appRoot.querySelector<HTMLElement>('#gacha-machine-host')!;
const rouletteWheelHostEl = appRoot.querySelector<HTMLElement>('#roulette-wheel-host')!;
const gachaControlsHostEl = appRoot.querySelector<HTMLElement>('#gacha-controls-host')!;
const gachaResultsHostEl = appRoot.querySelector<HTMLElement>('#gacha-results-host')!;
const tabHomeEl = appRoot.querySelector<HTMLElement>('#tab-home')!;
const tabCollectionEl = appRoot.querySelector<HTMLElement>('#tab-collection')!;
const bottomNavEl = appRoot.querySelector<HTMLElement>('#bottom-nav')!;
const levelResultRootEl = appRoot.querySelector<HTMLElement>('#level-result-root')!;
const adModalRootEl = appRoot.querySelector<HTMLElement>('#ad-modal-root')!;
const catDetailRootEl = appRoot.querySelector<HTMLElement>('#cat-detail-root')!;
const helpModalRootEl = appRoot.querySelector<HTMLElement>('#help-modal-root')!;
const toastRootEl = appRoot.querySelector<HTMLElement>('#toast-root')!;

const adAdapter = new SimulatedYandexAdsAdapter({
  fastMode: isFastMode,
  presenter: createAdOverlayPresenter(
    adModalRootEl,
    () => store.getSnapshot().locale,
  ),
});

let toastTimerId: number | null = null;
function showToast(message: string): void {
  if (toastTimerId !== null) {
    window.clearTimeout(toastTimerId);
    toastTimerId = null;
  }
  toastRootEl.innerHTML = '';
  const banner = document.createElement('div');
  banner.className = 'toast-banner';
  banner.textContent = message;
  toastRootEl.appendChild(banner);
  toastTimerId = window.setTimeout(() => {
    toastRootEl.innerHTML = '';
    toastTimerId = null;
  }, 2600);
}

let isAdBusy = false;

async function handleWatchAdForSpin(): Promise<void> {
  if (isAdBusy) return;
  isAdBusy = true;
  try {
    const result = await store.watchAdForSpin(adAdapter);
    const locale = store.getSnapshot().locale;
    if (result.status === 'closed_early') {
      showToast(t(locale, 'ad.closedEarlyToast'));
    } else if (result.status === 'error' || result.status === 'unavailable') {
      showToast(t(locale, 'ad.errorToast'));
    }
  } finally {
    isAdBusy = false;
  }
}

async function handleWatchAdForExtraMoves(): Promise<void> {
  if (isAdBusy) return;
  isAdBusy = true;
  try {
    const result = await store.watchAdForExtraMoves(adAdapter);
    const locale = store.getSnapshot().locale;
    if (result.status === 'closed_early') {
      showToast(t(locale, 'ad.closedEarlyToast'));
    } else if (result.status === 'error' || result.status === 'unavailable') {
      showToast(t(locale, 'ad.errorToast'));
    }
  } finally {
    isAdBusy = false;
  }
}

const initialSnapshot = store.getSnapshot();
let idleHintTimerId: number | null = null;
const IDLE_HINT_DELAY_MS = 4500;

function clearIdleHintTimer(): void {
  if (idleHintTimerId !== null) {
    window.clearTimeout(idleHintTimerId);
    idleHintTimerId = null;
  }
}

function showBoardHint(): void {
  const snap = store.getSnapshot();
  if (snap.activeTab !== 'play' || snap.level.status !== 'playing') return;
  const moves = findValidMoves(snap.board, GAME_CONFIG.board.minMatch);
  if (moves.length > 0) {
    boardScene.setHintPair(moves[0]);
  }
}

function scheduleIdleHint(): void {
  clearIdleHintTimer();
  const snap = store.getSnapshot();
  if (snap.activeTab !== 'play' || snap.level.status !== 'playing') {
    return;
  }
  idleHintTimerId = window.setTimeout(() => {
    idleHintTimerId = null;
    showBoardHint();
  }, IDLE_HINT_DELAY_MS);
}

const boardScene = new BoardScene3D({
  container: boardCanvasHostEl,
  rows: initialSnapshot.board.length || GAME_CONFIG.board.rows,
  cols: initialSnapshot.board[0]?.length || GAME_CONFIG.board.cols,
  onSwapAttempt: (a, b) => {
    clearIdleHintTimer();
    if (store.getSnapshot().level.status !== 'playing') return;
    const result = store.attemptSwap(a, b);
    if (!result.valid) {
      sfx.playInvalidSwap();
      boardScene.playInvalidSwap(a, b);
    }
    scheduleIdleHint();
  },
  onTapCell: (coord) => {
    clearIdleHintTimer();
    const snap = store.getSnapshot();
    if (snap.level.status !== 'playing') return;
    const prev = snap.selected;
    const swapped = store.selectCell(coord);
    if (
      !swapped &&
      prev &&
      Math.abs(prev.row - coord.row) + Math.abs(prev.col - coord.col) === 1
    ) {
      sfx.playInvalidSwap();
      boardScene.playInvalidSwap(prev, coord);
    } else if (!swapped) {
      sfx.playTap();
    }
    scheduleIdleHint();
  },
  onAnimationIdle: () => {
    scheduleIdleHint();
  },
});

const catHomeController = new CatHomeViewController();
let openLoreCatId: string | null = null;
let isHelpOpen = false;
let petToastIndex = 0;
const PET_TOAST_KEYS: readonly TranslationKey[] = [
  'home.petToast.1',
  'home.petToast.2',
  'home.petToast.3',
  'home.petToast.4',
  'home.petToast.5',
  'home.petToast.6',
];

function renderOverlays(state: GameSnapshot): void {
  renderCatDetailModal(catDetailRootEl, openLoreCatId, state, {
    onClose: () => {
      openLoreCatId = null;
      renderOverlays(store.getSnapshot());
    },
    onFlipPaw: () => {
      sfx.playTap();
    },
  });

  renderHelpModal(helpModalRootEl, isHelpOpen, state.locale, sfx.isMuted(), {
    onClose: () => {
      isHelpOpen = false;
      renderOverlays(store.getSnapshot());
    },
    onToggleSound: () => {
      sfx.toggleMuted();
      renderOverlays(store.getSnapshot());
    },
  });
}

function buildHomeBonusToast(state: GameSnapshot): string {
  const { locale, homeBonuses } = state;
  const parts: string[] = [];
  if (homeBonuses.extraMoves > 0) {
    parts.push(t(locale, 'home.bonusMoves', { count: homeBonuses.extraMoves }));
  }
  if (homeBonuses.scoreMultiplierPct > 0) {
    parts.push(t(locale, 'home.bonusScore', { pct: homeBonuses.scoreMultiplierPct }));
  }
  if (homeBonuses.coinBonusPct > 0) {
    parts.push(t(locale, 'home.bonusCoins', { pct: homeBonuses.coinBonusPct }));
  }
  if (homeBonuses.startingCharge > 0) {
    parts.push(t(locale, 'home.bonusCharge', { count: homeBonuses.startingCharge }));
  }
  if (homeBonuses.gachaDiscountPct > 0) {
    parts.push(t(locale, 'home.bonusDiscount', { pct: homeBonuses.gachaDiscountPct }));
  }
  return t(locale, 'hud.homeBonusDetail', { summary: parts.join(' · ') });
}

let gachaDisplayMode: GachaDisplayMode = 'machine';
let isMachineAnimating = false;
let machineAnimTimerId: number | null = null;

let lastCompanionSignature = '';
let companionCheerTimerId: number | null = null;

function renderCompanionCats(state: GameSnapshot): void {
  const activeIds = state.equippedCatIds
    .filter((id) => Boolean(id && CAT_BY_ID.has(id) && state.collection[id]))
    .slice(0, 2);
  const sig = activeIds.join('|');
  if (sig === lastCompanionSignature) return;
  lastCompanionSignature = sig;

  if (activeIds.length === 0) {
    companionCatsLayerEl.innerHTML = '';
    return;
  }

  companionCatsLayerEl.innerHTML = activeIds
    .map((catId, idx) => {
      const cat = CAT_BY_ID.get(catId)!;
      const assets = getCatAssets(cat);
      const posClass =
        activeIds.length === 1
          ? 'companion-cat--center'
          : idx === 0
            ? 'companion-cat--left'
            : 'companion-cat--right';
      return `
        <div class="companion-cat ${posClass}" data-cat-id="${catId}">
          <span class="companion-cat-aura companion-cat-aura--${cat.element}"></span>
          <img class="companion-cat-img" src="${assets.characterUrl}" alt="" />
        </div>
      `;
    })
    .join('');
}

function cheerCompanionCats(): void {
  const cats = companionCatsLayerEl.querySelectorAll<HTMLElement>('.companion-cat');
  cats.forEach((el) => {
    el.classList.remove('is-cheering');
    void el.offsetWidth;
    el.classList.add('is-cheering');
  });
  if (companionCheerTimerId !== null) {
    window.clearTimeout(companionCheerTimerId);
  }
  companionCheerTimerId = window.setTimeout(() => {
    companionCheerTimerId = null;
    companionCatsLayerEl
      .querySelectorAll<HTMLElement>('.companion-cat')
      .forEach((el) => el.classList.remove('is-cheering'));
  }, 750);
}

function spawnMatchEnergyTrails(steps: NonNullable<GameSnapshot['lastSwapResult']>['steps']): void {
  const stageRect = energyTrailsLayerEl.getBoundingClientRect();
  if (stageRect.width <= 0 || stageRect.height <= 0) return;

  const companionNodes = companionCatsLayerEl.querySelectorAll<HTMLElement>('.companion-cat');
  const maxOrbs = 6;
  let emitted = 0;

  for (const step of steps) {
    for (const cleared of step.clearedTiles) {
      if (emitted >= maxOrbs) return;
      const cellRect = boardScene.getTileScreenRect(cleared.coord.row, cleared.coord.col);
      if (!cellRect) continue;

      let targetX = stageRect.width * 0.5;
      let targetY = 18;
      if (companionNodes.length > 0) {
        const chosen = companionNodes[emitted % companionNodes.length].getBoundingClientRect();
        targetX = chosen.left + chosen.width * 0.5 - stageRect.left;
        targetY = chosen.top + chosen.height * 0.55 - stageRect.top;
      }

      emitted++;

      const startX = cellRect.x + cellRect.width * 0.5 - stageRect.left;
      const startY = cellRect.y + cellRect.height * 0.5 - stageRect.top;
      const dx = targetX - startX;
      const dy = targetY - startY;

      const orb = document.createElement('span');
      orb.className = `energy-trail-orb energy-trail-orb--${cleared.tile.kind}`;
      orb.style.left = `${startX.toFixed(1)}px`;
      orb.style.top = `${startY.toFixed(1)}px`;
      orb.style.setProperty('--dx', `${dx.toFixed(1)}px`);
      orb.style.setProperty('--dy', `${dy.toFixed(1)}px`);
      orb.style.animationDelay = `${(emitted * 45).toFixed(0)}ms`;
      energyTrailsLayerEl.appendChild(orb);
      window.setTimeout(() => orb.remove(), 920);
    }
  }
}

function triggerGachaPull(count: 1 | 10): void {
  if (rouletteWheel.isSpinning() || isMachineAnimating) return;
  const cost =
    count === 1
      ? GAME_CONFIG.gacha.singlePullCostSpins
      : GAME_CONFIG.gacha.tenPullCostSpins;
  if (store.getSnapshot().spins < cost) return;

  if (gachaDisplayMode === 'machine') {
    isMachineAnimating = true;
    sfx.playRouletteTick();
    store.pull(count);
    // Immediately settle hidden wheel so state stays consistent if user switches mode
    rouletteWheel.settleImmediate();
    renderGachaSection(store.getSnapshot());
    if (machineAnimTimerId !== null) {
      window.clearTimeout(machineAnimTimerId);
    }
    machineAnimTimerId = window.setTimeout(() => {
      machineAnimTimerId = null;
      isMachineAnimating = false;
      const snap = store.getSnapshot();
      const topRarity = snap.lastPulls[0]?.rarity ?? 'common';
      sfx.playReveal(topRarity);
      renderGachaSection(snap);
    }, isFastMode ? 220 : 1100);
    return;
  }

  store.pull(count);
}

function renderGachaSection(state: GameSnapshot): void {
  const isBusy =
    gachaDisplayMode === 'wheel'
      ? rouletteWheel.isSpinning()
      : isMachineAnimating;
  rouletteWheelHostEl.classList.toggle('is-hidden', gachaDisplayMode !== 'wheel');

  renderGachaView(
    {
      controlsHost: gachaControlsHostEl,
      resultsHost: gachaResultsHostEl,
      machineHost: gachaMachineHostEl,
    },
    state,
    isBusy,
    {
      onWatchAdForSpin: () => {
        void handleWatchAdForSpin();
      },
      onBuySpinWithCoins: () => {
        store.buySpinWithCoins(1);
      },
      onPull: (count) => {
        triggerGachaPull(count);
      },
      onLeverPull: () => {
        triggerGachaPull(1);
      },
      onModeChange: (nextMode) => {
        if (nextMode === gachaDisplayMode) return;
        gachaDisplayMode = nextMode;
        if (nextMode === 'machine' && rouletteWheel.isSpinning()) {
          rouletteWheel.settleImmediate();
        }
        renderGachaSection(store.getSnapshot());
      },
      onGoToHome: () => {
        store.setActiveTab('home');
      },
    },
    gachaDisplayMode,
  );
}

const rouletteWheel = new RouletteWheel(rouletteWheelHostEl, {
  locale: initialSnapshot.locale,
  fastMode: isFastMode,
  onSliceTick: () => {
    sfx.playRouletteTick();
  },
  onSpinSettled: (spin) => {
    const landedRarity = spin.slices[spin.targetIndex]?.rarity ?? 'common';
    sfx.playReveal(landedRarity);
    renderGachaSection(store.getSnapshot());
  },
});

bottomNavEl
  .querySelectorAll<HTMLButtonElement>('[data-tab]')
  .forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab as GameSnapshot['activeTab'] | undefined;
      if (tab) {
        store.setActiveTab(tab);
      }
    });
  });

let lastBoardMutationSeq = -1;
let lastWheelSpinId = 0;
let lastActiveTab: GameSnapshot['activeTab'] | null = null;
let previousLevelStatus: GameSnapshot['level']['status'] =
  initialSnapshot.level.status;
let previousClearedIds = [...initialSnapshot.clearedLevelIds];
let previousCoins = initialSnapshot.coins;
let rewardGrantedThisWin = false;
let coinsEarnedThisWin = 0;

function renderBottomNav(state: GameSnapshot): void {
  const labelMap: Record<GameSnapshot['activeTab'], string> = {
    play: t(state.locale, 'nav.play'),
    gacha: t(state.locale, 'nav.gacha'),
    home: t(state.locale, 'nav.home'),
    collection: t(state.locale, 'nav.collection'),
  };

  bottomNavEl
    .querySelectorAll<HTMLButtonElement>('[data-tab]')
    .forEach((btn) => {
      const tab = btn.dataset.tab as GameSnapshot['activeTab'];
      const isActive = state.activeTab === tab;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-current', isActive ? 'page' : 'false');
      const labelEl = btn.querySelector<HTMLElement>('.nav-label');
      if (labelEl) {
        labelEl.textContent = labelMap[tab];
      }
    });
}

function render(state: GameSnapshot): void {
  // Keep document metadata synchronized with active locale
  if (document.documentElement.lang !== state.locale) {
    document.documentElement.lang = state.locale;
  }
  const localizedTitle = t(state.locale, 'app.documentTitle');
  if (document.title !== localizedTitle) {
    document.title = localizedTitle;
  }

  rouletteWheel.setLocale(state.locale);

  // Track whether the current win awarded first-clear spins & coins
  if (state.level.status === 'playing') {
    rewardGrantedThisWin = false;
    coinsEarnedThisWin = 0;
  } else if (
    state.level.status === 'won' &&
    previousLevelStatus !== 'won'
  ) {
    rewardGrantedThisWin = !previousClearedIds.includes(state.level.levelId);
    coinsEarnedThisWin = Math.max(0, state.coins - previousCoins);
    sfx.playLevelWin();
  } else if (
    state.level.status === 'lost' &&
    previousLevelStatus !== 'lost'
  ) {
    sfx.playLevelLose();
  }
  previousLevelStatus = state.level.status;
  previousClearedIds = [...state.clearedLevelIds];
  previousCoins = state.coins;

  // Settle any active roulette spin immediately when leaving tab-gacha
  const leavingGacha =
    lastActiveTab === 'gacha' && state.activeTab !== 'gacha';
  if (leavingGacha && rouletteWheel.isSpinning()) {
    rouletteWheel.settleImmediate();
  }

  // Trigger roulette spin when a new spinId arrives
  if (state.lastWheelSpin === null) {
    if (lastWheelSpinId !== 0) {
      lastWheelSpinId = 0;
      rouletteWheel.showIdle();
    }
  } else if (state.lastWheelSpin.spinId !== lastWheelSpinId) {
    lastWheelSpinId = state.lastWheelSpin.spinId;
    if (gachaDisplayMode === 'wheel') {
      rouletteWheel.spinTo(state.lastWheelSpin);
      if (state.activeTab !== 'gacha') {
        rouletteWheel.settleImmediate();
      }
    }
  }

  // Toggle tab visibility without destroying WebGL canvas or RouletteWheel
  const returningToPlay =
    state.activeTab === 'play' &&
    lastActiveTab !== null &&
    lastActiveTab !== 'play';
  lastActiveTab = state.activeTab;

  tabPlayEl.classList.toggle('is-hidden', state.activeTab !== 'play');
  tabGachaEl.classList.toggle('is-hidden', state.activeTab !== 'gacha');
  tabHomeEl.classList.toggle('is-hidden', state.activeTab !== 'home');
  tabCollectionEl.classList.toggle(
    'is-hidden',
    state.activeTab !== 'collection',
  );

  if (returningToPlay) {
    boardScene.resize();
    window.requestAnimationFrame(() => boardScene.resize());
  }

  // Single-run animation guard: syncGrid runs only once per board mutation
  if (state.boardMutationSeq !== lastBoardMutationSeq) {
    const isInitialMount = lastBoardMutationSeq === -1;
    lastBoardMutationSeq = state.boardMutationSeq;

    const steps =
      !isInitialMount &&
      state.lastSwapResult &&
      state.lastSwapResult.steps.length > 0
        ? state.lastSwapResult.steps
        : undefined;

    boardScene.syncGrid(state.board, steps);
    if (steps && steps.length > 0) {
      const totalCleared = steps.reduce((acc, s) => acc + s.clearedCount, 0);
      sfx.playMatch(steps.length, totalCleared);
      spawnMatchEnergyTrails(steps);
      cheerCompanionCats();
    }
    scheduleIdleHint();
  }

  boardScene.setSelected(state.selected);
  renderCompanionCats(state);

  // Render UI sub-containers
  renderTopHeader(topHeaderEl, state, {
    onSelectLevel: (levelId) => store.startLevel(levelId),
    onToggleLocale: () => store.toggleLocale(),
    onGoToGacha: () => store.setActiveTab('gacha'),
    onGoToHome: () => store.setActiveTab('home'),
  });

  renderPlayHud(playHudEl, state, {
    onShuffle: () => {
      sfx.playTap();
      store.shuffleCurrentBoard();
    },
    onRestart: () => {
      sfx.playTap();
      store.retryLevel();
    },
    onHint: () => {
      sfx.playTap();
      showBoardHint();
    },
    onOpenHelp: () => {
      sfx.playTap();
      isHelpOpen = true;
      renderOverlays(store.getSnapshot());
    },
    onShowHomeBonusInfo: () => {
      sfx.playTap();
      showToast(buildHomeBonusToast(store.getSnapshot()));
    },
  });

  renderAbilityDock(abilityDockEl, state, {
    onActivateAbility: (catId) => {
      if (store.activateCatAbility(catId)) {
        sfx.playSkill();
      }
    },
    onOpenCollection: () => store.setActiveTab('collection'),
  });

  if (state.activeTab === 'gacha') {
    const prevScroll = tabGachaEl.scrollTop;
    renderGachaSection(state);
    tabGachaEl.scrollTop = prevScroll;
  }

  if (state.activeTab === 'home') {
    const prevScroll = tabHomeEl.scrollTop;
    catHomeController.render(tabHomeEl, state, {
      onEquipHome: (homeId) => {
        if (store.equipHome(homeId)) sfx.playPlaceItem();
      },
      onPlaceItem: (slotId, itemId) => {
        if (store.placeHomeItem(slotId, itemId)) sfx.playPlaceItem();
      },
      onRemoveItem: (slotId) => {
        if (store.removeHomeItem(slotId)) sfx.playTap();
      },
      onMoveItem: (fromSlotId, toSlotId) => {
        if (store.moveHomeItem(fromSlotId, toSlotId)) sfx.playPlaceItem();
      },
      onSetResidentCats: (catIds) => {
        if (store.setResidentCats(catIds)) sfx.playTap();
      },
      onPetCat: () => {
        sfx.playPetCat();
        const key = PET_TOAST_KEYS[petToastIndex % PET_TOAST_KEYS.length];
        petToastIndex++;
        showToast(t(store.getSnapshot().locale, key));
      },
      onGoToGacha: () => store.setActiveTab('gacha'),
    });
    tabHomeEl.scrollTop = prevScroll;
  }

  if (state.activeTab === 'collection') {
    const prevScroll = tabCollectionEl.scrollTop;
    renderCollectionView(tabCollectionEl, state, {
      onEquipToggle: (catId, currentlyEquipped) => {
        if (currentlyEquipped) {
          store.unequipCat(catId);
        } else {
          store.equipCat(catId);
        }
      },
      onUpgrade: (catId) => {
        if (store.upgradeCat(catId)) sfx.playSkill();
      },
      onOpenLore: (catId) => {
        sfx.playTap();
        openLoreCatId = catId;
        renderOverlays(store.getSnapshot());
      },
    });
    tabCollectionEl.scrollTop = prevScroll;
  }

  renderBottomNav(state);

  renderLevelResultModal(
    levelResultRootEl,
    state,
    rewardGrantedThisWin,
    {
      onNextLevel: () => {
        store.acknowledgeUnlocks();
        store.nextLevel();
      },
      onRetryLevel: () => {
        store.acknowledgeUnlocks();
        store.retryLevel();
      },
      onWatchAdForMoves: () => {
        void handleWatchAdForExtraMoves();
      },
    },
    coinsEarnedThisWin,
  );

  renderOverlays(state);
}

store.subscribe(render);

window.__GAME_DEBUG__ = {
  getSnapshot: () => store.getSnapshot(),
  getFirstValidMove: () => {
    const snap = store.getSnapshot();
    const moves = findValidMoves(snap.board, GAME_CONFIG.board.minMatch);
    return moves[0] ?? null;
  },
  getTileScreenRect: (row: number, col: number) =>
    boardScene.getTileScreenRect(row, col),
  getFlipState: (): FlipStateSnapshot => boardScene.getFlipState(),
  setFlipHold: (holdAtPi: boolean) => boardScene.setFlipHold(holdAtPi),
  setFastMode: (enabled: boolean) => {
    adAdapter.setFastMode(enabled);
    rouletteWheel.setFastMode(enabled);
  },
  getWebGLMetrics: () => boardScene.getWebGLMetrics(),
  areTexturesReady: () => boardScene.areTexturesReady(),
  getBackSwatchRgbs: () => boardScene.getBackSwatchRgbs(),
  getRouletteState: () => rouletteWheel.getState(),
};

export type { TileKind };
