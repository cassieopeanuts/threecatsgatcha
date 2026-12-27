import * as THREE from 'three';
import type { TileKind } from '../core/types.ts';
import {
  addWarmUmberOutline,
  createCozyClayMaterial,
  createCozyMetalMaterial,
  createCozyPlushMaterial,
  createCozyWoodMaterial,
} from './cozyMaterials.ts';

export type CatEarStyle = 'standard' | 'folded' | 'curled' | 'lynx';
export type CatCoatPattern =
  | 'solid'
  | 'tabby'
  | 'calico'
  | 'tuxedo'
  | 'siamese'
  | 'rosette'
  | 'galaxy'
  | 'gradient';

export type CatAccessoryKind =
  | 'crown_cloak'
  | 'knit_scarf'
  | 'bow_bell'
  | 'tux_bow'
  | 'wizard_hat'
  | 'bobtail_ribbon'
  | 'clover_collar'
  | 'mochi_blush_bow'
  | 'comet_star'
  | 'velvet_pearl'
  | 'empress_crown'
  | 'galactic_halo'
  | 'honey_crown'
  | 'matcha_leaf'
  | 'berry_beret'
  | 'sailor_bow'
  | 'star_specs'
  | 'citrus_sprout'
  | 'straw_hat'
  | 'chef_hat'
  | 'nordic_sweater'
  | 'croissant_beret'
  | 'bamboo_ribbon'
  | 'blossom_clip'
  | 'crystal_tiara'
  | 'aurora_tiara'
  | 'crescent_diadem';

export interface CatVisualRecipe {
  id: string;
  element: TileKind;
  coatPrimary: string;
  coatSecondary: string;
  bellyColor: string;
  earInner: string;
  noseColor: string;
  eyeColor: string;
  blushColor: string;
  pattern: CatCoatPattern;
  earStyle: CatEarStyle;
  accessory: CatAccessoryKind;
  accentColor: string;
  bobtail?: boolean;
  fluffyRuff?: boolean;
}

export interface ProceduralCatOptions {
  variant?: 'full' | 'peek';
  outline?: boolean;
}

export interface ProceduralCatBuildResult {
  group: THREE.Group;
  clips: THREE.AnimationClip[];
  recipe: CatVisualRecipe;
  tintableMaterials: THREE.MeshStandardMaterial[];
}

export const CAT_VISUAL_RECIPES: Record<string, CatVisualRecipe> = {
  cat_tabby: {
    id: 'cat_tabby',
    element: 'sun',
    coatPrimary: '#f2b866',
    coatSecondary: '#c97a2e',
    bellyColor: '#f7e5c6',
    earInner: '#f0a8a8',
    noseColor: '#e87c7c',
    eyeColor: '#2c1e16',
    blushColor: '#f29b91',
    pattern: 'tabby',
    earStyle: 'standard',
    accessory: 'crown_cloak',
    accentColor: '#c93848',
    fluffyRuff: true,
  },
  cat_mint: {
    id: 'cat_mint',
    element: 'mint',
    coatPrimary: '#e39a56',
    coatSecondary: '#b86327',
    bellyColor: '#f5e4cc',
    earInner: '#eba29e',
    noseColor: '#e57b79',
    eyeColor: '#25382c',
    blushColor: '#f0a29a',
    pattern: 'tabby',
    earStyle: 'folded',
    accessory: 'knit_scarf',
    accentColor: '#2bb08a',
  },
  cat_berry: {
    id: 'cat_berry',
    element: 'berry',
    coatPrimary: '#bfc4ce',
    coatSecondary: '#7b8291',
    bellyColor: '#f2eff5',
    earInner: '#f0a2b8',
    noseColor: '#e86889',
    eyeColor: '#2c1f2e',
    blushColor: '#f29bb0',
    pattern: 'tabby',
    earStyle: 'standard',
    accessory: 'bow_bell',
    accentColor: '#d9385a',
  },
  cat_sky: {
    id: 'cat_sky',
    element: 'sky',
    coatPrimary: '#2f384d',
    coatSecondary: '#1c2333',
    bellyColor: '#eef3fa',
    earInner: '#d89ab0',
    noseColor: '#e5889e',
    eyeColor: '#1f365c',
    blushColor: '#efa4b8',
    pattern: 'tuxedo',
    earStyle: 'standard',
    accessory: 'tux_bow',
    accentColor: '#3b82e6',
  },
  cat_plum: {
    id: 'cat_plum',
    element: 'plum',
    coatPrimary: '#dfa85b',
    coatSecondary: '#734194',
    bellyColor: '#f5e6cf',
    earInner: '#dba0c4',
    noseColor: '#cf749e',
    eyeColor: '#381e54',
    blushColor: '#e69fc4',
    pattern: 'rosette',
    earStyle: 'standard',
    accessory: 'wizard_hat',
    accentColor: '#7a45c7',
  },
  cat_calico: {
    id: 'cat_calico',
    element: 'sun',
    coatPrimary: '#f2e6d5',
    coatSecondary: '#d9873b',
    bellyColor: '#f7efe3',
    earInner: '#f0a3a8',
    noseColor: '#e57b84',
    eyeColor: '#382518',
    blushColor: '#f29b9b',
    pattern: 'calico',
    earStyle: 'standard',
    accessory: 'bobtail_ribbon',
    accentColor: '#e89b3c',
    bobtail: true,
  },
  cat_sage: {
    id: 'cat_sage',
    element: 'mint',
    coatPrimary: '#86c9a9',
    coatSecondary: '#4c9976',
    bellyColor: '#eef5ea',
    earInner: '#eab0b4',
    noseColor: '#df858d',
    eyeColor: '#1f4232',
    blushColor: '#eea6aa',
    pattern: 'gradient',
    earStyle: 'standard',
    accessory: 'clover_collar',
    accentColor: '#3eb878',
    fluffyRuff: true,
  },
  cat_mochi: {
    id: 'cat_mochi',
    element: 'berry',
    coatPrimary: '#f5cfd9',
    coatSecondary: '#e595ad',
    bellyColor: '#f7ebf0',
    earInner: '#f29cb5',
    noseColor: '#e66e8f',
    eyeColor: '#452436',
    blushColor: '#f592ad',
    pattern: 'siamese',
    earStyle: 'standard',
    accessory: 'mochi_blush_bow',
    accentColor: '#e86a92',
    fluffyRuff: true,
  },
  cat_comet: {
    id: 'cat_comet',
    element: 'sky',
    coatPrimary: '#7cb8e8',
    coatSecondary: '#3b6cb8',
    bellyColor: '#e8f1fa',
    earInner: '#cfa8d9',
    noseColor: '#cf7ea8',
    eyeColor: '#1e3561',
    blushColor: '#e8a2c4',
    pattern: 'tabby',
    earStyle: 'lynx',
    accessory: 'comet_star',
    accentColor: '#f5c747',
    fluffyRuff: true,
  },
  cat_velvet: {
    id: 'cat_velvet',
    element: 'plum',
    coatPrimary: '#e8ddf0',
    coatSecondary: '#6b4796',
    bellyColor: '#f3edf7',
    earInner: '#c998c9',
    noseColor: '#9c68ad',
    eyeColor: '#38215c',
    blushColor: '#d99ec9',
    pattern: 'siamese',
    earStyle: 'standard',
    accessory: 'velvet_pearl',
    accentColor: '#9a5de0',
  },
  cat_sol: {
    id: 'cat_sol',
    element: 'sun',
    coatPrimary: '#f5cf6e',
    coatSecondary: '#d99426',
    bellyColor: '#f7eed2',
    earInner: '#f2b0a0',
    noseColor: '#e6846e',
    eyeColor: '#4a2e12',
    blushColor: '#f5a58e',
    pattern: 'gradient',
    earStyle: 'standard',
    accessory: 'empress_crown',
    accentColor: '#e8a825',
    fluffyRuff: true,
  },
  cat_nebula: {
    id: 'cat_nebula',
    element: 'plum',
    coatPrimary: '#4d3578',
    coatSecondary: '#271947',
    bellyColor: '#8d72bd',
    earInner: '#c98ae6',
    noseColor: '#d18ce8',
    eyeColor: '#ffe078',
    blushColor: '#b983e0',
    pattern: 'galaxy',
    earStyle: 'standard',
    accessory: 'galactic_halo',
    accentColor: '#c078ff',
  },
  cat_honey: {
    id: 'cat_honey',
    element: 'sun',
    coatPrimary: '#f5d47a',
    coatSecondary: '#c47b27',
    bellyColor: '#f7edd2',
    earInner: '#f0b29e',
    noseColor: '#e08265',
    eyeColor: '#3d2410',
    blushColor: '#f2a48c',
    pattern: 'tabby',
    earStyle: 'standard',
    accessory: 'honey_crown',
    accentColor: '#e6951c',
  },
  cat_matcha: {
    id: 'cat_matcha',
    element: 'mint',
    coatPrimary: '#ede8d5',
    coatSecondary: '#66b57e',
    bellyColor: '#f5f2e6',
    earInner: '#ebb0b0',
    noseColor: '#de7c85',
    eyeColor: '#264730',
    blushColor: '#eba2a6',
    pattern: 'calico',
    earStyle: 'standard',
    accessory: 'matcha_leaf',
    accentColor: '#4da668',
    bobtail: true,
  },
  cat_sorbet: {
    id: 'cat_sorbet',
    element: 'berry',
    coatPrimary: '#f5e0e3',
    coatSecondary: '#de6a88',
    bellyColor: '#f7edf0',
    earInner: '#f09cb0',
    noseColor: '#e06383',
    eyeColor: '#4a2030',
    blushColor: '#f28fa8',
    pattern: 'siamese',
    earStyle: 'standard',
    accessory: 'berry_beret',
    accentColor: '#d9456c',
    fluffyRuff: true,
  },
  cat_breeze: {
    id: 'cat_breeze',
    element: 'sky',
    coatPrimary: '#e8f0f7',
    coatSecondary: '#64a5e0',
    bellyColor: '#f2f7fa',
    earInner: '#eab2c4',
    noseColor: '#e0859f',
    eyeColor: '#224b78',
    blushColor: '#eda6bc',
    pattern: 'tabby',
    earStyle: 'curled',
    accessory: 'sailor_bow',
    accentColor: '#3b88d9',
  },
  cat_pepper: {
    id: 'cat_pepper',
    element: 'plum',
    coatPrimary: '#908ba6',
    coatSecondary: '#5b5670',
    bellyColor: '#d9d5e6',
    earInner: '#cfa0b8',
    noseColor: '#ba7396',
    eyeColor: '#2e2242',
    blushColor: '#d998b5',
    pattern: 'solid',
    earStyle: 'standard',
    accessory: 'star_specs',
    accentColor: '#f2c14e',
  },
  cat_citrus: {
    id: 'cat_citrus',
    element: 'sun',
    coatPrimary: '#f09848',
    coatSecondary: '#d1651d',
    bellyColor: '#f7ece1',
    earInner: '#f2aba0',
    noseColor: '#e37768',
    eyeColor: '#3d2210',
    blushColor: '#f29e91',
    pattern: 'tuxedo',
    earStyle: 'standard',
    accessory: 'citrus_sprout',
    accentColor: '#56b85a',
  },
  cat_basil: {
    id: 'cat_basil',
    element: 'mint',
    coatPrimary: '#7ea86c',
    coatSecondary: '#496e3c',
    bellyColor: '#edf0e1',
    earInner: '#e3a6a4',
    noseColor: '#d47c79',
    eyeColor: '#243b1d',
    blushColor: '#e69e9c',
    pattern: 'tabby',
    earStyle: 'standard',
    accessory: 'straw_hat',
    accentColor: '#e0b865',
    fluffyRuff: true,
  },
  cat_macaron: {
    id: 'cat_macaron',
    element: 'berry',
    coatPrimary: '#ebb8cf',
    coatSecondary: '#b876a8',
    bellyColor: '#f5e8ef',
    earInner: '#f29eb8',
    noseColor: '#e06c92',
    eyeColor: '#45223b',
    blushColor: '#f296b4',
    pattern: 'gradient',
    earStyle: 'standard',
    accessory: 'chef_hat',
    accentColor: '#f0d9e4',
  },
  cat_fjord: {
    id: 'cat_fjord',
    element: 'sky',
    coatPrimary: '#a8c2d9',
    coatSecondary: '#587fa3',
    bellyColor: '#eaf0f5',
    earInner: '#d9aab8',
    noseColor: '#cc7c96',
    eyeColor: '#213a52',
    blushColor: '#e3a3b5',
    pattern: 'gradient',
    earStyle: 'standard',
    accessory: 'nordic_sweater',
    accentColor: '#366ea6',
    fluffyRuff: true,
  },
  cat_croissant: {
    id: 'cat_croissant',
    element: 'sun',
    coatPrimary: '#e3a652',
    coatSecondary: '#ad6824',
    bellyColor: '#f5e4c8',
    earInner: '#eba89e',
    noseColor: '#db7a6c',
    eyeColor: '#3d220e',
    blushColor: '#eda096',
    pattern: 'gradient',
    earStyle: 'standard',
    accessory: 'croissant_beret',
    accentColor: '#c9722c',
    fluffyRuff: true,
  },
  cat_bamboo: {
    id: 'cat_bamboo',
    element: 'mint',
    coatPrimary: '#e8e0c5',
    coatSecondary: '#3b996e',
    bellyColor: '#f2eee0',
    earInner: '#e6aab0',
    noseColor: '#d97c87',
    eyeColor: '#1c4230',
    blushColor: '#eba0a8',
    pattern: 'rosette',
    earStyle: 'standard',
    accessory: 'bamboo_ribbon',
    accentColor: '#2eb072',
  },
  cat_lychee: {
    id: 'cat_lychee',
    element: 'berry',
    coatPrimary: '#f2c7cf',
    coatSecondary: '#cf748c',
    bellyColor: '#f5eaed',
    earInner: '#f29eb3',
    noseColor: '#e06787',
    eyeColor: '#471e2b',
    blushColor: '#f294ab',
    pattern: 'gradient',
    earStyle: 'standard',
    accessory: 'blossom_clip',
    accentColor: '#f58ca8',
  },
  cat_glacier: {
    id: 'cat_glacier',
    element: 'sky',
    coatPrimary: '#e6eff7',
    coatSecondary: '#9ac5ed',
    bellyColor: '#f2f7fa',
    earInner: '#e0b8d1',
    noseColor: '#d68cb5',
    eyeColor: '#295d8f',
    blushColor: '#e8adc9',
    pattern: 'gradient',
    earStyle: 'standard',
    accessory: 'crystal_tiara',
    accentColor: '#66b8ff',
    fluffyRuff: true,
  },
  cat_aurora: {
    id: 'cat_aurora',
    element: 'sky',
    coatPrimary: '#b5d9f2',
    coatSecondary: '#478cd4',
    bellyColor: '#ecf5fa',
    earInner: '#d8b2e6',
    noseColor: '#c982db',
    eyeColor: '#244582',
    blushColor: '#e0a6eb',
    pattern: 'gradient',
    earStyle: 'lynx',
    accessory: 'aurora_tiara',
    accentColor: '#6ce0d8',
    fluffyRuff: true,
  },
  cat_amethyst: {
    id: 'cat_amethyst',
    element: 'plum',
    coatPrimary: '#c6b0e6',
    coatSecondary: '#734bb8',
    bellyColor: '#efe8f7',
    earInner: '#dfa6d9',
    noseColor: '#c472ba',
    eyeColor: '#361b61',
    blushColor: '#e39ed9',
    pattern: 'siamese',
    earStyle: 'standard',
    accessory: 'crescent_diadem',
    accentColor: '#9c5ee8',
    fluffyRuff: true,
  },
};

function resolveRecipe(id: string): CatVisualRecipe {
  return CAT_VISUAL_RECIPES[id] ?? CAT_VISUAL_RECIPES.cat_tabby;
}

function addEarMesh(
  earPivot: THREE.Group,
  side: -1 | 1,
  style: CatEarStyle,
  coatMat: THREE.Material,
  tipMat: THREE.Material,
  innerMat: THREE.Material,
  outline: boolean,
): void {
  const outerGeo = new THREE.ConeGeometry(0.115, 0.24, 14);
  const outerMesh = new THREE.Mesh(outerGeo, style === 'lynx' ? tipMat : coatMat);
  outerMesh.name = side < 0 ? 'ear_outer_l' : 'ear_outer_r';

  const innerGeo = new THREE.ConeGeometry(0.068, 0.16, 12);
  const innerMesh = new THREE.Mesh(innerGeo, innerMat);
  innerMesh.position.set(0, -0.01, 0.036);
  innerMesh.scale.set(1, 1, 0.45);

  if (style === 'folded') {
    outerMesh.position.set(0, 0.04, 0.05);
    outerMesh.rotation.set(0.92, 0, side * -0.45);
    outerMesh.scale.set(1.05, 0.85, 0.68);
    innerMesh.position.set(0, -0.01, 0.03);
    outerMesh.add(innerMesh);
    earPivot.add(outerMesh);
  } else if (style === 'curled') {
    outerMesh.position.set(0, 0.09, -0.01);
    outerMesh.rotation.set(-0.32, 0, side * -0.32);
    outerMesh.scale.set(0.96, 1.0, 0.68);
    outerMesh.add(innerMesh);
    const curlTip = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), tipMat);
    curlTip.position.set(0, 0.11, -0.03);
    outerMesh.add(curlTip);
    earPivot.add(outerMesh);
  } else if (style === 'lynx') {
    outerMesh.position.set(0, 0.11, 0);
    outerMesh.rotation.set(0.08, 0, side * -0.22);
    outerMesh.scale.set(0.95, 1.18, 0.68);
    outerMesh.add(innerMesh);
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.11, 8), tipMat);
    tuft.position.set(0, 0.145, 0);
    outerMesh.add(tuft);
    earPivot.add(outerMesh);
  } else {
    outerMesh.position.set(0, 0.095, 0);
    outerMesh.rotation.set(0.1, 0, side * -0.26);
    outerMesh.scale.set(1.0, 1.0, 0.68);
    outerMesh.add(innerMesh);
    earPivot.add(outerMesh);
  }

  if (outline) {
    addWarmUmberOutline(outerMesh, 1.06);
  }
}

function addAccessory(
  headPivot: THREE.Group,
  torso: THREE.Group,
  recipe: CatVisualRecipe,
  isPeek: boolean,
): void {
  const goldMat = createCozyMetalMaterial({ color: '#e6b84c', roughness: 0.24, metalness: 0.72 });
  const accentMat = createCozyClayMaterial({ color: recipe.accentColor, roughness: 0.45 });
  const fabricMat = createCozyPlushMaterial({ color: recipe.accentColor, roughness: 0.68 });
  const whiteTrimMat = createCozyPlushMaterial({ color: '#f2eadc', roughness: 0.72 });

  const makeCrown = (yOffset: number, scale = 1): THREE.Group => {
    const crown = new THREE.Group();
    crown.position.set(0, yOffset, 0.02);
    crown.scale.setScalar(scale);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.105, 0.06, 16), goldMat);
    crown.add(band);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const point = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.068, 8), goldMat);
      point.position.set(Math.cos(a) * 0.095, 0.055, Math.sin(a) * 0.095);
      crown.add(point);
    }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.028, 0), accentMat);
    gem.position.set(0, 0.01, 0.115);
    crown.add(gem);
    return crown;
  };

  switch (recipe.accessory) {
    case 'crown_cloak': {
      headPivot.add(makeCrown(0.28, isPeek ? 0.85 : 1.0));
      if (!isPeek) {
        const cloak = new THREE.Mesh(
          new THREE.CylinderGeometry(0.21, 0.34, 0.38, 16, 1, true, Math.PI * 0.35, Math.PI * 1.3),
          fabricMat,
        );
        cloak.position.set(0, -0.02, -0.04);
        torso.add(cloak);
      }
      break;
    }
    case 'empress_crown': {
      headPivot.add(makeCrown(0.28, isPeek ? 0.85 : 1.05));
      break;
    }
    case 'honey_crown': {
      headPivot.add(makeCrown(0.27, 0.78));
      break;
    }
    case 'knit_scarf':
    case 'nordic_sweater': {
      const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.058, 10, 20), fabricMat);
      scarf.rotation.x = Math.PI / 2;
      scarf.position.set(0, 0.21, 0.02);
      torso.add(scarf);
      const tailEnd = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.16, 0.045), fabricMat);
      tailEnd.position.set(0.14, 0.11, 0.19);
      tailEnd.rotation.z = -0.25;
      torso.add(tailEnd);
      if (recipe.accessory === 'nordic_sweater' && !isPeek) {
        const sweater = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.28, 0.22, 18), fabricMat);
        sweater.position.set(0, 0.02, 0);
        torso.add(sweater);
        const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.262, 0.018, 8, 22), whiteTrimMat);
        stripe.rotation.x = Math.PI / 2;
        stripe.position.set(0, 0.03, 0);
        torso.add(stripe);
      }
      break;
    }
    case 'bow_bell':
    case 'tux_bow':
    case 'sailor_bow':
    case 'mochi_blush_bow':
    case 'bobtail_ribbon': {
      const bow = new THREE.Group();
      bow.position.set(0, isPeek ? -0.22 : 0.20, 0.24);
      const wingL = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.10, 8), fabricMat);
      wingL.rotation.z = Math.PI / 2;
      wingL.position.set(-0.052, 0, 0);
      const wingR = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.10, 8), fabricMat);
      wingR.rotation.z = -Math.PI / 2;
      wingR.position.set(0.052, 0, 0);
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 10), fabricMat);
      bow.add(wingL, wingR, knot);
      if (recipe.accessory === 'bow_bell') {
        const bell = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 10), goldMat);
        bell.position.set(0, -0.045, 0.012);
        bow.add(bell);
      }
      if (isPeek) {
        headPivot.add(bow);
      } else {
        torso.add(bow);
      }
      break;
    }
    case 'wizard_hat': {
      const hat = new THREE.Group();
      hat.position.set(0.02, 0.24, -0.02);
      hat.rotation.z = -0.1;
      const brim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.30, 0.03, 18),
        fabricMat,
      );
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.28, 16), fabricMat);
      cone.position.set(0, 0.15, 0);
      cone.rotation.z = -0.12;
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.02, 8, 18), goldMat);
      band.rotation.x = Math.PI / 2;
      band.position.set(0, 0.025, 0);
      hat.add(brim, cone, band);
      if (isPeek) hat.scale.setScalar(0.72);
      headPivot.add(hat);
      break;
    }
    case 'berry_beret':
    case 'croissant_beret': {
      const beret = new THREE.Group();
      beret.position.set(-0.06, 0.24, 0);
      beret.rotation.z = 0.22;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), fabricMat);
      cap.scale.set(1.15, 0.48, 1.08);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.055, 8), fabricMat);
      stem.position.set(0, 0.08, 0);
      beret.add(cap, stem);
      if (isPeek) beret.scale.setScalar(0.78);
      headPivot.add(beret);
      break;
    }
    case 'straw_hat': {
      const hat = new THREE.Group();
      hat.position.set(0, 0.25, 0);
      const strawMat = createCozyWoodMaterial({ color: '#e6c273', roughness: 0.65 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.028, 20), strawMat);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.11, 18), strawMat);
      crown.position.y = 0.06;
      const ribbon = new THREE.Mesh(
        new THREE.TorusGeometry(0.165, 0.018, 8, 20),
        createCozyClayMaterial({ color: '#45a365' }),
      );
      ribbon.rotation.x = Math.PI / 2;
      ribbon.position.y = 0.022;
      hat.add(brim, crown, ribbon);
      if (isPeek) hat.scale.setScalar(0.75);
      headPivot.add(hat);
      break;
    }
    case 'chef_hat': {
      const hat = new THREE.Group();
      hat.position.set(0, 0.25, 0);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.09, 16), whiteTrimMat);
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), whiteTrimMat);
      puff.position.y = 0.09;
      puff.scale.set(1.05, 0.72, 1.05);
      hat.add(band, puff);
      if (isPeek) hat.scale.setScalar(0.76);
      headPivot.add(hat);
      break;
    }
    case 'star_specs': {
      const specs = new THREE.Group();
      specs.position.set(0, 0.01, 0.31);
      for (const sx of [-0.11, 0.11]) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.011, 8, 16), goldMat);
        rim.position.x = sx;
        specs.add(rim);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.014, 0.014), goldMat);
      specs.add(bridge);
      headPivot.add(specs);
      break;
    }
    case 'matcha_leaf':
    case 'citrus_sprout':
    case 'bamboo_ribbon': {
      const sprout = new THREE.Group();
      sprout.position.set(0, 0.26, 0.02);
      const leafMat = createCozyClayMaterial({ color: recipe.accentColor, roughness: 0.45 });
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.08, 8), leafMat);
      stem.position.y = 0.03;
      const leafL = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), leafMat);
      leafL.scale.set(1.3, 0.38, 0.75);
      leafL.position.set(-0.045, 0.07, 0);
      leafL.rotation.z = 0.35;
      const leafR = leafL.clone();
      leafR.position.set(0.045, 0.07, 0);
      leafR.rotation.z = -0.35;
      sprout.add(stem, leafL, leafR);
      headPivot.add(sprout);
      break;
    }
    case 'blossom_clip': {
      const flower = new THREE.Group();
      flower.position.set(0.22, 0.22, 0.10);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const petal = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), accentMat);
        petal.scale.set(1, 0.45, 1);
        petal.position.set(Math.cos(a) * 0.036, Math.sin(a) * 0.036, 0);
        flower.add(petal);
      }
      const center = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), goldMat);
      center.position.z = 0.012;
      flower.add(center);
      headPivot.add(flower);
      break;
    }
    case 'crystal_tiara':
    case 'aurora_tiara':
    case 'crescent_diadem': {
      const tiara = new THREE.Group();
      tiara.position.set(0, 0.26, 0.08);
      const gemMat = createCozyClayMaterial({
        color: recipe.accentColor,
        emissive: recipe.accentColor,
        emissiveIntensity: 0.28,
        roughness: 0.2,
      });
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.014, 8, 18, Math.PI), goldMat);
      arc.rotation.z = 0;
      tiara.add(arc);
      const centerGem = new THREE.Mesh(
        recipe.accessory === 'crescent_diadem'
          ? new THREE.TorusGeometry(0.042, 0.014, 8, 16, Math.PI * 1.4)
          : new THREE.OctahedronGeometry(0.042, 0),
        gemMat,
      );
      centerGem.position.set(0, 0.045, 0.12);
      if (recipe.accessory === 'crescent_diadem') {
        centerGem.rotation.z = Math.PI * 0.3;
      }
      tiara.add(centerGem);
      if (isPeek) tiara.scale.setScalar(0.8);
      headPivot.add(tiara);
      break;
    }
    case 'galactic_halo': {
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.24, 0.016, 8, 28),
        createCozyClayMaterial({
          color: '#c98aff',
          emissive: '#9f59ff',
          emissiveIntensity: 0.45,
          roughness: 0.2,
        }),
      );
      halo.position.set(0, isPeek ? 0.30 : 0.34, -0.02);
      halo.rotation.x = Math.PI / 2 - 0.18;
      if (isPeek) halo.scale.setScalar(0.75);
      headPivot.add(halo);
      break;
    }
    case 'comet_star':
    case 'clover_collar':
    case 'velvet_pearl':
    default: {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.028, 8, 20), fabricMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, 0.19, 0.02);
      const charm = new THREE.Mesh(new THREE.OctahedronGeometry(0.04, 0), goldMat);
      charm.position.set(0, 0.15, 0.23);
      torso.add(collar, charm);
      break;
    }
  }
}

function buildCatClips(
  recipe: CatVisualRecipe,
  headPivot: THREE.Group,
  bodyPivot: THREE.Group,
  earL: THREE.Group,
  earR: THREE.Group,
  pawL: THREE.Group,
  pawR: THREE.Group,
  tail1: THREE.Group,
  tail2: THREE.Group,
  eyesGroup: THREE.Group,
): THREE.AnimationClip[] {
  const qRest = new THREE.Quaternion();
  const makeRotTrack = (name: string, times: number[], eulers: Array<[number, number, number]>) => {
    const values: number[] = [];
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    for (const [rx, ry, rz] of eulers) {
      e.set(rx, ry, rz);
      q.setFromEuler(e);
      values.push(q.x, q.y, q.z, q.w);
    }
    return new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, values);
  };

  const headRest = headPivot.position.clone();
  const bodyRest = bodyPivot.position.clone();

  // 1. IDLE clip (2.4s loop)
  const idleClip = new THREE.AnimationClip('idle', 2.4, [
    new THREE.VectorKeyframeTrack(
      `${bodyPivot.name}.scale`,
      [0, 1.2, 2.4],
      [1, 1, 1, 1.025, 0.975, 1.025, 1, 1, 1],
    ),
    new THREE.VectorKeyframeTrack(
      `${headPivot.name}.position`,
      [0, 1.2, 2.4],
      [
        headRest.x, headRest.y, headRest.z,
        headRest.x, headRest.y - 0.014, headRest.z,
        headRest.x, headRest.y, headRest.z,
      ],
    ),
    makeRotTrack(headPivot.name, [0, 0.8, 1.6, 2.4], [
      [0, 0, 0],
      [0.02, 0.05, 0.03],
      [-0.01, -0.05, -0.03],
      [0, 0, 0],
    ]),
    makeRotTrack(earL.name, [0, 0.45, 0.65, 2.4], [
      [0, 0, 0],
      [0.08, 0, 0.14],
      [0, 0, 0],
      [0, 0, 0],
    ]),
    makeRotTrack(earR.name, [0, 1.4, 1.6, 2.4], [
      [0, 0, 0],
      [0.08, 0, -0.14],
      [0, 0, 0],
      [0, 0, 0],
    ]),
    makeRotTrack(tail1.name, [0, 0.6, 1.2, 1.8, 2.4], [
      [0, 0, 0],
      [0.04, 0.24, 0.06],
      [0, 0, 0],
      [0.04, -0.24, -0.06],
      [0, 0, 0],
    ]),
    makeRotTrack(tail2.name, [0, 0.6, 1.2, 1.8, 2.4], [
      [0, 0, 0],
      [0.06, 0.26, 0],
      [0, 0, 0],
      [0.06, -0.26, 0],
      [0, 0, 0],
    ]),
    new THREE.VectorKeyframeTrack(
      `${eyesGroup.name}.scale`,
      [0, 1.9, 2.0, 2.1, 2.4],
      [1, 1, 1, 1, 1, 1, 1, 0.12, 1, 1, 1, 1, 1, 1, 1],
    ),
  ]);

  // 2. HAPPY clip (1.0s loop)
  const happyClip = new THREE.AnimationClip('happy', 1.0, [
    new THREE.VectorKeyframeTrack(
      `${bodyPivot.name}.position`,
      [0, 0.25, 0.5, 0.75, 1.0],
      [
        bodyRest.x, bodyRest.y, bodyRest.z,
        bodyRest.x, bodyRest.y + 0.13, bodyRest.z,
        bodyRest.x, bodyRest.y, bodyRest.z,
        bodyRest.x, bodyRest.y + 0.10, bodyRest.z,
        bodyRest.x, bodyRest.y, bodyRest.z,
      ],
    ),
    makeRotTrack(headPivot.name, [0, 0.25, 0.5, 0.75, 1.0], [
      [0, 0, 0],
      [-0.08, 0.08, 0.09],
      [0, 0, 0],
      [-0.08, -0.08, -0.09],
      [0, 0, 0],
    ]),
    makeRotTrack(pawL.name, [0, 0.25, 0.5, 0.75, 1.0], [
      [0, 0, 0],
      [-0.65, 0, 0.18],
      [-0.1, 0, 0],
      [-0.55, 0, 0.15],
      [0, 0, 0],
    ]),
    makeRotTrack(pawR.name, [0, 0.25, 0.5, 0.75, 1.0], [
      [0, 0, 0],
      [-0.1, 0, 0],
      [-0.65, 0, -0.18],
      [-0.1, 0, 0],
      [0, 0, 0],
    ]),
    makeRotTrack(tail1.name, [0, 0.25, 0.5, 0.75, 1.0], [
      [0, 0, 0],
      [0.1, 0.45, 0],
      [0, 0, 0],
      [0.1, -0.45, 0],
      [0, 0, 0],
    ]),
  ]);

  // 3. PET clip (1.2s cozy lean + purr)
  const petClip = new THREE.AnimationClip('pet', 1.2, [
    new THREE.VectorKeyframeTrack(
      `${bodyPivot.name}.scale`,
      [0, 0.3, 0.6, 0.9, 1.2],
      [1, 1, 1, 1.06, 0.93, 1.05, 1.02, 0.98, 1.02, 1.06, 0.93, 1.05, 1, 1, 1],
    ),
    makeRotTrack(headPivot.name, [0, 0.4, 0.8, 1.2], [
      [0, 0, 0],
      [0.12, 0.14, 0.18],
      [0.10, -0.12, -0.14],
      [0, 0, 0],
    ]),
    makeRotTrack(earL.name, [0, 0.4, 0.8, 1.2], [
      [0, 0, 0],
      [0.18, 0, 0.22],
      [0.15, 0, 0.18],
      [0, 0, 0],
    ]),
    makeRotTrack(earR.name, [0, 0.4, 0.8, 1.2], [
      [0, 0, 0],
      [0.18, 0, -0.22],
      [0.15, 0, -0.18],
      [0, 0, 0],
    ]),
    new THREE.VectorKeyframeTrack(
      `${eyesGroup.name}.scale`,
      [0, 0.2, 1.0, 1.2],
      [1, 1, 1, 1, 0.28, 1, 1, 0.28, 1, 1, 1, 1],
    ),
  ]);

  // 4. SKILL clip (0.9s energetic skill pounce)
  const skillClip = new THREE.AnimationClip('skill', 0.9, [
    new THREE.VectorKeyframeTrack(
      `${bodyPivot.name}.position`,
      [0, 0.28, 0.62, 0.9],
      [
        bodyRest.x, bodyRest.y, bodyRest.z,
        bodyRest.x, bodyRest.y + 0.22, bodyRest.z + 0.04,
        bodyRest.x, bodyRest.y + 0.08, bodyRest.z,
        bodyRest.x, bodyRest.y, bodyRest.z,
      ],
    ),
    makeRotTrack(bodyPivot.name, [0, 0.28, 0.62, 0.9], [
      [0, 0, 0],
      [-0.14, 0.2, 0],
      [0.06, -0.12, 0],
      [0, 0, 0],
    ]),
    makeRotTrack(pawL.name, [0, 0.28, 0.9], [
      [0, 0, 0],
      [-0.95, 0, 0.2],
      [0, 0, 0],
    ]),
    makeRotTrack(pawR.name, [0, 0.28, 0.9], [
      [0, 0, 0],
      [-0.95, 0, -0.2],
      [0, 0, 0],
    ]),
  ]);

  // 5. SLEEP clip (3.0s slow snooze)
  const sleepClip = new THREE.AnimationClip('sleep', 3.0, [
    new THREE.VectorKeyframeTrack(
      `${bodyPivot.name}.scale`,
      [0, 1.5, 3.0],
      [1.04, 0.88, 1.04, 1.08, 0.84, 1.08, 1.04, 0.88, 1.04],
    ),
    new THREE.VectorKeyframeTrack(
      `${headPivot.name}.position`,
      [0, 1.5, 3.0],
      [
        headRest.x, headRest.y - 0.09, headRest.z + 0.05,
        headRest.x, headRest.y - 0.11, headRest.z + 0.05,
        headRest.x, headRest.y - 0.09, headRest.z + 0.05,
      ],
    ),
    makeRotTrack(headPivot.name, [0, 1.5, 3.0], [
      [0.24, 0, 0.08],
      [0.28, 0, 0.12],
      [0.24, 0, 0.08],
    ]),
    new THREE.VectorKeyframeTrack(
      `${eyesGroup.name}.scale`,
      [0, 3.0],
      [1, 0.12, 1, 1, 0.12, 1],
    ),
    makeRotTrack(tail1.name, [0, 1.5, 3.0], [
      [0.05, 0.42, 0],
      [0.05, 0.50, 0],
      [0.05, 0.42, 0],
    ]),
  ]);

  void qRest;
  void recipe;
  return [idleClip, happyClip, petClip, skillClip, sleepClip];
}

export function buildProceduralCat(
  id: string,
  options: ProceduralCatOptions = {},
): ProceduralCatBuildResult {
  const recipe = resolveRecipe(id);
  const isPeek = options.variant === 'peek';
  const outline = options.outline ?? true;

  const group = new THREE.Group();
  group.name = `${id}_procedural`;

  const coatMat = createCozyPlushMaterial({ color: recipe.coatPrimary, roughness: 0.68 });
  const secondaryMat = createCozyPlushMaterial({ color: recipe.coatSecondary, roughness: 0.66 });
  const bellyMat = createCozyPlushMaterial({ color: recipe.bellyColor, roughness: 0.72 });
  const earInnerMat = createCozyClayMaterial({ color: recipe.earInner, roughness: 0.52 });
  const noseMat = createCozyClayMaterial({ color: recipe.noseColor, roughness: 0.42 });
  const blushMat = createCozyClayMaterial({
    color: recipe.blushColor,
    roughness: 0.55,
    transparent: true,
    opacity: 0.78,
  });
  const eyeMat = createCozyClayMaterial({ color: recipe.eyeColor, roughness: 0.18, maxChannel: 0.92 });
  const catchlightMat = new THREE.MeshBasicMaterial({ color: '#fff8ef' });
  const whiskerMat = createCozyClayMaterial({ color: '#3b2416', roughness: 0.4 });

  const tintableMaterials: THREE.MeshStandardMaterial[] = [
    coatMat,
    secondaryMat,
    bellyMat,
    earInnerMat,
    noseMat,
  ];

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'cat_body_pivot';
  group.add(bodyPivot);

  const torsoGroup = new THREE.Group();
  torsoGroup.name = 'cat_torso';
  torsoGroup.position.set(0, isPeek ? 0.18 : 0.30, 0);
  bodyPivot.add(torsoGroup);

  // Main chubby torso
  const torsoMesh = new THREE.Mesh(new THREE.SphereGeometry(0.285, 22, 18), coatMat);
  torsoMesh.name = 'cat_torso_mesh';
  torsoMesh.scale.set(0.95, isPeek ? 0.72 : 1.04, 0.92);
  if (outline) addWarmUmberOutline(torsoMesh, 1.04);
  torsoGroup.add(torsoMesh);

  // Belly/chest patch
  const bellyMesh = new THREE.Mesh(new THREE.SphereGeometry(0.20, 16, 14), bellyMat);
  bellyMesh.position.set(0, -0.02, 0.125);
  bellyMesh.scale.set(0.86, isPeek ? 0.65 : 0.94, 0.62);
  torsoGroup.add(bellyMesh);

  // Optional fluffy chest ruff
  if (recipe.fluffyRuff && !isPeek) {
    const ruff = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), bellyMat);
    ruff.position.set(0, 0.18, 0.14);
    ruff.scale.set(1.18, 0.56, 0.85);
    torsoGroup.add(ruff);
  }

  // Coat markings on torso
  if (recipe.pattern === 'tabby' || recipe.pattern === 'rosette') {
    for (let i = -1; i <= 1; i++) {
      const stripe = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), secondaryMat);
      stripe.position.set(i * 0.12, 0.06, -0.22);
      stripe.scale.set(0.55, 1.35, 0.45);
      torsoGroup.add(stripe);
    }
  } else if (recipe.pattern === 'calico') {
    const patch1 = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), secondaryMat);
    patch1.position.set(0.16, 0.06, 0.08);
    patch1.scale.set(0.8, 0.9, 0.8);
    const patch2 = new THREE.Mesh(
      new THREE.SphereGeometry(0.095, 12, 10),
      createCozyPlushMaterial({ color: '#5c3c28' }),
    );
    patch2.position.set(-0.15, -0.04, -0.06);
    torsoGroup.add(patch1, patch2);
  } else if (recipe.pattern === 'galaxy') {
    const spotMat = createCozyClayMaterial({
      color: '#cfa3ff',
      emissive: '#9457eb',
      emissiveIntensity: 0.4,
    });
    for (const [sx, sy, sz] of [
      [0.14, 0.08, 0.18],
      [-0.16, -0.02, 0.16],
      [0.05, 0.04, -0.24],
    ] as const) {
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.032, 0), spotMat);
      star.position.set(sx, sy, sz);
      torsoGroup.add(star);
    }
  }

  // Head pivot
  const headPivot = new THREE.Group();
  headPivot.name = 'cat_head_pivot';
  headPivot.position.set(0, isPeek ? 0.50 : 0.69, 0.03);
  bodyPivot.add(headPivot);

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.305, 24, 20), coatMat);
  headMesh.name = 'cat_head_mesh';
  headMesh.scale.set(1.08, 0.94, 0.98);
  if (outline) addWarmUmberOutline(headMesh, 1.038);
  headPivot.add(headMesh);

  // Siamese/tuxedo face mask or forehead stripes
  if (recipe.pattern === 'siamese') {
    const mask = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 12), secondaryMat);
    mask.position.set(0, -0.03, 0.205);
    mask.scale.set(1.05, 0.78, 0.55);
    headPivot.add(mask);
  } else if (recipe.pattern === 'tuxedo') {
    const muzzleWhite = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 12), bellyMat);
    muzzleWhite.position.set(0, -0.095, 0.215);
    muzzleWhite.scale.set(1.22, 0.72, 0.65);
    headPivot.add(muzzleWhite);
  } else if (recipe.pattern === 'tabby') {
    for (const bx of [-0.055, 0, 0.055]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.075, 0.025), secondaryMat);
      bar.position.set(bx, 0.145, 0.265);
      bar.rotation.x = -0.35;
      headPivot.add(bar);
    }
  } else if (recipe.pattern === 'calico') {
    const earPatch = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), secondaryMat);
    earPatch.position.set(0.16, 0.12, 0.12);
    earPatch.scale.set(0.95, 0.85, 0.85);
    headPivot.add(earPatch);
  }

  // Ears
  const earL = new THREE.Group();
  earL.name = 'cat_ear_l';
  earL.position.set(-0.21, 0.21, 0.0);
  addEarMesh(
    earL,
    -1,
    recipe.earStyle,
    coatMat,
    recipe.pattern === 'siamese' || recipe.pattern === 'gradient' ? secondaryMat : coatMat,
    earInnerMat,
    outline,
  );
  headPivot.add(earL);

  const earR = new THREE.Group();
  earR.name = 'cat_ear_r';
  earR.position.set(0.21, 0.21, 0.0);
  addEarMesh(
    earR,
    1,
    recipe.earStyle,
    coatMat,
    recipe.pattern === 'siamese' || recipe.pattern === 'gradient' ? secondaryMat : coatMat,
    earInnerMat,
    outline,
  );
  headPivot.add(earR);

  // Expressive Eyes
  const eyesGroup = new THREE.Group();
  eyesGroup.name = 'cat_eyes';
  eyesGroup.position.set(0, 0.015, 0.275);
  headPivot.add(eyesGroup);

  for (const sx of [-0.115, 0.115]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 12), eyeMat);
    eye.position.set(sx, 0, 0);
    eye.scale.set(0.92, 1.12, 0.65);
    const sparkleBig = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 8), catchlightMat);
    sparkleBig.position.set(sx + 0.014, 0.018, 0.032);
    const sparkleSmall = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 8), catchlightMat);
    sparkleSmall.position.set(sx - 0.012, -0.016, 0.032);
    eyesGroup.add(eye, sparkleBig, sparkleSmall);
  }

  // Nose + Muzzle + Blush + Whiskers
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.028, 3), noseMat);
  nose.rotation.x = Math.PI / 2;
  nose.rotation.z = Math.PI;
  nose.position.set(0, -0.042, 0.305);
  headPivot.add(nose);

  for (const sx of [-0.038, 0.038]) {
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), bellyMat);
    muzzle.position.set(sx, -0.072, 0.28);
    muzzle.scale.set(1.15, 0.85, 0.8);
    headPivot.add(muzzle);
  }

  for (const sx of [-0.18, 0.18]) {
    const blush = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), blushMat);
    blush.position.set(sx, -0.052, 0.245);
    blush.scale.set(1.25, 0.68, 0.45);
    headPivot.add(blush);
  }

  for (const side of [-1, 1] as const) {
    for (let w = -1; w <= 1; w++) {
      const whisker = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.002, 0.13, 6), whiskerMat);
      whisker.position.set(side * 0.21, -0.055 + w * 0.024, 0.23);
      whisker.rotation.z = Math.PI / 2 + side * w * 0.12;
      whisker.rotation.y = side * -0.22;
      headPivot.add(whisker);
    }
  }

  // Front Paws
  const pawMat = recipe.pattern === 'tuxedo'
    ? bellyMat
    : recipe.pattern === 'siamese' || recipe.pattern === 'gradient'
      ? secondaryMat
      : coatMat;

  const pawL = new THREE.Group();
  pawL.name = 'cat_paw_l';
  const pawR = new THREE.Group();
  pawR.name = 'cat_paw_r';

  if (isPeek) {
    pawL.position.set(-0.16, 0.12, 0.24);
    pawR.position.set(0.16, 0.12, 0.24);
  } else {
    pawL.position.set(-0.145, 0.12, 0.175);
    pawR.position.set(0.145, 0.12, 0.175);
  }

  for (const [pawGroup, side] of [[pawL, -1], [pawR, 1]] as const) {
    const pawMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.09, 8, 12), pawMat);
    if (isPeek) {
      pawMesh.rotation.x = Math.PI / 2 - 0.15;
    } else {
      pawMesh.rotation.x = 0.25;
      pawMesh.rotation.z = side * -0.08;
    }
    if (outline) addWarmUmberOutline(pawMesh, 1.06);
    pawGroup.add(pawMesh);
    bodyPivot.add(pawGroup);
  }

  // Back sitting feet (hidden in peek mode)
  if (!isPeek) {
    for (const sx of [-0.18, 0.18]) {
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 10), pawMat);
      foot.position.set(sx, 0.065, 0.05);
      foot.scale.set(0.95, 0.72, 1.35);
      if (outline) addWarmUmberOutline(foot, 1.06);
      bodyPivot.add(foot);
    }
  }

  // Tail (bobtail puff or 2-segment articulated curved tail)
  const tail1 = new THREE.Group();
  tail1.name = 'cat_tail_1';
  tail1.position.set(0, isPeek ? 0.12 : 0.14, -0.24);
  bodyPivot.add(tail1);

  const tail2 = new THREE.Group();
  tail2.name = 'cat_tail_2';
  tail2.position.set(0, 0.12, -0.10);
  tail1.add(tail2);

  if (!isPeek) {
    const tailMat = recipe.pattern === 'siamese' || recipe.pattern === 'gradient' ? secondaryMat : coatMat;
    if (recipe.bobtail) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), tailMat);
      puff.position.set(0, 0.04, -0.04);
      if (outline) addWarmUmberOutline(puff, 1.06);
      tail1.add(puff);
    } else {
      const seg1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.14, 8, 10), coatMat);
      seg1.position.set(0, 0.06, -0.05);
      seg1.rotation.x = -0.7;
      if (outline) addWarmUmberOutline(seg1, 1.06);
      tail1.add(seg1);

      const seg2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.15, 8, 10), tailMat);
      seg2.position.set(0, 0.08, -0.03);
      seg2.rotation.x = -0.25;
      if (outline) addWarmUmberOutline(seg2, 1.06);
      tail2.add(seg2);
    }
  }

  addAccessory(headPivot, torsoGroup, recipe, isPeek);

  const clips = buildCatClips(
    recipe,
    headPivot,
    bodyPivot,
    earL,
    earR,
    pawL,
    pawR,
    tail1,
    tail2,
    eyesGroup,
  );

  return { group, clips, recipe, tintableMaterials };
}
