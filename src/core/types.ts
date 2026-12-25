import type { Locale, TranslationKey } from '../i18n/types.ts';

export type TileKind = 'sun' | 'mint' | 'berry' | 'sky' | 'plum';
export type PawType = TileKind;

export interface CellCoord {
  row: number;
  col: number;
}

export interface Tile {
  id: number;
  kind: TileKind;
}

export type BoardGrid = (Tile | null)[][];

export interface MatchGroup {
  kind: TileKind;
  cells: CellCoord[];
}

export interface ClearedTileInfo {
  coord: CellCoord;
  tile: Tile;
}

export interface CascadeStep {
  matches: MatchGroup[];
  clearedCount: number;
  clearedTiles: ClearedTileInfo[];
  comboIndex: number;
  gridAfterRefill: BoardGrid;
}

export interface SwapResult {
  valid: boolean;
  steps: CascadeStep[];
  totalCleared: number;
  board: BoardGrid;
}

export type BoardEffectKind =
  | 'clear_row'
  | 'clear_color'
  | 'bomb_3x3'
  | 'convert_color'
  | 'shuffle_board';

export type LevelObjective =
  | { type: 'score'; target: number }
  | { type: 'collect_paw'; kind: TileKind; target: number };

export interface LevelDefinition {
  id: number;
  nameKey: TranslationKey;
  subtitleKey: TranslationKey;
  rows: number;
  cols: number;
  maxMoves: number;
  objectives: LevelObjective[];
  rewardSpins: number;
}

export interface LevelState {
  levelId: number;
  movesLeft: number;
  movesUsed: number;
  maxMoves: number;
  score: number;
  collectedByKind: Record<TileKind, number>;
  status: 'playing' | 'won' | 'lost';
}

export type Rarity = 'common' | 'rare' | 'sr' | 'ssr';

export type PassiveBonusKind =
  | 'score_multiplier'
  | 'bonus_moves'
  | 'paw_yield_boost'
  | 'element_score_boost';

export type ActiveSkillKind =
  | 'clear_row'
  | 'clear_color'
  | 'bomb_3x3'
  | 'convert_color'
  | 'add_moves';

export interface CatAbility {
  id: string;
  nameKey: TranslationKey;
  descriptionKey: TranslationKey;
  passive: {
    kind: PassiveBonusKind;
    targetKind?: TileKind;
    baseValue: number;
    perLevelValue: number;
  };
  active: {
    kind: ActiveSkillKind;
    targetKind?: TileKind;
    chargeCost: number;
    basePower: number;
  };
}

export interface CatDefinition {
  id: string;
  name: string;
  rarity: Rarity;
  element: TileKind;
  symbol: string;
  tagline: string;
  nameKey: TranslationKey;
  breedKey: TranslationKey;
  coatKey: TranslationKey;
  taglineKey: TranslationKey;
  pawUnlockTarget: number;
  ability: CatAbility;
}

export interface BannerDefinition {
  id: string;
  name: string;
  rates: Record<Rarity, number>;
  pool: string[];
  featuredIds: string[];
}

export interface PullEntry {
  cat: CatDefinition;
  isNew: boolean;
  shardsGranted: number;
  triggeredPity: 'none' | 'sr' | 'ssr';
}

export interface GachaPityState {
  sinceSR: number;
  sinceSSR: number;
  totalPulls: number;
}

export interface OwnedCat {
  id: string;
  count: number;
  shards: number;
  level: number;
  unlockedVia: 'gacha' | 'paws' | 'starter';
}

export interface GameSnapshot {
  locale: Locale;
  activeTab: 'play' | 'gacha' | 'collection';
  board: BoardGrid;
  boardMutationSeq: number;
  selected: CellCoord | null;
  level: LevelState;
  highestUnlockedLevel: number;
  clearedLevelIds: number[];
  usedExtraMovesAd: boolean;
  spins: number;
  pity: GachaPityState;
  collection: Record<string, OwnedCat>;
  pawProgress: Record<string, number>;
  equippedCatIds: string[];
  abilityCharges: Record<string, number>;
  lastPulls: PullEntry[];
  newlyUnlockedCatIds: string[];
  lastSwapResult: SwapResult | null;
  lastCombo: number;
  lastCleared: number;
}
