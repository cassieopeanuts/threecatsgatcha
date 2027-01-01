import { SimulatedYandexAdsAdapter } from './ads/simulatedYandexAdapter.ts';
import { GachaWheelScene3D } from './render3d/GachaWheelScene3D.ts';
import {
  musicManager,
  type MusicSlotId,
  type MusicStatus,
} from './audio/musicManager.ts';
import { sfx } from './audio/sfx.ts';
import { GAME_CONFIG } from './config.ts';
import { findValidMoves } from './core/board.ts';
import { getLevelById } from './core/levels.ts';
import { createRng } from './core/rng.ts';
import type {
  ActiveSkillKind,
  CellCoord,
  GameSnapshot,
  Rarity,
  TileKind,
} from './core/types.ts';
import { CAT_BY_ID } from './gacha/catalog.ts';
import { t, type TranslationKey } from './i18n/index.ts';
import {
  BattleScene3D,
  BoardScene3D,
  CatHomeScene3D,
  CollectionHero3D,
  DiscCarousel3D,
  GachaScene3D,
  getSharedSecondaryStage,
  gyroTilt,
  type CatHomeSceneMetrics,
  type CollectionHeroMetrics,
  type CompanionSkillCastOptions,
  type DiscCarouselMetrics,
  type FlipStateSnapshot,
  type GachaSceneMetrics,
  type SecondaryStageMetrics,
  type TileScreenRect,
  type WebGLMetrics,
} from './render3d/index.ts';
import { GameStore } from './state/gameState.ts';
import './styles.css';
import { createAdOverlayPresenter } from './ui/AdOverlayModal.ts';
import {
  getActiveDiscCarousel,
  openArcadeConsoleModal,
  unmountArcadeConsoleModal,
} from './ui/ArcadeConsoleModal.ts';
import {
  mountBattleView,
  unmountBattleView,
  type BattleViewHandle,
} from './ui/BattleView.ts';
import { renderCatDetailModal } from './ui/CatDetailModal.ts';
import {
  openLevelMapModal,
  type LevelMapHandle,
} from './ui/LevelMapModal.ts';
import { CatHomeViewController } from './ui/CatHomeView.ts';
import {
  getFeaturedHeroState,
  type FeaturedHeroState,
  renderCollectionView,
} from './ui/CollectionView.ts';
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
import { renderPlayMenuDrawer } from './ui/PlayMenuDrawer.ts';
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
  getSecondaryStageMetrics(): SecondaryStageMetrics;
  getHomeSceneMetrics(): CatHomeSceneMetrics;
  getGachaSceneMetrics(): GachaSceneMetrics;
  getCollectionSceneMetrics(): CollectionHeroMetrics;
  areTexturesReady(): boolean;
  getBackSwatchRgbs(): Record<TileKind, [number, number, number]>;
  getRouletteState(): RouletteDebugState;
  setSimulatedTilt(x: number | null, y: number | null): void;
  getTileCatIds(): string[];
  openMap(): void;
  openBattle(biomeIndex: number): void;
  setHomeZoom(zoom: number): void;
  getMusicStatus(): MusicStatus;
  getCarouselMetrics(): DiscCarouselMetrics | null;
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
const unlockArcadeFlag = urlParams.get('unlockArcade') === '1';
const unlockBiomesFlag = urlParams.get('unlockBiomes') === '1';
let fastMode = urlParams.get('fast') === '1';

const store = new GameStore({
  rng: hasValidSeed ? createRng(Math.trunc(parsedSeed)) : undefined,
  skipStorage: hasValidSeed || isFresh,
});
if (unlockArcadeFlag) {
  store.unlockArcadeDemo();
}

// Build persistent DOM skeleton once so #board-canvas-host and #roulette-wheel-host are never destroyed.
appRoot.innerHTML = `
  <div class="app-shell">
    <header id="top-header" class="top-header"></header>
    <main id="main-content" class="main-content">
      <section id="tab-play" class="tab-panel tab-play">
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
      <div id="play-menu-root"></div>
      <div id="level-result-root"></div>
      <div id="ad-modal-root"></div>
      <div id="cat-detail-root"></div>
      <div id="help-modal-root"></div>
      <div id="arcade-modal-root"></div>
      <div id="level-map-root"></div>
      <div id="battle-modal-root"></div>
    </div>
    <div id="toast-root" class="toast-root" aria-live="polite"></div>
  </div>
`;

const topHeaderEl = appRoot.querySelector<HTMLElement>('#top-header')!;
const tabPlayEl = appRoot.querySelector<HTMLElement>('#tab-play')!;
const playHudEl = appRoot.querySelector<HTMLElement>('#play-hud')!;
const companionCatsLayerEl = appRoot.querySelector<HTMLElement>('#companion-cats-layer')!;
const boardCanvasHostEl = appRoot.querySelector<HTMLElement>('#board-canvas-host')!;
const abilityDockEl = appRoot.querySelector<HTMLElement>('#ability-dock')!;
const tabGachaEl = appRoot.querySelector<HTMLElement>('#tab-gacha')!;
const gachaMachineHostEl = appRoot.querySelector<HTMLElement>('#gacha-machine-host')!;
const rouletteWheelHostEl = appRoot.querySelector<HTMLElement>('#roulette-wheel-host')!;
const gachaControlsHostEl = appRoot.querySelector<HTMLElement>('#gacha-controls-host')!;
const gachaResultsHostEl = appRoot.querySelector<HTMLElement>('#gacha-results-host')!;
const tabHomeEl = appRoot.querySelector<HTMLElement>('#tab-home')!;
const tabCollectionEl = appRoot.querySelector<HTMLElement>('#tab-collection')!;
const bottomNavEl = appRoot.querySelector<HTMLElement>('#bottom-nav')!;
const playMenuRootEl = appRoot.querySelector<HTMLElement>('#play-menu-root')!;
const levelResultRootEl = appRoot.querySelector<HTMLElement>('#level-result-root')!;
const adModalRootEl = appRoot.querySelector<HTMLElement>('#ad-modal-root')!;
const catDetailRootEl = appRoot.querySelector<HTMLElement>('#cat-detail-root')!;
const helpModalRootEl = appRoot.querySelector<HTMLElement>('#help-modal-root')!;
const arcadeModalRootEl = appRoot.querySelector<HTMLElement>('#arcade-modal-root')!;
const levelMapRootEl = appRoot.querySelector<HTMLElement>('#level-map-root')!;
const battleModalRootEl = appRoot.querySelector<HTMLElement>('#battle-modal-root')!;
const toastRootEl = appRoot.querySelector<HTMLElement>('#toast-root')!;

let activeMapHandle: LevelMapHandle | null = null;
let activeBattleHandle: BattleViewHandle | null = null;
let activeBattleBiome = 1;
let suppressMapRestore = false;

function playMusicSlotIfChanged(slot: MusicSlotId): void {
  const status = musicManager.getStatus();
  if (status.currentSlot === slot && status.isPlaying && !status.isPaused) {
    return;
  }
  void musicManager.playSlot(slot);
}

function syncMusicForActiveContext(): void {
  if (activeBattleHandle) {
    const slot = `battle_${Math.max(1, Math.min(6, activeBattleBiome))}` as MusicSlotId;
    playMusicSlotIfChanged(slot);
    return;
  }
  if (activeMapHandle) {
    playMusicSlotIfChanged('map');
    return;
  }
  const snap = store.getSnapshot();
  if (snap.activeTab === 'play') {
    const lvl = getLevelById(snap.level.levelId);
    const chapter = Math.max(1, Math.min(6, lvl.chapter ?? Math.ceil(lvl.id / 10)));
    playMusicSlotIfChanged(`biome_${chapter}` as MusicSlotId);
    return;
  }
  if (snap.activeTab === 'gacha') {
    playMusicSlotIfChanged('gacha');
    return;
  }
  playMusicSlotIfChanged('home');
}

function showArcadeConsole(): void {
  sfx.playTap();
  store.refreshArcadeWindow();
  stopHomeOverlaySync();
  openArcadeConsoleModal(
    arcadeModalRootEl,
    store.getSnapshot(),
    {
      onClose: () => {},
      onBeforeStartRun: (discId) => store.startArcadeRun(discId),
      onFinishGame: (discId, score, won) =>
        store.recordArcadeGameResult(discId, score, { won }),
      onGoToGacha: () => store.setActiveTab('gacha'),
      onModalClosed: () => {
        if (store.getSnapshot().activeTab === 'home') {
          mountHome3DStage();
        }
        syncMusicForActiveContext();
      },
    },
    { unlockedOverride: unlockArcadeFlag, stage: sharedStage },
  );
}

function restoreStageAndMusicAfterModal(): void {
  const snap = store.getSnapshot();
  if (activeBattleHandle || activeMapHandle) return;
  if (snap.activeTab === 'play') {
    boardScene.setPaused(false);
    boardScene.resize();
    sharedStage.setPaused(true);
  } else if (snap.activeTab === 'home') {
    boardScene.setPaused(true);
    catHomeScene3D.setCameraZoom(1.0);
    mountHome3DStage();
  } else if (snap.activeTab === 'gacha') {
    boardScene.setPaused(true);
    renderGachaSection(snap);
  } else if (snap.activeTab === 'collection') {
    boardScene.setPaused(true);
    mountCollection3DStage(getFeaturedHeroState(snap));
  }
  syncMusicForActiveContext();
}

function openBossBattle(biomeIndex: number): void {
  const clampedBiome = Math.max(1, Math.min(6, Math.trunc(biomeIndex)));
  const snap = store.getSnapshot();
  if (!unlockBiomesFlag && !store.canChallengeBiomeBoss(clampedBiome)) {
    showToast(t(snap.locale, 'map.bossLocked', { level: clampedBiome * 10 }));
    return;
  }
  if (activeMapHandle) {
    suppressMapRestore = true;
    activeMapHandle.close();
    suppressMapRestore = false;
    activeMapHandle = null;
  }
  if (activeBattleHandle) {
    unmountBattleView(activeBattleHandle);
    activeBattleHandle = null;
  }
  if (isPlayMenuOpen) {
    isPlayMenuOpen = false;
    renderPlayMenu(store.getSnapshot());
  }

  sfx.playTap();
  stopHomeOverlaySync();
  boardScene.setPaused(true);
  activeBattleBiome = clampedBiome;

  activeBattleHandle = mountBattleView({
    container: battleModalRootEl,
    biomeIndex: clampedBiome,
    snapshot: snap,
    stage: sharedStage,
    battleScene: battleScene3D,
    onTeamChange: (catIds) => {
      store.setBattleTeam(catIds);
    },
    onVictory: (bIdx, rewards) => {
      store.recordBiomeBossVictory(bIdx, rewards);
    },
    onClose: () => {
      activeBattleHandle = null;
      restoreStageAndMusicAfterModal();
    },
  });

  syncMusicForActiveContext();
}

function showLevelMap(): void {
  if (activeBattleHandle) {
    unmountBattleView(activeBattleHandle);
    activeBattleHandle = null;
  }
  if (activeMapHandle) {
    suppressMapRestore = true;
    activeMapHandle.close();
    suppressMapRestore = false;
    activeMapHandle = null;
  }
  if (isPlayMenuOpen) {
    isPlayMenuOpen = false;
    renderPlayMenu(store.getSnapshot());
  }

  sfx.playTap();
  stopHomeOverlaySync();
  boardScene.setPaused(true);

  const snap = store.getSnapshot();
  catHomeScene3D.syncState(snap);
  catHomeScene3D.syncMapState({
    highestUnlockedLevel: snap.highestUnlockedLevel,
    levelStars: snap.levelStars,
    biomeBossCleared: snap.biomeBossCleared,
  });
  catHomeScene3D.setCameraZoom(0.0);

  activeMapHandle = openLevelMapModal(levelMapRootEl, snap, {
    unlockBiomesOverride: unlockBiomesFlag,
    onMountStage: (hostEl) => {
      sharedStage.activate('map', hostEl);
      startMapOverlaySync();
    },
    onUnmountStage: () => {
      stopMapOverlaySync();
      if (sharedStage.getActiveMode() === 'map') {
        sharedStage.setPaused(true);
      }
    },
    onFocusBiome: (biomeIdx) => {
      catHomeScene3D.focusBiome(biomeIdx);
    },
    onEnterHome: () => {
      activeMapHandle = null;
      catHomeScene3D.setCameraZoom(1.0);
      if (store.getSnapshot().activeTab === 'home') {
        mountHome3DStage();
        syncMusicForActiveContext();
      } else {
        store.setActiveTab('home');
      }
    },
    onChallengeBoss: (biomeIdx) => {
      activeMapHandle = null;
      openBossBattle(biomeIdx);
    },
    onSelectLevel: (levelId) => {
      if (!store.startLevel(levelId)) {
        showToast(t(store.getSnapshot().locale, 'hud.levelLocked'));
        return;
      }
      activeMapHandle = null;
      store.setActiveTab('play');
      restoreStageAndMusicAfterModal();
    },
    onClose: () => {
      activeMapHandle = null;
      if (!suppressMapRestore) {
        restoreStageAndMusicAfterModal();
      }
    },
  });

  syncMusicForActiveContext();
}

const adAdapter = new SimulatedYandexAdsAdapter({
  fastMode,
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
  const moves = findValidMoves(
    snap.board,
    GAME_CONFIG.board.minMatch,
    snap.level.hazards,
  );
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
(boardScene as { setFastMode?: (v: boolean) => void }).setFastMode?.(fastMode);

const catHomeController = new CatHomeViewController();
let openLoreCatId: string | null = null;
let isHelpOpen = false;
let isPlayMenuOpen = false;
let petToastIndex = 0;
const PET_TOAST_KEYS: readonly TranslationKey[] = [
  'home.petToast.1',
  'home.petToast.2',
  'home.petToast.3',
  'home.petToast.4',
  'home.petToast.5',
  'home.petToast.6',
];

function renderPlayMenu(state: GameSnapshot): void {
  renderPlayMenuDrawer(
    playMenuRootEl,
    isPlayMenuOpen,
    state,
    sfx.isMuted(),
    {
      onClose: () => {
        isPlayMenuOpen = false;
        renderPlayMenu(store.getSnapshot());
      },
      onSelectLevel: (levelId) => {
        sfx.playTap();
        isPlayMenuOpen = false;
        store.startLevel(levelId);
      },
      onHint: () => {
        sfx.playTap();
        isPlayMenuOpen = false;
        showBoardHint();
      },
      onShuffle: () => {
        sfx.playTap();
        isPlayMenuOpen = false;
        store.shuffleCurrentBoard();
      },
      onRestart: () => {
        sfx.playTap();
        isPlayMenuOpen = false;
        store.retryLevel();
      },
      onOpenHelp: () => {
        sfx.playTap();
        isPlayMenuOpen = false;
        isHelpOpen = true;
        renderOverlays(store.getSnapshot());
      },
      onToggleSound: () => {
        sfx.toggleMuted();
        renderPlayMenu(store.getSnapshot());
      },
      onToggleLocale: () => {
        sfx.playTap();
        store.toggleLocale();
      },
      onGoToHome: () => {
        sfx.playTap();
        isPlayMenuOpen = false;
        store.setActiveTab('home');
      },
      onGoToGacha: () => {
        sfx.playTap();
        isPlayMenuOpen = false;
        store.setActiveTab('gacha');
      },
      onOpenMap: () => showLevelMap(),
      onChallengeBoss: (biomeIndex) => openBossBattle(biomeIndex),
      unlockBiomesOverride: unlockBiomesFlag,
    },
  );
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && isPlayMenuOpen) {
    isPlayMenuOpen = false;
    renderPlayMenu(store.getSnapshot());
  }
});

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

const sharedStage = getSharedSecondaryStage();
const catHomeScene3D = new CatHomeScene3D();
const gachaScene3D = new GachaScene3D();
const gachaWheelScene3D = new GachaWheelScene3D();
const collectionHero3D = new CollectionHero3D();
const battleScene3D = new BattleScene3D();
const mapStageController = catHomeScene3D.createMapStageController();
const defaultCarousel3D = new DiscCarousel3D();
gachaScene3D.setFastMode(fastMode);

sharedStage.registerController('home', catHomeScene3D);
sharedStage.registerController('gacha', gachaScene3D);
sharedStage.registerController('gacha_wheel', gachaWheelScene3D);
sharedStage.registerController('collection', collectionHero3D);
sharedStage.registerController('battle', battleScene3D);
sharedStage.registerController('map', mapStageController);
sharedStage.registerController('arcade_carousel', defaultCarousel3D);

let mapOverlayRafId: number | null = null;
function stopMapOverlaySync(): void {
  if (mapOverlayRafId !== null) {
    window.cancelAnimationFrame(mapOverlayRafId);
    mapOverlayRafId = null;
  }
}

function updateMapBlurOverlay(): void {
  const blurEl = levelMapRootEl.querySelector<HTMLElement>(
    '[data-testid="map-edge-blur-overlay"]',
  );
  if (!blurEl) return;
  const metrics = catHomeScene3D.getMetrics();
  const activeBlur = metrics.cameraZoom >= 0.92 ? 0 : Math.max(0, Math.min(1, metrics.blurStrength));
  blurEl.style.setProperty('--edge-blur-strength', activeBlur.toFixed(3));
  blurEl.style.opacity = activeBlur <= 0.005 ? '0' : '1';
}

function startMapOverlaySync(): void {
  updateMapBlurOverlay();
  if (mapOverlayRafId !== null) return;
  const tick = () => {
    if (!activeMapHandle) {
      mapOverlayRafId = null;
      return;
    }
    updateMapBlurOverlay();
    mapOverlayRafId = window.requestAnimationFrame(tick);
  };
  mapOverlayRafId = window.requestAnimationFrame(tick);
}

catHomeScene3D.setCallbacks({
  onZoomChange: (zoom) => {
    const metrics = catHomeScene3D.getMetrics();
    if (store.getSnapshot().activeTab === 'home') {
      catHomeController.setZoomState(tabHomeEl, zoom, metrics.blurStrength);
    }
    if (activeMapHandle) {
      updateMapBlurOverlay();
      if (zoom >= 0.85) {
        suppressMapRestore = true;
        activeMapHandle.close();
        suppressMapRestore = false;
        activeMapHandle = null;
        catHomeScene3D.setCameraZoom(1.0);
        if (store.getSnapshot().activeTab === 'home') {
          mountHome3DStage();
          syncMusicForActiveContext();
        } else {
          store.setActiveTab('home');
        }
      }
    }
  },
  onRequestEnterHome: () => {
    if (activeMapHandle) {
      suppressMapRestore = true;
      activeMapHandle.close();
      suppressMapRestore = false;
      activeMapHandle = null;
    }
    catHomeScene3D.setCameraZoom(1.0);
    if (store.getSnapshot().activeTab === 'home') {
      mountHome3DStage();
      syncMusicForActiveContext();
    } else {
      store.setActiveTab('home');
    }
  },
  onSelectLevel: (levelId) => {
    if (!store.startLevel(levelId)) {
      showToast(t(store.getSnapshot().locale, 'hud.levelLocked'));
      return;
    }
    if (activeMapHandle) {
      suppressMapRestore = true;
      activeMapHandle.close();
      suppressMapRestore = false;
      activeMapHandle = null;
    }
    store.setActiveTab('play');
    restoreStageAndMusicAfterModal();
  },
  onSelectBoss: (biomeIndex) => {
    const clampedBiome = Math.max(1, Math.min(6, Math.round(biomeIndex)));
    if (!unlockBiomesFlag && !store.canChallengeBiomeBoss(clampedBiome)) {
      showToast(
        t(store.getSnapshot().locale, 'map.bossLocked', {
          level: clampedBiome * 10,
        }),
      );
      return;
    }
    if (activeMapHandle) {
      suppressMapRestore = true;
      activeMapHandle.close();
      suppressMapRestore = false;
      activeMapHandle = null;
    }
    openBossBattle(clampedBiome);
  },
});

let homeOverlayRafId: number | null = null;
function stopHomeOverlaySync(): void {
  if (homeOverlayRafId !== null) {
    window.cancelAnimationFrame(homeOverlayRafId);
    homeOverlayRafId = null;
  }
}

function syncHomeProjectedOverlaysOnce(): void {
  const stageEl = tabHomeEl.querySelector<HTMLElement>(
    '[data-testid="cat-home-stage"]',
  );
  if (!stageEl) return;
  const rect = stageEl.getBoundingClientRect();
  const w = Math.floor(rect.width || stageEl.clientWidth || 0);
  const h = Math.floor(rect.height || stageEl.clientHeight || 0);
  const snap = store.getSnapshot();
  const metrics = catHomeScene3D.getMetrics();
  const overlays = catHomeScene3D.getProjectedOverlays(w, h, snap.placedItems);
  catHomeController.applyProjectedOverlays(tabHomeEl, overlays);
  catHomeController.setZoomState(tabHomeEl, metrics.cameraZoom, metrics.blurStrength);
}

function startHomeOverlaySync(): void {
  if (homeOverlayRafId !== null) return;
  const tick = () => {
    const snap = store.getSnapshot();
    if (snap.activeTab !== 'home') {
      homeOverlayRafId = null;
      return;
    }
    syncHomeProjectedOverlaysOnce();
    homeOverlayRafId = window.requestAnimationFrame(tick);
  };
  homeOverlayRafId = window.requestAnimationFrame(tick);
}

function mountHome3DStage(): void {
  const homeSlotEl = tabHomeEl.querySelector<HTMLElement>(
    '[data-testid="home-3d-canvas-slot"]',
  );
  if (!homeSlotEl) return;
  sharedStage.activate('home', homeSlotEl);
  syncHomeProjectedOverlaysOnce();
  startHomeOverlaySync();
}

function mountCollection3DStage(hero: FeaturedHeroState): void {
  collectionHero3D.syncState(hero);
  const heroSlotEl = tabCollectionEl.querySelector<HTMLElement>(
    '[data-testid="collection-hero-3d-slot"]',
  );
  if (!heroSlotEl) return;
  sharedStage.activate('collection', heroSlotEl);
  collectionHero3D.bindPointerEvents(heroSlotEl, () => {
    sfx.playPetCat();
  });
}

let gachaDisplayMode: GachaDisplayMode = 'machine';
let isMachineAnimating = false;
let machineAnimTimerId: number | null = null;
let gachaPullSeq = 0;

const RARITY_RANK: Record<Rarity, number> = {
  common: 0,
  rare: 1,
  sr: 2,
  ssr: 3,
};

let lastCompanionSignature = '';

function renderCompanionCats(state: GameSnapshot): void {
  const activeIds = state.equippedCatIds
    .filter((id) => Boolean(id && CAT_BY_ID.has(id) && state.collection[id]))
    .slice(0, 2);
  const sig = activeIds.join('|');
  if (sig === lastCompanionSignature) return;
  lastCompanionSignature = sig;

  // 3D companion cats now render inside BoardScene3D's top attic sill; keep DOM layer empty
  companionCatsLayerEl.innerHTML = '';

  const elements = activeIds.map(
    (catId) => CAT_BY_ID.get(catId)?.element ?? 'sun',
  );
  boardScene.syncCompanionCats(activeIds, elements);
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

    const snapAfterPull = store.getSnapshot();
    const topPull = snapAfterPull.lastPulls.reduce(
      (best, cur) =>
        !best || RARITY_RANK[cur.rarity] > RARITY_RANK[best.rarity] ? cur : best,
      snapAfterPull.lastPulls[0],
    );
    const highestRarity: Rarity = topPull?.rarity ?? 'common';
    const previewItemId = topPull?.item.id ?? null;
    const element = topPull?.cat?.element;

    gachaPullSeq += 1;
    gachaScene3D.setFastMode(fastMode);
    gachaScene3D.playPullAnimation({
      pullSeq: gachaPullSeq,
      count,
      highestRarity,
      element,
      previewItemId,
    });

    renderGachaSection(snapAfterPull);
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
    }, fastMode ? 420 : 1350);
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

  const crankPos =
    gachaDisplayMode === 'machine'
      ? gachaScene3D.getCrankScreenPercent()
      : undefined;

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
        if (nextMode === 'machine') {
          if (rouletteWheel.isSpinning()) {
            rouletteWheel.settleImmediate();
          }
        } else {
          if (machineAnimTimerId !== null) {
            window.clearTimeout(machineAnimTimerId);
            machineAnimTimerId = null;
          }
          isMachineAnimating = false;
          gachaScene3D.resetReveal();
        }
        renderGachaSection(store.getSnapshot());
        const scroller =
          tabGachaEl.querySelector<HTMLElement>('.tab-scroll-inner') ?? tabGachaEl;
        scroller.scrollTop = 0;
      },
      onGoToHome: () => {
        store.setActiveTab('home');
      },
    },
    gachaDisplayMode,
    crankPos,
  );

  if (state.activeTab === 'gacha' && gachaDisplayMode === 'machine') {
    const gachaSlotEl = gachaMachineHostEl.querySelector<HTMLElement>(
      '[data-testid="gacha-3d-canvas-slot"]',
    );
    if (gachaSlotEl) {
      gachaScene3D.setFastMode(fastMode);
      sharedStage.activate('gacha', gachaSlotEl);
    }
  } else if (state.activeTab === 'gacha' && gachaDisplayMode === 'wheel') {
    const wheelSlotEl = rouletteWheel.get3DSlotElement();
    if (wheelSlotEl) {
      gachaWheelScene3D.bindSourceCanvas(rouletteWheel.getCanvas());
      gachaWheelScene3D.setSpinning(rouletteWheel.isSpinning());
      sharedStage.activate('gacha_wheel', wheelSlotEl);
    }
  }
}

const rouletteWheel = new RouletteWheel(rouletteWheelHostEl, {
  locale: initialSnapshot.locale,
  fastMode,
  onSliceTick: () => {
    sfx.playRouletteTick();
    gachaWheelScene3D.triggerTick();
  },
  onSpinSettled: (spin) => {
    const landedRarity = spin.slices[spin.targetIndex]?.rarity ?? 'common';
    sfx.playReveal(landedRarity);
    gachaWheelScene3D.setSpinning(false);
    gachaWheelScene3D.markTextureDirty();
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
let prevReadyLevelId = initialSnapshot.level.levelId;
let prevReadyMutationSeq = -1;
let prevReadyByCatId: Record<string, boolean> = {};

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

  // Settle any active roulette spin or gacha machine reveal when leaving tab-gacha
  const leavingGacha =
    lastActiveTab === 'gacha' && state.activeTab !== 'gacha';
  if (leavingGacha) {
    if (rouletteWheel.isSpinning()) {
      rouletteWheel.settleImmediate();
    }
    if (machineAnimTimerId !== null) {
      window.clearTimeout(machineAnimTimerId);
      machineAnimTimerId = null;
      isMachineAnimating = false;
    }
    gachaScene3D.resetReveal();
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
      gachaWheelScene3D.bindSourceCanvas(rouletteWheel.getCanvas());
      gachaWheelScene3D.setSpinning(true);
      rouletteWheel.spinTo(state.lastWheelSpin);
      if (state.activeTab !== 'gacha') {
        rouletteWheel.settleImmediate();
        gachaWheelScene3D.setSpinning(false);
      }
    }
  }

  // Auto-close Play Menu Drawer & Arcade when leaving tabs
  if (state.activeTab !== 'play' && isPlayMenuOpen) {
    isPlayMenuOpen = false;
  }
  if (state.activeTab !== 'home' && arcadeModalRootEl.innerHTML !== '') {
    unmountArcadeConsoleModal(arcadeModalRootEl);
  }

  // Toggle tab visibility without destroying WebGL canvas or RouletteWheel
  const switchedTab =
    lastActiveTab !== null && state.activeTab !== lastActiveTab;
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

  // Manage 2-context WebGL lifecycle: pause inactive contexts cleanly
  const modalBlockingBoard = activeMapHandle !== null || activeBattleHandle !== null;
  boardScene.setPaused(state.activeTab !== 'play' || modalBlockingBoard);
  if (state.activeTab !== 'home') {
    stopHomeOverlaySync();
  }
  if (state.activeTab === 'play' && !modalBlockingBoard && arcadeModalRootEl.innerHTML === '') {
    sharedStage.setPaused(true);
  }

  if (returningToPlay && !modalBlockingBoard) {
    boardScene.resize();
    window.requestAnimationFrame(() => boardScene.resize());
  }

  syncMusicForActiveContext();

  // Track cat power readiness transitions and chime softly on unready -> ready
  const nextReadyByCatId: Record<string, boolean> = {};
  for (const cid of state.equippedCatIds) {
    const cDef = cid ? CAT_BY_ID.get(cid) : undefined;
    if (cDef && state.collection[cid]) {
      nextReadyByCatId[cid] =
        (state.abilityCharges[cid] ?? 0) >= cDef.ability.active.chargeCost;
    }
  }
  const isFreshLevelForReady =
    prevReadyLevelId !== state.level.levelId ||
    prevReadyMutationSeq === -1 ||
    state.boardMutationSeq < prevReadyMutationSeq ||
    (state.level.score === 0 &&
      state.lastCombo === 0 &&
      state.lastCleared === 0);
  if (
    !isFreshLevelForReady &&
    state.activeTab === 'play' &&
    state.level.status === 'playing' &&
    state.boardMutationSeq !== prevReadyMutationSeq
  ) {
    const newlyReady = Object.entries(nextReadyByCatId).some(
      ([cid, isReady]) => isReady && !prevReadyByCatId[cid],
    );
    if (newlyReady) {
      sfx.playPowerReady();
    }
  }
  prevReadyLevelId = state.level.levelId;
  prevReadyMutationSeq = state.boardMutationSeq;
  prevReadyByCatId = nextReadyByCatId;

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

    boardScene.syncGrid(state.board, steps, state.level.hazards);
    boardScene.syncHazards(state.level.hazards);
    if (steps && steps.length > 0) {
      const totalCleared = steps.reduce((acc, s) => acc + s.clearedCount, 0);
      sfx.playMatch(steps.length, totalCleared);

      const orbSources: Array<{ row: number; col: number; kind: TileKind }> = [];
      let dominantKind: TileKind | undefined;
      for (const step of steps) {
        for (const cleared of step.clearedTiles) {
          if (!dominantKind) dominantKind = cleared.tile.kind;
          orbSources.push({
            row: cleared.coord.row,
            col: cleared.coord.col,
            kind: cleared.tile.kind,
          });
        }
      }
      if (orbSources.length > 0) {
        boardScene.spawnMatchEnergyOrbs(orbSources);
      }
      boardScene.triggerCompanionCheer(dominantKind);
    }
    scheduleIdleHint();
  }

  boardScene.setSelected(state.selected);
  renderCompanionCats(state);

  // Top Header Suppression on Play tab (keeps zero duplicate testids when drawer opens)
  const isPlayTab = state.activeTab === 'play';
  topHeaderEl.classList.toggle('is-hidden', isPlayTab);
  if (isPlayTab) {
    topHeaderEl.innerHTML = '';
  } else {
    renderTopHeader(topHeaderEl, state, {
      onSelectLevel: (levelId) => store.startLevel(levelId),
      onToggleLocale: () => store.toggleLocale(),
      onGoToGacha: () => store.setActiveTab('gacha'),
      onGoToHome: () => store.setActiveTab('home'),
    });
  }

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
    onOpenMenu: () => {
      sfx.playTap();
      isPlayMenuOpen = true;
      renderPlayMenu(store.getSnapshot());
    },
    onOpenLevelMap: () => showLevelMap(),
  });

  renderAbilityDock(abilityDockEl, state, {
    onActivateAbility: (catId) => {
      const prevSnap = store.getSnapshot();
      const prevBoard = prevSnap.board;
      const result = store.activateCatAbility(catId);
      if (result) {
        sfx.playSkill();
        const postSnap = store.getSnapshot();
        const cat = CAT_BY_ID.get(catId);
        const skillKind: ActiveSkillKind | undefined = cat?.ability.active.kind;
        const targetKind: TileKind | undefined =
          cat?.ability.active.targetKind ?? cat?.element;
        let targetCoords: CellCoord[] = [];

        if (skillKind === 'convert_color' && targetKind) {
          for (let r = 0; r < prevBoard.length; r++) {
            const prevRow = prevBoard[r];
            const postRow = postSnap.board[r];
            if (!prevRow || !postRow) continue;
            for (let c = 0; c < prevRow.length; c++) {
              const before = prevRow[c];
              const after = postRow[c];
              if (
                before &&
                after &&
                before.kind !== after.kind &&
                after.kind === targetKind
              ) {
                targetCoords.push({ row: r, col: c });
              }
            }
          }
        } else if (
          skillKind === 'clear_row' ||
          skillKind === 'bomb_3x3' ||
          skillKind === 'clear_color'
        ) {
          targetCoords = (result.steps[0]?.clearedTiles ?? []).map(
            (ct) => ct.coord,
          );
        }

        const castOptions: CompanionSkillCastOptions = {
          skillKind,
          targetCoords,
          targetKind,
        };

        const activeIds = postSnap.equippedCatIds
          .filter((id) =>
            Boolean(id && CAT_BY_ID.has(id) && postSnap.collection[id]),
          )
          .slice(0, 2);
        const catIndex = activeIds.indexOf(catId);
        const catElement = cat?.element;
        if (catIndex !== -1) {
          boardScene.triggerCompanionSkill(catIndex, catElement, castOptions);
        }
      }
    },
    onOpenCollection: () => store.setActiveTab('collection'),
  });

  if (state.activeTab === 'gacha') {
    const gachaScrollEl =
      tabGachaEl.querySelector<HTMLElement>('.tab-scroll-inner') ?? tabGachaEl;
    const prevScroll = switchedTab ? 0 : gachaScrollEl.scrollTop;
    renderGachaSection(state);
    (
      tabGachaEl.querySelector<HTMLElement>('.tab-scroll-inner') ?? tabGachaEl
    ).scrollTop = prevScroll;
  }

  if (state.activeTab === 'home') {
    const homeScrollEl =
      tabHomeEl.querySelector<HTMLElement>('.tab-scroll-inner') ?? tabHomeEl;
    const prevScroll = switchedTab ? 0 : homeScrollEl.scrollTop;
    catHomeScene3D.syncState(state);
    const homeMetrics = catHomeScene3D.getMetrics();
    catHomeController.render(tabHomeEl, state, {
      onEquipHome: (homeId) => {
        if (store.equipHome(homeId)) sfx.playPlaceItem();
      },
      onPlaceItem: (slotId, itemId) => {
        if (store.placeHomeItem(slotId, itemId)) {
          sfx.playPlaceItem();
          catHomeScene3D.triggerSlotInteract(slotId);
        }
      },
      onRemoveItem: (slotId) => {
        if (store.removeHomeItem(slotId)) sfx.playTap();
      },
      onMoveItem: (fromSlotId, toSlotId) => {
        if (store.moveHomeItem(fromSlotId, toSlotId)) {
          sfx.playPlaceItem();
          catHomeScene3D.triggerSlotInteract(toSlotId);
        }
      },
      onSetResidentCats: (catIds) => {
        if (store.setResidentCats(catIds)) sfx.playTap();
      },
      onPetCat: (catId) => {
        sfx.playPetCat();
        catHomeScene3D.triggerPetCat(catId);
        const key = PET_TOAST_KEYS[petToastIndex % PET_TOAST_KEYS.length];
        petToastIndex++;
        showToast(t(store.getSnapshot().locale, key));
      },
      onGoToGacha: () => store.setActiveTab('gacha'),
      onOpenArcade: () => showArcadeConsole(),
      onOpenMap: () => showLevelMap(),
      onSetZoom: (zoom) => {
        catHomeScene3D.setCameraZoom(zoom);
        const m = catHomeScene3D.getMetrics();
        catHomeController.setZoomState(tabHomeEl, m.cameraZoom, m.blurStrength);
      },
      initialZoom: homeMetrics.cameraZoom,
      initialBlurStrength: homeMetrics.blurStrength,
      onViewRendered: () => mountHome3DStage(),
    });
    (
      tabHomeEl.querySelector<HTMLElement>('.tab-scroll-inner') ?? tabHomeEl
    ).scrollTop = prevScroll;
  }

  if (state.activeTab === 'collection') {
    const collectionScrollEl =
      tabCollectionEl.querySelector<HTMLElement>('.tab-scroll-inner') ??
      tabCollectionEl;
    const prevScroll = switchedTab ? 0 : collectionScrollEl.scrollTop;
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
      onViewRendered: (hero) => mountCollection3DStage(hero),
    });
    (
      tabCollectionEl.querySelector<HTMLElement>('.tab-scroll-inner') ??
      tabCollectionEl
    ).scrollTop = prevScroll;
  }

  renderBottomNav(state);

  if (
    (state.level.status === 'won' || state.level.status === 'lost') &&
    state.activeTab === 'play'
  ) {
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
        onChallengeBoss: (biomeIndex) => {
          store.acknowledgeUnlocks();
          openBossBattle(biomeIndex);
        },
        unlockBiomesOverride: unlockBiomesFlag,
      },
      coinsEarnedThisWin,
    );
  } else {
    levelResultRootEl.innerHTML = '';
  }

  renderPlayMenu(state);
  renderOverlays(state);
}

store.subscribe(render);
gyroTilt.start();

window.__GAME_DEBUG__ = {
  getSnapshot: () => store.getSnapshot(),
  getFirstValidMove: () => {
    const snap = store.getSnapshot();
    const moves = findValidMoves(
      snap.board,
      GAME_CONFIG.board.minMatch,
      snap.level.hazards,
    );
    return moves[0] ?? null;
  },
  getTileScreenRect: (row: number, col: number) =>
    boardScene.getTileScreenRect(row, col),
  getFlipState: (): FlipStateSnapshot => boardScene.getFlipState(),
  setFlipHold: (holdAtPi: boolean) => boardScene.setFlipHold(holdAtPi),
  setFastMode: (enabled: boolean) => {
    fastMode = enabled;
    adAdapter.setFastMode(enabled);
    rouletteWheel.setFastMode(enabled);
    gachaScene3D.setFastMode(enabled);
    (boardScene as { setFastMode?: (v: boolean) => void }).setFastMode?.(enabled);
  },
  getWebGLMetrics: () => boardScene.getWebGLMetrics(),
  getSecondaryStageMetrics: () => sharedStage.getMetrics(),
  getHomeSceneMetrics: () => catHomeScene3D.getMetrics(),
  getGachaSceneMetrics: () => gachaScene3D.getMetrics(),
  getCollectionSceneMetrics: () => collectionHero3D.getMetrics(),
  areTexturesReady: () => boardScene.areTexturesReady(),
  getBackSwatchRgbs: () => boardScene.getBackSwatchRgbs(),
  getRouletteState: () => rouletteWheel.getState(),
  setSimulatedTilt: (x: number | null, y: number | null) => gyroTilt.setSimulatedTilt(x, y),
  getTileCatIds: () => boardScene.getTileCatIds(),
  openMap: () => showLevelMap(),
  openBattle: (biomeIndex: number) => openBossBattle(biomeIndex),
  setHomeZoom: (zoom: number) => {
    catHomeScene3D.setCameraZoom(zoom);
    const m = catHomeScene3D.getMetrics();
    if (store.getSnapshot().activeTab === 'home') {
      catHomeController.setZoomState(tabHomeEl, m.cameraZoom, m.blurStrength);
    }
    if (activeMapHandle) {
      updateMapBlurOverlay();
    }
  },
  getMusicStatus: () => musicManager.getStatus(),
  getCarouselMetrics: () => getActiveDiscCarousel()?.getMetrics() ?? null,
};

export type { TileKind };
