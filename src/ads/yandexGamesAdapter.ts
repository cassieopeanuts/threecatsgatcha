import { getRewardAmountForPlacement } from './simulatedYandexAdapter.ts';
import type {
  AdPlacement,
  RewardedAdAdapter,
  RewardedAdResult,
} from './types.ts';

interface YaGamesRewardedCallbacks {
  onOpen?: () => void;
  onRewarded?: () => void;
  onClose?: (wasShown?: boolean) => void;
  onError?: (error: unknown) => void;
}

interface YaGamesSdk {
  adv?: {
    showRewardedVideo?: (options: { callbacks: YaGamesRewardedCallbacks }) => void;
  };
}

interface YaGamesGlobal {
  init?: () => Promise<YaGamesSdk>;
}

declare global {
  interface Window {
    YaGames?: YaGamesGlobal;
  }
}

export class YandexGamesAdsAdapter implements RewardedAdAdapter {
  public readonly providerId = 'yandex-games-sdk';

  private sdkPromise: Promise<YaGamesSdk | null> | null = null;

  private getSdk(): Promise<YaGamesSdk | null> {
    if (typeof window === 'undefined' || !window.YaGames?.init) {
      return Promise.resolve(null);
    }
    if (!this.sdkPromise) {
      this.sdkPromise = window.YaGames.init().catch(() => null);
    }
    return this.sdkPromise;
  }

  public async isAvailable(): Promise<boolean> {
    const sdk = await this.getSdk();
    return Boolean(sdk?.adv?.showRewardedVideo);
  }

  public async showRewardedVideo(
    placement: AdPlacement,
  ): Promise<RewardedAdResult> {
    const sdk = await this.getSdk();
    const showFn = sdk?.adv?.showRewardedVideo;
    if (!showFn) {
      return {
        status: 'unavailable',
        placement,
        rewardAmount: 0,
        errorMessage: 'Yandex Games SDK is unavailable',
      };
    }

    const rewardAmount = getRewardAmountForPlacement(placement);

    return new Promise<RewardedAdResult>((resolve) => {
      let settled = false;
      let rewarded = false;

      const finish = (result: RewardedAdResult): void => {
        if (settled) return;
        settled = true;
        resolve(result);
      };

      try {
        showFn({
          callbacks: {
            onRewarded: () => {
              rewarded = true;
            },
            onClose: () => {
              if (rewarded) {
                finish({
                  status: 'rewarded',
                  placement,
                  rewardAmount,
                });
              } else {
                finish({
                  status: 'closed_early',
                  placement,
                  rewardAmount: 0,
                });
              }
            },
            onError: (err: unknown) => {
              finish({
                status: 'error',
                placement,
                rewardAmount: 0,
                errorMessage:
                  err instanceof Error ? err.message : String(err ?? 'Yandex ad error'),
              });
            },
          },
        });
      } catch (err) {
        finish({
          status: 'error',
          placement,
          rewardAmount: 0,
          errorMessage:
            err instanceof Error ? err.message : String(err ?? 'Yandex ad error'),
        });
      }
    });
  }
}
