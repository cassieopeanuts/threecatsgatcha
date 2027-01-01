import {
  ARCADE_STAR_UNLOCK_THRESHOLD,
  computeArcadeReward,
  GAME_DISC_BY_ID,
  PS1_CONSOLE_ITEM_ID,
  STARTER_DISC_ID,
} from '../arcade/catalog.ts';
import { getRewardAmountForPlacement } from '../ads/simulatedYandexAdapter.ts';
import type { RewardedAdAdapter, RewardedAdResult } from '../ads/types.ts';
import { GAME_CONFIG } from '../config.ts';
import {
  applyBoardEffect,
  cloneHazards,
  createInitialPlayableBoard,
  findValidMoves,
  shuffleBoard,
  trySwap,
  type BoardOptions,
} from '../core/board.ts';
import {
  computeLevelStars,
  createInitialLevelState,
  evaluateLevelStatus,
  getLevelById,
  getTotalLevelStars,
  LEVELS,
} from '../core/levels.ts';
import { createRng, type Rng } from '../core/rng.ts';
import type {
  BlockerKind,
  BoardGrid,
  CellCoord,
  GameSnapshot,
  HazardGrid,
  LevelDefinition,
  LevelState,
  OwnedCat,
  OwnedGameDisc,
  OwnedHome,
  OwnedHomeItem,
  PullEntry,
  RoomSlotId,
  SwapResult,
  TileKind,
  WheelSpinResult,
} from '../core/types.ts';
import {
  aggregateEquippedPassives,
  resolveActiveSkillEffect,
} from '../gacha/abilities.ts';
import {
  BASE_PAW_POINTS,
  CAT_BY_ID,
  CAT_CATALOG,
  PAW_XP_MAX_CAP,
  STANDARD_BANNER,
  UNIFIED_ROULETTE_POOL,
} from '../gacha/catalog.ts';
import {
  buildRouletteSlices,
  performPulls,
  selectFeaturedPullEntry,
  upgradeOwnedCat,
} from '../gacha/roller.ts';
import {
  computeCatHomeBonuses,
  getEffectiveSpinCoinCost,
} from '../home/bonuses.ts';
import {
  FURNISHING_BY_ID,
  HOME_BY_ID,
  STARTER_HOME_ID,
} from '../home/catalog.ts';
import { ROOM_SLOT_BY_ID } from '../home/room.ts';
import { detectInitialLocale, type Locale } from '../i18n/index.ts';

type Listener = (snapshot: GameSnapshot) => void;

export interface GameStoreOptions {
  rng?: Rng;
  skipStorage?: boolean;
  initialLocale?: Locale;
}

interface PersistedSaveData {
  version: 2 | 3 | 4;
  locale: Locale;
  highestUnlockedLevel: number;
  clearedLevelIds: number[];
  levelStars?: Record<number, 1 | 2 | 3>;
  spins: number;
  coins?: number;
  pity: GameSnapshot['pity'];
  collection: Record<string, OwnedCat>;
  pawProgress: Record<string, number>;
  catXp?: Record<string, number>;
  biomeBossCleared?: Record<number, boolean>;
  battleTeamIds?: string[];
  equippedCatIds: string[];
  currentLevelId: number;
  unlockedHomes?: Record<string, OwnedHome>;
  equippedHomeId?: string;
  ownedHomeItems?: Record<string, OwnedHomeItem>;
  ownedDiscs?: Record<string, OwnedGameDisc>;
  discHighScores?: Record<string, number>;
  totalArcadePlays?: number;
  arcadeLives?: number;
  arcadeLockedUntilMs?: number | null;
  arcadeResetAtMs?: number | null;
  placedItems?: Partial<Record<RoomSlotId, string>>;
  residentCatIds?: string[];
}

function hasUnlockBiomesFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('unlockBiomes') === '1';
  } catch {
    return false;
  }
}

function createInitialCatXp(): Record<string, number> {
  const xp: Record<string, number> = {};
  for (const cat of CAT_CATALOG) {
    xp[cat.id] = 0;
  }
  return xp;
}

function shouldSkipStorageFromUrl(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    return params.has('seed') || params.get('fresh') === '1';
  } catch {
    return false;
  }
}

function hasExplicitUrlLang(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const lang = new URLSearchParams(window.location.search).get('lang');
    return lang === 'ru' || lang === 'en';
  } catch {
    return false;
  }
}

function createInitialPawProgress(): Record<string, number> {
  const progress: Record<string, number> = {};
  for (const cat of CAT_CATALOG) {
    progress[cat.id] = 0;
  }
  return progress;
}

function createStarterCollection(): Record<string, OwnedCat> {
  return {
    cat_tabby: {
      id: 'cat_tabby',
      count: 1,
      shards: 0,
      level: 1,
      unlockedVia: 'starter',
    },
  };
}

function createStarterHomes(): Record<string, OwnedHome> {
  return {
    [STARTER_HOME_ID]: {
      id: STARTER_HOME_ID,
      tier: 1,
    },
  };
}

function clampItemTier(tier: unknown): number {
  if (typeof tier !== 'number' || !Number.isFinite(tier)) return 1;
  return Math.max(
    1,
    Math.min(GAME_CONFIG.economy.maxItemTier, Math.trunc(tier)),
  );
}

function getBoardOptionsForLevel(
  level: LevelDefinition,
  hazards?: HazardGrid,
): BoardOptions {
  return {
    rows: level.rows,
    cols: level.cols,
    minMatch: GAME_CONFIG.board.minMatch,
    tileKinds: GAME_CONFIG.board.tileKinds,
    hazards: hazards ?? level.hazards,
  };
}

function buildInitialAbilityCharges(
  equippedCatIds: readonly string[],
  startingCharge: number,
): Record<string, number> {
  const charges: Record<string, number> = {};
  const clampedStart = Math.max(0, Math.trunc(startingCharge));
  for (const catId of equippedCatIds) {
    const cat = CAT_BY_ID.get(catId);
    const cap = cat ? cat.ability.active.chargeCost : clampedStart;
    charges[catId] = Math.min(cap, clampedStart);
  }
  return charges;
}

export class GameStore {
  private state: GameSnapshot;
  private readonly listeners = new Set<Listener>();
  private readonly rng: Rng;
  private readonly skipStorage: boolean;
  private wheelSpinSeq = 0;
  private activeArcadeRunDiscId: string | null = null;

  constructor(options: GameStoreOptions | Rng = {}) {
    // Support passing either GameStoreOptions or a bare Rng for ergonomics
    const resolvedOptions: GameStoreOptions =
      'next' in options ? { rng: options } : options;

    this.rng = resolvedOptions.rng ?? createRng();
    this.skipStorage =
      resolvedOptions.skipStorage ?? shouldSkipStorageFromUrl();

    const locale = resolvedOptions.initialLocale ?? detectInitialLocale();
    const collection = createStarterCollection();
    const equippedCatIds = ['cat_tabby'];
    const unlockedHomes = createStarterHomes();
    const equippedHomeId = STARTER_HOME_ID;
    const ownedHomeItems: Record<string, OwnedHomeItem> = {};
    const placedItems: Partial<Record<RoomSlotId, string>> = {};
    const residentCatIds = ['cat_tabby'];

    const homeBonuses = computeCatHomeBonuses({
      collection,
      unlockedHomes,
      equippedHomeId,
      ownedHomeItems,
      placedItems,
    });

    const levelDef = getLevelById(1);
    const passives = aggregateEquippedPassives(
      equippedCatIds,
      collection,
      CAT_BY_ID,
    );
    const levelState = createInitialLevelState(
      levelDef,
      passives.bonusMoves + homeBonuses.extraMoves,
    );
    const board = createInitialPlayableBoard(
      getBoardOptionsForLevel(levelDef, levelState.hazards),
      this.rng,
      levelState.hazards,
    );

    this.state = {
      locale,
      activeTab: 'play',
      board,
      boardMutationSeq: 1,
      selected: null,
      level: levelState,
      highestUnlockedLevel: 1,
      clearedLevelIds: [],
      levelStars: {},
      usedExtraMovesAd: false,
      spins: 0,
      coins: GAME_CONFIG.economy.startingCoins,
      pity: { sinceSR: 0, sinceSSR: 0, totalPulls: 0 },
      collection,
      pawProgress: createInitialPawProgress(),
      catXp: createInitialCatXp(),
      biomeBossCleared: {},
      battleTeamIds: ['cat_tabby'],
      equippedCatIds,
      abilityCharges: buildInitialAbilityCharges(
        equippedCatIds,
        homeBonuses.startingCharge,
      ),
      unlockedHomes,
      equippedHomeId,
      ownedHomeItems,
      ownedDiscs: { [STARTER_DISC_ID]: { id: STARTER_DISC_ID, tier: 1 } },
      discHighScores: {},
      totalArcadePlays: 0,
      arcadeLives: GAME_CONFIG.arcade.maxLives,
      arcadeLockedUntilMs: null,
      arcadeResetAtMs: null,
      placedItems,
      residentCatIds,
      homeBonuses,
      lastPulls: [],
      lastWheelSpin: null,
      newlyUnlockedCatIds: [],
      lastSwapResult: null,
      lastCombo: 0,
      lastCleared: 0,
    };

    if (!this.skipStorage) {
      this.load();
    }
  }

  public getSnapshot(): GameSnapshot {
    return this.state;
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  public setLocale(locale: Locale): void {
    if (this.state.locale === locale) return;
    this.state = { ...this.state, locale };
    if (!this.skipStorage && typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem('threecatsgatcha.locale', locale);
      } catch {
        // Ignore storage restrictions
      }
    }
    this.persist();
    this.emit();
  }

  public toggleLocale(): Locale {
    const next: Locale = this.state.locale === 'ru' ? 'en' : 'ru';
    this.setLocale(next);
    return next;
  }

  public setActiveTab(tab: GameSnapshot['activeTab']): void {
    if (this.state.activeTab === tab) return;
    this.state = { ...this.state, activeTab: tab };
    this.emit();
  }

  public startLevel(levelId: number): boolean {
    if (
      levelId < 1 ||
      levelId > LEVELS.length ||
      levelId > this.state.highestUnlockedLevel
    ) {
      return false;
    }

    const reqBiome = Math.floor((levelId - 1) / 10);
    if (
      reqBiome >= 1 &&
      !hasUnlockBiomesFlag() &&
      !this.state.biomeBossCleared[reqBiome]
    ) {
      return false;
    }

    const levelDef = getLevelById(levelId);
    const homeBonuses = computeCatHomeBonuses(this.state);
    const passives = aggregateEquippedPassives(
      this.state.equippedCatIds,
      this.state.collection,
      CAT_BY_ID,
    );
    const levelState = createInitialLevelState(
      levelDef,
      passives.bonusMoves + homeBonuses.extraMoves,
    );
    const board = createInitialPlayableBoard(
      getBoardOptionsForLevel(levelDef, levelState.hazards),
      this.rng,
      levelState.hazards,
    );

    const abilityCharges = buildInitialAbilityCharges(
      this.state.equippedCatIds,
      homeBonuses.startingCharge,
    );

    this.state = {
      ...this.state,
      board,
      boardMutationSeq: this.state.boardMutationSeq + 1,
      selected: null,
      level: levelState,
      usedExtraMovesAd: false,
      abilityCharges,
      homeBonuses,
      lastSwapResult: null,
      lastCombo: 0,
      lastCleared: 0,
    };

    this.persist();
    this.emit();
    return true;
  }

  public retryLevel(): boolean {
    return this.startLevel(this.state.level.levelId);
  }

  public nextLevel(): boolean {
    const targetId = Math.min(LEVELS.length, this.state.level.levelId + 1);
    return this.startLevel(targetId);
  }

  public selectCell(coord: CellCoord): boolean {
    if (this.state.level.status !== 'playing') {
      return false;
    }

    const prev = this.state.selected;
    if (!prev) {
      this.state = { ...this.state, selected: coord };
      this.emit();
      return false;
    }

    if (prev.row === coord.row && prev.col === coord.col) {
      this.state = { ...this.state, selected: null };
      this.emit();
      return false;
    }

    const dist = Math.abs(prev.row - coord.row) + Math.abs(prev.col - coord.col);
    if (dist !== 1) {
      this.state = { ...this.state, selected: coord };
      this.emit();
      return false;
    }

    const result = this.attemptSwap(prev, coord);
    return result.valid;
  }

  public attemptSwap(a: CellCoord, b: CellCoord): SwapResult {
    if (this.state.level.status !== 'playing') {
      return {
        valid: false,
        steps: [],
        totalCleared: 0,
        board: this.state.board,
      };
    }

    const levelDef = getLevelById(this.state.level.levelId);
    const options = getBoardOptionsForLevel(levelDef, this.state.level.hazards);
    const result = trySwap(
      this.state.board,
      a,
      b,
      options,
      this.rng,
      this.state.level.hazards,
    );

    if (!result.valid) {
      if (this.state.selected !== null) {
        this.state = { ...this.state, selected: null };
        this.emit();
      }
      return result;
    }

    this.applyResolvedBoardSteps(result, { decrementMove: true });
    return this.state.lastSwapResult ?? result;
  }

  public activateCatAbility(catId: string): SwapResult | null {
    if (this.state.level.status !== 'playing') {
      return null;
    }
    if (!this.state.equippedCatIds.includes(catId)) {
      return null;
    }

    const cat = CAT_BY_ID.get(catId);
    const owned = this.state.collection[catId];
    if (!cat || !owned) {
      return null;
    }

    const currentCharge = this.state.abilityCharges[catId] ?? 0;
    if (currentCharge < cat.ability.active.chargeCost) {
      return null;
    }

    const levelDef = getLevelById(this.state.level.levelId);
    const resolved = resolveActiveSkillEffect(
      cat,
      owned.level,
      this.state.board,
      levelDef,
      this.state.level,
    );

    if (resolved.kind === 'add_moves') {
      const abilityCharges = {
        ...this.state.abilityCharges,
        [catId]: 0,
      };
      const updatedLevel: LevelState = {
        ...this.state.level,
        movesLeft: this.state.level.movesLeft + resolved.moves,
      };
      const syntheticResult: SwapResult = {
        valid: true,
        steps: [],
        totalCleared: 0,
        board: this.state.board,
      };
      this.state = {
        ...this.state,
        selected: null,
        level: updatedLevel,
        abilityCharges,
        lastSwapResult: syntheticResult,
        lastCombo: 0,
        lastCleared: 0,
      };
      this.persist();
      this.emit();
      return syntheticResult;
    }

    const options = getBoardOptionsForLevel(levelDef, this.state.level.hazards);
    const effectResult = applyBoardEffect(
      this.state.board,
      resolved.request,
      options,
      this.rng,
      this.state.level.hazards,
    );

    this.applyResolvedBoardSteps(effectResult, {
      decrementMove: false,
      spentAbilityCatId: catId,
    });
    return this.state.lastSwapResult ?? effectResult;
  }

  private applyResolvedBoardSteps(
    initialResult: SwapResult,
    opts: { decrementMove: boolean; spentAbilityCatId?: string },
  ): void {
    const levelDef = getLevelById(this.state.level.levelId);
    const nextHazards = initialResult.hazards
      ? cloneHazards(initialResult.hazards, levelDef.rows, levelDef.cols)
      : cloneHazards(this.state.level.hazards, levelDef.rows, levelDef.cols);
    const options = getBoardOptionsForLevel(levelDef, nextHazards);
    const homeBonuses = computeCatHomeBonuses(this.state);
    const homeScoreMult = 1 + homeBonuses.scoreMultiplierPct / 100;
    const homeCoinMult = 1 + homeBonuses.coinBonusPct / 100;

    const passives = aggregateEquippedPassives(
      this.state.equippedCatIds,
      this.state.collection,
      CAT_BY_ID,
    );

    const collectedByKind: Record<TileKind, number> = {
      ...this.state.level.collectedByKind,
    };
    const clearedBlockersByKind: Record<BlockerKind, number> = {
      ...this.state.level.clearedBlockersByKind,
    };
    if (initialResult.clearedBlockersByKind) {
      for (const [blocker, count] of Object.entries(
        initialResult.clearedBlockersByKind,
      ) as Array<[BlockerKind, number]>) {
        if (count > 0) {
          clearedBlockersByKind[blocker] =
            (clearedBlockersByKind[blocker] ?? 0) + count;
        }
      }
    }
    const specialsTriggered =
      (this.state.level.specialsTriggered ?? 0) +
      (initialResult.specialsTriggered ?? 0);

    const collection: Record<string, OwnedCat> = Object.fromEntries(
      Object.entries(this.state.collection).map(([id, owned]) => [
        id,
        { ...owned },
      ]),
    );
    const pawProgress: Record<string, number> = { ...this.state.pawProgress };
    const catXp: Record<string, number> = { ...this.state.catXp };
    const abilityCharges: Record<string, number> = {
      ...this.state.abilityCharges,
    };
    if (opts.spentAbilityCatId) {
      abilityCharges[opts.spentAbilityCatId] = 0;
    }

    let rawScore = 0;
    let clearedTileCount = 0;

    for (const step of initialResult.steps) {
      const comboMultiplier =
        1 + (step.comboIndex - 1) * GAME_CONFIG.rewards.comboMultiplierStep;

      for (const cleared of step.clearedTiles) {
        clearedTileCount++;
        const kind = cleared.tile.kind;
        const elementBoost = passives.elementScoreBoosts[kind] ?? 0;
        rawScore +=
          GAME_CONFIG.rewards.scorePerTile *
          comboMultiplier *
          passives.scoreMultiplier *
          (1 + elementBoost) *
          homeScoreMult;

        const pawYield = 1 + (passives.pawYieldBoostByKind[kind] ?? 0);
        const pawPoints = pawYield * BASE_PAW_POINTS;
        collectedByKind[kind] = (collectedByKind[kind] ?? 0) + pawYield;

        if (cleared.tile.catId) {
          const targetCatId = cleared.tile.catId;
          const targetCat = CAT_BY_ID.get(targetCatId);
          if (targetCat) {
            if (!collection[targetCatId]) {
              pawProgress[targetCatId] =
                (pawProgress[targetCatId] ?? 0) + pawPoints;
            } else {
              catXp[targetCatId] = Math.min(
                PAW_XP_MAX_CAP,
                (catXp[targetCatId] ?? 0) + pawPoints,
              );
            }
          }
          for (const equippedId of this.state.equippedCatIds) {
            if (!collection[equippedId]) continue;
            const eqCat = CAT_BY_ID.get(equippedId);
            if (eqCat && eqCat.element === kind) {
              catXp[equippedId] = Math.min(
                PAW_XP_MAX_CAP,
                (catXp[equippedId] ?? 0) + BASE_PAW_POINTS,
              );
            }
          }
        } else {
          // Legacy / manual test grids without catId
          for (const cat of CAT_CATALOG) {
            if (cat.element !== kind) continue;
            if (!collection[cat.id]) {
              pawProgress[cat.id] = (pawProgress[cat.id] ?? 0) + pawPoints;
            } else {
              catXp[cat.id] = Math.min(
                PAW_XP_MAX_CAP,
                (catXp[cat.id] ?? 0) + pawPoints,
              );
            }
          }
        }

        for (const equippedId of this.state.equippedCatIds) {
          if (opts.spentAbilityCatId === equippedId) continue;
          const cat = CAT_BY_ID.get(equippedId);
          if (!cat) continue;
          const gain = cat.element === kind ? 2 : 1;
          const cap = cat.ability.active.chargeCost;
          abilityCharges[equippedId] = Math.min(
            cap,
            (abilityCharges[equippedId] ?? 0) + gain,
          );
        }
      }
    }

    const newlyUnlocked = [...this.state.newlyUnlockedCatIds];
    const residentCatIds = [...this.state.residentCatIds];
    const battleTeamIds = [...this.state.battleTeamIds];
    let unlockedAnyCat = false;

    for (const cat of CAT_CATALOG) {
      if (
        !collection[cat.id] &&
        (pawProgress[cat.id] ?? 0) >= cat.pawUnlockTarget
      ) {
        unlockedAnyCat = true;
        const surplus = Math.max(
          0,
          (pawProgress[cat.id] ?? 0) - cat.pawUnlockTarget,
        );
        pawProgress[cat.id] = cat.pawUnlockTarget;
        if (surplus > 0) {
          catXp[cat.id] = Math.min(
            PAW_XP_MAX_CAP,
            (catXp[cat.id] ?? 0) + surplus,
          );
        }
        collection[cat.id] = {
          id: cat.id,
          count: 1,
          shards: 0,
          level: 1,
          unlockedVia: 'paws',
        };
        if (!newlyUnlocked.includes(cat.id)) {
          newlyUnlocked.push(cat.id);
        }
        if (
          residentCatIds.length < GAME_CONFIG.economy.maxResidentCats &&
          !residentCatIds.includes(cat.id)
        ) {
          residentCatIds.push(cat.id);
        }
        if (battleTeamIds.length < 4 && !battleTeamIds.includes(cat.id)) {
          battleTeamIds.push(cat.id);
        }
      }
    }

    const scoreEarned = Math.round(rawScore);
    const movesLeft = opts.decrementMove
      ? Math.max(0, this.state.level.movesLeft - 1)
      : this.state.level.movesLeft;
    const movesUsed = opts.decrementMove
      ? this.state.level.movesUsed + 1
      : this.state.level.movesUsed;

    const nextLevelState: LevelState = {
      ...this.state.level,
      movesLeft,
      movesUsed,
      score: this.state.level.score + scoreEarned,
      collectedByKind,
      hazards: nextHazards,
      clearedBlockersByKind,
      specialsTriggered,
      status: 'playing',
    };
    nextLevelState.status = evaluateLevelStatus(levelDef, nextLevelState);

    let rawCoins =
      clearedTileCount * GAME_CONFIG.economy.coinsPerClearedTile * homeCoinMult;
    let spins = this.state.spins;
    let highestUnlockedLevel = this.state.highestUnlockedLevel;
    let clearedLevelIds = this.state.clearedLevelIds;
    let levelStars = this.state.levelStars ?? {};
    let ownedHomeItems = this.state.ownedHomeItems;
    let ownedDiscs = this.state.ownedDiscs ?? { [STARTER_DISC_ID]: { id: STARTER_DISC_ID, tier: 1 } };

    if (nextLevelState.status === 'won') {
      const candidateNext = Math.min(LEVELS.length, levelDef.id + 1);
      if (candidateNext > highestUnlockedLevel) {
        const completedBiome = levelDef.id % 10 === 0 ? levelDef.id / 10 : 0;
        const canCrossBiome =
          completedBiome === 0 ||
          hasUnlockBiomesFlag() ||
          Boolean(this.state.biomeBossCleared[completedBiome]);
        if (canCrossBiome) {
          highestUnlockedLevel = candidateNext;
        }
      }
      const earnedStars = computeLevelStars(levelDef, nextLevelState.score);
      if (earnedStars > 0) {
        const prevBest = levelStars[levelDef.id] ?? 0;
        if (earnedStars > prevBest) {
          levelStars = { ...levelStars, [levelDef.id]: earnedStars as 1 | 2 | 3 };
        }
      }
      if (!clearedLevelIds.includes(levelDef.id)) {
        spins += levelDef.rewardSpins;
        clearedLevelIds = [...clearedLevelIds, levelDef.id];
        rawCoins +=
          levelDef.rewardSpins *
          GAME_CONFIG.economy.levelFirstClearCoinMultiplier *
          homeCoinMult;
      } else {
        rawCoins += GAME_CONFIG.economy.levelRepeatWinCoins * homeCoinMult;
      }
      // Deterministic unlock path: 15 campaign stars gifts MeowStation 1 console + Starter Disc!
      if (
        getTotalLevelStars(levelStars) >= ARCADE_STAR_UNLOCK_THRESHOLD &&
        !ownedHomeItems[PS1_CONSOLE_ITEM_ID]
      ) {
        ownedHomeItems = {
          ...ownedHomeItems,
          [PS1_CONSOLE_ITEM_ID]: { id: PS1_CONSOLE_ITEM_ID, tier: 1 },
        };
        if (!ownedDiscs[STARTER_DISC_ID]) {
          ownedDiscs = {
            ...ownedDiscs,
            [STARTER_DISC_ID]: { id: STARTER_DISC_ID, tier: 1 },
          };
        }
      }
    }

    const coinsEarned = Math.round(rawCoins);

    let finalBoard: BoardGrid = initialResult.board;
    if (
      nextLevelState.status === 'playing' &&
      findValidMoves(finalBoard, options.minMatch, nextHazards).length === 0
    ) {
      finalBoard = shuffleBoard(finalBoard, options, this.rng, nextHazards);
    }

    const finalResult: SwapResult = {
      ...initialResult,
      board: finalBoard,
      hazards: nextHazards,
    };

    const nextHomeBonuses = unlockedAnyCat
      ? computeCatHomeBonuses({
          collection,
          unlockedHomes: this.state.unlockedHomes,
          equippedHomeId: this.state.equippedHomeId,
          ownedHomeItems: this.state.ownedHomeItems,
          placedItems: this.state.placedItems,
        })
      : homeBonuses;

    this.state = {
      ...this.state,
      board: finalBoard,
      boardMutationSeq: this.state.boardMutationSeq + 1,
      selected: null,
      level: nextLevelState,
      highestUnlockedLevel,
      clearedLevelIds,
      levelStars,
      spins,
      coins: this.state.coins + coinsEarned,
      collection,
      pawProgress,
      catXp,
      battleTeamIds,
      abilityCharges,
      ownedHomeItems,
      ownedDiscs,
      residentCatIds,
      homeBonuses: nextHomeBonuses,
      newlyUnlockedCatIds: newlyUnlocked,
      lastSwapResult: finalResult,
      lastCombo: finalResult.steps.length,
      lastCleared: finalResult.totalCleared,
    };

    this.persist();
    this.emit();
  }

  public equipCat(catId: string, slotIndex?: number): boolean {
    if (!this.state.collection[catId]) {
      return false;
    }

    const maxSlots = GAME_CONFIG.gacha.maxEquippedCats;
    const equipped = [...this.state.equippedCatIds];
    const existingIndex = equipped.indexOf(catId);

    if (existingIndex !== -1) {
      if (
        slotIndex !== undefined &&
        slotIndex >= 0 &&
        slotIndex < equipped.length &&
        slotIndex !== existingIndex
      ) {
        const tmp = equipped[slotIndex];
        equipped[slotIndex] = catId;
        equipped[existingIndex] = tmp;
        this.state = { ...this.state, equippedCatIds: equipped };
        this.persist();
        this.emit();
      }
      return true;
    }

    if (
      slotIndex !== undefined &&
      slotIndex >= 0 &&
      slotIndex < maxSlots
    ) {
      if (slotIndex < equipped.length) {
        equipped[slotIndex] = catId;
      } else {
        equipped.push(catId);
      }
    } else if (equipped.length < maxSlots) {
      equipped.push(catId);
    } else {
      equipped[maxSlots - 1] = catId;
    }

    const abilityCharges = {
      ...this.state.abilityCharges,
      [catId]: this.state.abilityCharges[catId] ?? 0,
    };

    this.state = {
      ...this.state,
      equippedCatIds: equipped,
      abilityCharges,
    };
    this.persist();
    this.emit();
    return true;
  }

  public unequipCat(catId: string): boolean {
    if (!this.state.equippedCatIds.includes(catId)) {
      return false;
    }
    this.state = {
      ...this.state,
      equippedCatIds: this.state.equippedCatIds.filter((id) => id !== catId),
    };
    this.persist();
    this.emit();
    return true;
  }

  public upgradeCat(catId: string): boolean {
    const owned = this.state.collection[catId];
    if (!owned) return false;

    const upgraded = upgradeOwnedCat(owned);
    if (!upgraded) return false;

    const nextCollection = {
      ...this.state.collection,
      [catId]: upgraded,
    };
    const homeBonuses = computeCatHomeBonuses({
      collection: nextCollection,
      unlockedHomes: this.state.unlockedHomes,
      equippedHomeId: this.state.equippedHomeId,
      ownedHomeItems: this.state.ownedHomeItems,
      placedItems: this.state.placedItems,
    });

    this.state = {
      ...this.state,
      collection: nextCollection,
      homeBonuses,
    };
    this.persist();
    this.emit();
    return true;
  }

  public acknowledgeUnlocks(): void {
    if (this.state.newlyUnlockedCatIds.length === 0) return;
    this.state = { ...this.state, newlyUnlockedCatIds: [] };
    this.persist();
    this.emit();
  }

  public async watchAdForSpin(
    adapter: RewardedAdAdapter,
  ): Promise<RewardedAdResult> {
    const result = await adapter.showRewardedVideo('gacha_spin');
    if (result.status === 'rewarded') {
      const reward =
        result.rewardAmount > 0
          ? result.rewardAmount
          : getRewardAmountForPlacement('gacha_spin');
      this.state = {
        ...this.state,
        spins: this.state.spins + reward,
      };
      this.persist();
      this.emit();
    }
    return result;
  }

  public async watchAdForExtraMoves(
    adapter: RewardedAdAdapter,
  ): Promise<RewardedAdResult> {
    if (this.state.level.status !== 'lost' || this.state.usedExtraMovesAd) {
      return {
        status: 'unavailable',
        placement: 'extra_moves',
        rewardAmount: 0,
        errorMessage: 'Extra moves ad is only available once after losing',
      };
    }

    const result = await adapter.showRewardedVideo('extra_moves');
    if (result.status === 'rewarded') {
      const reward =
        result.rewardAmount > 0
          ? result.rewardAmount
          : getRewardAmountForPlacement('extra_moves');
      this.state = {
        ...this.state,
        usedExtraMovesAd: true,
        level: {
          ...this.state.level,
          movesLeft: this.state.level.movesLeft + reward,
          status: 'playing',
        },
      };
      this.persist();
      this.emit();
    }
    return result;
  }

  public buySpinWithCoins(count = 1): boolean {
    if (!Number.isInteger(count) || count < 1) {
      return false;
    }
    const homeBonuses = computeCatHomeBonuses(this.state);
    const unitCost = getEffectiveSpinCoinCost(homeBonuses.gachaDiscountPct);
    const totalCost = count * unitCost;
    if (this.state.coins < totalCost) {
      return false;
    }
    this.state = {
      ...this.state,
      coins: this.state.coins - totalCost,
      spins: this.state.spins + count,
      homeBonuses,
    };
    this.persist();
    this.emit();
    return true;
  }

  public equipHome(homeId: string): boolean {
    if (!HOME_BY_ID.has(homeId) || !this.state.unlockedHomes[homeId]) {
      return false;
    }
    const homeBonuses = computeCatHomeBonuses({
      collection: this.state.collection,
      unlockedHomes: this.state.unlockedHomes,
      equippedHomeId: homeId,
      ownedHomeItems: this.state.ownedHomeItems,
      placedItems: this.state.placedItems,
    });
    this.state = {
      ...this.state,
      equippedHomeId: homeId,
      homeBonuses,
    };
    this.persist();
    this.emit();
    return true;
  }

  public placeHomeItem(slotId: RoomSlotId, itemId: string): boolean {
    const slotSpec = ROOM_SLOT_BY_ID.get(slotId);
    const itemDef = FURNISHING_BY_ID.get(itemId);
    if (!slotSpec || !itemDef || !this.state.ownedHomeItems[itemId]) {
      return false;
    }
    if (itemDef.kind !== slotSpec.category) {
      return false;
    }

    const nextPlaced: Partial<Record<RoomSlotId, string>> = {};
    for (const [key, existingId] of Object.entries(this.state.placedItems)) {
      if (existingId && existingId !== itemId && key !== slotId) {
        nextPlaced[key as RoomSlotId] = existingId;
      }
    }
    nextPlaced[slotId] = itemId;

    const homeBonuses = computeCatHomeBonuses({
      collection: this.state.collection,
      unlockedHomes: this.state.unlockedHomes,
      equippedHomeId: this.state.equippedHomeId,
      ownedHomeItems: this.state.ownedHomeItems,
      placedItems: nextPlaced,
    });

    this.state = {
      ...this.state,
      placedItems: nextPlaced,
      homeBonuses,
    };
    this.persist();
    this.emit();
    return true;
  }

  public removeHomeItem(slotId: RoomSlotId): boolean {
    if (!this.state.placedItems[slotId]) {
      return false;
    }
    const nextPlaced: Partial<Record<RoomSlotId, string>> = {
      ...this.state.placedItems,
    };
    delete nextPlaced[slotId];

    const homeBonuses = computeCatHomeBonuses({
      collection: this.state.collection,
      unlockedHomes: this.state.unlockedHomes,
      equippedHomeId: this.state.equippedHomeId,
      ownedHomeItems: this.state.ownedHomeItems,
      placedItems: nextPlaced,
    });

    this.state = {
      ...this.state,
      placedItems: nextPlaced,
      homeBonuses,
    };
    this.persist();
    this.emit();
    return true;
  }

  public moveHomeItem(fromSlotId: RoomSlotId, toSlotId: RoomSlotId): boolean {
    if (fromSlotId === toSlotId) return false;
    const fromSpec = ROOM_SLOT_BY_ID.get(fromSlotId);
    const toSpec = ROOM_SLOT_BY_ID.get(toSlotId);
    if (!fromSpec || !toSpec || fromSpec.category !== toSpec.category) {
      return false;
    }
    const fromItemId = this.state.placedItems[fromSlotId];
    if (!fromItemId) {
      return false;
    }

    const toItemId = this.state.placedItems[toSlotId];
    const nextPlaced: Partial<Record<RoomSlotId, string>> = {
      ...this.state.placedItems,
      [toSlotId]: fromItemId,
    };
    if (toItemId) {
      nextPlaced[fromSlotId] = toItemId;
    } else {
      delete nextPlaced[fromSlotId];
    }

    const homeBonuses = computeCatHomeBonuses({
      collection: this.state.collection,
      unlockedHomes: this.state.unlockedHomes,
      equippedHomeId: this.state.equippedHomeId,
      ownedHomeItems: this.state.ownedHomeItems,
      placedItems: nextPlaced,
    });

    this.state = {
      ...this.state,
      placedItems: nextPlaced,
      homeBonuses,
    };
    this.persist();
    this.emit();
    return true;
  }

  public setResidentCats(catIds: string[]): boolean {
    const sanitized = Array.from(
      new Set(
        catIds.filter(
          (id): id is string =>
            typeof id === 'string' && Boolean(this.state.collection[id]),
        ),
      ),
    ).slice(0, GAME_CONFIG.economy.maxResidentCats);

    this.state = {
      ...this.state,
      residentCatIds: sanitized,
    };
    this.persist();
    this.emit();
    return true;
  }

  public pull(count: 1 | 10): PullEntry[] | null {
    const cost =
      count === 1
        ? GAME_CONFIG.gacha.singlePullCostSpins
        : GAME_CONFIG.gacha.tenPullCostSpins;

    if (this.state.spins < cost) {
      return null;
    }

    const batch = performPulls(
      count,
      STANDARD_BANNER,
      this.state.pity,
      this.state.collection,
      this.rng,
      {
        ownedHomeItems: this.state.ownedHomeItems,
        unlockedHomes: this.state.unlockedHomes,
        ownedDiscs: this.state.ownedDiscs,
      },
    );

    const newlyUnlocked = [...this.state.newlyUnlockedCatIds];
    const residentCatIds = [...this.state.residentCatIds];
    const battleTeamIds = [...this.state.battleTeamIds];

    for (const entry of batch.entries) {
      if (entry.isNew && entry.cat) {
        if (!newlyUnlocked.includes(entry.cat.id)) {
          newlyUnlocked.push(entry.cat.id);
        }
        if (
          residentCatIds.length < GAME_CONFIG.economy.maxResidentCats &&
          !residentCatIds.includes(entry.cat.id)
        ) {
          residentCatIds.push(entry.cat.id);
        }
        if (battleTeamIds.length < 4 && !battleTeamIds.includes(entry.cat.id)) {
          battleTeamIds.push(entry.cat.id);
        }
      }
    }

    const featuredEntry = selectFeaturedPullEntry(batch.entries);
    const { slices, targetIndex } = buildRouletteSlices(
      featuredEntry.item,
      UNIFIED_ROULETTE_POOL,
      this.rng,
      GAME_CONFIG.gacha.rouletteSliceCount,
    );
    this.wheelSpinSeq++;
    const lastWheelSpin: WheelSpinResult = {
      spinId: this.wheelSpinSeq,
      entries: batch.entries,
      featuredEntry,
      slices,
      targetIndex,
    };

    const homeBonuses = computeCatHomeBonuses({
      collection: batch.collection,
      unlockedHomes: batch.unlockedHomes,
      equippedHomeId: this.state.equippedHomeId,
      ownedHomeItems: batch.ownedHomeItems,
      placedItems: this.state.placedItems,
    });

    this.state = {
      ...this.state,
      spins: this.state.spins - cost,
      coins: this.state.coins + batch.totalCoinsGranted,
      pity: batch.pity,
      collection: batch.collection,
      ownedHomeItems: batch.ownedHomeItems,
      unlockedHomes: batch.unlockedHomes,
      ownedDiscs: batch.ownedDiscs,
      residentCatIds,
      battleTeamIds,
      homeBonuses,
      lastPulls: batch.entries,
      lastWheelSpin,
      newlyUnlockedCatIds: newlyUnlocked,
    };

    this.persist();
    this.emit();
    return batch.entries;
  }

  public setBattleTeam(catIds: string[]): boolean {
    const sanitized = Array.from(
      new Set(
        catIds.filter(
          (id): id is string =>
            typeof id === 'string' && Boolean(this.state.collection[id]),
        ),
      ),
    ).slice(0, 4);

    if (sanitized.length === 0) {
      return false;
    }

    this.state = {
      ...this.state,
      battleTeamIds: sanitized,
    };
    this.persist();
    this.emit();
    return true;
  }

  public isBiomeUnlocked(biomeIndex: number): boolean {
    if (!Number.isInteger(biomeIndex) || biomeIndex < 1 || biomeIndex > 6) {
      return false;
    }
    if (biomeIndex === 1) return true;
    if (hasUnlockBiomesFlag()) return true;
    return Boolean(this.state.biomeBossCleared[biomeIndex - 1]);
  }

  public canChallengeBiomeBoss(biomeIndex: number): boolean {
    if (!Number.isInteger(biomeIndex) || biomeIndex < 1 || biomeIndex > 6) {
      return false;
    }
    if (hasUnlockBiomesFlag()) return true;
    if (!this.isBiomeUnlocked(biomeIndex)) return false;
    const bossLevelId = biomeIndex * 10;
    return (
      this.state.clearedLevelIds.includes(bossLevelId) ||
      this.state.highestUnlockedLevel > bossLevelId ||
      Boolean(this.state.biomeBossCleared[biomeIndex])
    );
  }

  public recordBiomeBossVictory(
    biomeIndex: number,
    rewards: { coins: number; spins: number; bonusXp: number },
  ): boolean {
    if (!Number.isInteger(biomeIndex) || biomeIndex < 1 || biomeIndex > 6) {
      return false;
    }
    const coinsReward = Math.max(0, Math.trunc(rewards.coins));
    const spinsReward = Math.max(0, Math.trunc(rewards.spins));
    const bonusXpReward = Math.max(0, Math.trunc(rewards.bonusXp));

    const biomeBossCleared: Record<number, boolean> = {
      ...this.state.biomeBossCleared,
      [biomeIndex]: true,
    };

    const catXp: Record<string, number> = { ...this.state.catXp };
    if (bonusXpReward > 0) {
      const team =
        this.state.battleTeamIds.length > 0
          ? this.state.battleTeamIds
          : this.state.equippedCatIds.length > 0
            ? this.state.equippedCatIds
            : Object.keys(this.state.collection);
      for (const catId of team) {
        if (!this.state.collection[catId]) continue;
        catXp[catId] = Math.min(
          PAW_XP_MAX_CAP,
          (catXp[catId] ?? 0) + bonusXpReward,
        );
      }
    }

    let highestUnlockedLevel = this.state.highestUnlockedLevel;
    const bossLevelId = biomeIndex * 10;
    if (
      this.state.clearedLevelIds.includes(bossLevelId) ||
      highestUnlockedLevel >= bossLevelId
    ) {
      highestUnlockedLevel = Math.min(
        LEVELS.length,
        Math.max(highestUnlockedLevel, bossLevelId + 1),
      );
    }

    this.state = {
      ...this.state,
      biomeBossCleared,
      catXp,
      coins: this.state.coins + coinsReward,
      spins: this.state.spins + spinsReward,
      highestUnlockedLevel,
    };
    this.persist();
    this.emit();
    return true;
  }

  public isArcadeUnlocked(): boolean {
    if (this.state.ownedHomeItems[PS1_CONSOLE_ITEM_ID]) return true;
    if (getTotalLevelStars(this.state.levelStars) >= ARCADE_STAR_UNLOCK_THRESHOLD) {
      return true;
    }
    return false;
  }

  public unlockArcadeDemo(): void {
    const ownedHomeItems = {
      ...this.state.ownedHomeItems,
      [PS1_CONSOLE_ITEM_ID]: this.state.ownedHomeItems[PS1_CONSOLE_ITEM_ID] ?? {
        id: PS1_CONSOLE_ITEM_ID,
        tier: 1,
      },
    };
    const ownedDiscs: Record<string, OwnedGameDisc> = {
      ...(this.state.ownedDiscs ?? {}),
    };
    for (const id of GAME_DISC_BY_ID.keys()) {
      if (!ownedDiscs[id]) ownedDiscs[id] = { id, tier: 1 };
    }
    const placedItems = { ...this.state.placedItems };
    if (!placedItems.toy_nook) {
      placedItems.toy_nook = PS1_CONSOLE_ITEM_ID;
    }
    this.state = {
      ...this.state,
      ownedHomeItems,
      ownedDiscs,
      placedItems,
      homeBonuses: computeCatHomeBonuses({
        collection: this.state.collection,
        unlockedHomes: this.state.unlockedHomes,
        equippedHomeId: this.state.equippedHomeId,
        ownedHomeItems,
        placedItems,
      }),
    };
    this.persist();
    this.emit();
  }

  public refreshArcadeWindow(nowMs = Date.now()): void {
    const lockedUntil = this.state.arcadeLockedUntilMs;
    const resetAt = this.state.arcadeResetAtMs;
    const shouldUnlock = lockedUntil !== null && nowMs >= lockedUntil;
    const shouldResetWindow = resetAt !== null && nowMs >= resetAt;

    if (shouldUnlock || shouldResetWindow) {
      this.activeArcadeRunDiscId = null;
      this.state = {
        ...this.state,
        arcadeLives: GAME_CONFIG.arcade.maxLives,
        arcadeLockedUntilMs: null,
        arcadeResetAtMs: null,
      };
      this.persist();
      this.emit();
    }
  }

  public canPlayArcade(discId: string, nowMs = Date.now()): boolean {
    this.refreshArcadeWindow(nowMs);
    if (!GAME_DISC_BY_ID.has(discId)) return false;
    if (!this.state.ownedDiscs?.[discId]) return false;
    if (
      this.state.arcadeLockedUntilMs !== null &&
      nowMs < this.state.arcadeLockedUntilMs
    ) {
      return false;
    }
    return this.state.arcadeLives > 0;
  }

  public startArcadeRun(discId: string, nowMs = Date.now()): boolean {
    if (!this.canPlayArcade(discId, nowMs)) {
      return false;
    }
    const nextLives = Math.max(0, this.state.arcadeLives - 1);
    const nextResetAt =
      this.state.arcadeResetAtMs ?? nowMs + GAME_CONFIG.arcade.lockoutMs;
    const nextLockedUntil =
      nextLives === 0 ? nextResetAt : this.state.arcadeLockedUntilMs;

    this.activeArcadeRunDiscId = discId;
    this.state = {
      ...this.state,
      arcadeLives: nextLives,
      arcadeResetAtMs: nextResetAt,
      arcadeLockedUntilMs: nextLockedUntil,
    };
    this.persist();
    this.emit();
    return true;
  }

  public recordArcadeGameResult(
    discId: string,
    score: number,
    options?: { won?: boolean; nowMs?: number },
  ): { coins: number; spins: number; isNewBest: boolean; won: boolean; locked: boolean } {
    const nowMs = options?.nowMs ?? Date.now();
    this.refreshArcadeWindow(nowMs);

    const disc = GAME_DISC_BY_ID.get(discId);
    if (!disc) {
      return { coins: 0, spins: 0, isNewBest: false, won: false, locked: true };
    }

    let livesAfterLaunch = this.state.arcadeLives;
    let resetAtAfterLaunch = this.state.arcadeResetAtMs;
    let lockedUntilAfterLaunch = this.state.arcadeLockedUntilMs;

    if (this.activeArcadeRunDiscId === discId) {
      this.activeArcadeRunDiscId = null;
    } else {
      if (!this.canPlayArcade(discId, nowMs)) {
        return {
          coins: 0,
          spins: 0,
          isNewBest: false,
          won: false,
          locked: true,
        };
      }
      livesAfterLaunch = Math.max(0, livesAfterLaunch - 1);
      resetAtAfterLaunch =
        resetAtAfterLaunch ?? nowMs + GAME_CONFIG.arcade.lockoutMs;
      if (livesAfterLaunch === 0) {
        lockedUntilAfterLaunch = resetAtAfterLaunch;
      }
    }

    const ownedDiscs = this.state.ownedDiscs ?? {};
    const tier = ownedDiscs[discId]?.tier ?? 1;
    const safeScore = Math.max(0, Math.trunc(score));
    const reward = computeArcadeReward(disc, safeScore, tier);
    const won =
      options?.won !== undefined
        ? Boolean(options.won)
        : safeScore >= disc.spinScoreTarget;

    const spinsEarned = won ? 1 : 0;
    let nextLives = livesAfterLaunch;
    let nextLockedUntil = lockedUntilAfterLaunch;
    let nextResetAt = resetAtAfterLaunch;

    if (won) {
      // Refund the 1 launch life (capped at maxLives) and lock for 24h ("until tomorrow")
      nextLives = Math.min(GAME_CONFIG.arcade.maxLives, livesAfterLaunch + 1);
      nextLockedUntil = nowMs + GAME_CONFIG.arcade.lockoutMs;
      nextResetAt = nextLockedUntil;
    } else if (nextLives === 0) {
      nextLockedUntil = nextResetAt ?? nowMs + GAME_CONFIG.arcade.lockoutMs;
    }

    const prevHigh = this.state.discHighScores?.[discId] ?? 0;
    const isNewBest = safeScore > prevHigh;
    const nextHighScores = {
      ...(this.state.discHighScores ?? {}),
      [discId]: isNewBest ? safeScore : prevHigh,
    };

    this.state = {
      ...this.state,
      coins: this.state.coins + reward.coins,
      spins: this.state.spins + spinsEarned,
      discHighScores: nextHighScores,
      totalArcadePlays: (this.state.totalArcadePlays ?? 0) + 1,
      arcadeLives: nextLives,
      arcadeLockedUntilMs: nextLockedUntil,
      arcadeResetAtMs: nextResetAt,
    };
    this.persist();
    this.emit();
    return {
      coins: reward.coins,
      spins: spinsEarned,
      isNewBest,
      won,
      locked: nextLockedUntil !== null && nowMs < nextLockedUntil,
    };
  }

  public shuffleCurrentBoard(): void {
    const levelDef = getLevelById(this.state.level.levelId);
    const options = getBoardOptionsForLevel(levelDef, this.state.level.hazards);
    const shuffled = shuffleBoard(
      this.state.board,
      options,
      this.rng,
      this.state.level.hazards,
    );
    const swapResult: SwapResult = {
      valid: true,
      steps: [],
      totalCleared: 0,
      board: shuffled,
    };

    this.state = {
      ...this.state,
      board: shuffled,
      boardMutationSeq: this.state.boardMutationSeq + 1,
      selected: null,
      lastSwapResult: swapResult,
    };
    this.persist();
    this.emit();
  }

  public persist(): void {
    if (this.skipStorage) return;
    if (typeof window === 'undefined' || !window.localStorage) return;

    try {
      const payload: PersistedSaveData = {
        version: 4,
        locale: this.state.locale,
        highestUnlockedLevel: this.state.highestUnlockedLevel,
        clearedLevelIds: this.state.clearedLevelIds,
        levelStars: this.state.levelStars ?? {},
        spins: this.state.spins,
        coins: this.state.coins,
        pity: this.state.pity,
        collection: this.state.collection,
        pawProgress: this.state.pawProgress,
        catXp: this.state.catXp,
        biomeBossCleared: this.state.biomeBossCleared,
        battleTeamIds: this.state.battleTeamIds,
        equippedCatIds: this.state.equippedCatIds,
        currentLevelId: this.state.level.levelId,
        unlockedHomes: this.state.unlockedHomes,
        equippedHomeId: this.state.equippedHomeId,
        ownedHomeItems: this.state.ownedHomeItems,
        ownedDiscs: this.state.ownedDiscs ?? {},
        discHighScores: this.state.discHighScores ?? {},
        totalArcadePlays: this.state.totalArcadePlays ?? 0,
        arcadeLives: this.state.arcadeLives,
        arcadeLockedUntilMs: this.state.arcadeLockedUntilMs,
        arcadeResetAtMs: this.state.arcadeResetAtMs,
        placedItems: this.state.placedItems,
        residentCatIds: this.state.residentCatIds,
      };
      window.localStorage.setItem(
        GAME_CONFIG.storageKey,
        JSON.stringify(payload),
      );
    } catch {
      // Ignore storage errors
    }
  }

  public load(): boolean {
    if (this.skipStorage) return false;
    if (typeof window === 'undefined' || !window.localStorage) return false;

    try {
      const raw = window.localStorage.getItem(GAME_CONFIG.storageKey);
      if (!raw) return false;

      const parsed = JSON.parse(raw) as Partial<PersistedSaveData>;
      if (
        !parsed ||
        (parsed.version !== 2 && parsed.version !== 3 && parsed.version !== 4)
      ) {
        return false;
      }

      const collection =
        parsed.collection && Object.keys(parsed.collection).length > 0
          ? parsed.collection
          : createStarterCollection();

      const equippedCatIds = Array.isArray(parsed.equippedCatIds)
        ? Array.from(
            new Set(
              parsed.equippedCatIds.filter(
                (id): id is string =>
                  typeof id === 'string' && Boolean(collection[id]),
              ),
            ),
          ).slice(0, GAME_CONFIG.gacha.maxEquippedCats)
        : ['cat_tabby'];

      const coins =
        typeof parsed.coins === 'number' && Number.isFinite(parsed.coins)
          ? Math.max(0, Math.trunc(parsed.coins))
          : GAME_CONFIG.economy.startingCoins;

      const unlockedHomes: Record<string, OwnedHome> = createStarterHomes();
      if (parsed.unlockedHomes && typeof parsed.unlockedHomes === 'object') {
        for (const [homeId, rawHome] of Object.entries(parsed.unlockedHomes)) {
          if (!HOME_BY_ID.has(homeId) || !rawHome || typeof rawHome !== 'object') {
            continue;
          }
          unlockedHomes[homeId] = {
            id: homeId,
            tier: clampItemTier((rawHome as Partial<OwnedHome>).tier),
          };
        }
      }

      const equippedHomeId =
        typeof parsed.equippedHomeId === 'string' &&
        unlockedHomes[parsed.equippedHomeId]
          ? parsed.equippedHomeId
          : STARTER_HOME_ID;

      const ownedHomeItems: Record<string, OwnedHomeItem> = {};
      if (parsed.ownedHomeItems && typeof parsed.ownedHomeItems === 'object') {
        for (const [itemId, rawItem] of Object.entries(parsed.ownedHomeItems)) {
          if (
            !FURNISHING_BY_ID.has(itemId) ||
            !rawItem ||
            typeof rawItem !== 'object'
          ) {
            continue;
          }
          ownedHomeItems[itemId] = {
            id: itemId,
            tier: clampItemTier((rawItem as Partial<OwnedHomeItem>).tier),
          };
        }
      }

      const ownedDiscs: Record<string, OwnedGameDisc> = {
        [STARTER_DISC_ID]: { id: STARTER_DISC_ID, tier: 1 },
      };
      if (parsed.ownedDiscs && typeof parsed.ownedDiscs === 'object') {
        for (const [discId, rawDisc] of Object.entries(parsed.ownedDiscs)) {
          if (!GAME_DISC_BY_ID.has(discId) || !rawDisc || typeof rawDisc !== 'object') {
            continue;
          }
          ownedDiscs[discId] = {
            id: discId,
            tier: clampItemTier((rawDisc as Partial<OwnedGameDisc>).tier),
          };
        }
      }

      const levelStars: Record<number, 1 | 2 | 3> = {};
      if (parsed.levelStars && typeof parsed.levelStars === 'object') {
        for (const [lvlKey, starVal] of Object.entries(parsed.levelStars)) {
          const num = Number(lvlKey);
          if (Number.isInteger(num) && (starVal === 1 || starVal === 2 || starVal === 3)) {
            levelStars[num] = starVal;
          }
        }
      }

      const discHighScores: Record<string, number> = {};
      if (parsed.discHighScores && typeof parsed.discHighScores === 'object') {
        for (const [dKey, sVal] of Object.entries(parsed.discHighScores)) {
          if (GAME_DISC_BY_ID.has(dKey) && typeof sVal === 'number' && Number.isFinite(sVal)) {
            discHighScores[dKey] = Math.max(0, Math.trunc(sVal));
          }
        }
      }

      const placedItems: Partial<Record<RoomSlotId, string>> = {};
      const usedPlacedIds = new Set<string>();
      if (parsed.placedItems && typeof parsed.placedItems === 'object') {
        for (const [slotKey, itemId] of Object.entries(parsed.placedItems)) {
          if (typeof itemId !== 'string' || usedPlacedIds.has(itemId)) {
            continue;
          }
          const slotSpec = ROOM_SLOT_BY_ID.get(slotKey as RoomSlotId);
          const itemDef = FURNISHING_BY_ID.get(itemId);
          if (!slotSpec || !itemDef || !ownedHomeItems[itemId]) {
            continue;
          }
          if (itemDef.kind !== slotSpec.category) {
            continue;
          }
          placedItems[slotSpec.id] = itemId;
          usedPlacedIds.add(itemId);
        }
      }

      const residentCatIds = Array.isArray(parsed.residentCatIds)
        ? Array.from(
            new Set(
              parsed.residentCatIds.filter(
                (id): id is string =>
                  typeof id === 'string' && Boolean(collection[id]),
              ),
            ),
          ).slice(0, GAME_CONFIG.economy.maxResidentCats)
        : [];

      const homeBonuses = computeCatHomeBonuses({
        collection,
        unlockedHomes,
        equippedHomeId,
        ownedHomeItems,
        placedItems,
      });

      const highestUnlockedLevel = Math.max(
        1,
        Math.min(LEVELS.length, parsed.highestUnlockedLevel ?? 1),
      );
      const currentLevelId = Math.max(
        1,
        Math.min(highestUnlockedLevel, parsed.currentLevelId ?? 1),
      );
      const levelDef = getLevelById(currentLevelId);
      const passives = aggregateEquippedPassives(
        equippedCatIds,
        collection,
        CAT_BY_ID,
      );
      const levelState = createInitialLevelState(
        levelDef,
        passives.bonusMoves + homeBonuses.extraMoves,
      );
      const board = createInitialPlayableBoard(
        getBoardOptionsForLevel(levelDef, levelState.hazards),
        this.rng,
        levelState.hazards,
      );

      const abilityCharges = buildInitialAbilityCharges(
        equippedCatIds,
        homeBonuses.startingCharge,
      );

      const pawProgress = {
        ...createInitialPawProgress(),
        ...(parsed.pawProgress ?? {}),
      };

      const catXp = createInitialCatXp();
      if (parsed.catXp && typeof parsed.catXp === 'object') {
        for (const [catId, rawXp] of Object.entries(parsed.catXp)) {
          if (
            CAT_BY_ID.has(catId) &&
            typeof rawXp === 'number' &&
            Number.isFinite(rawXp)
          ) {
            catXp[catId] = Math.max(
              0,
              Math.min(PAW_XP_MAX_CAP, Math.trunc(rawXp)),
            );
          }
        }
      }

      const biomeBossCleared: Record<number, boolean> = {};
      if (
        parsed.biomeBossCleared &&
        typeof parsed.biomeBossCleared === 'object'
      ) {
        for (const [bKey, val] of Object.entries(parsed.biomeBossCleared)) {
          const bNum = Number(bKey);
          if (Number.isInteger(bNum) && bNum >= 1 && bNum <= 6 && val === true) {
            biomeBossCleared[bNum] = true;
          }
        }
      }
      if (parsed.version === 2 || parsed.version === 3 || !parsed.biomeBossCleared) {
        for (let b = 1; b <= 6; b++) {
          if (highestUnlockedLevel > b * 10) {
            biomeBossCleared[b] = true;
          }
        }
      }

      const sanitizedTeam = Array.isArray(parsed.battleTeamIds)
        ? Array.from(
            new Set(
              parsed.battleTeamIds.filter(
                (id): id is string =>
                  typeof id === 'string' && Boolean(collection[id]),
              ),
            ),
          ).slice(0, 4)
        : [];
      const battleTeamIds =
        sanitizedTeam.length > 0
          ? sanitizedTeam
          : equippedCatIds.length > 0
            ? [...equippedCatIds]
            : Object.keys(collection).slice(0, 4);

      const arcadeLives =
        typeof parsed.arcadeLives === 'number' &&
        Number.isFinite(parsed.arcadeLives)
          ? Math.max(
              0,
              Math.min(
                GAME_CONFIG.arcade.maxLives,
                Math.trunc(parsed.arcadeLives),
              ),
            )
          : GAME_CONFIG.arcade.maxLives;

      const sanitizeTs = (val: unknown): number | null =>
        typeof val === 'number' && Number.isFinite(val) && val >= 0
          ? Math.trunc(val)
          : null;

      const arcadeLockedUntilMs = sanitizeTs(parsed.arcadeLockedUntilMs);
      const arcadeResetAtMs = sanitizeTs(parsed.arcadeResetAtMs);

      const nextLocale =
        !hasExplicitUrlLang() &&
        (parsed.locale === 'en' || parsed.locale === 'ru')
          ? parsed.locale
          : this.state.locale;

      this.state = {
        ...this.state,
        locale: nextLocale,
        board,
        boardMutationSeq: this.state.boardMutationSeq + 1,
        selected: null,
        level: levelState,
        highestUnlockedLevel,
        clearedLevelIds: Array.isArray(parsed.clearedLevelIds)
          ? parsed.clearedLevelIds
          : [],
        levelStars,
        usedExtraMovesAd: false,
        spins: typeof parsed.spins === 'number' ? Math.max(0, parsed.spins) : 0,
        coins,
        pity: parsed.pity ?? this.state.pity,
        collection,
        pawProgress,
        catXp,
        biomeBossCleared,
        battleTeamIds,
        equippedCatIds,
        abilityCharges,
        unlockedHomes,
        equippedHomeId,
        ownedHomeItems,
        ownedDiscs,
        discHighScores,
        totalArcadePlays:
          typeof parsed.totalArcadePlays === 'number' && Number.isFinite(parsed.totalArcadePlays)
            ? Math.max(0, Math.trunc(parsed.totalArcadePlays))
            : 0,
        arcadeLives,
        arcadeLockedUntilMs,
        arcadeResetAtMs,
        placedItems,
        residentCatIds,
        homeBonuses,
        lastPulls: [],
        lastWheelSpin: null,
        newlyUnlockedCatIds: [],
        lastSwapResult: null,
        lastCombo: 0,
        lastCleared: 0,
      };
      this.refreshArcadeWindow(Date.now());
      return true;
    } catch {
      return false;
    }
  }
}
