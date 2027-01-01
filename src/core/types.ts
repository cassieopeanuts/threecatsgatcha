import type { Locale, TranslationKey } from '../i18n/types.ts';

export type TileKind = 'sun' | 'mint' | 'berry' | 'sky' | 'plum';
export type PawType = TileKind;
export type TileSpecial = 'none' | 'line_h' | 'line_v' | 'bomb' | 'prism';

export type BlockerKind = 'ice' | 'crate' | 'yarn_lock' | 'honey' | 'crust';

export interface CellHazard {
  blocked?: boolean;
  blocker?: BlockerKind;
  layers?: number;
}

export type HazardGrid = (CellHazard | null)[][];

export interface CellCoord {
  row: number;
  col: number;
}

export interface Tile {
  id: number;
  kind: TileKind;
  catId?: string;
  special?: TileSpecial;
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
  hazardsAfterStep?: HazardGrid;
  clearedBlockersByKind?: Partial<Record<BlockerKind, number>>;
  specialsTriggered?: number;
}

export interface SwapResult {
  valid: boolean;
  steps: CascadeStep[];
  totalCleared: number;
  board: BoardGrid;
  hazards?: HazardGrid;
  clearedBlockersByKind?: Partial<Record<BlockerKind, number>>;
  specialsTriggered?: number;
}

export type BoardEffectKind =
  | 'clear_row'
  | 'clear_color'
  | 'bomb_3x3'
  | 'convert_color'
  | 'shuffle_board';

export type LevelObjective =
  | { type: 'score'; target: number }
  | { type: 'collect_paw'; kind: TileKind; target: number }
  | { type: 'clear_blocker'; blocker: BlockerKind; target: number }
  | { type: 'trigger_special'; target: number };

export interface LevelDefinition {
  id: number;
  nameKey: TranslationKey;
  subtitleKey: TranslationKey;
  rows: number;
  cols: number;
  maxMoves: number;
  objectives: LevelObjective[];
  rewardSpins: number;
  hazards?: HazardGrid;
  chapter?: number;
  starThresholds?: readonly [number, number, number];
  badgeKind?: 'normal' | 'hard' | 'boss';
  titleRu?: string;
  titleEn?: string;
}

export interface LevelState {
  levelId: number;
  movesLeft: number;
  movesUsed: number;
  maxMoves: number;
  score: number;
  collectedByKind: Record<TileKind, number>;
  hazards: HazardGrid;
  clearedBlockersByKind: Record<BlockerKind, number>;
  specialsTriggered: number;
  status: 'playing' | 'won' | 'lost';
}

export type Rarity = 'common' | 'rare' | 'sr' | 'ssr';

export type CatalogItemKind =
  | 'cat'
  | 'furniture'
  | 'scratcher'
  | 'toy'
  | 'home'
  | 'disc';

export type RoomSlotCategory = 'furniture' | 'scratcher' | 'toy';

export type RoomSlotId =
  | 'furn_left'
  | 'furn_right'
  | 'scratch_left'
  | 'scratch_right'
  | 'toy_center'
  | 'toy_nook';

export interface HomeItemBonuses {
  extraMoves: number;
  scoreMultiplierPct: number;
  coinBonusPct: number;
  startingCharge: number;
  gachaDiscountPct: number;
}

export interface OwnedHome {
  id: string;
  tier: number;
}

export interface OwnedHomeItem {
  id: string;
  tier: number;
}

export interface OwnedGameDisc {
  id: string;
  tier: number;
}

export interface HomeDefinition {
  id: string;
  kind: 'home';
  rarity: Rarity;
  nameKey: TranslationKey;
  descKey: TranslationKey;
  comfortValue: number;
  bonuses: HomeItemBonuses;
}

export interface FurnishingDefinition {
  id: string;
  kind: RoomSlotCategory;
  rarity: Rarity;
  nameKey: TranslationKey;
  descKey: TranslationKey;
  comfortValue: number;
  bonuses: HomeItemBonuses;
}

export type UnifiedCatalogItem =
  | {
      kind: 'cat';
      id: string;
      rarity: Rarity;
      cat: CatDefinition;
    }
  | {
      kind: 'home';
      id: string;
      rarity: Rarity;
      home: HomeDefinition;
    }
  | {
      kind: RoomSlotCategory;
      id: string;
      rarity: Rarity;
      furnishing: FurnishingDefinition;
    }
  | {
      kind: 'disc';
      id: string;
      rarity: Rarity;
      discTitleRu: string;
      discTitleEn: string;
      discDescRu: string;
      discDescEn: string;
      accentHex: string;
    };

export interface RouletteSlice {
  index: number;
  item: UnifiedCatalogItem;
  rarity: Rarity;
}

export interface CatHomeBonusSummary {
  comfort: number;
  comfortMoveTier: 0 | 1 | 2;
  extraMoves: number;
  scoreMultiplierPct: number;
  coinBonusPct: number;
  startingCharge: number;
  gachaDiscountPct: number;
}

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
  cat?: CatDefinition;
  rarity: Rarity;
  item: UnifiedCatalogItem;
  isNew: boolean;
  shardsGranted: number;
  coinsGranted: number;
  upgradedTier: number | null;
  triggeredPity: 'none' | 'sr' | 'ssr';
}

export interface WheelSpinResult {
  spinId: number;
  entries: PullEntry[];
  featuredEntry: PullEntry;
  slices: RouletteSlice[];
  targetIndex: number;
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
  activeTab: 'play' | 'gacha' | 'home' | 'collection';
  board: BoardGrid;
  boardMutationSeq: number;
  selected: CellCoord | null;
  level: LevelState;
  highestUnlockedLevel: number;
  clearedLevelIds: number[];
  levelStars?: Record<number, 1 | 2 | 3>;
  usedExtraMovesAd: boolean;
  spins: number;
  coins: number;
  pity: GachaPityState;
  collection: Record<string, OwnedCat>;
  pawProgress: Record<string, number>;
  catXp: Record<string, number>;
  biomeBossCleared: Record<number, boolean>;
  battleTeamIds: string[];
  equippedCatIds: string[];
  abilityCharges: Record<string, number>;
  unlockedHomes: Record<string, OwnedHome>;
  equippedHomeId: string;
  ownedHomeItems: Record<string, OwnedHomeItem>;
  ownedDiscs?: Record<string, OwnedGameDisc>;
  discHighScores?: Record<string, number>;
  totalArcadePlays?: number;
  arcadeLives: number;
  arcadeLockedUntilMs: number | null;
  arcadeResetAtMs: number | null;
  placedItems: Partial<Record<RoomSlotId, string>>;
  residentCatIds: string[];
  homeBonuses: CatHomeBonusSummary;
  lastPulls: PullEntry[];
  lastWheelSpin: WheelSpinResult | null;
  newlyUnlockedCatIds: string[];
  lastSwapResult: SwapResult | null;
  lastCombo: number;
  lastCleared: number;
}
