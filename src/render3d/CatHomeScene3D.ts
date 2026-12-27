import * as THREE from 'three';
import { hasReady3DModel } from '../assets/modelRegistry.ts';
import { GAME_CONFIG } from '../config.ts';
import type { GameSnapshot, RoomSlotId } from '../core/types.ts';
import { CAT_BY_ID } from '../gacha/catalog.ts';
import { CAT_ROAM_WAYPOINTS, ROOM_SLOTS, type RoomSlotSpec } from '../home/room.ts';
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
} from './cozyMaterials.ts';
import type {
  SecondaryStageController,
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

interface ResidentCatEntry {
  catId: string;
  waypointIndex: number;
  actor: AnimatedActor3D;
  spawnToken: number;
  phase: number;
  facingY: number;
  hopSpring: SpringValue;
  clipReturnTimerSec: number;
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

const SLOT_ANCHORS_3D: Record<RoomSlotId, SlotAnchor3D> = {
  furn_left: {
    position: new THREE.Vector3(-1.38, 0, -0.38),
    rotationY: 0.28,
    heightScale: 0.85,
  },
  furn_right: {
    position: new THREE.Vector3(1.38, 0, -0.38),
    rotationY: -0.28,
    heightScale: 0.85,
  },
  scratch_left: {
    position: new THREE.Vector3(-0.82, 0, -1.36),
    rotationY: 0.18,
    heightScale: 0.84,
  },
  scratch_right: {
    position: new THREE.Vector3(0.96, 0, -1.36),
    rotationY: -0.18,
    heightScale: 0.84,
  },
  toy_center: {
    position: new THREE.Vector3(-0.20, 0, 0.24),
    rotationY: 0.08,
    heightScale: 0.96,
  },
  toy_nook: {
    position: new THREE.Vector3(0.56, 0, -1.16),
    rotationY: -0.1,
    heightScale: 0.92,
  },
};

const CAT_PATROL_ANCHORS_3D: readonly RoamPatrolAnchor3D[] = [
  { center: new THREE.Vector3(-0.98, 0, 0.68), ampX: 0.09, ampZ: 0.05, speed: 0.82 },
  { center: new THREE.Vector3(-0.46, 0, 1.08), ampX: 0.09, ampZ: 0.04, speed: 0.72 },
  { center: new THREE.Vector3(0.48, 0, 0.70), ampX: 0.09, ampZ: 0.05, speed: 0.78 },
  { center: new THREE.Vector3(0.98, 0, 1.10), ampX: 0.09, ampZ: 0.04, speed: 0.86 },
  { center: new THREE.Vector3(-1.16, 0, 1.02), ampX: 0.07, ampZ: 0.04, speed: 0.68 },
  { center: new THREE.Vector3(1.16, 0, 0.66), ampX: 0.07, ampZ: 0.04, speed: 0.74 },
];

const ROOM_BG_HEX: Record<string, string> = {
  home_sunny_attic: '#f7e5cf',
  home_matcha_veranda: '#e7efd9',
  home_berry_patisserie: '#f7dce4',
  home_starlight_observatory: '#231c3d',
};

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
  if (roomActor.source !== 'procedural') {
    roomActor.root.position.y = 0;
    return;
  }
  const scaleY = roomActor.modelGroup.scale.y || 1;
  // In proceduralProps.ts `buildHomeRoom`, floor box height = 0.16 with top at local y = 0
  // and bottom at local y = -0.16. After `groundAndNormalizeModel`, bottom is at 0 so floor top is +0.16 * scaleY.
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

export class CatHomeScene3D implements SecondaryStageController {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly baseCamPos = new THREE.Vector3(0, 2.48, 7.35);
  private readonly lookAtTarget = new THREE.Vector3(0, 1.12, -0.30);
  private readonly lightRig: CozyLightRig;

  private readonly roomGroup = new THREE.Group();
  private readonly propsGroup = new THREE.Group();
  private readonly catsGroup = new THREE.Group();
  private readonly fxGroup = new THREE.Group();

  private currentRoomId: string | null = null;
  private roomActor: AnimatedActor3D | null = null;
  private roomSpawnToken = 0;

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

  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(ROOM_BG_HEX.home_sunny_attic);

    this.camera = new THREE.PerspectiveCamera(41, 3 / 4, 0.1, 40);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.lookAtTarget);

    this.lightRig = createCozyLightRig(this.scene, {
      keyColor: '#fff5e4',
      keyIntensity: 0.94,
      keyPosition: [3.2, 5.6, 4.8],
      hemiSkyColor: '#fff8ef',
      hemiGroundColor: '#7a523c',
      hemiIntensity: 0.6,
      rimColor: '#cfe8ff',
      rimIntensity: 0.4,
      rimPosition: [-3.8, 3.4, -3.5],
      environmentIntensity: 0.28,
    });

    this.roomGroup.name = 'home-room-group';
    this.propsGroup.name = 'home-props-group';
    this.catsGroup.name = 'home-cats-group';
    this.fxGroup.name = 'home-fx-group';
    this.scene.add(this.roomGroup, this.propsGroup, this.catsGroup, this.fxGroup);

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
    this.camera.fov = aspect < 0.9 ? 41 : 34;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  public onContextRestored(
    _renderer: THREE.WebGLRenderer,
    envTexture: THREE.Texture,
  ): void {
    this.scene.environment = envTexture;
  }

  public syncState(snapshot: GameSnapshot): void {
    if (this.disposed) return;
    const isInitial = !this.hasSyncedOnce;
    this.hasSyncedOnce = true;

    const targetRoomId = snapshot.equippedHomeId || 'home_sunny_attic';
    this.ensureRoom(targetRoomId);

    // Sync all 6 room slots with ID-diffing
    for (const slot of ROOM_SLOTS) {
      const entry = this.slotEntries.get(slot.id)!;
      const nextItemId = snapshot.placedItems[slot.id] ?? null;
      const nextTier = nextItemId
        ? (snapshot.ownedHomeItems[nextItemId]?.tier ?? 1)
        : 1;

      if (entry.itemId === nextItemId) {
        if (entry.actor && entry.tier !== nextTier) {
          entry.tier = nextTier;
          const anchor = SLOT_ANCHORS_3D[slot.id];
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

      const anchor = SLOT_ANCHORS_3D[slot.id];
      const tierBoost = 1 + (nextTier - 1) * 0.045;
      const procActor = spawnProceduralActor3D(nextItemId, anchor.position.clone(), {
        outline: true,
      });
      procActor.root.rotation.y = anchor.rotationY;
      procActor.root.scale.setScalar(anchor.heightScale * tierBoost);
      adjustShadowDiscForRug(procActor, anchor.position.x, anchor.position.z);
      this.propsGroup.add(procActor.root);
      entry.actor = procActor;

      if (!isInitial) {
        entry.scaleSpring.position = 0.72;
        entry.scaleSpring.target = 1.0;
        this.triggerSlotInteract(slot.id);
      }

      if (hasReady3DModel(nextItemId)) {
        void trySpawnActor3D(nextItemId, anchor.position.clone()).then((glbActor) => {
          if (!glbActor) return;
          if (this.disposed || entry.spawnToken !== token || entry.itemId !== nextItemId) {
            glbActor.dispose();
            return;
          }
          entry.actor?.dispose();
          glbActor.root.rotation.y = anchor.rotationY;
          glbActor.root.scale.setScalar(anchor.heightScale * tierBoost);
          adjustShadowDiscForRug(glbActor, anchor.position.x, anchor.position.z);
          this.propsGroup.add(glbActor.root);
          entry.actor = glbActor;
        });
      }
    }

    // Sync up to 6 resident cats with ID-diffing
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
      };
      this.catEntries.set(catId, entry);

      if (hasReady3DModel(catId)) {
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

    this.scene.background = new THREE.Color(
      ROOM_BG_HEX[roomId] ?? ROOM_BG_HEX.home_sunny_attic,
    );
    this.applyRoomLightingMood(roomId);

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

    if (hasReady3DModel(roomId)) {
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

  private applyRoomLightingMood(roomId: string): void {
    if (roomId === 'home_starlight_observatory') {
      this.lightRig.keyLight.color.set('#ffe4b8');
      this.lightRig.keyLight.intensity = 0.78;
      this.lightRig.hemiLight.color.set('#b8b0f5');
      this.lightRig.hemiLight.groundColor.set('#3b2c59');
      this.lightRig.hemiLight.intensity = 0.68;
      this.lightRig.rimLight.color.set('#9ec6ff');
      this.lightRig.rimLight.intensity = 0.54;
      this.moteMat.color.set('#ffe480');
    } else if (roomId === 'home_matcha_veranda') {
      this.lightRig.keyLight.color.set('#fff9e6');
      this.lightRig.keyLight.intensity = 0.92;
      this.lightRig.hemiLight.color.set('#f4ffe8');
      this.lightRig.hemiLight.groundColor.set('#6d6946');
      this.lightRig.hemiLight.intensity = 0.62;
      this.lightRig.rimLight.color.set('#bfe8cf');
      this.lightRig.rimLight.intensity = 0.42;
      this.moteMat.color.set('#eef9c8');
    } else if (roomId === 'home_berry_patisserie') {
      this.lightRig.keyLight.color.set('#fff2eb');
      this.lightRig.keyLight.intensity = 0.94;
      this.lightRig.hemiLight.color.set('#fff0f5');
      this.lightRig.hemiLight.groundColor.set('#874f5b');
      this.lightRig.hemiLight.intensity = 0.6;
      this.lightRig.rimLight.color.set('#ffd6eb');
      this.lightRig.rimLight.intensity = 0.4;
      this.moteMat.color.set('#ffe9c2');
    } else {
      this.lightRig.keyLight.color.set('#fff5e4');
      this.lightRig.keyLight.intensity = 0.94;
      this.lightRig.hemiLight.color.set('#fff8ef');
      this.lightRig.hemiLight.groundColor.set('#7a523c');
      this.lightRig.hemiLight.intensity = 0.6;
      this.lightRig.rimLight.color.set('#cfe8ff');
      this.lightRig.rimLight.intensity = 0.4;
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

  public onUpdate(dtSec: number, elapsedSec: number): void {
    if (this.disposed) return;

    // Gentle camera breathing
    this.camera.position.set(
      this.baseCamPos.x + Math.sin(elapsedSec * 0.45) * 0.06,
      this.baseCamPos.y + Math.cos(elapsedSec * 0.35) * 0.03,
      this.baseCamPos.z,
    );
    this.camera.lookAt(this.lookAtTarget);
    this.camera.updateMatrixWorld();

    this.roomActor?.update(dtSec);

    // Update slot items & spring bounce
    for (const entry of this.slotEntries.values()) {
      if (!entry.actor) continue;
      entry.actor.update(dtSec);
      const anchor = SLOT_ANCHORS_3D[entry.slot.id];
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

    // Update roaming resident cats along clear patrol paths
    for (const entry of this.catEntries.values()) {
      const wp = CAT_PATROL_ANCHORS_3D[entry.waypointIndex % CAT_PATROL_ANCHORS_3D.length];
      const t = elapsedSec * wp.speed + entry.phase;
      const nextX = wp.center.x + Math.sin(t) * wp.ampX;
      const nextZ = wp.center.z + Math.cos(t * 0.72) * wp.ampZ;
      const vx = Math.cos(t) * wp.ampX * wp.speed;
      const vz = -Math.sin(t * 0.72) * wp.ampZ * wp.speed * 0.72;

      const hopY = Math.max(0, entry.hopSpring.step(dtSec));
      entry.actor.root.position.set(nextX, hopY, nextZ);
      adjustShadowDiscForRug(entry.actor, nextX, nextZ);

      // Gentle facing along horizontal motion biased forward (+Z) so cat faces are readable
      const targetYaw = Math.atan2(vx * 0.85, Math.max(0.28, Math.abs(vz) + 0.35));
      const diff = Math.atan2(
        Math.sin(targetYaw - entry.facingY),
        Math.cos(targetYaw - entry.facingY),
      );
      entry.facingY += diff * Math.min(1, dtSec * 5.0);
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

    // Update rising heart particles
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

    // Update floating dust motes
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

  /**
   * Projects 3D slot & cat anchor positions to clamped 2D stage coordinates
   * (`transform: translate(-50%, -100%)` anchor convention).
   * Falls back cleanly to `ROOM_SLOTS` / `CAT_ROAM_WAYPOINTS` percentages when `stageW <= 0 || stageH <= 0`.
   */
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
      const anchor = SLOT_ANCHORS_3D[slot.id];
      const isOccupied = Boolean(
        placedItems ? placedItems[slot.id] : this.slotEntries.get(slot.id)?.itemId,
      );
      projected.set(anchor.position.x, isOccupied ? 0.08 : 0.22, anchor.position.z);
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
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.roomActor?.dispose();
    this.roomActor = null;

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
