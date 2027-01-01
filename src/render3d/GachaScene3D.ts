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
import {
  createLightPoolTexture,
  createWoodPlankTexture,
} from './roomTextures.ts';
import { gyroTilt } from './gyroTilt.ts';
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
  private readonly baseCamPos = new THREE.Vector3(2.35, 2.65, 6.45);
  private readonly lookAtTarget = new THREE.Vector3(-0.08, 1.38, 0.05);
  private readonly lightRig: CozyLightRig;

  private readonly environmentGroup = new THREE.Group();
  private readonly machineGroup = new THREE.Group();
  private readonly orbitGroup = new THREE.Group();
  private readonly revealGroup = new THREE.Group();
  private readonly previewGroup = new THREE.Group();
  private readonly fxGroup = new THREE.Group();

  private machineActor: AnimatedActor3D | null = null;
  private machineSpawnToken = 0;
  private machineBasePos = new THREE.Vector3(0, 0, -0.15);
  private machineBounceSpring = new SpringValue(0, 320, 15);
  private pedestalRingMesh: THREE.Mesh | null = null;
  private revealBeamMesh: THREE.Mesh | null = null;
  private revealBeamMat: THREE.MeshBasicMaterial | null = null;
  private fairyBulbs: Array<{ mat: THREE.MeshStandardMaterial; phase: number }> = [];
  private orbitCapsules: Array<{ pivot: THREE.Group; phase: number; radius: number; baseY: number }> = [];
  private ambientMotes: Array<{ mesh: THREE.Mesh; basePos: THREE.Vector3; phase: number; speed: number }> = [];
  private cheerCats: Array<{ actor: AnimatedActor3D; baseY: number; phase: number; jumpSpring: SpringValue; excitedTimer: number }> = [];
  private decorActors: AnimatedActor3D[] = [];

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

  private readonly counterResources: Array<THREE.BufferGeometry | THREE.Material | THREE.Texture> = [];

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
    this.scene.background = new THREE.Color('#7ec8f2');
    this.scene.fog = null;

    this.camera = new THREE.PerspectiveCamera(34, 390 / 844, 0.1, 45);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.lookAtTarget);

    this.lightRig = createCozyLightRig(this.scene, {
      keyColor: '#fff3d6',
      keyIntensity: 2.15,
      keyPosition: [5.5, 8.2, 5.5],
      hemiSkyColor: '#d0ebff',
      hemiGroundColor: '#825236',
      hemiIntensity: 0.72,
      rimColor: '#ffb8da',
      rimIntensity: 0.62,
      rimPosition: [-4.5, 4.2, -4.2],
      environmentIntensity: 0.36,
      castShadow: true,
    });

    this.environmentGroup.name = 'gacha-counter-group';
    this.machineGroup.name = 'gacha-machine-group';
    this.orbitGroup.name = 'gacha-orbit-group';
    this.revealGroup.name = 'gacha-reveal-group';
    this.previewGroup.name = 'gacha-preview-group';
    this.fxGroup.name = 'gacha-fx-group';
    this.scene.add(
      this.environmentGroup,
      this.machineGroup,
      this.orbitGroup,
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
    this.spawnCheerCats();
    this.spawnBoutiqueDecor();
  }

  private buildSunlitCounterNook(): void {
    const woodTex = createWoodPlankTexture('#cf9257', '#824c27', '#542d14');
    const poolTex = createLightPoolTexture('rgba(255, 244, 198, 0.42)', 'rgba(255, 212, 138, 0.14)');

    const woodTop = createCozyWoodMaterial({ color: '#ffffff', roughness: 0.38 });
    woodTop.map = woodTex;
    const woodTrim = createCozyWoodMaterial({ color: '#7d4624', roughness: 0.44 });
    const walnutUnder = createCozyWoodMaterial({ color: '#593018', roughness: 0.56 });
    const velvetMat = createCozyClayMaterial({ color: '#ff6ea1', roughness: 0.54 });
    const creamMat = createCozyClayMaterial({ color: '#fff3df', roughness: 0.32 });
    const goldMat = createCozyMetalMaterial({ color: '#f5c542', roughness: 0.22 });
    const pastelBaseMat = createCozyClayMaterial({ color: '#6fd3ff', roughness: 0.42 });

    // Floating 3/4 beveled octagonal toybox island (ZERO boxy wall behind the machine!)
    const islandTopGeo = new THREE.CylinderGeometry(2.55, 2.48, 0.22, 32);
    const islandTop = new THREE.Mesh(islandTopGeo, woodTop);
    islandTop.position.set(0, -0.11, 0.18);
    islandTop.receiveShadow = true;
    islandTop.castShadow = true;

    const islandBodyGeo = new THREE.CylinderGeometry(2.48, 1.98, 0.54, 32);
    const islandBody = new THREE.Mesh(islandBodyGeo, woodTrim);
    islandBody.position.set(0, -0.49, 0.18);
    islandBody.receiveShadow = true;
    islandBody.castShadow = true;

    const islandBottomGeo = new THREE.CylinderGeometry(1.98, 1.56, 0.18, 32);
    const islandBottom = new THREE.Mesh(islandBottomGeo, walnutUnder);
    islandBottom.position.set(0, -0.84, 0.18);

    const brassRimGeo = new THREE.TorusGeometry(2.53, 0.055, 12, 48);
    const brassRim = new THREE.Mesh(brassRimGeo, goldMat);
    brassRim.rotation.x = Math.PI / 2;
    brassRim.position.set(0, -0.02, 0.18);

    const skyCollarGeo = new THREE.TorusGeometry(2.26, 0.048, 10, 42);
    const skyCollar = new THREE.Mesh(skyCollarGeo, pastelBaseMat);
    skyCollar.rotation.x = Math.PI / 2;
    skyCollar.position.set(0, -0.44, 0.18);

    // Floating fluffy toy-sky clouds drifting behind the island
    const cloudGeo = new THREE.SphereGeometry(0.45, 14, 10);
    const cloudMat = createCozyClayMaterial({ color: '#ffffff', roughness: 0.92, emissive: '#e8f5ff', emissiveIntensity: 0.22 });
    const addCloud = (cx: number, cy: number, cz: number, s: number) => {
      const g = new THREE.Group();
      const c1 = new THREE.Mesh(cloudGeo, cloudMat);
      const c2 = new THREE.Mesh(cloudGeo, cloudMat);
      c2.scale.setScalar(0.72);
      c2.position.set(0.42, -0.08, 0.02);
      const c3 = new THREE.Mesh(cloudGeo, cloudMat);
      c3.scale.setScalar(0.66);
      c3.position.set(-0.38, -0.10, -0.04);
      g.add(c1, c2, c3);
      g.scale.set(s * 1.25, s * 0.72, s * 0.78);
      g.position.set(cx, cy, cz);
      this.environmentGroup.add(g);
    };
    addCloud(-2.9, 2.55, -3.6, 0.92);
    addCloud(2.75, 1.48, -4.2, 0.72);
    addCloud(-0.4, 3.25, -4.8, 0.66);

    // Warm sunlit pool across the top of the island
    const poolGeo = new THREE.CircleGeometry(2.15, 32);
    const poolMat = new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      depthWrite: false,
    });
    const pool = new THREE.Mesh(poolGeo, poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, 0.005, 0.18);

    // Plush velvet turntable dais + glowing brass spinning rune ring under machine
    const daisGeo = new THREE.CylinderGeometry(1.16, 1.24, 0.085, 32);
    const dais = new THREE.Mesh(daisGeo, woodTrim);
    dais.position.set(0, 0.042, -0.15);
    dais.receiveShadow = true;
    dais.castShadow = true;

    const velvetPadGeo = new THREE.CylinderGeometry(1.06, 1.08, 0.032, 32);
    const velvetPad = new THREE.Mesh(velvetPadGeo, velvetMat);
    velvetPad.position.set(0, 0.086, -0.15);
    velvetPad.receiveShadow = true;

    const ringGeo = new THREE.TorusGeometry(1.12, 0.042, 10, 42);
    const pedestalRing = new THREE.Mesh(ringGeo, goldMat);
    pedestalRing.rotation.x = Math.PI / 2;
    pedestalRing.position.set(0, 0.098, -0.15);
    this.pedestalRingMesh = pedestalRing;

    // Decorative glowing fairy bulbs ringing the outer brass rim
    const bulbGeo = new THREE.SphereGeometry(0.068, 10, 8);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const bulbMat = createCozyClayMaterial({
        color: '#fff2ae',
        emissive: '#ffc947',
        emissiveIntensity: 0.9,
        roughness: 0.2,
      });
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(Math.cos(a) * 2.52, -0.02, 0.18 + Math.sin(a) * 2.52);
      this.environmentGroup.add(bulb);
      this.fairyBulbs.push({ mat: bulbMat, phase: i * 0.55 });
      this.counterResources.push(bulbMat);
    }

    // Decorative woven basket with 3 glossy stacked pastel capsules tucked back-left behind Tabby
    const basketGeo = new THREE.CylinderGeometry(0.46, 0.36, 0.24, 20);
    const basket = new THREE.Mesh(basketGeo, woodTop);
    basket.position.set(-1.58, 0.12, -0.05);
    basket.castShadow = true;
    basket.receiveShadow = true;
    const basketRimGeo = new THREE.TorusGeometry(0.45, 0.042, 8, 22);
    const basketRim = new THREE.Mesh(basketRimGeo, woodTrim);
    basketRim.rotation.x = Math.PI / 2;
    basketRim.position.set(-1.58, 0.24, -0.05);
    this.environmentGroup.add(basket, basketRim);

    const decoCapGeo = new THREE.SphereGeometry(0.145, 16, 12);
    const decoCapCols = ['#ff69a1', '#38e0a1', '#5eb5ff'];
    const decoCapPos: Array<[number, number, number]> = [
      [-1.70, 0.26, -0.09],
      [-1.44, 0.27, 0.01],
      [-1.57, 0.34, -0.17],
    ];
    for (let i = 0; i < 3; i++) {
      const capMat = createCozyClayMaterial({ color: decoCapCols[i], roughness: 0.20 });
      const cap = new THREE.Mesh(decoCapGeo, capMat);
      cap.position.set(...decoCapPos[i]);
      cap.castShadow = true;
      this.environmentGroup.add(cap);
      this.counterResources.push(capMat);
    }

    // Glossy capsule pair on the right side
    const rightCapGeo = new THREE.SphereGeometry(0.135, 14, 12);
    for (let i = 0; i < 2; i++) {
      const capMat = createCozyClayMaterial({
        color: i === 0 ? '#ffd452' : '#c082ff',
        roughness: 0.18,
      });
      const c = new THREE.Mesh(rightCapGeo, capMat);
      c.position.set(1.26 + i * 0.28, 0.135, 0.62 - i * 0.18);
      c.castShadow = true;
      this.environmentGroup.add(c);
      this.counterResources.push(capMat);
    }

    // Orbiting glossy pastel capsule carousel framing the machine's upper dome
    const orbitCapGeo = new THREE.SphereGeometry(0.118, 14, 12);
    const orbitSeamGeo = new THREE.TorusGeometry(0.12, 0.014, 6, 18);
    const orbitCols = ['#ffd24a', '#48e0a4', '#ff70a6', '#5cb8ff', '#bd80ff'];
    for (let i = 0; i < 8; i++) {
      const pivot = new THREE.Group();
      const topMat = createCozyClayMaterial({ color: orbitCols[i % orbitCols.length], roughness: 0.18 });
      const topHalf = new THREE.Mesh(orbitCapGeo, topMat);
      const botHalf = new THREE.Mesh(orbitCapGeo, creamMat);
      topHalf.scale.set(0.86, 0.76, 0.86);
      topHalf.position.y = 0.032;
      botHalf.scale.set(0.86, 0.76, 0.86);
      botHalf.position.y = -0.032;
      const seam = new THREE.Mesh(orbitSeamGeo, goldMat);
      seam.scale.setScalar(0.86);
      seam.rotation.x = Math.PI / 2;
      pivot.add(topHalf, botHalf, seam);
      this.orbitGroup.add(pivot);
      this.orbitCapsules.push({
        pivot,
        phase: (i / 8) * Math.PI * 2,
        radius: 2.18 + (i % 2) * 0.14,
        baseY: 1.08 + (i % 3) * 0.24,
      });
      this.counterResources.push(topMat);
    }

    // Radiant reveal light-beam cone (visible during capsule open!)
    const revBeamGeo = new THREE.CylinderGeometry(0.18, 1.35, 3.6, 20, 1, true);
    this.revealBeamMat = new THREE.MeshBasicMaterial({
      color: '#ffe685',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.revealBeamMesh = new THREE.Mesh(revBeamGeo, this.revealBeamMat);
    this.revealBeamMesh.position.set(0, 1.8, 1.30);
    this.revealBeamMesh.visible = false;
    this.fxGroup.add(this.revealBeamMesh);

    // Floating ambient golden dust sparkles
    const moteGeo = new THREE.OctahedronGeometry(0.038, 0);
    const moteMat = new THREE.MeshBasicMaterial({
      color: '#fff4bd',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    for (let i = 0; i < 20; i++) {
      const m = new THREE.Mesh(moteGeo, moteMat);
      const basePos = new THREE.Vector3(
        -2.2 + ((i * 1.13) % 4.4),
        0.55 + ((i * 0.59) % 2.9),
        -1.2 + ((i * 0.77) % 2.3),
      );
      m.position.copy(basePos);
      this.environmentGroup.add(m);
      this.ambientMotes.push({
        mesh: m,
        basePos,
        phase: i * 0.85,
        speed: 0.6 + (i % 4) * 0.16,
      });
    }

    this.environmentGroup.add(
      islandTop,
      islandBody,
      islandBottom,
      brassRim,
      skyCollar,
      pool,
      dais,
      velvetPad,
      pedestalRing,
    );

    this.counterResources.push(
      woodTex,
      poolTex,
      woodTop,
      woodTrim,
      walnutUnder,
      velvetMat,
      creamMat,
      goldMat,
      pastelBaseMat,
      cloudGeo,
      cloudMat,
      poolMat,
      moteMat,
      this.revealBeamMat,
      islandTopGeo,
      islandBodyGeo,
      islandBottomGeo,
      brassRimGeo,
      skyCollarGeo,
      poolGeo,
      daisGeo,
      velvetPadGeo,
      ringGeo,
      bulbGeo,
      basketGeo,
      basketRimGeo,
      decoCapGeo,
      rightCapGeo,
      orbitCapGeo,
      orbitSeamGeo,
      revBeamGeo,
      moteGeo,
    );
  }

  private spawnMachine(): void {
    const token = ++this.machineSpawnToken;
    const machinePos = new THREE.Vector3(0, 0.085, -0.15);
    this.machineBasePos.copy(machinePos);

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
        glb.root.traverse((n) => {
          if ((n as THREE.Mesh).isMesh) {
            n.castShadow = true;
            n.receiveShadow = true;
          }
        });
        this.machineActor?.dispose();
        this.machineGroup.add(glb.root);
        this.machineActor = glb;
      });
    }
  }

  private spawnCheerCats(): void {
    const specs: Array<{ id: string; x: number; z: number; yaw: number; scale: number; phase: number }> = [
      { id: 'cat_tabby', x: -1.16, z: 0.96, yaw: 0.48, scale: 0.72, phase: 0.0 },
      { id: 'cat_berry', x: 1.18, z: 0.74, yaw: -0.42, scale: 0.70, phase: 1.7 },
    ];
    for (const sp of specs) {
      if (!hasReady3DModel(sp.id)) continue;
      void trySpawnActor3D(sp.id, new THREE.Vector3(sp.x, 0, sp.z), {
        targetHeightUnits: sp.scale,
        contactShadow: true,
      }).then((actor) => {
        if (!actor) return;
        if (this.disposed) {
          actor.dispose();
          return;
        }
        actor.root.traverse((n) => {
          if ((n as THREE.Mesh).isMesh) {
            n.castShadow = true;
            n.receiveShadow = true;
          }
        });
        actor.root.rotation.y = sp.yaw;
        actor.playClip('idle', 0.15, false);
        this.environmentGroup.add(actor.root);
        this.cheerCats.push({
          actor,
          baseY: 0,
          phase: sp.phase,
          jumpSpring: new SpringValue(0, 290, 15),
          excitedTimer: 0,
        });
      });
    }
  }

  private spawnBoutiqueDecor(): void {
    // Keep Gacha Boutique crisp & artifact-free (2 live cheering TripoSG cats + capsule basket + fairy lights + orbiting carousel)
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
    this.camera.fov = aspect < 0.56 ? 45 : aspect < 0.78 ? 39 : 34;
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

    for (const c of this.cheerCats) {
      c.jumpSpring.position = 0.22;
      c.jumpSpring.velocity = 1.4;
      c.excitedTimer = 2.6;
      c.actor.playClip('happy', 0.12, false);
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

    // Subtle idle camera drift + juicy pull zoom punch-in
    const pull = this.activePull;
    const zoomOffset =
      pull && pull.stage !== 'done'
        ? pull.stage === 'crank'
          ? -0.35
          : pull.stage === 'drop' || pull.stage === 'wobble'
            ? -0.78
            : -0.52
        : 0;
    const shakeAmp =
      pull && pull.stage === 'wobble'
        ? 0.032
        : pull && pull.stage === 'crank'
          ? 0.02
          : 0;
    const tilt = gyroTilt.getTilt();
    this.camera.position.set(
      this.baseCamPos.x + tilt.x * 0.72 + Math.sin(elapsedSec * 0.42) * 0.05 + Math.sin(elapsedSec * 42) * shakeAmp,
      this.baseCamPos.y + tilt.y * 0.36 + Math.cos(elapsedSec * 0.34) * 0.025 + Math.cos(elapsedSec * 36) * shakeAmp * 0.5,
      this.baseCamPos.z + zoomOffset,
    );
    this.camera.lookAt(
      this.lookAtTarget.x + tilt.x * 0.14,
      this.lookAtTarget.y + tilt.y * 0.08,
      this.lookAtTarget.z,
    );
    this.camera.updateMatrixWorld();

    // Animate fairy lights twinkling softly in warm waves
    for (const b of this.fairyBulbs) {
      b.mat.emissiveIntensity = 0.72 + Math.sin(elapsedSec * 2.4 + b.phase) * 0.35;
    }

    // Animate ambient golden dust sparkles
    for (const m of this.ambientMotes) {
      const mt = elapsedSec * m.speed + m.phase;
      m.mesh.position.set(
        m.basePos.x + Math.sin(mt) * 0.16,
        m.basePos.y + Math.cos(mt * 1.1) * 0.14,
        m.basePos.z + Math.sin(mt * 0.7) * 0.10,
      );
      m.mesh.rotation.y = mt * 1.6;
      m.mesh.rotation.x = mt;
    }

    // Animate orbiting glossy pastel capsule carousel (faster + wider during pulls!)
    const orbitSpeed = pull && pull.stage !== 'done' ? 2.6 : 0.62;
    const orbitExpand = pull && pull.stage !== 'done' ? 1.16 : 1.0;
    for (const oc of this.orbitCapsules) {
      const a = elapsedSec * orbitSpeed + oc.phase;
      oc.pivot.position.set(
        Math.cos(a) * oc.radius * orbitExpand,
        oc.baseY + Math.sin(elapsedSec * 2.1 + oc.phase) * 0.08,
        -0.15 + Math.sin(a) * oc.radius * 0.78 * orbitExpand,
      );
      oc.pivot.rotation.y = -a + elapsedSec * 0.8;
      oc.pivot.rotation.z = Math.sin(elapsedSec * 1.6 + oc.phase) * 0.25;
    }

    // Spin brass pedestal ring
    if (this.pedestalRingMesh) {
      this.pedestalRingMesh.rotation.z += dtSec * (pull && pull.stage !== 'done' ? 3.5 : 0.45);
    }

    // Expressive machine idle breathing + crank/dispense squash-and-stretch (works on GLB too!)
    if (this.machineActor) {
      const bounceY = Math.max(0, this.machineBounceSpring.step(dtSec));
      let sx = 1 + Math.sin(elapsedSec * 2.1) * 0.015;
      let sy = 1 - Math.sin(elapsedSec * 2.1) * 0.018;
      let rotZ = Math.sin(elapsedSec * 0.9) * 0.012;
      let rotY = Math.sin(elapsedSec * 0.55) * 0.045;

      if (pull && pull.stage === 'crank') {
        const w = Math.sin(elapsedSec * 36);
        sx = 1.07 + w * 0.02;
        sy = 0.91 - w * 0.02;
        rotZ = w * 0.075;
        rotY = w * 0.09;
      } else if (pull && pull.stage === 'drop') {
        sx = 0.95;
        sy = 1.07;
        rotZ = Math.sin(elapsedSec * 18) * 0.04;
      }

      this.machineActor.root.position.set(
        this.machineBasePos.x,
        this.machineBasePos.y + bounceY,
        this.machineBasePos.z,
      );
      this.machineActor.root.scale.set(sx, sy, sx);
      this.machineActor.root.rotation.set(0, rotY, rotZ);
      this.machineActor.update(dtSec);
    }
    if (this.machineClipReturnSec > 0 && this.machineActor) {
      this.machineClipReturnSec -= dtSec;
      if (this.machineClipReturnSec <= 0) {
        this.machineClipReturnSec = 0;
        this.machineActor.mixer.timeScale = 1;
        this.machineActor.playClip('idle', 0.22, false);
      }
    }

    this.heroCapsuleActor?.update(dtSec);

    // Animate live cheering TripoSG cats hugging the gacha machine!
    for (const c of this.cheerCats) {
      const jy = Math.max(0, c.jumpSpring.step(dtSec));
      const idleHop = c.excitedTimer > 0 ? Math.abs(Math.sin(elapsedSec * 9.5 + c.phase)) * 0.14 : Math.sin(elapsedSec * 2.2 + c.phase) * 0.012;
      c.actor.root.position.y = c.baseY + jy + Math.max(0, idleHop);
      c.actor.update(dtSec);
      if (c.excitedTimer > 0) {
        c.excitedTimer -= dtSec;
        if (c.excitedTimer <= 0) {
          c.excitedTimer = 0;
          c.actor.playClip('idle', 0.25, false);
        }
      }
    }

    if (this.previewActor) {
      const s = Math.max(0.01, this.previewScaleSpring.step(dtSec));
      this.previewActor.root.scale.setScalar(s);
      this.previewActor.root.position.y = 0.56 + Math.sin(elapsedSec * 2.2) * 0.04;
      this.previewActor.root.rotation.y += dtSec * 0.85;
      this.previewActor.update(dtSec);
    }

    // Pull animation timeline state machine
    if (pull && pull.stage !== 'done') {
      pull.elapsedSec += dtSec;

      if (!pull.dispenseTriggered && pull.elapsedSec >= pull.dropStartSec) {
        pull.dispenseTriggered = true;
        pull.stage = 'drop';
        this.machineBounceSpring.position = 0.18;
        this.machineBounceSpring.velocity = 1.6;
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
        this.heroCapsuleActor.root.position.y += Math.sin(u * Math.PI) * 0.36;
        this.heroCapsuleActor.root.rotation.x = u * Math.PI * 2;
      }

      if (pull.stage === 'drop' && pull.elapsedSec >= pull.wobbleStartSec) {
        pull.stage = 'wobble';
        if (this.heroCapsuleActor) {
          this.heroCapsuleActor.root.rotation.x = 0;
          this.heroCapsuleActor.mixer.timeScale = this.fastMode ? 3.4 : 1.8;
          this.heroCapsuleActor.playClip('wobble', 0.06, true);
        }
      }

      if (pull.stage === 'wobble' && this.heroCapsuleActor) {
        this.heroCapsuleActor.root.rotation.z = Math.sin(elapsedSec * 28) * 0.24;
      }

      if (pull.stage === 'wobble' && pull.elapsedSec >= pull.openStartSec) {
        pull.stage = 'open';
        if (this.heroCapsuleActor) {
          this.heroCapsuleActor.root.rotation.z = 0;
          this.heroCapsuleActor.mixer.timeScale = this.fastMode ? 3.2 : 1.6;
          this.heroCapsuleActor.playClip('open', 0.05, true);
        }
        if (this.revealBeamMesh && this.revealBeamMat) {
          this.revealBeamMesh.visible = true;
          this.revealBeamMat.color.set(RARITY_COLOR_HEX[pull.highestRarity]);
          this.revealBeamMat.opacity = 0.34;
        }
        this.spawnOpenSparkles(this.heroCapsuleLandPos, pull.highestRarity);
        if (pull.previewItemId) {
          this.setPreviewItem(pull.previewItemId, pull.highestRarity);
        }
      }

      if (this.revealBeamMesh && this.revealBeamMat && this.revealBeamMesh.visible) {
        this.revealBeamMesh.rotation.y += dtSec * 1.4;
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
    } else {
      if (this.revealBeamMesh && this.revealBeamMat && this.revealBeamMesh.visible && !this.previewActor) {
        this.revealBeamMesh.visible = false;
        this.revealBeamMat.opacity = 0;
      }
      if (this.rainbowHaloMesh.visible) {
        const hue = (elapsedSec * 0.45) % 1;
        this.rainbowHaloMat.color.setHSL(hue, 0.8, 0.68);
        this.rainbowHaloMesh.rotation.z += dtSec * 1.1;
      }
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
      return { xPct: 71.5, yPct: 68.5, leftPx: 0, topPx: 0 };
    }
    this.camera.updateMatrixWorld();
    const crankWorld = new THREE.Vector3(0.68, 0.72, 0.22);
    if (this.machineActor) {
      crankWorld.copy(this.machineActor.root.position).add(new THREE.Vector3(0.68, 0.66, 0.22));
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
    for (const c of this.cheerCats) c.actor.dispose();
    this.cheerCats = [];
    for (const d of this.decorActors) d.dispose();
    this.decorActors = [];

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
