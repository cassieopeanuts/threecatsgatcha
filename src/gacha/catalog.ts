import type { BannerDefinition, CatDefinition } from '../core/types.ts';

/**
 * Placeholder cat roster — replace with final art, names, elements, and skills.
 */
export const CAT_CATALOG: readonly CatDefinition[] = [
  { id: 'cat_tabby', name: 'Marmalade', rarity: 'common', element: 'sun', symbol: 'C', tagline: 'Sunbeam napper.' },
  { id: 'cat_mint', name: 'Pesto', rarity: 'common', element: 'mint', symbol: 'C', tagline: 'Catnip connoisseur.' },
  { id: 'cat_berry', name: 'Jam', rarity: 'common', element: 'berry', symbol: 'C', tagline: 'Knocks berries off tables.' },
  { id: 'cat_sky', name: 'Puddle', rarity: 'common', element: 'sky', symbol: 'C', tagline: 'Watches raindrops.' },
  { id: 'cat_plum', name: 'Fig', rarity: 'common', element: 'plum', symbol: 'C', tagline: 'Midnight zoomies.' },

  { id: 'cat_calico', name: 'Biscuit', rarity: 'rare', element: 'sun', symbol: 'R', tagline: 'Kneads extra fast.' },
  { id: 'cat_sage', name: 'Clover', rarity: 'rare', element: 'mint', symbol: 'R', tagline: 'Lucky whisker twitch.' },
  { id: 'cat_mochi', name: 'Mochi', rarity: 'rare', element: 'berry', symbol: 'R', tagline: 'Softest paws in town.' },

  { id: 'cat_comet', name: 'Comet', rarity: 'sr', element: 'sky', symbol: 'SR', tagline: 'Chases falling stars.' },
  { id: 'cat_velvet', name: 'Velvet', rarity: 'sr', element: 'plum', symbol: 'SR', tagline: 'Quiet but judging.' },

  { id: 'cat_sol', name: 'Empress Sol', rarity: 'ssr', element: 'sun', symbol: 'SSR', tagline: 'Rules the warm windowsill.' },
  { id: 'cat_nebula', name: 'Nebula', rarity: 'ssr', element: 'plum', symbol: 'SSR', tagline: 'Bends gravity for snacks.' },
];

export const CAT_BY_ID = new Map<string, CatDefinition>(
  CAT_CATALOG.map((cat) => [cat.id, cat]),
);

export const STANDARD_BANNER: BannerDefinition = {
  id: 'standard_v1',
  name: 'Standard Cat Box',
  rates: {
    common: 0.65,
    rare: 0.25,
    sr: 0.08,
    ssr: 0.02,
  },
  pool: CAT_CATALOG.map((c) => c.id),
  featuredIds: ['cat_sol', 'cat_nebula'],
};
