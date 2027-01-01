import { cloneHazards } from './board.ts';
import type {
  BlockerKind,
  CellHazard,
  HazardGrid,
  LevelDefinition,
  LevelObjective,
  LevelState,
  TileKind,
} from './types.ts';

export interface LevelChapterMeta {
  id: number;
  titleRu: string;
  titleEn: string;
  accentHex: string;
  bgHex: string;
  startLevel: number;
  endLevel: number;
}

export const CHAPTER_META: readonly LevelChapterMeta[] = [
  {
    id: 1,
    titleRu: 'Солнечный чердак',
    titleEn: 'Sunny Attic',
    accentHex: '#ffbe26',
    bgHex: '#fff3cf',
    startLevel: 1,
    endLevel: 10,
  },
  {
    id: 2,
    titleRu: 'Мятная веранда',
    titleEn: 'Matcha Veranda',
    accentHex: '#27d493',
    bgHex: '#dffaf0',
    startLevel: 11,
    endLevel: 20,
  },
  {
    id: 3,
    titleRu: 'Ягодная кондитерская',
    titleEn: 'Berry Patisserie',
    accentHex: '#ff5ca1',
    bgHex: '#ffe3ef',
    startLevel: 21,
    endLevel: 30,
  },
  {
    id: 4,
    titleRu: 'Облачная крыша',
    titleEn: 'Cloud Rooftop',
    accentHex: '#359bff',
    bgHex: '#dff0ff',
    startLevel: 31,
    endLevel: 40,
  },
  {
    id: 5,
    titleRu: 'Полночная пекарня',
    titleEn: 'Midnight Bakery',
    accentHex: '#ff7d4d',
    bgHex: '#ffebe0',
    startLevel: 41,
    endLevel: 50,
  },
  {
    id: 6,
    titleRu: 'Звёздная обсерватория',
    titleEn: 'Starlight Observatory',
    accentHex: '#9d68ff',
    bgHex: '#eee4ff',
    startLevel: 51,
    endLevel: 60,
  },
];

function buildHazardGrid(
  painter: (set: (r: number, c: number, h: CellHazard) => void) => void,
  rows = 8,
  cols = 8,
): HazardGrid {
  const grid: HazardGrid = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => null),
  );
  painter((r, c, h) => {
    if (r >= 0 && r < rows && c >= 0 && c < cols) {
      grid[r][c] = { ...h };
    }
  });
  return grid;
}

function countBlockersInGrid(
  hazards: HazardGrid | undefined,
  blocker: BlockerKind,
): number {
  if (!hazards) return 0;
  let count = 0;
  for (const row of hazards) {
    for (const cell of row) {
      if (cell && !cell.blocked && cell.blocker === blocker) {
        count++;
      }
    }
  }
  return count;
}

const CURATED_FIRST_TEN: readonly LevelDefinition[] = [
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
    chapter: 1,
    starThresholds: [600, 1200, 2000],
    badgeKind: 'normal',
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
    chapter: 1,
    starThresholds: [1000, 1800, 2800],
    badgeKind: 'normal',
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
    chapter: 1,
    starThresholds: [1400, 2400, 3500],
    badgeKind: 'normal',
  },
  {
    id: 4,
    nameKey: 'level.4.name',
    subtitleKey: 'level.4.subtitle',
    rows: 8,
    cols: 8,
    maxMoves: 16,
    hazards: buildHazardGrid((set) => {
      set(2, 2, { blocker: 'crate', layers: 1 });
      set(2, 5, { blocker: 'crate', layers: 1 });
      set(5, 2, { blocker: 'crate', layers: 1 });
      set(5, 5, { blocker: 'crate', layers: 1 });
    }),
    objectives: [
      { type: 'clear_blocker', blocker: 'crate', target: 4 },
      { type: 'collect_paw', kind: 'sky', target: 16 },
      { type: 'score', target: 1800 },
    ],
    rewardSpins: 3,
    chapter: 1,
    starThresholds: [1800, 2800, 4000],
    badgeKind: 'normal',
  },
  {
    id: 5,
    nameKey: 'level.5.name',
    subtitleKey: 'level.5.subtitle',
    rows: 8,
    cols: 8,
    maxMoves: 17,
    hazards: buildHazardGrid((set) => {
      set(2, 3, { blocker: 'crate', layers: 1 });
      set(2, 4, { blocker: 'crate', layers: 1 });
      set(5, 3, { blocker: 'crate', layers: 1 });
      set(5, 4, { blocker: 'crate', layers: 1 });
      set(3, 2, { blocker: 'yarn_lock', layers: 1 });
      set(3, 5, { blocker: 'yarn_lock', layers: 1 });
      set(4, 2, { blocker: 'yarn_lock', layers: 1 });
      set(4, 5, { blocker: 'yarn_lock', layers: 1 });
    }),
    objectives: [
      { type: 'clear_blocker', blocker: 'crate', target: 4 },
      { type: 'clear_blocker', blocker: 'yarn_lock', target: 4 },
      { type: 'trigger_special', target: 1 },
      { type: 'score', target: 2200 },
    ],
    rewardSpins: 4,
    chapter: 1,
    starThresholds: [2200, 3400, 4800],
    badgeKind: 'hard',
  },
  {
    id: 6,
    nameKey: 'level.6.name',
    subtitleKey: 'level.6.subtitle',
    rows: 8,
    cols: 8,
    maxMoves: 16,
    hazards: buildHazardGrid((set) => {
      for (let c = 1; c <= 6; c++) {
        set(3, c, { blocker: 'crust', layers: 1 });
        set(4, c, { blocker: 'crust', layers: 1 });
      }
    }),
    objectives: [
      { type: 'clear_blocker', blocker: 'crust', target: 8 },
      { type: 'collect_paw', kind: 'sun', target: 20 },
      { type: 'score', target: 3000 },
    ],
    rewardSpins: 5,
    chapter: 1,
    starThresholds: [3000, 4500, 6200],
    badgeKind: 'normal',
  },
  {
    id: 7,
    nameKey: 'level.7.name',
    subtitleKey: 'level.7.subtitle',
    rows: 8,
    cols: 8,
    maxMoves: 17,
    hazards: buildHazardGrid((set) => {
      set(1, 1, { blocker: 'yarn_lock', layers: 1 });
      set(1, 6, { blocker: 'yarn_lock', layers: 1 });
      set(6, 1, { blocker: 'yarn_lock', layers: 1 });
      set(6, 6, { blocker: 'yarn_lock', layers: 1 });
      set(3, 3, { blocker: 'crate', layers: 1 });
      set(3, 4, { blocker: 'crate', layers: 1 });
      set(4, 3, { blocker: 'crate', layers: 1 });
      set(4, 4, { blocker: 'crate', layers: 1 });
    }),
    objectives: [
      { type: 'clear_blocker', blocker: 'yarn_lock', target: 4 },
      { type: 'collect_paw', kind: 'mint', target: 20 },
      { type: 'score', target: 3400 },
    ],
    rewardSpins: 5,
    chapter: 1,
    starThresholds: [3400, 5000, 6800],
    badgeKind: 'normal',
  },
  {
    id: 8,
    nameKey: 'level.8.name',
    subtitleKey: 'level.8.subtitle',
    rows: 8,
    cols: 8,
    maxMoves: 17,
    hazards: buildHazardGrid((set) => {
      for (let r = 2; r <= 5; r++) {
        for (let c = 2; c <= 5; c++) {
          if ((r + c) % 2 === 0) {
            set(r, c, { blocker: 'crust', layers: 1 });
          }
        }
      }
      set(1, 3, { blocker: 'honey', layers: 1 });
      set(1, 4, { blocker: 'honey', layers: 1 });
    }),
    objectives: [
      { type: 'clear_blocker', blocker: 'crust', target: 6 },
      { type: 'collect_paw', kind: 'berry', target: 22 },
      { type: 'score', target: 3800 },
    ],
    rewardSpins: 6,
    chapter: 1,
    starThresholds: [3800, 5500, 7400],
    badgeKind: 'normal',
  },
  {
    id: 9,
    nameKey: 'level.9.name',
    subtitleKey: 'level.9.subtitle',
    rows: 8,
    cols: 8,
    maxMoves: 18,
    hazards: buildHazardGrid((set) => {
      set(2, 2, { blocker: 'crate', layers: 2 });
      set(2, 5, { blocker: 'crate', layers: 2 });
      set(5, 2, { blocker: 'crate', layers: 2 });
      set(5, 5, { blocker: 'crate', layers: 2 });
      set(3, 3, { blocker: 'yarn_lock', layers: 1 });
      set(4, 4, { blocker: 'yarn_lock', layers: 1 });
    }),
    objectives: [
      { type: 'clear_blocker', blocker: 'crate', target: 4 },
      { type: 'trigger_special', target: 2 },
      { type: 'collect_paw', kind: 'plum', target: 20 },
      { type: 'score', target: 4200 },
    ],
    rewardSpins: 6,
    chapter: 1,
    starThresholds: [4200, 6200, 8200],
    badgeKind: 'normal',
  },
  {
    id: 10,
    nameKey: 'level.10.name',
    subtitleKey: 'level.10.subtitle',
    rows: 8,
    cols: 8,
    maxMoves: 20,
    hazards: buildHazardGrid((set) => {
      set(0, 0, { blocked: true });
      set(0, 7, { blocked: true });
      set(7, 0, { blocked: true });
      set(7, 7, { blocked: true });
      set(2, 3, { blocker: 'crate', layers: 2 });
      set(2, 4, { blocker: 'crate', layers: 2 });
      set(5, 3, { blocker: 'crate', layers: 2 });
      set(5, 4, { blocker: 'crate', layers: 2 });
      for (let c = 2; c <= 5; c++) {
        set(3, c, { blocker: 'crust', layers: 1 });
        set(4, c, { blocker: 'crust', layers: 1 });
      }
    }),
    objectives: [
      { type: 'clear_blocker', blocker: 'crate', target: 4 },
      { type: 'trigger_special', target: 2 },
      { type: 'collect_paw', kind: 'sun', target: 22 },
      { type: 'score', target: 5000 },
    ],
    rewardSpins: 8,
    chapter: 1,
    starThresholds: [5000, 7200, 9800],
    badgeKind: 'boss',
  },
];

const ALL_KINDS: readonly TileKind[] = ['sun', 'mint', 'berry', 'sky', 'plum'];

const PROCEDURAL_TITLES_RU: readonly string[] = [
  'Чайный перерыв',
  'Мягкая трава',
  'Бамбуковый бриз',
  'Листопад лапок',
  'Матча-микс',
  'Нефритовый дворик',
  'Свежее утро',
  'Лёгкий ветерок',
  'Сад спокойствия',
  'Хранитель веранды',
  'Ягодный крем',
  'Малиновый джем',
  'Клубничный тарт',
  'Сладкий мусс',
  'Макарон-парад',
  'Сахарная вата',
  'Глазурный дождь',
  'Бисквитный бум',
  'Конфетный вихрь',
  'Король десертов',
  'Облачный прыжок',
  'Звёздный карниз',
  'Небесный балкон',
  'Флюгер-котик',
  'Гроза из клубков',
  'Радужный ветер',
  'Птичий дозор',
  'Свободный полёт',
  'Выше дымоходов',
  'Страж крыши',
  'Тёплая печь',
  'Ночной круассан',
  'Ванильный дымок',
  'Коричные сны',
  'Пончик с глазурью',
  'Хрустящая корочка',
  'Мёд и молоко',
  'Тесто-массаж',
  'Шоколадный мурр',
  'Пекарь полуночи',
  'Звёздная пыль',
  'Лунный телескоп',
  'Комета-мышка',
  'Млечный путь',
  'Созвездие Лапки',
  'Сатурн из ниток',
  'Северное сияние',
  'Парад планет',
  'Хрустальный купол',
  'Император звёзд',
];

const PROCEDURAL_TITLES_EN: readonly string[] = [
  'Tea Break',
  'Soft Tatami',
  'Bamboo Breeze',
  'Falling Paws',
  'Matcha Mix',
  'Jade Courtyard',
  'Crisp Morning',
  'Gentle Wind',
  'Zen Garden',
  'Veranda Guardian',
  'Berry Cream',
  'Raspberry Jam',
  'Strawberry Tart',
  'Sweet Mousse',
  'Macaron Parade',
  'Cotton Candy',
  'Glaze Shower',
  'Biscuit Boom',
  'Candy Swirl',
  'Pastry Monarch',
  'Cloud Leap',
  'Sky Ledge',
  'Sunny Balcony',
  'Cat Weathervane',
  'Yarn Storm',
  'Rainbow Gust',
  'Sparrow Watch',
  'Free Flight',
  'Above Chimneys',
  'Rooftop Warden',
  'Warm Oven',
  'Night Croissant',
  'Vanilla Drift',
  'Cinnamon Dreams',
  'Glazed Donut',
  'Golden Crust',
  'Milk & Honey',
  'Dough Kneading',
  'Cocoa Purr',
  'Midnight Baker',
  'Stardust Paws',
  'Moon Telescope',
  'Comet Mouse',
  'Milky Way',
  'Paw Constellation',
  'Yarn Saturn',
  'Aurora Lights',
  'Planet Parade',
  'Crystal Dome',
  'Star Emperor',
];

function buildChapterHazards(
  chapter: number,
  inChapter: number,
  badgeKind: 'normal' | 'hard' | 'boss',
): { hazards: HazardGrid; primaryBlocker: BlockerKind } {
  const twoLayer = badgeKind === 'boss' || badgeKind === 'hard' || inChapter >= 7 ? 2 : 1;

  if (chapter === 2) {
    // Matcha Veranda: honey, ice, crate, corner cutouts
    const hazards = buildHazardGrid((set) => {
      if (inChapter >= 4) {
        set(0, 0, { blocked: true });
        set(0, 7, { blocked: true });
      }
      if (badgeKind === 'boss') {
        set(7, 0, { blocked: true });
        set(7, 7, { blocked: true });
      }
      if (inChapter % 2 === 1) {
        for (let c = 2; c <= 5; c++) {
          set(3, c, { blocker: 'honey', layers: 1 });
          set(4, c, { blocker: 'honey', layers: 1 });
        }
        set(2, 2, { blocker: 'crate', layers: twoLayer });
        set(2, 5, { blocker: 'crate', layers: twoLayer });
      } else {
        for (let r = 2; r <= 5; r++) {
          set(r, 2, { blocker: 'ice', layers: r === 3 || r === 4 ? twoLayer : 1 });
          set(r, 5, { blocker: 'ice', layers: r === 3 || r === 4 ? twoLayer : 1 });
        }
        set(4, 3, { blocker: 'honey', layers: 1 });
        set(4, 4, { blocker: 'honey', layers: 1 });
      }
    });
    return {
      hazards,
      primaryBlocker: inChapter % 2 === 1 ? 'honey' : 'ice',
    };
  }

  if (chapter === 3) {
    // Berry Patisserie: crust, honey, crate, diamond cutouts
    const hazards = buildHazardGrid((set) => {
      if (inChapter >= 3) {
        set(0, 0, { blocked: true });
        set(0, 7, { blocked: true });
        set(7, 0, { blocked: true });
        set(7, 7, { blocked: true });
      }
      for (let r = 2; r <= 5; r++) {
        for (let c = 2; c <= 5; c++) {
          if ((r + c) % 2 === 0) {
            set(r, c, { blocker: 'crust', layers: twoLayer });
          } else if (inChapter % 3 === 0) {
            set(r, c, { blocker: 'honey', layers: 1 });
          }
        }
      }
      set(1, 3, { blocker: 'crate', layers: 1 });
      set(1, 4, { blocker: 'crate', layers: 1 });
      set(6, 3, { blocker: 'crate', layers: 1 });
      set(6, 4, { blocker: 'crate', layers: 1 });
    });
    return {
      hazards,
      primaryBlocker: 'crust',
    };
  }

  if (chapter === 4) {
    // Cloud Rooftop: yarn_lock, ice, skylight cutouts
    const hazards = buildHazardGrid((set) => {
      if (inChapter >= 2) {
        set(3, 0, { blocked: true });
        set(4, 0, { blocked: true });
        set(3, 7, { blocked: true });
        set(4, 7, { blocked: true });
      }
      for (let c = 2; c <= 5; c++) {
        set(2, c, { blocker: 'yarn_lock', layers: 1 });
        set(5, c, { blocker: 'yarn_lock', layers: 1 });
      }
      set(3, 3, { blocker: 'ice', layers: twoLayer });
      set(3, 4, { blocker: 'ice', layers: twoLayer });
      set(4, 3, { blocker: 'crate', layers: 1 });
      set(4, 4, { blocker: 'crate', layers: 1 });
    });
    return {
      hazards,
      primaryBlocker: inChapter % 2 === 0 ? 'ice' : 'yarn_lock',
    };
  }

  if (chapter === 5) {
    // Midnight Bakery: 2-layer crust, 2-layer crate, honey, oven-rack cutouts
    const hazards = buildHazardGrid((set) => {
      set(2, 1, { blocked: true });
      set(2, 6, { blocked: true });
      if (inChapter >= 5) {
        set(5, 1, { blocked: true });
        set(5, 6, { blocked: true });
      }
      for (let c = 2; c <= 5; c++) {
        set(3, c, { blocker: 'crust', layers: 2 });
        set(4, c, { blocker: 'honey', layers: 1 });
      }
      set(1, 2, { blocker: 'crate', layers: twoLayer });
      set(1, 5, { blocker: 'crate', layers: twoLayer });
      set(6, 2, { blocker: 'yarn_lock', layers: 1 });
      set(6, 5, { blocker: 'yarn_lock', layers: 1 });
    });
    return {
      hazards,
      primaryBlocker: inChapter % 2 === 1 ? 'crust' : 'crate',
    };
  }

  // Chapter 6: Starlight Observatory — star cutouts + all 5 blockers
  const hazards = buildHazardGrid((set) => {
    set(0, 0, { blocked: true });
    set(0, 1, { blocked: true });
    set(0, 6, { blocked: true });
    set(0, 7, { blocked: true });
    set(7, 0, { blocked: true });
    set(7, 7, { blocked: true });

    set(2, 2, { blocker: 'ice', layers: 2 });
    set(2, 5, { blocker: 'ice', layers: 2 });
    set(5, 2, { blocker: 'ice', layers: 2 });
    set(5, 5, { blocker: 'ice', layers: 2 });

    set(3, 3, { blocker: 'crate', layers: twoLayer });
    set(3, 4, { blocker: 'crate', layers: twoLayer });
    set(4, 3, { blocker: 'crust', layers: 2 });
    set(4, 4, { blocker: 'crust', layers: 2 });

    set(1, 3, { blocker: 'yarn_lock', layers: 1 });
    set(1, 4, { blocker: 'yarn_lock', layers: 1 });
    set(6, 3, { blocker: 'honey', layers: 1 });
    set(6, 4, { blocker: 'honey', layers: 1 });
  });

  const cycle: BlockerKind[] = ['ice', 'crate', 'crust', 'yarn_lock', 'honey'];
  return {
    hazards,
    primaryBlocker: cycle[(inChapter - 1) % cycle.length],
  };
}

function buildProceduralLevels(): LevelDefinition[] {
  const levels: LevelDefinition[] = [];
  for (let id = 11; id <= 60; id++) {
    const idx = id - 11;
    const chapter = Math.floor((id - 1) / 10) + 1;
    const inChapter = ((id - 1) % 10) + 1;
    const badgeKind: 'normal' | 'hard' | 'boss' =
      inChapter === 10 ? 'boss' : inChapter === 5 ? 'hard' : 'normal';

    const k1 = ALL_KINDS[(id * 2 + chapter) % 5];
    const k2 = ALL_KINDS[(id * 2 + chapter + 2) % 5];

    const tierScale = id - 10;
    const basePawTarget = Math.min(
      40,
      16 +
        Math.round(tierScale * 0.4) +
        (badgeKind === 'boss' ? 6 : badgeKind === 'hard' ? 3 : 0),
    );
    const scoreTarget =
      3200 +
      tierScale * 180 +
      (badgeKind === 'boss' ? 900 : badgeKind === 'hard' ? 400 : 0);
    const maxMoves =
      badgeKind === 'boss'
        ? 23
        : badgeKind === 'hard'
          ? 21
          : 18 + (id % 4);

    const { hazards, primaryBlocker } = buildChapterHazards(
      chapter,
      inChapter,
      badgeKind,
    );
    const availableBlockers = countBlockersInGrid(hazards, primaryBlocker);
    const blockerTarget = Math.max(
      2,
      Math.min(availableBlockers, Math.ceil(availableBlockers * 0.75)),
    );

    const objectives: LevelObjective[] = [];
    if (availableBlockers > 0) {
      objectives.push({
        type: 'clear_blocker',
        blocker: primaryBlocker,
        target: blockerTarget,
      });
    }
    if (badgeKind === 'boss' || badgeKind === 'hard' || id % 4 === 0) {
      objectives.push({
        type: 'trigger_special',
        target: badgeKind === 'boss' ? 3 : 2,
      });
    }
    objectives.push({ type: 'collect_paw', kind: k1, target: basePawTarget });
    if (objectives.length < 3) {
      objectives.push({
        type: 'collect_paw',
        kind: k2,
        target: Math.max(12, basePawTarget - 2),
      });
    }
    objectives.push({ type: 'score', target: scoreTarget });

    const rewardSpins =
      badgeKind === 'boss'
        ? Math.min(14, 7 + chapter)
        : badgeKind === 'hard'
          ? Math.min(10, 4 + chapter)
          : Math.min(8, 2 + Math.floor(chapter / 2));

    levels.push({
      id,
      nameKey: 'level.10.name',
      subtitleKey: 'level.10.subtitle',
      titleRu: PROCEDURAL_TITLES_RU[idx] ?? `Уровень ${id}`,
      titleEn: PROCEDURAL_TITLES_EN[idx] ?? `Level ${id}`,
      rows: 8,
      cols: 8,
      maxMoves,
      hazards,
      objectives,
      rewardSpins,
      chapter,
      starThresholds: [
        scoreTarget,
        Math.round(scoreTarget * 1.45),
        Math.round(scoreTarget * 1.95),
      ],
      badgeKind,
    });
  }
  return levels;
}

export const LEVELS: readonly LevelDefinition[] = [
  ...CURATED_FIRST_TEN,
  ...buildProceduralLevels(),
];

export function getLevelById(levelId: number): LevelDefinition {
  return LEVELS.find((lvl) => lvl.id === levelId) ?? LEVELS[0];
}

export function getLevelDisplayName(
  level: LevelDefinition,
  locale: 'ru' | 'en',
  fallback: string,
): string {
  if (locale === 'ru' && level.titleRu) return level.titleRu;
  if (locale === 'en' && level.titleEn) return level.titleEn;
  return fallback;
}

export function getChapterForLevel(levelId: number): LevelChapterMeta {
  const idx = Math.max(
    0,
    Math.min(CHAPTER_META.length - 1, Math.floor((levelId - 1) / 10)),
  );
  return CHAPTER_META[idx];
}

export function computeLevelStars(
  level: LevelDefinition,
  score: number,
): 0 | 1 | 2 | 3 {
  const th = level.starThresholds;
  if (!th) {
    const scoreObj = level.objectives.find((o) => o.type === 'score');
    const base = scoreObj ? scoreObj.target : 600;
    if (score >= base * 1.9) return 3;
    if (score >= base * 1.4) return 2;
    if (score >= base) return 1;
    return 0;
  }
  if (score >= th[2]) return 3;
  if (score >= th[1]) return 2;
  if (score >= th[0]) return 1;
  return 0;
}

export function getTotalLevelStars(
  levelStars?: Record<number, 1 | 2 | 3>,
): number {
  if (!levelStars) return 0;
  let total = 0;
  for (const val of Object.values(levelStars)) {
    if (val === 1 || val === 2 || val === 3) total += val;
  }
  return total;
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

export function createEmptyBlockerMap(): Record<BlockerKind, number> {
  return {
    ice: 0,
    crate: 0,
    yarn_lock: 0,
    honey: 0,
    crust: 0,
  };
}

export function createInitialLevelState(
  level: LevelDefinition,
  bonusMoves = 0,
): LevelState {
  const effectiveMaxMoves = Math.max(
    1,
    level.maxMoves + Math.max(0, bonusMoves),
  );
  return {
    levelId: level.id,
    movesLeft: effectiveMaxMoves,
    movesUsed: 0,
    maxMoves: effectiveMaxMoves,
    score: 0,
    collectedByKind: createEmptyCollectedMap(),
    hazards: cloneHazards(level.hazards, level.rows, level.cols),
    clearedBlockersByKind: createEmptyBlockerMap(),
    specialsTriggered: 0,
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
  if (obj.type === 'clear_blocker') {
    return {
      current: Math.min(state.clearedBlockersByKind[obj.blocker] ?? 0, obj.target),
      target: obj.target,
    };
  }
  if (obj.type === 'trigger_special') {
    return {
      current: Math.min(state.specialsTriggered ?? 0, obj.target),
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
  if (obj.type === 'clear_blocker') {
    return (state.clearedBlockersByKind[obj.blocker] ?? 0) >= obj.target;
  }
  if (obj.type === 'trigger_special') {
    return (state.specialsTriggered ?? 0) >= obj.target;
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
