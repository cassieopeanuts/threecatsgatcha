import { GAME_CONFIG } from '../config.ts';
import type {
  AdPlacement,
  RewardedAdAdapter,
  RewardedAdResult,
} from './types.ts';

export interface SimulatedAdPresentationContext {
  placement: AdPlacement;
  durationMs: number;
  rewardAmount: number;
  complete: () => void;
  closeEarly: () => void;
  fail: (errorMessage?: string) => void;
}

export type SimulatedAdPresenter = (
  context: SimulatedAdPresentationContext,
) => void | (() => void);

export interface SimulatedYandexAdsOptions {
  durationMs?: number;
  fastMode?: boolean;
  fastDurationMs?: number;
  available?: boolean;
  forceOutcome?: 'rewarded' | 'closed_early' | 'error';
  errorMessage?: string;
  presenter?: SimulatedAdPresenter;
}

export function getRewardAmountForPlacement(placement: AdPlacement): number {
  return placement === 'extra_moves'
    ? GAME_CONFIG.gacha.extraMovesPerAd
    : GAME_CONFIG.gacha.spinsPerAd;
}

export class SimulatedYandexAdsAdapter implements RewardedAdAdapter {
  public readonly providerId = 'yandex-simulated';

  private durationMs: number;
  private fastMode: boolean;
  private fastDurationMs: number;
  private available: boolean;
  private forceOutcome?: 'rewarded' | 'closed_early' | 'error';
  private errorMessage?: string;
  private presenter?: SimulatedAdPresenter;

  constructor(options: SimulatedYandexAdsOptions = {}) {
    this.durationMs = options.durationMs ?? 2500;
    this.fastMode = options.fastMode ?? false;
    this.fastDurationMs = options.fastDurationMs ?? 350;
    this.available = options.available ?? true;
    this.forceOutcome = options.forceOutcome;
    this.errorMessage = options.errorMessage;
    this.presenter = options.presenter;
  }

  public setFastMode(enabled: boolean): void {
    this.fastMode = enabled;
  }

  public setDurationMs(durationMs: number): void {
    this.durationMs = Math.max(0, durationMs);
  }

  public setPresenter(presenter?: SimulatedAdPresenter): void {
    this.presenter = presenter;
  }

  public setAvailable(available: boolean): void {
    this.available = available;
  }

  public setForceOutcome(
    outcome?: 'rewarded' | 'closed_early' | 'error',
    errorMessage?: string,
  ): void {
    this.forceOutcome = outcome;
    this.errorMessage = errorMessage;
  }

  public getEffectiveDurationMs(): number {
    return this.fastMode ? this.fastDurationMs : this.durationMs;
  }

  public async isAvailable(): Promise<boolean> {
    return this.available;
  }

  public async showRewardedVideo(
    placement: AdPlacement,
  ): Promise<RewardedAdResult> {
    if (!this.available) {
      return {
        status: 'unavailable',
        placement,
        rewardAmount: 0,
        errorMessage: 'Simulated ad provider is unavailable',
      };
    }

    const rewardAmount = getRewardAmountForPlacement(placement);

    if (this.forceOutcome === 'error') {
      return {
        status: 'error',
        placement,
        rewardAmount: 0,
        errorMessage: this.errorMessage ?? 'Simulated ad playback error',
      };
    }

    if (this.forceOutcome === 'closed_early') {
      return {
        status: 'closed_early',
        placement,
        rewardAmount: 0,
      };
    }

    const effectiveDuration = this.getEffectiveDurationMs();

    if (this.presenter) {
      return new Promise<RewardedAdResult>((resolve) => {
        let settled = false;
        let cleanup: void | (() => void);

        const finish = (result: RewardedAdResult): void => {
          if (settled) return;
          settled = true;
          if (typeof cleanup === 'function') {
            cleanup();
          }
          resolve(result);
        };

        cleanup = this.presenter!({
          placement,
          durationMs: effectiveDuration,
          rewardAmount,
          complete: () =>
            finish({
              status: 'rewarded',
              placement,
              rewardAmount,
            }),
          closeEarly: () =>
            finish({
              status: 'closed_early',
              placement,
              rewardAmount: 0,
            }),
          fail: (err) =>
            finish({
              status: 'error',
              placement,
              rewardAmount: 0,
              errorMessage: err ?? 'Ad playback failed',
            }),
        });
      });
    }

    if (effectiveDuration > 0) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, effectiveDuration);
      });
    }

    return {
      status: 'rewarded',
      placement,
      rewardAmount,
    };
  }
}
