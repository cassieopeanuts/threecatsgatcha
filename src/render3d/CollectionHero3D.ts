import * as THREE from 'three';
import { hasReady3DModel } from '../assets/modelRegistry.ts';
import type { Rarity, TileKind } from '../core/types.ts';
import {
  type AnimatedActor3D,
  spawnProceduralActor3D,
  SpringValue,
  trySpawnActor3D,
} from './catActor3D.ts';
import {
  type CozyLightRig,
  createCozyClayMaterial,
  createCozyLightRig,
  createCozyMetalMaterial,
  createCozyPlushMaterial,
  createCozyWoodMaterial,
} from './cozyMaterials.ts';
import { gyroTilt } from './gyroTilt.ts';
import type {
  SecondaryStageController,
  SharedSecondaryStage3D,
} from './stageManager.ts';

export interface CollectionHeroSyncState {
  catId: string;
  rarity: Rarity;
  element: TileKind;
  isOwned: boolean;
}

export interface CollectionHeroMetrics {
  width: number;
  height: number;
  drawCalls: number;
  triangles: number;
  meshCount: number;
  catId: string | null;
  element: TileKind;
  isOwned: boolean;
  orbitAngleRad: number;
  activeHeartSparkles: number;
}

interface AmbientSparkle {
  mesh: THREE.Mesh;
  angle: number;
  radius: number;
  baseY: number;
  speed: number;
  phase: number;
}

interface PetHeartParticle {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  active: boolean;
  elapsedSec: number;
  lifeSec: number;
  vel: THREE.Vector3;
}

const ELEMENT_CUSHION_HEX: Record<TileKind, string> = {
  sun: '#f2b866',
  mint: '#5bc79d',
  berry: '#e87fa0',
  sky: '#6eb0f0',
  plum: '#a980e8',
};

const RARITY_GLOW_HEX: Record<Rarity, string> = {
  common: '#6fd9ae',
  rare: '#6bb5ff',
  sr: '#b882ff',
  ssr: '#ffd24a',
};

const BACKDROP_TINT_HEX: Record<TileKind, string> = {
  sun: '#7ec8f2',
  mint: '#88dfc4',
  berry: '#ffb0ca',
  sky: '#76bfff',
  plum: '#b99ef5',
};

function createHeartShapeGeo(): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.045);
  shape.bezierCurveTo(0.045, -0.01, 0.078, 0.036, 0.044, 0.068);
  shape.bezierCurveTo(0.02, 0.088, 0.0, 0.064, 0, 0.042);
  shape.bezierCurveTo(0.0, 0.064, -0.02, 0.088, -0.044, 0.068);
  shape.bezierCurveTo(-0.078, 0.036, -0.045, -0.01, 0, -0.045);
  return new THREE.ShapeGeometry(shape, 8);
}

export class CollectionHero3D implements SecondaryStageController {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly baseCamPos = new THREE.Vector3(1.15, 1.85, 3.65);
  private readonly lookAtTarget = new THREE.Vector3(0, 0.74, 0);
  private readonly lightRig: CozyLightRig;

  private readonly turntableGroup = new THREE.Group();
  private readonly catAnchorGroup = new THREE.Group();
  private readonly fxGroup = new THREE.Group();

  private readonly cushionMat: THREE.MeshPhysicalMaterial;
  private readonly pipingMat: THREE.MeshStandardMaterial;
  private readonly glowRingMesh: THREE.Mesh;
  private readonly glowRingMat: THREE.MeshBasicMaterial;

  private readonly sparkleGeo: THREE.OctahedronGeometry;
  private readonly sparkleMat: THREE.MeshBasicMaterial;
  private readonly ambientSparkles: AmbientSparkle[] = [];

  private readonly heartGeo: THREE.ShapeGeometry;
  private readonly petHearts: PetHeartParticle[] = [];

  private readonly stageResources: Array<THREE.BufferGeometry | THREE.Material> = [];

  private currentCatId: string | null = null;
  private currentRarity: Rarity = 'common';
  private currentElement: TileKind = 'sun';
  private currentOwned = true;

  private heroActor: AnimatedActor3D | null = null;
  private spawnToken = 0;
  private clipReturnTimerSec = 0;

  private readonly orbitSpring = new SpringValue(0.16, 190, 20);
  private readonly petHopSpring = new SpringValue(0, 310, 16);
  private isDragging = false;
  private orbitReturnDelaySec = 0;
  private unbindPointerFn: (() => void) | null = null;

  private stageRef: SharedSecondaryStage3D | null = null;
  private width = 0;
  private height = 0;
  private disposed = false;

  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(BACKDROP_TINT_HEX.sun);

    this.camera = new THREE.PerspectiveCamera(34, 4 / 3, 0.1, 25);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.lookAtTarget);

    this.lightRig = createCozyLightRig(this.scene, {
      keyColor: '#fff3de',
      keyIntensity: 2.10,
      keyPosition: [4.2, 6.8, 4.8],
      hemiSkyColor: '#cfe9ff',
      hemiGroundColor: '#69422c',
      hemiIntensity: 0.68,
      rimColor: '#ffc2e0',
      rimIntensity: 0.60,
      rimPosition: [-3.8, 3.4, -3.8],
      environmentIntensity: 0.36,
      castShadow: true,
    });

    this.turntableGroup.name = 'collection-turntable';
    this.turntableGroup.rotation.y = 0.16;
    this.catAnchorGroup.name = 'collection-hero-cat-anchor';
    this.catAnchorGroup.position.set(0, 0.27, 0);
    this.fxGroup.name = 'collection-fx-group';

    this.scene.add(this.turntableGroup, this.fxGroup);
    this.turntableGroup.add(this.catAnchorGroup);

    // Carved-walnut floating 3/4 showcase pedestal island
    const walnutMat = createCozyWoodMaterial({ color: '#8f522d', roughness: 0.4 });
    const walnutLightMat = createCozyWoodMaterial({ color: '#c4834b', roughness: 0.42 });
    const goldMat = createCozyMetalMaterial({ color: '#e6b84c' });

    const plinthGeo = new THREE.CylinderGeometry(0.94, 1.06, 0.16, 32);
    const plinth = new THREE.Mesh(plinthGeo, walnutMat);
    plinth.position.y = 0.08;
    plinth.castShadow = true;
    plinth.receiveShadow = true;

    const collarGeo = new THREE.CylinderGeometry(0.84, 0.90, 0.07, 32);
    const collar = new THREE.Mesh(collarGeo, walnutLightMat);
    collar.position.y = 0.175;
    collar.castShadow = true;
    collar.receiveShadow = true;

    const goldRingGeo = new THREE.TorusGeometry(0.86, 0.024, 10, 36);
    const goldRing = new THREE.Mesh(goldRingGeo, goldMat);
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.y = 0.20;

    // Plush tufted velvet cushion
    this.cushionMat = createCozyPlushMaterial({
      color: ELEMENT_CUSHION_HEX.sun,
      roughness: 0.72,
      sheen: 0.65,
    });
    const cushionGeo = new THREE.SphereGeometry(0.76, 28, 16);
    const cushion = new THREE.Mesh(cushionGeo, this.cushionMat);
    cushion.scale.set(1, 0.24, 1);
    cushion.position.y = 0.22;
    cushion.castShadow = true;
    cushion.receiveShadow = true;

    this.pipingMat = createCozyClayMaterial({
      color: '#fff0d2',
      roughness: 0.42,
    });
    const pipingGeo = new THREE.TorusGeometry(0.74, 0.026, 10, 34);
    const piping = new THREE.Mesh(pipingGeo, this.pipingMat);
    piping.rotation.x = Math.PI / 2;
    piping.position.y = 0.21;

    // Corner gold studs around pedestal rim
    const studGeo = new THREE.SphereGeometry(0.028, 8, 8);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const stud = new THREE.Mesh(studGeo, goldMat);
      stud.position.set(Math.cos(a) * 0.96, 0.11, Math.sin(a) * 0.96);
      this.turntableGroup.add(stud);
    }

    this.turntableGroup.add(plinth, collar, goldRing, cushion, piping);

    // Floating island under-tier & shadow-catching ring (no boxy brown wainscot wall!)
    const islandGeo = new THREE.CylinderGeometry(1.42, 1.02, 0.34, 32);
    const islandMat = createCozyWoodMaterial({ color: '#c4834b', roughness: 0.44 });
    const islandDisc = new THREE.Mesh(islandGeo, islandMat);
    islandDisc.position.y = -0.17;
    islandDisc.receiveShadow = true;
    islandDisc.castShadow = true;

    const islandRimGeo = new THREE.TorusGeometry(1.41, 0.04, 10, 42);
    const islandRim = new THREE.Mesh(islandRimGeo, goldMat);
    islandRim.rotation.x = Math.PI / 2;
    islandRim.position.y = -0.02;

    this.scene.add(islandDisc, islandRim);

    // Rarity glow ring around pedestal
    const glowGeo = new THREE.RingGeometry(0.98, 1.32, 36);
    this.glowRingMat = new THREE.MeshBasicMaterial({
      color: RARITY_GLOW_HEX.common,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.glowRingMesh = new THREE.Mesh(glowGeo, this.glowRingMat);
    this.glowRingMesh.rotation.x = -Math.PI / 2;
    this.glowRingMesh.position.y = 0.008;
    this.fxGroup.add(this.glowRingMesh);

    const floorGeo = new THREE.BufferGeometry();
    const floorMat = new THREE.MeshBasicMaterial({ visible: false });
    const wainscotGeo = new THREE.BufferGeometry();
    const ledgeGeo = new THREE.BufferGeometry();
    const pillarGeo = new THREE.BufferGeometry();
    const archGeo = new THREE.BufferGeometry();
    const alcoveMat = new THREE.MeshBasicMaterial({ visible: false });
    const alcoveRectGeo = new THREE.BufferGeometry();
    const alcoveArchGeo = new THREE.BufferGeometry();
    const crestGeo = new THREE.BufferGeometry();
    this.stageResources.push(islandGeo, islandMat, islandRimGeo);

    // Drifting golden sparkles around pedestal
    this.sparkleGeo = new THREE.OctahedronGeometry(0.032, 0);
    this.sparkleMat = new THREE.MeshBasicMaterial({
      color: '#ffe585',
      transparent: true,
      opacity: 0.85,
    });
    for (let i = 0; i < 12; i++) {
      const mesh = new THREE.Mesh(this.sparkleGeo, this.sparkleMat);
      const angle = (i / 12) * Math.PI * 2;
      const radius = 0.92 + (i % 3) * 0.16;
      const baseY = 0.35 + (i % 4) * 0.28;
      this.fxGroup.add(mesh);
      this.ambientSparkles.push({
        mesh,
        angle,
        radius,
        baseY,
        speed: 0.45 + (i % 3) * 0.15,
        phase: i * 0.8,
      });
    }

    // Petting heart particle pool
    this.heartGeo = createHeartShapeGeo();
    for (let i = 0; i < 12; i++) {
      const mat = createCozyClayMaterial({
        color: '#eb5e84',
        emissive: '#e63b69',
        emissiveIntensity: 0.45,
        roughness: 0.35,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.heartGeo, mat);
      mesh.visible = false;
      this.fxGroup.add(mesh);
      this.petHearts.push({
        mesh,
        material: mat,
        active: false,
        elapsedSec: 0,
        lifeSec: 0.85,
        vel: new THREE.Vector3(),
      });
    }

    this.stageResources.push(
      walnutMat,
      walnutLightMat,
      goldMat,
      plinthGeo,
      collarGeo,
      goldRingGeo,
      cushionGeo,
      pipingGeo,
      studGeo,
      glowGeo,
      floorGeo,
      floorMat,
      wainscotGeo,
      ledgeGeo,
      pillarGeo,
      archGeo,
      alcoveMat,
      alcoveRectGeo,
      alcoveArchGeo,
      crestGeo,
    );
  }

  public getScene(): THREE.Scene {
    return this.scene;
  }

  public getCamera(): THREE.Camera {
    return this.camera;
  }

  public onAttach(hostEl: HTMLElement, stage: SharedSecondaryStage3D): void {
    this.stageRef = stage;
    const rect = hostEl.getBoundingClientRect();
    const w = Math.floor(rect.width || hostEl.clientWidth || 0);
    const h = Math.floor(rect.height || hostEl.clientHeight || 0);
    if (w > 0 && h > 0) {
      this.onResize(w, h, Math.min(window.devicePixelRatio || 1, 2));
    }
  }

  public onDetach(): void {
    this.stageRef = null;
  }

  public onResize(width: number, height: number, _dpr: number): void {
    if (width <= 0 || height <= 0 || this.disposed) return;
    this.width = width;
    this.height = height;
    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 1.15 ? 37 : 34;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  public onContextRestored(
    _renderer: THREE.WebGLRenderer,
    envTexture: THREE.Texture,
  ): void {
    this.scene.environment = envTexture;
  }

  public syncState(state: CollectionHeroSyncState): void {
    if (this.disposed) return;

    this.currentRarity = state.rarity;
    this.currentElement = state.element;
    this.currentOwned = state.isOwned;

    this.scene.background = new THREE.Color(BACKDROP_TINT_HEX[state.element]);
    this.cushionMat.color.set(ELEMENT_CUSHION_HEX[state.element]);
    this.glowRingMat.color.set(RARITY_GLOW_HEX[state.rarity]);
    this.sparkleMat.color.set(
      state.rarity === 'ssr' ? '#ffe26a' : RARITY_GLOW_HEX[state.rarity],
    );

    if (this.currentCatId === state.catId && this.heroActor) {
      this.heroActor.setLockedFrost(!state.isOwned);
      this.stageRef?.renderFrame();
      return;
    }

    this.currentCatId = state.catId;
    this.spawnToken += 1;
    const token = this.spawnToken;
    this.clipReturnTimerSec = 0;
    this.orbitSpring.position = 0.16;
    this.orbitSpring.target = 0.16;
    this.orbitSpring.velocity = 0;
    this.turntableGroup.rotation.y = 0.16;

    if (this.heroActor) {
      this.heroActor.dispose();
      this.heroActor = null;
    }

    const proc = spawnProceduralActor3D(state.catId, new THREE.Vector3(0, 0, 0), {
      targetHeightUnits: 1.15,
      lockedFrost: !state.isOwned,
      outline: true,
    });
    this.catAnchorGroup.add(proc.root);
    this.heroActor = proc;

    if (hasReady3DModel(state.catId)) {
      void trySpawnActor3D(state.catId, new THREE.Vector3(0, 0, 0), {
        targetHeightUnits: 1.15,
        lockedFrost: !state.isOwned,
      }).then((glb) => {
        if (!glb) return;
        if (this.disposed || token !== this.spawnToken || this.currentCatId !== state.catId) {
          glb.dispose();
          return;
        }
        glb.root.traverse((n) => {
          if ((n as THREE.Mesh).isMesh) {
            n.castShadow = true;
            n.receiveShadow = true;
          }
        });
        this.heroActor?.dispose();
        glb.setLockedFrost(!this.currentOwned);
        this.catAnchorGroup.add(glb.root);
        this.heroActor = glb;
      });
    }

    this.stageRef?.renderFrame();
  }

  public triggerPet(): void {
    if (this.disposed || !this.heroActor) return;
    const hasPet = this.heroActor.actions.has('pet');
    this.heroActor.playClip(hasPet ? 'pet' : 'happy', 0.14, true);
    this.clipReturnTimerSec = 1.05;
    this.petHopSpring.position = 0.18;
    this.petHopSpring.target = 0;

    // Spawn delicate, widely separated rising 3D heart sparkles above the hero cat
    let spawned = 0;
    for (const h of this.petHearts) {
      if (h.active) continue;
      const spread = (spawned - 2) * 0.34;
      h.active = true;
      h.elapsedSec = 0;
      h.lifeSec = 0.9 + spawned * 0.1;
      h.vel.set(spread * 0.32, 0.56 + (spawned % 3) * 0.16, 0.08);
      h.mesh.position.set(spread, 1.08 + (spawned % 3) * 0.16, 0.26);
      h.mesh.scale.setScalar(0.32);
      h.mesh.visible = true;
      h.material.opacity = 1;
      spawned += 1;
      if (spawned >= 4) break;
    }
  }

  /**
   * Binds horizontal drag-to-orbit + tap-to-pet on `hostEl` while preserving
   * vertical portrait scrolling (`touch-action: pan-y` + 6px directional slop).
   */
  public bindPointerEvents(hostEl: HTMLElement, onPet?: () => void): () => void {
    this.unbindPointerFn?.();
    hostEl.style.touchAction = 'pan-y';

    let activePointerId: number | null = null;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let gesture: 'idle' | 'pending' | 'orbit' | 'scroll' = 'idle';

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if ((e.target as HTMLElement | null)?.closest('button, a')) return;
      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      lastX = e.clientX;
      gesture = 'pending';
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerId !== activePointerId || gesture === 'scroll' || gesture === 'idle') {
        return;
      }
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      if (gesture === 'pending') {
        if (Math.abs(dx) <= 6 && Math.abs(dy) <= 6) {
          return;
        }
        if (Math.abs(dy) >= Math.abs(dx)) {
          gesture = 'scroll';
          activePointerId = null;
          this.isDragging = false;
          return;
        }
        gesture = 'orbit';
        this.isDragging = true;
        try {
          hostEl.setPointerCapture?.(e.pointerId);
        } catch {
          // Ignore pointer capture failures on synthetic events
        }
        lastX = e.clientX;
      }

      if (gesture === 'orbit') {
        e.preventDefault();
        const deltaX = e.clientX - lastX;
        lastX = e.clientX;
        this.orbitSpring.target += deltaX * 0.013;
        this.orbitReturnDelaySec = 1.3;
      }
    };

    const onPointerEnd = (e: PointerEvent) => {
      if (e.pointerId !== activePointerId) return;
      const wasTap = gesture === 'pending' && e.type === 'pointerup';
      if (gesture === 'orbit') {
        try {
          if (hostEl.hasPointerCapture?.(e.pointerId)) {
            hostEl.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore release failures
        }
        this.orbitReturnDelaySec = 1.2;
      }
      this.isDragging = false;
      activePointerId = null;
      gesture = 'idle';

      if (wasTap) {
        this.triggerPet();
        onPet?.();
      }
    };

    hostEl.addEventListener('pointerdown', onPointerDown);
    hostEl.addEventListener('pointermove', onPointerMove);
    hostEl.addEventListener('pointerup', onPointerEnd);
    hostEl.addEventListener('pointercancel', onPointerEnd);

    const unbind = () => {
      hostEl.removeEventListener('pointerdown', onPointerDown);
      hostEl.removeEventListener('pointermove', onPointerMove);
      hostEl.removeEventListener('pointerup', onPointerEnd);
      hostEl.removeEventListener('pointercancel', onPointerEnd);
      if (this.unbindPointerFn === unbind) {
        this.unbindPointerFn = null;
      }
    };

    this.unbindPointerFn = unbind;
    return unbind;
  }

  public onUpdate(dtSec: number, elapsedSec: number): void {
    if (this.disposed) return;

    if (!this.isDragging) {
      if (this.orbitReturnDelaySec > 0) {
        this.orbitReturnDelaySec = Math.max(0, this.orbitReturnDelaySec - dtSec);
      } else {
        this.orbitSpring.target = 0.16 + Math.sin(elapsedSec * 0.48) * 0.14;
      }
    }

    const tilt = gyroTilt.getTilt();
    const orbitAngle = this.orbitSpring.step(dtSec) + tilt.x * 0.28;
    this.turntableGroup.rotation.y = orbitAngle;
    this.camera.position.set(
      this.baseCamPos.x + tilt.x * 0.36,
      this.baseCamPos.y + tilt.y * 0.24,
      this.baseCamPos.z,
    );
    this.camera.lookAt(this.lookAtTarget);

    const hopY = Math.max(0, this.petHopSpring.step(dtSec));
    this.catAnchorGroup.position.y = 0.27 + hopY;

    if (this.heroActor) {
      this.heroActor.update(dtSec);
      if (this.clipReturnTimerSec > 0) {
        this.clipReturnTimerSec -= dtSec;
        if (this.clipReturnTimerSec <= 0) {
          this.clipReturnTimerSec = 0;
          this.heroActor.playClip('idle', 0.25, false);
        }
      }
    }

    // Pulse rarity glow ring
    const glowBase = this.currentRarity === 'ssr' ? 0.62 : 0.42;
    this.glowRingMat.opacity = glowBase + Math.sin(elapsedSec * 3.0) * 0.12;
    this.glowRingMesh.scale.setScalar(1.0 + Math.sin(elapsedSec * 2.2) * 0.03);

    // Drift golden sparkles around pedestal
    for (const sp of this.ambientSparkles) {
      const a = sp.angle + elapsedSec * sp.speed;
      sp.mesh.position.set(
        Math.cos(a) * sp.radius,
        sp.baseY + Math.sin(elapsedSec * 1.6 + sp.phase) * 0.14,
        Math.sin(a) * sp.radius,
      );
      sp.mesh.rotation.y = elapsedSec * 1.8 + sp.phase;
      const pulse = 0.65 + 0.45 * Math.sin(elapsedSec * 3.2 + sp.phase);
      sp.mesh.scale.setScalar(this.currentOwned ? pulse : pulse * 0.55);
    }

    // Update petting heart particles
    for (const h of this.petHearts) {
      if (!h.active) continue;
      h.elapsedSec += dtSec;
      const u = h.elapsedSec / h.lifeSec;
      if (u >= 1) {
        h.active = false;
        h.mesh.visible = false;
        continue;
      }
      h.mesh.position.addScaledVector(h.vel, dtSec);
      h.mesh.quaternion.copy(this.camera.quaternion);
      const scale = u < 0.25 ? 0.3 + u * 1.1 : Math.max(0.18, 0.58 - (u - 0.25) * 0.36);
      h.mesh.scale.setScalar(scale);
      h.material.opacity = u < 0.2 ? u / 0.2 : Math.max(0, 1 - (u - 0.2) / 0.8);
    }
  }

  public getMetrics(): CollectionHeroMetrics {
    let meshCount = 0;
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) meshCount += 1;
    });

    let activeHeartSparkles = 0;
    for (const h of this.petHearts) {
      if (h.active) activeHeartSparkles += 1;
    }

    const stageMetrics = this.stageRef?.getMetrics();
    return {
      width: stageMetrics?.width ?? this.width,
      height: stageMetrics?.height ?? this.height,
      drawCalls: stageMetrics?.drawCalls ?? 0,
      triangles: stageMetrics?.triangles ?? 0,
      meshCount,
      catId: this.currentCatId,
      element: this.currentElement,
      isOwned: this.currentOwned,
      orbitAngleRad: this.turntableGroup.rotation.y,
      activeHeartSparkles,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.unbindPointerFn?.();
    this.unbindPointerFn = null;

    this.heroActor?.dispose();
    this.heroActor = null;

    this.glowRingMat.dispose();
    this.sparkleGeo.dispose();
    this.sparkleMat.dispose();
    this.heartGeo.dispose();
    for (const h of this.petHearts) {
      h.material.dispose();
    }
    for (const res of this.stageResources) {
      res.dispose();
    }
    this.cushionMat.dispose();
    this.pipingMat.dispose();
    this.lightRig.dispose();
    this.stageRef = null;
  }
}
