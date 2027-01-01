import * as THREE from 'three';
import { hasReady3DModel } from '../assets/modelRegistry.ts';
import { getBiomeEncounter } from '../battle/catalog.ts';
import type { BattleActorState, BattleRank, BattleSide, BattleState } from '../battle/types.ts';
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

export interface BattleSceneMetrics {
  width: number;
  height: number;
  drawCalls: number;
  triangles: number;
  biomeIndex: number;
  playerActorCount: number;
  enemyActorCount: number;
  activeActorId: string | null;
}

interface HitFlashEntry {
  mat: THREE.MeshStandardMaterial;
  baseEmissive: THREE.Color;
  baseEmissiveIntensity: number;
}

interface BattleActorVisual {
  actorId: string;
  catId: string;
  side: BattleSide;
  rank: BattleRank;
  isBoss: boolean;
  alive: boolean;
  actor: AnimatedActor3D;
  bossCrown: THREE.Group | null;
  bossAuraRing: THREE.Mesh | null;
  xSpring: SpringValue;
  zSpring: SpringValue;
  lungeOffset: number;
  lungeDir: number;
  hitFlashTimerSec: number;
  hitFlashActive: boolean;
  hitFlashSaved: HitFlashEntry[];
  hitShakeTimerSec: number;
  clipReturnTimerSec: number;
  baseScale: number;
  spawnToken: number;
}

interface ImpactSpark {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  active: boolean;
  elapsedSec: number;
  lifeSec: number;
  vx: number;
  vy: number;
  vz: number;
}

const PLAYER_RANK_X: Record<BattleRank, number> = {
  1: -1.15,
  2: -2.15,
  3: -3.15,
  4: -4.15,
};

const ENEMY_RANK_X: Record<BattleRank, number> = {
  1: 1.15,
  2: 2.15,
  3: 3.15,
  4: 4.15,
};

function getSlotX(side: BattleSide, rank: BattleRank): number {
  return side === 'player' ? PLAYER_RANK_X[rank] : ENEMY_RANK_X[rank];
}

function createBossCrownMesh(): THREE.Group {
  const crown = new THREE.Group();
  crown.name = 'battle-boss-crown';

  const goldMat = createCozyMetalMaterial({
    color: '#ffd147',
    roughness: 0.22,
    metalness: 0.82,
    emissive: '#6e4500',
    emissiveIntensity: 0.35,
  });
  const gemMat = createCozyClayMaterial({
    color: '#c92a54',
    emissive: '#941134',
    emissiveIntensity: 0.55,
    roughness: 0.25,
  });

  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.16, 0.09, 14),
    goldMat,
  );
  crown.add(band);

  const spikeGeo = new THREE.ConeGeometry(0.045, 0.13, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spike = new THREE.Mesh(spikeGeo, goldMat);
    spike.position.set(Math.cos(a) * 0.145, 0.095, Math.sin(a) * 0.145);
    crown.add(spike);
  }

  const frontGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.052, 0), gemMat);
  frontGem.position.set(0, 0.02, 0.175);
  crown.add(frontGem);

  return crown;
}

export class BattleScene3D implements SecondaryStageController {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly baseCamPos = new THREE.Vector3(0, 2.35, 7.6);
  private readonly lookAtTarget = new THREE.Vector3(0, 0.72, 0);
  private readonly lightRig: CozyLightRig;
  private readonly spotLight: THREE.SpotLight;
  private readonly clashLight: THREE.PointLight;

  private readonly stageGroup = new THREE.Group();
  private readonly pedestalsGroup = new THREE.Group();
  private readonly actorsGroup = new THREE.Group();
  private readonly fxGroup = new THREE.Group();

  private readonly floorMat: THREE.MeshStandardMaterial;
  private readonly backdropMat: THREE.MeshStandardMaterial;
  private readonly pillarAccentMat: THREE.MeshStandardMaterial;
  private readonly playerPedestalMats: THREE.MeshStandardMaterial[] = [];
  private readonly enemyPedestalMats: THREE.MeshStandardMaterial[] = [];

  private readonly turnRingMesh: THREE.Mesh;
  private readonly turnRingMat: THREE.MeshBasicMaterial;

  private readonly sparkGeo: THREE.OctahedronGeometry;
  private readonly sparks: ImpactSpark[] = [];

  private readonly visuals = new Map<string, BattleActorVisual>();
  private readonly staticGeos: THREE.BufferGeometry[] = [];
  private readonly staticMats: THREE.Material[] = [];

  private currentBiomeIndex = 1;
  private activeActorId: string | null = null;
  private cameraShakeTimerSec = 0;
  private cameraShakeIntensity = 0;
  private stageRef: SharedSecondaryStage3D | null = null;
  private width = 0;
  private height = 0;
  private disposed = false;

  constructor() {
    this.scene = new THREE.Scene();
    const initialEnc = getBiomeEncounter(1);
    this.scene.background = new THREE.Color(initialEnc.themePalette.skyHex);
    this.scene.fog = new THREE.FogExp2(initialEnc.themePalette.fogHex, 0.048);

    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 45);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.lookAtTarget);

    this.lightRig = createCozyLightRig(this.scene, {
      keyColor: '#ffe7c2',
      keyIntensity: 1.55,
      keyPosition: [2.4, 6.2, 5.4],
      hemiSkyColor: '#98b4e8',
      hemiGroundColor: '#291a16',
      hemiIntensity: 0.56,
      rimColor: '#ffbe6b',
      rimIntensity: 0.85,
      rimPosition: [-4.5, 3.8, -3.5],
      environmentIntensity: 0.24,
      castShadow: true,
    });

    this.spotLight = new THREE.SpotLight('#fff0cf', 2.8, 18, Math.PI * 0.28, 0.58, 1.2);
    this.spotLight.position.set(0, 6.4, 2.2);
    this.spotLight.target.position.set(0, 0, 0);
    this.scene.add(this.spotLight, this.spotLight.target);

    this.clashLight = new THREE.PointLight('#ffcf66', 0.9, 6.5, 1.8);
    this.clashLight.position.set(0, 1.6, 0.8);
    this.scene.add(this.clashLight);

    this.stageGroup.name = 'battle-stage-group';
    this.pedestalsGroup.name = 'battle-pedestals-group';
    this.actorsGroup.name = 'battle-actors-group';
    this.fxGroup.name = 'battle-fx-group';
    this.scene.add(
      this.stageGroup,
      this.pedestalsGroup,
      this.actorsGroup,
      this.fxGroup,
    );

    // Stage floor slab
    this.floorMat = createCozyWoodMaterial({
      color: initialEnc.themePalette.floorHex,
      roughness: 0.62,
      maxChannel: 0.72,
    });
    const floorGeo = new THREE.BoxGeometry(11.6, 0.4, 4.6);
    const floorMesh = new THREE.Mesh(floorGeo, this.floorMat);
    floorMesh.position.set(0, -0.2, 0);
    floorMesh.receiveShadow = true;
    this.stageGroup.add(floorMesh);
    this.staticGeos.push(floorGeo);
    this.staticMats.push(this.floorMat);

    // Atmospheric Darkest Dungeon arched corridor backdrop
    this.backdropMat = createCozyClayMaterial({
      color: initialEnc.themePalette.skyHex,
      roughness: 0.92,
      maxChannel: 0.55,
    });
    const wallGeo = new THREE.PlaneGeometry(16, 7.5);
    const wallMesh = new THREE.Mesh(wallGeo, this.backdropMat);
    wallMesh.position.set(0, 2.8, -2.5);
    this.stageGroup.add(wallMesh);
    this.staticGeos.push(wallGeo);
    this.staticMats.push(this.backdropMat);

    this.pillarAccentMat = createCozyClayMaterial({
      color: initialEnc.themePalette.accentHex,
      emissive: initialEnc.themePalette.accentHex,
      emissiveIntensity: 0.35,
      roughness: 0.45,
    });
    this.staticMats.push(this.pillarAccentMat);

    const pillarMat = createCozyClayMaterial({
      color: '#2c222e',
      roughness: 0.82,
      maxChannel: 0.5,
    });
    this.staticMats.push(pillarMat);

    // Ornate Darkest Dungeon arched stone corridor pillars, tapered fabric banners & glowing braziers
    const pillarGeo = new THREE.BoxGeometry(0.46, 4.3, 0.46);
    const capGeo = new THREE.BoxGeometry(0.62, 0.18, 0.62);
    const bannerGeo = new THREE.BoxGeometry(0.48, 1.55, 0.05);
    const archGeo = new THREE.TorusGeometry(1.15, 0.14, 8, 18, Math.PI);
    const brazierCupGeo = new THREE.CylinderGeometry(0.18, 0.10, 0.18, 10);
    const flameGeo = new THREE.SphereGeometry(0.14, 10, 8);
    const trimGoldMat = createCozyMetalMaterial({ color: '#c89b45', roughness: 0.34 });
    const flameMat = createCozyClayMaterial({
      color: '#ffe27a',
      emissive: '#ff8a1f',
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    const carpetMat = createCozyClayMaterial({ color: '#5c1f35', roughness: 0.85, maxChannel: 0.55 });
    const carpetGeo = new THREE.BoxGeometry(10.8, 0.03, 1.9);
    const carpetMesh = new THREE.Mesh(carpetGeo, carpetMat);
    carpetMesh.position.set(0, 0.005, 0);
    carpetMesh.receiveShadow = true;
    this.stageGroup.add(carpetMesh);
    this.staticGeos.push(pillarGeo, capGeo, bannerGeo, archGeo, brazierCupGeo, flameGeo, carpetGeo);
    this.staticMats.push(trimGoldMat, flameMat, carpetMat);

    // Atmospheric stained-glass glowing lancet windows between pillars + warm point lights!
    const winGlassMat = new THREE.MeshBasicMaterial({
      color: '#ffd98a',
      transparent: true,
      opacity: 0.24,
    });
    const winFrameGeo = new THREE.BoxGeometry(0.08, 2.1, 0.06);
    const winPaneGeo = new THREE.PlaneGeometry(1.18, 2.05);
    const flameHaloGeo = new THREE.SphereGeometry(0.32, 10, 8);
    const flameHaloMat = new THREE.MeshBasicMaterial({
      color: '#ffae3d',
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.staticGeos.push(winFrameGeo, winPaneGeo, flameHaloGeo);
    this.staticMats.push(winGlassMat, flameHaloMat);

    for (const px of [-4.6, -2.3, 0, 2.3, 4.6]) {
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.set(px, 2.15, -1.9);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      const baseCap = new THREE.Mesh(capGeo, trimGoldMat);
      baseCap.position.set(px, 0.09, -1.9);
      const topCap = new THREE.Mesh(capGeo, trimGoldMat);
      topCap.position.set(px, 3.35, -1.9);
      this.stageGroup.add(pillar, baseCap, topCap);

      const banner = new THREE.Mesh(bannerGeo, this.pillarAccentMat);
      banner.position.set(px, 2.15, -1.62);
      const rod = new THREE.Mesh(capGeo, trimGoldMat);
      rod.scale.set(0.95, 0.35, 0.22);
      rod.position.set(px, 2.94, -1.60);
      this.stageGroup.add(banner, rod);

      if (px !== 0) {
        const cup = new THREE.Mesh(brazierCupGeo, trimGoldMat);
        cup.position.set(px, 1.25, -1.42);
        const flame = new THREE.Mesh(flameGeo, flameMat);
        flame.scale.set(0.9, 1.35, 0.9);
        flame.position.set(px, 1.44, -1.42);
        const halo = new THREE.Mesh(flameHaloGeo, flameHaloMat);
        halo.position.set(px, 1.48, -1.42);
        this.stageGroup.add(cup, flame, halo);
      }
      if (px < 4.6) {
        const midX = px + 1.15;
        const arch = new THREE.Mesh(archGeo, pillarMat);
        arch.position.set(midX, 2.95, -1.92);
        const pane = new THREE.Mesh(winPaneGeo, winGlassMat);
        pane.position.set(midX, 2.25, -2.42);
        const mullion = new THREE.Mesh(winFrameGeo, pillarMat);
        mullion.position.set(midX, 2.25, -2.38);
        this.stageGroup.add(arch, pane, mullion);
      }
    }
    const warmTorchL = new THREE.PointLight('#ffab42', 1.4, 7.5, 1.6);
    warmTorchL.position.set(-2.3, 1.65, -0.8);
    const warmTorchR = new THREE.PointLight('#ffab42', 1.4, 7.5, 1.6);
    warmTorchR.position.set(2.3, 1.65, -0.8);
    this.stageGroup.add(warmTorchL, warmTorchR);

    // Center clash threshold strip
    const stripGeo = new THREE.BoxGeometry(0.08, 0.02, 2.8);
    const stripMesh = new THREE.Mesh(stripGeo, this.pillarAccentMat);
    stripMesh.position.set(0, 0.01, 0);
    this.stageGroup.add(stripMesh);
    this.staticGeos.push(stripGeo);

    // 8 Rank Pedestals (4 Player left, 4 Enemy right)
    const pedGeo = new THREE.CylinderGeometry(0.44, 0.5, 0.09, 20);
    this.staticGeos.push(pedGeo);

    for (const rank of [1, 2, 3, 4] as const) {
      const pMat = createCozyClayMaterial({
        color: '#465878',
        roughness: 0.65,
        maxChannel: 0.72,
      });
      this.playerPedestalMats.push(pMat);
      this.staticMats.push(pMat);
      const pPed = new THREE.Mesh(pedGeo, pMat);
      pPed.position.set(PLAYER_RANK_X[rank], 0.045, 0);
      pPed.receiveShadow = true;
      this.pedestalsGroup.add(pPed);

      const eMat = createCozyClayMaterial({
        color: '#6e3645',
        roughness: 0.65,
        maxChannel: 0.72,
      });
      this.enemyPedestalMats.push(eMat);
      this.staticMats.push(eMat);
      const ePed = new THREE.Mesh(pedGeo, eMat);
      ePed.position.set(ENEMY_RANK_X[rank], 0.045, 0);
      ePed.receiveShadow = true;
      this.pedestalsGroup.add(ePed);
    }

    // Active turn pulsing ring
    const ringGeo = new THREE.RingGeometry(0.48, 0.62, 28);
    this.turnRingMat = new THREE.MeshBasicMaterial({
      color: '#ffd95e',
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.turnRingMesh = new THREE.Mesh(ringGeo, this.turnRingMat);
    this.turnRingMesh.rotation.x = -Math.PI / 2;
    this.turnRingMesh.position.set(0, 0.098, 0);
    this.turnRingMesh.visible = false;
    this.fxGroup.add(this.turnRingMesh);
    this.staticGeos.push(ringGeo);
    this.staticMats.push(this.turnRingMat);

    // Pooled impact sparks
    this.sparkGeo = new THREE.OctahedronGeometry(0.075, 0);
    this.staticGeos.push(this.sparkGeo);
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#ffdf6b',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.visible = false;
      this.fxGroup.add(mesh);
      this.sparks.push({
        mesh,
        material: mat,
        active: false,
        elapsedSec: 0,
        lifeSec: 0.45,
        vx: 0,
        vy: 0,
        vz: 0,
      });
      this.staticMats.push(mat);
    }

    this.applyBiomeTheme(1);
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
    // Ensure all 8 ranks (-4.4 to +4.4) stay comfortably visible on narrow mobile portrait viewports
    if (aspect < 1.15) {
      this.camera.fov = 46;
      this.baseCamPos.set(0, 3.0, 10.6);
    } else if (aspect < 1.55) {
      this.camera.fov = 42;
      this.baseCamPos.set(0, 2.6, 8.8);
    } else {
      this.camera.fov = 38;
      this.baseCamPos.set(0, 2.35, 7.6);
    }
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.lookAtTarget);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  public onContextRestored(
    _renderer: THREE.WebGLRenderer,
    envTexture: THREE.Texture,
  ): void {
    this.scene.environment = envTexture;
  }

  private applyBiomeTheme(biomeIndex: number): void {
    this.currentBiomeIndex = biomeIndex;
    const enc = getBiomeEncounter(biomeIndex);
    const pal = enc.themePalette;

    this.scene.background = new THREE.Color(pal.skyHex);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.set(pal.fogHex);
    }
    this.floorMat.color.set(pal.floorHex);
    this.backdropMat.color.set(pal.skyHex);
    this.pillarAccentMat.color.set(pal.accentHex);
    this.pillarAccentMat.emissive.set(pal.accentHex);

    this.lightRig.rimLight.color.set(pal.accentHex);
    this.clashLight.color.set(pal.accentHex);
    this.spotLight.color.set('#fff2d4');
  }

  private spawnActorVisual(actorState: BattleActorState): BattleActorVisual {
    const startX = getSlotX(actorState.side, actorState.rank);
    const baseScale = actorState.isBoss ? 1.25 : 0.92;
    const facingY = actorState.side === 'player' ? Math.PI * 0.42 : -Math.PI * 0.42;

    const proc = spawnProceduralActor3D(
      actorState.catId,
      new THREE.Vector3(startX, 0.09, 0),
      {
        targetHeightUnits: 1.05,
        outline: true,
        contactShadow: true,
      },
    );
    proc.root.scale.setScalar(baseScale);
    proc.root.rotation.y = facingY;
    this.actorsGroup.add(proc.root);

    let bossCrown: THREE.Group | null = null;
    let bossAuraRing: THREE.Mesh | null = null;

    if (actorState.isBoss) {
      bossCrown = createBossCrownMesh();
      bossCrown.position.set(0, 1.08, 0.06);
      proc.root.add(bossCrown);

      const auraGeo = new THREE.RingGeometry(0.45, 0.64, 28);
      const auraMat = new THREE.MeshBasicMaterial({
        color: '#b8326a',
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      bossAuraRing = new THREE.Mesh(auraGeo, auraMat);
      bossAuraRing.rotation.x = -Math.PI / 2;
      bossAuraRing.position.set(0, 0.014, 0);
      proc.root.add(bossAuraRing);
    }

    const visual: BattleActorVisual = {
      actorId: actorState.id,
      catId: actorState.catId,
      side: actorState.side,
      rank: actorState.rank,
      isBoss: Boolean(actorState.isBoss),
      alive: actorState.hp > 0,
      actor: proc,
      bossCrown,
      bossAuraRing,
      xSpring: new SpringValue(startX, 240, 20),
      zSpring: new SpringValue(0, 240, 20),
      lungeOffset: 0,
      lungeDir: actorState.side === 'player' ? 1 : -1,
      hitFlashTimerSec: 0,
      hitFlashActive: false,
      hitFlashSaved: [],
      hitShakeTimerSec: 0,
      clipReturnTimerSec: 0,
      baseScale,
      spawnToken: 1,
    };

    if (typeof window !== 'undefined' && hasReady3DModel(actorState.catId)) {
      const token = visual.spawnToken;
      void trySpawnActor3D(
        actorState.catId,
        new THREE.Vector3(startX, 0.09, 0),
        { targetHeightUnits: 1.05, contactShadow: true },
      ).then((glbActor) => {
        if (!glbActor) return;
        const live = this.visuals.get(actorState.id);
        if (this.disposed || !live || live.spawnToken !== token) {
          glbActor.dispose();
          return;
        }
        const prevPos = live.actor.root.position.clone();
        live.actor.dispose();
        glbActor.root.position.copy(prevPos);
        glbActor.root.scale.setScalar(live.baseScale);
        glbActor.root.rotation.y = facingY;
        if (live.bossCrown) glbActor.root.add(live.bossCrown);
        if (live.bossAuraRing) glbActor.root.add(live.bossAuraRing);
        live.hitFlashActive = false;
        live.hitFlashSaved = [];
        this.actorsGroup.add(glbActor.root);
        live.actor = glbActor;
      });
    }

    return visual;
  }

  public syncBattleState(state: BattleState): void {
    if (this.disposed) return;

    if (this.currentBiomeIndex !== state.biomeIndex) {
      this.applyBiomeTheme(state.biomeIndex);
    }

    this.activeActorId = state.activeActorId;
    const nextIds = new Set(state.actors.map((a) => a.id));

    for (const [actorId, vis] of Array.from(this.visuals.entries())) {
      if (!nextIds.has(actorId)) {
        vis.spawnToken += 1;
        this.disposeBossDecor(vis);
        vis.actor.dispose();
        this.visuals.delete(actorId);
      }
    }

    for (const actorState of state.actors) {
      let vis = this.visuals.get(actorState.id);
      if (!vis || vis.catId !== actorState.catId) {
        if (vis) {
          vis.spawnToken += 1;
          this.disposeBossDecor(vis);
          vis.actor.dispose();
        }
        vis = this.spawnActorVisual(actorState);
        this.visuals.set(actorState.id, vis);
      }

      vis.rank = actorState.rank;
      vis.xSpring.target = getSlotX(actorState.side, actorState.rank);
      const wasAlive = vis.alive;
      vis.alive = actorState.hp > 0;

      if (!vis.alive) {
        if (wasAlive) {
          vis.actor.playClip('sleep', 0.12, true);
        }
        vis.actor.root.visible = false;
      } else {
        vis.actor.root.visible = true;
      }
    }

    // Highlight active turn pedestal
    const activeVis = state.activeActorId
      ? this.visuals.get(state.activeActorId)
      : undefined;
    if (activeVis && activeVis.alive) {
      this.turnRingMesh.visible = true;
      this.turnRingMesh.position.x = activeVis.xSpring.target;
      this.turnRingMat.color.set(
        activeVis.side === 'player' ? '#4de8a5' : '#ff6b7b',
      );
    } else {
      this.turnRingMesh.visible = false;
    }

    this.stageRef?.renderFrame();
  }

  private disposeBossDecor(vis: BattleActorVisual): void {
    if (vis.bossAuraRing) {
      vis.bossAuraRing.geometry.dispose();
      (vis.bossAuraRing.material as THREE.Material).dispose();
      vis.bossAuraRing.removeFromParent();
      vis.bossAuraRing = null;
    }
    if (vis.bossCrown) {
      vis.bossCrown.traverse((node) => {
        if ((node as THREE.Mesh).isMesh) {
          const m = node as THREE.Mesh;
          m.geometry.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => mat.dispose());
        }
      });
      vis.bossCrown.removeFromParent();
      vis.bossCrown = null;
    }
  }

  public triggerAttackVisual(
    attackerId: string,
    targetIds: readonly string[],
    isCrit = false,
  ): void {
    const attacker = this.visuals.get(attackerId);
    if (attacker && attacker.alive) {
      attacker.lungeOffset = 0.85;
      attacker.actor.playClip('skill', 0.08, true);
      attacker.clipReturnTimerSec = 0.65;
    }

    for (const targetId of targetIds) {
      const target = this.visuals.get(targetId);
      if (!target) continue;
      target.hitFlashTimerSec = 0.34;
      target.hitShakeTimerSec = 0.36;
      if (target.alive) {
        target.actor.playClip('wobble', 0.08, true);
        target.clipReturnTimerSec = 0.55;
      }
      this.spawnSparksAt(
        new THREE.Vector3(target.xSpring.position, 0.72, 0.2),
        isCrit ? 12 : 6,
        isCrit ? '#ffd94a' : '#ff8a6b',
      );
    }

    if (isCrit) {
      this.cameraShakeTimerSec = 0.28;
      this.cameraShakeIntensity = 0.12;
    }

    this.stageRef?.renderFrame();
  }

  private spawnSparksAt(
    origin: THREE.Vector3,
    count: number,
    colorHex: string,
  ): void {
    let spawned = 0;
    for (const spark of this.sparks) {
      if (spark.active) continue;
      const angle = (spawned / Math.max(1, count)) * Math.PI * 2;
      const speed = 1.4 + (spawned % 3) * 0.65;
      spark.active = true;
      spark.elapsedSec = 0;
      spark.lifeSec = 0.42 + (spawned % 2) * 0.14;
      spark.vx = Math.cos(angle) * speed;
      spark.vy = 1.1 + Math.abs(Math.sin(angle)) * 1.4;
      spark.vz = 0.45 * ((spawned % 2 === 0 ? 1 : -1));
      spark.material.color.set(colorHex);
      spark.material.opacity = 1;
      spark.mesh.position.copy(origin);
      spark.mesh.scale.setScalar(1);
      spark.mesh.visible = true;
      spawned++;
      if (spawned >= count) break;
    }
  }

  public onUpdate(dtSec: number, elapsedSec: number): void {
    if (this.disposed) return;

    // Pulse active turn ring
    if (this.turnRingMesh.visible) {
      const pulse = 1 + Math.sin(elapsedSec * 5.2) * 0.08;
      this.turnRingMesh.scale.setScalar(pulse);
    }

    // Update actors
    for (const vis of this.visuals.values()) {
      vis.actor.update(dtSec);

      const baseX = vis.xSpring.step(dtSec);
      const baseZ = vis.zSpring.step(dtSec);

      if (vis.lungeOffset > 0) {
        vis.lungeOffset = Math.max(0, vis.lungeOffset - dtSec * 3.1);
      }

      let shakeX = 0;
      if (vis.hitShakeTimerSec > 0) {
        vis.hitShakeTimerSec = Math.max(0, vis.hitShakeTimerSec - dtSec);
        shakeX = Math.sin(elapsedSec * 52) * 0.08 * (vis.hitShakeTimerSec / 0.36);
      }

      if (vis.hitFlashTimerSec > 0) {
        vis.hitFlashTimerSec = Math.max(0, vis.hitFlashTimerSec - dtSec);
        if (vis.hitFlashTimerSec > 0.08) {
          if (!vis.hitFlashActive) {
            vis.hitFlashActive = true;
            if (vis.hitFlashSaved.length === 0) {
              vis.actor.modelGroup.traverse((node) => {
                if (!(node as THREE.Mesh).isMesh) return;
                const mesh = node as THREE.Mesh;
                if (mesh.userData.isOutline) return;
                const mats = Array.isArray(mesh.material)
                  ? mesh.material
                  : [mesh.material];
                for (const m of mats) {
                  if (m && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
                    const std = m as THREE.MeshStandardMaterial;
                    vis.hitFlashSaved.push({
                      mat: std,
                      baseEmissive: std.emissive.clone(),
                      baseEmissiveIntensity: std.emissiveIntensity,
                    });
                  }
                }
              });
            }
            for (const entry of vis.hitFlashSaved) {
              entry.mat.emissive.set('#ff4d4d');
              entry.mat.emissiveIntensity = 0.65;
            }
          }
        } else if (vis.hitFlashActive) {
          vis.hitFlashActive = false;
          for (const entry of vis.hitFlashSaved) {
            entry.mat.emissive.copy(entry.baseEmissive);
            entry.mat.emissiveIntensity = entry.baseEmissiveIntensity;
          }
        }
      } else if (vis.hitFlashActive) {
        vis.hitFlashActive = false;
        for (const entry of vis.hitFlashSaved) {
          entry.mat.emissive.copy(entry.baseEmissive);
          entry.mat.emissiveIntensity = entry.baseEmissiveIntensity;
        }
      }

      if (vis.clipReturnTimerSec > 0) {
        vis.clipReturnTimerSec -= dtSec;
        if (vis.clipReturnTimerSec <= 0 && vis.alive) {
          vis.actor.playClip('idle', 0.18, false);
        }
      }

      if (vis.bossAuraRing) {
        vis.bossAuraRing.rotation.z = elapsedSec * 1.1;
      }

      const lungeX = Math.sin((vis.lungeOffset / 0.85) * Math.PI) * 0.9 * vis.lungeDir;
      vis.actor.root.position.set(baseX + lungeX + shakeX, 0.09, baseZ);

      if (vis.actorId === this.activeActorId && vis.alive) {
        this.turnRingMesh.position.x = baseX;
      }
    }

    // Update impact sparks
    for (const spark of this.sparks) {
      if (!spark.active) continue;
      spark.elapsedSec += dtSec;
      const tNorm = spark.elapsedSec / spark.lifeSec;
      if (tNorm >= 1) {
        spark.active = false;
        spark.mesh.visible = false;
        continue;
      }
      spark.mesh.position.x += spark.vx * dtSec;
      spark.mesh.position.y += spark.vy * dtSec;
      spark.mesh.position.z += spark.vz * dtSec;
      spark.vy -= 4.2 * dtSec;
      spark.material.opacity = 1 - tNorm;
      spark.mesh.scale.setScalar(1 - tNorm * 0.5);
    }

    // Subtle camera shake on crits
    if (this.cameraShakeTimerSec > 0) {
      this.cameraShakeTimerSec = Math.max(0, this.cameraShakeTimerSec - dtSec);
      const decay = this.cameraShakeTimerSec / 0.28;
      this.camera.position.set(
        this.baseCamPos.x + Math.sin(elapsedSec * 48) * this.cameraShakeIntensity * decay,
        this.baseCamPos.y + Math.cos(elapsedSec * 42) * this.cameraShakeIntensity * 0.6 * decay,
        this.baseCamPos.z,
      );
    } else {
      this.camera.position.copy(this.baseCamPos);
    }
    this.camera.lookAt(this.lookAtTarget);
  }

  public getMetrics(): BattleSceneMetrics {
    const info = this.stageRef?.getRenderer()?.info.render;
    let playerActorCount = 0;
    let enemyActorCount = 0;
    for (const vis of this.visuals.values()) {
      if (!vis.alive) continue;
      if (vis.side === 'player') playerActorCount++;
      else enemyActorCount++;
    }
    return {
      width: this.width,
      height: this.height,
      drawCalls: info?.calls ?? 0,
      triangles: info?.triangles ?? 0,
      biomeIndex: this.currentBiomeIndex,
      playerActorCount,
      enemyActorCount,
      activeActorId: this.activeActorId,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (const vis of this.visuals.values()) {
      vis.spawnToken += 1;
      this.disposeBossDecor(vis);
      vis.actor.dispose();
    }
    this.visuals.clear();

    for (const geo of this.staticGeos) {
      geo.dispose();
    }
    for (const mat of this.staticMats) {
      mat.dispose();
    }

    this.lightRig.dispose();
    this.spotLight.dispose();
    this.clashLight.dispose();
    this.stageGroup.clear();
    this.pedestalsGroup.clear();
    this.actorsGroup.clear();
    this.fxGroup.clear();
  }
}
