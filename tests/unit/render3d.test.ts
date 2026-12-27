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
  buildProceduralCat,
  clampCozyColor,
  createContactShadowDisc,
  createCozyClayMaterial,
  createCozyLightRig,
  createCozyMetalMaterial,
  createCozyPlushMaterial,
  createCozyWoodMaterial,
  crossFadeActorClip,
  getSharedSecondaryStage,
  SharedSecondaryStage3D,
  spawnActor3D,
  spawnProceduralActor3D,
  SpringValue,
  trySpawnActor3D,
  type AnimatedActor3D,
  type SecondaryStageController,
} from '../../src/render3d/index.ts';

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
    for (const v of [
      node.position.x,
      node.position.y,
      node.position.z,
      node.rotation.x,
      node.rotation.y,
      node.rotation.z,
      node.quaternion.x,
      node.quaternion.y,
      node.quaternion.z,
      node.quaternion.w,
      node.scale.x,
      node.scale.y,
      node.scale.z,
    ]) {
      expect(Number.isFinite(v)).toBe(true);
    }
    for (const elem of node.matrixWorld.elements) {
      expect(Number.isFinite(elem)).toBe(true);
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

  it('registers all 53 descriptors matching catalogs and 3D_ASSETS_ROADMAP.md', () => {
    const all = getAllModelDescriptors();
    expect(all).toHaveLength(53);

    expect(listModelsByCategory('cat')).toHaveLength(27);
    expect(listModelsByCategory('paw')).toHaveLength(5);
    expect(listModelsByCategory('furniture')).toHaveLength(6);
    expect(listModelsByCategory('scratcher')).toHaveLength(4);
    expect(listModelsByCategory('toy')).toHaveLength(5);
    expect(listModelsByCategory('home')).toHaveLength(4);
    expect(listModelsByCategory('gacha_capsule')).toHaveLength(1);
    expect(listModelsByCategory('gacha_machine')).toHaveLength(1);

    for (const cat of CAT_CATALOG) {
      const desc = getModelDescriptor(cat.id);
      expect(desc).not.toBeNull();
      expect(desc?.category).toBe('cat');
      expect(desc?.glbUrl).toBe(`./models/cats/${cat.id}.glb`);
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
      status: 'planned',
      targetHeightUnits: 0.65,
      expectedClips: ['drop', 'wobble', 'open'],
    });

    const machine = getModelDescriptor('gacha_machine');
    expect(machine).toEqual({
      id: 'gacha_machine',
      category: 'gacha_machine',
      glbUrl: './models/gacha/gacha_machine.glb',
      status: 'planned',
      targetHeightUnits: 2.6,
      expectedClips: ['idle', 'crank', 'dispense'],
    });
  });

  it('reports placeholder status and clip names accurately', () => {
    for (const desc of getAllModelDescriptors()) {
      expect(hasReady3DModel(desc.id)).toBe(false);
      expect(isUsingPlaceholder3D(desc.id)).toBe(true);
      expect(getModelClipNames(desc.id)).toEqual(desc.expectedClips);
    }

    expect(getModelDescriptor('nonexistent_asset')).toBeNull();
    expect(hasReady3DModel('nonexistent_asset')).toBe(false);
    expect(isUsingPlaceholder3D('nonexistent_asset')).toBe(true);
    expect(getModelClipNames('nonexistent_asset')).toEqual([]);
  });

  it('flips ready/placeholder flags via registerGlbModel and trySpawnActor3D respects status', async () => {
    const targetId = 'cat_tabby';
    const original = getModelDescriptor(targetId)!;
    savedDescriptors.set(targetId, { ...original });

    expect(await trySpawnActor3D(targetId)).toBeNull();

    registerGlbModel(targetId, './models/custom.glb');
    expect(hasReady3DModel(targetId)).toBe(true);
    expect(isUsingPlaceholder3D(targetId)).toBe(false);
    expect(getModelDescriptor(targetId)?.glbUrl).toBe('./models/custom.glb');
  });
});

describe('Procedural actor spawning, grounding, animations & disposal', () => {
  const spawnedActors: AnimatedActor3D[] = [];

  afterEach(() => {
    while (spawnedActors.length > 0) {
      spawnedActors.pop()?.dispose();
    }
  });

  it('spawns all 53 registered IDs, preserves non-zero position.y, grounds flush at 0, and normalizes height', async () => {
    const allDescriptors = getAllModelDescriptors();
    const spawnPosition = new THREE.Vector3(1.5, 4.1, -0.22);

    for (const desc of allDescriptors) {
      const actor = await spawnActor3D(desc.id, spawnPosition);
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
  });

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

      const peekActor = await spawnActor3D(cat.id, rimPosition, {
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
