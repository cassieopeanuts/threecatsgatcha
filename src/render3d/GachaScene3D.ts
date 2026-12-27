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
  createCozyWoodMaterial,
} from './cozyMaterials.ts';
import type {
  SecondaryStageController,
  SharedSecondaryStage3D,
} from './stageManager.ts';

export interface GachaPullAnimationOptions {
  pullSeq: number;
  count: 1 | 10;
  highestRarity: Rarity;
  capsuleColorHex?: string;
  element?: TileKind;
  previewItemId?: string | null;
  onRevealReady?: () => void;
}

export interface GachaCrankProjection {
  xPct: number;
  yPct: number;
  leftPx: number;
  topPx: number;
}

export interface GachaSceneMetrics {
  width: number;
  height: number;
  drawCalls: number;
  triangles: number;
  meshCount: number;
  isAnimating: boolean;
  pullStage: 'idle' | 'crank' | 'drop' | 'wobble' | 'open' | 'done';
  lastPullSeq: number;
  hasPreviewItem: boolean;
  fastMode: boolean;
}

interface MiniCapsuleBurstItem {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  startPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  delaySec: number;
  elapsedSec: number;
  durationSec: number;
  active: boolean;
}

interface SparkleBurstParticle {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  active: boolean;
  elapsedSec: number;
  lifeSec: number;
  vel: THREE.Vector3;
}

interface ActivePullTimeline {
  pullSeq: number;
  count: 1 | 10;
  highestRarity: Rarity;
  capsuleColorHex: string;
  previewItemId: string | null;
  elapsedSec: number;
  totalDurationSec: number;
  crankEndSec: number;
  dropStartSec: number;
  wobbleStartSec: number;
  openStartSec: number;
  stage: 'crank' | 'drop' | 'wobble' | 'open' | 'done';
  dispenseTriggered: boolean;
  revealCallbackFired: boolean;
  onRevealReady?: () => void;
}

const RARITY_COLOR_HEX: Record<Rarity, string> = {
  common: '#55d1a6',
  rare: '#6bb5ff',
  sr: '#b782ff',
  ssr: '#ffd24a',
};

const ELEMENT_COLOR_HEX: Record<TileKind, string> = {
  sun: '#f5b82e',
  mint: '#38c998',
  berry: '#f0678e',
  sky: '#4e9af0',
  plum: '#9f68eb',
};

const MINI_CAPSULE_COLORS = [
  '#f5b82e',
  '#38c998',
  '#f0678e',
  '#4e9af0',
  '#9f68eb',
] as const;

export class GachaScene3D implements SecondaryStageController {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly baseCamPos = new THREE.Vector3(0, 2.02, 6.85);
  private readonly lookAtTarget = new THREE.Vector3(0, 1.56, 0.12);
  private readonly lightRig: CozyLightRig;

  private readonly environmentGroup = new THREE.Group();
  private readonly machineGroup = new THREE.Group();
  private readonly revealGroup = new THREE.Group();
  private readonly previewGroup = new THREE.Group();
  private readonly fxGroup = new THREE.Group();

  private machineActor: AnimatedActor3D | null = null;
  private machineSpawnToken = 0;

  private heroCapsuleActor: AnimatedActor3D | null = null;
  private capsuleSpawnToken = 0;
  private readonly heroCapsuleStartPos = new THREE.Vector3(0, 0.44, 0.72);
  private readonly heroCapsuleLandPos = new THREE.Vector3(0, 0.04, 1.30);

  private previewItemId: string | null = null;
  private previewActor: AnimatedActor3D | null = null;
  private previewSpawnToken = 0;
  private readonly previewScaleSpring = new SpringValue(0, 260, 16);

  private readonly haloRingMesh: THREE.Mesh;
  private readonly haloRingMat: THREE.MeshBasicMaterial;
  private readonly rainbowHaloMesh: THREE.Mesh;
  private readonly rainbowHaloMat: THREE.MeshBasicMaterial;

  private readonly miniCapsuleGeo: THREE.SphereGeometry;
  private readonly miniCapsules: MiniCapsuleBurstItem[] = [];
  private readonly sparkleGeo: THREE.OctahedronGeometry;
  private readonly sparkles: SparkleBurstParticle[] = [];

  private readonly counterResources: Array<THREE.BufferGeometry | THREE.Material> = [];

  private fastMode = false;
  private lastHandledPullSeq = -1;
  private activePull: ActivePullTimeline | null = null;
  private machineClipReturnSec = 0;

  private stageRef: SharedSecondaryStage3D | null = null;
  private width = 0;
  private height = 0;
  private disposed = false;

  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#f7e4ce');

    this.camera = new THREE.PerspectiveCamera(34, 374 / 455, 0.1, 35);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.lookAtTarget);

    this.lightRig = createCozyLightRig(this.scene, {
      keyColor: '#fff5e4',
      keyIntensity: 0.96,
      keyPosition: [3.2, 5.5, 5.0],
      hemiSkyColor: '#fff8ef',
      hemiGroundColor: '#82563d',
      hemiIntensity: 0.62,
      rimColor: '#cfe8ff',
      rimIntensity: 0.44,
      rimPosition: [-3.8, 3.6, -4.0],
      environmentIntensity: 0.3,
    });

    this.environmentGroup.name = 'gacha-counter-group';
    this.machineGroup.name = 'gacha-machine-group';
    this.revealGroup.name = 'gacha-reveal-group';
    this.previewGroup.name = 'gacha-preview-group';
    this.fxGroup.name = 'gacha-fx-group';
    this.scene.add(
      this.environmentGroup,
      this.machineGroup,
      this.revealGroup,
      this.previewGroup,
      this.fxGroup,
    );

    this.buildSunlitCounterNook();

    // Rarity halo ring on counter
    const haloGeo = new THREE.RingGeometry(0.28, 0.56, 32);
    this.haloRingMat = new THREE.MeshBasicMaterial({
      color: '#ffd24a',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.haloRingMesh = new THREE.Mesh(haloGeo, this.haloRingMat);
    this.haloRingMesh.rotation.x = -Math.PI / 2;
    this.haloRingMesh.position.set(0, 0.012, 1.30);
    this.haloRingMesh.visible = false;

    const rainbowGeo = new THREE.TorusGeometry(0.56, 0.032, 10, 32);
    this.rainbowHaloMat = new THREE.MeshBasicMaterial({
      color: '#ff9ec7',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainbowHaloMesh = new THREE.Mesh(rainbowGeo, this.rainbowHaloMat);
    this.rainbowHaloMesh.rotation.x = Math.PI / 2;
    this.rainbowHaloMesh.position.set(0, 0.04, 1.30);
    this.rainbowHaloMesh.visible = false;

    this.counterResources.push(haloGeo, rainbowGeo);
    this.fxGroup.add(this.haloRingMesh, this.rainbowHaloMesh);

    // 10-pull mini capsule burst pool (9 mini capsules)
    this.miniCapsuleGeo = new THREE.SphereGeometry(0.11, 14, 12);
    for (let i = 0; i < 9; i++) {
      const mat = createCozyClayMaterial({
        color: MINI_CAPSULE_COLORS[i % MINI_CAPSULE_COLORS.length],
        roughness: 0.24,
      });
      const mesh = new THREE.Mesh(this.miniCapsuleGeo, mat);
      mesh.visible = false;
      this.fxGroup.add(mesh);
      this.miniCapsules.push({
        mesh,
        material: mat,
        startPos: new THREE.Vector3(0, 0.42, 0.62),
        targetPos: new THREE.Vector3(),
        delaySec: 0,
        elapsedSec: 0,
        durationSec: 0.45,
        active: false,
      });
    }

    // Burst sparkle pool
    this.sparkleGeo = new THREE.OctahedronGeometry(0.045, 0);
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#ffe88a',
        transparent: true,
        opacity: 0,
      });
      const mesh = new THREE.Mesh(this.sparkleGeo, mat);
      mesh.visible = false;
      this.fxGroup.add(mesh);
      this.sparkles.push({
        mesh,
        material: mat,
        active: false,
        elapsedSec: 0,
        lifeSec: 0.75,
        vel: new THREE.Vector3(),
      });
    }

    this.spawnMachine();
  }

  private buildSunlitCounterNook(): void {
    const woodTop = createCozyWoodMaterial({ color: '#c98a50', roughness: 0.42 });
    const woodTrim = createCozyWoodMaterial({ color: '#874f2b', roughness: 0.46 });
    const wallMat = createCozyClayMaterial({ color: '#f5dfc7', roughness: 0.75 });
    const sunBeamMat = new THREE.MeshBasicMaterial({
      color: '#fff1c2',
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    const goldMat = createCozyMetalMaterial({ color: '#e6b84c' });

    // Counter top flush at y = 0
    const counterGeo = new THREE.BoxGeometry(5.2, 0.24, 3.6);
    const counter = new THREE.Mesh(counterGeo, woodTop);
    counter.position.set(0, -0.12, 0.25);
    counter.receiveShadow = true;

    const lipGeo = new THREE.BoxGeometry(5.26, 0.08, 0.14);
    const frontLip = new THREE.Mesh(lipGeo, woodTrim);
    frontLip.position.set(0, -0.04, 2.02);

    const wallGeo = new THREE.PlaneGeometry(8.5, 7.5);
    const backWall = new THREE.Mesh(wallGeo, wallMat);
    backWall.position.set(0, 2.6, -2.0);

    const wainscotGeo = new THREE.BoxGeometry(8.5, 1.35, 0.1);
    const wainscot = new THREE.Mesh(wainscotGeo, woodTrim);
    wainscot.position.set(0, 0.65, -1.94);

    // Warm sunbeam cones
    const beamGeo = new THREE.ConeGeometry(1.15, 5.2, 16, 1, true);
    const beamL = new THREE.Mesh(beamGeo, sunBeamMat);
    beamL.position.set(-0.9, 2.35, -1.2);
    beamL.rotation.z = -0.22;

    const beamR = new THREE.Mesh(beamGeo, sunBeamMat);
    beamR.position.set(0.95, 2.45, -1.2);
    beamR.rotation.z = -0.18;

    // Decorative counter coaster beneath machine
    const coasterGeo = new THREE.CylinderGeometry(0.95, 1.0, 0.025, 28);
    const coaster = new THREE.Mesh(coasterGeo, goldMat);
    coaster.position.set(0, 0.012, -0.15);

    this.environmentGroup.add(
      counter,
      frontLip,
      backWall,
      wainscot,
      beamL,
      beamR,
      coaster,
    );

    this.counterResources.push(
      woodTop,
      woodTrim,
      wallMat,
      sunBeamMat,
      goldMat,
      counterGeo,
      lipGeo,
      wallGeo,
      wainscotGeo,
      beamGeo,
      coasterGeo,
    );
  }

  private spawnMachine(): void {
    const token = ++this.machineSpawnToken;
    const machinePos = new THREE.Vector3(0, 0, -0.15);

    const proc = spawnProceduralActor3D('gacha_machine', machinePos, {
      outline: true,
    });
    this.machineGroup.add(proc.root);
    this.machineActor = proc;

    if (hasReady3DModel('gacha_machine')) {
      void trySpawnActor3D('gacha_machine', machinePos).then((glb) => {
        if (!glb) return;
        if (this.disposed || token !== this.machineSpawnToken) {
          glb.dispose();
          return;
        }
        this.machineActor?.dispose();
        this.machineGroup.add(glb.root);
        this.machineActor = glb;
      });
    }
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
    this.camera.fov = aspect < 0.78 ? 37 : 34;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  public onContextRestored(
    _renderer: THREE.WebGLRenderer,
    envTexture: THREE.Texture,
  ): void {
    this.scene.environment = envTexture;
  }

  public setFastMode(enabled: boolean): void {
    this.fastMode = enabled;
  }

  public isFastMode(): boolean {
    return this.fastMode;
  }

  public playPullAnimation(options: GachaPullAnimationOptions): void {
    if (this.disposed) return;
    // Idempotency guard against duplicate store.subscribe + direct render calls
    if (options.pullSeq === this.lastHandledPullSeq) {
      return;
    }
    this.lastHandledPullSeq = options.pullSeq;

    const capsuleColorHex =
      options.capsuleColorHex ??
      (options.element ? ELEMENT_COLOR_HEX[options.element] : undefined) ??
      RARITY_COLOR_HEX[options.highestRarity];

    this.clearCapsuleAndBurst();
    this.setPreviewItem(null);

    const totalSec = this.fastMode ? 0.42 : 1.35;
    const crankEndSec = this.fastMode ? 0.10 : 0.30;
    const dropStartSec = this.fastMode ? 0.08 : 0.22;
    const wobbleStartSec = this.fastMode ? 0.20 : 0.58;
    const openStartSec = this.fastMode ? 0.31 : 0.92;

    this.activePull = {
      pullSeq: options.pullSeq,
      count: options.count,
      highestRarity: options.highestRarity,
      capsuleColorHex,
      previewItemId: options.previewItemId ?? null,
      elapsedSec: 0,
      totalDurationSec: totalSec,
      crankEndSec,
      dropStartSec,
      wobbleStartSec,
      openStartSec,
      stage: 'crank',
      dispenseTriggered: false,
      revealCallbackFired: false,
      onRevealReady: options.onRevealReady,
    };

    if (this.machineActor) {
      this.machineActor.mixer.timeScale = this.fastMode ? 3.4 : 1.4;
      this.machineActor.playClip('crank', 0.06, true);
      this.machineClipReturnSec = crankEndSec + 0.15;
    }

    this.stageRef?.renderFrame();
  }

  public setPreviewItem(itemId: string | null, rarity: Rarity = 'common'): void {
    if (this.disposed) return;
    if (this.previewItemId === itemId) {
      if (itemId && this.previewActor) {
        this.haloRingMat.color.set(RARITY_COLOR_HEX[rarity]);
      }
      return;
    }

    this.previewSpawnToken += 1;
    const token = this.previewSpawnToken;
    this.previewItemId = itemId;

    if (this.previewActor) {
      this.previewActor.dispose();
      this.previewActor = null;
    }

    if (!itemId) {
      this.previewScaleSpring.position = 0;
      this.previewScaleSpring.target = 0;
      return;
    }

    const previewPos = new THREE.Vector3(0, 0.56, 1.30);
    const targetH = itemId.startsWith('home_') ? 0.62 : 0.68;
    const proc = spawnProceduralActor3D(itemId, previewPos, {
      targetHeightUnits: targetH,
      contactShadow: false,
      outline: true,
    });
    proc.root.scale.setScalar(0.01);
    this.previewGroup.add(proc.root);
    this.previewActor = proc;
    this.previewScaleSpring.position = 0.05;
    this.previewScaleSpring.target = 1.0;

    if (hasReady3DModel(itemId)) {
      void trySpawnActor3D(itemId, previewPos, {
        targetHeightUnits: targetH,
        contactShadow: false,
      }).then((glb) => {
        if (!glb) return;
        if (this.disposed || token !== this.previewSpawnToken || this.previewItemId !== itemId) {
          glb.dispose();
          return;
        }
        this.previewActor?.dispose();
        this.previewGroup.add(glb.root);
        this.previewActor = glb;
      });
    }
  }

  public resetReveal(): void {
    this.activePull = null;
    this.clearCapsuleAndBurst();
    this.setPreviewItem(null);
    if (this.machineActor) {
      this.machineActor.mixer.timeScale = 1;
      this.machineActor.playClip('idle', 0.2, false);
    }
    this.stageRef?.renderFrame();
  }

  private clearCapsuleAndBurst(): void {
    this.capsuleSpawnToken += 1;
    if (this.heroCapsuleActor) {
      this.heroCapsuleActor.dispose();
      this.heroCapsuleActor = null;
    }
    this.haloRingMesh.visible = false;
    this.haloRingMat.opacity = 0;
    this.rainbowHaloMesh.visible = false;
    this.rainbowHaloMat.opacity = 0;

    for (const mini of this.miniCapsules) {
      mini.active = false;
      mini.mesh.visible = false;
    }
  }

  private spawnHeroCapsule(pull: ActivePullTimeline): void {
    const token = ++this.capsuleSpawnToken;
    const isTenPull = pull.count === 10;
    const capsuleScale = isTenPull ? 1.30 : 1.15;

    const proc = spawnProceduralActor3D(
      'gacha_capsule',
      this.heroCapsuleStartPos.clone(),
      { initialClip: 'drop', outline: true },
    );
    proc.root.scale.setScalar(capsuleScale);
    proc.setTint?.(pull.capsuleColorHex, 0.48);
    proc.mixer.timeScale = this.fastMode ? 3.2 : 1.25;
    proc.playClip('drop', 0.04, true);
    this.revealGroup.add(proc.root);
    this.heroCapsuleActor = proc;

    this.haloRingMat.color.set(RARITY_COLOR_HEX[pull.highestRarity]);
    this.haloRingMesh.visible = true;

    if (isTenPull) {
      this.rainbowHaloMesh.visible = true;
      this.launchMiniCapsules();
    }

    if (hasReady3DModel('gacha_capsule')) {
      void trySpawnActor3D('gacha_capsule', this.heroCapsuleStartPos.clone(), {
        initialClip: 'drop',
      }).then((glb) => {
        if (!glb) return;
        if (this.disposed || token !== this.capsuleSpawnToken) {
          glb.dispose();
          return;
        }
        const curPos = this.heroCapsuleActor?.root.position.clone() ?? this.heroCapsuleLandPos.clone();
        this.heroCapsuleActor?.dispose();
        glb.root.position.copy(curPos);
        glb.root.scale.setScalar(capsuleScale);
        glb.setTint?.(pull.capsuleColorHex, 0.48);
        this.revealGroup.add(glb.root);
        this.heroCapsuleActor = glb;
      });
    }
  }

  private launchMiniCapsules(): void {
    const count = this.miniCapsules.length;
    const dur = this.fastMode ? 0.16 : 0.42;
    for (let i = 0; i < count; i++) {
      const mini = this.miniCapsules[i];
      const angle = ((i / (count - 1)) - 0.5) * Math.PI * 0.85;
      const radius = 0.72 + (i % 2) * 0.28;
      mini.active = true;
      mini.elapsedSec = 0;
      mini.delaySec = i * (this.fastMode ? 0.012 : 0.032);
      mini.durationSec = dur;
      mini.startPos.copy(this.heroCapsuleStartPos);
      mini.targetPos.set(
        Math.sin(angle) * radius,
        0.11,
        1.20 + Math.cos(angle) * 0.28,
      );
      mini.mesh.position.copy(mini.startPos);
      mini.mesh.scale.setScalar(0.5);
      mini.mesh.visible = true;
    }
  }

  private spawnOpenSparkles(origin: THREE.Vector3, rarity: Rarity): void {
    const color = RARITY_COLOR_HEX[rarity];
    let spawned = 0;
    for (const s of this.sparkles) {
      if (s.active) continue;
      const angle = (spawned / 14) * Math.PI * 2;
      const speed = 1.1 + (spawned % 3) * 0.45;
      s.active = true;
      s.elapsedSec = 0;
      s.lifeSec = this.fastMode ? 0.35 : 0.78;
      s.vel.set(
        Math.cos(angle) * speed * 0.75,
        1.25 + (spawned % 4) * 0.32,
        Math.sin(angle) * speed * 0.55,
      );
      s.mesh.position.copy(origin).add(new THREE.Vector3(0, 0.26, 0));
      s.mesh.scale.setScalar(1.0);
      s.mesh.visible = true;
      s.material.color.set(color);
      s.material.opacity = 1;
      spawned += 1;
      if (spawned >= 14) break;
    }
  }

  public onUpdate(dtSec: number, elapsedSec: number): void {
    if (this.disposed) return;

    // Subtle idle camera drift
    this.camera.position.set(
      this.baseCamPos.x + Math.sin(elapsedSec * 0.42) * 0.04,
      this.baseCamPos.y + Math.cos(elapsedSec * 0.34) * 0.02,
      this.baseCamPos.z,
    );
    this.camera.lookAt(this.lookAtTarget);
    this.camera.updateMatrixWorld();

    this.machineActor?.update(dtSec);
    if (this.machineClipReturnSec > 0 && this.machineActor) {
      this.machineClipReturnSec -= dtSec;
      if (this.machineClipReturnSec <= 0) {
        this.machineClipReturnSec = 0;
        this.machineActor.mixer.timeScale = 1;
        this.machineActor.playClip('idle', 0.22, false);
      }
    }

    this.heroCapsuleActor?.update(dtSec);

    if (this.previewActor) {
      const s = Math.max(0.01, this.previewScaleSpring.step(dtSec));
      this.previewActor.root.scale.setScalar(s);
      this.previewActor.root.position.y = 0.56 + Math.sin(elapsedSec * 2.2) * 0.04;
      this.previewActor.root.rotation.y += dtSec * 0.85;
      this.previewActor.update(dtSec);
    }

    // Pull animation timeline state machine
    const pull = this.activePull;
    if (pull && pull.stage !== 'done') {
      pull.elapsedSec += dtSec;

      if (!pull.dispenseTriggered && pull.elapsedSec >= pull.dropStartSec) {
        pull.dispenseTriggered = true;
        pull.stage = 'drop';
        if (this.machineActor) {
          this.machineActor.mixer.timeScale = this.fastMode ? 3.2 : 1.3;
          this.machineActor.playClip('dispense', 0.06, true);
          this.machineClipReturnSec = this.fastMode ? 0.22 : 0.7;
        }
        this.spawnHeroCapsule(pull);
      }

      // Arc hero capsule forward onto counter during drop window
      if (this.heroCapsuleActor && pull.elapsedSec >= pull.dropStartSec) {
        const dropSpan = Math.max(0.05, pull.wobbleStartSec - pull.dropStartSec);
        const u = Math.min(1, (pull.elapsedSec - pull.dropStartSec) / dropSpan);
        const ease = 1 - Math.pow(1 - u, 2);
        this.heroCapsuleActor.root.position.lerpVectors(
          this.heroCapsuleStartPos,
          this.heroCapsuleLandPos,
          ease,
        );
        this.heroCapsuleActor.root.position.y += Math.sin(u * Math.PI) * 0.28;
      }

      if (pull.stage === 'drop' && pull.elapsedSec >= pull.wobbleStartSec) {
        pull.stage = 'wobble';
        if (this.heroCapsuleActor) {
          this.heroCapsuleActor.mixer.timeScale = this.fastMode ? 3.4 : 1.8;
          this.heroCapsuleActor.playClip('wobble', 0.06, true);
        }
      }

      if (pull.stage === 'wobble' && pull.elapsedSec >= pull.openStartSec) {
        pull.stage = 'open';
        if (this.heroCapsuleActor) {
          this.heroCapsuleActor.mixer.timeScale = this.fastMode ? 3.2 : 1.6;
          this.heroCapsuleActor.playClip('open', 0.05, true);
        }
        this.spawnOpenSparkles(this.heroCapsuleLandPos, pull.highestRarity);
        if (pull.previewItemId) {
          this.setPreviewItem(pull.previewItemId, pull.highestRarity);
        }
      }

      if (this.haloRingMesh.visible) {
        const pulse = 0.75 + Math.sin(elapsedSec * 6.0) * 0.2;
        this.haloRingMat.opacity = 0.62 * pulse;
        this.haloRingMesh.scale.setScalar(1.0 + Math.sin(elapsedSec * 4.5) * 0.08);
      }
      if (this.rainbowHaloMesh.visible) {
        const hue = (elapsedSec * 0.65) % 1;
        this.rainbowHaloMat.color.setHSL(hue, 0.85, 0.66);
        this.rainbowHaloMat.opacity = 0.75;
        this.rainbowHaloMesh.rotation.z += dtSec * 1.8;
      }

      if (pull.elapsedSec >= pull.totalDurationSec) {
        pull.stage = 'done';
        if (!pull.revealCallbackFired) {
          pull.revealCallbackFired = true;
          pull.onRevealReady?.();
        }
      }
    } else if (this.rainbowHaloMesh.visible) {
      const hue = (elapsedSec * 0.45) % 1;
      this.rainbowHaloMat.color.setHSL(hue, 0.8, 0.68);
      this.rainbowHaloMesh.rotation.z += dtSec * 1.1;
    }

    // Update 10-pull mini capsules
    for (const mini of this.miniCapsules) {
      if (!mini.active) continue;
      if (mini.delaySec > 0) {
        mini.delaySec -= dtSec;
        continue;
      }
      mini.elapsedSec = Math.min(mini.durationSec, mini.elapsedSec + dtSec);
      const u = mini.elapsedSec / mini.durationSec;
      mini.mesh.position.lerpVectors(mini.startPos, mini.targetPos, u);
      mini.mesh.position.y += Math.sin(u * Math.PI) * 0.45 * (1 - u * 0.3);
      mini.mesh.scale.setScalar(0.5 + 0.5 * u);
    }

    // Update sparkle burst particles
    for (const s of this.sparkles) {
      if (!s.active) continue;
      s.elapsedSec += dtSec;
      const u = s.elapsedSec / s.lifeSec;
      if (u >= 1) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      s.vel.y -= 2.8 * dtSec;
      s.mesh.position.addScaledVector(s.vel, dtSec);
      s.mesh.rotation.x += dtSec * 5;
      s.mesh.rotation.y += dtSec * 6;
      s.mesh.scale.setScalar(Math.max(0.05, 1.0 - u));
      s.material.opacity = 1 - u;
    }
  }

  public getCrankScreenPercent(): GachaCrankProjection {
    if (this.width <= 0 || this.height <= 0) {
      return { xPct: 56, yPct: 58, leftPx: 0, topPx: 0 };
    }
    this.camera.updateMatrixWorld();
    const crankWorld = new THREE.Vector3(0.16, 0.9, 0.58);
    if (this.machineActor) {
      crankWorld.copy(this.machineActor.root.position).add(new THREE.Vector3(0.16, 0.9, 0.74));
    }
    crankWorld.project(this.camera);

    const xPct = Math.min(92, Math.max(8, (crankWorld.x * 0.5 + 0.5) * 100));
    const yPct = Math.min(92, Math.max(15, (-crankWorld.y * 0.5 + 0.5) * 100));
    return {
      xPct,
      yPct,
      leftPx: (xPct / 100) * this.width,
      topPx: (yPct / 100) * this.height,
    };
  }

  public getMetrics(): GachaSceneMetrics {
    let meshCount = 0;
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) meshCount += 1;
    });
    const stageMetrics = this.stageRef?.getMetrics();
    return {
      width: stageMetrics?.width ?? this.width,
      height: stageMetrics?.height ?? this.height,
      drawCalls: stageMetrics?.drawCalls ?? 0,
      triangles: stageMetrics?.triangles ?? 0,
      meshCount,
      isAnimating: Boolean(this.activePull && this.activePull.stage !== 'done'),
      pullStage: this.activePull ? this.activePull.stage : 'idle',
      lastPullSeq: this.lastHandledPullSeq,
      hasPreviewItem: this.previewActor !== null,
      fastMode: this.fastMode,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.activePull = null;
    this.machineActor?.dispose();
    this.machineActor = null;
    this.heroCapsuleActor?.dispose();
    this.heroCapsuleActor = null;
    this.previewActor?.dispose();
    this.previewActor = null;

    this.haloRingMat.dispose();
    this.rainbowHaloMat.dispose();
    this.miniCapsuleGeo.dispose();
    for (const mini of this.miniCapsules) {
      mini.material.dispose();
    }
    this.sparkleGeo.dispose();
    for (const s of this.sparkles) {
      s.material.dispose();
    }
    for (const res of this.counterResources) {
      res.dispose();
    }
    this.lightRig.dispose();
    this.stageRef = null;
  }
}
