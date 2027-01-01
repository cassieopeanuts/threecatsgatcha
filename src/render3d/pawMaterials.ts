import * as THREE from 'three';
import type { TileKind } from '../core/types.ts';
import {
  createPawCoatTextureBank,
  disposePawCoatTextureBank,
  getPrimaryCatIdForElement,
  resolveCatRecipe,
  type PawCoatTextureBank,
} from './pawCoatTextures.ts';
import { createPawTextureBank, disposePawTextureBank, type PawTextureBank } from './pawTextures.ts';

export interface PawVisualSpec {
  kind: TileKind;
  rimColor: string;
  sheenColor: string;
  sparkleColor: string;
}

export const PAW_VISUAL_SPECS: Record<TileKind, PawVisualSpec> = {
  sun: {
    kind: 'sun',
    rimColor: '#f5b82e',
    sheenColor: '#fff0c7',
    sparkleColor: '#ffd86b',
  },
  mint: {
    kind: 'mint',
    rimColor: '#1cb88a',
    sheenColor: '#d9fff1',
    sparkleColor: '#66f0c2',
  },
  berry: {
    kind: 'berry',
    rimColor: '#e6456b',
    sheenColor: '#ffd9e4',
    sparkleColor: '#ff8aa8',
  },
  sky: {
    kind: 'sky',
    rimColor: '#2d7be8',
    sheenColor: '#dceeff',
    sparkleColor: '#7bc4ff',
  },
  plum: {
    kind: 'plum',
    rimColor: '#8a44e8',
    sheenColor: '#edd9ff',
    sparkleColor: '#d29bff',
  },
};

export interface PawMaterialSet {
  frontMat: THREE.MeshStandardMaterial;
  backMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshStandardMaterial;
  materials: [
    THREE.MeshStandardMaterial,
    THREE.MeshStandardMaterial,
    THREE.MeshStandardMaterial,
  ];
  sparkleMat: THREE.MeshStandardMaterial;
}

export type PawMaterialBank = {
  sets: Record<TileKind, PawMaterialSet>;
  textures: PawTextureBank;
  shadowMaterial: THREE.MeshBasicMaterial;
};

export interface SpecialIndicatorMaterials {
  lineRibbon: THREE.MeshStandardMaterial;
  lineArrow: THREE.MeshStandardMaterial;
  bombOrb: THREE.MeshPhysicalMaterial;
  bombFuse: THREE.MeshStandardMaterial;
  bombSpark: THREE.MeshBasicMaterial;
  prismRing: THREE.MeshStandardMaterial;
  prismCrystal: THREE.MeshStandardMaterial;
}

export interface HazardOverlayMaterials {
  blockedCap: THREE.MeshStandardMaterial;
  crateWood: THREE.MeshStandardMaterial;
  crateSlat: THREE.MeshStandardMaterial;
  crateCracked: THREE.MeshStandardMaterial;
  crateCrackLine: THREE.MeshBasicMaterial;
  iceOuter: THREE.MeshPhysicalMaterial;
  iceCracked: THREE.MeshPhysicalMaterial;
  iceShard: THREE.MeshStandardMaterial;
  yarnStrand: THREE.MeshStandardMaterial;
  yarnKnot: THREE.MeshStandardMaterial;
  crustFull: THREE.MeshStandardMaterial;
  crustCracked: THREE.MeshStandardMaterial;
  honeyGlaze: THREE.MeshPhysicalMaterial;
}

export interface CatPawMaterialBank {
  sets: Record<TileKind, PawMaterialSet>;
  textures: PawCoatTextureBank;
  shadowMaterial: THREE.MeshBasicMaterial;
  specialMats: SpecialIndicatorMaterials;
  hazardMats: HazardOverlayMaterials;
  getCatMaterialSet: (catId: string | undefined, kind: TileKind) => PawMaterialSet;
  getCachedCount: () => number;
  getBackSwatchRgbs: () => Record<TileKind, [number, number, number]>;
  isReady: () => boolean;
  dispose: () => void;
}

const TILE_KINDS: readonly TileKind[] = ['sun', 'mint', 'berry', 'sky', 'plum'];

function buildPhysicalPawSet(
  frontMap: THREE.Texture,
  backMap: THREE.Texture,
  bumpMap: THREE.Texture,
  kind: TileKind,
): PawMaterialSet {
  const spec = PAW_VISUAL_SPECS[kind];

  const frontMat = new THREE.MeshPhysicalMaterial({
    map: frontMap,
    color: new THREE.Color('#ffffff'),
    bumpMap,
    bumpScale: 0.018,
    roughness: 0.34,
    metalness: 0.0,
    clearcoat: 0.44,
    clearcoatRoughness: 0.14,
    sheen: 0.12,
    sheenRoughness: 0.38,
    sheenColor: new THREE.Color(spec.sheenColor),
    specularIntensity: 0.72,
    specularColor: new THREE.Color('#ffffff'),
    envMapIntensity: 0.32,
  });

  const backMat = new THREE.MeshPhysicalMaterial({
    map: backMap,
    color: new THREE.Color('#ffffff'),
    bumpMap,
    bumpScale: 0.019,
    roughness: 0.54,
    metalness: 0.0,
    clearcoat: 0.12,
    clearcoatRoughness: 0.30,
    sheen: 0.18,
    sheenRoughness: 0.42,
    sheenColor: new THREE.Color(spec.sheenColor),
    specularIntensity: 0.42,
    specularColor: new THREE.Color(spec.sheenColor),
    envMapIntensity: 0.26,
  });

  const rimMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(spec.rimColor),
    emissive: new THREE.Color(spec.rimColor),
    emissiveIntensity: 0.12,
    roughness: 0.20,
    metalness: 0.06,
    clearcoat: 0.94,
    clearcoatRoughness: 0.09,
    sheen: 0.32,
    sheenRoughness: 0.20,
    sheenColor: new THREE.Color(spec.sheenColor),
    specularIntensity: 1.0,
    specularColor: new THREE.Color('#fff7e6'),
    envMapIntensity: 0.72,
  });

  const sparkleMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.sparkleColor),
    emissive: new THREE.Color(spec.sparkleColor),
    emissiveIntensity: 0.98,
    roughness: 0.12,
    metalness: 0.38,
  });

  return {
    frontMat,
    backMat,
    rimMat,
    materials: [frontMat, backMat, rimMat],
    sparkleMat,
  };
}

function disposeMaterialSet(set: PawMaterialSet): void {
  set.frontMat.dispose();
  set.backMat.dispose();
  set.rimMat.dispose();
  set.sparkleMat.dispose();
}

export function createPawMaterialBank(onTextureReady?: () => void): PawMaterialBank {
  const textures = createPawTextureBank(onTextureReady);
  const sets = {} as Record<TileKind, PawMaterialSet>;

  for (const kind of TILE_KINDS) {
    sets[kind] = buildPhysicalPawSet(
      textures.front[kind],
      textures.back[kind],
      textures.bumpMap,
      kind,
    );
  }

  const shadowMaterial = new THREE.MeshBasicMaterial({
    map: textures.shadowTexture,
    transparent: true,
    depthWrite: false,
  });

  return {
    sets,
    textures,
    shadowMaterial,
  };
}

export function disposePawMaterialBank(bank: PawMaterialBank): void {
  for (const kind of TILE_KINDS) {
    disposeMaterialSet(bank.sets[kind]);
  }
  bank.shadowMaterial.dispose();
  disposePawTextureBank(bank.textures);
}

function createSpecialIndicatorMaterials(): SpecialIndicatorMaterials {
  return {
    lineRibbon: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#fff4bd'),
      emissive: new THREE.Color('#ffbd33'),
      emissiveIntensity: 0.72,
      roughness: 0.18,
      metalness: 0.35,
      transparent: true,
      opacity: 0.92,
    }),
    lineArrow: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      emissive: new THREE.Color('#ffe066'),
      emissiveIntensity: 0.85,
      roughness: 0.15,
      metalness: 0.25,
    }),
    bombOrb: new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#ffcf4a'),
      emissive: new THREE.Color('#d97200'),
      emissiveIntensity: 0.38,
      roughness: 0.20,
      metalness: 0.65,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
    }),
    bombFuse: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#5a3217'),
      roughness: 0.75,
      metalness: 0.05,
    }),
    bombSpark: new THREE.MeshBasicMaterial({
      color: new THREE.Color('#fff280'),
    }),
    prismRing: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e0f7ff'),
      emissive: new THREE.Color('#a86eff'),
      emissiveIntensity: 0.68,
      roughness: 0.12,
      metalness: 0.55,
    }),
    prismCrystal: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#70f5ff'),
      emissive: new THREE.Color('#ff70d9'),
      emissiveIntensity: 0.75,
      roughness: 0.10,
      metalness: 0.45,
    }),
  };
}

function createHazardOverlayMaterials(): HazardOverlayMaterials {
  return {
    blockedCap: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#1a110e'),
      roughness: 0.92,
      metalness: 0.0,
    }),
    crateWood: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#c78344'),
      roughness: 0.62,
      metalness: 0.04,
    }),
    crateSlat: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#8c4f20'),
      roughness: 0.66,
      metalness: 0.04,
    }),
    crateCracked: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d69a5a'),
      roughness: 0.68,
      metalness: 0.03,
    }),
    crateCrackLine: new THREE.MeshBasicMaterial({
      color: new THREE.Color('#3d1f0a'),
    }),
    iceOuter: new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#b8ecff'),
      emissive: new THREE.Color('#4ac2ff'),
      emissiveIntensity: 0.24,
      roughness: 0.14,
      metalness: 0.05,
      transparent: true,
      opacity: 0.52,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      depthWrite: false,
    }),
    iceCracked: new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#d9f5ff'),
      emissive: new THREE.Color('#73d7ff'),
      emissiveIntensity: 0.18,
      roughness: 0.22,
      metalness: 0.04,
      transparent: true,
      opacity: 0.34,
      clearcoat: 0.85,
      clearcoatRoughness: 0.16,
      depthWrite: false,
    }),
    iceShard: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e8fbff'),
      emissive: new THREE.Color('#85dcff'),
      emissiveIntensity: 0.35,
      roughness: 0.12,
      metalness: 0.1,
      transparent: true,
      opacity: 0.78,
    }),
    yarnStrand: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f04e84'),
      emissive: new THREE.Color('#6b1031'),
      emissiveIntensity: 0.15,
      roughness: 0.74,
      metalness: 0.02,
    }),
    yarnKnot: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ff8cb2'),
      roughness: 0.68,
      metalness: 0.02,
    }),
    crustFull: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d9933b'),
      emissive: new THREE.Color('#6e3d0a'),
      emissiveIntensity: 0.12,
      roughness: 0.58,
      metalness: 0.04,
    }),
    crustCracked: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e8b264'),
      roughness: 0.64,
      metalness: 0.03,
    }),
    honeyGlaze: new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#ffaa1c'),
      emissive: new THREE.Color('#c76400'),
      emissiveIntensity: 0.22,
      roughness: 0.16,
      metalness: 0.02,
      clearcoat: 0.95,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.86,
    }),
  };
}

function buildCatStandardPawSet(
  frontMap: THREE.Texture,
  backMap: THREE.Texture,
  bumpMap: THREE.Texture,
  rimMat: THREE.MeshStandardMaterial,
  sparkleMat: THREE.MeshStandardMaterial,
): PawMaterialSet {
  frontMap.anisotropy = 1;
  backMap.anisotropy = 1;

  const frontMat = new THREE.MeshStandardMaterial({
    map: frontMap,
    color: new THREE.Color('#ffffff'),
    bumpMap,
    bumpScale: 0.018,
    roughness: 0.30,
    metalness: 0.06,
    envMapIntensity: 1.05,
  });

  const backMat = new THREE.MeshStandardMaterial({
    map: backMap,
    color: new THREE.Color('#ffffff'),
    bumpMap,
    bumpScale: 0.019,
    roughness: 0.30,
    metalness: 0.06,
    envMapIntensity: 1.05,
  });

  return {
    frontMat,
    backMat,
    rimMat,
    materials: [frontMat, backMat, rimMat],
    sparkleMat,
  };
}

export function createCatPawMaterialBank(): CatPawMaterialBank {
  const textures = createPawCoatTextureBank();
  const cache = new Map<string, PawMaterialSet>();
  const sets = {} as Record<TileKind, PawMaterialSet>;
  const rimMats = {} as Record<TileKind, THREE.MeshStandardMaterial>;
  const sparkleMats = {} as Record<TileKind, THREE.MeshStandardMaterial>;
  let disposed = false;

  for (const kind of TILE_KINDS) {
    const spec = PAW_VISUAL_SPECS[kind];
    rimMats[kind] = new THREE.MeshStandardMaterial({
      color: new THREE.Color(spec.rimColor),
      emissive: new THREE.Color(spec.rimColor),
      emissiveIntensity: 0.14,
      roughness: 0.22,
      metalness: 0.06,
      envMapIntensity: 0.90,
    });
    sparkleMats[kind] = new THREE.MeshStandardMaterial({
      color: new THREE.Color(spec.sparkleColor),
      emissive: new THREE.Color(spec.sparkleColor),
      emissiveIntensity: 0.98,
      roughness: 0.12,
      metalness: 0.38,
    });
  }

  const getCatMaterialSet = (catId: string | undefined, kind: TileKind): PawMaterialSet => {
    const recipe = resolveCatRecipe(catId, kind);
    const key = `${recipe.id}:${kind}`;
    let existing = cache.get(key);
    if (!existing) {
      const texPair = textures.getCatTextures(recipe.id, kind);
      existing = buildCatStandardPawSet(
        texPair.front,
        texPair.back,
        textures.bumpMap,
        rimMats[kind],
        sparkleMats[kind],
      );
      cache.set(key, existing);
    }
    return existing;
  };

  for (const kind of TILE_KINDS) {
    sets[kind] = getCatMaterialSet(getPrimaryCatIdForElement(kind), kind);
  }

  const shadowMaterial = new THREE.MeshBasicMaterial({
    map: textures.shadowTexture,
    transparent: true,
    depthWrite: false,
  });

  const specialMats = createSpecialIndicatorMaterials();
  const hazardMats = createHazardOverlayMaterials();

  return {
    sets,
    textures,
    shadowMaterial,
    specialMats,
    hazardMats,
    getCatMaterialSet,
    getCachedCount: () => cache.size,
    getBackSwatchRgbs: () => textures.getBackSwatchRgbs(),
    isReady: () => !disposed && textures.isReady(),
    dispose: () => {
      if (disposed) return;
      disposed = true;
      for (const set of cache.values()) {
        set.frontMat.dispose();
        set.backMat.dispose();
      }
      cache.clear();
      for (const kind of TILE_KINDS) {
        rimMats[kind].dispose();
        sparkleMats[kind].dispose();
      }
      shadowMaterial.dispose();
      for (const mat of Object.values(specialMats)) {
        mat.dispose();
      }
      for (const mat of Object.values(hazardMats)) {
        mat.dispose();
      }
      disposePawCoatTextureBank(textures);
    },
  };
}
