import { describe, expect, it } from 'vitest';
import { SimulatedYandexAdsAdapter } from '../../src/ads/simulatedYandexAdapter.ts';
import { createRng } from '../../src/core/rng.ts';
import type { BoardGrid, Tile, TileKind } from '../../src/core/types.ts';
import { GameStore } from '../../src/state/gameState.ts';

let adTestTileId = 50_000;
function tile(kind: TileKind): Tile {
  return { id: adTestTileId++, kind };
}

function overwriteGridWithPattern(grid: BoardGrid, rows: string[]): void {
  const map: Record<string, TileKind> = {
    s: 'sun',
    m: 'mint',
    b: 'berry',
    k: 'sky',
    p: 'plum',
  };
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r].length; c++) {
      grid[r][c] = tile(map[rows[r][c]]);
    }
  }
}

function driveStoreToLoss(store: GameStore): void {
  while (store.getSnapshot().level.status === 'playing') {
    overwriteGridWithPattern(store.getSnapshot().board, [
      'mmpkpmkp',
      'kpmmkpmk',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
      'mkpmkpmk',
      'pmkpmkpm',
      'kpmkpmkp',
    ]);
    const res = store.attemptSwap({ row: 0, col: 2 }, { row: 1, col: 2 });
    if (!res.valid) break;
  }
}

describe('SimulatedYandexAdsAdapter and GameStore ad integrations', () => {
  it('returns rewarded amounts (1 for gacha_spin, 5 for extra_moves) and 0 on closed_early, error, and unavailable', async () => {
    const adapter = new SimulatedYandexAdsAdapter({ durationMs: 0 });
    expect(adapter.providerId).toBe('yandex-simulated');
    expect(await adapter.isAvailable()).toBe(true);

    const spinRes = await adapter.showRewardedVideo('gacha_spin');
    expect(spinRes).toEqual({
      status: 'rewarded',
      placement: 'gacha_spin',
      rewardAmount: 1,
    });

    const movesRes = await adapter.showRewardedVideo('extra_moves');
    expect(movesRes).toEqual({
      status: 'rewarded',
      placement: 'extra_moves',
      rewardAmount: 5,
    });

    // closed_early via forceOutcome
    adapter.setForceOutcome('closed_early');
    const earlySpin = await adapter.showRewardedVideo('gacha_spin');
    expect(earlySpin.status).toBe('closed_early');
    expect(earlySpin.rewardAmount).toBe(0);

    // closed_early via presenter callback
    adapter.setForceOutcome(undefined);
    adapter.setPresenter((ctx) => {
      ctx.closeEarly();
    });
    const presenterEarly = await adapter.showRewardedVideo('extra_moves');
    expect(presenterEarly.status).toBe('closed_early');
    expect(presenterEarly.rewardAmount).toBe(0);

    // error outcome
    adapter.setPresenter(undefined);
    adapter.setForceOutcome('error', 'Network failure');
    const errRes = await adapter.showRewardedVideo('gacha_spin');
    expect(errRes.status).toBe('error');
    expect(errRes.rewardAmount).toBe(0);
    expect(errRes.errorMessage).toBe('Network failure');

    // unavailable outcome
    adapter.setForceOutcome(undefined);
    adapter.setAvailable(false);
    expect(await adapter.isAvailable()).toBe(false);
    const unavailRes = await adapter.showRewardedVideo('gacha_spin');
    expect(unavailRes.status).toBe('unavailable');
    expect(unavailRes.rewardAmount).toBe(0);
  });

  it('GameStore.watchAdForSpin increases spins only when rewarded', async () => {
    const store = new GameStore({ rng: createRng(1001), skipStorage: true });
    const adapter = new SimulatedYandexAdsAdapter({ durationMs: 0 });
    expect(store.getSnapshot().spins).toBe(0);

    // Closed early -> 0 spins added
    adapter.setForceOutcome('closed_early');
    const early = await store.watchAdForSpin(adapter);
    expect(early.status).toBe('closed_early');
    expect(store.getSnapshot().spins).toBe(0);

    // Error -> 0 spins added
    adapter.setForceOutcome('error');
    const err = await store.watchAdForSpin(adapter);
    expect(err.status).toBe('error');
    expect(store.getSnapshot().spins).toBe(0);

    // Unavailable -> 0 spins added
    adapter.setForceOutcome(undefined);
    adapter.setAvailable(false);
    const unavail = await store.watchAdForSpin(adapter);
    expect(unavail.status).toBe('unavailable');
    expect(store.getSnapshot().spins).toBe(0);

    // Rewarded -> +1 spin
    adapter.setAvailable(true);
    const rewarded = await store.watchAdForSpin(adapter);
    expect(rewarded.status).toBe('rewarded');
    expect(rewarded.rewardAmount).toBe(1);
    expect(store.getSnapshot().spins).toBe(1);
  });

  it('GameStore.watchAdForExtraMoves revives a lost attempt once with +5 moves and blocks repeat use until retry', async () => {
    const store = new GameStore({ rng: createRng(1002), skipStorage: true });
    const adapter = new SimulatedYandexAdsAdapter({ durationMs: 0 });

    // Refused while still playing
    const whilePlaying = await store.watchAdForExtraMoves(adapter);
    expect(whilePlaying.status).toBe('unavailable');
    expect(store.getSnapshot().usedExtraMovesAd).toBe(false);

    // Lose Level 1
    driveStoreToLoss(store);
    expect(store.getSnapshot().level.status).toBe('lost');
    expect(store.getSnapshot().level.movesLeft).toBe(0);

    // Early close keeps status as 'lost' and does NOT consume the one-time ad allowance
    adapter.setForceOutcome('closed_early');
    const earlyRevive = await store.watchAdForExtraMoves(adapter);
    expect(earlyRevive.status).toBe('closed_early');
    expect(store.getSnapshot().level.status).toBe('lost');
    expect(store.getSnapshot().usedExtraMovesAd).toBe(false);

    // Rewarded ad revives status to 'playing' with +5 moves
    adapter.setForceOutcome(undefined);
    const revived = await store.watchAdForExtraMoves(adapter);
    expect(revived.status).toBe('rewarded');
    expect(revived.rewardAmount).toBe(5);
    expect(store.getSnapshot().level.status).toBe('playing');
    expect(store.getSnapshot().level.movesLeft).toBe(5);
    expect(store.getSnapshot().usedExtraMovesAd).toBe(true);

    // Lose again in the same attempt -> second extra-moves ad is rejected
    driveStoreToLoss(store);
    expect(store.getSnapshot().level.status).toBe('lost');
    const secondAttempt = await store.watchAdForExtraMoves(adapter);
    expect(secondAttempt.status).toBe('unavailable');
    expect(store.getSnapshot().level.status).toBe('lost');
    expect(store.getSnapshot().level.movesLeft).toBe(0);

    // Retrying resets usedExtraMovesAd
    store.retryLevel();
    expect(store.getSnapshot().usedExtraMovesAd).toBe(false);
  });
});
