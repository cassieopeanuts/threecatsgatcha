import * as THREE from 'three';
import { hasReady3DModel } from '../assets/modelRegistry.ts';
import { GAME_CONFIG } from '../config.ts';
import type { GameSnapshot, RoomSlotId } from '../core/types.ts';
import { CAT_BY_ID } from '../gacha/catalog.ts';
import { CAT_ROAM_WAYPOINTS, ROOM_SLOTS, type RoomSlotSpec } from '../home/room.ts';
import {
  BIOME_WORLD_SPECS,
  buildBiomeWorldMap,
  type BiomeMapStateInput,
  type BiomeWorldMapBuildResult,
} from './biomeWorldProps.ts';
import {
  type AnimatedActor3D,
  loadStandaloneGlb,
  spawnProceduralActor3D,
  SpringValue,
  trySpawnActor3D,
} from './catActor3D.ts';
import {
  type CozyLightRig,
  createCozyClayMaterial,
  createCozyLightRig,
} from './cozyMaterials.ts';
import { gyroTilt } from './gyroTilt.ts';
import {
  buildCatHomeExteriorShell,
  type CatHomeExteriorShellBuild,
} from './proceduralProps.ts';
import type {
  SecondaryStageController,
  SecondaryStageMode,
  SharedSecondaryStage3D,
} from './stageManager.ts';

export interface CatHomeProjectedSlotOverlay {
  slotId: RoomSlotId;
  leftPct: number;
  topPct: number;
  leftPx: number;
  topPx: number;
}

export interface CatHomeProjectedCatOverlay {
  catId: string;
  leftPct: number;
  topPct: number;
  leftPx: number;
  topPx: number;
}

export interface CatHomeProjectedOverlays {
  slots: Record<RoomSlotId, CatHomeProjectedSlotOverlay>;
  cats: Record<string, CatHomeProjectedCatOverlay>;
}

export interface CatHomeSceneMetrics {
  width: number;
  height: number;
  drawCalls: number;
  triangles: number;
  meshCount: number;
  roomId: string;
  slotActorCount: number;
  residentCatCount: number;
  activeHeartParticles: number;
  cameraZoom: number;
  exteriorOpacity: number;
  blurStrength: number;
}

export type MapPickTarget =
  | { type: 'home' }
  | { type: 'level'; levelId: number }
  | { type: 'boss'; biomeIndex: number }
  | null;

export interface CatHomeSceneCallbacks {
  onZoomChange?: (zoom: number) => void;
  onRequestEnterHome?: () => void;
  onSelectLevel?: (levelId: number) => void;
  onSelectBoss?: (biomeIndex: number) => void;
}

interface SlotAnchor3D {
  position: THREE.Vector3;
  rotationY: number;
  heightScale: number;
}

interface SlotActorEntry {
  slot: RoomSlotSpec;
  itemId: string | null;
  tier: number;
  actor: AnimatedActor3D | null;
  spawnToken: number;
  clipReturnTimerSec: number;
  scaleSpring: SpringValue;
}

interface RoamPatrolAnchor3D {
  center: THREE.Vector3;
  ampX: number;
  ampZ: number;
  speed: number;
}

type CatAIState = 'walking' | 'playing_item' | 'napping' | 'waving';

interface ResidentCatEntry {
  catId: string;
  waypointIndex: number;
  actor: AnimatedActor3D;
  spawnToken: number;
  phase: number;
  facingY: number;
  hopSpring: SpringValue;
  clipReturnTimerSec: number;
  aiState: CatAIState;
  aiTimerSec: number;
  targetPos: THREE.Vector3;
  targetSlotId: RoomSlotId | null;
  lastInteractTriggerSec: number;
}

interface HeartParticle {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  active: boolean;
  elapsedSec: number;
  lifeSec: number;
  vx: number;
  vy: number;
  vz: number;
}

interface DustMote {
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  phase: number;
  speed: number;
}

const TV_STAND_ORIGIN = new THREE.Vector3(-1.92, 0, 1.62);
const TV_STAND_ROT_Y = 0.86;
const TV_STAND_TOP_Y = 0.38;

function tvStandLocalToWorld(lx: number, ly: number, lz: number): THREE.Vector3 {
  const c = Math.cos(TV_STAND_ROT_Y);
  const s = Math.sin(TV_STAND_ROT_Y);
  return new THREE.Vector3(
    TV_STAND_ORIGIN.x + lx * c + lz * s,
    ly,
    TV_STAND_ORIGIN.z - lx * s + lz * c,
  );
}

const PS1_STAND_WORLD_POS = tvStandLocalToWorld(0.46, TV_STAND_TOP_Y, 0.04);

function getEffectiveSlotAnchor(slotId: RoomSlotId, itemId: string | null): SlotAnchor3D {
  if (itemId === 'toy_ps1_console') {
    return {
      position: PS1_STAND_WORLD_POS,
      rotationY: TV_STAND_ROT_Y,
      heightScale: 0.42,
    };
  }
  return SLOT_ANCHORS_3D[slotId];
}

const SLOT_ANCHORS_3D: Record<RoomSlotId, SlotAnchor3D> = {
  furn_left: {
    position: new THREE.Vector3(-1.68, 0, 0.18),
    rotationY: 0.78,
    heightScale: 0.84,
  },
  furn_right: {
    position: new THREE.Vector3(1.86, 0, -0.32),
    rotationY: -0.38,
    heightScale: 0.80,
  },
  scratch_left: {
    position: new THREE.Vector3(-1.74, 0, -1.66),
    rotationY: 0.52,
    heightScale: 0.80,
  },
  scratch_right: {
    position: new THREE.Vector3(0.22, 0, -1.86),
    rotationY: -0.05,
    heightScale: 0.78,
  },
  toy_center: {
    position: new THREE.Vector3(0.24, 0, 0.55),
    rotationY: 0.16,
    heightScale: 0.86,
  },
  toy_nook: {
    position: new THREE.Vector3(1.32, 0, 1.32),
    rotationY: -0.25,
    heightScale: 0.88,
  },
};

const CAT_PATROL_ANCHORS_3D: readonly RoamPatrolAnchor3D[] = [
  { center: new THREE.Vector3(-0.76, 0, 0.92), ampX: 0.08, ampZ: 0.05, speed: 0.82 },
  { center: new THREE.Vector3(0.18, 0, 1.56), ampX: 0.08, ampZ: 0.04, speed: 0.72 },
  { center: new THREE.Vector3(0.92, 0, 0.72), ampX: 0.08, ampZ: 0.05, speed: 0.78 },
  { center: new THREE.Vector3(-0.98, 0, 1.82), ampX: 0.07, ampZ: 0.04, speed: 0.86 },
  { center: new THREE.Vector3(1.48, 0, 1.92), ampX: 0.07, ampZ: 0.04, speed: 0.68 },
  { center: new THREE.Vector3(-0.18, 0, 0.12), ampX: 0.07, ampZ: 0.04, speed: 0.74 },
];

const ROOM_BG_HEX: Record<string, string> = {
  home_sunny_attic: '#7ec8f2',
  home_matcha_veranda: '#9be0c8',
  home_berry_patisserie: '#ffb8cc',
  home_starlight_observatory: '#1b1640',
};

const MAP_SKY_HEX = '#86d2f7';

const ITEM_INTERACT_CLIP: Record<string, string> = {
  toy_yarn_ball: 'roll',
  toy_feather_wand: 'sway',
  toy_plush_mouse: 'wiggle',
  toy_fish_pillow: 'squish',
  toy_laser_orb: 'pulse',
};

function getInteractClipForItem(itemId: string): string {
  return ITEM_INTERACT_CLIP[itemId] ?? 'interact';
}

function isInsideRugFootprint(x: number, z: number): boolean {
  const nx = x / 1.96;
  const nz = (z - 0.34) / 1.33;
  return nx * nx + nz * nz <= 1.0;
}

function adjustShadowDiscForRug(actor: AnimatedActor3D, x: number, z: number): void {
  const disc = actor.root.getObjectByName('contact-shadow-disc');
  if (disc) {
    disc.position.y = isInsideRugFootprint(x, z) ? 0.023 : 0.003;
  }
}

function alignProceduralRoomFloorToZero(roomActor: AnimatedActor3D): void {
  const scaleY = roomActor.modelGroup.scale.y || 1;
  if (roomActor.source === 'glb') {
    roomActor.root.position.y = -(0.44 * scaleY);
    roomActor.root.traverse((n) => {
      if ((n as THREE.Mesh).isMesh) {
        n.receiveShadow = true;
        n.castShadow = !n.name.includes('floor_art') && !n.name.includes('win_sky');
      }
    });
    roomActor.root.updateMatrixWorld(true);
    return;
  }
  roomActor.root.position.y = -(0.16 * scaleY);
  roomActor.root.updateMatrixWorld(true);
}

function createHeartGeometry(): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.05);
  shape.bezierCurveTo(0.05, -0.01, 0.085, 0.04, 0.048, 0.075);
  shape.bezierCurveTo(0.024, 0.095, 0.0, 0.072, 0, 0.048);
  shape.bezierCurveTo(0.0, 0.072, -0.024, 0.095, -0.048, 0.075);
  shape.bezierCurveTo(-0.085, 0.04, -0.05, -0.01, 0, -0.05);
  return new THREE.ShapeGeometry(shape, 8);
}

function clampValue(val: number, min: number, max: number): number {
  if (min > max) return (min + max) * 0.5;
  return Math.min(Math.max(val, min), max);
}

function smoothstep01(t: number): number {
  const c = clampValue(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * Computes exterior house shell opacity `[0..1]` from `cameraZoom` `[0..1]`:
 * - `cameraZoom <= 0.45`: `1.0` (solid exterior house & roof on the 3D Biome Map)
 * - `0.45 -> 0.85`: smoothstep transition `1.0 -> 0.0` as walls & roof fold/dissolve inward
 * - `cameraZoom >= 0.85`: `0.0` (100% unobstructed cutaway Cat Home interior)
 */
export function computeExteriorOpacity(cameraZoom: number): number {
  const z = clampValue(cameraZoom, 0, 1);
  if (z <= 0.45) return 1;
  if (z >= 0.85) return 0;
  return 1 - smoothstep01((z - 0.45) / (0.85 - 0.45));
}

/**
 * Computes peripheral edge blur / vignette bokeh strength `[0..1]` from `cameraZoom`:
 * - `cameraZoom >= 0.92`: `0` (sharp indoor Cat Home view)
 * - Mid-zoom wall-reveal (`~0.55`): peaks smoothly around `0.85`
 * - Map view (`0.0`): gentle `0.42` edge vignette framing
 */
export function computeEdgeBlurStrength(cameraZoom: number): number {
  const z = clampValue(cameraZoom, 0, 1);
  if (z >= 0.92) return 0;
  if (z >= 0.55) {
    const t = smoothstep01((0.92 - z) / (0.92 - 0.55));
    return 0.85 * t;
  }
  const t = smoothstep01((0.55 - z) / 0.55);
  return 0.85 - 0.43 * t;
}

export class CatHomeScene3D implements SecondaryStageController {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly baseCamPos = new THREE.Vector3(6.8, 5.1, 8.6);
  private readonly lookAtTarget = new THREE.Vector3(-0.35, 0.95, -0.25);
  private readonly lightRig: CozyLightRig;

  private readonly roomGroup = new THREE.Group();
  private readonly exteriorGroup = new THREE.Group();
  private readonly biomeWorldGroup = new THREE.Group();
  private readonly propsGroup = new THREE.Group();
  private readonly catsGroup = new THREE.Group();
  private readonly fxGroup = new THREE.Group();

  private currentRoomId: string | null = null;
  private roomActor: AnimatedActor3D | null = null;
  private roomSpawnToken = 0;
  private roomDecorGroup = new THREE.Group();
  private roomDecorToken = 0;
  private exteriorShell: CatHomeExteriorShellBuild | null = null;
  private readonly biomeWorld: BiomeWorldMapBuildResult;

  private readonly slotEntries = new Map<RoomSlotId, SlotActorEntry>();
  private readonly catEntries = new Map<string, ResidentCatEntry>();
  private activeResidentIds: string[] = [];

  private readonly heartGeo: THREE.ShapeGeometry;
  private readonly heartPool: HeartParticle[] = [];
  private readonly moteGeo: THREE.OctahedronGeometry;
  private readonly moteMat: THREE.MeshBasicMaterial;
  private readonly dustMotes: DustMote[] = [];

  private stageRef: SharedSecondaryStage3D | null = null;
  private width = 0;
  private height = 0;
  private hasSyncedOnce = false;
  private disposed = false;

  private orbitYawSpring = new SpringValue(0, 140, 18);
  private orbitPitchSpring = new SpringValue(0, 140, 18);
  private mapPanXSpring = new SpringValue(0, 130, 18);
  private mapPanZSpring = new SpringValue(-4.0, 130, 18);
  private cameraZoom = 1.0;
  private exteriorOpacity = 0.0;
  private blurStrength = 0.0;

  private isPointerDragging = false;
  private unbindPointerFn: (() => void) | null = null;
  private readonly raycaster = new THREE.Raycaster();

  public onZoomChange?: (zoom: number) => void;
  public onRequestEnterHome?: () => void;
  public onSelectLevel?: (levelId: number) => void;
  public onSelectBoss?: (biomeIndex: number) => void;

  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(ROOM_BG_HEX.home_sunny_attic);

    this.camera = new THREE.PerspectiveCamera(31, 3 / 4, 0.1, 140);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.lookAtTarget);

    this.lightRig = createCozyLightRig(this.scene, {
      keyColor: '#fff1d0',
      keyIntensity: 2.15,
      keyPosition: [6.8, 9.2, 6.2],
      hemiSkyColor: '#c9e9ff',
      hemiGroundColor: '#7a4e32',
      hemiIntensity: 0.72,
      rimColor: '#ffd4e5',
      rimIntensity: 0.65,
      rimPosition: [-5.5, 4.8, -5.0],
      environmentIntensity: 0.36,
      castShadow: true,
    });
    const lampGlow = new THREE.PointLight('#ffcf78', 1.45, 7.5, 1.8);
    lampGlow.position.set(-2.28, 2.02, -2.02);
    this.scene.add(lampGlow);

    this.roomGroup.name = 'home-room-group';
    this.exteriorGroup.name = 'home-exterior-group';
    this.biomeWorldGroup.name = 'biome-world-group';
    this.roomDecorGroup.name = 'home-room-decor-group';
    this.propsGroup.name = 'home-props-group';
    this.catsGroup.name = 'home-cats-group';
    this.fxGroup.name = 'home-fx-group';

    this.biomeWorld = buildBiomeWorldMap();
    this.biomeWorldGroup.add(this.biomeWorld.group);

    this.scene.add(
      this.biomeWorldGroup,
      this.roomGroup,
      this.exteriorGroup,
      this.roomDecorGroup,
      this.propsGroup,
      this.catsGroup,
      this.fxGroup,
    );

    for (const slot of ROOM_SLOTS) {
      this.slotEntries.set(slot.id, {
        slot,
        itemId: null,
        tier: 1,
        actor: null,
        spawnToken: 0,
        clipReturnTimerSec: 0,
        scaleSpring: new SpringValue(1, 260, 16),
      });
    }

    this.heartGeo = createHeartGeometry();
    for (let i = 0; i < 24; i++) {
      const mat = createCozyClayMaterial({
        color: '#eb5e84',
        emissive: '#e63b69',
        emissiveIntensity: 0.42,
        roughness: 0.35,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.heartGeo, mat);
      mesh.visible = false;
      this.fxGroup.add(mesh);
      this.heartPool.push({
        mesh,
        material: mat,
        active: false,
        elapsedSec: 0,
        lifeSec: 0.9,
        vx: 0,
        vy: 0,
        vz: 0,
      });
    }

    this.moteGeo = new THREE.OctahedronGeometry(0.028, 0);
    this.moteMat = new THREE.MeshBasicMaterial({
      color: '#fff1bd',
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    for (let i = 0; i < 16; i++) {
      const mesh = new THREE.Mesh(this.moteGeo, this.moteMat);
      const basePos = new THREE.Vector3(
        -2.2 + ((i * 1.37) % 4.4),
        0.55 + ((i * 0.61) % 2.4),
        -1.5 + ((i * 0.89) % 2.4),
      );
      mesh.position.copy(basePos);
      this.fxGroup.add(mesh);
      this.dustMotes.push({
        mesh,
        basePos,
        phase: i * 0.95,
        speed: 0.45 + (i % 4) * 0.12,
      });
    }

    this.ensureRoom('home_sunny_attic');
    this.setCameraZoom(1.0);
  }

  public getScene(): THREE.Scene {
    return this.scene;
  }

  public getCamera(): THREE.Camera {
    return this.camera;
  }

  public setCallbacks(callbacks: CatHomeSceneCallbacks): void {
    this.onZoomChange = callbacks.onZoomChange;
    this.onRequestEnterHome = callbacks.onRequestEnterHome;
    this.onSelectLevel = callbacks.onSelectLevel;
    this.onSelectBoss = callbacks.onSelectBoss;
  }

  /**
   * Returns a lightweight `SecondaryStageController` wrapper so `SharedSecondaryStage3D`
   * can register both `'home'` and `'map'` modes sharing this exact scene & renderer context.
   */
  public createMapStageController(): SecondaryStageController {
    return {
      getScene: () => this.scene,
      getCamera: () => this.camera,
      onAttach: (hostEl, stage) => {
        if (this.cameraZoom > 0.45) {
          this.setCameraZoom(0.0);
        }
        this.attachInternal('map', hostEl, stage);
      },
      onDetach: () => this.onDetach(),
      onResize: (w, h, dpr) => this.onResize(w, h, dpr),
      onUpdate: (dt, elapsed) => this.onUpdate(dt, elapsed),
      onContextRestored: (r, env) => this.onContextRestored(r, env),
    };
  }

  public getCameraZoom(): number {
    return this.cameraZoom;
  }

  public setCameraZoom(zoom: number): void {
    const clamped = clampValue(zoom, 0, 1);
    const changed = Math.abs(clamped - this.cameraZoom) > 1e-5;
    this.cameraZoom = clamped;
    this.exteriorOpacity = computeExteriorOpacity(clamped);
    this.blurStrength = computeEdgeBlurStrength(clamped);

    // When zooming into the indoor room, gently recenter map pan onto the Home Hub
    if (clamped >= 0.7) {
      this.mapPanXSpring.target = 0;
      this.mapPanZSpring.target = 0;
    }

    this.applyExteriorWallReveal();
    this.updateCameraFraming(0, 0);
    this.stageRef?.renderFrame();

    if (changed) {
      this.onZoomChange?.(this.cameraZoom);
    }
  }

  public onWheelZoom(deltaY: number): void {
    if (this.disposed) return;
    const next = clampValue(this.cameraZoom - deltaY * 0.0012, 0, 1);
    this.setCameraZoom(next);
  }

  public panMapBy(dx: number, dy: number): void {
    if (this.disposed) return;
    this.mapPanXSpring.target = clampValue(this.mapPanXSpring.target + dx, -20, 20);
    this.mapPanZSpring.target = clampValue(this.mapPanZSpring.target + dy, -22, 12);
    this.mapPanXSpring.position = this.mapPanXSpring.target;
    this.mapPanZSpring.position = this.mapPanZSpring.target;
    this.updateCameraFraming(0, 0);
    this.stageRef?.renderFrame();
  }

  public focusHome(): void {
    if (this.disposed) return;
    this.mapPanXSpring.target = 0;
    this.mapPanZSpring.target = 0;
    this.mapPanXSpring.position = 0;
    this.mapPanZSpring.position = 0;
    this.updateCameraFraming(0, 0);
    this.stageRef?.renderFrame();
  }

  public focusBiome(biomeIndex: number): void {
    const center = this.biomeWorld.biomeCenters.get(biomeIndex);
    if (!center) return;
    if (this.cameraZoom > 0.35) {
      this.setCameraZoom(0.0);
    }
    this.mapPanXSpring.target = center.x;
    this.mapPanZSpring.target = center.z;
    this.mapPanXSpring.position = center.x;
    this.mapPanZSpring.position = center.z;
    this.updateCameraFraming(0, 0);
    this.stageRef?.renderFrame();
  }

  public syncMapState(state: {
    highestUnlockedLevel: number;
    levelStars?: Record<number, 1 | 2 | 3>;
    biomeBossCleared?: Record<number, boolean>;
  }): void {
    const normalized: BiomeMapStateInput = {
      highestUnlockedLevel: Math.max(1, state.highestUnlockedLevel),
      levelStars: state.levelStars ?? {},
      biomeBossCleared: state.biomeBossCleared ?? {},
    };
    this.biomeWorld.syncState(normalized);
  }

  public getBiomeWorldData(): BiomeWorldMapBuildResult {
    return this.biomeWorld;
  }

  public pickMapTarget(ndcX: number, ndcY: number): MapPickTarget {
    if (this.disposed) return null;
    this.camera.updateMatrixWorld(true);
    this.biomeWorld.group.updateMatrixWorld(true);
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hits = this.raycaster.intersectObjects(this.biomeWorld.interactiveObjects, true);
    for (const hit of hits) {
      let cur: THREE.Object3D | null = hit.object;
      while (cur) {
        if (typeof cur.userData.mapNodeLevelId === 'number') {
          return { type: 'level', levelId: cur.userData.mapNodeLevelId };
        }
        if (typeof cur.userData.mapBossBiome === 'number') {
          return { type: 'boss', biomeIndex: cur.userData.mapBossBiome };
        }
        if (cur.userData.mapHomeEnter === true) {
          return { type: 'home' };
        }
        cur = cur.parent;
      }
    }
    return null;
  }

  public pickSlotAtNdc(ndcX: number, ndcY: number): RoomSlotId | null {
    if (this.disposed || this.cameraZoom < 0.7) return null;
    this.camera.updateMatrixWorld(true);
    this.propsGroup.updateMatrixWorld(true);
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const slotObjects: THREE.Object3D[] = [];
    const objToSlot = new Map<THREE.Object3D, RoomSlotId>();
    for (const [slotId, entry] of this.slotEntries.entries()) {
      if (entry.actor) {
        slotObjects.push(entry.actor.root);
        entry.actor.root.traverse((o) => objToSlot.set(o, slotId));
      }
    }
    const hits = this.raycaster.intersectObjects(slotObjects, true);
    for (const hit of hits) {
      const slotId = objToSlot.get(hit.object);
      if (slotId) return slotId;
    }
    return null;
  }

  public pickCatAtNdc(ndcX: number, ndcY: number): string | null {
    if (this.disposed || this.cameraZoom < 0.7) return null;
    this.camera.updateMatrixWorld(true);
    this.catsGroup.updateMatrixWorld(true);
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const catObjects: THREE.Object3D[] = [];
    const objToCat = new Map<THREE.Object3D, string>();
    for (const [catId, entry] of this.catEntries.entries()) {
      catObjects.push(entry.actor.root);
      entry.actor.root.traverse((o) => objToCat.set(o, catId));
    }
    const hits = this.raycaster.intersectObjects(catObjects, true);
    for (const hit of hits) {
      const catId = objToCat.get(hit.object);
      if (catId) return catId;
    }
    return null;
  }

  public onAttach(hostEl: HTMLElement, stage: SharedSecondaryStage3D): void {
    const mode = stage.getActiveMode() ?? 'home';
    if (mode === 'home' && this.cameraZoom < 0.7) {
      this.setCameraZoom(1.0);
    }
    this.attachInternal(mode, hostEl, stage);
  }

  private attachInternal(
    _mode: SecondaryStageMode,
    hostEl: HTMLElement,
    stage: SharedSecondaryStage3D,
  ): void {
    this.stageRef = stage;
    this.unbindPointerFn?.();

    let lastX = 0;
    let lastY = 0;
    let downX = 0;
    let downY = 0;

    const onDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement)?.closest('button')) return;
      this.isPointerDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      downX = e.clientX;
      downY = e.clientY;
    };

    const onMove = (e: PointerEvent) => {
      if (!this.isPointerDragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      if (this.cameraZoom < 0.7) {
        const panScale = 0.045 * (1.2 - this.cameraZoom * 0.5);
        this.panMapBy(-dx * panScale, -dy * panScale);
      } else {
        this.orbitYawSpring.target = clampValue(
          this.orbitYawSpring.target - dx * 0.0055,
          -0.58,
          0.58,
        );
        this.orbitPitchSpring.target = clampValue(
          this.orbitPitchSpring.target + dy * 0.0032,
          -0.22,
          0.28,
        );
      }
    };

    const onUp = (e: PointerEvent) => {
      if (!this.isPointerDragging) return;
      this.isPointerDragging = false;
      const dragDist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dragDist < 6 && this.cameraZoom < 0.7) {
        const rect = hostEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          const picked = this.pickMapTarget(ndcX, ndcY);
          if (picked?.type === 'home') {
            this.onRequestEnterHome?.();
          } else if (picked?.type === 'level') {
            this.onSelectLevel?.(picked.levelId);
          } else if (picked?.type === 'boss') {
            this.onSelectBoss?.(picked.biomeIndex);
          }
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      this.onWheelZoom(e.deltaY);
    };

    hostEl.addEventListener('pointerdown', onDown);
    hostEl.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    this.unbindPointerFn = () => {
      hostEl.removeEventListener('pointerdown', onDown);
      hostEl.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    const rect = hostEl.getBoundingClientRect();
    const w = Math.floor(rect.width || hostEl.clientWidth || 0);
    const h = Math.floor(rect.height || hostEl.clientHeight || 0);
    if (w > 0 && h > 0) {
      this.onResize(w, h, Math.min(window.devicePixelRatio || 1, 2));
    }
  }

  public onDetach(): void {
    this.unbindPointerFn?.();
    this.unbindPointerFn = null;
    this.isPointerDragging = false;
    this.stageRef = null;
  }

  public onResize(width: number, height: number, _dpr: number): void {
    if (width <= 0 || height <= 0 || this.disposed) return;
    this.width = width;
    this.height = height;
    const aspect = width / height;
    this.camera.aspect = aspect;
    this.updateCameraFraming(0, 0);
  }

  public onContextRestored(
    _renderer: THREE.WebGLRenderer,
    envTexture: THREE.Texture,
  ): void {
    this.scene.environment = envTexture;
  }

  private lastHasConsole = false;

  public syncState(snapshot: GameSnapshot): void {
    if (this.disposed) return;
    const isInitial = !this.hasSyncedOnce;
    this.hasSyncedOnce = true;

    this.syncMapState({
      highestUnlockedLevel: snapshot.highestUnlockedLevel,
      levelStars: snapshot.levelStars,
      biomeBossCleared: snapshot.biomeBossCleared,
    });

    const targetRoomId = snapshot.equippedHomeId || 'home_sunny_attic';
    const hasConsole =
      Boolean(snapshot.ownedHomeItems['toy_ps1_console']) ||
      Object.values(snapshot.placedItems).includes('toy_ps1_console');
    if (this.currentRoomId === targetRoomId && hasConsole !== this.lastHasConsole) {
      this.lastHasConsole = hasConsole;
      this.spawnRoomTripoDecor(targetRoomId, hasConsole);
    } else {
      this.lastHasConsole = hasConsole;
    }
    this.ensureRoom(targetRoomId);

    for (const slot of ROOM_SLOTS) {
      const entry = this.slotEntries.get(slot.id)!;
      const nextItemId = snapshot.placedItems[slot.id] ?? null;
      const nextTier = nextItemId
        ? (snapshot.ownedHomeItems[nextItemId]?.tier ?? 1)
        : 1;

      if (entry.itemId === nextItemId) {
        if (entry.actor && entry.tier !== nextTier) {
          entry.tier = nextTier;
          const anchor = getEffectiveSlotAnchor(slot.id, nextItemId);
          const tierBoost = 1 + (nextTier - 1) * 0.045;
          entry.actor.root.scale.setScalar(anchor.heightScale * tierBoost);
          if (!isInitial) {
            this.triggerSlotInteract(slot.id);
          }
        }
        continue;
      }

      entry.spawnToken += 1;
      const token = entry.spawnToken;
      entry.itemId = nextItemId;
      entry.tier = nextTier;
      entry.clipReturnTimerSec = 0;

      if (entry.actor) {
        entry.actor.dispose();
        entry.actor = null;
      }

      if (!nextItemId) continue;

      const anchor = getEffectiveSlotAnchor(slot.id, nextItemId);
      const tierBoost = 1 + (nextTier - 1) * 0.045;
      const isOnStand = nextItemId === 'toy_ps1_console';
      const procActor = spawnProceduralActor3D(nextItemId, anchor.position.clone(), {
        outline: true,
        contactShadow: !isOnStand,
      });
      procActor.root.rotation.y = anchor.rotationY;
      procActor.root.scale.setScalar(anchor.heightScale * tierBoost);
      if (!isOnStand) {
        adjustShadowDiscForRug(procActor, anchor.position.x, anchor.position.z);
      }
      this.propsGroup.add(procActor.root);
      entry.actor = procActor;

      if (!isInitial) {
        entry.scaleSpring.position = 0.72;
        entry.scaleSpring.target = 1.0;
        this.triggerSlotInteract(slot.id);
      }

      if (typeof window !== 'undefined' && hasReady3DModel(nextItemId)) {
        void trySpawnActor3D(nextItemId, anchor.position.clone(), {
          contactShadow: !isOnStand,
        }).then((glbActor) => {
          if (!glbActor) return;
          if (this.disposed || entry.spawnToken !== token || entry.itemId !== nextItemId) {
            glbActor.dispose();
            return;
          }
          entry.actor?.dispose();
          glbActor.root.rotation.y = anchor.rotationY;
          glbActor.root.scale.setScalar(anchor.heightScale * tierBoost);
          if (!isOnStand) {
            adjustShadowDiscForRug(glbActor, anchor.position.x, anchor.position.z);
          }
          this.propsGroup.add(glbActor.root);
          entry.actor = glbActor;
        });
      }
    }

    const nextResidents = snapshot.residentCatIds
      .filter((id) => Boolean(snapshot.collection[id] && CAT_BY_ID.has(id)))
      .slice(0, GAME_CONFIG.economy.maxResidentCats);
    this.activeResidentIds = nextResidents;
    const nextSet = new Set(nextResidents);

    for (const [catId, existing] of Array.from(this.catEntries.entries())) {
      if (!nextSet.has(catId)) {
        existing.spawnToken += 1;
        existing.actor.dispose();
        this.catEntries.delete(catId);
      }
    }

    nextResidents.forEach((catId, index) => {
      const existing = this.catEntries.get(catId);
      if (existing) {
        existing.waypointIndex = index % CAT_PATROL_ANCHORS_3D.length;
        return;
      }

      const wpIndex = index % CAT_PATROL_ANCHORS_3D.length;
      const wp = CAT_PATROL_ANCHORS_3D[wpIndex];
      const spawnPos = wp.center.clone();
      const procCat = spawnProceduralActor3D(catId, spawnPos, {
        targetHeightUnits: 0.74,
        outline: true,
      });
      adjustShadowDiscForRug(procCat, spawnPos.x, spawnPos.z);
      this.catsGroup.add(procCat.root);

      const entry: ResidentCatEntry = {
        catId,
        waypointIndex: wpIndex,
        actor: procCat,
        spawnToken: 1,
        phase: index * 1.35,
        facingY: index % 2 === 0 ? 0.25 : -0.25,
        hopSpring: new SpringValue(0, 300, 16),
        clipReturnTimerSec: 0,
        aiState: 'walking',
        aiTimerSec: 1.5 + index * 0.9,
        targetPos: spawnPos.clone(),
        targetSlotId: null,
        lastInteractTriggerSec: 0,
      };
      this.catEntries.set(catId, entry);

      if (typeof window !== 'undefined' && hasReady3DModel(catId)) {
        const token = entry.spawnToken;
        void trySpawnActor3D(catId, spawnPos, { targetHeightUnits: 0.74 }).then(
          (glbCat) => {
            if (!glbCat) return;
            const live = this.catEntries.get(catId);
            if (this.disposed || !live || live.spawnToken !== token) {
              glbCat.dispose();
              return;
            }
            const prevPos = live.actor.root.position.clone();
            live.actor.dispose();
            glbCat.root.position.copy(prevPos);
            glbCat.root.rotation.y = live.facingY;
            adjustShadowDiscForRug(glbCat, glbCat.root.position.x, glbCat.root.position.z);
            this.catsGroup.add(glbCat.root);
            live.actor = glbCat;
          },
        );
      }
    });

    this.stageRef?.renderFrame();
  }

  private ensureRoom(roomId: string): void {
    if (this.currentRoomId === roomId && this.roomActor) return;
    this.currentRoomId = roomId;
    this.roomSpawnToken += 1;
    const token = this.roomSpawnToken;

    const bgHex = ROOM_BG_HEX[roomId] ?? ROOM_BG_HEX.home_sunny_attic;
    this.updateSceneBackground(bgHex);
    this.scene.fog = null;
    if (typeof document !== 'undefined') {
      const homeTab = document.getElementById('tab-home');
      if (homeTab) homeTab.style.background = bgHex;
    }
    this.applyRoomLightingMood(roomId);
    this.spawnRoomTripoDecor(roomId, this.lastHasConsole);
    this.rebuildExteriorShell(roomId);

    if (this.roomActor) {
      this.roomActor.dispose();
      this.roomActor = null;
    }

    const procRoom = spawnProceduralActor3D(roomId, new THREE.Vector3(0, 0, 0), {
      contactShadow: false,
    });
    alignProceduralRoomFloorToZero(procRoom);
    this.roomGroup.add(procRoom.root);
    this.roomActor = procRoom;

    if (typeof window !== 'undefined' && hasReady3DModel(roomId)) {
      void trySpawnActor3D(roomId, new THREE.Vector3(0, 0, 0), {
        contactShadow: false,
      }).then((glbRoom) => {
        if (!glbRoom) return;
        if (this.disposed || this.roomSpawnToken !== token || this.currentRoomId !== roomId) {
          glbRoom.dispose();
          return;
        }
        this.roomActor?.dispose();
        alignProceduralRoomFloorToZero(glbRoom);
        this.roomGroup.add(glbRoom.root);
        this.roomActor = glbRoom;
      });
    }
  }

  private rebuildExteriorShell(roomId: string): void {
    if (this.exteriorShell) {
      this.exteriorShell.dispose();
      this.exteriorShell = null;
    }
    this.exteriorShell = buildCatHomeExteriorShell(roomId);
    this.exteriorGroup.add(this.exteriorShell.group);
    this.applyExteriorWallReveal();
  }

  private updateSceneBackground(roomHex?: string): void {
    const indoorColor = new THREE.Color(
      roomHex ?? ROOM_BG_HEX[this.currentRoomId ?? 'home_sunny_attic'] ?? ROOM_BG_HEX.home_sunny_attic,
    );
    const mapColor = new THREE.Color(MAP_SKY_HEX);
    const blend = smoothstep01(this.cameraZoom / 0.85);
    this.scene.background = mapColor.lerp(indoorColor, blend);
  }

  private applyExteriorWallReveal(): void {
    this.updateSceneBackground();
    this.biomeWorldGroup.visible = this.cameraZoom < 0.92;

    const shell = this.exteriorShell;
    if (!shell) return;

    const op = this.exteriorOpacity;
    const reveal = 1 - op;

    if (op <= 0.001) {
      this.exteriorGroup.visible = false;
      return;
    }

    this.exteriorGroup.visible = true;
    const transparent = op < 0.999;
    const depthWrite = op >= 0.95;

    for (const mat of shell.materials) {
      mat.opacity = op;
      mat.transparent = transparent;
      mat.depthWrite = depthWrite;
      mat.needsUpdate = true;
    }

    // Inward wall-reveal fold + roof lift/retract animation across cameraZoom 0.45 -> 0.85
    shell.frontWallPivot.rotation.x = -reveal * 1.18;
    shell.frontWallPivot.scale.setScalar(1 - reveal * 0.25);

    shell.leftWallPivot.rotation.z = -reveal * 0.85;
    shell.rightWallPivot.rotation.z = reveal * 0.85;

    shell.roofPivot.position.y = 5.9 + reveal * 2.4;
    shell.roofPivot.scale.setScalar(1 - reveal * 0.35);

    shell.porchGroup.scale.setScalar(1 - reveal * 0.42);
  }

  private spawnRoomTripoDecor(roomId: string, hasConsole = false): void {
    const token = ++this.roomDecorToken;
    while (this.roomDecorGroup.children.length > 0) {
      this.roomDecorGroup.remove(this.roomDecorGroup.children[0]);
    }

    type DecorPlacement = { url: string; pos: [number, number, number]; h: number; ry?: number };
    const placements: DecorPlacement[] = [];

    // Dress the bare upper-left baked wall shelf inside the diorama rooms with cute cozy props!
    // Exact world coordinates for the baked `left_shelf` top surface (Blender: (-2.51, -0.35, 2.3925) * scale 6.0/4.94)
    const shelfProps = new THREE.Group();
    shelfProps.position.set(-3.05, 2.91, 0.425);
    shelfProps.rotation.y = Math.PI * 0.5;
    const bookColors = ['#ff85b3', '#6bd9ff', '#ffd666'];
    bookColors.forEach((bc, bi) => {
      const book = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.34 - bi * 0.04, 0.24),
        new THREE.MeshStandardMaterial({ color: bc, roughness: 0.62 }),
      );
      book.position.set(-0.34 + bi * 0.125, (0.34 - bi * 0.04) * 0.5, 0);
      book.castShadow = true;
      shelfProps.add(book);
    });
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.10, 0.22, 10),
      new THREE.MeshStandardMaterial({ color: '#d97b54', roughness: 0.68 }),
    );
    pot.position.set(0.32, 0.11, 0);
    const plant = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 10, 8),
      new THREE.MeshStandardMaterial({ color: '#4fc77d', roughness: 0.72 }),
    );
    plant.scale.set(1.1, 0.85, 1.1);
    plant.position.set(0.32, 0.29, 0);
    shelfProps.add(pot, plant);
    this.roomDecorGroup.add(shelfProps);

    if (roomId === 'home_sunny_attic') {
      placements.push(
        { url: './models/decor/decor_floor_lamp.glb', pos: [-0.88, 0.0, -1.96], h: 1.56, ry: 0.25 },
        { url: './models/decor/decor_hanging_plant.glb', pos: [1.65, 2.05, -2.08], h: 0.85, ry: -0.2 },
      );
    } else if (roomId === 'home_matcha_veranda') {
      placements.push(
        { url: './models/decor/decor_floor_lamp.glb', pos: [-0.88, 0.0, -1.96], h: 1.52, ry: 0.25 },
        { url: './models/decor/decor_hanging_plant.glb', pos: [1.72, 2.05, -2.08], h: 0.88, ry: -0.25 },
      );
    } else if (roomId === 'home_berry_patisserie') {
      placements.push(
        { url: './models/decor/decor_floor_lamp.glb', pos: [-0.88, 0.0, -1.96], h: 1.52, ry: 0.25 },
        { url: './models/decor/decor_pastry_stand.glb', pos: [2.04, 0.0, -1.84], h: 0.82, ry: -0.35 },
      );
    } else if (roomId === 'home_starlight_observatory') {
      placements.push(
        { url: './models/decor/decor_floor_lamp.glb', pos: [-0.88, 0.0, -1.96], h: 1.52, ry: 0.25 },
      );
    }

    if (hasConsole) {
      const stand = new THREE.Group();
      stand.position.copy(TV_STAND_ORIGIN);
      stand.rotation.y = TV_STAND_ROT_Y;
      const woodMat = new THREE.MeshStandardMaterial({ color: '#b87b48', roughness: 0.52 });
      const legMat = new THREE.MeshStandardMaterial({ color: '#7d4a26', roughness: 0.60 });
      const topMesh = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.08, 0.74), woodMat);
      topMesh.position.y = 0.34;
      topMesh.castShadow = true;
      topMesh.receiveShadow = true;
      const shelfMesh = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.05, 0.60), woodMat);
      shelfMesh.position.y = 0.14;
      shelfMesh.receiveShadow = true;
      stand.add(topMesh, shelfMesh);
      const legGeo = new THREE.CylinderGeometry(0.045, 0.032, 0.34, 8);
      for (const [lx, lz] of [[-0.68, -0.26], [0.68, -0.26], [-0.68, 0.26], [0.68, 0.26]] as const) {
        const leg = new THREE.Mesh(legGeo, legMat);
        leg.position.set(lx, 0.17, lz);
        leg.castShadow = true;
        stand.add(leg);
      }
      this.roomDecorGroup.add(stand);

      const tvPos = tvStandLocalToWorld(-0.30, TV_STAND_TOP_Y, 0.0);
      placements.push({
        url: './models/arcade/decor_crt_tv.glb',
        pos: [tvPos.x, tvPos.y, tvPos.z],
        h: 0.74,
        ry: TV_STAND_ROT_Y,
      });
    }

    if (typeof window !== 'undefined') {
      for (const p of placements) {
        void loadStandaloneGlb(p.url, p.h, new THREE.Vector3(...p.pos)).then((grp) => {
          if (!grp) return;
          if (this.disposed || this.roomDecorToken !== token) return;
          if (p.ry) grp.rotation.y = p.ry;
          grp.traverse((n) => {
            if ((n as THREE.Mesh).isMesh) {
              n.castShadow = true;
              n.receiveShadow = true;
            }
          });
          this.roomDecorGroup.add(grp);
        });
      }
    }
  }

  private applyRoomLightingMood(roomId: string): void {
    if (roomId === 'home_starlight_observatory') {
      this.lightRig.keyLight.color.set('#ffe4ae');
      this.lightRig.keyLight.intensity = 1.95;
      this.lightRig.hemiLight.color.set('#b4aaff');
      this.lightRig.hemiLight.groundColor.set('#2c1e4a');
      this.lightRig.hemiLight.intensity = 0.68;
      this.lightRig.rimLight.color.set('#96c2ff');
      this.lightRig.rimLight.intensity = 0.72;
      this.moteMat.color.set('#ffe480');
    } else if (roomId === 'home_matcha_veranda') {
      this.lightRig.keyLight.color.set('#fff6db');
      this.lightRig.keyLight.intensity = 2.15;
      this.lightRig.hemiLight.color.set('#e6f7df');
      this.lightRig.hemiLight.groundColor.set('#4e5932');
      this.lightRig.hemiLight.intensity = 0.64;
      this.lightRig.rimLight.color.set('#b8f0cf');
      this.lightRig.rimLight.intensity = 0.62;
      this.moteMat.color.set('#eef9c8');
    } else if (roomId === 'home_berry_patisserie') {
      this.lightRig.keyLight.color.set('#ffefe6');
      this.lightRig.keyLight.intensity = 2.18;
      this.lightRig.hemiLight.color.set('#ffebf2');
      this.lightRig.hemiLight.groundColor.set('#733f4a');
      this.lightRig.hemiLight.intensity = 0.66;
      this.lightRig.rimLight.color.set('#ffcee6');
      this.lightRig.rimLight.intensity = 0.60;
      this.moteMat.color.set('#ffe9c2');
    } else {
      this.lightRig.keyLight.color.set('#fff0d2');
      this.lightRig.keyLight.intensity = 2.28;
      this.lightRig.hemiLight.color.set('#d2ecff');
      this.lightRig.hemiLight.groundColor.set('#6e4228');
      this.lightRig.hemiLight.intensity = 0.66;
      this.lightRig.rimLight.color.set('#ffd4e5');
      this.lightRig.rimLight.intensity = 0.64;
      this.moteMat.color.set('#fff1bd');
    }
  }

  public triggerSlotInteract(slotId: RoomSlotId): void {
    const entry = this.slotEntries.get(slotId);
    if (!entry || !entry.actor || !entry.itemId) return;
    const clipName = getInteractClipForItem(entry.itemId);
    entry.actor.playClip(clipName, 0.16, true);
    entry.clipReturnTimerSec = 0.95;
    entry.scaleSpring.position = 0.88;
    entry.scaleSpring.target = 1.0;
  }

  public triggerPetCat(catId: string): void {
    const entry = this.catEntries.get(catId);
    if (!entry) return;
    const hasPet = entry.actor.actions.has('pet');
    entry.actor.playClip(hasPet ? 'pet' : 'happy', 0.14, true);
    entry.clipReturnTimerSec = 1.05;
    entry.hopSpring.position = 0.18;
    entry.hopSpring.target = 0;

    const headWorld = entry.actor.root.position.clone().add(new THREE.Vector3(0, 0.72, 0.06));
    this.spawnHeartBurst(headWorld, 5);
  }

  private spawnHeartBurst(origin: THREE.Vector3, count: number): void {
    let spawned = 0;
    for (const p of this.heartPool) {
      if (p.active) continue;
      p.active = true;
      p.elapsedSec = 0;
      p.lifeSec = 0.85 + spawned * 0.08;
      const spread = (spawned - (count - 1) * 0.5) * 0.16;
      p.vx = spread * 0.55;
      p.vy = 0.65 + (spawned % 2) * 0.18;
      p.vz = 0.08;
      p.mesh.position.copy(origin).add(new THREE.Vector3(spread * 0.35, 0, 0));
      p.mesh.scale.setScalar(0.4);
      p.mesh.visible = true;
      p.material.opacity = 1;
      spawned += 1;
      if (spawned >= count) break;
    }
  }

  private updateCameraFraming(dtSec: number, elapsedSec: number): void {
    const tilt = gyroTilt.getTilt();
    const baseAzimuth = 0.62;
    const yawOffset = this.orbitYawSpring.step(dtSec);
    const pitchOffset = this.orbitPitchSpring.step(dtSec);
    const panX = this.mapPanXSpring.step(dtSec);
    const panZ = this.mapPanZSpring.step(dtSec);

    // Indoor camera framing (cameraZoom = 1.0)
    const yaw =
      baseAzimuth + yawOffset + tilt.x * 0.34 + Math.sin(elapsedSec * 0.32) * 0.02;
    const indoorRadius =
      this.width > 0 && this.height > 0 && this.width / this.height < 0.6 ? 11.4 : 10.6;
    const indoorPos = new THREE.Vector3(
      this.lookAtTarget.x + Math.sin(yaw) * indoorRadius,
      clampValue(
        this.baseCamPos.y + pitchOffset * 2.1 + Math.cos(elapsedSec * 0.28) * 0.04,
        3.0,
        8.2,
      ),
      this.lookAtTarget.z + Math.cos(yaw) * indoorRadius,
    );
    const indoorLook = new THREE.Vector3(
      this.lookAtTarget.x + tilt.x * 0.24,
      this.lookAtTarget.y - 0.26 + tilt.y * 0.16,
      this.lookAtTarget.z,
    );

    // Elevated 3D Biome Map overview framing (cameraZoom = 0.0)
    const mapPos = new THREE.Vector3(
      panX + 3.5 + tilt.x * 1.1,
      27.0,
      panZ + 28.5 + tilt.y * 0.9,
    );
    const mapLook = new THREE.Vector3(panX, 0.8, panZ);

    const zSmooth = smoothstep01(this.cameraZoom);
    this.camera.position.lerpVectors(mapPos, indoorPos, zSmooth);
    const targetLook = new THREE.Vector3().lerpVectors(mapLook, indoorLook, zSmooth);
    this.camera.lookAt(targetLook);

    const aspect = this.width > 0 && this.height > 0 ? this.width / this.height : 3 / 4;
    const indoorFov = aspect < 0.56 ? 49 : aspect < 0.9 ? 43 : 33;
    const mapFov = aspect < 0.56 ? 52 : aspect < 0.9 ? 46 : 38;
    const nextFov = THREE.MathUtils.lerp(mapFov, indoorFov, zSmooth);
    if (Math.abs(this.camera.fov - nextFov) > 0.05) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    } else if (this.width > 0 && this.height > 0) {
      this.camera.updateProjectionMatrix();
    }

    this.camera.updateMatrixWorld();
  }

  public onUpdate(dtSec: number, elapsedSec: number): void {
    if (this.disposed) return;

    this.updateCameraFraming(dtSec, elapsedSec);

    if (this.biomeWorldGroup.visible) {
      this.biomeWorld.update(dtSec, elapsedSec);
    }

    this.roomActor?.update(dtSec);

    for (const entry of this.slotEntries.values()) {
      if (!entry.actor) continue;
      entry.actor.update(dtSec);
      const anchor = getEffectiveSlotAnchor(entry.slot.id, entry.itemId);
      const tierBoost = 1 + (entry.tier - 1) * 0.045;
      const springMul = entry.scaleSpring.step(dtSec);
      entry.actor.root.scale.setScalar(anchor.heightScale * tierBoost * springMul);

      if (entry.clipReturnTimerSec > 0) {
        entry.clipReturnTimerSec -= dtSec;
        if (entry.clipReturnTimerSec <= 0) {
          entry.clipReturnTimerSec = 0;
          entry.actor.playClip('idle', 0.25, false);
        }
      }
    }

    const occupiedSlots: RoomSlotId[] = [];
    for (const [sid, se] of this.slotEntries.entries()) {
      if (se.itemId && se.actor) occupiedSlots.push(sid);
    }

    for (const entry of this.catEntries.values()) {
      const curPos = entry.actor.root.position;
      let moveX = 0;
      let moveZ = 0;
      let walkBobY = 0;

      entry.aiTimerSec -= dtSec;

      if (entry.aiState === 'walking') {
        const dx = entry.targetPos.x - curPos.x;
        const dz = entry.targetPos.z - curPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.08) {
          const speed = 0.56;
          const step = Math.min(dist, speed * dtSec);
          moveX = (dx / dist) * step;
          moveZ = (dz / dist) * step;
          walkBobY = Math.abs(Math.sin(elapsedSec * 9.0 + entry.phase)) * 0.048;

          const desiredYaw = Math.atan2(dx, dz);
          const diff = Math.atan2(
            Math.sin(desiredYaw - entry.facingY),
            Math.cos(desiredYaw - entry.facingY),
          );
          entry.facingY += diff * Math.min(1, dtSec * 6.5);
        } else {
          if (entry.targetSlotId && this.slotEntries.get(entry.targetSlotId)?.itemId) {
            entry.aiState = 'playing_item';
            entry.aiTimerSec = 2.6 + ((entry.phase * 1.7) % 1.4);
            entry.actor.playClip(
              entry.targetSlotId.startsWith('furn_') ? 'sit' : 'interact',
              0.18,
              false,
            );
            if (elapsedSec - entry.lastInteractTriggerSec > 1.8) {
              entry.lastInteractTriggerSec = elapsedSec;
              this.triggerSlotInteract(entry.targetSlotId);
              this.spawnHeartBurst(curPos.clone().add(new THREE.Vector3(0, 0.72, 0.05)), 2);
            }
          } else if (Math.sin(elapsedSec * 1.7 + entry.phase) > 0.25) {
            entry.aiState = 'waving';
            entry.aiTimerSec = 2.1;
            entry.actor.playClip('happy', 0.18, false);
          } else {
            entry.aiState = 'napping';
            entry.aiTimerSec = 2.4;
            entry.actor.playClip('sleep', 0.22, false);
          }
        }
      } else {
        if (entry.aiState === 'playing_item' && entry.targetSlotId) {
          const propAnchor = SLOT_ANCHORS_3D[entry.targetSlotId];
          const dy = Math.atan2(
            propAnchor.position.x - curPos.x,
            propAnchor.position.z - curPos.z,
          );
          const diff = Math.atan2(Math.sin(dy - entry.facingY), Math.cos(dy - entry.facingY));
          entry.facingY += diff * Math.min(1, dtSec * 4.5);
        } else if (entry.aiState === 'waving') {
          const diff = Math.atan2(Math.sin(0 - entry.facingY), Math.cos(0 - entry.facingY));
          entry.facingY += diff * Math.min(1, dtSec * 4.0);
        }

        if (entry.aiTimerSec <= 0) {
          entry.aiState = 'walking';
          entry.actor.playClip('idle', 0.22, false);
          entry.aiTimerSec = 6.0;

          const roll = Math.abs(Math.sin((elapsedSec + entry.phase) * 3.17));
          if (occupiedSlots.length > 0 && roll < 0.55) {
            const pickedSlot =
              occupiedSlots[Math.floor((elapsedSec * 1.3 + entry.phase * 2.1) % occupiedSlots.length)];
            const sa = SLOT_ANCHORS_3D[pickedSlot];
            entry.targetSlotId = pickedSlot;
            entry.targetPos.set(
              clampValue(sa.position.x * 0.85, -1.75, 1.85),
              0,
              clampValue(sa.position.z + 0.68, -0.55, 1.48),
            );
          } else {
            entry.targetSlotId = null;
            const nextWpIdx = Math.floor(
              (entry.waypointIndex + 1 + elapsedSec * 0.35 + entry.phase) % CAT_PATROL_ANCHORS_3D.length,
            );
            const wp = CAT_PATROL_ANCHORS_3D[nextWpIdx];
            entry.targetPos.set(
              wp.center.x + Math.sin(elapsedSec + entry.phase) * 0.32,
              0,
              wp.center.z + Math.cos(elapsedSec * 0.7 + entry.phase) * 0.20,
            );
          }
        }
      }

      const nextX = clampValue(curPos.x + moveX, -1.05, 1.55);
      const nextZ = clampValue(curPos.z + moveZ, 0.12, 1.98);
      let sepX = nextX;
      let sepZ = nextZ;
      for (const other of this.catEntries.values()) {
        if (other === entry) continue;
        const dx = sepX - other.actor.root.position.x;
        const dz = sepZ - other.actor.root.position.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.001 && d < 0.72) {
          const push = (0.72 - d) * 0.25;
          sepX = clampValue(sepX + (dx / d) * push, -1.05, 1.55);
          sepZ = clampValue(sepZ + (dz / d) * push, 0.12, 1.98);
        }
      }
      const hopY = Math.max(0, entry.hopSpring.step(dtSec)) + walkBobY;
      entry.actor.root.position.set(sepX, hopY, sepZ);
      adjustShadowDiscForRug(entry.actor, sepX, sepZ);
      entry.actor.root.rotation.y = entry.facingY;

      entry.actor.update(dtSec);

      if (entry.clipReturnTimerSec > 0) {
        entry.clipReturnTimerSec -= dtSec;
        if (entry.clipReturnTimerSec <= 0) {
          entry.clipReturnTimerSec = 0;
          entry.actor.playClip('idle', 0.25, false);
        }
      }
    }

    for (const p of this.heartPool) {
      if (!p.active) continue;
      p.elapsedSec += dtSec;
      const norm = p.elapsedSec / p.lifeSec;
      if (norm >= 1) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.mesh.position.x += p.vx * dtSec;
      p.mesh.position.y += p.vy * dtSec;
      p.mesh.position.z += p.vz * dtSec;
      p.mesh.quaternion.copy(this.camera.quaternion);
      const scale = norm < 0.25 ? 0.5 + norm * 3.0 : 1.25 - (norm - 0.25) * 0.4;
      p.mesh.scale.setScalar(scale);
      p.material.opacity = norm < 0.2 ? norm / 0.2 : Math.max(0, 1 - (norm - 0.2) / 0.8);
    }

    for (const m of this.dustMotes) {
      const mt = elapsedSec * m.speed + m.phase;
      m.mesh.position.set(
        m.basePos.x + Math.sin(mt) * 0.14,
        m.basePos.y + Math.cos(mt * 1.15) * 0.1,
        m.basePos.z + Math.sin(mt * 0.7) * 0.08,
      );
      m.mesh.rotation.y = mt;
    }
  }

  public getProjectedOverlays(
    stageW: number,
    stageH: number,
    placedItems?: Partial<Record<RoomSlotId, string>>,
  ): CatHomeProjectedOverlays {
    const slots = {} as Record<RoomSlotId, CatHomeProjectedSlotOverlay>;
    const cats: Record<string, CatHomeProjectedCatOverlay> = {};

    if (stageW <= 0 || stageH <= 0) {
      for (const slot of ROOM_SLOTS) {
        slots[slot.id] = {
          slotId: slot.id,
          leftPct: slot.xPct,
          topPct: slot.yPct,
          leftPx: 0,
          topPx: 0,
        };
      }
      this.activeResidentIds.forEach((catId, index) => {
        const wp = CAT_ROAM_WAYPOINTS[index % CAT_ROAM_WAYPOINTS.length];
        cats[catId] = {
          catId,
          leftPct: wp.xPct,
          topPct: wp.yPct,
          leftPx: 0,
          topPx: 0,
        };
      });
      return { slots, cats };
    }

    this.camera.updateMatrixWorld();
    const projected = new THREE.Vector3();

    for (const slot of ROOM_SLOTS) {
      const slotItemId =
        placedItems !== undefined
          ? (placedItems[slot.id] ?? null)
          : (this.slotEntries.get(slot.id)?.itemId ?? null);
      const anchor = getEffectiveSlotAnchor(slot.id, slotItemId);
      const isOccupied = Boolean(slotItemId);
      projected.set(
        anchor.position.x,
        anchor.position.y + (isOccupied ? 0.08 : 0.22),
        anchor.position.z,
      );
      projected.project(this.camera);

      const halfW = (isOccupied ? 28 : 19) * slot.scale;
      const btnH = (isOccupied ? 36 : 38) * slot.scale;

      const rawX = (projected.x * 0.5 + 0.5) * stageW;
      const rawY = (-projected.y * 0.5 + 0.5) * stageH;
      const clampedX = clampValue(rawX, halfW + 2, stageW - halfW - 2);
      const clampedY = clampValue(rawY, btnH + 2, stageH - 2);

      slots[slot.id] = {
        slotId: slot.id,
        leftPx: clampedX,
        topPx: clampedY,
        leftPct: (clampedX / stageW) * 100,
        topPct: (clampedY / stageH) * 100,
      };
    }

    for (const entry of this.catEntries.values()) {
      const wpFallback =
        CAT_ROAM_WAYPOINTS[entry.waypointIndex % CAT_ROAM_WAYPOINTS.length];
      projected.copy(entry.actor.root.position);
      projected.y = 0;
      projected.project(this.camera);

      const halfW = 23 * wpFallback.scale;
      const btnH = 58 * wpFallback.scale;
      const rawX = (projected.x * 0.5 + 0.5) * stageW;
      const rawY = (-projected.y * 0.5 + 0.5) * stageH;

      const clampedX = clampValue(rawX, halfW + 2, stageW - halfW - 2);
      const clampedY = clampValue(rawY, btnH + 2, stageH - 2);

      cats[entry.catId] = {
        catId: entry.catId,
        leftPx: clampedX,
        topPx: clampedY,
        leftPct: (clampedX / stageW) * 100,
        topPct: (clampedY / stageH) * 100,
      };
    }

    return { slots, cats };
  }

  public getMetrics(): CatHomeSceneMetrics {
    let meshCount = 0;
    let slotActorCount = 0;
    let activeHeartParticles = 0;

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) meshCount += 1;
    });
    for (const entry of this.slotEntries.values()) {
      if (entry.actor) slotActorCount += 1;
    }
    for (const p of this.heartPool) {
      if (p.active) activeHeartParticles += 1;
    }

    const stageMetrics = this.stageRef?.getMetrics();
    return {
      width: stageMetrics?.width ?? this.width,
      height: stageMetrics?.height ?? this.height,
      drawCalls: stageMetrics?.drawCalls ?? 0,
      triangles: stageMetrics?.triangles ?? 0,
      meshCount,
      roomId: this.currentRoomId ?? 'home_sunny_attic',
      slotActorCount,
      residentCatCount: this.catEntries.size,
      activeHeartParticles,
      cameraZoom: this.cameraZoom,
      exteriorOpacity: this.exteriorOpacity,
      blurStrength: this.blurStrength,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.unbindPointerFn?.();
    this.unbindPointerFn = null;

    this.roomActor?.dispose();
    this.roomActor = null;

    this.exteriorShell?.dispose();
    this.exteriorShell = null;

    this.biomeWorld.dispose();

    for (const entry of this.slotEntries.values()) {
      entry.actor?.dispose();
      entry.actor = null;
    }
    for (const entry of this.catEntries.values()) {
      entry.actor.dispose();
    }
    this.catEntries.clear();

    this.heartGeo.dispose();
    for (const p of this.heartPool) {
      p.material.dispose();
    }
    this.moteGeo.dispose();
    this.moteMat.dispose();
    this.lightRig.dispose();
    this.stageRef = null;
  }
}

export { BIOME_WORLD_SPECS };
