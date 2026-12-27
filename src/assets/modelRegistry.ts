import type { TileKind } from '../core/types.ts';

/**
 * 3D-Ready Asset Registry (`src/assets/modelRegistry.ts`)
 * ------------------------------------------------------
 * Decouples rendering from 2D WebP sprites vs. future GLB/GLTF 3D models.
 * Drop `.glb` files into `public/models/` and set `status: 'ready'` + `glbUrl`
 * (or call `registerGlbModel()`) — both Three.js viewers and UI cards can
 * query this registry without changing gameplay, gacha, or Cat Home logic.
 */

export type ModelCategory =
  | 'cat'
  | 'paw'
  | 'furniture'
  | 'scratcher'
  | 'toy'
  | 'home'
  | 'gacha_capsule'
  | 'gacha_machine';

export interface ModelAssetDescriptor {
  id: string;
  category: ModelCategory;
  /** Relative URL under `public/` (compatible with Vite `base: './'`) */
  glbUrl: string;
  /** Whether a real `.glb` asset is currently bundled and loadable */
  status: 'planned' | 'ready';
  /** Suggested vertical scale multiplier for the Cat Home / Hero viewer */
  targetHeightUnits: number;
  /** Default animation clip names expected in the exported GLB */
  expectedClips: readonly string[];
  /** Optional element hint for shader rim/accent tinting */
  element?: TileKind;
}

const REGISTRY = new Map<string, ModelAssetDescriptor>();

function defineCat(id: string, element: TileKind): void {
  REGISTRY.set(id, {
    id,
    category: 'cat',
    glbUrl: `./models/cats/${id}.glb`,
    status: 'planned',
    targetHeightUnits: 1.15,
    expectedClips: ['idle', 'happy', 'pet', 'skill', 'sleep'],
    element,
  });
}

function definePaw(kind: TileKind): void {
  REGISTRY.set(`paw_${kind}`, {
    id: `paw_${kind}`,
    category: 'paw',
    glbUrl: `./models/paws/paw_${kind}.glb`,
    status: 'planned',
    targetHeightUnits: 0.9,
    expectedClips: ['idle', 'squish', 'flip'],
    element: kind,
  });
}

function defineProp(
  id: string,
  category: 'furniture' | 'scratcher' | 'toy',
  targetHeightUnits: number,
  clips: readonly string[] = ['idle', 'interact'],
): void {
  REGISTRY.set(id, {
    id,
    category,
    glbUrl: `./models/home/${id}.glb`,
    status: 'planned',
    targetHeightUnits,
    expectedClips: clips,
  });
}

function defineHome(id: string): void {
  REGISTRY.set(id, {
    id,
    category: 'home',
    glbUrl: `./models/rooms/${id}.glb`,
    status: 'planned',
    targetHeightUnits: 6.0,
    expectedClips: ['idle'],
  });
}

// 5 Double-Sided Paws
(['sun', 'mint', 'berry', 'sky', 'plum'] as const).forEach(definePaw);

// 27 Cat Characters
(
  [
    ['cat_tabby', 'sun'],
    ['cat_mint', 'mint'],
    ['cat_berry', 'berry'],
    ['cat_sky', 'sky'],
    ['cat_plum', 'plum'],
    ['cat_calico', 'sun'],
    ['cat_sage', 'mint'],
    ['cat_mochi', 'berry'],
    ['cat_comet', 'sky'],
    ['cat_velvet', 'plum'],
    ['cat_sol', 'sun'],
    ['cat_nebula', 'plum'],
    ['cat_honey', 'sun'],
    ['cat_matcha', 'mint'],
    ['cat_sorbet', 'berry'],
    ['cat_breeze', 'sky'],
    ['cat_pepper', 'plum'],
    ['cat_citrus', 'sun'],
    ['cat_basil', 'mint'],
    ['cat_macaron', 'berry'],
    ['cat_fjord', 'sky'],
    ['cat_croissant', 'sun'],
    ['cat_bamboo', 'mint'],
    ['cat_lychee', 'berry'],
    ['cat_glacier', 'sky'],
    ['cat_aurora', 'sky'],
    ['cat_amethyst', 'plum'],
  ] as const
).forEach(([id, el]) => defineCat(id, el));

// 15 Furnishings (6 furniture, 4 scratchers, 5 toys)
defineProp('furn_wicker_basket', 'furniture', 0.85);
defineProp('furn_pastel_sofa', 'furniture', 1.1);
defineProp('furn_bookshelf_nook', 'furniture', 1.75);
defineProp('furn_window_hammock', 'furniture', 1.05);
defineProp('furn_tea_table', 'furniture', 0.9);
defineProp('furn_royal_canopy', 'furniture', 1.85);

defineProp('scratch_sisal_post', 'scratcher', 1.45);
defineProp('scratch_cactus_tower', 'scratcher', 1.65);
defineProp('scratch_mushroom_house', 'scratcher', 1.5);
defineProp('scratch_celestial_castle', 'scratcher', 2.0);

defineProp('toy_yarn_ball', 'toy', 0.45, ['idle', 'roll']);
defineProp('toy_feather_wand', 'toy', 0.75, ['idle', 'sway']);
defineProp('toy_plush_mouse', 'toy', 0.42, ['idle', 'wiggle']);
defineProp('toy_fish_pillow', 'toy', 0.55, ['idle', 'squish']);
defineProp('toy_laser_orb', 'toy', 0.7, ['idle', 'pulse']);

// 4 Unlockable Homes
defineHome('home_sunny_attic');
defineHome('home_matcha_veranda');
defineHome('home_berry_patisserie');
defineHome('home_starlight_observatory');

// Gacha Capsule
REGISTRY.set('gacha_capsule', {
  id: 'gacha_capsule',
  category: 'gacha_capsule',
  glbUrl: './models/gacha/paw_capsule.glb',
  status: 'planned',
  targetHeightUnits: 0.65,
  expectedClips: ['drop', 'wobble', 'open'],
});

// Gacha Machine
REGISTRY.set('gacha_machine', {
  id: 'gacha_machine',
  category: 'gacha_machine',
  glbUrl: './models/gacha/gacha_machine.glb',
  status: 'planned',
  targetHeightUnits: 2.6,
  expectedClips: ['idle', 'crank', 'dispense'],
});

export function getModelDescriptor(id: string): ModelAssetDescriptor | null {
  return REGISTRY.get(id) ?? null;
}

export function listModelsByCategory(
  category: ModelCategory,
): ModelAssetDescriptor[] {
  const result: ModelAssetDescriptor[] = [];
  for (const desc of REGISTRY.values()) {
    if (desc.category === category) result.push(desc);
  }
  return result;
}

export function getAllModelDescriptors(): ModelAssetDescriptor[] {
  return Array.from(REGISTRY.values());
}

export function hasReady3DModel(id: string): boolean {
  return REGISTRY.get(id)?.status === 'ready';
}

export function isUsingPlaceholder3D(id: string): boolean {
  return !hasReady3DModel(id);
}

export function getModelClipNames(id: string): readonly string[] {
  return REGISTRY.get(id)?.expectedClips ?? [];
}

export function registerGlbModel(
  id: string,
  glbUrl: string,
  overrides: Partial<ModelAssetDescriptor> = {},
): void {
  const existing = REGISTRY.get(id);
  if (existing) {
    REGISTRY.set(id, {
      ...existing,
      ...overrides,
      glbUrl,
      status: 'ready',
    });
    return;
  }
  REGISTRY.set(id, {
    id,
    category: overrides.category ?? 'furniture',
    glbUrl,
    status: 'ready',
    targetHeightUnits: overrides.targetHeightUnits ?? 1.0,
    expectedClips: overrides.expectedClips ?? ['idle'],
    element: overrides.element,
  });
}
