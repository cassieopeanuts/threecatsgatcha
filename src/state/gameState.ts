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
  PullEntry,
  SwapResult,
  TileKind,
} from '../core/types.ts';
import {
  aggregateEquippedPassives,
  resolveActiveSkillEffect,
} from '../gacha/abilities.ts';
import { CAT_BY_ID, CAT_CATALOG, STANDARD_BANNER } from '../gacha/catalog.ts';
import { performPulls, upgradeOwnedCat } from '../gacha/roller.ts';
import { detectInitialLocale, type Locale } from '../i18n/index.ts';

type Listener = (snapshot: GameSnapshot) => void;

export interface GameStoreOptions {
  rng?: Rng;
  skipStorage?: boolean;
  initialLocale?: Locale;
}

interface PersistedSaveData {
  version: 2;
  locale: Locale;
  highestUnlockedLevel: number;
  clearedLevelIds: number[];
  spins: number;
  pity: GameSnapshot['pity'];
  collection: Record<string, OwnedCat>;
  pawProgress: Record<string, number>;
  equippedCatIds: string[];
  currentLevelId: number;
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

function getBoardOptionsForLevel(level: LevelDefinition): BoardOptions {
  return {
    rows: level.rows,
    cols: level.cols,
    minMatch: GAME_CONFIG.board.minMatch,
    tileKinds: GAME_CONFIG.board.tileKinds,
  };
}

export class GameStore {
  private state: GameSnapshot;
  private readonly listeners = new Set<Listener>();
  private readonly rng: Rng;
  private readonly skipStorage: boolean;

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
    const levelDef = getLevelById(1);
    const passives = aggregateEquippedPassives(
      equippedCatIds,
      collection,
      CAT_BY_ID,
    );
    const levelState = createInitialLevelState(levelDef, passives.bonusMoves);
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
      pity: { sinceSR: 0, sinceSSR: 0, totalPulls: 0 },
      collection,
      pawProgress: createInitialPawProgress(),
      equippedCatIds,
      abilityCharges: { cat_tabby: 0 },
      lastPulls: [],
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
    const passives = aggregateEquippedPassives(
      this.state.equippedCatIds,
      this.state.collection,
      CAT_BY_ID,
    );
    const levelState = createInitialLevelState(levelDef, passives.bonusMoves);
    const board = createInitialPlayableBoard(
      getBoardOptionsForLevel(levelDef),
      this.rng,
    );

    const abilityCharges: Record<string, number> = {};
    for (const catId of this.state.equippedCatIds) {
      abilityCharges[catId] = 0;
    }

    this.state = {
      ...this.state,
      board,
      boardMutationSeq: this.state.boardMutationSeq + 1,
      selected: null,
      level: levelState,
      usedExtraMovesAd: false,
      abilityCharges,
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

    for (const step of initialResult.steps) {
      const comboMultiplier =
        1 + (step.comboIndex - 1) * GAME_CONFIG.rewards.comboMultiplierStep;

      for (const cleared of step.clearedTiles) {
        const kind = cleared.tile.kind;
        const elementBoost = passives.elementScoreBoosts[kind] ?? 0;
        rawScore +=
          GAME_CONFIG.rewards.scorePerTile *
          comboMultiplier *
          passives.scoreMultiplier *
          (1 + elementBoost);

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
    for (const cat of CAT_CATALOG) {
      if (!collection[cat.id] && (pawProgress[cat.id] ?? 0) >= cat.pawUnlockTarget) {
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
      }
    }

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

    this.state = {
      ...this.state,
      board: finalBoard,
      boardMutationSeq: this.state.boardMutationSeq + 1,
      selected: null,
      level: nextLevelState,
      highestUnlockedLevel,
      clearedLevelIds,
      spins,
      collection,
      pawProgress,
      abilityCharges,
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

    this.state = {
      ...this.state,
      collection: {
        ...this.state.collection,
        [catId]: upgraded,
      },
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
    );

    const newlyUnlocked = [...this.state.newlyUnlockedCatIds];
    for (const entry of batch.entries) {
      if (entry.isNew && !newlyUnlocked.includes(entry.cat.id)) {
        newlyUnlocked.push(entry.cat.id);
      }
    }

    this.state = {
      ...this.state,
      spins: this.state.spins - cost,
      pity: batch.pity,
      collection: batch.collection,
      lastPulls: batch.entries,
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
        version: 2,
        locale: this.state.locale,
        highestUnlockedLevel: this.state.highestUnlockedLevel,
        clearedLevelIds: this.state.clearedLevelIds,
        spins: this.state.spins,
        pity: this.state.pity,
        collection: this.state.collection,
        pawProgress: this.state.pawProgress,
        equippedCatIds: this.state.equippedCatIds,
        currentLevelId: this.state.level.levelId,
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
      if (!parsed || parsed.version !== 2) return false;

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
      const levelState = createInitialLevelState(levelDef, passives.bonusMoves);
      const board = createInitialPlayableBoard(
        getBoardOptionsForLevel(levelDef),
        this.rng,
      );

      const abilityCharges: Record<string, number> = {};
      for (const catId of equippedCatIds) {
        abilityCharges[catId] = 0;
      }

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
        pity: parsed.pity ?? this.state.pity,
        collection,
        pawProgress,
        equippedCatIds,
        abilityCharges,
        lastPulls: [],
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
