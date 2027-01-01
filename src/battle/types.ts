import type { TileKind } from '../core/types.ts';

export type BattleRank = 1 | 2 | 3 | 4;
export type BattleSide = 'player' | 'enemy';
export type ResolveState = 'normal' | 'heroic' | 'rattled';
export type BattleOutcome = 'ongoing' | 'victory' | 'defeat';

export interface BattleSkill {
  id: string;
  nameRu: string;
  nameEn: string;
  descRu: string;
  descEn: string;
  usableRanks: readonly BattleRank[];
  targetRanks: readonly BattleRank[];
  targetSide: 'enemy' | 'ally' | 'self';
  powerMult: number;
  stressDelta: number;
  healRatio: number;
  pushPull?: number;
  aoe?: boolean;
  cooldown: number;
}

export interface BattleActorState {
  id: string;
  nameRu: string;
  nameEn: string;
  side: BattleSide;
  catId: string;
  element: TileKind;
  rank: BattleRank;
  hp: number;
  maxHp: number;
  attack: number;
  defense: number;
  speed: number;
  critPct: number;
  stress: number;
  resolveState: ResolveState;
  isBoss?: boolean;
  skills: BattleSkill[];
  cooldowns: Record<string, number>;
}

export interface BattleActionEvent {
  targetId: string;
  damage: number;
  healed: number;
  stressDelta: number;
  isCrit: boolean;
  shiftedFromRank?: BattleRank;
  shiftedToRank?: BattleRank;
  triggeredResolve?: ResolveState;
  defeated?: boolean;
}

export interface BattleActionResult {
  valid: boolean;
  reason?: string;
  actorId: string;
  skillId: string;
  events: BattleActionEvent[];
  roundChanged: boolean;
  outcome: BattleOutcome;
}

export interface BattleLogEntry {
  round: number;
  kind: 'player' | 'enemy' | 'resolve' | 'system';
  textRu: string;
  textEn: string;
}

export interface BiomeEnemySpec {
  id: string;
  nameRu: string;
  nameEn: string;
  catId: string;
  element: TileKind;
  rank: BattleRank;
  maxHp: number;
  attack: number;
  defense: number;
  speed: number;
  critPct: number;
  isBoss?: boolean;
  skills: BattleSkill[];
}

export interface BiomeEncounterDef {
  biomeIndex: 1 | 2 | 3 | 4 | 5 | 6;
  titleRu: string;
  titleEn: string;
  subtitleRu: string;
  subtitleEn: string;
  boss: BiomeEnemySpec;
  guards: readonly BiomeEnemySpec[];
  rewards: {
    coins: number;
    spins: number;
    bonusXp: number;
  };
  themePalette: {
    skyHex: string;
    floorHex: string;
    accentHex: string;
    fogHex: string;
  };
}

export interface BattleState {
  biomeIndex: 1 | 2 | 3 | 4 | 5 | 6;
  encounter: BiomeEncounterDef;
  round: number;
  turnQueue: string[];
  activeActorId: string | null;
  actors: BattleActorState[];
  outcome: BattleOutcome;
  log: BattleLogEntry[];
  lastAction: BattleActionResult | null;
}
