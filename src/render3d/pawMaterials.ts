import * as THREE from 'three';
import type { TileKind } from '../core/types.ts';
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
  frontMat: THREE.MeshPhysicalMaterial;
  backMat: THREE.MeshPhysicalMaterial;
  rimMat: THREE.MeshPhysicalMaterial;
  materials: [
    THREE.MeshPhysicalMaterial,
    THREE.MeshPhysicalMaterial,
    THREE.MeshPhysicalMaterial,
  ];
  sparkleMat: THREE.MeshStandardMaterial;
}

export type PawMaterialBank = {
  sets: Record<TileKind, PawMaterialSet>;
  textures: PawTextureBank;
  shadowMaterial: THREE.MeshBasicMaterial;
};

const TILE_KINDS: readonly TileKind[] = ['sun', 'mint', 'berry', 'sky', 'plum'];

export function createPawMaterialBank(onTextureReady?: () => void): PawMaterialBank {
  const textures = createPawTextureBank(onTextureReady);
  const sets = {} as Record<TileKind, PawMaterialSet>;

  for (const kind of TILE_KINDS) {
    const spec = PAW_VISUAL_SPECS[kind];

    const frontMat = new THREE.MeshPhysicalMaterial({
      map: textures.front[kind],
      color: new THREE.Color('#ffffff'),
      bumpMap: textures.bumpMap,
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
      map: textures.back[kind],
      color: new THREE.Color('#ffffff'),
      bumpMap: textures.bumpMap,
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

    sets[kind] = {
      frontMat,
      backMat,
      rimMat,
      materials: [frontMat, backMat, rimMat],
      sparkleMat,
    };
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
    const set = bank.sets[kind];
    set.frontMat.dispose();
    set.backMat.dispose();
    set.rimMat.dispose();
    set.sparkleMat.dispose();
  }
  bank.shadowMaterial.dispose();
  disposePawTextureBank(bank.textures);
}
