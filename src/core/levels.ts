import type {
  LevelDefinition,
  LevelObjective,
  LevelState,
  TileKind,
} from './types.ts';

export const LEVELS: readonly LevelDefinition[] = [
  {
    id: 1,
    nameKey: 'level.1.name',
    subtitleKey: 'level.1.subtitle',
    rows: 8,
    cols: 8,
    maxMoves: 15,
    objectives: [
      { type: 'collect_paw', kind: 'sun', target: 10 },
      { type: 'collect_paw', kind: 'berry', target: 10 },
      { type: 'score', target: 600 },
    ],
    rewardSpins: 2,
  },
  {
    id: 2,
    nameKey: 'level.2.name',
    subtitleKey: 'level.2.subtitle',
    rows: 8,
    cols: 8,
    maxMoves: 16,
    objectives: [
      { type: 'collect_paw', kind: 'mint', target: 12 },
      { type: 'collect_paw', kind: 'sky', target: 12 },
      { type: 'score', target: 1000 },
    ],
    rewardSpins: 2,
  },
  {
    id: 3,
    nameKey: 'level.3.name',
    subtitleKey: 'level.3.subtitle',
    rows: 8,
    cols: 8,
    maxMoves: 16,
    objectives: [
      { type: 'collect_paw', kind: 'berry', target: 16 },
      { type: 'collect_paw', kind: 'plum', target: 14 },
      { type: 'score', target: 1400 },
    ],
    rewardSpins: 3,
  },
  {
    id: 4,
    nameKey: 'level.4.name',
    subtitleKey: 'level.4.subtitle',
    rows: 8,
    cols: 8,
    maxMoves: 15,
    objectives: [
      { type: 'collect_paw', kind: 'sky', target: 18 },
      { type: 'collect_paw', kind: 'sun', target: 16 },
      { type: 'score', target: 1800 },
    ],
    rewardSpins: 3,
  },
  {
    id: 5,
    nameKey: 'level.5.name',
    subtitleKey: 'level.5.subtitle',
    rows: 8,
    cols: 8,
    maxMoves: 15,
    objectives: [
      { type: 'collect_paw', kind: 'mint', target: 16 },
      { type: 'collect_paw', kind: 'berry', target: 16 },
      { type: 'collect_paw', kind: 'plum', target: 16 },
      { type: 'score', target: 2200 },
    ],
    rewardSpins: 4,
  },
  {
    id: 6,
    nameKey: 'level.6.name',
    subtitleKey: 'level.6.subtitle',
    rows: 8,
    cols: 8,
    maxMoves: 14,
    objectives: [
      { type: 'collect_paw', kind: 'sun', target: 22 },
      { type: 'collect_paw', kind: 'plum', target: 22 },
      { type: 'score', target: 3000 },
    ],
    rewardSpins: 5,
  },
  {
    id: 7,
    nameKey: 'level.7.name',
    subtitleKey: 'level.7.subtitle',
    rows: 8,
    cols: 8,
    maxMoves: 16,
    objectives: [
      { type: 'collect_paw', kind: 'mint', target: 20 },
      { type: 'collect_paw', kind: 'sky', target: 18 },
      { type: 'score', target: 3400 },
    ],
    rewardSpins: 5,
  },
  {
    id: 8,
    nameKey: 'level.8.name',
    subtitleKey: 'level.8.subtitle',
    rows: 8,
    cols: 8,
    maxMoves: 16,
    objectives: [
      { type: 'collect_paw', kind: 'berry', target: 22 },
      { type: 'collect_paw', kind: 'sun', target: 20 },
      { type: 'score', target: 3800 },
    ],
    rewardSpins: 6,
  },
  {
    id: 9,
    nameKey: 'level.9.name',
    subtitleKey: 'level.9.subtitle',
    rows: 8,
    cols: 8,
    maxMoves: 15,
    objectives: [
      { type: 'collect_paw', kind: 'plum', target: 22 },
      { type: 'collect_paw', kind: 'sky', target: 20 },
      { type: 'collect_paw', kind: 'mint', target: 18 },
      { type: 'score', target: 4200 },
    ],
    rewardSpins: 6,
  },
  {
    id: 10,
    nameKey: 'level.10.name',
    subtitleKey: 'level.10.subtitle',
    rows: 8,
    cols: 8,
    maxMoves: 15,
    objectives: [
      { type: 'collect_paw', kind: 'sun', target: 24 },
      { type: 'collect_paw', kind: 'berry', target: 24 },
      { type: 'collect_paw', kind: 'plum', target: 24 },
      { type: 'score', target: 5000 },
    ],
    rewardSpins: 8,
  },
];

export function getLevelById(levelId: number): LevelDefinition {
  return LEVELS.find((lvl) => lvl.id === levelId) ?? LEVELS[0];
}

export function createEmptyCollectedMap(): Record<TileKind, number> {
  return {
    sun: 0,
    mint: 0,
    berry: 0,
    sky: 0,
    plum: 0,
  };
}

export function createInitialLevelState(
  level: LevelDefinition,
  bonusMoves = 0,
): LevelState {
  const effectiveMaxMoves = Math.max(1, level.maxMoves + Math.max(0, bonusMoves));
  return {
    levelId: level.id,
    movesLeft: effectiveMaxMoves,
    movesUsed: 0,
    maxMoves: effectiveMaxMoves,
    score: 0,
    collectedByKind: createEmptyCollectedMap(),
    status: 'playing',
  };
}

export function getObjectiveProgress(
  obj: LevelObjective,
  state: LevelState,
): { current: number; target: number } {
  if (obj.type === 'score') {
    return {
      current: Math.min(state.score, obj.target),
      target: obj.target,
    };
  }
  return {
    current: Math.min(state.collectedByKind[obj.kind] ?? 0, obj.target),
    target: obj.target,
  };
}

export function isObjectiveMet(
  obj: LevelObjective,
  state: LevelState,
): boolean {
  if (obj.type === 'score') {
    return state.score >= obj.target;
  }
  return (state.collectedByKind[obj.kind] ?? 0) >= obj.target;
}

export function areAllObjectivesMet(
  level: LevelDefinition,
  state: LevelState,
): boolean {
  return level.objectives.every((obj) => isObjectiveMet(obj, state));
}

export function evaluateLevelStatus(
  level: LevelDefinition,
  state: LevelState,
): LevelState['status'] {
  if (areAllObjectivesMet(level, state)) {
    return 'won';
  }
  if (state.movesLeft <= 0) {
    return 'lost';
  }
  return 'playing';
}
