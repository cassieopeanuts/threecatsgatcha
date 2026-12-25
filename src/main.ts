import { SimulatedYandexAdsAdapter } from './ads/simulatedYandexAdapter.ts';
import { CHAR_ASSET_URLS, PAW_ASSET_URLS } from './assets/catAssets.ts';
import { GAME_CONFIG } from './config.ts';
import { findValidMoves } from './core/board.ts';
import { createRng } from './core/rng.ts';
import type { CellCoord, GameSnapshot, TileKind } from './core/types.ts';
import { t } from './i18n/index.ts';
import {
  BoardScene3D,
  type FlipStateSnapshot,
  type TileScreenRect,
  type WebGLMetrics,
} from './render3d/index.ts';
import { GameStore } from './state/gameState.ts';
import './styles.css';
import { createAdOverlayPresenter } from './ui/AdOverlayModal.ts';
import { renderCollectionView } from './ui/CollectionView.ts';
import { renderGachaView } from './ui/GachaView.ts';
import {
  renderAbilityDock,
  renderPlayHud,
  renderTopHeader,
} from './ui/HudView.ts';
import { renderLevelResultModal } from './ui/LevelResultModal.ts';

export interface GameDebugApi {
  getSnapshot(): GameSnapshot;
  getFirstValidMove(): [CellCoord, CellCoord] | null;
  getTileScreenRect(row: number, col: number): TileScreenRect | null;
  getFlipState(): FlipStateSnapshot;
  setFlipHold(holdAtPi: boolean): void;
  setFastMode(enabled: boolean): void;
  getWebGLMetrics(): WebGLMetrics;
  areTexturesReady(): boolean;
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

// Build persistent DOM skeleton once so #board-canvas-host and WebGL canvas are never destroyed.
appRoot.innerHTML = `
  <div class="app-shell">
    <header id="top-header" class="top-header"></header>
    <main id="main-content" class="main-content">
      <section id="tab-play" class="tab-panel tab-play">
        <div id="play-hud" class="play-hud"></div>
        <div class="board-stage">
          <div id="board-canvas-host" class="board-canvas-host"></div>
        </div>
        <div id="ability-dock" class="ability-dock"></div>
      </section>
      <section id="tab-gacha" class="tab-panel tab-gacha is-hidden"></section>
      <section id="tab-collection" class="tab-panel tab-collection is-hidden"></section>
    </main>
    <nav id="bottom-nav" class="bottom-nav" aria-label="Navigation">
      <button type="button" class="nav-btn is-active" data-testid="nav-play" data-tab="play">
        <span class="nav-icon" aria-hidden="true">
          <img class="nav-icon-img" src="${PAW_ASSET_URLS.sun.front}" alt="" />
        </span>
        <span class="nav-label"></span>
      </button>
      <button type="button" class="nav-btn" data-testid="nav-gacha" data-tab="gacha">
        <span class="nav-icon" aria-hidden="true">
          <img class="nav-icon-img" src="${PAW_ASSET_URLS.plum.front}" alt="" />
        </span>
        <span class="nav-label"></span>
      </button>
      <button type="button" class="nav-btn" data-testid="nav-collection" data-tab="collection">
        <span class="nav-icon nav-icon--portrait" aria-hidden="true">
          <img class="nav-icon-img nav-icon-img--portrait" src="${CHAR_ASSET_URLS.mint}" alt="" />
        </span>
        <span class="nav-label"></span>
      </button>
    </nav>
    <div id="modal-root">
      <div id="level-result-root"></div>
      <div id="ad-modal-root"></div>
    </div>
    <div id="toast-root" class="toast-root" aria-live="polite"></div>
  </div>
`;

const topHeaderEl = appRoot.querySelector<HTMLElement>('#top-header')!;
const tabPlayEl = appRoot.querySelector<HTMLElement>('#tab-play')!;
const playHudEl = appRoot.querySelector<HTMLElement>('#play-hud')!;
const boardCanvasHostEl = appRoot.querySelector<HTMLElement>('#board-canvas-host')!;
const abilityDockEl = appRoot.querySelector<HTMLElement>('#ability-dock')!;
const tabGachaEl = appRoot.querySelector<HTMLElement>('#tab-gacha')!;
const tabCollectionEl = appRoot.querySelector<HTMLElement>('#tab-collection')!;
const bottomNavEl = appRoot.querySelector<HTMLElement>('#bottom-nav')!;
const levelResultRootEl = appRoot.querySelector<HTMLElement>('#level-result-root')!;
const adModalRootEl = appRoot.querySelector<HTMLElement>('#ad-modal-root')!;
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
const boardScene = new BoardScene3D({
  container: boardCanvasHostEl,
  rows: initialSnapshot.board.length || GAME_CONFIG.board.rows,
  cols: initialSnapshot.board[0]?.length || GAME_CONFIG.board.cols,
  onSwapAttempt: (a, b) => {
    if (store.getSnapshot().level.status !== 'playing') return;
    const result = store.attemptSwap(a, b);
    if (!result.valid) {
      boardScene.playInvalidSwap(a, b);
    }
  },
  onTapCell: (coord) => {
    const snap = store.getSnapshot();
    if (snap.level.status !== 'playing') return;
    const prev = snap.selected;
    const swapped = store.selectCell(coord);
    if (
      !swapped &&
      prev &&
      Math.abs(prev.row - coord.row) + Math.abs(prev.col - coord.col) === 1
    ) {
      boardScene.playInvalidSwap(prev, coord);
    }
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
let lastActiveTab: GameSnapshot['activeTab'] | null = null;
let previousLevelStatus: GameSnapshot['level']['status'] =
  initialSnapshot.level.status;
let previousClearedIds = [...initialSnapshot.clearedLevelIds];
let rewardGrantedThisWin = false;

function renderBottomNav(state: GameSnapshot): void {
  const labelMap: Record<GameSnapshot['activeTab'], string> = {
    play: t(state.locale, 'nav.play'),
    gacha: t(state.locale, 'nav.gacha'),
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

  // Track whether the current win awarded first-clear spins
  if (state.level.status === 'playing') {
    rewardGrantedThisWin = false;
  } else if (
    state.level.status === 'won' &&
    previousLevelStatus !== 'won'
  ) {
    rewardGrantedThisWin = !previousClearedIds.includes(state.level.levelId);
  }
  previousLevelStatus = state.level.status;
  previousClearedIds = [...state.clearedLevelIds];

  // Toggle tab visibility without destroying WebGL canvas
  const returningToPlay =
    state.activeTab === 'play' && lastActiveTab !== null && lastActiveTab !== 'play';
  lastActiveTab = state.activeTab;

  tabPlayEl.classList.toggle('is-hidden', state.activeTab !== 'play');
  tabGachaEl.classList.toggle('is-hidden', state.activeTab !== 'gacha');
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
  }

  boardScene.setSelected(state.selected);

  // Render UI sub-containers
  renderTopHeader(topHeaderEl, state, {
    onSelectLevel: (levelId) => store.startLevel(levelId),
    onToggleLocale: () => store.toggleLocale(),
    onGoToGacha: () => store.setActiveTab('gacha'),
  });

  renderPlayHud(playHudEl, state, {
    onShuffle: () => store.shuffleCurrentBoard(),
    onRestart: () => store.retryLevel(),
  });

  renderAbilityDock(abilityDockEl, state, {
    onActivateAbility: (catId) => {
      store.activateCatAbility(catId);
    },
    onOpenCollection: () => store.setActiveTab('collection'),
  });

  if (state.activeTab === 'gacha') {
    const prevScroll = tabGachaEl.scrollTop;
    renderGachaView(tabGachaEl, state, {
      onWatchAdForSpin: () => {
        void handleWatchAdForSpin();
      },
      onPull: (count) => {
        store.pull(count);
      },
    });
    tabGachaEl.scrollTop = prevScroll;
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
        store.upgradeCat(catId);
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
  );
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
  setFastMode: (enabled: boolean) => adAdapter.setFastMode(enabled),
  getWebGLMetrics: () => boardScene.getWebGLMetrics(),
  areTexturesReady: () => boardScene.areTexturesReady(),
};

export type { TileKind };
