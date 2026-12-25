import { GAME_CONFIG } from '../config.ts';
import { createInitialBoard, trySwap } from '../core/board.ts';
import { createRng, type Rng } from '../core/rng.ts';
import type { CellCoord, GameSnapshot, PullEntry } from '../core/types.ts';
import { STANDARD_BANNER } from '../gacha/catalog.ts';
import { performPulls } from '../gacha/roller.ts';

type Listener = (snapshot: GameSnapshot) => void;

export class GameStore {
  private state: GameSnapshot;
  private readonly listeners = new Set<Listener>();
  private readonly rng: Rng;

  constructor(rng: Rng = createRng()) {
    this.rng = rng;
    this.state = {
      board: createInitialBoard(GAME_CONFIG.board, this.rng),
      selected: null,
      score: 0,
      coins: GAME_CONFIG.rewards.startingCoins,
      moves: 0,
      lastCombo: 0,
      lastCleared: 0,
      pity: { sinceSR: 0, sinceSSR: 0, totalPulls: 0 },
      collection: {},
      lastPulls: [],
    };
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

  public selectCell(coord: CellCoord): boolean {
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

    const result = trySwap(this.state.board, prev, coord, GAME_CONFIG.board, this.rng);
    if (!result.valid) {
      this.state = { ...this.state, selected: null };
      this.emit();
      return false;
    }

    const maxCombo = result.steps.length;
    const multiplier = 1 + (maxCombo - 1) * GAME_CONFIG.rewards.comboMultiplierStep;
    const coinsEarned = Math.round(
      result.totalCleared * GAME_CONFIG.rewards.coinsPerTile * multiplier,
    );
    const scoreEarned = coinsEarned * 10;

    this.state = {
      ...this.state,
      board: result.board,
      selected: null,
      moves: this.state.moves + 1,
      score: this.state.score + scoreEarned,
      coins: this.state.coins + coinsEarned,
      lastCombo: maxCombo,
      lastCleared: result.totalCleared,
    };
    this.emit();
    return true;
  }

  public pull(count: 1 | 10): PullEntry[] | null {
    const cost =
      count === 1 ? GAME_CONFIG.gacha.singlePullCost : GAME_CONFIG.gacha.tenPullCost;
    if (this.state.coins < cost) return null;

    const batch = performPulls(
      count,
      STANDARD_BANNER,
      this.state.pity,
      this.state.collection,
      this.rng,
    );

    this.state = {
      ...this.state,
      coins: this.state.coins - cost,
      pity: batch.pity,
      collection: batch.collection,
      lastPulls: batch.entries,
    };
    this.emit();
    return batch.entries;
  }

  public resetBoard(): void {
    this.state = {
      ...this.state,
      board: createInitialBoard(GAME_CONFIG.board, this.rng),
      selected: null,
      lastCombo: 0,
      lastCleared: 0,
    };
    this.emit();
  }
}
