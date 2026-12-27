import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getModelDescriptor, hasReady3DModel } from '../assets/modelRegistry.ts';

/**
 * 3D-Ready Actor Loader (`src/render3d/catActor3D.ts`)
 * ----------------------------------------------------
 * Provides a clean, zero-deprecation Three.js GLTF/GLB loader using
 * `SkeletonUtils.clone` (preserving independent skeletal rigs per spawned cat)
 * and automatic `y = 0` grounding so future 3D cats, furnishings, scratchers,
 * toys, and gacha capsules drop right into the Cat Home, Play cushions, and
 * Gacha machine. Falls back gracefully when a model is still `status: 'planned'`.
 */

export interface AnimatedActor3D {
  id: string;
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  activeAction: THREE.AnimationAction | null;
  dispose: () => void;
}

interface CachedGltfEntry {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

const loader = new GLTFLoader();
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
        // Missing/unreachable GLB falls back cleanly to illustrated 2D sprite
        resolve(null);
      },
    );
  });

  gltfCache.set(url, task);
  return task;
}

/**
 * Attempts to spawn a grounded, rigged 3D actor for any registered ID
 * (`cat_*`, `furn_*`, `scratch_*`, `toy_*`, `home_*`, `gacha_capsule`).
 * Returns `null` if no ready GLB model is registered yet.
 */
export async function trySpawnActor3D(
  id: string,
  position: THREE.Vector3 = new THREE.Vector3(),
): Promise<AnimatedActor3D | null> {
  if (!hasReady3DModel(id)) return null;
  const descriptor = getModelDescriptor(id);
  if (!descriptor) return null;

  const loaded = await loadGltfCached(descriptor.glbUrl);
  if (!loaded) return null;

  const root = SkeletonUtils.clone(loaded.scene);
  root.position.copy(position);

  // Normalize height to registry target scale and sit flush on y = 0
  root.updateMatrixWorld(true);
  const initialBox = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  initialBox.getSize(size);
  if (size.y > 1e-4 && descriptor.targetHeightUnits > 0) {
    const scaleFactor = descriptor.targetHeightUnits / size.y;
    root.scale.multiplyScalar(scaleFactor);
    root.updateMatrixWorld(true);
  }
  const groundedBox = new THREE.Box3().setFromObject(root);
  if (Number.isFinite(groundedBox.min.y)) {
    root.position.y -= groundedBox.min.y;
  }

  root.traverse((node) => {
    if ((node as THREE.Mesh).isMesh) {
      const mesh = node as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });

  const mixer = new THREE.AnimationMixer(root);
  const actions = new Map<string, THREE.AnimationAction>();
  for (const clip of loaded.animations) {
    actions.set(clip.name.toLowerCase(), mixer.clipAction(clip));
  }

  const actor: AnimatedActor3D = {
    id,
    root,
    mixer,
    actions,
    activeAction: null,
    dispose: () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      root.traverse((node) => {
        if ((node as THREE.Mesh).isMesh) {
          const mesh = node as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
        }
      });
    },
  };

  crossFadeActorClip(actor, 'idle', 0);
  return actor;
}

export function crossFadeActorClip(
  actor: AnimatedActor3D,
  clipName: string,
  durationSec = 0.2,
): void {
  const next = actor.actions.get(clipName.toLowerCase());
  if (!next || actor.activeAction === next) return;
  next.reset().fadeIn(durationSec).play();
  if (actor.activeAction) {
    actor.activeAction.fadeOut(durationSec);
  }
  actor.activeAction = next;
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
