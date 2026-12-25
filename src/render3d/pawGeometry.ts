import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface PawGeometries {
  cushion: THREE.BufferGeometry;
  jellyPads: THREE.BufferGeometry;
  coatPlate: THREE.BufferGeometry;
  sparkles: THREE.BufferGeometry;
  hitProxy: THREE.BufferGeometry;
}

const CUSHION_DEPTH = 0.14;
const CUSHION_BEVEL_THICKNESS = 0.055;
const CUSHION_BEVEL_SIZE = 0.048;

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function sdEllipse(px: number, py: number, cx: number, cy: number, rx: number, ry: number): number {
  const dx = (px - cx) / rx;
  const dy = (py - cy) / ry;
  const norm = Math.hypot(dx, dy);
  return (norm - 1.0) * Math.min(rx, ry);
}

function sdCircle(px: number, py: number, cx: number, cy: number, r: number): number {
  return Math.hypot(px - cx, py - cy) - r;
}

function pawSilhouetteSdf(x: number, y: number): number {
  const palm = sdEllipse(x, y, 0, -0.115, 0.335, 0.245);
  const toeOuterL = sdCircle(x, y, -0.252, 0.142, 0.112);
  const toeInnerL = sdCircle(x, y, -0.092, 0.262, 0.116);
  const toeInnerR = sdCircle(x, y, 0.092, 0.262, 0.116);
  const toeOuterR = sdCircle(x, y, 0.252, 0.142, 0.112);

  let d = smin(palm, toeOuterL, 0.042);
  d = smin(d, toeInnerL, 0.042);
  d = smin(d, toeInnerR, 0.042);
  d = smin(d, toeOuterR, 0.042);
  return d;
}

function createPawOutlineShape(): THREE.Shape {
  const originX = 0;
  const originY = -0.02;
  const sampleCount = 160;
  const points: THREE.Vector2[] = [];

  for (let i = 0; i < sampleCount; i++) {
    const theta = (i / sampleCount) * Math.PI * 2;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);

    let lo = 0.04;
    let hi = 0.62;
    for (let iter = 0; iter < 24; iter++) {
      const mid = (lo + hi) * 0.5;
      const sdf = pawSilhouetteSdf(originX + cos * mid, originY + sin * mid);
      if (sdf < 0) {
        lo = mid;
      } else {
        hi = mid;
      }
    }

    const r = (lo + hi) * 0.5;
    points.push(new THREE.Vector2(originX + cos * r, originY + sin * r));
  }

  const shape = new THREE.Shape(points);
  shape.closePath();
  return shape;
}

function createCentralMetacarpalPadShape(): THREE.Shape {
  // Plump rounded cat-bean metacarpal pad shape
  const s = new THREE.Shape();
  s.moveTo(0, 0.095);
  s.bezierCurveTo(0.11, 0.095, 0.215, 0.01, 0.205, -0.085);
  s.bezierCurveTo(0.195, -0.175, 0.105, -0.19, 0.035, -0.165);
  s.bezierCurveTo(0.01, -0.155, -0.01, -0.155, -0.035, -0.165);
  s.bezierCurveTo(-0.105, -0.19, -0.195, -0.175, -0.205, -0.085);
  s.bezierCurveTo(-0.215, 0.01, -0.11, 0.095, 0, 0.095);
  s.closePath();
  return s;
}

function normalizeForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  if (!nonIndexed.getAttribute('normal')) {
    nonIndexed.computeVertexNormals();
  }
  if (!nonIndexed.getAttribute('uv')) {
    const count = nonIndexed.getAttribute('position').count;
    nonIndexed.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return nonIndexed;
}

function buildJellyPadsGeometry(): THREE.BufferGeometry {
  const frontPlaneZ = CUSHION_DEPTH * 0.5 + CUSHION_BEVEL_THICKNESS;
  const parts: THREE.BufferGeometry[] = [];

  // Central domed metacarpal jelly pad
  const centralShape = createCentralMetacarpalPadShape();
  const centralGeo = new THREE.ExtrudeGeometry(centralShape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.038,
    bevelSize: 0.032,
    bevelSegments: 5,
    curveSegments: 24,
  });
  centralGeo.translate(0, -0.085, frontPlaneZ - 0.008);
  centralGeo.computeVertexNormals();
  parts.push(normalizeForMerge(centralGeo));

  // 4 rounded oval toe jelly pads
  const toes: Array<{ x: number; y: number; rx: number; ry: number; rz: number; rotZ: number }> = [
    { x: -0.258, y: 0.148, rx: 0.068, ry: 0.088, rz: 0.048, rotZ: 0.3 },
    { x: -0.094, y: 0.27, rx: 0.072, ry: 0.094, rz: 0.052, rotZ: 0.1 },
    { x: 0.094, y: 0.27, rx: 0.072, ry: 0.094, rz: 0.052, rotZ: -0.1 },
    { x: 0.258, y: 0.148, rx: 0.068, ry: 0.088, rz: 0.048, rotZ: -0.3 },
  ];

  for (const toe of toes) {
    const sphere = new THREE.SphereGeometry(1, 20, 14);
    sphere.scale(toe.rx, toe.ry, toe.rz);
    sphere.rotateZ(toe.rotZ);
    sphere.translate(toe.x, toe.y, frontPlaneZ - 0.006);
    parts.push(normalizeForMerge(sphere));
  }

  const merged = mergeGeometries(parts, false);
  for (const part of parts) {
    part.dispose();
  }
  if (!merged) {
    throw new Error('Failed to merge paw jelly pad geometries');
  }
  merged.computeVertexNormals();
  return merged;
}

function buildCoatPlateGeometry(pawShape: THREE.Shape): THREE.BufferGeometry {
  const coatGeo = new THREE.ShapeGeometry(pawShape, 24);
  coatGeo.scale(0.93, 0.93, 1);
  coatGeo.computeBoundingBox();

  const bbox = coatGeo.boundingBox;
  const pos = coatGeo.getAttribute('position');
  const uv = coatGeo.getAttribute('uv');

  if (bbox && pos && uv) {
    const spanX = Math.max(bbox.max.x - bbox.min.x, 1e-5);
    const spanY = Math.max(bbox.max.y - bbox.min.y, 1e-5);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      uv.setXY(i, (x - bbox.min.x) / spanX, (y - bbox.min.y) / spanY);
    }
    uv.needsUpdate = true;
  }

  // Flip around Y so the face winding and normals point strictly toward -Z
  // and UV u runs left-to-right when the paw is rotated rotation.y = Math.PI.
  coatGeo.rotateY(Math.PI);
  const backZ = -(CUSHION_DEPTH * 0.5 + CUSHION_BEVEL_THICKNESS + 0.008);
  coatGeo.translate(0, 0, backZ);
  coatGeo.computeVertexNormals();
  return coatGeo;
}

function buildSparklesGeometry(): THREE.BufferGeometry {
  const frontZ = CUSHION_DEPTH * 0.5 + CUSHION_BEVEL_THICKNESS - 0.003;
  const positions: Array<[number, number, number, number]> = [
    [-0.29, -0.02, frontZ - 0.015, 0.016],
    [0.29, -0.04, frontZ - 0.015, 0.017],
    [-0.18, 0.04, frontZ, 0.015],
    [0.19, 0.05, frontZ, 0.016],
    [0.0, 0.14, frontZ + 0.004, 0.018],
    [-0.24, -0.24, frontZ - 0.01, 0.015],
    [0.24, -0.24, frontZ - 0.01, 0.015],
    [-0.08, -0.33, frontZ - 0.012, 0.014],
    [0.1, -0.32, frontZ - 0.012, 0.015],
    [-0.33, 0.09, frontZ - 0.02, 0.014],
    [0.33, 0.09, frontZ - 0.02, 0.014],
    [-0.17, 0.21, frontZ - 0.005, 0.013],
    [0.17, 0.21, frontZ - 0.005, 0.013],
    [0.0, -0.03, frontZ + 0.052, 0.014],
  ];

  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < positions.length; i++) {
    const [x, y, z, r] = positions[i];
    const speck = new THREE.OctahedronGeometry(r, 0);
    speck.rotateX(i * 0.7);
    speck.rotateY(i * 1.1);
    speck.scale(1.0, 1.0, 0.55);
    speck.translate(x, y, z);
    parts.push(normalizeForMerge(speck));
  }

  const merged = mergeGeometries(parts, false);
  for (const part of parts) {
    part.dispose();
  }
  if (!merged) {
    throw new Error('Failed to merge sparkle speck geometries');
  }
  merged.computeVertexNormals();
  return merged;
}

export function createPawGeometries(): PawGeometries {
  const pawShape = createPawOutlineShape();

  const cushion = new THREE.ExtrudeGeometry(pawShape, {
    depth: CUSHION_DEPTH,
    bevelEnabled: true,
    bevelThickness: CUSHION_BEVEL_THICKNESS,
    bevelSize: CUSHION_BEVEL_SIZE,
    bevelSegments: 5,
    curveSegments: 28,
  });
  // Center cushion around z = 0 so front and back bevels are symmetric
  cushion.translate(0, 0, -CUSHION_DEPTH * 0.5);
  cushion.computeVertexNormals();

  const jellyPads = buildJellyPadsGeometry();
  const coatPlate = buildCoatPlateGeometry(pawShape);
  const sparkles = buildSparklesGeometry();
  const hitProxy = new THREE.BoxGeometry(0.92, 0.92, 0.36);

  return {
    cushion,
    jellyPads,
    coatPlate,
    sparkles,
    hitProxy,
  };
}

export function disposePawGeometries(geometries: PawGeometries): void {
  geometries.cushion.dispose();
  geometries.jellyPads.dispose();
  geometries.coatPlate.dispose();
  geometries.sparkles.dispose();
  geometries.hitProxy.dispose();
}
