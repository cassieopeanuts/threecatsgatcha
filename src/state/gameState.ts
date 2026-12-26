import { getRewardAmountForPlacement } from '../ads/simulatedYandexAdapter.ts';
import type { RewardedAdAdapter, RewardedAdResult } from '../ads/types.ts';
import { GAME_CONFIG } from '../config.ts';
import {
  applyBoardEffect,
  createInitialPlayableBoard,
  findValidMoves,
  shuffleBoard,
  trySwap,
  type BoardOptions,
} from '../core/board.ts';
import {
  createInitialLevelState,
  evaluateLevelStatus,
  getLevelById,
  LEVELS,
} from '../core/levels.ts';
import { createRng, type Rng } from '../core/rng.ts';
import type {
  BoardGrid,
  CellCoord,
  GameSnapshot,
  LevelDefinition,
  LevelState,
  OwnedCat,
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
  CAT_BY_ID,
  CAT_CATALOG,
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
  version: 2 | 3;
  locale: Locale;
  highestUnlockedLevel: number;
  clearedLevelIds: number[];
  spins: number;
  coins?: number;
  pity: GameSnapshot['pity'];
  collection: Record<string, OwnedCat>;
  pawProgress: Record<string, number>;
  equippedCatIds: string[];
  currentLevelId: number;
  unlockedHomes?: Record<string, OwnedHome>;
  equippedHomeId?: string;
  ownedHomeItems?: Record<string, OwnedHomeItem>;
  placedItems?: Partial<Record<RoomSlotId, string>>;
  residentCatIds?: string[];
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

function getBoardOptionsForLevel(level: LevelDefinition): BoardOptions {
  return {
    rows: level.rows,
    cols: level.cols,
    minMatch: GAME_CONFIG.board.minMatch,
    tileKinds: GAME_CONFIG.board.tileKinds,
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
      getBoardOptionsForLevel(levelDef),
      this.rng,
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
      usedExtraMovesAd: false,
      spins: 0,
      coins: GAME_CONFIG.economy.startingCoins,
      pity: { sinceSR: 0, sinceSSR: 0, totalPulls: 0 },
      collection,
      pawProgress: createInitialPawProgress(),
      equippedCatIds,
      abilityCharges: buildInitialAbilityCharges(
        equippedCatIds,
        homeBonuses.startingCharge,
      ),
      unlockedHomes,
      equippedHomeId,
      ownedHomeItems,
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
      getBoardOptionsForLevel(levelDef),
      this.rng,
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
    const options = getBoardOptionsForLevel(levelDef);
    const result = trySwap(this.state.board, a, b, options, this.rng);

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

    const options = getBoardOptionsForLevel(levelDef);
    const effectResult = applyBoardEffect(
      this.state.board,
      resolved.request,
      options,
      this.rng,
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
    const options = getBoardOptionsForLevel(levelDef);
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
    const collection: Record<string, OwnedCat> = Object.fromEntries(
      Object.entries(this.state.collection).map(([id, owned]) => [
        id,
        { ...owned },
      ]),
    );
    const pawProgress: Record<string, number> = { ...this.state.pawProgress };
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
        collectedByKind[kind] = (collectedByKind[kind] ?? 0) + pawYield;

        for (const cat of CAT_CATALOG) {
          if (!collection[cat.id] && cat.element === kind) {
            pawProgress[cat.id] = (pawProgress[cat.id] ?? 0) + pawYield;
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
    let unlockedAnyCat = false;

    for (const cat of CAT_CATALOG) {
      if (
        !collection[cat.id] &&
        (pawProgress[cat.id] ?? 0) >= cat.pawUnlockTarget
      ) {
        unlockedAnyCat = true;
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
      status: 'playing',
    };
    nextLevelState.status = evaluateLevelStatus(levelDef, nextLevelState);

    let rawCoins =
      clearedTileCount * GAME_CONFIG.economy.coinsPerClearedTile * homeCoinMult;
    let spins = this.state.spins;
    let highestUnlockedLevel = this.state.highestUnlockedLevel;
    let clearedLevelIds = this.state.clearedLevelIds;

    if (nextLevelState.status === 'won') {
      highestUnlockedLevel = Math.min(
        LEVELS.length,
        Math.max(highestUnlockedLevel, levelDef.id + 1),
      );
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
    }

    const coinsEarned = Math.round(rawCoins);

    let finalBoard: BoardGrid = initialResult.board;
    if (
      nextLevelState.status === 'playing' &&
      findValidMoves(finalBoard, options.minMatch).length === 0
    ) {
      finalBoard = shuffleBoard(finalBoard, options, this.rng);
    }

    const finalResult: SwapResult = {
      ...initialResult,
      board: finalBoard,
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
      spins,
      coins: this.state.coins + coinsEarned,
      collection,
      pawProgress,
      abilityCharges,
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
      },
    );

    const newlyUnlocked = [...this.state.newlyUnlockedCatIds];
    const residentCatIds = [...this.state.residentCatIds];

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
      residentCatIds,
      homeBonuses,
      lastPulls: batch.entries,
      lastWheelSpin,
      newlyUnlockedCatIds: newlyUnlocked,
    };

    this.persist();
    this.emit();
    return batch.entries;
  }

  public shuffleCurrentBoard(): void {
    const levelDef = getLevelById(this.state.level.levelId);
    const options = getBoardOptionsForLevel(levelDef);
    const shuffled = shuffleBoard(this.state.board, options, this.rng);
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
        version: 3,
        locale: this.state.locale,
        highestUnlockedLevel: this.state.highestUnlockedLevel,
        clearedLevelIds: this.state.clearedLevelIds,
        spins: this.state.spins,
        coins: this.state.coins,
        pity: this.state.pity,
        collection: this.state.collection,
        pawProgress: this.state.pawProgress,
        equippedCatIds: this.state.equippedCatIds,
        currentLevelId: this.state.level.levelId,
        unlockedHomes: this.state.unlockedHomes,
        equippedHomeId: this.state.equippedHomeId,
        ownedHomeItems: this.state.ownedHomeItems,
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
      if (!parsed || (parsed.version !== 2 && parsed.version !== 3)) {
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
        getBoardOptionsForLevel(levelDef),
        this.rng,
      );

      const abilityCharges = buildInitialAbilityCharges(
        equippedCatIds,
        homeBonuses.startingCharge,
      );

      const pawProgress = {
        ...createInitialPawProgress(),
        ...(parsed.pawProgress ?? {}),
      };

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
        usedExtraMovesAd: false,
        spins: typeof parsed.spins === 'number' ? Math.max(0, parsed.spins) : 0,
        coins,
        pity: parsed.pity ?? this.state.pity,
        collection,
        pawProgress,
        equippedCatIds,
        abilityCharges,
        unlockedHomes,
        equippedHomeId,
        ownedHomeItems,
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
      return true;
    } catch {
      return false;
    }
  }
}
