import * as THREE from 'three';
import type { TileKind } from '../core/types.ts';
import { createPawCoatTexture } from './pawTextures.ts';

export interface PawVisualSpec {
  kind: TileKind;
  cushionColor: string;
  sheenColor: string;
  padColor: string;
  padEmissive: string;
  padEmissiveIntensity: number;
  hasSparkles: boolean;
  sparkleColor: string;
  cushionRoughness: number;
  padRoughness: number;
}

export const PAW_VISUAL_SPECS: Record<TileKind, PawVisualSpec> = {
  sun: {
    kind: 'sun',
    cushionColor: '#fff6e3',
    sheenColor: '#fff9eb',
    padColor: '#ffc61a',
    padEmissive: '#3b2400',
    padEmissiveIntensity: 0.1,
    hasSparkles: false,
    sparkleColor: '#fff3b0',
    cushionRoughness: 0.2,
    padRoughness: 0.12,
  },
  mint: {
    kind: 'mint',
    cushionColor: '#dff9ee',
    sheenColor: '#ebfff6',
    padColor: '#1ad193',
    padEmissive: '#042e20',
    padEmissiveIntensity: 0.1,
    hasSparkles: true,
    sparkleColor: '#b9ffea',
    cushionRoughness: 0.18,
    padRoughness: 0.12,
  },
  berry: {
    kind: 'berry',
    cushionColor: '#251a27',
    sheenColor: '#7a345f',
    padColor: '#ff5792',
    padEmissive: '#3f071d',
    padEmissiveIntensity: 0.14,
    hasSparkles: true,
    sparkleColor: '#ffd1e3',
    cushionRoughness: 0.16,
    padRoughness: 0.12,
  },
  sky: {
    kind: 'sky',
    cushionColor: '#eff8ff',
    sheenColor: '#dff2ff',
    padColor: '#26b6ff',
    padEmissive: '#05283f',
    padEmissiveIntensity: 0.11,
    hasSparkles: true,
    sparkleColor: '#e2f7ff',
    cushionRoughness: 0.18,
    padRoughness: 0.12,
  },
  plum: {
    kind: 'plum',
    cushionColor: '#2b1742',
    sheenColor: '#9b5de5',
    padColor: '#b454ff',
    padEmissive: '#29094a',
    padEmissiveIntensity: 0.16,
    hasSparkles: true,
    sparkleColor: '#f7c6ff',
    cushionRoughness: 0.15,
    padRoughness: 0.11,
  },
};

export interface PawMaterialSet {
  cushion: THREE.MeshPhysicalMaterial;
  jellyPads: THREE.MeshPhysicalMaterial;
  coatPlate: THREE.MeshPhysicalMaterial;
  coatTexture: THREE.CanvasTexture;
  sparkles: THREE.MeshStandardMaterial | null;
}

export type PawMaterialBank = Record<TileKind, PawMaterialSet>;

const TILE_KINDS: readonly TileKind[] = ['sun', 'mint', 'berry', 'sky', 'plum'];

export function createPawMaterialBank(): PawMaterialBank {
  const bank = {} as PawMaterialBank;

  for (const kind of TILE_KINDS) {
    const spec = PAW_VISUAL_SPECS[kind];

    const cushion = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(spec.cushionColor),
      roughness: spec.cushionRoughness,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.09,
      sheen: 0.55,
      sheenRoughness: 0.35,
      sheenColor: new THREE.Color(spec.sheenColor),
      envMapIntensity: 0.95,
    });

    // SwiftShader-safe layered glossy jelly pads (no transmission > 0)
    const jellyPads = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(spec.padColor),
      emissive: new THREE.Color(spec.padEmissive),
      emissiveIntensity: spec.padEmissiveIntensity,
      roughness: spec.padRoughness,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      sheen: 0.35,
      sheenRoughness: 0.25,
      sheenColor: new THREE.Color('#ffffff'),
      transparent: true,
      opacity: 0.86,
      depthWrite: true,
      envMapIntensity: 1.15,
    });

    const coatTexture = createPawCoatTexture(kind);
    const coatPlate = new THREE.MeshPhysicalMaterial({
      map: coatTexture,
      roughness: 0.42,
      metalness: 0.02,
      clearcoat: 0.35,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.7,
    });

    const sparkles = spec.hasSparkles
      ? new THREE.MeshStandardMaterial({
          color: new THREE.Color(spec.sparkleColor),
          emissive: new THREE.Color(spec.sparkleColor),
          emissiveIntensity: 0.55,
          roughness: 0.14,
          metalness: 0.85,
        })
      : null;

    bank[kind] = {
      cushion,
      jellyPads,
      coatPlate,
      coatTexture,
      sparkles,
    };
  }

  return bank;
}

export function disposePawMaterialBank(bank: PawMaterialBank): void {
  for (const kind of TILE_KINDS) {
    const set = bank[kind];
    set.cushion.dispose();
    set.jellyPads.dispose();
    set.coatPlate.dispose();
    set.coatTexture.dispose();
    set.sparkles?.dispose();
  }
}
