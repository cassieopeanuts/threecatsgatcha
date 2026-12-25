export type AdPlacement = 'gacha_spin' | 'extra_moves';
export type AdResultStatus = 'rewarded' | 'closed_early' | 'error' | 'unavailable';

export interface RewardedAdResult {
  status: AdResultStatus;
  placement: AdPlacement;
  rewardAmount: number;
  errorMessage?: string;
}

export interface RewardedAdAdapter {
  readonly providerId: string;
  isAvailable(): Promise<boolean>;
  showRewardedVideo(placement: AdPlacement): Promise<RewardedAdResult>;
}
