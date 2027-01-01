import type { Rarity, TileKind } from '../core/types.ts';

export const PS1_CONSOLE_ITEM_ID = 'toy_ps1_console';
export const ARCADE_STAR_UNLOCK_THRESHOLD = 15;
export const STARTER_DISC_ID = 'disc_yarn_dash';

export type MiniGameGenre =
  | 'runner'
  | 'catcher'
  | 'reflex'
  | 'memory'
  | 'stacker'
  | 'breaker';

export interface GameDiscDefinition {
  id: string;
  kind: 'disc';
  genre: MiniGameGenre;
  rarity: Rarity;
  element: TileKind;
  accentHex: string;
  accentDarkHex: string;
  discLabelRu: string;
  discLabelEn: string;
  titleRu: string;
  titleEn: string;
  descRu: string;
  descEn: string;
  controlsRu: string;
  controlsEn: string;
  baseCoinPer100Pts: number;
  spinScoreTarget: number;
}

export const GAME_DISC_CATALOG: readonly GameDiscDefinition[] = [
  {
    id: 'disc_yarn_dash',
    kind: 'disc',
    genre: 'runner',
    rarity: 'common',
    element: 'sun',
    accentHex: '#ffbe26',
    accentDarkHex: '#c47400',
    discLabelRu: 'ДИСК 01',
    discLabelEn: 'DISC 01',
    titleRu: 'Ниточный забег',
    titleEn: 'Yarn Dash',
    descRu: 'Прыгай через клубки и пылесосы, лови золотых рыбок!',
    descEn: 'Jump yarn spools & vacuums, snag golden fish!',
    controlsRu: 'Тап / Пробел — прыжок (×2)',
    controlsEn: 'Tap / Space — jump (×2)',
    baseCoinPer100Pts: 8,
    spinScoreTarget: 450,
  },
  {
    id: 'disc_fish_rain',
    kind: 'disc',
    genre: 'catcher',
    rarity: 'common',
    element: 'sky',
    accentHex: '#359bff',
    accentDarkHex: '#1566c4',
    discLabelRu: 'ДИСК 02',
    discLabelEn: 'DISC 02',
    titleRu: 'Рыбный дождь',
    titleEn: 'Fish Rain',
    descRu: 'Лови лосося и суши, уклоняйся от огурцов!',
    descEn: 'Catch salmon & sushi, dodge flying cucumbers!',
    controlsRu: 'Веди пальцем / ← →',
    controlsEn: 'Drag / ← → keys',
    baseCoinPer100Pts: 7,
    spinScoreTarget: 420,
  },
  {
    id: 'disc_laser_pop',
    kind: 'disc',
    genre: 'reflex',
    rarity: 'rare',
    element: 'berry',
    accentHex: '#ff5ca1',
    accentDarkHex: '#b81d64',
    discLabelRu: 'ДИСК 03',
    discLabelEn: 'DISC 03',
    titleRu: 'Лазерный бум',
    titleEn: 'Laser Pop',
    descRu: 'Поймай красную точку и радужных мотыльков на 9 подушках!',
    descEn: 'Bonk the red laser dot & rare moths on 9 cushions!',
    controlsRu: 'Быстро тапай по целям',
    controlsEn: 'Quickly tap lit targets',
    baseCoinPer100Pts: 9,
    spinScoreTarget: 500,
  },
  {
    id: 'disc_paw_memory',
    kind: 'disc',
    genre: 'memory',
    rarity: 'rare',
    element: 'mint',
    accentHex: '#27d493',
    accentDarkHex: '#129463',
    discLabelRu: 'ДИСК 04',
    discLabelEn: 'DISC 04',
    titleRu: 'Кото-Мемори',
    titleEn: 'Paw Pairs',
    descRu: 'Переворачивай лапки и ищи пары до конца таймера!',
    descEn: 'Flip cute paws and match pairs before time runs out!',
    controlsRu: 'Тапай карточки для пары',
    controlsEn: 'Tap cards to find pairs',
    baseCoinPer100Pts: 10,
    spinScoreTarget: 480,
  },
  {
    id: 'disc_tower_stack',
    kind: 'disc',
    genre: 'stacker',
    rarity: 'sr',
    element: 'plum',
    accentHex: '#9d68ff',
    accentDarkHex: '#6430c9',
    discLabelRu: 'ДИСК 05',
    discLabelEn: 'DISC 05',
    titleRu: 'Башня подушек',
    titleEn: 'Cushion Stack',
    descRu: 'Ставь подушки идеально ровно и строй башню до луны!',
    descEn: 'Drop plush cushions squarely & stack to the moon!',
    controlsRu: 'Тап / Пробел — сброс',
    controlsEn: 'Tap / Space — drop',
    baseCoinPer100Pts: 12,
    spinScoreTarget: 360,
  },
  {
    id: 'disc_purr_breaker',
    kind: 'disc',
    genre: 'breaker',
    rarity: 'ssr',
    element: 'berry',
    accentHex: '#ff7059',
    accentDarkHex: '#bd3524',
    discLabelRu: 'ДИСК 06',
    discLabelEn: 'DISC 06',
    titleRu: 'Мур-Арканоид',
    titleEn: 'Purr Breaker',
    descRu: 'Разбей стены из пастельных кирпичиков клубком пряжи!',
    descEn: 'Smash pastel paw-bricks with your bouncy yarn ball!',
    controlsRu: 'Веди платформу пальцем / ← →',
    controlsEn: 'Slide paddle / ← → keys',
    baseCoinPer100Pts: 14,
    spinScoreTarget: 650,
  },
];

export const GAME_DISC_BY_ID = new Map<string, GameDiscDefinition>(
  GAME_DISC_CATALOG.map((disc) => [disc.id, disc]),
);

export function getDiscTitle(disc: GameDiscDefinition, locale: 'ru' | 'en'): string {
  return locale === 'ru' ? disc.titleRu : disc.titleEn;
}

export function getDiscDesc(disc: GameDiscDefinition, locale: 'ru' | 'en'): string {
  return locale === 'ru' ? disc.descRu : disc.descEn;
}

export function getDiscControls(disc: GameDiscDefinition, locale: 'ru' | 'en'): string {
  return locale === 'ru' ? disc.controlsRu : disc.controlsEn;
}

export function getDiscLabel(disc: GameDiscDefinition, locale: 'ru' | 'en'): string {
  return locale === 'ru' ? disc.discLabelRu : disc.discLabelEn;
}

export function isArcadeScoreWin(disc: GameDiscDefinition, score: number): boolean {
  return Math.trunc(score) >= disc.spinScoreTarget;
}

export function getDiscGenreBadge(genre: MiniGameGenre, locale: 'ru' | 'en'): string {
  const labels: Record<MiniGameGenre, { ru: string; en: string }> = {
    runner: { ru: 'РАННЕР', en: 'RUNNER' },
    catcher: { ru: 'ЛОВЛЯ', en: 'CATCHER' },
    reflex: { ru: 'РЕФЛЕКС', en: 'REFLEX' },
    memory: { ru: 'МЕМОРИ', en: 'MEMORY' },
    stacker: { ru: 'БАШНЯ', en: 'STACKER' },
    breaker: { ru: 'АРКАНОИД', en: 'BREAKER' },
  };
  return locale === 'ru' ? labels[genre].ru : labels[genre].en;
}

export function computeArcadeReward(
  disc: GameDiscDefinition,
  score: number,
  tier: number,
): { coins: number; spins: number } {
  const safeScore = Math.max(0, Math.trunc(score));
  const tierMult = 1 + (Math.max(1, Math.min(3, Math.trunc(tier))) - 1) * 0.35;
  const coins = Math.max(
    5,
    Math.min(250, Math.round((safeScore / 100) * disc.baseCoinPer100Pts * tierMult)),
  );
  const spins = safeScore >= disc.spinScoreTarget ? 1 : 0;
  return { coins, spins };
}
