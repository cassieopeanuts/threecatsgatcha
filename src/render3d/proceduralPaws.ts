import * as THREE from 'three';
import type { TileKind } from '../core/types.ts';
import { createPawGeometries, type PawGeometries } from './pawGeometry.ts';
import {
  createPawMaterialBank,
  PAW_VISUAL_SPECS,
  type PawMaterialBank,
} from './pawMaterials.ts';

export interface ProceduralPawBuildResult {
  group: THREE.Group;
  clips: THREE.AnimationClip[];
  ownsResources: boolean;
}

const VALID_KINDS: readonly TileKind[] = ['sun', 'mint', 'berry', 'sky', 'plum'];

let sharedGeometries: PawGeometries | null = null;
let sharedMaterials: PawMaterialBank | null = null;

function resolvePawKind(id: string): TileKind {
  const raw = id.startsWith('paw_') ? id.slice(4) : id;
  if ((VALID_KINDS as readonly string[]).includes(raw)) {
    return raw as TileKind;
  }
  return 'sun';
}

function getSharedPawAssets(): {
  geometries: PawGeometries;
  materials: PawMaterialBank;
} | null {
  if (typeof document === 'undefined') return null;
  if (!sharedGeometries) {
    sharedGeometries = createPawGeometries();
  }
  if (!sharedMaterials) {
    sharedMaterials = createPawMaterialBank();
  }
  return { geometries: sharedGeometries, materials: sharedMaterials };
}

function buildPawClips(pivotName: string): THREE.AnimationClip[] {
  const q0 = new THREE.Quaternion();
  const q90 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI * 0.5, 0));
  const q180 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0));
  const q270 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI * 1.5, 0));
  const q360 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI * 2, 0));

  const idleClip = new THREE.AnimationClip('idle', 2.2, [
    new THREE.VectorKeyframeTrack(
      `${pivotName}.scale`,
      [0, 1.1, 2.2],
      [1, 1, 1, 1.03, 0.98, 1.02, 1, 1, 1],
    ),
    new THREE.VectorKeyframeTrack(
      `${pivotName}.position`,
      [0, 1.1, 2.2],
      [0, 0, 0, 0, 0.025, 0, 0, 0, 0],
    ),
  ]);

  const squishClip = new THREE.AnimationClip('squish', 0.55, [
    new THREE.VectorKeyframeTrack(
      `${pivotName}.scale`,
      [0, 0.14, 0.32, 0.55],
      [1, 1, 1, 1.16, 0.84, 1.14, 0.94, 1.08, 0.96, 1, 1, 1],
    ),
  ]);

  const flipClip = new THREE.AnimationClip('flip', 0.75, [
    new THREE.QuaternionKeyframeTrack(
      `${pivotName}.quaternion`,
      [0, 0.18, 0.375, 0.57, 0.75],
      [
        q0.x, q0.y, q0.z, q0.w,
        q90.x, q90.y, q90.z, q90.w,
        q180.x, q180.y, q180.z, q180.w,
        q270.x, q270.y, q270.z, q270.w,
        q360.x, q360.y, q360.z, q360.w,
      ],
    ),
    new THREE.VectorKeyframeTrack(
      `${pivotName}.position`,
      [0, 0.375, 0.75],
      [0, 0, 0, 0, 0.12, 0.18, 0, 0, 0],
    ),
  ]);

  return [idleClip, squishClip, flipClip];
}

export function buildProceduralPaw(id: string): ProceduralPawBuildResult {
  const kind = resolvePawKind(id);
  const group = new THREE.Group();
  group.name = `${id}_procedural`;

  const pivot = new THREE.Group();
  pivot.name = 'paw_pivot';
  group.add(pivot);

  const shared = getSharedPawAssets();
  let ownsResources = false;

  if (shared) {
    const mesh = new THREE.Mesh(
      shared.geometries.paws[kind],
      shared.materials.sets[kind].materials,
    );
    mesh.name = `paw_${kind}_mesh`;
    pivot.add(mesh);
  } else {
    // Headless Node/Vitest fallback using calibrated PAW_VISUAL_SPECS without Canvas2D
    ownsResources = true;
    const spec = PAW_VISUAL_SPECS[kind];
    const geo = sharedGeometries?.paws[kind] ?? new THREE.SphereGeometry(0.42, 16, 14);
    geo.scale(1.0, 1.0, 0.34);
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(spec.rimColor),
      roughness: 0.35,
      clearcoat: 0.4,
      sheen: 0.2,
      sheenColor: new THREE.Color(spec.sheenColor),
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `paw_${kind}_fallback_mesh`;
    pivot.add(mesh);
  }

  return {
    group,
    clips: buildPawClips(pivot.name),
    ownsResources,
  };
}
