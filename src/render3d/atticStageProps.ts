import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  clampCozyColor,
  createCozyClayMaterial,
  createCozyPlushMaterial,
  createCozyWoodMaterial,
} from './cozyMaterials.ts';

/**
 * Cozy Sunlit Attic Stage Props (`src/render3d/atticStageProps.ts`)
 * ------------------------------------------------------------------
 * Builds the 3D wooden attic bench and dynamic plush companion cushions
 * staged strictly above the 8x8 match-3 tray (`boardTopY = +4.18`)
 * inside `BoardScene3D` (WebGL Context #1).
 *
 * All geometry sits strictly outside the 8x8 board footprint (`y > +4.18`
 * or `|x| > 4.18`) and casts zero shadows onto the board tray.
 */

export const BOARD_TRAY_TOP_Y = 4.18;
export const ATTIC_BENCH_BOTTOM_Y = 4.24;
export const ATTIC_BENCH_TOP_Y = 4.42;
export const ATTIC_BENCH_Z = -0.45;
export const ATTIC_BENCH_WIDTH = 8.2;
export const ATTIC_BENCH_DEPTH = 1.56;

export const CUSHION_TOP_Y = 0.24;
export const COMPANION_CUSHION_Z = -0.26;
export const COMPANION_WORLD_Y = ATTIC_BENCH_TOP_Y + CUSHION_TOP_Y;
export const COMPANION_SINGLE_X = 0;
export const COMPANION_DOUBLE_OFFSET_X = 1.62;
export const COMPANION_TARGET_HEIGHT = 1.95;
export const ATTIC_STAGE_MAX_Y = 6.75;

export interface AtticBenchBuildResult {
  group: THREE.Group;
  benchTopY: number;
  dispose: () => void;
}

export interface PlushCushionBuildResult {
  group: THREE.Group;
  topY: number;
  dispose: () => void;
}

function disposeObjectTree(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  root.traverse((node) => {
    if (!(node as THREE.Mesh).isMesh) return;
    const mesh = node as THREE.Mesh;
    if (mesh.geometry && !geometries.has(mesh.geometry)) {
      geometries.add(mesh.geometry);
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (mat && !materials.has(mat)) {
        materials.add(mat);
      }
    }
  });

  for (const geo of geometries) geo.dispose();
  for (const mat of materials) mat.dispose();
  root.removeFromParent();
}

function disableShadows(node: THREE.Object3D): void {
  node.traverse((obj) => {
    obj.castShadow = false;
    obj.receiveShadow = false;
  });
}

/**
 * Builds the warm honey-oak wooden bench/attic sill (`y = +4.24..+4.42`,
 * `z ~ -0.45`, `width ~ 8.2`) and outer-corner bench props without any
 * floating backdrop bars behind the cats, letting the sunlit attic
 * background shine cleanly behind the 3D companions.
 * Every mesh stays strictly above `y > +4.18` so the 8x8 tray is never occluded.
 */
export function createAtticBenchAndBackdrop(): AtticBenchBuildResult {
  const group = new THREE.Group();
  group.name = 'attic_bench_and_backdrop';

  const honeyOakMat = createCozyWoodMaterial({
    color: '#c88d55',
    roughness: 0.42,
    clearcoat: 0.34,
    clearcoatRoughness: 0.26,
    maxChannel: 0.84,
  });
  const warmTrimWoodMat = createCozyWoodMaterial({
    color: '#a86e3e',
    roughness: 0.48,
    clearcoat: 0.26,
    maxChannel: 0.82,
  });
  const darkBracketWoodMat = createCozyWoodMaterial({
    color: '#7a4b29',
    roughness: 0.54,
    clearcoat: 0.2,
    maxChannel: 0.78,
  });
  const terracottaMat = createCozyClayMaterial({
    color: '#c96f4b',
    roughness: 0.58,
    maxChannel: 0.84,
  });
  const leafMat = createCozyClayMaterial({
    color: '#6ea86b',
    roughness: 0.52,
    maxChannel: 0.82,
  });
  const yarnAccentMat = createCozyPlushMaterial({
    color: '#d9849b',
    roughness: 0.78,
    maxChannel: 0.84,
  });

  // 1. Main Honey-Oak Bench Plank (top surface exactly at ATTIC_BENCH_TOP_Y = +4.42)
  const plankHeight = ATTIC_BENCH_TOP_Y - 4.26; // 0.16
  const plankGeo = new RoundedBoxGeometry(
    ATTIC_BENCH_WIDTH,
    plankHeight,
    ATTIC_BENCH_DEPTH,
    4,
    0.055,
  );
  const plankMesh = new THREE.Mesh(plankGeo, honeyOakMat);
  plankMesh.name = 'attic_bench_plank';
  plankMesh.position.set(0, 4.26 + plankHeight * 0.5, ATTIC_BENCH_Z);
  group.add(plankMesh);

  // Subtle front rounded lip molding (stays strictly above 4.18)
  const frontLipGeo = new RoundedBoxGeometry(ATTIC_BENCH_WIDTH + 0.08, 0.055, 0.14, 3, 0.025);
  const frontLip = new THREE.Mesh(frontLipGeo, warmTrimWoodMat);
  frontLip.name = 'attic_bench_front_lip';
  frontLip.position.set(0, ATTIC_BENCH_TOP_Y - 0.028, ATTIC_BENCH_Z + ATTIC_BENCH_DEPTH * 0.5 - 0.03);
  group.add(frontLip);

  // Rear grain accent strip along the bench edge
  const rearStripGeo = new RoundedBoxGeometry(ATTIC_BENCH_WIDTH - 0.16, 0.04, 0.1, 2, 0.015);
  const rearStrip = new THREE.Mesh(rearStripGeo, warmTrimWoodMat);
  rearStrip.name = 'attic_bench_rear_strip';
  rearStrip.position.set(0, ATTIC_BENCH_TOP_Y - 0.005, ATTIC_BENCH_Z - ATTIC_BENCH_DEPTH * 0.5 + 0.08);
  group.add(rearStrip);

  // Low grounded bench-level rear baseboard sill (stays below y = 4.50, zero tall bars)
  const lowSillGeo = new RoundedBoxGeometry(ATTIC_BENCH_WIDTH + 0.4, 0.08, 0.28, 3, 0.025);
  const lowSillMesh = new THREE.Mesh(lowSillGeo, warmTrimWoodMat);
  lowSillMesh.name = 'attic_bench_low_sill';
  lowSillMesh.position.set(0, ATTIC_BENCH_TOP_Y + 0.02, -1.24);
  group.add(lowSillMesh);

  // Compact beveled under-bench brackets (min.y = 4.1975 > 4.18)
  const bracketGeo = new RoundedBoxGeometry(0.32, 0.065, 1.12, 2, 0.02);
  for (const bx of [-3.35, -1.62, 1.62, 3.35]) {
    const bracket = new THREE.Mesh(bracketGeo, darkBracketWoodMat);
    bracket.name = `attic_bench_bracket_${bx}`;
    bracket.position.set(bx, 4.23, ATTIC_BENCH_Z - 0.06);
    group.add(bracket);
  }

  // 2. Small cozy outer-corner props on bench edges (well clear of cushion slots at x = 0, ±1.62)
  const plantGroup = new THREE.Group();
  plantGroup.name = 'attic_corner_plant';
  plantGroup.position.set(-3.55, ATTIC_BENCH_TOP_Y, -0.78);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.1, 0.2, 12), terracottaMat);
  pot.position.y = 0.1;
  plantGroup.add(pot);
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + 0.3;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), leafMat);
    leaf.scale.set(0.75, 1.35, 0.42);
    leaf.position.set(Math.cos(angle) * 0.09, 0.25, Math.sin(angle) * 0.09);
    leaf.rotation.set(Math.sin(angle) * 0.35, angle, -Math.cos(angle) * 0.35);
    plantGroup.add(leaf);
  }
  group.add(plantGroup);

  const yarnBall = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 12), yarnAccentMat);
  yarnBall.name = 'attic_corner_yarn';
  yarnBall.position.set(3.58, ATTIC_BENCH_TOP_Y + 0.125, -0.68);
  yarnBall.scale.set(1.04, 0.94, 1.0);
  group.add(yarnBall);

  disableShadows(group);

  return {
    group,
    benchTopY: ATTIC_BENCH_TOP_Y,
    dispose: () => disposeObjectTree(group),
  };
}

/**
 * Builds a plump, wide pillowy squircle plush cushion (~1.92w x 1.38d x 0.24h)
 * with clearly visible piped seam & corner tassels.
 * Bottom sits strictly at local `y = 0`; top surface sits at `CUSHION_TOP_Y = 0.24`.
 */
export function createPlushCushion(accentHex = 0xe8a49c): PlushCushionBuildResult {
  const group = new THREE.Group();
  group.name = 'attic_plush_cushion';

  const baseColor = clampCozyColor(accentHex, 0.86);
  const softFabricColor = baseColor.clone().lerp(new THREE.Color('#f7e8d8'), 0.40);
  const seamColor = baseColor.clone().lerp(new THREE.Color('#8c4f46'), 0.30);
  const tasselColor = baseColor.clone().lerp(new THREE.Color('#f0c87a'), 0.38);

  const plushMat = createCozyPlushMaterial({
    color: softFabricColor,
    roughness: 0.78,
    sheen: 0.65,
    sheenRoughness: 0.44,
    maxChannel: 0.86,
  });
  const seamMat = createCozyPlushMaterial({
    color: seamColor,
    roughness: 0.72,
    maxChannel: 0.84,
  });
  const tasselMat = createCozyPlushMaterial({
    color: tasselColor,
    roughness: 0.74,
    maxChannel: 0.85,
  });

  // Main plump cushion pillow: diameter 1.24 scaled to width ~1.92, height = 0.24, depth ~1.38
  const bodyGeo = new THREE.SphereGeometry(0.62, 24, 16);
  const bodyMesh = new THREE.Mesh(bodyGeo, plushMat);
  bodyMesh.name = 'cushion_body';
  bodyMesh.scale.set(1.55, CUSHION_TOP_Y / (2 * 0.62), 1.11);
  bodyMesh.position.y = CUSHION_TOP_Y * 0.5;
  group.add(bodyMesh);

  // Soft quilted crown pad to frame a clean plush seat top at y = CUSHION_TOP_Y
  const topPadGeo = new RoundedBoxGeometry(1.48, 0.085, 1.04, 4, 0.038);
  const topPad = new THREE.Mesh(topPadGeo, plushMat);
  topPad.name = 'cushion_top_pad';
  topPad.position.y = CUSHION_TOP_Y - 0.0425;
  group.add(topPad);

  // Clearly visible piped seam torus hugging the cushion equator
  const seamGeo = new THREE.TorusGeometry(0.61, 0.028, 10, 28);
  const seamMesh = new THREE.Mesh(seamGeo, seamMat);
  seamMesh.name = 'cushion_piped_seam';
  seamMesh.rotation.x = Math.PI / 2;
  seamMesh.scale.set(1.55, 1.11, 0.95);
  seamMesh.position.y = CUSHION_TOP_Y * 0.48;
  group.add(seamMesh);

  // 4 clearly visible corner tassels seated cleanly above y = 0
  const tasselGeo = new THREE.SphereGeometry(0.068, 10, 8);
  for (const [tx, tz] of [
    [-0.78, -0.54],
    [0.78, -0.54],
    [-0.78, 0.54],
    [0.78, 0.54],
  ] as const) {
    const tassel = new THREE.Mesh(tasselGeo, tasselMat);
    tassel.name = 'cushion_tassel';
    tassel.scale.set(1.15, 0.72, 1.15);
    tassel.position.set(tx, 0.068, tz);
    group.add(tassel);
  }

  // Subtle center tuft button on top pad (strictly <= CUSHION_TOP_Y)
  const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), seamMat);
  tuft.name = 'cushion_tuft';
  tuft.scale.set(1.2, 0.22, 1.2);
  tuft.position.y = CUSHION_TOP_Y - 0.011;
  group.add(tuft);

  disableShadows(group);

  return {
    group,
    topY: CUSHION_TOP_Y,
    dispose: () => disposeObjectTree(group),
  };
}
