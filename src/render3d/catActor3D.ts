import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getModelDescriptor, hasReady3DModel } from '../assets/modelRegistry.ts';
import { createContactShadowDisc } from './cozyMaterials.ts';
import { buildProceduralCat } from './proceduralCats.ts';
import { buildProceduralPaw } from './proceduralPaws.ts';
import { buildProceduralProp } from './proceduralProps.ts';

/**
 * 3D-Ready Actor Loader & Procedural Hot-Swap Adapter (`src/render3d/catActor3D.ts`)
 * -----------------------------------------------------------------------------------
 * Resolves any registered asset ID (`cat_*`, `paw_*`, `furn_*`, `scratch_*`, `toy_*`,
 * `home_*`, `gacha_capsule`, `gacha_machine`) through `modelRegistry.ts`.
 * When `status === 'ready'`, loads the `.glb` via `GLTFLoader` + `SkeletonUtils.clone`;
 * otherwise spawns a stylized, animated procedural 3D placeholder with matching
 * `targetHeightUnits`, local `(0, 0, 0)` bottom-center grounding, and real
 * `THREE.AnimationClip`s on `mixer`.
 */

export interface SpawnActorOptions {
  variant?: 'full' | 'peek';
  targetHeightUnits?: number;
  contactShadow?: boolean;
  outline?: boolean;
  initialClip?: string;
  lockedFrost?: boolean;
}

export interface AnimatedActor3D {
  id: string;
  source: 'glb' | 'procedural';
  root: THREE.Object3D;
  modelGroup: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  activeAction: THREE.AnimationAction | null;
  playClip: (clipName: string, durationSec?: number, loopOnce?: boolean) => void;
  update: (dtSec: number) => void;
  setLockedFrost: (locked: boolean) => void;
  setTint?: (hexColor: string, intensity?: number) => void;
  dispose: () => void;
}

interface CachedGltfEntry {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

interface SavedMaterialAppearance {
  color: THREE.Color;
  emissive: THREE.Color;
  emissiveIntensity: number;
  roughness: number;
  opacity: number;
  transparent: boolean;
}

const loader = new GLTFLoader();
const CLIP_ALIASES: Record<string, readonly string[]> = {
  idle: ['idle', 'sit', 'tail_wag'],
  happy: ['happy', 'dance', 'wave', 'tail_wag', 'jump', 'idle'],
  pet: ['pet', 'tail_wag', 'wave', 'jump', 'idle'],
  skill: ['skill', 'cast_spell', 'attack', 'heavy_attack', 'roar', 'jump', 'wave', 'idle'],
  sleep: ['sleep', 'sit', 'crouch', 'idle'],
  cast_sweep: ['cast_sweep', 'attack', 'cast_spell', 'heavy_attack', 'wave', 'idle'],
  cast_pounce: ['cast_pounce', 'jump', 'attack', 'heavy_attack', 'cast_spell', 'idle'],
  cast_channel: ['cast_channel', 'cast_spell', 'roar', 'float_spin', 'wave', 'idle'],
  cast_swirl: ['cast_swirl', 'float_spin', 'dance', 'cast_spell', 'wave', 'idle'],
  cast_bless: ['cast_bless', 'cast_spell', 'wave', 'dance', 'idle'],
  interact: ['interact', 'float_spin', 'jump', 'idle'],
  roll: ['roll', 'dodge_roll', 'float_spin', 'interact', 'idle'],
  sway: ['sway', 'wave', 'idle'],
  wiggle: ['wiggle', 'tail_wag', 'interact', 'idle'],
  squish: ['squish', 'crouch', 'jump', 'idle'],
  pulse: ['pulse', 'float_spin', 'interact', 'idle'],
  drop: ['drop', 'jump', 'idle'],
  wobble: ['wobble', 'dodge_roll', 'hit', 'interact', 'idle'],
  open: ['open', 'interact', 'jump', 'idle'],
  crank: ['crank', 'interact', 'attack', 'idle'],
  dispense: ['dispense', 'interact', 'jump', 'idle'],
  squish_paw: ['squish', 'crouch', 'idle'],
  flip: ['flip', 'float_spin', 'dodge_roll', 'idle'],
};

function resolveClipAction(
  actions: Map<string, THREE.AnimationAction>,
  clipName: string,
): THREE.AnimationAction | undefined {
  const key = clipName.toLowerCase();
  const direct = actions.get(key);
  if (direct) return direct;
  const aliases = CLIP_ALIASES[key];
  if (aliases) {
    for (const alias of aliases) {
      const match = actions.get(alias);
      if (match) return match;
    }
  }
  return actions.get('idle') ?? actions.values().next().value;
}
const gltfCache = new Map<string, Promise<CachedGltfEntry | null>>();

function loadGltfCached(url: string): Promise<CachedGltfEntry | null> {
  const existing = gltfCache.get(url);
  if (existing) return existing;

  const task = new Promise<CachedGltfEntry | null>((resolve) => {
    loader.load(
      url,
      (gltf) => {
        resolve({ scene: gltf.scene, animations: gltf.animations ?? [] });
      },
      undefined,
      () => {
        resolve(null);
      },
    );
  });

  gltfCache.set(url, task);
  return task;
}

/**
 * Normalizes `modelGroup` height to `targetHeightUnits` and aligns bottom-center
 * to `(0, 0, 0)` in `modelGroup` local space, then places the outer `root`
 * anchor at `position` so non-zero `position.y` offsets are always preserved.
 */
function groundAndNormalizeModel(
  modelGroup: THREE.Group,
  targetHeightUnits: number,
): void {
  modelGroup.position.set(0, 0, 0);
  modelGroup.scale.set(1, 1, 1);
  modelGroup.updateMatrixWorld(true);

  const initialBox = new THREE.Box3().setFromObject(modelGroup);
  const size = new THREE.Vector3();
  initialBox.getSize(size);

  if (size.y > 1e-4 && targetHeightUnits > 0) {
    const scaleFactor = targetHeightUnits / size.y;
    modelGroup.scale.multiplyScalar(scaleFactor);
    modelGroup.updateMatrixWorld(true);
  }

  const groundedBox = new THREE.Box3().setFromObject(modelGroup);
  const center = new THREE.Vector3();
  groundedBox.getCenter(center);

  if (Number.isFinite(center.x)) {
    modelGroup.position.x -= center.x;
  }
  if (Number.isFinite(center.z)) {
    modelGroup.position.z -= center.z;
  }
  if (Number.isFinite(groundedBox.min.y)) {
    modelGroup.position.y -= groundedBox.min.y;
  }
  modelGroup.updateMatrixWorld(true);
}

function defaultContactShadowRadius(id: string): number | null {
  if (id.startsWith('home_') || id.startsWith('paw_')) {
    return null;
  }
  if (id === 'gacha_machine') return 0.85;
  if (id === 'gacha_capsule') return 0.34;
  if (id.startsWith('toy_')) return 0.28;
  if (id.startsWith('furn_') || id.startsWith('scratch_')) return 0.56;
  return 0.38;
}

function createActorInstance(params: {
  id: string;
  source: 'glb' | 'procedural';
  root: THREE.Group;
  modelGroup: THREE.Group;
  clips: THREE.AnimationClip[];
  ownsResources: boolean;
  ownsGeometry?: boolean;
  ownsMaterials?: boolean;
  shadowDisc: THREE.Mesh | null;
  tintableMaterials?: THREE.MeshStandardMaterial[];
  initialClip?: string;
  lockedFrost?: boolean;
}): AnimatedActor3D {
  const {
    id,
    source,
    root,
    modelGroup,
    clips,
    ownsResources,
    ownsGeometry = ownsResources,
    ownsMaterials = ownsResources,
    shadowDisc,
    tintableMaterials,
    initialClip,
    lockedFrost,
  } = params;

  const mixer = new THREE.AnimationMixer(modelGroup);
  const actions = new Map<string, THREE.AnimationAction>();
  for (const clip of clips) {
    actions.set(clip.name.toLowerCase(), mixer.clipAction(clip));
  }

  const savedAppearance = new Map<THREE.MeshStandardMaterial, SavedMaterialAppearance>();
  let isFrosted = false;

  const collectStandardMaterials = (): THREE.MeshStandardMaterial[] => {
    const mats = new Set<THREE.MeshStandardMaterial>();
    modelGroup.traverse((node) => {
      if (!(node as THREE.Mesh).isMesh) return;
      const mesh = node as THREE.Mesh;
      if (mesh.userData.isOutline) return;
      const matList = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of matList) {
        if (m && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
          mats.add(m as THREE.MeshStandardMaterial);
        }
      }
    });
    return Array.from(mats);
  };

  const actor: AnimatedActor3D = {
    id,
    source,
    root,
    modelGroup,
    mixer,
    actions,
    activeAction: null,

    playClip: (clipName: string, durationSec = 0.2, loopOnce = false) => {
      const next = resolveClipAction(actions, clipName);
      if (!next) return;

      next.setLoop(loopOnce ? THREE.LoopOnce : THREE.LoopRepeat, loopOnce ? 1 : Infinity);
      next.clampWhenFinished = loopOnce;

      if (actor.activeAction === next) {
        if (loopOnce) {
          next.reset().play();
        }
        return;
      }

      next.reset().fadeIn(Math.max(0, durationSec)).play();
      if (actor.activeAction) {
        actor.activeAction.fadeOut(Math.max(0, durationSec));
      }
      actor.activeAction = next;
    },

    update: (dtSec: number) => {
      const safeDt = Math.min(Math.max(dtSec, 0), 0.1);
      if (safeDt > 0) {
        mixer.update(safeDt);
      }
    },

    setLockedFrost: (locked: boolean) => {
      if (locked === isFrosted) return;
      isFrosted = locked;
      const mats = collectStandardMaterials();
      if (locked) {
        for (const mat of mats) {
          if (!savedAppearance.has(mat)) {
            savedAppearance.set(mat, {
              color: mat.color.clone(),
              emissive: mat.emissive.clone(),
              emissiveIntensity: mat.emissiveIntensity,
              roughness: mat.roughness,
              opacity: mat.opacity,
              transparent: mat.transparent,
            });
          }
          mat.color.set('#737b94');
          mat.emissive.set('#2c334a');
          mat.emissiveIntensity = 0.22;
          mat.roughness = 0.88;
        }
      } else {
        for (const [mat, prev] of savedAppearance.entries()) {
          mat.color.copy(prev.color);
          mat.emissive.copy(prev.emissive);
          mat.emissiveIntensity = prev.emissiveIntensity;
          mat.roughness = prev.roughness;
          mat.opacity = prev.opacity;
          mat.transparent = prev.transparent;
        }
      }
    },

    setTint: (hexColor: string, intensity = 0.35) => {
      const targets =
        tintableMaterials && tintableMaterials.length > 0
          ? tintableMaterials
          : collectStandardMaterials();
      const tintColor = new THREE.Color(hexColor);
      for (const mat of targets) {
        mat.color.lerp(tintColor, Math.min(Math.max(intensity, 0), 1));
        mat.emissive.copy(tintColor);
        mat.emissiveIntensity = Math.min(0.45, intensity * 0.65);
      }
    },

    dispose: () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(modelGroup);

      if (shadowDisc) {
        shadowDisc.geometry.dispose();
        if (Array.isArray(shadowDisc.material)) {
          shadowDisc.material.forEach((m) => m.dispose());
        } else {
          shadowDisc.material.dispose();
        }
      }

      if (ownsGeometry || ownsMaterials) {
        const disposedGeos = new Set<THREE.BufferGeometry>();
        const disposedMats = new Set<THREE.Material>();
        modelGroup.traverse((node) => {
          if (!(node as THREE.Mesh).isMesh) return;
          const mesh = node as THREE.Mesh;
          if (
            ownsGeometry &&
            !mesh.userData.sharedGeometry &&
            mesh.geometry &&
            !disposedGeos.has(mesh.geometry)
          ) {
            mesh.geometry.dispose();
            disposedGeos.add(mesh.geometry);
          }
          if (ownsMaterials) {
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const mat of mats) {
              if (mat && !disposedMats.has(mat)) {
                mat.dispose();
                disposedMats.add(mat);
              }
            }
          }
        });
      }

      root.removeFromParent();
    },
  };

  if (lockedFrost) {
    actor.setLockedFrost(true);
  }

  const defaultClip =
    initialClip ??
    (actions.has('idle') ? 'idle' : clips[0]?.name);
  if (defaultClip) {
    actor.playClip(defaultClip, 0, false);
  }

  return actor;
}

/**
 * Attempts to spawn a grounded, rigged GLB actor for any registered ID when
 * `hasReady3DModel(id)` is `true`. Returns `null` if still `planned` or load fails.
 * Preserves non-zero `position.y` and never disposes shared cached GLTF resources.
 */
export async function trySpawnActor3D(
  id: string,
  position: THREE.Vector3 = new THREE.Vector3(),
  options: SpawnActorOptions = {},
): Promise<AnimatedActor3D | null> {
  if (!hasReady3DModel(id)) return null;
  const descriptor = getModelDescriptor(id);
  if (!descriptor) return null;

  const loaded = await loadGltfCached(descriptor.glbUrl);
  if (!loaded) return null;

  const root = new THREE.Group();
  root.name = `actor_root_${id}`;
  root.position.copy(position);

  const modelGroup = new THREE.Group();
  modelGroup.name = `actor_model_${id}`;

  const clonedScene = SkeletonUtils.clone(loaded.scene);
  clonedScene.traverse((node) => {
    if ((node as THREE.Mesh).isMesh) {
      const mesh = node as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => (m ? m.clone() : m));
      } else if (mesh.material) {
        mesh.material = mesh.material.clone();
      }
    }
  });
  modelGroup.add(clonedScene);

  const targetHeight = options.targetHeightUnits ?? descriptor.targetHeightUnits;
  groundAndNormalizeModel(modelGroup, targetHeight);
  root.add(modelGroup);

  const shadowRadius =
    options.contactShadow === false ? null : defaultContactShadowRadius(id);
  const shadowDisc = shadowRadius ? createContactShadowDisc(shadowRadius) : null;
  if (shadowDisc) {
    root.add(shadowDisc);
  }

  return createActorInstance({
    id,
    source: 'glb',
    root,
    modelGroup,
    clips: loaded.animations,
    ownsResources: false,
    ownsGeometry: false,
    ownsMaterials: true,
    shadowDisc,
    initialClip: options.initialClip,
    lockedFrost: options.lockedFrost,
  });
}

/**
 * Synchronously spawns a stylized, animated procedural 3D placeholder actor
 * normalized to `descriptor.targetHeightUnits` with bottom-center `(0, 0, 0)`
 * in `modelGroup` local space and preserved `position` on outer `root`.
 */
export function spawnProceduralActor3D(
  id: string,
  position: THREE.Vector3 = new THREE.Vector3(),
  options: SpawnActorOptions = {},
): AnimatedActor3D {
  const descriptor = getModelDescriptor(id);
  const targetHeight =
    options.targetHeightUnits ?? descriptor?.targetHeightUnits ?? 1.0;

  const root = new THREE.Group();
  root.name = `actor_root_${id}`;
  root.position.copy(position);

  const modelGroup = new THREE.Group();
  modelGroup.name = `actor_model_${id}`;

  let clips: THREE.AnimationClip[] = [];
  let ownsResources = true;
  let tintableMaterials: THREE.MeshStandardMaterial[] | undefined;

  if (descriptor?.category === 'cat' || id.startsWith('cat_')) {
    const built = buildProceduralCat(id, {
      variant: options.variant,
      outline: options.outline,
    });
    modelGroup.add(built.group);
    clips = built.clips;
    tintableMaterials = built.tintableMaterials;
  } else if (descriptor?.category === 'paw' || id.startsWith('paw_')) {
    const built = buildProceduralPaw(id);
    modelGroup.add(built.group);
    clips = built.clips;
    ownsResources = built.ownsResources;
  } else {
    const built = buildProceduralProp(id);
    modelGroup.add(built.group);
    clips = built.clips;
    tintableMaterials = built.tintableMaterials;
  }

  groundAndNormalizeModel(modelGroup, targetHeight);
  root.add(modelGroup);

  const shadowRadius =
    options.contactShadow === false || options.variant === 'peek'
      ? null
      : defaultContactShadowRadius(id);
  const shadowDisc = shadowRadius ? createContactShadowDisc(shadowRadius) : null;
  if (shadowDisc) {
    root.add(shadowDisc);
  }

  return createActorInstance({
    id,
    source: 'procedural',
    root,
    modelGroup,
    clips,
    ownsResources,
    shadowDisc,
    tintableMaterials,
    initialClip: options.initialClip,
    lockedFrost: options.lockedFrost,
  });
}

/**
 * Unified 3D actor spawner: tries `trySpawnActor3D` when `hasReady3DModel(id)`
 * is `true`, otherwise (or on GLB load failure) returns the procedural 3D actor.
 */
export async function loadStandaloneGlb(
  url: string,
  targetHeightUnits: number,
  position: THREE.Vector3 = new THREE.Vector3(),
): Promise<THREE.Group | null> {
  const loaded = await loadGltfCached(url);
  if (!loaded) return null;
  const wrapper = new THREE.Group();
  wrapper.position.copy(position);
  const modelGroup = new THREE.Group();
  const cloned = SkeletonUtils.clone(loaded.scene);
  cloned.traverse((node) => {
    if ((node as THREE.Mesh).isMesh) {
      const m = node as THREE.Mesh;
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  modelGroup.add(cloned);
  groundAndNormalizeModel(modelGroup, targetHeightUnits);
  wrapper.add(modelGroup);
  return wrapper;
}

export async function spawnActor3D(
  id: string,
  position: THREE.Vector3 = new THREE.Vector3(),
  options: SpawnActorOptions = {},
): Promise<AnimatedActor3D> {
  if (hasReady3DModel(id)) {
    const glbActor = await trySpawnActor3D(id, position, options);
    if (glbActor) return glbActor;
  }
  return spawnProceduralActor3D(id, position, options);
}

export function crossFadeActorClip(
  actor: AnimatedActor3D,
  clipName: string,
  durationSec = 0.2,
): void {
  actor.playClip(clipName, durationSec, false);
}

/**
 * Analytical damped spring solver for tactile 3D/UI motion (`stiffness = 280`, `damping = 18`).
 */
export class SpringValue {
  public position: number;
  public velocity = 0;
  public target: number;

  constructor(
    initial = 0,
    public readonly stiffness = 280,
    public readonly damping = 18,
    public readonly mass = 1.0,
  ) {
    this.position = initial;
    this.target = initial;
  }

  public step(dt: number): number {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    const force = -this.stiffness * (this.position - this.target);
    const dampingForce = -this.damping * this.velocity;
    const accel = (force + dampingForce) / this.mass;
    this.velocity += accel * safeDt;
    this.position += this.velocity * safeDt;
    return this.position;
  }
}
