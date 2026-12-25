export type TileKind = 'sun' | 'mint' | 'berry' | 'sky' | 'plum';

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

export interface CascadeStep {
  matches: MatchGroup[];
  clearedCount: number;
  comboIndex: number;
  gridAfterRefill: BoardGrid;
}

export interface SwapResult {
  valid: boolean;
  steps: CascadeStep[];
  totalCleared: number;
  board: BoardGrid;
}

export type Rarity = 'common' | 'rare' | 'sr' | 'ssr';

export interface CatDefinition {
  id: string;
  name: string;
  rarity: Rarity;
  element: TileKind;
  symbol: string;
  tagline: string;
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
}

export interface GameSnapshot {
  board: BoardGrid;
  selected: CellCoord | null;
  score: number;
  coins: number;
  moves: number;
  lastCombo: number;
  lastCleared: number;
  pity: GachaPityState;
  collection: Record<string, OwnedCat>;
  lastPulls: PullEntry[];
}
