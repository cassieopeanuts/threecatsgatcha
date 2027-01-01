import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PAW_CONTOUR_HALF_EXTENT, PAW_CONTOURS } from '../assets/catAssets.ts';
import type { TileKind } from '../core/types.ts';

export interface PawSpecialGeometries {
  lineBar: THREE.BufferGeometry;
  lineArrow: THREE.BufferGeometry;
  bombOrb: THREE.BufferGeometry;
  bombFuse: THREE.BufferGeometry;
  bombSpark: THREE.BufferGeometry;
  prismRing: THREE.BufferGeometry;
  prismCrystal: THREE.BufferGeometry;
}

export interface PawHazardGeometries {
  blockedCap: THREE.BufferGeometry;
  crateBox: THREE.BufferGeometry;
  crateSlat: THREE.BufferGeometry;
  crateCrack: THREE.BufferGeometry;
  iceShell: THREE.BufferGeometry;
  iceShard: THREE.BufferGeometry;
  yarnStrand: THREE.BufferGeometry;
  yarnKnot: THREE.BufferGeometry;
  crustPad: THREE.BufferGeometry;
  honeyPad: THREE.BufferGeometry;
}

export interface PawGeometries {
  paws: Record<TileKind, THREE.BufferGeometry>;
  sparkles: THREE.BufferGeometry;
  hitProxy: THREE.BufferGeometry;
  shadowDisc: THREE.PlaneGeometry;
  specials: PawSpecialGeometries;
  hazards: PawHazardGeometries;
}

const TILE_KINDS: readonly TileKind[] = ['sun', 'mint', 'berry', 'sky', 'plum'];

const HALF_CORE_DEPTH = 0.112;
const PILLOW_MAX = 0.028; // Total thickness = 2 * (0.112 + 0.028) = 0.280 world units
const NORMAL_Z_THRESHOLD = 0.18;

interface RingSpec {
  scale: number;
  z: number;
}

function pillowZ(scale: number, sign: 1 | -1): number {
  const clamped = Math.min(1, Math.max(0, scale));
  return sign * (HALF_CORE_DEPTH + PILLOW_MAX * (1 - clamped * clamped));
}

function buildContouredPawGeometry(contour: Array<[number, number]>): THREE.BufferGeometry {
  const n = contour.length;
  const uvSpan = PAW_CONTOUR_HALF_EXTENT * 2; // 0.90

  // Concentric rings ordered monotonically from front (+Z) around the rim to back (-Z).
  // Every PAW_CONTOURS[kind] is strictly star-shaped CCW around (0, 0), so radial scaling
  // produces zero self-intersections and cleanly aligns front/back UVs.
  const rings: RingSpec[] = [
    { scale: 0.22, z: pillowZ(0.22, 1) },
    { scale: 0.48, z: pillowZ(0.48, 1) },
    { scale: 0.74, z: pillowZ(0.74, 1) },
    { scale: 0.94, z: pillowZ(0.94, 1) },
    { scale: 0.972, z: HALF_CORE_DEPTH * 0.92 + PILLOW_MAX * (1 - 0.972 * 0.972) },
    { scale: 0.992, z: HALF_CORE_DEPTH * 0.68 },
    { scale: 1.0, z: HALF_CORE_DEPTH * 0.36 },
    { scale: 1.0, z: -HALF_CORE_DEPTH * 0.36 },
    { scale: 0.992, z: -HALF_CORE_DEPTH * 0.68 },
    { scale: 0.972, z: -(HALF_CORE_DEPTH * 0.92 + PILLOW_MAX * (1 - 0.972 * 0.972)) },
    { scale: 0.94, z: pillowZ(0.94, -1) },
    { scale: 0.74, z: pillowZ(0.74, -1) },
    { scale: 0.48, z: pillowZ(0.48, -1) },
    { scale: 0.22, z: pillowZ(0.22, -1) },
  ];

  // Build watertight base vertices
  const basePositions: number[] = [];
  const pushVert = (x: number, y: number, z: number): number => {
    const idx = basePositions.length / 3;
    basePositions.push(x, y, z);
    return idx;
  };

  const frontCenterIdx = pushVert(0, 0, HALF_CORE_DEPTH + PILLOW_MAX);
  const ringStarts: number[] = [];

  for (const ring of rings) {
    ringStarts.push(basePositions.length / 3);
    for (let i = 0; i < n; i++) {
      const [cx, cy] = contour[i];
      pushVert(cx * ring.scale, cy * ring.scale, ring.z);
    }
  }

  const backCenterIdx = pushVert(0, 0, -(HALF_CORE_DEPTH + PILLOW_MAX));

  // Build watertight base triangles with outward CCW winding
  const baseTris: Array<[number, number, number]> = [];

  // Front cap fan
  const rFirst = ringStarts[0];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    baseTris.push([frontCenterIdx, rFirst + i, rFirst + j]);
  }

  // Ring-to-ring quads from front to back
  for (let r = 0; r < rings.length - 1; r++) {
    const upper = ringStarts[r];
    const lower = ringStarts[r + 1];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      baseTris.push([lower + i, lower + j, upper + j]);
      baseTris.push([lower + i, upper + j, upper + i]);
    }
  }

  // Back cap fan (reversed winding so normal points -Z)
  const rLast = ringStarts[rings.length - 1];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    baseTris.push([backCenterIdx, rLast + j, rLast + i]);
  }

  // Compute smooth vertex normals on the watertight base mesh
  const baseFlatIndices: number[] = [];
  for (const [a, b, c] of baseTris) {
    baseFlatIndices.push(a, b, c);
  }
  const normalCalcGeo = new THREE.BufferGeometry();
  normalCalcGeo.setAttribute('position', new THREE.Float32BufferAttribute(basePositions, 3));
  normalCalcGeo.setIndex(baseFlatIndices);
  normalCalcGeo.computeVertexNormals();
  const smoothNormalAttr = normalCalcGeo.getAttribute('normal');

  // Classify each triangle cleanly into 3 non-overlapping material groups by face normal.z
  const groupTris: [
    Array<[number, number, number]>,
    Array<[number, number, number]>,
    Array<[number, number, number]>,
  ] = [[], [], []];

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const faceNormal = new THREE.Vector3();

  for (const tri of baseTris) {
    const [ia, ib, ic] = tri;
    vA.set(basePositions[ia * 3], basePositions[ia * 3 + 1], basePositions[ia * 3 + 2]);
    vB.set(basePositions[ib * 3], basePositions[ib * 3 + 1], basePositions[ib * 3 + 2]);
    vC.set(basePositions[ic * 3], basePositions[ic * 3 + 1], basePositions[ic * 3 + 2]);

    e1.subVectors(vB, vA);
    e2.subVectors(vC, vA);
    faceNormal.crossVectors(e1, e2).normalize();

    if (faceNormal.z > NORMAL_Z_THRESHOLD) {
      groupTris[0].push(tri);
    } else if (faceNormal.z < -NORMAL_Z_THRESHOLD) {
      groupTris[1].push(tri);
    } else {
      groupTris[2].push(tri);
    }
  }

  // Emit per-group indexed vertices so Group 0 (Front), Group 1 (Back), and Group 2 (Rim)
  // have independent UVs, zero shared group-boundary conflicts, and smooth normals.
  const outPositions: number[] = [];
  const outNormals: number[] = [];
  const outUvs: number[] = [];
  const outIndices: number[] = [];
  const groupRanges: Array<{ start: number; count: number; materialIndex: number }> = [];

  for (let matIdx = 0; matIdx < 3; matIdx++) {
    const start = outIndices.length;
    const vertRemap = new Map<number, number>();

    for (const [ia, ib, ic] of groupTris[matIdx]) {
      const triVerts = [ia, ib, ic] as const;
      for (const baseIdx of triVerts) {
        let outIdx = vertRemap.get(baseIdx);
        if (outIdx === undefined) {
          outIdx = outPositions.length / 3;
          vertRemap.set(baseIdx, outIdx);

          const x = basePositions[baseIdx * 3];
          const y = basePositions[baseIdx * 3 + 1];
          const z = basePositions[baseIdx * 3 + 2];
          outPositions.push(x, y, z);

          outNormals.push(
            smoothNormalAttr.getX(baseIdx),
            smoothNormalAttr.getY(baseIdx),
            smoothNormalAttr.getZ(baseIdx),
          );

          const uFront = x / uvSpan + 0.5;
          const vFront = y / uvSpan + 0.5;
          if (matIdx === 1) {
            // Back face: horizontal mirror so dorsal fur art is upright & left-to-right at rotation.y = Math.PI
            outUvs.push(1 - uFront, vFront);
          } else {
            outUvs.push(uFront, vFront);
          }
        }
        outIndices.push(outIdx);
      }
    }

    const count = outIndices.length - start;
    if (count > 0) {
      groupRanges.push({ start, count, materialIndex: matIdx });
    }
  }

  normalCalcGeo.dispose();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPositions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(outNormals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUvs, 2));
  geo.setIndex(outIndices);
  geo.clearGroups();
  for (const g of groupRanges) {
    geo.addGroup(g.start, g.count, g.materialIndex);
  }
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

function buildSparkleBurstGeometry(): THREE.BufferGeometry {
  const star = new THREE.OctahedronGeometry(0.055, 0);
  star.scale(0.78, 1.35, 0.45);
  star.computeVertexNormals();
  return star;
}

function buildSpecialGeometries(): PawSpecialGeometries {
  const lineBar = new RoundedBoxGeometry(0.84, 0.13, 0.075, 2, 0.036);
  const lineArrow = new THREE.ConeGeometry(0.09, 0.15, 4);
  lineArrow.rotateZ(-Math.PI / 2); // Points +X by default
  const bombOrb = new THREE.SphereGeometry(0.145, 14, 12);
  const bombFuse = new THREE.CylinderGeometry(0.022, 0.026, 0.18, 8);
  const bombSpark = new THREE.OctahedronGeometry(0.072, 0);
  const prismRing = new THREE.TorusGeometry(0.39, 0.034, 10, 28);
  const prismCrystal = new THREE.OctahedronGeometry(0.078, 0);

  return {
    lineBar,
    lineArrow,
    bombOrb,
    bombFuse,
    bombSpark,
    prismRing,
    prismCrystal,
  };
}

function buildHazardGeometries(): PawHazardGeometries {
  const blockedCap = new RoundedBoxGeometry(0.92, 0.92, 0.06, 2, 0.14);
  const crateBox = new RoundedBoxGeometry(0.82, 0.82, 0.28, 2, 0.08);
  const crateSlat = new THREE.BoxGeometry(0.88, 0.095, 0.30);
  const crateCrack = new THREE.BoxGeometry(0.56, 0.052, 0.315);
  const iceShell = new RoundedBoxGeometry(0.88, 0.88, 0.32, 2, 0.13);
  const iceShard = new THREE.OctahedronGeometry(0.11, 0);
  const yarnStrand = new THREE.TorusGeometry(0.41, 0.044, 8, 24);
  const yarnKnot = new THREE.SphereGeometry(0.095, 10, 8);

  const crustPad = new THREE.CylinderGeometry(0.44, 0.46, 0.065, 18);
  crustPad.rotateX(Math.PI / 2);

  const honeyPad = new THREE.CylinderGeometry(0.43, 0.47, 0.055, 18);
  honeyPad.rotateX(Math.PI / 2);

  return {
    blockedCap,
    crateBox,
    crateSlat,
    crateCrack,
    iceShell,
    iceShard,
    yarnStrand,
    yarnKnot,
    crustPad,
    honeyPad,
  };
}

export function createPawGeometries(): PawGeometries {
  const paws = {} as Record<TileKind, THREE.BufferGeometry>;
  for (const kind of TILE_KINDS) {
    paws[kind] = buildContouredPawGeometry(PAW_CONTOURS[kind]);
  }

  const sparkles = buildSparkleBurstGeometry();
  const hitProxy = new THREE.BoxGeometry(0.92, 0.92, 0.36);
  const shadowDisc = new THREE.PlaneGeometry(0.92, 0.92);
  const specials = buildSpecialGeometries();
  const hazards = buildHazardGeometries();

  return {
    paws,
    sparkles,
    hitProxy,
    shadowDisc,
    specials,
    hazards,
  };
}

export function disposePawGeometries(geometries: PawGeometries): void {
  for (const kind of TILE_KINDS) {
    geometries.paws[kind].dispose();
  }
  geometries.sparkles.dispose();
  geometries.hitProxy.dispose();
  geometries.shadowDisc.dispose();

  for (const geo of Object.values(geometries.specials)) {
    geo.dispose();
  }
  for (const geo of Object.values(geometries.hazards)) {
    geo.dispose();
  }
}
