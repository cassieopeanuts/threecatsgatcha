import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import {
  getAllModelDescriptors,
  getModelClipNames,
  getModelDescriptor,
  hasReady3DModel,
  isUsingPlaceholder3D,
  listModelsByCategory,
  registerGlbModel,
  type ModelAssetDescriptor,
} from '../../src/assets/modelRegistry.ts';
import type { TileKind } from '../../src/core/types.ts';
import { CAT_CATALOG } from '../../src/gacha/catalog.ts';
import { FURNISHING_CATALOG, HOME_CATALOG } from '../../src/home/catalog.ts';
import {
  ATTIC_BENCH_TOP_Y,
  BOARD_TRAY_TOP_Y,
  buildProceduralCat,
  clampCozyColor,
  createAtticBenchAndBackdrop,
  createContactShadowDisc,
  createCozyClayMaterial,
  createCozyLightRig,
  createCozyMetalMaterial,
  createCozyPlushMaterial,
  createCozyWoodMaterial,
  createPlushCushion,
  crossFadeActorClip,
  CUSHION_TOP_Y,
  getSharedSecondaryStage,
  SharedSecondaryStage3D,
  spawnActor3D,
  spawnProceduralActor3D,
  SpringValue,
  trySpawnActor3D,
  type AnimatedActor3D,
  type SecondaryStageController,
} from '../../src/render3d/index.ts';
import {
  BIOME_WORLD_SPECS,
  buildBiomeWorldMap,
} from '../../src/render3d/biomeWorldProps.ts';
import {
  CatHomeScene3D,
  computeEdgeBlurStrength,
  computeExteriorOpacity,
} from '../../src/render3d/CatHomeScene3D.ts';
import {
  createBraidedRugSurfaceMaps,
  createCobblestoneTextures,
  createFramedCatPortraitTexture,
  createGrassMossTextures,
  createRoofShingleTextures,
  createWallpaperSurfaceMaps,
  createWoodPlankSurfaceMaps,
} from '../../src/render3d/roomTextures.ts';

const PAW_KINDS: readonly TileKind[] = ['sun', 'mint', 'berry', 'sky', 'plum'];

const EXPECTED_FURNITURE_SPECS: ReadonlyArray<{
  id: string;
  targetHeightUnits: number;
  clips: readonly string[];
}> = [
  { id: 'furn_wicker_basket', targetHeightUnits: 0.85, clips: ['idle', 'interact'] },
  { id: 'furn_pastel_sofa', targetHeightUnits: 1.1, clips: ['idle', 'interact'] },
  { id: 'furn_bookshelf_nook', targetHeightUnits: 1.75, clips: ['idle', 'interact'] },
  { id: 'furn_window_hammock', targetHeightUnits: 1.05, clips: ['idle', 'interact'] },
  { id: 'furn_tea_table', targetHeightUnits: 0.9, clips: ['idle', 'interact'] },
  { id: 'furn_royal_canopy', targetHeightUnits: 1.85, clips: ['idle', 'interact'] },
];

const EXPECTED_SCRATCHER_SPECS: ReadonlyArray<{
  id: string;
  targetHeightUnits: number;
  clips: readonly string[];
}> = [
  { id: 'scratch_sisal_post', targetHeightUnits: 1.45, clips: ['idle', 'interact'] },
  { id: 'scratch_cactus_tower', targetHeightUnits: 1.65, clips: ['idle', 'interact'] },
  { id: 'scratch_mushroom_house', targetHeightUnits: 1.5, clips: ['idle', 'interact'] },
  { id: 'scratch_celestial_castle', targetHeightUnits: 2.0, clips: ['idle', 'interact'] },
];

const EXPECTED_TOY_SPECS: ReadonlyArray<{
  id: string;
  targetHeightUnits: number;
  clips: readonly string[];
}> = [
  { id: 'toy_yarn_ball', targetHeightUnits: 0.45, clips: ['idle', 'roll'] },
  { id: 'toy_feather_wand', targetHeightUnits: 0.75, clips: ['idle', 'sway'] },
  { id: 'toy_plush_mouse', targetHeightUnits: 0.42, clips: ['idle', 'wiggle'] },
  { id: 'toy_fish_pillow', targetHeightUnits: 0.55, clips: ['idle', 'squish'] },
  { id: 'toy_laser_orb', targetHeightUnits: 0.7, clips: ['idle', 'pulse'] },
];

function getRelativeBoundingBox(actor: AnimatedActor3D): THREE.Box3 {
  actor.root.updateMatrixWorld(true);
  const worldBox = new THREE.Box3().setFromObject(actor.modelGroup);
  return worldBox.translate(actor.root.position.clone().negate());
}

function assertNoNaNTransforms(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  root.traverse((node) => {
    const p = node.position;
    const r = node.rotation;
    const q = node.quaternion;
    const s = node.scale;
    if (
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y) ||
      !Number.isFinite(p.z) ||
      !Number.isFinite(r.x) ||
      !Number.isFinite(r.y) ||
      !Number.isFinite(r.z) ||
      !Number.isFinite(q.x) ||
      !Number.isFinite(q.y) ||
      !Number.isFinite(q.z) ||
      !Number.isFinite(q.w) ||
      !Number.isFinite(s.x) ||
      !Number.isFinite(s.y) ||
      !Number.isFinite(s.z)
    ) {
      throw new Error(`Non-finite transform on node "${node.name || node.type}"`);
    }
    const elements = node.matrixWorld.elements;
    for (let i = 0; i < elements.length; i++) {
      if (!Number.isFinite(elements[i])) {
        throw new Error(
          `Non-finite matrixWorld[${i}] on node "${node.name || node.type}": ${elements[i]}`,
        );
      }
    }
  });
}

describe('Model Registry completeness & hot-swap contract', () => {
  const savedDescriptors = new Map<string, ModelAssetDescriptor>();

  afterEach(() => {
    for (const [id, snapshot] of savedDescriptors.entries()) {
      const current = getModelDescriptor(id);
      if (current) {
        Object.assign(current, snapshot);
      }
    }
    savedDescriptors.clear();
  });

  it('registers all 56 descriptors matching catalogs and Wave-4 arcade assets', () => {
    const all = getAllModelDescriptors();
    expect(all).toHaveLength(56);

    expect(listModelsByCategory('cat')).toHaveLength(27);
    expect(listModelsByCategory('paw')).toHaveLength(5);
    expect(listModelsByCategory('furniture')).toHaveLength(7);
    expect(listModelsByCategory('scratcher')).toHaveLength(4);
    expect(listModelsByCategory('toy')).toHaveLength(7);
    expect(listModelsByCategory('home')).toHaveLength(4);
    expect(listModelsByCategory('gacha_capsule')).toHaveLength(1);
    expect(listModelsByCategory('gacha_machine')).toHaveLength(1);

    for (const cat of CAT_CATALOG) {
      const desc = getModelDescriptor(cat.id);
      expect(desc).not.toBeNull();
      expect(desc?.category).toBe('cat');
      expect(desc?.glbUrl).toMatch(/^\.\/models\/cats\/cat_[a-z]+\.glb$/);
      expect(desc?.targetHeightUnits).toBeCloseTo(1.15, 5);
      expect(desc?.expectedClips).toEqual(['idle', 'happy', 'pet', 'skill', 'sleep']);
      expect(desc?.element).toBe(cat.element);
    }

    for (const kind of PAW_KINDS) {
      const id = `paw_${kind}`;
      const desc = getModelDescriptor(id);
      expect(desc).not.toBeNull();
      expect(desc?.category).toBe('paw');
      expect(desc?.glbUrl).toBe(`./models/paws/paw_${kind}.glb`);
      expect(desc?.targetHeightUnits).toBeCloseTo(0.9, 5);
      expect(desc?.expectedClips).toEqual(['idle', 'squish', 'flip']);
      expect(desc?.element).toBe(kind);
    }

    for (const [category, specs] of [
      ['furniture', EXPECTED_FURNITURE_SPECS],
      ['scratcher', EXPECTED_SCRATCHER_SPECS],
      ['toy', EXPECTED_TOY_SPECS],
    ] as const) {
      for (const spec of specs) {
        const desc = getModelDescriptor(spec.id);
        expect(desc).not.toBeNull();
        expect(desc?.category).toBe(category);
        expect(desc?.glbUrl).toBe(`./models/home/${spec.id}.glb`);
        expect(desc?.targetHeightUnits).toBeCloseTo(spec.targetHeightUnits, 5);
        expect(desc?.expectedClips).toEqual(spec.clips);
      }
    }

    for (const item of FURNISHING_CATALOG) {
      const desc = getModelDescriptor(item.id);
      expect(desc).not.toBeNull();
      expect(desc?.category).toBe(item.kind);
    }

    for (const home of HOME_CATALOG) {
      const desc = getModelDescriptor(home.id);
      expect(desc).not.toBeNull();
      expect(desc?.category).toBe('home');
      expect(desc?.glbUrl).toBe(`./models/rooms/${home.id}.glb`);
      expect(desc?.targetHeightUnits).toBeCloseTo(6.0, 5);
      expect(desc?.expectedClips).toEqual(['idle']);
    }

    const capsule = getModelDescriptor('gacha_capsule');
    expect(capsule).toEqual({
      id: 'gacha_capsule',
      category: 'gacha_capsule',
      glbUrl: './models/gacha/paw_capsule.glb',
      status: 'ready',
      targetHeightUnits: 0.65,
      expectedClips: ['drop', 'wobble', 'open'],
    });

    const machine = getModelDescriptor('gacha_machine');
    expect(machine).toEqual({
      id: 'gacha_machine',
      category: 'gacha_machine',
      glbUrl: './models/gacha/gacha_machine.glb',
      status: 'ready',
      targetHeightUnits: 2.6,
      expectedClips: ['idle', 'crank', 'dispense'],
    });
  });

  it('reports all 53 registered GLBs ready and clip names accurately', () => {
    for (const desc of getAllModelDescriptors()) {
      expect(hasReady3DModel(desc.id), desc.id).toBe(true);
      expect(isUsingPlaceholder3D(desc.id), desc.id).toBe(false);
      expect(getModelClipNames(desc.id)).toEqual(desc.expectedClips);
    }

    expect(getModelDescriptor('nonexistent_asset')).toBeNull();
    expect(hasReady3DModel('nonexistent_asset')).toBe(false);
    expect(isUsingPlaceholder3D('nonexistent_asset')).toBe(true);
    expect(getModelClipNames('nonexistent_asset')).toEqual([]);
  });

  it('flips ready/placeholder flags via registerGlbModel and trySpawnActor3D respects status', async () => {
    const targetId = 'home_sunny_attic';
    const original = getModelDescriptor(targetId)!;
    savedDescriptors.set(targetId, { ...original });

    original.status = 'planned';
    expect(await trySpawnActor3D(targetId)).toBeNull();

    registerGlbModel(targetId, './models/custom.glb');
    expect(hasReady3DModel(targetId)).toBe(true);
    expect(isUsingPlaceholder3D(targetId)).toBe(false);
    expect(getModelDescriptor(targetId)?.glbUrl).toBe('./models/custom.glb');
  });

  it('hot-swaps a valid GLB via registerGlbModel, grounds/scales, preserves position.y, keeps shared geometry intact on dispose, and isolates per-clone materials', async () => {
    const targetId = 'cat_tabby';
    const original = getModelDescriptor(targetId)!;
    savedDescriptors.set(targetId, { ...original });

    // Minimal valid GLB with off-center box [2..4] x [1..5] x [-3..-1] (height = 4.0)
    const positions = new Float32Array([
      2, 1, -3, 4, 1, -3, 4, 5, -3, 2, 5, -3,
      2, 1, -1, 4, 1, -1, 4, 5, -1, 2, 5, -1,
    ]);
    const indices = new Uint16Array([
      0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7,
      0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5,
      3, 7, 6, 3, 6, 2, 0, 1, 5, 0, 5, 4,
    ]);
    const posByteLen = positions.byteLength;
    const idxByteLen = indices.byteLength;
    const totalBinPadded = Math.ceil((posByteLen + idxByteLen) / 4) * 4;
    const binBuf = new Uint8Array(totalBinPadded);
    binBuf.set(new Uint8Array(positions.buffer), 0);
    binBuf.set(new Uint8Array(indices.buffer), posByteLen);

    const gltfJson = {
      asset: { version: '2.0' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: 'BoxNode', mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
      materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.8, 0.6, 0.4, 1.0], roughnessFactor: 0.4 } }],
      buffers: [{ byteLength: totalBinPadded }],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: posByteLen, target: 34962 },
        { buffer: 0, byteOffset: posByteLen, byteLength: idxByteLen, target: 34963 },
      ],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [2, 1, -3], max: [4, 5, -1] },
        { bufferView: 1, componentType: 5123, count: 36, type: 'SCALAR' },
      ],
    };
    const jsonBytes = new TextEncoder().encode(JSON.stringify(gltfJson));
    const jsonPaddedLen = Math.ceil(jsonBytes.length / 4) * 4;
    const totalLen = 12 + 8 + jsonPaddedLen + 8 + totalBinPadded;
    const glbBuffer = new ArrayBuffer(totalLen);
    const view = new DataView(glbBuffer);
    const u8 = new Uint8Array(glbBuffer);
    view.setUint32(0, 0x46546c67, true);
    view.setUint32(4, 2, true);
    view.setUint32(8, totalLen, true);
    view.setUint32(12, jsonPaddedLen, true);
    view.setUint32(16, 0x4e4f534a, true);
    u8.set(jsonBytes, 20);
    for (let i = jsonBytes.length; i < jsonPaddedLen; i++) u8[20 + i] = 0x20;
    const binOff = 20 + jsonPaddedLen;
    view.setUint32(binOff, totalBinPadded, true);
    view.setUint32(binOff + 4, 0x004e4942, true);
    u8.set(binBuf, binOff + 8);

    const origFetch = globalThis.fetch;
    const origProgressEvent = (globalThis as Record<string, unknown>).ProgressEvent;
    if (typeof origProgressEvent === 'undefined') {
      (globalThis as Record<string, unknown>).ProgressEvent = class ProgressEvent extends Event {
        public readonly lengthComputable: boolean;
        public readonly loaded: number;
        public readonly total: number;
        constructor(type: string, init?: { lengthComputable?: boolean; loaded?: number; total?: number }) {
          super(type);
          this.lengthComputable = Boolean(init?.lengthComputable);
          this.loaded = init?.loaded ?? 0;
          this.total = init?.total ?? 0;
        }
      };
    }

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : input.toString();
      if (url.includes('unit_probe_cat.glb')) {
        return new Response(glbBuffer.slice(0), {
          status: 200,
          headers: { 'Content-Type': 'model/gltf-binary' },
        });
      }
      return origFetch(input);
    }) as typeof fetch;

    const actorsToClean: AnimatedActor3D[] = [];
    try {
      registerGlbModel(targetId, 'https://mock.local/unit_probe_cat.glb');
      const glbA = await spawnActor3D(targetId, new THREE.Vector3(1.2, 3.98, -0.22));
      const glbB = await spawnActor3D(targetId, new THREE.Vector3(-0.5, 2.0, 0.3));
      actorsToClean.push(glbA, glbB);

      expect(glbA.source).toBe('glb');
      expect(glbA.root.position.y).toBeCloseTo(3.98, 5);

      const relBox = getRelativeBoundingBox(glbA);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      relBox.getSize(size);
      relBox.getCenter(center);
      expect(Math.abs(size.y - 1.15)).toBeLessThan(0.02);
      expect(Math.abs(relBox.min.y)).toBeLessThan(0.02);
      expect(Math.abs(center.x)).toBeLessThan(0.02);
      expect(Math.abs(center.z)).toBeLessThan(0.02);

      // Disposing glbA must not dispose shared gltfCache geometry on glbB
      let geoB: THREE.BufferGeometry | null = null;
      glbB.modelGroup.traverse((n) => {
        if ((n as THREE.Mesh).isMesh && !geoB) geoB = (n as THREE.Mesh).geometry;
      });
      let geoDisposed = false;
      geoB!.addEventListener('dispose', () => {
        geoDisposed = true;
      });
      glbA.dispose();
      expect(geoDisposed).toBe(false);

      // Regression: setLockedFrost(true) or setTint() on one GLB clone must not mutate another clone's material
      const glbFrosted = await spawnActor3D(targetId, new THREE.Vector3(), { lockedFrost: true });
      const glbUnlocked = await spawnActor3D(targetId, new THREE.Vector3(), { lockedFrost: false });
      actorsToClean.push(glbFrosted, glbUnlocked);

      let matFrosted: THREE.MeshStandardMaterial | null = null;
      let matUnlocked: THREE.MeshStandardMaterial | null = null;
      glbFrosted.modelGroup.traverse((n) => {
        if ((n as THREE.Mesh).isMesh && !matFrosted) {
          matFrosted = (n as THREE.Mesh).material as THREE.MeshStandardMaterial;
        }
      });
      glbUnlocked.modelGroup.traverse((n) => {
        if ((n as THREE.Mesh).isMesh && !matUnlocked) {
          matUnlocked = (n as THREE.Mesh).material as THREE.MeshStandardMaterial;
        }
      });
      expect(matFrosted).not.toBeNull();
      expect(matUnlocked).not.toBeNull();
      expect(matFrosted).not.toBe(matUnlocked);
      expect(matUnlocked!.roughness).toBeCloseTo(0.4, 2);
    } finally {
      while (actorsToClean.length > 0) {
        actorsToClean.pop()?.dispose();
      }
      globalThis.fetch = origFetch;
      if (origProgressEvent === undefined) {
        delete (globalThis as Record<string, unknown>).ProgressEvent;
      } else {
        (globalThis as Record<string, unknown>).ProgressEvent = origProgressEvent;
      }
    }
  });
});

describe('Procedural actor spawning, grounding, animations & disposal', () => {
  const spawnedActors: AnimatedActor3D[] = [];

  afterEach(() => {
    while (spawnedActors.length > 0) {
      spawnedActors.pop()?.dispose();
    }
  });

  it('spawns all 53 registered IDs via procedural fallback, preserves non-zero position.y, grounds flush at 0, and normalizes height', () => {
    const allDescriptors = getAllModelDescriptors();
    const spawnPosition = new THREE.Vector3(1.5, 4.1, -0.22);

    for (const desc of allDescriptors) {
      const actor = spawnProceduralActor3D(desc.id, spawnPosition);
      spawnedActors.push(actor);

      expect(actor.id).toBe(desc.id);
      expect(actor.source).toBe('procedural');
      expect(actor.root.position.x).toBeCloseTo(1.5, 6);
      expect(actor.root.position.y).toBeCloseTo(4.1, 6);
      expect(actor.root.position.z).toBeCloseTo(-0.22, 6);

      const relBox = getRelativeBoundingBox(actor);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      relBox.getSize(size);
      relBox.getCenter(center);

      expect(Math.abs(relBox.min.y)).toBeLessThan(0.02);
      expect(Math.abs(center.x)).toBeLessThan(0.02);
      expect(Math.abs(center.z)).toBeLessThan(0.02);
      expect(Math.abs(size.y - desc.targetHeightUnits)).toBeLessThan(0.02);

      // Verify all expected clips are registered as AnimationActions and advance cleanly
      expect(actor.activeAction).not.toBeNull();
      for (const clipName of desc.expectedClips) {
        const action = actor.actions.get(clipName.toLowerCase());
        expect(action).toBeDefined();
        expect(action?.getClip().name.toLowerCase()).toBe(clipName.toLowerCase());

        actor.playClip(clipName, 0.15);
        expect(actor.activeAction).toBe(action);
        actor.update(0.016);
        assertNoNaNTransforms(actor.root);
      }

      crossFadeActorClip(actor, desc.expectedClips[0], 0.1);
      actor.update(0.016);
      assertNoNaNTransforms(actor.root);
    }
  }, 15_000);

  it('keeps variant: "peek" companion cats compact within the Level 5 rim budget (<= 0.58) and omits contact shadow', async () => {
    const rimPosition = new THREE.Vector3(-1.45, 3.92, -0.22);

    for (const cat of CAT_CATALOG) {
      const fullBuilt = buildProceduralCat(cat.id, { variant: 'full' });
      const peekBuilt = buildProceduralCat(cat.id, { variant: 'peek' });
      const fullSize = new THREE.Vector3();
      const peekSize = new THREE.Vector3();
      new THREE.Box3().setFromObject(fullBuilt.group).getSize(fullSize);
      new THREE.Box3().setFromObject(peekBuilt.group).getSize(peekSize);
      expect(peekSize.y).toBeLessThan(fullSize.y);

      const peekActor = spawnProceduralActor3D(cat.id, rimPosition, {
        variant: 'peek',
        targetHeightUnits: 0.52,
      });
      spawnedActors.push(peekActor);

      expect(peekActor.root.position.y).toBeCloseTo(3.92, 6);
      expect(peekActor.root.getObjectByName('contact-shadow-disc')).toBeUndefined();

      const relBox = getRelativeBoundingBox(peekActor);
      const size = new THREE.Vector3();
      relBox.getSize(size);
      expect(Math.abs(relBox.min.y)).toBeLessThan(0.02);
      expect(size.y).toBeLessThanOrEqual(0.58);
      expect(rimPosition.y + relBox.max.y).toBeLessThanOrEqual(4.5);
    }
  });

  it('toggles setLockedFrost(true/false) and disposes cleanly from parent scenes', () => {
    const scene = new THREE.Scene();
    const actor = spawnProceduralActor3D('cat_nebula', new THREE.Vector3(0, 0.5, 0));
    scene.add(actor.root);

    const standardMats: THREE.MeshStandardMaterial[] = [];
    actor.modelGroup.traverse((node) => {
      if ((node as THREE.Mesh).isMesh) {
        const mesh = node as THREE.Mesh;
        if (mesh.userData.isOutline) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            standardMats.push(m as THREE.MeshStandardMaterial);
          }
        }
      }
    });
    expect(standardMats.length).toBeGreaterThan(0);
    const originalColors = standardMats.map((m) => m.color.getHex());

    actor.setLockedFrost(true);
    for (const mat of standardMats) {
      expect(mat.roughness).toBeCloseTo(0.88, 5);
    }

    actor.setLockedFrost(false);
    standardMats.forEach((mat, idx) => {
      expect(mat.color.getHex()).toBe(originalColors[idx]);
    });

    // Repeated toggles and disposal must not throw and must detach from scene
    expect(() => actor.setLockedFrost(false)).not.toThrow();
    expect(() => actor.dispose()).not.toThrow();
    expect(scene.children).not.toContain(actor.root);

    // Disposing multiple procedural paws must also remain safe
    const pawA = spawnProceduralActor3D('paw_sun');
    const pawB = spawnProceduralActor3D('paw_sun');
    expect(() => {
      pawA.dispose();
      pawB.dispose();
    }).not.toThrow();

    // SpringValue converges toward target without NaN
    const spring = new SpringValue(0);
    spring.target = 1;
    for (let i = 0; i < 60; i++) {
      const pos = spring.step(0.016);
      expect(Number.isFinite(pos)).toBe(true);
    }
    expect(spring.position).toBeGreaterThan(0.9);
  });
});

describe('Cozy Materials & SharedSecondaryStage3D', () => {
  const stagesToDispose: SharedSecondaryStage3D[] = [];

  afterEach(() => {
    while (stagesToDispose.length > 0) {
      stagesToDispose.pop()?.dispose();
    }
  });

  it('clamps bright colors <= 0.88 while leaving dark colors intact', () => {
    const clampedWhite = clampCozyColor('#ffffff', 0.88);
    expect(clampedWhite.r).toBeLessThanOrEqual(0.88 + 1e-6);
    expect(clampedWhite.g).toBeLessThanOrEqual(0.88 + 1e-6);
    expect(clampedWhite.b).toBeLessThanOrEqual(0.88 + 1e-6);
    expect(Math.max(clampedWhite.r, clampedWhite.g, clampedWhite.b)).toBeCloseTo(0.88, 5);

    const clampedRed = clampCozyColor(new THREE.Color(1.0, 0.2, 0.1), 0.88);
    expect(clampedRed.r).toBeCloseTo(0.88, 5);
    expect(clampedRed.g).toBeLessThanOrEqual(0.88 + 1e-6);

    const dark = new THREE.Color('#4a2818');
    const unclipped = clampCozyColor(dark, 0.88);
    expect(unclipped.getHex()).toBe(dark.getHex());

    const clay = createCozyClayMaterial({ color: '#ffffff' });
    const wood = createCozyWoodMaterial({ color: '#ffffff' });
    const plush = createCozyPlushMaterial({ color: '#ffffff' });
    const metal = createCozyMetalMaterial({ color: '#ffffff' });
    for (const mat of [clay, wood, plush, metal]) {
      expect(Math.max(mat.color.r, mat.color.g, mat.color.b)).toBeLessThanOrEqual(0.88 + 1e-6);
      mat.dispose();
    }

    const disc = createContactShadowDisc(0.4);
    expect(disc.position.y).toBeCloseTo(0.003, 6);
    expect((disc.material as THREE.MeshBasicMaterial).depthWrite).toBe(false);
    disc.geometry.dispose();
    (disc.material as THREE.Material).dispose();

    const scene = new THREE.Scene();
    const rig = createCozyLightRig(scene);
    expect(scene.children).toContain(rig.group);
    rig.dispose();
    expect(scene.children).not.toContain(rig.group);
  });

  it('supports lazy initialization, getMetrics(), and pause/mode transitions in Node without WebGL', () => {
    const stage = new SharedSecondaryStage3D();
    stagesToDispose.push(stage);

    expect(stage.getRenderer()).toBeNull();
    expect(stage.getEnvTexture()).toBeNull();
    expect(stage.getActiveMode()).toBeNull();
    expect(stage.getMetrics()).toEqual({
      width: 0,
      height: 0,
      drawCalls: 0,
      triangles: 0,
      activeMode: null,
      isPaused: true,
      contextLost: false,
      hasRenderer: false,
    });

    const mockScene = new THREE.Scene();
    const mockCamera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    let detachCalls = 0;
    const controller: SecondaryStageController = {
      getScene: () => mockScene,
      getCamera: () => mockCamera,
      onDetach: () => {
        detachCalls += 1;
      },
    };

    stage.registerController('home', controller);
    expect(stage.getMetrics().hasRenderer).toBe(false);

    stage.setPaused(false);
    expect(stage.getMetrics().isPaused).toBe(false);
    stage.setPaused(true);
    expect(stage.getMetrics().isPaused).toBe(true);

    stage.stepAndRender(0.016);
    stage.unregisterController('home');
    stage.deactivate();
    expect(stage.getActiveMode()).toBeNull();
    expect(stage.getMetrics().isPaused).toBe(true);
    expect(detachCalls).toBe(0);

    const singleton = getSharedSecondaryStage();
    expect(singleton).toBeInstanceOf(SharedSecondaryStage3D);
    expect(singleton.getMetrics().hasRenderer).toBe(false);
  });
});

describe('Attic Bench, Plush Cushions & 27-Cat Full Power-Cast Upgrades', () => {
  it('createAtticBenchAndBackdrop() stays strictly above the 8x8 tray (y > 4.18) and disposes cleanly', () => {
    const scene = new THREE.Scene();
    const bench = createAtticBenchAndBackdrop();
    scene.add(bench.group);

    expect(bench.benchTopY).toBeCloseTo(ATTIC_BENCH_TOP_Y, 5);
    bench.group.updateMatrixWorld(true);

    let meshCount = 0;
    const trackedGeos = new Set<THREE.BufferGeometry>();
    const trackedMats = new Set<THREE.Material>();
    let disposedGeos = 0;
    let disposedMats = 0;

    bench.group.traverse((node) => {
      if (!(node as THREE.Mesh).isMesh) return;
      const mesh = node as THREE.Mesh;
      meshCount += 1;

      const box = new THREE.Box3().setFromObject(mesh);
      expect(box.min.y, `${mesh.name || 'bench mesh'} min.y`).toBeGreaterThan(BOARD_TRAY_TOP_Y);
      expect(mesh.castShadow).toBe(false);
      expect(mesh.receiveShadow).toBe(false);

      if (!trackedGeos.has(mesh.geometry)) {
        trackedGeos.add(mesh.geometry);
        mesh.geometry.addEventListener('dispose', () => {
          disposedGeos += 1;
        });
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m && !trackedMats.has(m)) {
          trackedMats.add(m);
          m.addEventListener('dispose', () => {
            disposedMats += 1;
          });
        }
      }
    });

    expect(meshCount).toBeGreaterThan(8);
    expect(trackedGeos.size).toBeGreaterThan(0);
    expect(trackedMats.size).toBeGreaterThan(0);

    bench.dispose();
    expect(scene.children).not.toContain(bench.group);
    expect(disposedGeos).toBe(trackedGeos.size);
    expect(disposedMats).toBe(trackedMats.size);
  });

  it('createPlushCushion() seats cleanly at [0, CUSHION_TOP_Y] on the bench and disposes cleanly', () => {
    const scene = new THREE.Scene();
    const cushion = createPlushCushion(0xc93848);
    cushion.group.position.set(0, ATTIC_BENCH_TOP_Y, -0.32);
    scene.add(cushion.group);

    expect(cushion.topY).toBeCloseTo(CUSHION_TOP_Y, 5);
    cushion.group.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(cushion.group);
    expect(box.min.y).toBeGreaterThanOrEqual(ATTIC_BENCH_TOP_Y - 0.01);
    expect(box.min.y).toBeGreaterThan(BOARD_TRAY_TOP_Y);
    expect(box.max.y).toBeCloseTo(ATTIC_BENCH_TOP_Y + CUSHION_TOP_Y, 2);

    let disposedGeos = 0;
    const uniqueGeos = new Set<THREE.BufferGeometry>();
    cushion.group.traverse((node) => {
      if ((node as THREE.Mesh).isMesh) {
        const geo = (node as THREE.Mesh).geometry;
        if (!uniqueGeos.has(geo)) {
          uniqueGeos.add(geo);
          geo.addEventListener('dispose', () => {
            disposedGeos += 1;
          });
        }
      }
    });
    expect(uniqueGeos.size).toBeGreaterThan(0);

    cushion.dispose();
    expect(scene.children).not.toContain(cushion.group);
    expect(disposedGeos).toBe(uniqueGeos.size);
  });

  it('buildProceduralCat(id, { variant: "full" }) includes all 5 base clips + 5 cast_* clips, DoubleSide cloak on cat_tabby, and rosette/gradient markings', () => {
    const expectedBaseClips = ['idle', 'happy', 'pet', 'skill', 'sleep'];
    const expectedCastClips = [
      'cast_sweep',
      'cast_pounce',
      'cast_channel',
      'cast_swirl',
      'cast_bless',
    ];

    for (const cat of CAT_CATALOG) {
      const built = buildProceduralCat(cat.id, { variant: 'full' });
      const clipNames = built.clips.map((c) => c.name);
      for (const baseClip of expectedBaseClips) {
        expect(clipNames, `${cat.id} missing base clip ${baseClip}`).toContain(baseClip);
      }
      for (const castClip of expectedCastClips) {
        expect(clipNames, `${cat.id} missing cast clip ${castClip}`).toContain(castClip);
      }
      expect(built.clips).toHaveLength(10);
      assertNoNaNTransforms(built.group);
    }

    // cat_tabby royal cloak uses DoubleSide
    const tabby = buildProceduralCat('cat_tabby', { variant: 'full' });
    const cloakMesh = tabby.group.getObjectByName('marmalade_royal_cape') as
      | THREE.Mesh
      | undefined;
    expect(cloakMesh).toBeDefined();
    expect((cloakMesh!.material as THREE.Material).side).toBe(THREE.DoubleSide);

    // rosette & gradient markings generate additional torso/head marking meshes vs solid coat
    const solidTorsoCount =
      buildProceduralCat('cat_pepper', { variant: 'full' }).group.getObjectByName(
        'cat_torso',
      )?.children.length ?? 0;
    const solidHeadCount =
      buildProceduralCat('cat_pepper', { variant: 'full' }).group.getObjectByName(
        'cat_head_pivot',
      )?.children.length ?? 0;

    for (const rosetteId of ['cat_plum', 'cat_bamboo']) {
      const rosette = buildProceduralCat(rosetteId, { variant: 'full' });
      const torsoCount = rosette.group.getObjectByName('cat_torso')?.children.length ?? 0;
      const headCount = rosette.group.getObjectByName('cat_head_pivot')?.children.length ?? 0;
      expect(torsoCount, `${rosetteId} torso rosette markings`).toBeGreaterThan(solidTorsoCount);
      expect(headCount, `${rosetteId} head rosette markings`).toBeGreaterThan(solidHeadCount);
    }

    for (const gradientId of ['cat_sage', 'cat_aurora']) {
      const grad = buildProceduralCat(gradientId, { variant: 'full' });
      const torsoCount = grad.group.getObjectByName('cat_torso')?.children.length ?? 0;
      const headCount = grad.group.getObjectByName('cat_head_pivot')?.children.length ?? 0;
      expect(torsoCount, `${gradientId} torso gradient markings`).toBeGreaterThan(
        solidTorsoCount,
      );
      expect(headCount, `${gradientId} head gradient markings`).toBeGreaterThan(solidHeadCount);
    }
  });
});

describe('3D Biome Map, Integrated Cat Home Wall-Reveal & Upgraded Textures (Milestone 4)', () => {
  it('builds 6 biomes, 60 level nodes, 6 boss pedestals, and interactive home hitbox in biomeWorldProps', () => {
    const world = buildBiomeWorldMap();
    expect(BIOME_WORLD_SPECS).toHaveLength(6);
    expect(world.biomeGroups).toHaveLength(6);
    expect(world.levelNodes).toHaveLength(60);
    expect(world.bossPedestals).toHaveLength(6);
    expect(world.homeHitbox.userData.mapHomeEnter).toBe(true);

    const seenLevelIds = new Set<number>();
    for (const node of world.levelNodes) {
      expect(node.hitbox.userData.mapNodeLevelId).toBe(node.levelId);
      seenLevelIds.add(node.levelId);
    }
    expect(seenLevelIds.size).toBe(60);
    for (let id = 1; id <= 60; id++) {
      expect(seenLevelIds.has(id)).toBe(true);
    }

    const seenBiomes = new Set<number>();
    for (const boss of world.bossPedestals) {
      expect(boss.hitbox.userData.mapBossBiome).toBe(boss.biomeIndex);
      seenBiomes.add(boss.biomeIndex);
    }
    expect(seenBiomes).toEqual(new Set([1, 2, 3, 4, 5, 6]));

    world.syncState({
      highestUnlockedLevel: 12,
      levelStars: { 1: 3, 2: 2, 10: 1 },
      biomeBossCleared: { 1: true },
    });
    expect(world.levelNodes[0].starMats[2].emissiveIntensity).toBeGreaterThan(0);
    expect(world.levelNodes[11].ringMat.emissiveIntensity).toBeGreaterThan(0.5);
    expect(world.levelNodes[40].discMat.emissiveIntensity).toBe(0);

    world.update(0.016, 1.25);
    assertNoNaNTransforms(world.group);
    world.dispose();
  });

  it('computes exteriorOpacity and blurStrength curves and drives CatHomeScene3D zoom transitions', () => {
    expect(computeExteriorOpacity(0.0)).toBe(1);
    expect(computeExteriorOpacity(0.45)).toBe(1);
    expect(computeExteriorOpacity(0.65)).toBeGreaterThan(0);
    expect(computeExteriorOpacity(0.65)).toBeLessThan(1);
    expect(computeExteriorOpacity(0.85)).toBe(0);
    expect(computeExteriorOpacity(1.0)).toBe(0);

    expect(computeEdgeBlurStrength(1.0)).toBe(0);
    expect(computeEdgeBlurStrength(0.92)).toBe(0);
    expect(computeEdgeBlurStrength(0.55)).toBeCloseTo(0.85, 4);
    expect(computeEdgeBlurStrength(0.0)).toBeGreaterThan(0);

    const homeScene = new CatHomeScene3D();
    try {
      // Default indoor zoom = 1.0
      const initial = homeScene.getMetrics();
      expect(initial.cameraZoom).toBe(1);
      expect(initial.exteriorOpacity).toBe(0);
      expect(initial.blurStrength).toBe(0);
      expect(initial.roomId).toBe('home_sunny_attic');
      expect(initial.meshCount).toBeGreaterThan(0);
      expect(initial.slotActorCount).toBe(0);
      expect(initial.residentCatCount).toBe(0);
      expect(initial.activeHeartParticles).toBe(0);

      // Zoom out to 0.0 -> solid exterior shell & visible biome world map
      const zoomEvents: number[] = [];
      homeScene.onZoomChange = (z) => zoomEvents.push(z);
      homeScene.setCameraZoom(0.0);
      const mapMetrics = homeScene.getMetrics();
      expect(mapMetrics.cameraZoom).toBe(0);
      expect(mapMetrics.exteriorOpacity).toBe(1);
      expect(mapMetrics.blurStrength).toBeGreaterThan(0);
      expect(zoomEvents[0]).toBe(0);

      // Mid-zoom transition (0.6) -> partially dissolved wall reveal
      homeScene.setCameraZoom(0.6);
      const midMetrics = homeScene.getMetrics();
      expect(midMetrics.cameraZoom).toBeCloseTo(0.6, 5);
      expect(midMetrics.exteriorOpacity).toBeGreaterThan(0);
      expect(midMetrics.exteriorOpacity).toBeLessThan(1);
      expect(midMetrics.blurStrength).toBeGreaterThan(0.5);

      // Zoomed out slot/cat picking is guarded off
      expect(homeScene.pickSlotAtNdc(0, 0)).toBeNull();
      expect(homeScene.pickCatAtNdc(0, 0)).toBeNull();

      // Focus biome & pan map
      homeScene.focusBiome(3);
      expect(homeScene.getCameraZoom()).toBe(0);
      homeScene.panMapBy(1.5, -2.0);
      homeScene.syncMapState({
        highestUnlockedLevel: 21,
        levelStars: { 1: 3, 20: 2 },
        biomeBossCleared: { 1: true, 2: true },
      });

      // Map target raycast picks the Cat Home hitbox at center when focused on Home
      homeScene.onResize(390, 600, 2);
      homeScene.setCameraZoom(0.0);
      homeScene.focusHome();
      const picked = homeScene.pickMapTarget(0, 0);
      expect(picked).toEqual({ type: 'home' });

      // Focusing Biome 1 and projecting a level node + boss pedestal onto NDC picks them accurately
      homeScene.focusBiome(1);
      const biomeWorld = homeScene.getBiomeWorldData();
      const lvl1Pos = new THREE.Vector3();
      biomeWorld.levelNodes[0].hitbox.getWorldPosition(lvl1Pos);
      const lvl1Ndc = lvl1Pos.clone().project(homeScene.getCamera());
      expect(homeScene.pickMapTarget(lvl1Ndc.x, lvl1Ndc.y)).toEqual({
        type: 'level',
        levelId: 1,
      });

      const boss1Pos = new THREE.Vector3();
      biomeWorld.bossPedestals[0].hitbox.getWorldPosition(boss1Pos);
      const boss1Ndc = boss1Pos.clone().project(homeScene.getCamera());
      expect(homeScene.pickMapTarget(boss1Ndc.x, boss1Ndc.y)).toEqual({
        type: 'boss',
        biomeIndex: 1,
      });

      // Wheel zoom smoothly returns to 1.0
      homeScene.onWheelZoom(-1200);
      const backIn = homeScene.getMetrics();
      expect(backIn.cameraZoom).toBe(1);
      expect(backIn.exteriorOpacity).toBe(0);
      expect(backIn.blurStrength).toBe(0);

      // Map stage controller shares the exact same scene & camera
      const mapCtrl = homeScene.createMapStageController();
      expect(mapCtrl.getScene()).toBe(homeScene.getScene());
      expect(mapCtrl.getCamera()).toBe(homeScene.getCamera());

      homeScene.onUpdate(0.016, 0.5);
      assertNoNaNTransforms(homeScene.getScene());
    } finally {
      homeScene.dispose();
    }
  });

  it('generates fallback bump/roughness & exterior PBR textures safely in Node/Vitest', () => {
    const wood = createWoodPlankSurfaceMaps();
    const wall = createWallpaperSurfaceMaps();
    const rug = createBraidedRugSurfaceMaps();
    const cobble = createCobblestoneTextures();
    const grass = createGrassMossTextures();
    const roof = createRoofShingleTextures();
    const portrait = createFramedCatPortraitTexture();

    for (const tex of [
      wood.bumpMap,
      wood.roughnessMap,
      wall.bumpMap,
      wall.roughnessMap,
      rug.bumpMap,
      rug.roughnessMap,
      cobble.map,
      cobble.bumpMap,
      cobble.roughnessMap,
      grass.map,
      grass.bumpMap,
      grass.roughnessMap,
      roof.map,
      roof.bumpMap,
      roof.roughnessMap,
      portrait,
    ]) {
      expect(tex).toBeInstanceOf(THREE.Texture);
      tex.dispose();
    }
  });
});
