import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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
  bodyHeight: number;
}

export const CAT_BASE_BODY_HEIGHT = 1.12;

/**
 * Computes a procedural cat's body-only height excluding tall headwear
 * (`userData.isAccessoryHat`), useful for matching proportions across hatted
 * and non-hatted companions.
 */
export function getCatBodyHeight(catRoot: THREE.Object3D): number {
  if (typeof catRoot.userData?.bodyHeight === 'number' && catRoot.userData.bodyHeight > 0) {
    return catRoot.userData.bodyHeight;
  }
  const box = new THREE.Box3();
  const temp = new THREE.Box3();
  catRoot.updateMatrixWorld(true);
  catRoot.traverse((node) => {
    if (!(node as THREE.Mesh).isMesh) return;
    let cur: THREE.Object3D | null = node;
    while (cur && cur !== catRoot) {
      if (cur.userData?.isAccessoryHat) return;
      cur = cur.parent;
    }
    temp.setFromObject(node);
    box.union(temp);
  });
  if (box.isEmpty()) return CAT_BASE_BODY_HEIGHT;
  const size = new THREE.Vector3();
  box.getSize(size);
  return Math.max(0.1, size.y);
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

interface GeoMergePart {
  geo: THREE.BufferGeometry;
  pos?: readonly [number, number, number];
  rot?: readonly [number, number, number];
  scale?: readonly [number, number, number];
  lookAt?: readonly [number, number, number];
}

function mergeTransformedGeometries(
  parts: readonly GeoMergePart[],
  disposeSourceGeos = false,
): THREE.BufferGeometry {
  const mat = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scl = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  let anyIndexed = false;
  let anyNonIndexed = false;
  for (const p of parts) {
    if (p.geo.index) anyIndexed = true;
    else anyNonIndexed = true;
  }
  const forceNonIndexed = anyIndexed && anyNonIndexed;

  const prepared: THREE.BufferGeometry[] = [];
  for (const p of parts) {
    const g = forceNonIndexed && p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    pos.set(p.pos?.[0] ?? 0, p.pos?.[1] ?? 0, p.pos?.[2] ?? 0);
    if (p.lookAt) {
      lookTarget.set(p.lookAt[0], p.lookAt[1], p.lookAt[2]);
      mat.lookAt(lookTarget, pos, up);
      quat.setFromRotationMatrix(mat);
    } else if (p.rot) {
      euler.set(p.rot[0], p.rot[1], p.rot[2]);
      quat.setFromEuler(euler);
    } else {
      quat.identity();
    }
    scl.set(p.scale?.[0] ?? 1, p.scale?.[1] ?? 1, p.scale?.[2] ?? 1);
    mat.compose(pos, quat, scl);
    g.applyMatrix4(mat);
    prepared.push(g);
  }
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (disposeSourceGeos) {
    const unique = new Set(parts.map((p) => p.geo));
    for (const src of unique) src.dispose();
  }
  return merged;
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

  const hasTipDip = tipMat !== coatMat;

  if (style === 'folded') {
    outerMesh.position.set(0, 0.04, 0.05);
    outerMesh.rotation.set(0.92, 0, side * -0.45);
    outerMesh.scale.set(1.05, 0.85, 0.68);
    innerMesh.position.set(0, -0.01, 0.03);
    outerMesh.add(innerMesh);
    if (hasTipDip) {
      const tipCap = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.11, 12), tipMat);
      tipCap.position.set(0, 0.068, 0);
      outerMesh.add(tipCap);
    }
    earPivot.add(outerMesh);
  } else if (style === 'curled') {
    outerMesh.position.set(0, 0.09, -0.01);
    outerMesh.rotation.set(-0.32, 0, side * -0.32);
    outerMesh.scale.set(0.96, 1.0, 0.68);
    outerMesh.add(innerMesh);
    const curlTip = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 10), tipMat);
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
    if (hasTipDip) {
      const tipCap = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.11, 12), tipMat);
      tipCap.position.set(0, 0.066, 0);
      outerMesh.add(tipCap);
    }
    earPivot.add(outerMesh);
  }

  if (outline) {
    addWarmUmberOutline(outerMesh, 1.06);
  }
}

function addAccessory(
  headPivot: THREE.Group,
  torso: THREE.Group,
  tail1: THREE.Group,
  recipe: CatVisualRecipe,
  isPeek: boolean,
): void {
  const goldMat = createCozyMetalMaterial({ color: '#e6b84c', roughness: 0.24, metalness: 0.72 });
  const accentMat = createCozyClayMaterial({ color: recipe.accentColor, roughness: 0.45 });
  const fabricMat = createCozyPlushMaterial({ color: recipe.accentColor, roughness: 0.68 });
  const whiteTrimMat = createCozyPlushMaterial({ color: '#f2eadc', roughness: 0.72 });
  const pearlMat = createCozyClayMaterial({ color: '#f5efe6', roughness: 0.22, metalness: 0.08 });

  const markHat = (node: THREE.Object3D): THREE.Object3D => {
    node.userData.isAccessoryHat = true;
    return node;
  };

  const makeBowTie = (mat: THREE.Material, centerMat: THREE.Material, scale = 1): THREE.Group => {
    const bow = new THREE.Group();
    bow.scale.setScalar(scale);
    const wingL = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.105, 8), mat);
    wingL.rotation.z = Math.PI / 2;
    wingL.position.set(-0.052, 0, 0);
    const wingR = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.105, 8), mat);
    wingR.rotation.z = -Math.PI / 2;
    wingR.position.set(0.052, 0, 0);
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 10), centerMat);
    bow.add(wingL, wingR, knot);
    return bow;
  };

  const makeCrown = (yOffset: number, scale = 1): THREE.Group => {
    const crown = new THREE.Group();
    crown.position.set(0, yOffset, 0.02);
    crown.scale.setScalar(scale);
    const bandGeo = new THREE.CylinderGeometry(0.115, 0.105, 0.055, 14);
    const pointGeo = new THREE.ConeGeometry(0.028, 0.062, 6);
    const parts: GeoMergePart[] = [{ geo: bandGeo }];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      parts.push({ geo: pointGeo, pos: [Math.cos(a) * 0.095, 0.05, Math.sin(a) * 0.095] });
    }
    crown.add(new THREE.Mesh(mergeTransformedGeometries(parts, true), goldMat));
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.028, 0), accentMat);
    gem.position.set(0, 0.01, 0.115);
    crown.add(gem);
    return markHat(crown) as THREE.Group;
  };

  switch (recipe.accessory) {
    case 'crown_cloak': {
      headPivot.add(makeCrown(0.26, isPeek ? 0.8 : 0.84));
      if (!isPeek) {
        const capeMat = createCozyPlushMaterial({
          color: recipe.accentColor,
          roughness: 0.66,
          side: THREE.DoubleSide,
        });
        const goldTrimDoubleMat = createCozyMetalMaterial({
          color: '#e6b84c',
          roughness: 0.28,
          metalness: 0.68,
          side: THREE.DoubleSide,
        });
        const cloak = new THREE.Mesh(
          new THREE.CylinderGeometry(0.22, 0.36, 0.40, 20, 1, true, Math.PI * 0.32, Math.PI * 1.36),
          capeMat,
        );
        cloak.name = 'marmalade_royal_cape';
        cloak.position.set(0, -0.02, -0.03);
        torso.add(cloak);

        // Gold hem trim along bottom of cape
        const capeHem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.352, 0.365, 0.036, 20, 1, true, Math.PI * 0.32, Math.PI * 1.36),
          goldTrimDoubleMat,
        );
        capeHem.position.set(0, -0.205, -0.03);
        torso.add(capeHem);

        // Shoulder cape collar & front gold ribbon bow + clasp (matching mockup)
        const capeCollar = new THREE.Mesh(
          new THREE.TorusGeometry(0.225, 0.024, 8, 22),
          goldMat,
        );
        capeCollar.rotation.x = Math.PI / 2;
        capeCollar.position.set(0, 0.185, 0.01);
        torso.add(capeCollar);

        const frontRibbonBow = makeBowTie(goldMat, goldMat, 0.92);
        frontRibbonBow.position.set(0, 0.165, 0.245);
        for (const side of [-1, 1] as const) {
          const tailRibbon = new THREE.Mesh(
            new THREE.BoxGeometry(0.026, 0.095, 0.014),
            goldMat,
          );
          tailRibbon.position.set(side * 0.032, -0.055, 0.004);
          tailRibbon.rotation.z = side * 0.26;
          frontRibbonBow.add(tailRibbon);
        }
        const clasp = new THREE.Mesh(new THREE.OctahedronGeometry(0.03, 0), accentMat);
        clasp.position.set(0, 0, 0.022);
        frontRibbonBow.add(clasp);
        torso.add(frontRibbonBow);
      }
      break;
    }
    case 'empress_crown': {
      const crown = makeCrown(0.265, isPeek ? 0.8 : 0.96);
      for (const sx of [-0.075, 0.075]) {
        const sideGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.02, 0), accentMat);
        sideGem.position.set(sx, 0.02, 0.092);
        crown.add(sideGem);
      }
      headPivot.add(crown);
      break;
    }
    case 'honey_crown': {
      const crown = makeCrown(0.255, 0.74);
      crown.rotation.z = -0.14;
      crown.position.x = 0.04;
      headPivot.add(crown);
      break;
    }
    case 'knit_scarf':
    case 'nordic_sweater': {
      const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.058, 10, 20), fabricMat);
      scarf.rotation.x = Math.PI / 2;
      scarf.position.set(0, 0.20, 0.02);
      torso.add(scarf);
      const tailEnd = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.16, 0.045), fabricMat);
      tailEnd.position.set(0.14, 0.10, 0.19);
      tailEnd.rotation.z = -0.25;
      torso.add(tailEnd);
      const fringe = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.026, 0.048), whiteTrimMat);
      fringe.position.set(0, -0.08, 0);
      tailEnd.add(fringe);
      if (recipe.accessory === 'nordic_sweater' && !isPeek) {
        const sweater = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.28, 0.22, 18), fabricMat);
        sweater.position.set(0, 0.02, 0);
        torso.add(sweater);
        const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.262, 0.018, 8, 22), whiteTrimMat);
        stripe.rotation.x = Math.PI / 2;
        stripe.position.set(0, 0.03, 0);
        torso.add(stripe);
        const flakeGeo = new THREE.OctahedronGeometry(0.022, 0);
        const flakeParts: GeoMergePart[] = [];
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          flakeParts.push({ geo: flakeGeo, pos: [Math.sin(a) * 0.268, -0.04, Math.cos(a) * 0.268] });
        }
        torso.add(new THREE.Mesh(mergeTransformedGeometries(flakeParts, true), whiteTrimMat));
      }
      break;
    }
    case 'bow_bell': {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.022, 8, 20), fabricMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, 0.19, 0.02);
      const bow = makeBowTie(fabricMat, fabricMat, 1.0);
      bow.position.set(0, isPeek ? -0.22 : 0.19, 0.235);
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 10), goldMat);
      bell.position.set(0, -0.048, 0.014);
      bow.add(bell);
      if (isPeek) {
        headPivot.add(bow);
      } else {
        torso.add(collar, bow);
      }
      break;
    }
    case 'tux_bow': {
      const bow = makeBowTie(fabricMat, goldMat, 1.05);
      bow.position.set(0, isPeek ? -0.21 : 0.195, 0.235);
      if (isPeek) {
        headPivot.add(bow);
      } else {
        torso.add(bow);
        for (const side of [-1, 1] as const) {
          const lapel = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.12, 4), whiteTrimMat);
          lapel.position.set(side * 0.068, 0.135, 0.215);
          lapel.rotation.set(0.25, 0, side * 0.55);
          torso.add(lapel);
        }
        const stud = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), goldMat);
        stud.position.set(0, 0.075, 0.23);
        torso.add(stud);
      }
      break;
    }
    case 'sailor_bow': {
      const bow = makeBowTie(fabricMat, whiteTrimMat, 0.98);
      bow.position.set(0, isPeek ? -0.21 : 0.185, 0.24);
      for (const side of [-1, 1] as const) {
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.105, 0.014), fabricMat);
        tail.position.set(side * 0.028, -0.06, 0);
        tail.rotation.z = side * 0.22;
        bow.add(tail);
      }
      if (isPeek) {
        headPivot.add(bow);
      } else {
        const sailorFlap = new THREE.Mesh(
          new THREE.CylinderGeometry(0.225, 0.275, 0.14, 16, 1, true, Math.PI * 0.35, Math.PI * 1.3),
          createCozyPlushMaterial({ color: recipe.accentColor, roughness: 0.68, side: THREE.DoubleSide }),
        );
        sailorFlap.position.set(0, 0.15, -0.02);
        const flapTrim = new THREE.Mesh(
          new THREE.CylinderGeometry(0.268, 0.276, 0.022, 16, 1, true, Math.PI * 0.35, Math.PI * 1.3),
          createCozyPlushMaterial({ color: '#f2eadc', roughness: 0.7, side: THREE.DoubleSide }),
        );
        flapTrim.position.set(0, 0.088, -0.02);
        torso.add(sailorFlap, flapTrim, bow);
      }
      break;
    }
    case 'mochi_blush_bow': {
      const bow = makeBowTie(fabricMat, pearlMat, 1.18);
      bow.position.set(0, isPeek ? -0.21 : 0.19, 0.242);
      for (const side of [-1, 1] as const) {
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.095, 0.014), fabricMat);
        tail.position.set(side * 0.034, -0.055, 0.004);
        tail.rotation.z = side * 0.24;
        bow.add(tail);
      }
      const earBow = makeBowTie(fabricMat, pearlMat, 0.62);
      earBow.position.set(-0.20, 0.22, 0.10);
      earBow.rotation.z = 0.35;
      headPivot.add(earBow);
      if (isPeek) {
        headPivot.add(bow);
      } else {
        torso.add(bow);
      }
      break;
    }
    case 'bobtail_ribbon': {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.022, 8, 20), fabricMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, 0.19, 0.02);
      const collarBow = makeBowTie(fabricMat, goldMat, 0.85);
      collarBow.position.set(0, isPeek ? -0.22 : 0.18, 0.235);
      if (isPeek) {
        headPivot.add(collarBow);
      } else {
        torso.add(collar, collarBow);
        const tailBow = makeBowTie(fabricMat, goldMat, 0.78);
        tailBow.position.set(0, 0.09, -0.055);
        tailBow.rotation.y = Math.PI;
        tail1.add(tailBow);
      }
      break;
    }
    case 'comet_star': {
      const collar = new THREE.Mesh(
        new THREE.TorusGeometry(0.21, 0.026, 8, 20),
        createCozyPlushMaterial({ color: '#3b6cb8', roughness: 0.66 }),
      );
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, 0.19, 0.02);
      const starCharm = new THREE.Group();
      starCharm.position.set(0, isPeek ? -0.20 : 0.15, 0.242);
      const starPointGeo = new THREE.ConeGeometry(0.018, 0.048, 5);
      const starCoreGeo = new THREE.SphereGeometry(0.02, 6, 6);
      const starParts: GeoMergePart[] = [{ geo: starCoreGeo }];
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
        starParts.push({
          geo: starPointGeo,
          pos: [Math.cos(a) * 0.026, Math.sin(a) * 0.026, 0],
          rot: [0, 0, a - Math.PI / 2],
        });
      }
      starCharm.add(new THREE.Mesh(mergeTransformedGeometries(starParts, true), goldMat));
      // Mini star clip near ear
      const earStar = starCharm.clone();
      earStar.scale.setScalar(0.68);
      earStar.position.set(0.22, 0.21, 0.11);
      headPivot.add(earStar);
      if (isPeek) {
        headPivot.add(starCharm);
      } else {
        torso.add(collar, starCharm);
      }
      break;
    }
    case 'clover_collar': {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.026, 8, 20), fabricMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, 0.19, 0.02);
      const clover = new THREE.Group();
      clover.position.set(0, isPeek ? -0.20 : 0.155, 0.242);
      const leafMat = createCozyClayMaterial({ color: '#39b56a', roughness: 0.4 });
      const lobeGeo = new THREE.SphereGeometry(0.024, 6, 6);
      const stemGeo = new THREE.CylinderGeometry(0.005, 0.006, 0.036, 6);
      const cloverParts: GeoMergePart[] = [{ geo: stemGeo, pos: [0, -0.028, 0] }];
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        cloverParts.push({
          geo: lobeGeo,
          pos: [Math.cos(a) * 0.022, Math.sin(a) * 0.022, 0],
          scale: [1, 1, 0.55],
        });
      }
      clover.add(new THREE.Mesh(mergeTransformedGeometries(cloverParts, true), leafMat));
      const centerDew = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 6), goldMat);
      centerDew.position.set(0, 0, 0.014);
      clover.add(centerDew);
      if (isPeek) {
        headPivot.add(clover);
      } else {
        torso.add(collar, clover);
      }
      break;
    }
    case 'velvet_pearl': {
      const neckBeads = new THREE.Group();
      neckBeads.position.set(0, isPeek ? -0.20 : 0.19, 0.02);
      const beadCount = 12;
      const pearlGeo = new THREE.SphereGeometry(0.026, 6, 6);
      const pearlParts: GeoMergePart[] = [];
      for (let i = 0; i < beadCount; i++) {
        const a = (i / beadCount) * Math.PI * 2;
        pearlParts.push({
          geo: pearlGeo,
          pos: [Math.sin(a) * 0.21, 0, Math.cos(a) * 0.21],
        });
      }
      neckBeads.add(new THREE.Mesh(mergeTransformedGeometries(pearlParts, true), pearlMat));
      const brooch = new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 0), accentMat);
      brooch.position.set(0, -0.035, 0.22);
      neckBeads.add(brooch);
      if (isPeek) {
        headPivot.add(neckBeads);
      } else {
        torso.add(neckBeads);
      }
      break;
    }
    case 'wizard_hat': {
      const hat = new THREE.Group();
      hat.position.set(0.02, 0.22, -0.02);
      hat.rotation.z = -0.1;
      const brim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.27, 0.29, 0.028, 18),
        fabricMat,
      );
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.22, 16), fabricMat);
      cone.position.set(0, 0.12, 0);
      cone.rotation.z = -0.12;
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.142, 0.018, 8, 18), goldMat);
      band.rotation.x = Math.PI / 2;
      band.position.set(0, 0.022, 0);
      const hatStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.025, 0), goldMat);
      hatStar.position.set(0, 0.04, 0.145);
      hat.add(brim, cone, band, hatStar);
      if (isPeek) hat.scale.setScalar(0.72);
      headPivot.add(markHat(hat));
      break;
    }
    case 'berry_beret': {
      const beret = new THREE.Group();
      beret.position.set(-0.06, 0.23, 0);
      beret.rotation.z = 0.22;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.165, 16, 12), fabricMat);
      cap.scale.set(1.15, 0.48, 1.08);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.05, 8), fabricMat);
      stem.position.set(0, 0.075, 0);
      const berryLeaf = new THREE.Mesh(
        new THREE.SphereGeometry(0.036, 8, 8),
        createCozyClayMaterial({ color: '#45a365', roughness: 0.45 }),
      );
      berryLeaf.scale.set(1.3, 0.35, 0.7);
      berryLeaf.position.set(0.045, 0.06, 0.02);
      berryLeaf.rotation.z = -0.35;
      beret.add(cap, stem, berryLeaf);
      if (isPeek) beret.scale.setScalar(0.78);
      headPivot.add(markHat(beret));
      break;
    }
    case 'croissant_beret': {
      const beret = new THREE.Group();
      beret.position.set(-0.05, 0.23, 0);
      beret.rotation.z = 0.18;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.165, 16, 12), fabricMat);
      cap.scale.set(1.15, 0.46, 1.08);
      const crest = new THREE.Mesh(
        new THREE.TorusGeometry(0.082, 0.032, 8, 16, Math.PI * 1.1),
        createCozyClayMaterial({ color: '#e6b84c', roughness: 0.42 }),
      );
      crest.position.set(0, 0.055, 0.02);
      crest.rotation.x = Math.PI * 0.42;
      beret.add(cap, crest);
      if (isPeek) beret.scale.setScalar(0.78);
      headPivot.add(markHat(beret));
      break;
    }
    case 'straw_hat': {
      const hat = new THREE.Group();
      hat.position.set(0, 0.23, 0);
      const strawMat = createCozyWoodMaterial({ color: '#e6c273', roughness: 0.65 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.33, 0.026, 20), strawMat);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.165, 0.095, 18), strawMat);
      crown.position.y = 0.055;
      const ribbon = new THREE.Mesh(
        new THREE.TorusGeometry(0.16, 0.017, 8, 20),
        createCozyClayMaterial({ color: '#45a365' }),
      );
      ribbon.rotation.x = Math.PI / 2;
      ribbon.position.y = 0.02;
      const daisy = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), whiteTrimMat);
      daisy.scale.set(1, 0.45, 1);
      daisy.position.set(0.145, 0.03, 0.095);
      hat.add(brim, crown, ribbon, daisy);
      if (isPeek) hat.scale.setScalar(0.75);
      headPivot.add(markHat(hat));
      break;
    }
    case 'chef_hat': {
      const hat = new THREE.Group();
      hat.position.set(0, 0.23, 0);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.075, 16), whiteTrimMat);
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 12), whiteTrimMat);
      puff.position.y = 0.075;
      puff.scale.set(1.05, 0.68, 1.05);
      hat.add(band, puff);
      if (isPeek) hat.scale.setScalar(0.76);
      headPivot.add(markHat(hat));
      break;
    }
    case 'star_specs': {
      const specs = new THREE.Group();
      specs.position.set(0, 0.01, 0.31);
      for (const sx of [-0.11, 0.11]) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.011, 8, 16), goldMat);
        rim.position.x = sx;
        specs.add(rim);
        const templeStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.018, 0), goldMat);
        templeStar.position.set(sx + Math.sign(sx) * 0.065, 0.03, 0);
        specs.add(templeStar);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.014, 0.014), goldMat);
      specs.add(bridge);
      headPivot.add(specs);
      break;
    }
    case 'matcha_leaf': {
      const sprout = new THREE.Group();
      sprout.position.set(0, 0.25, 0.02);
      const leafMat = createCozyClayMaterial({ color: recipe.accentColor, roughness: 0.45 });
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.075, 8), leafMat);
      stem.position.y = 0.03;
      const leafL = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), leafMat);
      leafL.scale.set(1.3, 0.38, 0.75);
      leafL.position.set(-0.045, 0.065, 0);
      leafL.rotation.z = 0.35;
      const leafR = leafL.clone();
      leafR.position.set(0.045, 0.065, 0);
      leafR.rotation.z = -0.35;
      sprout.add(stem, leafL, leafR);
      headPivot.add(sprout);
      break;
    }
    case 'citrus_sprout': {
      const sprout = new THREE.Group();
      sprout.position.set(0, 0.25, 0.02);
      const leafMat = createCozyClayMaterial({ color: recipe.accentColor, roughness: 0.45 });
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.07, 8), leafMat);
      stem.position.y = 0.03;
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), leafMat);
      leaf.scale.set(1.3, 0.36, 0.75);
      leaf.position.set(-0.042, 0.06, 0);
      leaf.rotation.z = 0.35;
      const fruit = new THREE.Mesh(
        new THREE.SphereGeometry(0.036, 10, 8),
        createCozyClayMaterial({ color: '#f08c2b', roughness: 0.4 }),
      );
      fruit.position.set(0.032, 0.055, 0.01);
      sprout.add(stem, leaf, fruit);
      headPivot.add(sprout);
      break;
    }
    case 'bamboo_ribbon': {
      const ribbon = new THREE.Group();
      ribbon.position.set(0, 0.24, 0.04);
      const jadeMat = createCozyClayMaterial({ color: recipe.accentColor, roughness: 0.44 });
      const bow = makeBowTie(jadeMat, goldMat, 0.78);
      bow.position.set(0.11, 0.02, 0.05);
      bow.rotation.z = -0.25;
      const shootL = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.085, 8), jadeMat);
      shootL.position.set(-0.02, 0.045, 0);
      shootL.rotation.z = 0.22;
      const shootR = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.065, 8), jadeMat);
      shootR.position.set(0.02, 0.038, 0);
      shootR.rotation.z = -0.2;
      ribbon.add(bow, shootL, shootR);
      headPivot.add(ribbon);
      break;
    }
    case 'blossom_clip': {
      const flower = new THREE.Group();
      flower.position.set(0.22, 0.21, 0.11);
      const petalGeo = new THREE.SphereGeometry(0.032, 6, 6);
      const petalParts: GeoMergePart[] = [];
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        petalParts.push({
          geo: petalGeo,
          pos: [Math.cos(a) * 0.036, Math.sin(a) * 0.036, 0],
          scale: [1, 0.45, 1],
        });
      }
      flower.add(new THREE.Mesh(mergeTransformedGeometries(petalParts, true), accentMat));
      const center = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), goldMat);
      center.position.z = 0.012;
      flower.add(center);
      headPivot.add(flower);
      break;
    }
    case 'crystal_tiara':
    case 'aurora_tiara':
    case 'crescent_diadem': {
      const tiara = new THREE.Group();
      tiara.position.set(0, 0.25, 0.08);
      const gemMat = createCozyClayMaterial({
        color: recipe.accentColor,
        emissive: recipe.accentColor,
        emissiveIntensity: 0.28,
        roughness: 0.2,
      });
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.014, 8, 18, Math.PI), goldMat);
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
      } else {
        for (const sx of [-0.058, 0.058]) {
          const sideSpire = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.055, 6), gemMat);
          sideSpire.position.set(sx, 0.036, 0.105);
          sideSpire.rotation.z = -Math.sign(sx) * 0.28;
          tiara.add(sideSpire);
        }
      }
      tiara.add(centerGem);
      if (isPeek) tiara.scale.setScalar(0.8);
      headPivot.add(markHat(tiara));
      break;
    }
    case 'galactic_halo': {
      const haloGroup = new THREE.Group();
      haloGroup.position.set(0, isPeek ? 0.28 : 0.31, -0.02);
      const haloMat = createCozyClayMaterial({
        color: '#c98aff',
        emissive: '#9f59ff',
        emissiveIntensity: 0.45,
        roughness: 0.2,
      });
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.015, 8, 28), haloMat);
      halo.rotation.x = Math.PI / 2 - 0.18;
      haloGroup.add(halo);
      for (const sx of [-0.21, 0.21]) {
        const starlet = new THREE.Mesh(new THREE.OctahedronGeometry(0.024, 0), goldMat);
        starlet.position.set(sx, 0.02, 0.05);
        haloGroup.add(starlet);
      }
      if (isPeek) haloGroup.scale.setScalar(0.75);
      headPivot.add(markHat(haloGroup));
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

  // 1. IDLE clip (2.4s loop): gentle breathing, crisp periodic blink, staggered ear-flicks, head tilt, 2-segment tail swish
  const idleClip = new THREE.AnimationClip('idle', 2.4, [
    new THREE.VectorKeyframeTrack(
      `${bodyPivot.name}.scale`,
      [0, 0.6, 1.2, 1.8, 2.4],
      [1, 1, 1, 1.02, 0.985, 1.02, 1.032, 0.972, 1.03, 1.015, 0.988, 1.015, 1, 1, 1],
    ),
    new THREE.VectorKeyframeTrack(
      `${headPivot.name}.position`,
      [0, 1.2, 2.4],
      [
        headRest.x, headRest.y, headRest.z,
        headRest.x, headRest.y - 0.015, headRest.z,
        headRest.x, headRest.y, headRest.z,
      ],
    ),
    makeRotTrack(headPivot.name, [0, 0.75, 1.55, 2.4], [
      [0, 0, 0],
      [0.025, 0.06, 0.04],
      [-0.015, -0.06, -0.04],
      [0, 0, 0],
    ]),
    makeRotTrack(earL.name, [0, 0.42, 0.56, 0.72, 2.4], [
      [0, 0, 0],
      [0.10, 0, 0.16],
      [-0.04, 0, -0.05],
      [0, 0, 0],
      [0, 0, 0],
    ]),
    makeRotTrack(earR.name, [0, 1.35, 1.50, 1.66, 2.4], [
      [0, 0, 0],
      [0.10, 0, -0.16],
      [-0.04, 0, 0.05],
      [0, 0, 0],
      [0, 0, 0],
    ]),
    makeRotTrack(tail1.name, [0, 0.6, 1.2, 1.8, 2.4], [
      [0, 0, 0],
      [0.04, 0.26, 0.06],
      [0, 0, 0],
      [0.04, -0.26, -0.06],
      [0, 0, 0],
    ]),
    makeRotTrack(tail2.name, [0, 0.45, 0.9, 1.5, 2.0, 2.4], [
      [0, 0, 0],
      [0.06, 0.28, 0.04],
      [0.04, 0.14, 0],
      [0.06, -0.28, -0.04],
      [0.03, -0.12, 0],
      [0, 0, 0],
    ]),
    new THREE.VectorKeyframeTrack(
      `${eyesGroup.name}.scale`,
      [0, 1.85, 1.96, 2.08, 2.4],
      [1, 1, 1, 1, 1, 1, 1, 0.1, 1, 1, 1, 1, 1, 1, 1],
    ),
  ]);

  // 2. HAPPY clip (1.0s loop): bouncy hop, raised waving paw, perky ears, rapid tail wag
  const happyClip = new THREE.AnimationClip('happy', 1.0, [
    new THREE.VectorKeyframeTrack(
      `${bodyPivot.name}.position`,
      [0, 0.25, 0.5, 0.75, 1.0],
      [
        bodyRest.x, bodyRest.y, bodyRest.z,
        bodyRest.x, bodyRest.y + 0.14, bodyRest.z,
        bodyRest.x, bodyRest.y, bodyRest.z,
        bodyRest.x, bodyRest.y + 0.11, bodyRest.z,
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
    makeRotTrack(earL.name, [0, 0.25, 0.5, 0.75, 1.0], [
      [0, 0, 0],
      [-0.1, 0, -0.08],
      [0, 0, 0],
      [-0.1, 0, -0.08],
      [0, 0, 0],
    ]),
    makeRotTrack(earR.name, [0, 0.25, 0.5, 0.75, 1.0], [
      [0, 0, 0],
      [-0.1, 0, 0.08],
      [0, 0, 0],
      [-0.1, 0, 0.08],
      [0, 0, 0],
    ]),
    makeRotTrack(pawL.name, [0, 0.25, 0.5, 0.75, 1.0], [
      [0, 0, 0],
      [-0.35, 0, 0.12],
      [-0.1, 0, 0],
      [-0.35, 0, 0.12],
      [0, 0, 0],
    ]),
    makeRotTrack(pawR.name, [0, 0.2, 0.45, 0.7, 1.0], [
      [0, 0, 0],
      [-0.95, 0.12, -0.28],
      [-0.78, -0.1, -0.12],
      [-0.95, 0.12, -0.28],
      [0, 0, 0],
    ]),
    makeRotTrack(tail1.name, [0, 0.25, 0.5, 0.75, 1.0], [
      [0, 0, 0],
      [0.12, 0.48, 0],
      [0, 0, 0],
      [0.12, -0.48, 0],
      [0, 0, 0],
    ]),
    makeRotTrack(tail2.name, [0, 0.25, 0.5, 0.75, 1.0], [
      [0, 0, 0],
      [0.12, 0.42, 0],
      [0, 0, 0],
      [0.12, -0.42, 0],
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

  // 6. CAST_SWEEP (`clear_row`, 1.0s): rearing up + wide horizontal paw-swipe arc
  const castSweepClip = new THREE.AnimationClip('cast_sweep', 1.0, [
    new THREE.VectorKeyframeTrack(
      `${bodyPivot.name}.position`,
      [0, 0.22, 0.52, 0.82, 1.0],
      [
        bodyRest.x, bodyRest.y, bodyRest.z,
        bodyRest.x, bodyRest.y + 0.14, bodyRest.z,
        bodyRest.x, bodyRest.y + 0.16, bodyRest.z + 0.05,
        bodyRest.x, bodyRest.y + 0.04, bodyRest.z,
        bodyRest.x, bodyRest.y, bodyRest.z,
      ],
    ),
    makeRotTrack(bodyPivot.name, [0, 0.22, 0.52, 0.82, 1.0], [
      [0, 0, 0],
      [-0.1, -0.32, 0.06],
      [0.04, 0.42, -0.08],
      [0, 0.12, 0],
      [0, 0, 0],
    ]),
    makeRotTrack(headPivot.name, [0, 0.22, 0.52, 1.0], [
      [0, 0, 0],
      [-0.06, -0.22, 0],
      [0.02, 0.28, -0.06],
      [0, 0, 0],
    ]),
    makeRotTrack(pawR.name, [0, 0.22, 0.52, 0.82, 1.0], [
      [0, 0, 0],
      [-0.85, -0.55, -0.45],
      [-0.75, 0.65, 0.45],
      [-0.25, 0.2, 0.1],
      [0, 0, 0],
    ]),
    makeRotTrack(pawL.name, [0, 0.22, 0.52, 1.0], [
      [0, 0, 0],
      [-0.3, 0, 0.2],
      [-0.45, 0.15, 0.28],
      [0, 0, 0],
    ]),
    makeRotTrack(earL.name, [0, 0.25, 0.65, 1.0], [
      [0, 0, 0],
      [-0.15, 0, -0.1],
      [-0.1, 0, -0.05],
      [0, 0, 0],
    ]),
    makeRotTrack(earR.name, [0, 0.25, 0.65, 1.0], [
      [0, 0, 0],
      [-0.15, 0, 0.1],
      [-0.1, 0, 0.05],
      [0, 0, 0],
    ]),
  ]);

  // 7. CAST_POUNCE (`bomb_3x3`, 0.95s): crouch anticipation -> high leap -> double-paw slam
  const castPounceClip = new THREE.AnimationClip('cast_pounce', 0.95, [
    new THREE.VectorKeyframeTrack(
      `${bodyPivot.name}.position`,
      [0, 0.18, 0.46, 0.68, 0.82, 0.95],
      [
        bodyRest.x, bodyRest.y, bodyRest.z,
        bodyRest.x, bodyRest.y - 0.04, bodyRest.z - 0.03,
        bodyRest.x, bodyRest.y + 0.34, bodyRest.z + 0.08,
        bodyRest.x, bodyRest.y - 0.03, bodyRest.z + 0.12,
        bodyRest.x, bodyRest.y + 0.05, bodyRest.z + 0.04,
        bodyRest.x, bodyRest.y, bodyRest.z,
      ],
    ),
    new THREE.VectorKeyframeTrack(
      `${bodyPivot.name}.scale`,
      [0, 0.18, 0.46, 0.68, 0.95],
      [1, 1, 1, 1.08, 0.84, 1.08, 0.94, 1.1, 0.94, 1.08, 0.86, 1.08, 1, 1, 1],
    ),
    makeRotTrack(bodyPivot.name, [0, 0.18, 0.46, 0.68, 0.95], [
      [0, 0, 0],
      [0.14, 0, 0],
      [-0.22, 0, 0],
      [0.24, 0, 0],
      [0, 0, 0],
    ]),
    makeRotTrack(pawL.name, [0, 0.18, 0.46, 0.68, 0.95], [
      [0, 0, 0],
      [0.2, 0, 0.15],
      [-1.1, 0, 0.28],
      [0.32, 0, 0.12],
      [0, 0, 0],
    ]),
    makeRotTrack(pawR.name, [0, 0.18, 0.46, 0.68, 0.95], [
      [0, 0, 0],
      [0.2, 0, -0.15],
      [-1.1, 0, -0.28],
      [0.32, 0, -0.12],
      [0, 0, 0],
    ]),
  ]);

  // 8. CAST_CHANNEL (`clear_color`, 1.1s): upright paw-raise channeling + excited ear/tail pulse
  const castChannelClip = new THREE.AnimationClip('cast_channel', 1.1, [
    new THREE.VectorKeyframeTrack(
      `${bodyPivot.name}.position`,
      [0, 0.28, 0.55, 0.82, 1.1],
      [
        bodyRest.x, bodyRest.y, bodyRest.z,
        bodyRest.x, bodyRest.y + 0.12, bodyRest.z,
        bodyRest.x, bodyRest.y + 0.18, bodyRest.z,
        bodyRest.x, bodyRest.y + 0.1, bodyRest.z,
        bodyRest.x, bodyRest.y, bodyRest.z,
      ],
    ),
    makeRotTrack(headPivot.name, [0, 0.28, 0.55, 0.82, 1.1], [
      [0, 0, 0],
      [-0.14, 0.08, 0.06],
      [-0.18, 0, 0],
      [-0.12, -0.08, -0.06],
      [0, 0, 0],
    ]),
    makeRotTrack(pawL.name, [0, 0.25, 0.55, 0.85, 1.1], [
      [0, 0, 0],
      [-1.15, 0, 0.24],
      [-1.28, 0, 0.34],
      [-1.12, 0, 0.22],
      [0, 0, 0],
    ]),
    makeRotTrack(pawR.name, [0, 0.25, 0.55, 0.85, 1.1], [
      [0, 0, 0],
      [-1.15, 0, -0.24],
      [-1.28, 0, -0.34],
      [-1.12, 0, -0.22],
      [0, 0, 0],
    ]),
    makeRotTrack(tail1.name, [0, 0.25, 0.55, 0.85, 1.1], [
      [0, 0, 0],
      [0.14, 0.45, 0],
      [0.14, -0.45, 0],
      [0.14, 0.45, 0],
      [0, 0, 0],
    ]),
    makeRotTrack(tail2.name, [0, 0.25, 0.55, 0.85, 1.1], [
      [0, 0, 0],
      [0.18, 0.48, 0],
      [0.18, -0.48, 0],
      [0.18, 0.48, 0],
      [0, 0, 0],
    ]),
  ]);

  // 9. CAST_SWIRL (`convert_color`, 1.05s): playful swirling paw-circle gesture
  const castSwirlClip = new THREE.AnimationClip('cast_swirl', 1.05, [
    new THREE.VectorKeyframeTrack(
      `${bodyPivot.name}.position`,
      [0, 0.3, 0.65, 1.05],
      [
        bodyRest.x, bodyRest.y, bodyRest.z,
        bodyRest.x, bodyRest.y + 0.09, bodyRest.z,
        bodyRest.x, bodyRest.y + 0.09, bodyRest.z,
        bodyRest.x, bodyRest.y, bodyRest.z,
      ],
    ),
    makeRotTrack(bodyPivot.name, [0, 0.26, 0.52, 0.78, 1.05], [
      [0, 0, 0],
      [0, 0.22, 0.06],
      [0, 0, 0],
      [0, -0.22, -0.06],
      [0, 0, 0],
    ]),
    makeRotTrack(headPivot.name, [0, 0.26, 0.52, 0.78, 1.05], [
      [0, 0, 0],
      [-0.06, -0.14, 0.12],
      [-0.08, 0, 0],
      [-0.06, 0.14, -0.12],
      [0, 0, 0],
    ]),
    makeRotTrack(pawL.name, [0, 0.26, 0.52, 0.78, 1.05], [
      [0, 0, 0],
      [-0.85, 0.35, 0.32],
      [-0.55, -0.25, 0.15],
      [-0.95, 0.2, -0.12],
      [0, 0, 0],
    ]),
    makeRotTrack(pawR.name, [0, 0.26, 0.52, 0.78, 1.05], [
      [0, 0, 0],
      [-0.55, 0.25, -0.15],
      [-0.95, -0.2, 0.12],
      [-0.85, -0.35, -0.32],
      [0, 0, 0],
    ]),
    makeRotTrack(tail1.name, [0, 0.35, 0.7, 1.05], [
      [0, 0, 0],
      [0.08, 0.44, 0.1],
      [0.08, -0.44, -0.1],
      [0, 0, 0],
    ]),
  ]);

  // 10. CAST_BLESS (`add_moves`, 1.1s): double-paw skyward blessing raise + joyful smile blink
  const castBlessClip = new THREE.AnimationClip('cast_bless', 1.1, [
    new THREE.VectorKeyframeTrack(
      `${bodyPivot.name}.position`,
      [0, 0.26, 0.55, 0.84, 1.1],
      [
        bodyRest.x, bodyRest.y, bodyRest.z,
        bodyRest.x, bodyRest.y + 0.16, bodyRest.z,
        bodyRest.x, bodyRest.y + 0.20, bodyRest.z,
        bodyRest.x, bodyRest.y + 0.08, bodyRest.z,
        bodyRest.x, bodyRest.y, bodyRest.z,
      ],
    ),
    makeRotTrack(headPivot.name, [0, 0.3, 0.65, 1.1], [
      [0, 0, 0],
      [-0.16, 0, 0.06],
      [-0.14, 0, -0.06],
      [0, 0, 0],
    ]),
    makeRotTrack(pawL.name, [0, 0.28, 0.7, 1.1], [
      [0, 0, 0],
      [-1.32, 0, 0.36],
      [-1.24, 0, 0.28],
      [0, 0, 0],
    ]),
    makeRotTrack(pawR.name, [0, 0.28, 0.7, 1.1], [
      [0, 0, 0],
      [-1.32, 0, -0.36],
      [-1.24, 0, -0.28],
      [0, 0, 0],
    ]),
    new THREE.VectorKeyframeTrack(
      `${eyesGroup.name}.scale`,
      [0, 0.2, 0.85, 1.1],
      [1, 1, 1, 1, 0.26, 1, 1, 0.26, 1, 1, 1, 1],
    ),
    makeRotTrack(earL.name, [0, 0.3, 0.7, 1.1], [
      [0, 0, 0],
      [-0.14, 0, -0.12],
      [-0.12, 0, -0.1],
      [0, 0, 0],
    ]),
    makeRotTrack(earR.name, [0, 0.3, 0.7, 1.1], [
      [0, 0, 0],
      [-0.14, 0, 0.12],
      [-0.12, 0, 0.1],
      [0, 0, 0],
    ]),
  ]);

  void recipe;
  return [
    idleClip,
    happyClip,
    petClip,
    skillClip,
    sleepClip,
    castSweepClip,
    castPounceClip,
    castChannelClip,
    castSwirlClip,
    castBlessClip,
  ];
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

  // Coat markings on torso (ALL 8 CatCoatPatterns distinct!)
  if (recipe.pattern === 'tabby') {
    const stripeGeo = new THREE.SphereGeometry(0.065, 8, 6);
    const stripeParts: GeoMergePart[] = [];
    for (let i = -1; i <= 1; i++) {
      stripeParts.push({
        geo: stripeGeo,
        pos: [i * 0.12, 0.06, -0.22],
        scale: [0.55, 1.35, 0.45],
      });
    }
    if (!isPeek) {
      for (const side of [-1, 1] as const) {
        for (const sy of [-0.04, 0.06]) {
          stripeParts.push({
            geo: stripeGeo,
            pos: [side * 0.245, sy, 0.02],
            scale: [0.27, 0.39, 0.97],
          });
        }
      }
    }
    torsoGroup.add(new THREE.Mesh(mergeTransformedGeometries(stripeParts, true), secondaryMat));
  } else if (recipe.pattern === 'rosette') {
    // Distinct rosette ring + inner dot clusters on torso flanks & back
    const rosetteCenterMat = createCozyPlushMaterial({
      color: new THREE.Color(recipe.coatPrimary).lerp(new THREE.Color(recipe.coatSecondary), 0.35),
      roughness: 0.66,
    });
    const rosetteCoords: ReadonlyArray<readonly [number, number, number, number]> = isPeek
      ? [
          [0.20, 0.04, 0.12, 0.65],
          [-0.20, 0.04, 0.12, 0.65],
        ]
      : [
          [0.22, 0.07, 0.08, 0.9],
          [-0.22, 0.05, 0.06, 0.9],
          [0.18, -0.08, 0.12, 0.85],
          [-0.18, -0.08, 0.12, 0.85],
          [0.12, 0.08, -0.21, 0.9],
          [-0.12, 0.02, -0.21, 0.85],
        ];
    const ringGeo = new THREE.TorusGeometry(0.046, 0.015, 6, 12);
    const coreGeo = new THREE.SphereGeometry(0.026, 6, 6);
    const ringParts: GeoMergePart[] = [];
    const coreParts: GeoMergePart[] = [];
    for (const [rx, ry, rz, rScale] of rosetteCoords) {
      ringParts.push({
        geo: ringGeo,
        pos: [rx, ry, rz],
        lookAt: [rx * 2, ry, rz * 2],
        scale: [rScale, rScale, 0.45 * rScale],
      });
      coreParts.push({
        geo: coreGeo,
        pos: [rx, ry, rz],
        lookAt: [rx * 2, ry, rz * 2],
        scale: [rScale, rScale, 0.45 * rScale],
      });
    }
    torsoGroup.add(
      new THREE.Mesh(mergeTransformedGeometries(ringParts, true), secondaryMat),
      new THREE.Mesh(mergeTransformedGeometries(coreParts, true), rosetteCenterMat),
    );
  } else if (recipe.pattern === 'gradient') {
    // Soft secondary gradient chest/shoulder accent + lower coat dip
    const dipGeo = new THREE.SphereGeometry(0.185, 12, 10);
    const dipParts: GeoMergePart[] = [
      { geo: dipGeo, pos: [0, 0.14, -0.09], scale: [1.08, 0.56, 0.88] },
    ];
    if (!isPeek) {
      dipParts.push({ geo: dipGeo, pos: [0, -0.11, 0.07], scale: [1.12, 0.72, 0.96] });
    }
    torsoGroup.add(new THREE.Mesh(mergeTransformedGeometries(dipParts, true), secondaryMat));
  } else if (recipe.pattern === 'calico') {
    const patch1 = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), secondaryMat);
    patch1.position.set(0.16, 0.06, 0.08);
    patch1.scale.set(0.8, 0.9, 0.8);
    const patch2 = new THREE.Mesh(
      new THREE.SphereGeometry(0.10, 12, 10),
      createCozyPlushMaterial({ color: '#5c3c28' }),
    );
    patch2.position.set(-0.15, -0.04, -0.06);
    torsoGroup.add(patch1, patch2);
  } else if (recipe.pattern === 'tuxedo') {
    const bib = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.24, 12), bellyMat);
    bib.position.set(0, 0.07, 0.185);
    bib.rotation.x = Math.PI;
    bib.scale.set(1.1, 1.0, 0.45);
    torsoGroup.add(bib);
  } else if (recipe.pattern === 'galaxy') {
    const spotMat = createCozyClayMaterial({
      color: '#cfa3ff',
      emissive: '#9457eb',
      emissiveIntensity: 0.4,
    });
    const nebulaMat = createCozyPlushMaterial({
      color: '#7e5ad4',
      emissive: '#5834b0',
      emissiveIntensity: 0.25,
    });
    const swirlGeo = new THREE.SphereGeometry(0.085, 8, 6);
    const starGeo = new THREE.OctahedronGeometry(0.032, 0);
    torsoGroup.add(
      new THREE.Mesh(
        mergeTransformedGeometries(
          [
            { geo: swirlGeo, pos: [0.16, -0.05, 0.15], scale: [0.85, 0.65, 0.55] },
            { geo: swirlGeo, pos: [-0.18, 0.06, 0.12], scale: [0.85, 0.65, 0.55] },
          ],
          true,
        ),
        nebulaMat,
      ),
      new THREE.Mesh(
        mergeTransformedGeometries(
          [
            { geo: starGeo, pos: [0.14, 0.08, 0.19] },
            { geo: starGeo, pos: [-0.16, -0.02, 0.17] },
            { geo: starGeo, pos: [0.05, 0.04, -0.24] },
          ],
          true,
        ),
        spotMat,
      ),
    );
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

  // Pattern face & head markings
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
    const barGeo = new THREE.BoxGeometry(0.025, 0.075, 0.025);
    const cheekGeo = new THREE.BoxGeometry(0.068, 0.018, 0.02);
    const headStripeParts: GeoMergePart[] = [];
    for (const bx of [-0.055, 0, 0.055]) {
      headStripeParts.push({ geo: barGeo, pos: [bx, 0.145, 0.265], rot: [-0.35, 0, 0] });
    }
    for (const side of [-1, 1] as const) {
      for (const cy of [-0.015, -0.055]) {
        headStripeParts.push({
          geo: cheekGeo,
          pos: [side * 0.23, cy, 0.185],
          rot: [0, side * -0.55, side * 0.14],
        });
      }
    }
    headPivot.add(new THREE.Mesh(mergeTransformedGeometries(headStripeParts, true), secondaryMat));
  } else if (recipe.pattern === 'rosette') {
    for (const side of [-1, 1] as const) {
      const cheekRing = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.01, 8, 12), secondaryMat);
      cheekRing.position.set(side * 0.22, -0.02, 0.19);
      cheekRing.rotation.y = side * 0.72;
      headPivot.add(cheekRing);
    }
    const foreheadSpot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), secondaryMat);
    foreheadSpot.position.set(0, 0.155, 0.25);
    foreheadSpot.scale.set(1.1, 0.85, 0.5);
    headPivot.add(foreheadSpot);
  } else if (recipe.pattern === 'gradient') {
    // Soft forehead ombre cap + bright muzzle highlight
    const foreheadDip = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), secondaryMat);
    foreheadDip.position.set(0, 0.165, 0.05);
    foreheadDip.scale.set(1.22, 0.52, 1.02);
    const muzzleBlaze = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), bellyMat);
    muzzleBlaze.position.set(0, -0.07, 0.22);
    muzzleBlaze.scale.set(1.15, 0.75, 0.55);
    headPivot.add(foreheadDip, muzzleBlaze);
  } else if (recipe.pattern === 'calico') {
    const earPatch = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), secondaryMat);
    earPatch.position.set(0.16, 0.12, 0.12);
    earPatch.scale.set(0.95, 0.85, 0.85);
    const darkPatch = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 8),
      createCozyPlushMaterial({ color: '#5c3c28' }),
    );
    darkPatch.position.set(-0.17, 0.11, 0.09);
    darkPatch.scale.set(0.9, 0.85, 0.85);
    headPivot.add(earPatch, darkPatch);
  } else if (recipe.pattern === 'galaxy') {
    const browStar = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.026, 0),
      createCozyClayMaterial({ color: '#ffe078', emissive: '#e8b93c', emissiveIntensity: 0.45 }),
    );
    browStar.position.set(0, 0.145, 0.275);
    headPivot.add(browStar);
  }

  // Ears
  const earTipMat =
    recipe.pattern === 'siamese' || recipe.pattern === 'gradient' ? secondaryMat : coatMat;

  const earL = new THREE.Group();
  earL.name = 'cat_ear_l';
  earL.position.set(-0.21, 0.21, 0.0);
  addEarMesh(earL, -1, recipe.earStyle, coatMat, earTipMat, earInnerMat, outline);
  headPivot.add(earL);

  const earR = new THREE.Group();
  earR.name = 'cat_ear_r';
  earR.position.set(0.21, 0.21, 0.0);
  addEarMesh(earR, 1, recipe.earStyle, coatMat, earTipMat, earInnerMat, outline);
  headPivot.add(earR);

  // Expressive Eyes (merged eye spheres + merged catchlights for low draw-call & node count)
  const eyesGroup = new THREE.Group();
  eyesGroup.name = 'cat_eyes';
  eyesGroup.position.set(0, 0.015, 0.275);
  headPivot.add(eyesGroup);

  const eyeGeo = new THREE.SphereGeometry(0.052, 12, 10);
  const sparkleGeo = new THREE.SphereGeometry(0.017, 6, 6);
  const eyeParts: GeoMergePart[] = [];
  const sparkleParts: GeoMergePart[] = [];
  for (const sx of [-0.115, 0.115]) {
    eyeParts.push({ geo: eyeGeo, pos: [sx, 0, 0], scale: [0.92, 1.12, 0.65] });
    sparkleParts.push({ geo: sparkleGeo, pos: [sx + 0.014, 0.018, 0.032] });
    sparkleParts.push({ geo: sparkleGeo, pos: [sx - 0.012, -0.016, 0.032], scale: [0.53, 0.53, 0.53] });
  }
  eyesGroup.add(
    new THREE.Mesh(mergeTransformedGeometries(eyeParts, true), eyeMat),
    new THREE.Mesh(mergeTransformedGeometries(sparkleParts, true), catchlightMat),
  );

  // Nose + Muzzle + Blush + Whiskers
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.028, 3), noseMat);
  nose.rotation.x = Math.PI / 2;
  nose.rotation.z = Math.PI;
  nose.position.set(0, -0.042, 0.305);
  headPivot.add(nose);

  const muzzleGeo = new THREE.SphereGeometry(0.042, 8, 6);
  const blushGeo = new THREE.SphereGeometry(0.042, 8, 6);
  const whiskerGeo = new THREE.CylinderGeometry(0.004, 0.002, 0.13, 5);

  headPivot.add(
    new THREE.Mesh(
      mergeTransformedGeometries(
        [
          { geo: muzzleGeo, pos: [-0.038, -0.072, 0.28], scale: [1.15, 0.85, 0.8] },
          { geo: muzzleGeo, pos: [0.038, -0.072, 0.28], scale: [1.15, 0.85, 0.8] },
        ],
        true,
      ),
      bellyMat,
    ),
    new THREE.Mesh(
      mergeTransformedGeometries(
        [
          { geo: blushGeo, pos: [-0.18, -0.052, 0.245], scale: [1.25, 0.68, 0.45] },
          { geo: blushGeo, pos: [0.18, -0.052, 0.245], scale: [1.25, 0.68, 0.45] },
        ],
        true,
      ),
      blushMat,
    ),
  );

  const whiskerParts: GeoMergePart[] = [];
  for (const side of [-1, 1] as const) {
    for (let w = -1; w <= 1; w++) {
      whiskerParts.push({
        geo: whiskerGeo,
        pos: [side * 0.21, -0.055 + w * 0.024, 0.23],
        rot: [0, side * -0.22, Math.PI / 2 + side * w * 0.12],
      });
    }
  }
  headPivot.add(new THREE.Mesh(mergeTransformedGeometries(whiskerParts, true), whiskerMat));

  // Front Paws (with boot/stripe accents)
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

  const pawGeo = new THREE.CapsuleGeometry(0.068, 0.09, 6, 10);
  const armBandGeo = !isPeek && recipe.pattern === 'tabby' ? new THREE.TorusGeometry(0.058, 0.014, 6, 10) : null;
  for (const [pawGroup, side] of [[pawL, -1], [pawR, 1]] as const) {
    const pawMesh = new THREE.Mesh(pawGeo, pawMat);
    if (isPeek) {
      pawMesh.rotation.x = Math.PI / 2 - 0.15;
    } else {
      pawMesh.rotation.x = 0.25;
      pawMesh.rotation.z = side * -0.08;
    }
    if (outline) addWarmUmberOutline(pawMesh, 1.06);
    pawGroup.add(pawMesh);

    if (armBandGeo) {
      const armBand = new THREE.Mesh(armBandGeo, secondaryMat);
      armBand.rotation.x = Math.PI / 2 + 0.25;
      armBand.position.set(0, 0.025, 0.01);
      pawGroup.add(armBand);
    }

    bodyPivot.add(pawGroup);
  }

  // Back sitting feet (hidden in peek mode)
  if (!isPeek) {
    const footGeo = new THREE.SphereGeometry(0.082, 10, 8);
    const feetMesh = new THREE.Mesh(
      mergeTransformedGeometries(
        [
          { geo: footGeo, pos: [-0.18, 0.065, 0.05], scale: [0.95, 0.72, 1.35] },
          { geo: footGeo, pos: [0.18, 0.065, 0.05], scale: [0.95, 0.72, 1.35] },
        ],
        true,
      ),
      pawMat,
    );
    if (outline) addWarmUmberOutline(feetMesh, 1.06);
    bodyPivot.add(feetMesh);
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
    const tailTipMat =
      recipe.pattern === 'siamese' || recipe.pattern === 'gradient'
        ? secondaryMat
        : recipe.pattern === 'tuxedo'
          ? bellyMat
          : coatMat;
    if (recipe.bobtail) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), tailTipMat);
      puff.position.set(0, 0.04, -0.04);
      if (outline) addWarmUmberOutline(puff, 1.06);
      tail1.add(puff);
    } else {
      const seg1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.14, 6, 8), coatMat);
      seg1.position.set(0, 0.06, -0.05);
      seg1.rotation.x = -0.7;
      if (outline) addWarmUmberOutline(seg1, 1.06);
      tail1.add(seg1);

      const seg2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.15, 6, 8), tailTipMat);
      seg2.position.set(0, 0.08, -0.03);
      seg2.rotation.x = -0.25;
      if (outline) addWarmUmberOutline(seg2, 1.06);
      tail2.add(seg2);

      if (recipe.pattern === 'tabby' || recipe.pattern === 'rosette') {
        const tailBandGeo = new THREE.TorusGeometry(0.047, 0.012, 6, 10);
        for (const [parentSeg, ry, rz] of [
          [tail1, 0.05, -0.045],
          [tail2, 0.07, -0.025],
        ] as const) {
          const tailBand = new THREE.Mesh(tailBandGeo, secondaryMat);
          tailBand.position.set(0, ry, rz);
          tailBand.rotation.x = Math.PI / 2 - 0.5;
          parentSeg.add(tailBand);
        }
      } else if (recipe.pattern === 'galaxy') {
        const tailStar = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.03, 0),
          createCozyClayMaterial({ color: '#cfa3ff', emissive: '#9457eb', emissiveIntensity: 0.45 }),
        );
        tailStar.position.set(0, 0.16, -0.05);
        tail2.add(tailStar);
      }
    }
  }

  addAccessory(headPivot, torsoGroup, tail1, recipe, isPeek);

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

  const bodyHeight = isPeek
    ? 0.80
    : recipe.earStyle === 'lynx'
      ? 1.18
      : recipe.earStyle === 'folded'
        ? 1.04
        : recipe.earStyle === 'curled'
          ? 1.08
          : 1.115;
  group.userData.bodyHeight = bodyHeight;

  return { group, clips, recipe, tintableMaterials, bodyHeight };
}
