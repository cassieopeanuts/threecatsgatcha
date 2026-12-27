import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { hasReady3DModel } from '../assets/modelRegistry.ts';
import type { BoardGrid, CascadeStep, CellCoord, Tile, TileKind } from '../core/types.ts';
import {
  type AnimatedActor3D,
  crossFadeActorClip,
  spawnProceduralActor3D,
  SpringValue,
  trySpawnActor3D,
} from './catActor3D.ts';
import { createPawGeometries, disposePawGeometries, type PawGeometries } from './pawGeometry.ts';
import {
  createPawMaterialBank,
  disposePawMaterialBank,
  PAW_VISUAL_SPECS,
  type PawMaterialBank,
} from './pawMaterials.ts';

export interface BoardScene3DOptions {
  container: HTMLElement;
  rows: number;
  cols: number;
  onSwapAttempt: (a: CellCoord, b: CellCoord) => void;
  onTapCell: (coord: CellCoord) => void;
  onAnimationIdle?: () => void;
}

export interface TileScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FlipStateSnapshot {
  activeFlipCount: number;
  maxFlipAngleRad: number;
  flippedKinds: TileKind[];
  flippedCoords: CellCoord[];
}

export interface WebGLMetrics {
  width: number;
  height: number;
  drawCalls: number;
  meshCount: number;
  companionCats: number;
  activeOrbs: number;
  isAnimating?: boolean;
  paused?: boolean;
  contextLost?: boolean;
}

interface TileInstance {
  id: number;
  kind: TileKind;
  row: number;
  col: number;
  group: THREE.Group;
  pawMesh: THREE.Mesh;
  actor?: AnimatedActor3D;
  squishSpring: SpringValue;
  disposed: boolean;
}

interface CompanionCatSlot {
  catId: string;
  element: TileKind;
  actor: AnimatedActor3D;
  baseX: number;
  baseY: number;
  baseZ: number;
  bounceSpring: SpringValue;
  clipMode: 'idle' | 'happy' | 'skill';
  clipRemainingSec: number;
  auraRing: THREE.Mesh;
  auraMat: THREE.MeshBasicMaterial;
  upgradeToken: number;
}

interface MatchEnergyOrb {
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  haloMesh: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  haloMat: THREE.MeshBasicMaterial;
  active: boolean;
  delaySec: number;
  elapsedSec: number;
  durationSec: number;
  startPos: THREE.Vector3;
  ctrlPos: THREE.Vector3;
  endPos: THREE.Vector3;
  kind: TileKind;
  targetCatIdx: number;
}

interface DustMoteData {
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  speed: number;
  ampX: number;
  ampY: number;
}

interface MoveAnimEntry {
  tile: TileInstance;
  fromX: number;
  fromY: number;
  fromZ: number;
  toX: number;
  toY: number;
  toZ: number;
  hopZ: number;
  isSpawn?: boolean;
}

interface FlipAnimEntry {
  tile: TileInstance;
  kind: TileKind;
  angleRad: number;
}

interface SparkleParticle {
  mesh: THREE.Mesh;
  active: boolean;
  elapsedMs: number;
  lifeMs: number;
  vx: number;
  vy: number;
  vz: number;
  spinX: number;
  spinZ: number;
  maxScale: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  active: boolean;
  elapsedMs: number;
  lifeMs: number;
  startScale: number;
  maxScale: number;
}

interface PopupSlot {
  el: HTMLDivElement;
  countEl: HTMLSpanElement;
  comboEl: HTMLSpanElement;
  active: boolean;
  elapsedMs: number;
  lifeMs: number;
  startX: number;
  startY: number;
}

type AnimationPhase =
  | { type: 'idle' }
  | {
      type: 'invalid_swap';
      elapsedMs: number;
      durationMs: number;
      tileA: TileInstance | null;
      tileB: TileInstance | null;
      posA: THREE.Vector3;
      posB: THREE.Vector3;
    }
  | {
      type: 'swap_slide';
      elapsedMs: number;
      durationMs: number;
      moves: MoveAnimEntry[];
    }
  | {
      type: 'flip';
      elapsedMs: number;
      durationMs: number;
      step: CascadeStep;
      flips: FlipAnimEntry[];
      wave1Emitted: boolean;
      wave2Emitted: boolean;
    }
  | {
      type: 'gravity';
      elapsedMs: number;
      durationMs: number;
      moves: MoveAnimEntry[];
    }
  | {
      type: 'settle';
      elapsedMs: number;
      durationMs: number;
      moves: MoveAnimEntry[];
    };

const CELL_SPACING = 1.0;
const CAMERA_FOV_DEG = 31;
const CAMERA_TILT_DEG = 9;
const SWIPE_THRESHOLD_PX = 18;
const SWAP_SLIDE_MS = 160;
const INVALID_SWAP_MS = 200;
const FLIP_DURATION_MS = 520;
const FLIP_HOLD_NORM = 0.50;
const GRAVITY_DURATION_MS = 270;
const SETTLE_DURATION_MS = 210;
const SPARKLE_POOL_SIZE = 240;
const SPARKLES_PER_TILE_WAVE1 = 10;
const SPARKLES_PER_TILE_WAVE2 = 6;
const SHOCKWAVE_POOL_SIZE = 48;
const POPUP_POOL_SIZE = 12;
const POPUP_DURATION_MS = 820;
const PEEK_CAT_Y = 3.92;
const PEEK_CAT_Z = -0.22;
const PEEK_CAT_HEIGHT = 0.54;
const PEEK_CAT_TWO_OFFSET_X = 1.45;
const ORB_POOL_SIZE = 24;
const MAX_ORBS_PER_BURST = 12;
const DUST_MOTE_COUNT = 26;
const DUST_MOTE_Z = -0.42;

function easeOutCubic(t: number): number {
  const u = 1 - Math.max(0, Math.min(1, t));
  return 1 - u * u * u;
}

function easeInQuad(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return u * u;
}

function easeInOutQuad(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
}

export class BoardScene3D {
  private readonly container: HTMLElement;
  private readonly rows: number;
  private readonly cols: number;
  private readonly onSwapAttempt: (a: CellCoord, b: CellCoord) => void;
  private readonly onTapCell: (coord: CellCoord) => void;
  private readonly onAnimationIdle?: () => void;

  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly pmremGenerator: THREE.PMREMGenerator;
  private envTarget: THREE.WebGLRenderTarget;

  private readonly boardGroup: THREE.Group;
  private readonly tilesGroup: THREE.Group;
  private readonly vfxGroup: THREE.Group;
  private readonly companionGroup: THREE.Group;
  private readonly selectionRing: THREE.Mesh;
  private readonly selectionRingMat: THREE.MeshBasicMaterial;
  private readonly trayGlowMat: THREE.MeshBasicMaterial;
  private readonly trayGlowTexture: THREE.CanvasTexture;
  private readonly popupOverlayEl: HTMLDivElement;

  private readonly pawGeometries: PawGeometries;
  private readonly pawMaterials: PawMaterialBank;
  private readonly sparklePool: SparkleParticle[] = [];
  private readonly shockwavePool: ShockwaveRing[] = [];
  private readonly orbPool: MatchEnergyOrb[] = [];
  private readonly popupPool: PopupSlot[] = [];
  private readonly companionSlots: CompanionCatSlot[] = [];
  private readonly disposableGeometries: THREE.BufferGeometry[] = [];
  private readonly disposableMaterials: THREE.Material[] = [];

  private dustMotes: THREE.Points | null = null;
  private dustMoteTexture: THREE.CanvasTexture | null = null;
  private dustMoteData: DustMoteData[] = [];

  private readonly tilesById = new Map<number, TileInstance>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly boardPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private readonly scratchProjVec = new THREE.Vector3();

  private pendingSteps: CascadeStep[] = [];
  private pendingFinalGrid: BoardGrid | null = null;
  private phase: AnimationPhase = { type: 'idle' };
  private flipHold = false;
  private selectedCoord: CellCoord | null = null;
  private hintPair: [CellCoord, CellCoord] | null = null;

  private rafId: number | null = null;
  private lastFrameTimeMs = 0;
  private totalTimeSec = 0;
  private sparkleSeed = 1;
  private companionUpgradeCounter = 0;
  private isPaused = false;
  private contextLost = false;
  private disposed = false;

  private resizeObserver: ResizeObserver | null = null;
  private activePointerId: number | null = null;
  private pointerStartX = 0;
  private pointerStartY = 0;
  private pointerStartCell: CellCoord | null = null;
  private swipeTriggered = false;

  private readonly handlePointerDownBound = (e: PointerEvent) => this.onPointerDown(e);
  private readonly handlePointerMoveBound = (e: PointerEvent) => this.onPointerMove(e);
  private readonly handlePointerUpBound = (e: PointerEvent) => this.onPointerUp(e);
  private readonly handlePointerCancelBound = (e: PointerEvent) => this.onPointerCancel(e);
  private readonly handleWindowResizeBound = () => this.resize();
  private readonly handleContextLostBound = (e: Event) => this.onContextLost(e);
  private readonly handleContextRestoredBound = () => this.onContextRestored();

  constructor(options: BoardScene3DOptions) {
    this.container = options.container;
    this.rows = options.rows;
    this.cols = options.cols;
    this.onSwapAttempt = options.onSwapAttempt;
    this.onTapCell = options.onTapCell;
    this.onAnimationIdle = options.onAnimationIdle;

    THREE.ColorManagement.enabled = true;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, 1, 0.1, 100);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    canvas.style.userSelect = 'none';
    this.container.appendChild(canvas);

    this.popupOverlayEl = document.createElement('div');
    this.popupOverlayEl.className = 'board-popup-overlay';
    this.popupOverlayEl.style.position = 'absolute';
    this.popupOverlayEl.style.inset = '0';
    this.popupOverlayEl.style.pointerEvents = 'none';
    this.popupOverlayEl.style.overflow = 'hidden';
    this.popupOverlayEl.style.zIndex = '4';
    this.container.appendChild(this.popupOverlayEl);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTarget = this.pmremGenerator.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    this.scene.environment = this.envTarget.texture;
    this.scene.environmentIntensity = 0.28;

    this.setupLighting();

    this.boardGroup = new THREE.Group();
    this.tilesGroup = new THREE.Group();
    this.vfxGroup = new THREE.Group();
    this.companionGroup = new THREE.Group();
    this.companionGroup.name = 'board-companion-cats';
    this.scene.add(this.boardGroup);
    this.boardGroup.add(this.tilesGroup);
    this.boardGroup.add(this.vfxGroup);
    this.boardGroup.add(this.companionGroup);

    this.pawGeometries = createPawGeometries();
    this.pawMaterials = createPawMaterialBank(() => {
      if (!this.disposed) {
        this.renderFrame();
      }
    });

    const trayResult = this.buildBoardTray();
    this.trayGlowMat = trayResult.glowMat;
    this.trayGlowTexture = trayResult.glowTexture;

    const ringResult = this.buildSelectionRing();
    this.selectionRing = ringResult.ring;
    this.selectionRingMat = ringResult.ringMat;
    this.boardGroup.add(this.selectionRing);

    this.initSparklePool();
    this.initShockwavePool();
    this.initOrbPool();
    this.initDustMotes();
    this.initPopupPool();

    this.bindInputEvents(canvas);
    this.resize();
    this.startLoop();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight('#ffffff', '#6e5854', 0.54);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff9f0', 0.88);
    keyLight.position.set(4.2, 5.5, 8.5);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#dceeff', 0.46);
    rimLight.position.set(-4.8, 4.2, -3.4);
    this.scene.add(rimLight);

    const warmFill = new THREE.DirectionalLight('#ffe6d6', 0.22);
    warmFill.position.set(0.6, -4.6, 6.8);
    this.scene.add(warmFill);
  }

  private createTrayGlowTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size * 0.5;
      const grad = ctx.createRadialGradient(half, half, size * 0.22, half, half, size * 0.5);
      grad.addColorStop(0, 'rgba(255, 224, 188, 0.72)');
      grad.addColorStop(0.55, 'rgba(255, 198, 214, 0.36)');
      grad.addColorStop(1, 'rgba(255, 198, 214, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  private buildBoardTray(): {
    glowMat: THREE.MeshBasicMaterial;
    glowTexture: THREE.CanvasTexture;
  } {
    const boardW = this.cols * CELL_SPACING;
    const boardH = this.rows * CELL_SPACING;

    // Soft warm glow halo behind the board tray
    const glowTexture = this.createTrayGlowTexture();
    const glowPlaneGeo = new THREE.PlaneGeometry(boardW + 0.76, boardH + 0.76);
    const glowMat = new THREE.MeshBasicMaterial({
      map: glowTexture,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    const glowMesh = new THREE.Mesh(glowPlaneGeo, glowMat);
    glowMesh.position.set(0, 0, -0.425);
    this.boardGroup.add(glowMesh);

    // Outer rounded warm carved walnut-honey wood tray frame matching cozy attic aesthetic (8.32 x 8.32)
    const trayGeo = new RoundedBoxGeometry(boardW + 0.36, boardH + 0.36, 0.28, 4, 0.22);
    const trayMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#c8854c'),
      roughness: 0.46,
      metalness: 0.03,
      clearcoat: 0.32,
      clearcoatRoughness: 0.24,
      sheen: 0.16,
      sheenRoughness: 0.44,
      sheenColor: new THREE.Color('#ffdcb0'),
      specularIntensity: 0.58,
      specularColor: new THREE.Color('#fff0d2'),
      envMapIntensity: 0.44,
    });
    const trayMesh = new THREE.Mesh(trayGeo, trayMat);
    trayMesh.position.set(0, 0, -0.31);
    this.boardGroup.add(trayMesh);

    // Subtle warm carved inner wood molding bevel around the recessed espresso-walnut bed
    const rimAccentGeo = new RoundedBoxGeometry(boardW + 0.19, boardH + 0.19, 0.06, 3, 0.16);
    const rimAccentMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#e8c196'),
      roughness: 0.38,
      metalness: 0.04,
      clearcoat: 0.28,
      envMapIntensity: 0.36,
    });
    const rimAccentMesh = new THREE.Mesh(rimAccentGeo, rimAccentMat);
    rimAccentMesh.position.set(0, 0, -0.205);
    this.boardGroup.add(rimAccentMesh);

    // Inner recessed neutral dark espresso-cocoa bed so all 5 paw palettes pop clearly
    const innerGeo = new RoundedBoxGeometry(boardW + 0.10, boardH + 0.10, 0.08, 3, 0.13);
    const innerMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#2f221d'),
      roughness: 0.72,
      metalness: 0.01,
      clearcoat: 0.06,
      clearcoatRoughness: 0.40,
      envMapIntensity: 0.18,
    });
    const innerMesh = new THREE.Mesh(innerGeo, innerMat);
    innerMesh.position.set(0, 0, -0.195);
    this.boardGroup.add(innerMesh);

    // Alternating warm dark walnut cell sockets + grounded contact shadow discs
    const socketGeo = new RoundedBoxGeometry(0.86, 0.86, 0.024, 2, 0.15);
    const socketMatEven = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#3f2f29'),
      roughness: 0.66,
      metalness: 0.01,
      clearcoat: 0.08,
      clearcoatRoughness: 0.38,
      envMapIntensity: 0.18,
    });
    const socketMatOdd = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#352721'),
      roughness: 0.66,
      metalness: 0.01,
      clearcoat: 0.08,
      clearcoatRoughness: 0.38,
      envMapIntensity: 0.18,
    });

    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const cx = this.colToX(c);
        const cy = this.rowToY(r);

        const socket = new THREE.Mesh(
          socketGeo,
          (r + c) % 2 === 0 ? socketMatEven : socketMatOdd,
        );
        socket.position.set(cx, cy, -0.162);
        this.boardGroup.add(socket);

        const shadowDisc = new THREE.Mesh(
          this.pawGeometries.shadowDisc,
          this.pawMaterials.shadowMaterial,
        );
        shadowDisc.position.set(cx, cy - 0.02, -0.145);
        this.boardGroup.add(shadowDisc);
      }
    }

    this.disposableGeometries.push(glowPlaneGeo, trayGeo, rimAccentGeo, innerGeo, socketGeo);
    this.disposableMaterials.push(
      glowMat,
      trayMat,
      rimAccentMat,
      innerMat,
      socketMatEven,
      socketMatOdd,
    );

    return { glowMat, glowTexture };
  }

  private buildSelectionRing(): {
    ring: THREE.Mesh;
    ringMat: THREE.MeshBasicMaterial;
  } {
    const ringGeo = new THREE.RingGeometry(0.41, 0.485, 40);
    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ff9f1c'),
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.visible = false;
    ring.position.z = -0.136;

    const haloGeo = new THREE.RingGeometry(0.47, 0.545, 40);
    const haloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ffbe0b'),
      transparent: true,
      opacity: 0.46,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.z = -0.002;
    ring.add(halo);

    this.disposableGeometries.push(ringGeo, haloGeo);
    this.disposableMaterials.push(ringMat, haloMat);
    return { ring, ringMat };
  }

  private initSparklePool(): void {
    const fallbackMat = this.pawMaterials.sets.sun.sparkleMat;
    for (let i = 0; i < SPARKLE_POOL_SIZE; i++) {
      const mesh = new THREE.Mesh(this.pawGeometries.sparkles, fallbackMat);
      mesh.visible = false;
      this.vfxGroup.add(mesh);
      this.sparklePool.push({
        mesh,
        active: false,
        elapsedMs: 0,
        lifeMs: 360,
        vx: 0,
        vy: 0,
        vz: 0,
        spinX: 0,
        spinZ: 0,
        maxScale: 1,
      });
    }
  }

  private initShockwavePool(): void {
    const ringGeo = new THREE.RingGeometry(0.26, 0.39, 36);
    this.disposableGeometries.push(ringGeo);

    for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#ffd86b'),
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.disposableMaterials.push(material);

      const mesh = new THREE.Mesh(ringGeo, material);
      mesh.visible = false;
      this.vfxGroup.add(mesh);
      this.shockwavePool.push({
        mesh,
        material,
        active: false,
        elapsedMs: 0,
        lifeMs: 360,
        startScale: 0.35,
        maxScale: 1.9,
      });
    }
  }

  private initOrbPool(): void {
    const coreGeo = new THREE.SphereGeometry(0.11, 12, 10);
    const haloGeo = new THREE.SphereGeometry(0.20, 12, 10);
    this.disposableGeometries.push(coreGeo, haloGeo);

    for (let i = 0; i < ORB_POOL_SIZE; i++) {
      const coreMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#fff5cc'),
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
      });
      const haloMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#ffd86b'),
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.disposableMaterials.push(coreMat, haloMat);

      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      const haloMesh = new THREE.Mesh(haloGeo, haloMat);
      const group = new THREE.Group();
      group.visible = false;
      group.add(haloMesh, coreMesh);
      this.vfxGroup.add(group);

      this.orbPool.push({
        group,
        coreMesh,
        haloMesh,
        coreMat,
        haloMat,
        active: false,
        delaySec: 0,
        elapsedSec: 0,
        durationSec: 0.54,
        startPos: new THREE.Vector3(),
        ctrlPos: new THREE.Vector3(),
        endPos: new THREE.Vector3(),
        kind: 'sun',
        targetCatIdx: 0,
      });
    }
  }

  private initDustMotes(): void {
    const size = 32;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size * 0.5;
      const grad = ctx.createRadialGradient(half, half, 1, half, half, half);
      grad.addColorStop(0, 'rgba(255, 245, 214, 0.95)');
      grad.addColorStop(0.45, 'rgba(255, 230, 178, 0.48)');
      grad.addColorStop(1, 'rgba(255, 230, 178, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    this.dustMoteTexture = texture;

    const positions = new Float32Array(DUST_MOTE_COUNT * 3);
    this.dustMoteData = [];

    // Keep motes strictly outside the tray bounds ([-4.24, 4.24]) at z = -0.42 so
    // tile/socket interiors are never occluded during DeltaE76 contrast sampling.
    for (let i = 0; i < DUST_MOTE_COUNT; i++) {
      let baseX = 0;
      let baseY = 4.38;
      if (i < 12) {
        // Upper attic sill perimeter above the tray
        baseX = THREE.MathUtils.lerp(-4.35, 4.35, i / 11);
        baseY = 4.28 + this.nextSparkleRand() * 0.34;
      } else if (i < 19) {
        // Left/right outer margins
        const side = i % 2 === 0 ? -1 : 1;
        baseX = side * (4.30 + this.nextSparkleRand() * 0.28);
        baseY = THREE.MathUtils.lerp(-4.1, 4.1, this.nextSparkleRand());
      } else {
        // Lower attic rim margin
        baseX = THREE.MathUtils.lerp(-4.2, 4.2, this.nextSparkleRand());
        baseY = -4.28 - this.nextSparkleRand() * 0.28;
      }

      positions[i * 3] = baseX;
      positions[i * 3 + 1] = baseY;
      positions[i * 3 + 2] = DUST_MOTE_Z;

      this.dustMoteData.push({
        baseX,
        baseY,
        baseZ: DUST_MOTE_Z,
        phase: this.nextSparkleRand() * Math.PI * 2,
        speed: 0.45 + this.nextSparkleRand() * 0.65,
        ampX: 0.05 + this.nextSparkleRand() * 0.07,
        ampY: 0.03 + this.nextSparkleRand() * 0.05,
      });
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      size: 0.14,
      map: texture,
      color: new THREE.Color('#fff1cc'),
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.disposableGeometries.push(geometry);
    this.disposableMaterials.push(material);

    this.dustMotes = new THREE.Points(geometry, material);
    this.dustMotes.name = 'attic-dust-motes';
    this.boardGroup.add(this.dustMotes);
  }

  private initPopupPool(): void {
    for (let i = 0; i < POPUP_POOL_SIZE; i++) {
      const el = document.createElement('div');
      el.className = 'board-popup-item';
      el.style.position = 'absolute';
      el.style.left = '0px';
      el.style.top = '0px';
      el.style.pointerEvents = 'none';
      el.style.userSelect = 'none';
      el.style.display = 'none';
      el.style.flexDirection = 'column';
      el.style.alignItems = 'center';
      el.style.gap = '2px';
      el.style.whiteSpace = 'nowrap';
      el.style.willChange = 'transform, opacity';

      const countEl = document.createElement('span');
      countEl.style.display = 'inline-block';
      countEl.style.padding = '2px 9px';
      countEl.style.borderRadius = '999px';
      countEl.style.fontWeight = '900';
      countEl.style.fontSize = '0.92rem';
      countEl.style.lineHeight = '1.15';
      countEl.style.color = '#ffffff';
      countEl.style.border = '1.5px solid rgba(255, 255, 255, 0.92)';
      countEl.style.boxShadow = '0 3px 10px rgba(58, 37, 65, 0.28)';
      countEl.style.textShadow = '0 1px 2px rgba(42, 18, 48, 0.65)';

      const comboEl = document.createElement('span');
      comboEl.style.display = 'none';
      comboEl.style.padding = '1px 8px';
      comboEl.style.borderRadius = '999px';
      comboEl.style.fontWeight = '900';
      comboEl.style.fontSize = '0.7rem';
      comboEl.style.lineHeight = '1.2';
      comboEl.style.color = '#3a2000';
      comboEl.style.background = 'linear-gradient(180deg, #ffe678 0%, #ffb627 100%)';
      comboEl.style.border = '1.5px solid #fff6cf';
      comboEl.style.boxShadow = '0 2px 6px rgba(120, 65, 0, 0.25)';

      el.appendChild(countEl);
      el.appendChild(comboEl);
      this.popupOverlayEl.appendChild(el);

      this.popupPool.push({
        el,
        countEl,
        comboEl,
        active: false,
        elapsedMs: 0,
        lifeMs: POPUP_DURATION_MS,
        startX: 0,
        startY: 0,
      });
    }
  }

  private nextSparkleRand(): number {
    this.sparkleSeed = (this.sparkleSeed * 1664525 + 1013904223) >>> 0;
    return this.sparkleSeed / 4294967296;
  }

  private emitSparkleBurst(
    x: number,
    y: number,
    z: number,
    kind: TileKind,
    wave: 1 | 2,
  ): void {
    const sparkleMat = this.pawMaterials.sets[kind].sparkleMat;
    const count = wave === 1 ? SPARKLES_PER_TILE_WAVE1 : SPARKLES_PER_TILE_WAVE2;
    let spawned = 0;

    for (let i = 0; i < this.sparklePool.length && spawned < count; i++) {
      const p = this.sparklePool[i];
      if (p.active) continue;

      const angleOffset = wave === 2 ? Math.PI / count : 0;
      const baseAngle = (spawned / count) * Math.PI * 2 + angleOffset;
      const angle = baseAngle + (this.nextSparkleRand() - 0.5) * 0.45;
      const speed =
        wave === 1
          ? 1.55 + this.nextSparkleRand() * 1.25
          : 1.15 + this.nextSparkleRand() * 0.95;

      p.active = true;
      p.elapsedMs = 0;
      p.lifeMs =
        wave === 1
          ? 340 + this.nextSparkleRand() * 130
          : 380 + this.nextSparkleRand() * 140;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.vz =
        wave === 1
          ? 0.95 + this.nextSparkleRand() * 0.95
          : 1.45 + this.nextSparkleRand() * 1.05;
      p.spinX = (this.nextSparkleRand() - 0.5) * 11;
      p.spinZ = (this.nextSparkleRand() - 0.5) * 13;
      p.maxScale =
        wave === 1
          ? 0.95 + this.nextSparkleRand() * 0.55
          : 0.65 + this.nextSparkleRand() * 0.40;

      p.mesh.material = sparkleMat;
      const radiusOffset = wave === 1 ? 0.14 : 0.22;
      p.mesh.position.set(
        x + Math.cos(angle) * radiusOffset,
        y + Math.sin(angle) * radiusOffset,
        z,
      );
      p.mesh.rotation.set(0, 0, angle);
      p.mesh.scale.set(0.25, 0.25, 0.25);
      p.mesh.visible = true;
      spawned++;
    }
  }

  private emitShockwave(
    x: number,
    y: number,
    z: number,
    kind: TileKind,
    maxScale = 1.9,
  ): void {
    for (const ring of this.shockwavePool) {
      if (ring.active) continue;
      ring.active = true;
      ring.elapsedMs = 0;
      ring.lifeMs = maxScale > 2.1 ? 420 : 340;
      ring.startScale = 0.34;
      ring.maxScale = maxScale;

      ring.material.color.set(PAW_VISUAL_SPECS[kind].sparkleColor);
      ring.material.opacity = 0.88;
      ring.mesh.position.set(x, y, z);
      ring.mesh.scale.set(ring.startScale, ring.startScale, 1);
      ring.mesh.visible = true;
      return;
    }
  }

  private emitMatchPopup(step: CascadeStep): void {
    if (this.disposed || step.clearedTiles.length === 0) return;

    const w = this.container.clientWidth || this.renderer.domElement.clientWidth;
    const h = this.container.clientHeight || this.renderer.domElement.clientHeight;
    if (w <= 0 || h <= 0) return;

    let sumX = 0;
    let sumY = 0;
    for (const ct of step.clearedTiles) {
      sumX += this.colToX(ct.coord.col);
      sumY += this.rowToY(ct.coord.row);
    }
    const cx = sumX / step.clearedTiles.length;
    const cy = sumY / step.clearedTiles.length;

    this.camera.updateMatrixWorld();
    this.scratchProjVec.set(cx, cy, 0.35).project(this.camera);

    const rawX = (this.scratchProjVec.x * 0.5 + 0.5) * w;
    const rawY = (-this.scratchProjVec.y * 0.5 + 0.5) * h;
    const startX = Math.max(46, Math.min(Math.max(46, w - 46), rawX));
    const startY = Math.max(40, Math.min(Math.max(40, h - 22), rawY));

    const kind: TileKind =
      step.matches[0]?.kind ?? step.clearedTiles[0]?.tile.kind ?? 'sun';
    const spec = PAW_VISUAL_SPECS[kind];

    let targetSlot: PopupSlot | null = null;
    for (const slot of this.popupPool) {
      if (!slot.active) {
        targetSlot = slot;
        break;
      }
    }
    if (!targetSlot) {
      // Recycle oldest active slot if pool is saturated
      targetSlot = this.popupPool[0] ?? null;
      for (const slot of this.popupPool) {
        if (targetSlot && slot.elapsedMs > targetSlot.elapsedMs) {
          targetSlot = slot;
        }
      }
    }
    if (!targetSlot) return;

    targetSlot.active = true;
    targetSlot.elapsedMs = 0;
    targetSlot.lifeMs = step.comboIndex > 1 ? 920 : POPUP_DURATION_MS;
    targetSlot.startX = startX;
    targetSlot.startY = startY;

    targetSlot.countEl.textContent = `+${step.clearedCount}`;
    targetSlot.countEl.style.background = `linear-gradient(180deg, ${spec.sparkleColor} 0%, ${spec.rimColor} 100%)`;

    if (step.comboIndex > 1) {
      targetSlot.comboEl.textContent = `Combo x${step.comboIndex}!`;
      targetSlot.comboEl.style.display = 'inline-block';
    } else {
      targetSlot.comboEl.style.display = 'none';
    }

    targetSlot.el.style.opacity = '1';
    targetSlot.el.style.transform = `translate3d(${startX.toFixed(1)}px, ${startY.toFixed(1)}px, 0) translate(-50%, -50%) scale(0.6)`;
    targetSlot.el.style.display = 'flex';
  }

  private updateSparkles(dtMs: number): void {
    const dtSec = dtMs * 0.001;
    for (const p of this.sparklePool) {
      if (!p.active) continue;
      p.elapsedMs += dtMs;
      const t = p.elapsedMs / p.lifeMs;
      if (t >= 1) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }

      p.vz -= 2.8 * dtSec;
      p.vx *= 1 - 1.5 * dtSec;
      p.vy *= 1 - 1.5 * dtSec;

      p.mesh.position.x += p.vx * dtSec;
      p.mesh.position.y += p.vy * dtSec;
      p.mesh.position.z += p.vz * dtSec;
      p.mesh.rotation.x += p.spinX * dtSec;
      p.mesh.rotation.z += p.spinZ * dtSec;

      const scaleEnvelope =
        t < 0.25
          ? THREE.MathUtils.lerp(0.25, p.maxScale, t / 0.25)
          : p.maxScale * (1 - easeInQuad((t - 0.25) / 0.75));
      const s = Math.max(0.01, scaleEnvelope);
      p.mesh.scale.set(s, s, s);
    }
  }

  private updateShockwaves(dtMs: number): void {
    for (const ring of this.shockwavePool) {
      if (!ring.active) continue;
      ring.elapsedMs += dtMs;
      const t = ring.elapsedMs / ring.lifeMs;
      if (t >= 1) {
        ring.active = false;
        ring.mesh.visible = false;
        ring.material.opacity = 0;
        continue;
      }

      const eased = easeOutCubic(t);
      const s = THREE.MathUtils.lerp(ring.startScale, ring.maxScale, eased);
      ring.mesh.scale.set(s, s, 1);
      ring.material.opacity = 0.88 * (1 - easeInQuad(t));
    }
  }

  private updatePopups(dtMs: number): void {
    for (const slot of this.popupPool) {
      if (!slot.active) continue;
      slot.elapsedMs += dtMs;
      const t = slot.elapsedMs / slot.lifeMs;
      if (t >= 1) {
        slot.active = false;
        slot.el.style.display = 'none';
        continue;
      }

      const risePx = easeOutCubic(t) * 40;
      let scale = 1;
      if (t < 0.16) {
        scale = THREE.MathUtils.lerp(0.6, 1.15, easeOutCubic(t / 0.16));
      } else if (t < 0.30) {
        scale = THREE.MathUtils.lerp(1.15, 1.0, (t - 0.16) / 0.14);
      }

      const opacity = t < 0.65 ? 1 : Math.max(0, 1 - easeInQuad((t - 0.65) / 0.35));
      const x = slot.startX;
      const y = slot.startY - risePx;

      slot.el.style.opacity = opacity.toFixed(3);
      slot.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(3)})`;
    }
  }

  private colToX(col: number): number {
    return (col - (this.cols - 1) * 0.5) * CELL_SPACING;
  }

  private rowToY(row: number): number {
    return ((this.rows - 1) * 0.5 - row) * CELL_SPACING;
  }

  private isValidCell(coord: CellCoord): boolean {
    return (
      coord.row >= 0 &&
      coord.row < this.rows &&
      coord.col >= 0 &&
      coord.col < this.cols
    );
  }

  private updateEnergyOrbs(dtSec: number): void {
    for (const orb of this.orbPool) {
      if (!orb.active) continue;
      if (orb.delaySec > 0) {
        orb.delaySec -= dtSec;
        continue;
      }

      orb.group.visible = true;
      orb.elapsedSec += dtSec;
      const t = Math.min(1, orb.elapsedSec / orb.durationSec);
      const e = easeInOutQuad(t);
      const inv = 1 - e;

      const x =
        inv * inv * orb.startPos.x +
        2 * inv * e * orb.ctrlPos.x +
        e * e * orb.endPos.x;
      const y =
        inv * inv * orb.startPos.y +
        2 * inv * e * orb.ctrlPos.y +
        e * e * orb.endPos.y;
      const z =
        inv * inv * orb.startPos.z +
        2 * inv * e * orb.ctrlPos.z +
        e * e * orb.endPos.z;

      orb.group.position.set(x, y, z);

      const pulse = 0.85 + Math.sin(t * Math.PI) * 0.42;
      const fade = t > 0.88 ? Math.max(0.05, 1 - (t - 0.88) / 0.12) : 1;
      orb.group.scale.setScalar(pulse * fade);
      orb.coreMat.opacity = 0.96 * fade;
      orb.haloMat.opacity = 0.48 * fade;

      if (t >= 1) {
        orb.active = false;
        orb.group.visible = false;
        this.emitShockwave(orb.endPos.x, orb.endPos.y, orb.endPos.z, orb.kind, 0.72);
        const targetSlot = this.companionSlots[orb.targetCatIdx];
        if (targetSlot) {
          targetSlot.bounceSpring.velocity = Math.min(targetSlot.bounceSpring.velocity + 0.65, 2.4);
          targetSlot.auraMat.color.set(PAW_VISUAL_SPECS[orb.kind].sparkleColor);
          targetSlot.auraMat.opacity = Math.max(targetSlot.auraMat.opacity, 0.42);
        }
      }
    }
  }

  private updateDustMotes(): void {
    if (!this.dustMotes) return;
    const posAttr = this.dustMotes.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < this.dustMoteData.length; i++) {
      const m = this.dustMoteData[i];
      const angle = this.totalTimeSec * m.speed + m.phase;
      let px = m.baseX + Math.sin(angle) * m.ampX;
      let py = m.baseY + Math.cos(angle * 0.83) * m.ampY;
      // Keep strictly outside tray perimeter ([-4.24, 4.24])
      if (Math.abs(px) <= 4.24 && Math.abs(py) <= 4.24) {
        py = py >= 0 ? Math.max(4.26, py) : Math.min(-4.26, py);
      }
      posAttr.setXYZ(i, px, py, m.baseZ);
    }
    posAttr.needsUpdate = true;
  }

  private updateCompanionCats(dtSec: number): void {
    for (const slot of this.companionSlots) {
      slot.actor.update(dtSec);
      const bounce = slot.bounceSpring.step(dtSec);
      const idleBreath = Math.sin(this.totalTimeSec * 2.4 + slot.baseX) * 0.008;
      slot.actor.root.position.y = slot.baseY + Math.max(-0.02, bounce * 0.55) + idleBreath;

      if (slot.clipMode !== 'idle') {
        slot.clipRemainingSec -= dtSec;
        if (slot.clipRemainingSec <= 0) {
          slot.clipMode = 'idle';
          slot.clipRemainingSec = 0;
          crossFadeActorClip(slot.actor, 'idle', 0.22);
        }
      }

      if (slot.clipMode === 'skill') {
        const s = 1.05 + Math.sin(this.totalTimeSec * 14) * 0.14;
        slot.auraRing.scale.set(s, s, 1);
        slot.auraMat.opacity = Math.max(0, Math.min(0.85, slot.clipRemainingSec * 0.95));
      } else if (slot.clipMode === 'happy') {
        const s = 0.94 + Math.sin(this.totalTimeSec * 10) * 0.08;
        slot.auraRing.scale.set(s, s, 1);
        slot.auraMat.opacity = Math.max(0, slot.auraMat.opacity - dtSec * 0.55);
      } else if (slot.auraMat.opacity > 0) {
        slot.auraMat.opacity = Math.max(0, slot.auraMat.opacity - dtSec * 2.2);
      }

      slot.auraRing.visible = slot.auraMat.opacity > 0.01;
    }
  }

  private createTileInstance(tile: Tile, row: number, col: number): TileInstance {
    const matSet = this.pawMaterials.sets[tile.kind];
    const group = new THREE.Group();
    group.position.set(this.colToX(col), this.rowToY(row), 0);

    const pawMesh = new THREE.Mesh(this.pawGeometries.paws[tile.kind], matSet.materials);
    group.add(pawMesh);

    const instance: TileInstance = {
      id: tile.id,
      kind: tile.kind,
      row,
      col,
      group,
      pawMesh,
      squishSpring: new SpringValue(0, 340, 18),
      disposed: false,
    };

    pawMesh.userData.cellTile = instance;

    this.tilesGroup.add(group);

    const pawAssetId = `paw_${tile.kind}`;
    if (hasReady3DModel(pawAssetId)) {
      void this.upgradeTileToGlb(instance, pawAssetId);
    }

    return instance;
  }

  private async upgradeTileToGlb(instance: TileInstance, pawAssetId: string): Promise<void> {
    const actor = await trySpawnActor3D(pawAssetId, new THREE.Vector3(0, 0, 0), {
      contactShadow: false,
    });
    if (!actor) return;
    if (this.disposed || instance.disposed || !instance.group.parent) {
      actor.dispose();
      return;
    }

    actor.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(actor.modelGroup);
    const center = new THREE.Vector3();
    box.getCenter(center);
    if (Number.isFinite(center.y)) {
      actor.modelGroup.position.y -= center.y;
    }

    actor.root.traverse((node) => {
      if ((node as THREE.Mesh).isMesh) {
        node.userData.cellTile = instance;
      }
    });

    instance.group.remove(instance.pawMesh);
    instance.actor = actor;
    instance.group.add(actor.root);
    this.renderFrame();
  }

  private disposeTileInstance(tile: TileInstance): void {
    tile.disposed = true;
    if (tile.actor) {
      tile.actor.dispose();
      tile.actor = undefined;
    }
    this.tilesGroup.remove(tile.group);
  }

  private removeTileInstance(tile: TileInstance): void {
    this.disposeTileInstance(tile);
    this.tilesById.delete(tile.id);
  }

  private findTileAtCell(row: number, col: number, excludeId?: number): TileInstance | null {
    for (const tile of this.tilesById.values()) {
      if (tile.id !== excludeId && tile.row === row && tile.col === col) {
        return tile;
      }
    }
    return null;
  }

  private get isAnimating(): boolean {
    return this.phase.type !== 'idle';
  }

  public areTexturesReady(): boolean {
    return this.pawMaterials.textures.isReady();
  }

  public setHintPair(pair: [CellCoord, CellCoord] | null): void {
    this.hintPair = pair;
  }

  public syncGrid(grid: BoardGrid, cascadeSteps?: CascadeStep[]): void {
    if (this.disposed) return;

    this.hintPair = null;
    this.clearCurrentAnimationState();

    // Initial board population: snap immediately with zero animation
    if (this.tilesById.size === 0 && (!cascadeSteps || cascadeSteps.length === 0)) {
      this.applyGridImmediate(grid);
      this.renderFrame();
      return;
    }

    if (cascadeSteps && cascadeSteps.length > 0) {
      this.pendingSteps = cascadeSteps.slice();
      this.pendingFinalGrid = grid;

      const swapMoves = this.detectPreCascadeSwapMoves(cascadeSteps[0]);
      if (swapMoves.length > 0) {
        this.phase = {
          type: 'swap_slide',
          elapsedMs: 0,
          durationMs: SWAP_SLIDE_MS,
          moves: swapMoves,
        };
      } else {
        this.beginNextCascadeStep();
      }
      return;
    }

    // No cascade steps (e.g., shuffle, convert_color without immediate match, or level reset)
    this.beginSettleToGrid(grid);
  }

  private clearCurrentAnimationState(): void {
    if (this.phase.type === 'flip') {
      for (const flip of this.phase.flips) {
        this.disposeTileInstance(flip.tile);
        this.tilesById.delete(flip.tile.id);
      }
    }
    this.pendingSteps = [];
    this.pendingFinalGrid = null;
    this.phase = { type: 'idle' };

    for (const tile of this.tilesById.values()) {
      tile.group.position.set(this.colToX(tile.col), this.rowToY(tile.row), 0);
      tile.group.rotation.set(0, 0, 0);
      tile.group.scale.set(1, 1, 1);
    }
  }

  private applyGridImmediate(grid: BoardGrid): void {
    const keepIds = new Set<number>();

    for (let r = 0; r < grid.length; r++) {
      for (let c = 0; c < (grid[r]?.length ?? 0); c++) {
        const cell = grid[r][c];
        if (!cell) continue;
        keepIds.add(cell.id);
        let existing = this.tilesById.get(cell.id);
        if (!existing || existing.kind !== cell.kind) {
          if (existing) this.removeTileInstance(existing);
          existing = this.createTileInstance(cell, r, c);
          this.tilesById.set(cell.id, existing);
        } else {
          existing.row = r;
          existing.col = c;
          existing.group.position.set(this.colToX(c), this.rowToY(r), 0);
          existing.group.rotation.set(0, 0, 0);
          existing.group.scale.set(1, 1, 1);
        }
      }
    }

    for (const [id, tile] of Array.from(this.tilesById.entries())) {
      if (!keepIds.has(id)) {
        this.removeTileInstance(tile);
      }
    }
  }

  private detectPreCascadeSwapMoves(firstStep: CascadeStep): MoveAnimEntry[] {
    const movedCleared: Array<{ tile: TileInstance; target: CellCoord }> = [];

    for (const cleared of firstStep.clearedTiles) {
      const existing = this.tilesById.get(cleared.tile.id);
      if (existing && (existing.row !== cleared.coord.row || existing.col !== cleared.coord.col)) {
        movedCleared.push({ tile: existing, target: cleared.coord });
      }
    }

    if (movedCleared.length === 0) return [];

    const moves: MoveAnimEntry[] = [];
    const movedIds = new Set<number>();

    for (const entry of movedCleared) {
      if (movedIds.has(entry.tile.id)) continue;

      const fromRow = entry.tile.row;
      const fromCol = entry.tile.col;
      const toRow = entry.target.row;
      const toCol = entry.target.col;

      // Look up the partner occupying (toRow, toCol) before mutating entry.tile's coords
      const partner = this.findTileAtCell(toRow, toCol, entry.tile.id);

      movedIds.add(entry.tile.id);
      moves.push({
        tile: entry.tile,
        fromX: this.colToX(fromCol),
        fromY: this.rowToY(fromRow),
        fromZ: 0,
        toX: this.colToX(toCol),
        toY: this.rowToY(toRow),
        toZ: 0,
        hopZ: 0.16,
      });
      entry.tile.row = toRow;
      entry.tile.col = toCol;

      // Also move the partner tile that previously occupied target -> (fromRow, fromCol)
      if (partner && !movedIds.has(partner.id)) {
        movedIds.add(partner.id);
        moves.push({
          tile: partner,
          fromX: this.colToX(toCol),
          fromY: this.rowToY(toRow),
          fromZ: 0,
          toX: this.colToX(fromCol),
          toY: this.rowToY(fromRow),
          toZ: 0,
          hopZ: -0.05,
        });
        partner.row = fromRow;
        partner.col = fromCol;
      }
    }

    return moves;
  }

  private beginNextCascadeStep(): void {
    const nextStep = this.pendingSteps.shift();
    if (!nextStep) {
      if (this.pendingFinalGrid) {
        this.applyGridImmediate(this.pendingFinalGrid);
        this.pendingFinalGrid = null;
      }
      this.phase = { type: 'idle' };
      this.onAnimationIdle?.();
      return;
    }

    const flips: FlipAnimEntry[] = [];
    for (const cleared of nextStep.clearedTiles) {
      let instance = this.tilesById.get(cleared.tile.id);
      if (!instance) {
        instance = this.createTileInstance(cleared.tile, cleared.coord.row, cleared.coord.col);
      } else {
        this.tilesById.delete(instance.id);
        instance.row = cleared.coord.row;
        instance.col = cleared.coord.col;
        instance.group.position.set(
          this.colToX(cleared.coord.col),
          this.rowToY(cleared.coord.row),
          0,
        );
      }
      flips.push({
        tile: instance,
        kind: cleared.tile.kind,
        angleRad: 0,
      });
    }

    this.phase = {
      type: 'flip',
      elapsedMs: 0,
      durationMs: FLIP_DURATION_MS,
      step: nextStep,
      flips,
      wave1Emitted: false,
      wave2Emitted: false,
    };
  }

  private beginGravityPhase(gridAfterRefill: BoardGrid): void {
    const moves: MoveAnimEntry[] = [];
    const seenIds = new Set<number>();
    const spawnDepthByCol = new Map<number, number>();

    // Count new tiles per column from bottom to top so they stack neatly above row 0
    for (let c = 0; c < this.cols; c++) {
      let count = 0;
      for (let r = this.rows - 1; r >= 0; r--) {
        const cell = gridAfterRefill[r]?.[c];
        if (cell && !this.tilesById.has(cell.id)) {
          count++;
        }
      }
      spawnDepthByCol.set(c, count);
    }

    const spawnOffsetUsed = new Map<number, number>();

    for (let r = 0; r < gridAfterRefill.length; r++) {
      for (let c = 0; c < (gridAfterRefill[r]?.length ?? 0); c++) {
        const cell = gridAfterRefill[r][c];
        if (!cell) continue;
        seenIds.add(cell.id);

        const existing = this.tilesById.get(cell.id);
        if (existing) {
          const toX = this.colToX(c);
          const toY = this.rowToY(r);
          const fromX = existing.group.position.x;
          const fromY = existing.group.position.y;
          existing.row = r;
          existing.col = c;
          if (Math.abs(fromX - toX) > 1e-4 || Math.abs(fromY - toY) > 1e-4) {
            moves.push({
              tile: existing,
              fromX,
              fromY,
              fromZ: 0,
              toX,
              toY,
              toZ: 0,
              hopZ: 0,
              isSpawn: false,
            });
          }
        } else {
          const used = spawnOffsetUsed.get(c) ?? 0;
          spawnOffsetUsed.set(c, used + 1);
          const totalColSpawns = spawnDepthByCol.get(c) ?? 1;
          const spawnRow = -(totalColSpawns - used);

          const spawned = this.createTileInstance(cell, r, c);
          const fromX = this.colToX(c);
          const fromY = this.rowToY(spawnRow);
          spawned.group.position.set(fromX, fromY, 0);
          this.tilesById.set(cell.id, spawned);

          moves.push({
            tile: spawned,
            fromX,
            fromY,
            fromZ: 0,
            toX: this.colToX(c),
            toY: this.rowToY(r),
            toZ: 0,
            hopZ: 0,
            isSpawn: true,
          });
        }
      }
    }

    for (const [id, tile] of Array.from(this.tilesById.entries())) {
      if (!seenIds.has(id)) {
        this.removeTileInstance(tile);
      }
    }

    if (moves.length === 0) {
      this.beginNextCascadeStep();
      return;
    }

    this.phase = {
      type: 'gravity',
      elapsedMs: 0,
      durationMs: GRAVITY_DURATION_MS,
      moves,
    };
  }

  private beginSettleToGrid(grid: BoardGrid): void {
    const moves: MoveAnimEntry[] = [];
    const seenIds = new Set<number>();

    for (let r = 0; r < grid.length; r++) {
      for (let c = 0; c < (grid[r]?.length ?? 0); c++) {
        const cell = grid[r][c];
        if (!cell) continue;
        seenIds.add(cell.id);

        const existing = this.tilesById.get(cell.id);
        const toX = this.colToX(c);
        const toY = this.rowToY(r);

        if (existing && existing.kind === cell.kind) {
          const fromX = existing.group.position.x;
          const fromY = existing.group.position.y;
          existing.row = r;
          existing.col = c;
          if (Math.abs(fromX - toX) > 1e-4 || Math.abs(fromY - toY) > 1e-4) {
            moves.push({
              tile: existing,
              fromX,
              fromY,
              fromZ: 0,
              toX,
              toY,
              toZ: 0,
              hopZ: 0.08,
            });
          }
        } else {
          if (existing) this.removeTileInstance(existing);
          const created = this.createTileInstance(cell, r, c);
          created.group.position.set(toX, toY + 0.35, 0.2);
          created.group.scale.set(0.25, 0.25, 0.25);
          this.tilesById.set(cell.id, created);
          moves.push({
            tile: created,
            fromX: toX,
            fromY: toY + 0.35,
            fromZ: 0.2,
            toX,
            toY,
            toZ: 0,
            hopZ: 0,
            isSpawn: true,
          });
        }
      }
    }

    for (const [id, tile] of Array.from(this.tilesById.entries())) {
      if (!seenIds.has(id)) {
        this.removeTileInstance(tile);
      }
    }

    if (moves.length === 0) {
      this.phase = { type: 'idle' };
      this.onAnimationIdle?.();
      return;
    }

    this.phase = {
      type: 'settle',
      elapsedMs: 0,
      durationMs: SETTLE_DURATION_MS,
      moves,
    };
  }

  public playInvalidSwap(a: CellCoord, b: CellCoord): void {
    if (this.disposed) return;

    this.clearCurrentAnimationState();

    const tileA = this.findTileAtCell(a.row, a.col);
    const tileB = this.findTileAtCell(b.row, b.col);
    if (!tileA && !tileB) return;

    this.phase = {
      type: 'invalid_swap',
      elapsedMs: 0,
      durationMs: INVALID_SWAP_MS,
      tileA,
      tileB,
      posA: new THREE.Vector3(this.colToX(a.col), this.rowToY(a.row), 0),
      posB: new THREE.Vector3(this.colToX(b.col), this.rowToY(b.row), 0),
    };
  }

  public setSelected(coord: CellCoord | null): void {
    const prevKey = this.selectedCoord
      ? `${this.selectedCoord.row},${this.selectedCoord.col}`
      : '';
    this.selectedCoord = coord ? { row: coord.row, col: coord.col } : null;
    if (!this.selectedCoord || !this.isValidCell(this.selectedCoord)) {
      this.selectionRing.visible = false;
      return;
    }
    this.selectionRing.position.set(
      this.colToX(this.selectedCoord.col),
      this.rowToY(this.selectedCoord.row),
      -0.136,
    );
    this.selectionRing.visible = true;

    const nextKey = `${this.selectedCoord.row},${this.selectedCoord.col}`;
    if (prevKey !== nextKey) {
      const selectedTile = this.findTileAtCell(this.selectedCoord.row, this.selectedCoord.col);
      if (selectedTile) {
        selectedTile.squishSpring.velocity = 1.65;
      }
    }
  }

  public syncCompanionCats(catIds: string[], elements?: TileKind[]): void {
    if (this.disposed) return;

    const normalizedIds = catIds
      .filter((id) => typeof id === 'string' && id.trim().length > 0)
      .slice(0, 2);
    const resolvedElements = normalizedIds.map((_, idx) => elements?.[idx] ?? 'sun');

    const isSameIds =
      normalizedIds.length === this.companionSlots.length &&
      normalizedIds.every((id, idx) => this.companionSlots[idx]?.catId === id);

    if (isSameIds) {
      for (let i = 0; i < this.companionSlots.length; i++) {
        this.companionSlots[i].element = resolvedElements[i];
      }
      return;
    }

    const xPositions =
      normalizedIds.length === 1
        ? [0]
        : [-PEEK_CAT_TWO_OFFSET_X, PEEK_CAT_TWO_OFFSET_X];

    const reusableByCatId = new Map<string, CompanionCatSlot[]>();
    for (const slot of this.companionSlots) {
      const bucket = reusableByCatId.get(slot.catId);
      if (bucket) {
        bucket.push(slot);
      } else {
        reusableByCatId.set(slot.catId, [slot]);
      }
    }
    this.companionSlots.length = 0;

    for (let i = 0; i < normalizedIds.length; i++) {
      const catId = normalizedIds[i];
      const element = resolvedElements[i];
      const baseX = xPositions[i];
      const baseY = PEEK_CAT_Y;
      const baseZ = PEEK_CAT_Z;
      const yaw = baseX < 0 ? 0.10 : baseX > 0 ? -0.10 : 0;

      const existingBucket = reusableByCatId.get(catId);
      const reused = existingBucket?.shift();

      if (reused) {
        reused.element = element;
        reused.baseX = baseX;
        reused.baseY = baseY;
        reused.baseZ = baseZ;
        reused.actor.root.position.set(baseX, baseY, baseZ);
        reused.actor.root.rotation.set(0.05, yaw, 0);
        reused.auraRing.position.set(baseX, baseY + 0.24, baseZ + 0.10);
        this.companionSlots.push(reused);
        continue;
      }

      const pos = new THREE.Vector3(baseX, baseY, baseZ);
      const actor = spawnProceduralActor3D(catId, pos, {
        variant: 'peek',
        targetHeightUnits: PEEK_CAT_HEIGHT,
        contactShadow: false,
      });
      actor.root.rotation.set(0.05, yaw, 0);
      this.companionGroup.add(actor.root);

      const auraGeo = new THREE.RingGeometry(0.18, 0.29, 28);
      const auraMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(PAW_VISUAL_SPECS[element].sparkleColor),
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const auraRing = new THREE.Mesh(auraGeo, auraMat);
      auraRing.position.set(baseX, baseY + 0.24, baseZ + 0.10);
      auraRing.visible = false;
      this.companionGroup.add(auraRing);

      const upgradeToken = ++this.companionUpgradeCounter;
      const slot: CompanionCatSlot = {
        catId,
        element,
        actor,
        baseX,
        baseY,
        baseZ,
        bounceSpring: new SpringValue(0, 280, 14),
        clipMode: 'idle',
        clipRemainingSec: 0,
        auraRing,
        auraMat,
        upgradeToken,
      };
      this.companionSlots.push(slot);

      if (hasReady3DModel(catId)) {
        void this.upgradeCompanionSlotToGlb(slot, catId, pos, upgradeToken);
      }
    }

    // Dispose any removed companion slots
    for (const remaining of reusableByCatId.values()) {
      for (const oldSlot of remaining) {
        this.disposeCompanionSlot(oldSlot);
      }
    }

    if (!this.isPaused) {
      this.renderFrame();
    }
  }

  private async upgradeCompanionSlotToGlb(
    slot: CompanionCatSlot,
    catId: string,
    pos: THREE.Vector3,
    token: number,
  ): Promise<void> {
    const glbActor = await trySpawnActor3D(catId, pos, {
      variant: 'peek',
      targetHeightUnits: PEEK_CAT_HEIGHT,
      contactShadow: false,
    });
    if (!glbActor) return;
    if (
      this.disposed ||
      slot.upgradeToken !== token ||
      !this.companionSlots.includes(slot)
    ) {
      glbActor.dispose();
      return;
    }

    glbActor.root.position.copy(slot.actor.root.position);
    glbActor.root.rotation.copy(slot.actor.root.rotation);
    if (slot.clipMode !== 'idle') {
      glbActor.playClip(slot.clipMode, 0.12, slot.clipMode === 'skill');
    }
    slot.actor.dispose();
    slot.actor = glbActor;
    this.companionGroup.add(glbActor.root);

    if (!this.isPaused) {
      this.renderFrame();
    }
  }

  private disposeCompanionSlot(slot: CompanionCatSlot): void {
    slot.upgradeToken = -1;
    slot.actor.dispose();
    slot.auraRing.removeFromParent();
    slot.auraRing.geometry.dispose();
    slot.auraMat.dispose();
  }

  public triggerCompanionCheer(element?: TileKind): void {
    if (this.disposed || this.companionSlots.length === 0) return;

    for (const slot of this.companionSlots) {
      const matches = element !== undefined && slot.element === element;
      slot.clipMode = 'happy';
      slot.clipRemainingSec = 0.9;
      crossFadeActorClip(slot.actor, 'happy', 0.12);
      slot.bounceSpring.velocity = matches ? 2.1 : 1.55;

      const auraKind = element ?? slot.element;
      slot.auraMat.color.set(PAW_VISUAL_SPECS[auraKind].sparkleColor);
      slot.auraMat.opacity = matches ? 0.62 : 0.34;
    }
  }

  public triggerCompanionSkill(catIndex: number, element?: TileKind): void {
    if (this.disposed || this.companionSlots.length === 0) return;
    const slot = this.companionSlots[catIndex];
    if (!slot) return;

    const kind = element ?? slot.element ?? 'sun';
    slot.clipMode = 'skill';
    slot.clipRemainingSec = 1.0;
    slot.actor.playClip('skill', 0.10, true);
    slot.bounceSpring.velocity = 2.6;

    slot.auraMat.color.set(PAW_VISUAL_SPECS[kind].sparkleColor);
    slot.auraMat.opacity = 0.85;

    this.emitSparkleBurst(slot.baseX, slot.baseY + 0.24, slot.baseZ + 0.16, kind, 1);
    this.emitShockwave(slot.baseX, slot.baseY + 0.24, slot.baseZ + 0.14, kind, 1.45);
  }

  public spawnMatchEnergyOrbs(
    sources: Array<{ row: number; col: number; kind: TileKind }>,
    targetCatIndex?: number,
  ): void {
    if (this.disposed || sources.length === 0) return;

    const total = Math.min(sources.length, MAX_ORBS_PER_BURST);
    const step = sources.length / total;

    for (let i = 0; i < total; i++) {
      const src = sources[Math.min(sources.length - 1, Math.floor(i * step))];
      const orb = this.orbPool.find((o) => !o.active);
      if (!orb) break;

      const startX = this.colToX(src.col);
      const startY = this.rowToY(src.row);
      orb.startPos.set(startX, startY, 0.28);

      let catIdx = 0;
      if (this.companionSlots.length > 0) {
        catIdx =
          targetCatIndex !== undefined
            ? Math.abs(targetCatIndex) % this.companionSlots.length
            : i % this.companionSlots.length;
        const cat = this.companionSlots[catIdx];
        orb.endPos.set(cat.baseX, cat.baseY + 0.24, cat.baseZ + 0.16);
      } else {
        orb.endPos.set(0, 4.18, 0.05);
      }

      const lateralSign = startX <= orb.endPos.x ? -1 : 1;
      const midX = (startX + orb.endPos.x) * 0.5 + lateralSign * (0.35 + (i % 2) * 0.22);
      const midY = (startY + orb.endPos.y) * 0.5 + 0.35;
      orb.ctrlPos.set(midX, midY, 1.05);

      const spec = PAW_VISUAL_SPECS[src.kind];
      orb.coreMat.color.set(spec.sparkleColor).lerp(new THREE.Color('#ffffff'), 0.35);
      orb.haloMat.color.set(spec.rimColor);
      orb.coreMat.opacity = 0.96;
      orb.haloMat.opacity = 0.48;

      orb.kind = src.kind;
      orb.targetCatIdx = catIdx;
      orb.active = true;
      orb.delaySec = i * 0.045;
      orb.elapsedSec = 0;
      orb.durationSec = 0.54;
      orb.group.position.copy(orb.startPos);
      orb.group.scale.setScalar(0.85);
      orb.group.visible = orb.delaySec === 0;
    }
  }

  public setPaused(paused: boolean): void {
    if (this.disposed) return;
    if (this.isPaused === paused && (!paused ? this.rafId !== null : true)) {
      return;
    }
    this.isPaused = paused;
    if (paused) {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      return;
    }
    if (!this.contextLost) {
      this.lastFrameTimeMs = performance.now();
      this.resize();
      this.renderFrame();
      if (this.rafId === null) {
        this.startLoop();
      }
    }
  }

  public setFlipHold(holdAtPi: boolean): void {
    this.flipHold = holdAtPi;
  }

  public getBackSwatchRgbs(): Record<TileKind, [number, number, number]> {
    return this.pawMaterials.textures.getBackSwatchRgbs();
  }

  public getFlipState(): FlipStateSnapshot {
    if (this.phase.type !== 'flip') {
      return {
        activeFlipCount: 0,
        maxFlipAngleRad: 0,
        flippedKinds: [],
        flippedCoords: [],
      };
    }

    let maxFlipAngleRad = 0;
    const kinds = new Set<TileKind>();
    const flippedCoords: CellCoord[] = [];

    for (const entry of this.phase.flips) {
      if (entry.angleRad > maxFlipAngleRad) {
        maxFlipAngleRad = entry.angleRad;
      }
      kinds.add(entry.kind);
      flippedCoords.push({ row: entry.tile.row, col: entry.tile.col });
    }

    return {
      activeFlipCount: this.phase.flips.length,
      maxFlipAngleRad,
      flippedKinds: Array.from(kinds),
      flippedCoords,
    };
  }

  public getTileScreenRect(row: number, col: number): TileScreenRect | null {
    if (this.disposed || row < 0 || row >= this.rows || col < 0 || col >= this.cols) {
      return null;
    }

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return null;
    }

    this.camera.updateMatrixWorld();

    const cx = this.colToX(col);
    const cy = this.rowToY(row);
    const half = 0.41;

    const corners = [
      new THREE.Vector3(cx - half, cy - half, 0.04),
      new THREE.Vector3(cx + half, cy - half, 0.04),
      new THREE.Vector3(cx - half, cy + half, 0.04),
      new THREE.Vector3(cx + half, cy + half, 0.04),
    ];

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const corner of corners) {
      corner.project(this.camera);
      const px = rect.left + (corner.x * 0.5 + 0.5) * rect.width;
      const py = rect.top + (-corner.y * 0.5 + 0.5) * rect.height;
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }

    return {
      x: minX,
      y: minY,
      width: Math.max(0, maxX - minX),
      height: Math.max(0, maxY - minY),
    };
  }

  public getMetrics(): WebGLMetrics {
    return this.getWebGLMetrics();
  }

  public getWebGLMetrics(): WebGLMetrics {
    let meshCount = 0;
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        meshCount++;
      }
    });

    let activeOrbs = 0;
    for (const orb of this.orbPool) {
      if (orb.active) activeOrbs++;
    }

    return {
      width: this.renderer.domElement.width,
      height: this.renderer.domElement.height,
      drawCalls: this.renderer.info.render.calls,
      meshCount,
      companionCats: this.companionSlots.length,
      activeOrbs,
      isAnimating: this.isAnimating,
      paused: this.isPaused,
      contextLost: this.contextLost,
    };
  }

  public resize(): void {
    if (this.disposed) return;

    const rect = this.container.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);

    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    // Analytical framing for the full pastel tray (trayHalf = 4.16 for 8x8) at ~9° tilt,
    // accounting for foreshortening of nearest tray corners, tangent edges, and edge flipped tiles.
    const trayHalf = (Math.max(this.cols, this.rows) * CELL_SPACING + 0.32) * 0.5;
    const trayFrontZ = -0.18;
    const trayCornerRadius = 0.20;
    const cornerHalf = trayHalf - trayCornerRadius * (1 - Math.SQRT1_2);

    const tiltRad = THREE.MathUtils.degToRad(CAMERA_TILT_DEG);
    const sinTilt = Math.sin(tiltRad);
    const cosTilt = Math.cos(tiltRad);

    const vFovHalfRad = THREE.MathUtils.degToRad(CAMERA_FOV_DEG * 0.5);
    const tanVFovHalf = Math.tan(vFovHalfRad);
    const tanHFovHalf = tanVFovHalf * Math.max(aspect, 0.5);

    const zNearTray = trayHalf * sinTilt + trayFrontZ * cosTilt;
    const zNearCorner = cornerHalf * sinTilt + trayFrontZ * cosTilt;
    const zNearTangent = (trayHalf - trayCornerRadius) * sinTilt + trayFrontZ * cosTilt;
    const yCamTray = trayHalf * cosTilt - trayFrontZ * sinTilt;
    const distVTray = yCamTray / tanVFovHalf + zNearTray;

    const flipHalfMax =
      (Math.max(this.cols, this.rows) - 1) * 0.5 * CELL_SPACING + 0.45 * 1.18;
    const flipZMax = 0.64 + 0.14 * 1.18;
    const yCamFlipBot = Math.abs(-flipHalfMax * cosTilt + flipZMax * sinTilt);
    const zNearFlipBot = flipHalfMax * sinTilt + flipZMax * cosTilt;
    const distVFlipBot = yCamFlipBot / tanVFovHalf + zNearFlipBot;

    const yCamFlipTop = flipHalfMax * cosTilt + flipZMax * sinTilt;
    const zNearFlipTop = -flipHalfMax * sinTilt + flipZMax * cosTilt;
    const distVFlipTop = yCamFlipTop / tanVFovHalf + zNearFlipTop;

    const distHCorner = cornerHalf / tanHFovHalf + zNearCorner;
    const distHTangent = trayHalf / tanHFovHalf + zNearTangent;
    const distHMid = trayHalf / tanHFovHalf + trayFrontZ * cosTilt;

    const dist =
      Math.max(distVTray, distVFlipBot, distVFlipTop, distHCorner, distHTangent, distHMid) *
      1.012;

    this.camera.position.set(0, -dist * sinTilt, dist * cosTilt);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();

    this.renderFrame();
  }

  private bindInputEvents(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', this.handlePointerDownBound);
    canvas.addEventListener('pointermove', this.handlePointerMoveBound);
    canvas.addEventListener('pointerup', this.handlePointerUpBound);
    canvas.addEventListener('pointercancel', this.handlePointerCancelBound);
    canvas.addEventListener('webglcontextlost', this.handleContextLostBound, false);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestoredBound, false);
    window.addEventListener('resize', this.handleWindowResizeBound);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);
    }
  }

  private onContextLost(e: Event): void {
    e.preventDefault();
    this.contextLost = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private onContextRestored(): void {
    this.contextLost = false;
    if (this.disposed) return;

    this.envTarget.dispose();
    const roomEnv = new RoomEnvironment();
    this.envTarget = this.pmremGenerator.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    this.scene.environment = this.envTarget.texture;

    if (!this.isPaused) {
      this.lastFrameTimeMs = performance.now();
      this.resize();
      this.renderFrame();
      if (this.rafId === null) {
        this.startLoop();
      }
    }
  }

  private getCellFromClientPos(clientX: number, clientY: number): CellCoord | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );

    this.raycaster.setFromCamera(ndc, this.camera);

    // Intersect boardPlane first to estimate (approxRow, approxCol) and narrow raycast targets
    const hitPoint = new THREE.Vector3();
    const planeHit = this.raycaster.ray.intersectPlane(this.boardPlane, hitPoint);
    let approxCoord: CellCoord | null = null;
    if (planeHit) {
      const approxCol = Math.round(hitPoint.x / CELL_SPACING + (this.cols - 1) * 0.5);
      const approxRow = Math.round((this.rows - 1) * 0.5 - hitPoint.y / CELL_SPACING);
      if (this.isValidCell({ row: approxRow, col: approxCol })) {
        approxCoord = { row: approxRow, col: approxCol };
      }
    }

    const targets: THREE.Object3D[] = [];
    for (const tile of this.tilesById.values()) {
      if (
        approxCoord &&
        (Math.abs(tile.row - approxCoord.row) > 1 ||
          Math.abs(tile.col - approxCoord.col) > 1)
      ) {
        continue;
      }
      targets.push(tile.actor ? tile.actor.root : tile.pawMesh);
    }

    if (targets.length > 0) {
      const hits = this.raycaster.intersectObjects(targets, true);
      if (hits.length > 0) {
        const tile = hits[0].object.userData.cellTile as TileInstance | undefined;
        if (tile && this.isValidCell({ row: tile.row, col: tile.col })) {
          return { row: tile.row, col: tile.col };
        }
      }
    }

    // Fallback to z=0 board plane coordinate so toe valleys still select cleanly
    if (approxCoord) {
      return approxCoord;
    }

    return null;
  }

  private onPointerDown(e: PointerEvent): void {
    if (this.disposed || this.isAnimating) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const cell = this.getCellFromClientPos(e.clientX, e.clientY);
    if (!cell) return;

    const pressedTile = this.findTileAtCell(cell.row, cell.col);
    if (pressedTile) {
      pressedTile.squishSpring.position = -0.09;
      pressedTile.squishSpring.velocity = -0.8;
    }

    this.hintPair = null;
    this.activePointerId = e.pointerId;
    this.pointerStartX = e.clientX;
    this.pointerStartY = e.clientY;
    this.pointerStartCell = cell;
    this.swipeTriggered = false;

    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events in headless tests may not have an active capture target
    }
  }

  private onPointerMove(e: PointerEvent): void {
    if (this.disposed || this.isAnimating) return;
    if (this.activePointerId !== e.pointerId || !this.pointerStartCell || this.swipeTriggered) {
      return;
    }

    const dx = e.clientX - this.pointerStartX;
    const dy = e.clientY - this.pointerStartY;
    const dist = Math.hypot(dx, dy);

    if (dist < SWIPE_THRESHOLD_PX) return;

    let dr = 0;
    let dc = 0;
    if (Math.abs(dx) >= Math.abs(dy)) {
      dc = dx > 0 ? 1 : -1;
    } else {
      dr = dy > 0 ? 1 : -1;
    }

    const target: CellCoord = {
      row: this.pointerStartCell.row + dr,
      col: this.pointerStartCell.col + dc,
    };

    this.swipeTriggered = true;
    const origin = this.pointerStartCell;
    this.resetPointerState(e.pointerId);

    if (this.isValidCell(target)) {
      this.onSwapAttempt(origin, target);
    }
  }

  private onPointerUp(e: PointerEvent): void {
    if (this.activePointerId !== e.pointerId) return;

    const startCell = this.pointerStartCell;
    const wasSwipe = this.swipeTriggered;
    const isAnimatingNow = this.isAnimating;

    this.resetPointerState(e.pointerId);

    if (!this.disposed && !isAnimatingNow && !wasSwipe && startCell) {
      const releaseCell = this.getCellFromClientPos(e.clientX, e.clientY);
      this.onTapCell(releaseCell ?? startCell);
    }
  }

  private onPointerCancel(e: PointerEvent): void {
    if (this.activePointerId === e.pointerId) {
      this.resetPointerState(e.pointerId);
    }
  }

  private resetPointerState(pointerId: number): void {
    try {
      if (this.renderer.domElement.hasPointerCapture(pointerId)) {
        this.renderer.domElement.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore synthetic event cleanup errors
    }
    this.activePointerId = null;
    this.pointerStartCell = null;
    this.swipeTriggered = false;
  }

  private startLoop(): void {
    if (this.rafId !== null || this.isPaused || this.contextLost || this.disposed) return;
    this.lastFrameTimeMs = performance.now();
    const tick = (nowMs: number) => {
      if (this.disposed || this.isPaused || this.contextLost) {
        this.rafId = null;
        return;
      }
      const dtMs = Math.min(85, Math.max(0, nowMs - this.lastFrameTimeMs));
      const dtSec = dtMs * 0.001;
      this.lastFrameTimeMs = nowMs;
      this.totalTimeSec += dtSec;

      this.updateAnimations(dtMs);
      this.updateSparkles(dtMs);
      this.updateShockwaves(dtMs);
      this.updateEnergyOrbs(dtSec);
      this.updateDustMotes();
      this.updateCompanionCats(dtSec);
      this.updatePopups(dtMs);
      this.updateIdleEffects(dtSec);
      this.renderFrame();

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private updateIdleEffects(dtSec: number): void {
    this.trayGlowMat.opacity = 0.34 + Math.sin(this.totalTimeSec * 2.1) * 0.06;

    for (const tile of this.tilesById.values()) {
      tile.actor?.update(dtSec);
    }

    if (!this.isAnimating && this.selectedCoord && this.isValidCell(this.selectedCoord)) {
      const breath = 0.5 + 0.5 * Math.sin(this.totalTimeSec * 4.4);
      this.selectionRing.visible = true;
      const pulse = 0.98 + breath * 0.09;
      this.selectionRing.scale.set(pulse, pulse, 1);
      this.selectionRingMat.opacity = 0.78 + breath * 0.20;

      const selectedTile = this.findTileAtCell(this.selectedCoord.row, this.selectedCoord.col);
      for (const tile of this.tilesById.values()) {
        const q = tile.squishSpring.step(dtSec);
        if (tile === selectedTile) {
          const s = 1.07 + breath * 0.045;
          tile.group.scale.set(s * (1 + q), s * (1 + q), s * (1 - q * 0.8));
          tile.group.position.z = 0.14 + breath * 0.08;
          tile.group.rotation.set(
            -0.045 + Math.sin(this.totalTimeSec * 2.8) * 0.028,
            0,
            Math.sin(this.totalTimeSec * 2.1) * 0.022,
          );
        } else {
          tile.group.scale.set(1 + q, 1 + q, 1 - q * 0.8);
          tile.group.position.z = 0;
          tile.group.rotation.set(0, 0, 0);
        }
      }
    } else {
      this.selectionRing.visible = false;
      if (!this.isAnimating) {
        const hintA =
          this.hintPair && this.isValidCell(this.hintPair[0])
            ? this.findTileAtCell(this.hintPair[0].row, this.hintPair[0].col)
            : null;
        const hintB =
          this.hintPair && this.isValidCell(this.hintPair[1])
            ? this.findTileAtCell(this.hintPair[1].row, this.hintPair[1].col)
            : null;

        const hintWave = 0.5 + 0.5 * Math.sin(this.totalTimeSec * 5.2);
        const nudge = Math.max(0, Math.sin(this.totalTimeSec * 5.2)) * 0.085;
        let dx = 0;
        let dy = 0;
        if (hintA && hintB) {
          dx = Math.sign(hintB.col - hintA.col);
          dy = -Math.sign(hintB.row - hintA.row);
        }

        for (const tile of this.tilesById.values()) {
          const q = tile.squishSpring.step(dtSec);
          const baseX = this.colToX(tile.col);
          const baseY = this.rowToY(tile.row);
          if (hintA && hintB && (tile === hintA || tile === hintB)) {
            const dir = tile === hintA ? 1 : -1;
            const s = 1.04 + hintWave * 0.055;
            tile.group.scale.set(s * (1 + q), s * (1 + q), s * (1 - q * 0.8));
            tile.group.position.set(
              baseX + dx * nudge * dir,
              baseY + dy * nudge * dir,
              0.10 + hintWave * 0.08,
            );
            tile.group.rotation.set(0, 0, Math.sin(this.totalTimeSec * 6.0) * 0.045 * dir);
          } else {
            if (Math.abs(q) < 1e-4 && Math.abs(tile.squishSpring.velocity) < 1e-4) {
              tile.squishSpring.position = 0;
              tile.squishSpring.velocity = 0;
              tile.group.scale.set(1, 1, 1);
            } else {
              tile.group.scale.set(1 + q, 1 + q, 1 - q * 0.8);
            }
            tile.group.position.set(baseX, baseY, 0);
            tile.group.rotation.set(0, 0, 0);
          }
        }
      }
    }
  }

  private updateAnimations(dtMs: number): void {
    if (this.phase.type === 'idle') return;

    if (this.phase.type === 'invalid_swap') {
      this.phase.elapsedMs += dtMs;
      const t = Math.min(1, this.phase.elapsedMs / this.phase.durationMs);
      const excursion = Math.sin(t * Math.PI) * 0.56;

      if (this.phase.tileA) {
        this.phase.tileA.group.position.lerpVectors(this.phase.posA, this.phase.posB, excursion);
        this.phase.tileA.group.position.z = Math.sin(t * Math.PI) * 0.16;
      }
      if (this.phase.tileB) {
        this.phase.tileB.group.position.lerpVectors(this.phase.posB, this.phase.posA, excursion);
        this.phase.tileB.group.position.z = -Math.sin(t * Math.PI) * 0.05;
      }

      if (t >= 1) {
        if (this.phase.tileA) {
          this.phase.tileA.group.position.copy(this.phase.posA);
        }
        if (this.phase.tileB) {
          this.phase.tileB.group.position.copy(this.phase.posB);
        }
        this.phase = { type: 'idle' };
        this.onAnimationIdle?.();
      }
      return;
    }

    if (this.phase.type === 'swap_slide') {
      this.phase.elapsedMs += dtMs;
      const t = Math.min(1, this.phase.elapsedMs / this.phase.durationMs);
      const eased = easeOutCubic(t);
      const arc = Math.sin(t * Math.PI);

      for (const move of this.phase.moves) {
        const x = THREE.MathUtils.lerp(move.fromX, move.toX, eased);
        const y = THREE.MathUtils.lerp(move.fromY, move.toY, eased);
        const z = THREE.MathUtils.lerp(move.fromZ, move.toZ, eased) + arc * move.hopZ;
        move.tile.group.position.set(x, y, z);
        const s = move.hopZ > 0 ? 1 + arc * 0.065 : 1 - arc * 0.025;
        move.tile.group.scale.set(s, s, s);
      }

      if (t >= 1) {
        for (const move of this.phase.moves) {
          move.tile.group.position.set(move.toX, move.toY, move.toZ);
          move.tile.group.scale.set(1, 1, 1);
        }
        this.beginNextCascadeStep();
      }
      return;
    }

    if (this.phase.type === 'flip') {
      const holdMs = this.phase.durationMs * FLIP_HOLD_NORM;
      if (this.flipHold) {
        this.phase.elapsedMs = Math.min(this.phase.elapsedMs + dtMs, holdMs);
      } else {
        this.phase.elapsedMs += dtMs;
      }

      const t = Math.min(1, this.phase.elapsedMs / this.phase.durationMs);

      let rotY = 0;
      let rotX = 0;
      let zLift = 0;
      let sx = 1;
      let sy = 1;
      let sz = 1;

      if (t <= 0.08) {
        // Anticipation squash before spring flip
        const u = t / 0.08;
        const squash = Math.sin(u * Math.PI);
        sx = 1 + squash * 0.10;
        sy = 1 - squash * 0.10;
        sz = 1 + squash * 0.05;
      } else if (t <= 0.42) {
        const u = easeOutCubic((t - 0.08) / 0.34);
        rotY = u * Math.PI;
        rotX = u * 0.16;
        zLift = Math.sin(u * Math.PI * 0.5) * 0.64;
        const s = 1 + 0.18 * u;
        sx = s;
        sy = s;
        sz = s;
      } else if (t <= 0.60) {
        // Mid-flip plateau held cleanly at rotation.y = Math.PI
        rotY = Math.PI;
        rotX = 0.16;
        zLift = 0.64;
        sx = 1.18;
        sy = 1.18;
        sz = 1.18;
      } else if (t <= 0.74) {
        const p = (t - 0.60) / 0.14;
        rotY = Math.PI + p * 0.04;
        rotX = 0.16;
        zLift = 0.64;
        sx = 1.18;
        sy = 1.18;
        sz = 1.18;
      } else {
        const p = (t - 0.74) / 0.26;
        const ep = easeInQuad(p);
        rotY = THREE.MathUtils.lerp(Math.PI + 0.04, Math.PI * 1.14, ep);
        rotX = 0.16 * (1 - p);
        zLift = 0.64 * (1 - p * 0.6);
        const s = Math.max(0.04, 1.18 * (1 - 0.94 * ep));
        sx = s;
        sy = s;
        sz = s;
      }

      for (const flip of this.phase.flips) {
        flip.tile.actor?.update(dtMs * 0.001);
        flip.angleRad = rotY;
        flip.tile.group.rotation.set(rotX, rotY, 0);
        flip.tile.group.position.z = zLift;
        flip.tile.group.scale.set(sx, sy, sz);
      }

      if (!this.phase.wave1Emitted && !this.flipHold && t >= 0.56) {
        this.phase.wave1Emitted = true;
        for (const flip of this.phase.flips) {
          this.emitSparkleBurst(
            flip.tile.group.position.x,
            flip.tile.group.position.y,
            zLift + 0.05,
            flip.kind,
            1,
          );
          this.emitShockwave(
            flip.tile.group.position.x,
            flip.tile.group.position.y,
            zLift * 0.45,
            flip.kind,
            1.85,
          );
        }

        for (const match of this.phase.step.matches) {
          if (match.cells.length === 0) continue;
          let mx = 0;
          let my = 0;
          for (const cell of match.cells) {
            mx += this.colToX(cell.col);
            my += this.rowToY(cell.row);
          }
          mx /= match.cells.length;
          my /= match.cells.length;
          this.emitShockwave(mx, my, 0.22, match.kind, 2.5);
        }

        this.emitMatchPopup(this.phase.step);
      }

      if (!this.phase.wave2Emitted && !this.flipHold && t >= 0.72) {
        this.phase.wave2Emitted = true;
        for (const flip of this.phase.flips) {
          this.emitSparkleBurst(
            flip.tile.group.position.x,
            flip.tile.group.position.y,
            zLift + 0.08,
            flip.kind,
            2,
          );
        }
      }

      if (!this.flipHold && t >= 1) {
        const completedStep = this.phase.step;
        for (const flip of this.phase.flips) {
          this.disposeTileInstance(flip.tile);
        }
        this.beginGravityPhase(completedStep.gridAfterRefill);
      }
      return;
    }

    if (this.phase.type === 'gravity') {
      this.phase.elapsedMs += dtMs;
      const t = Math.min(1, this.phase.elapsedMs / this.phase.durationMs);

      const dropT = Math.min(1, t / 0.64);
      const dropEase = easeInQuad(dropT);

      let sx = 1;
      let sy = 1;
      let sz = 1;
      let bounceZ = 0;
      if (t <= 0.64) {
        const stretch = dropEase * 0.09;
        sx = 1 - stretch * 0.48;
        sy = 1 + stretch;
        sz = 1 - stretch * 0.25;
      } else {
        const landP = (t - 0.64) / 0.36;
        const env = Math.exp(-landP * 4.4);
        const osc = Math.sin(landP * Math.PI * 2.6);
        sx = 1 + 0.17 * env * osc;
        sy = 1 - 0.18 * env * osc;
        sz = 1 + 0.10 * env * osc;
        bounceZ = Math.max(0, -osc) * 0.045 * env;
      }

      for (const move of this.phase.moves) {
        const x = THREE.MathUtils.lerp(move.fromX, move.toX, dropEase);
        const y = THREE.MathUtils.lerp(move.fromY, move.toY, dropEase);
        move.tile.group.position.set(x, y, bounceZ);
        move.tile.group.scale.set(sx, sy, sz);
      }

      if (t >= 1) {
        for (const move of this.phase.moves) {
          move.tile.group.position.set(move.toX, move.toY, 0);
          move.tile.group.scale.set(1, 1, 1);
        }
        this.beginNextCascadeStep();
      }
      return;
    }

    if (this.phase.type === 'settle') {
      this.phase.elapsedMs += dtMs;
      const t = Math.min(1, this.phase.elapsedMs / this.phase.durationMs);
      const moveT = Math.min(1, t / 0.78);
      const eased = easeOutCubic(moveT);

      let landSx = 1;
      let landSy = 1;
      let landSz = 1;
      if (t > 0.68) {
        const landP = (t - 0.68) / 0.32;
        const env = Math.exp(-landP * 4.2);
        const osc = Math.sin(landP * Math.PI * 2.2);
        landSx = 1 + 0.11 * env * osc;
        landSy = 1 - 0.11 * env * osc;
        landSz = 1 + 0.06 * env * osc;
      }

      for (const move of this.phase.moves) {
        const x = THREE.MathUtils.lerp(move.fromX, move.toX, eased);
        const y = THREE.MathUtils.lerp(move.fromY, move.toY, eased);
        const z = THREE.MathUtils.lerp(move.fromZ, move.toZ, eased) + Math.sin(moveT * Math.PI) * move.hopZ;
        move.tile.group.position.set(x, y, z);

        if (move.isSpawn) {
          const base = THREE.MathUtils.lerp(0.25, 1, eased);
          move.tile.group.scale.set(base * landSx, base * landSy, base * landSz);
        } else {
          move.tile.group.scale.set(landSx, landSy, landSz);
        }
      }

      if (t >= 1) {
        for (const move of this.phase.moves) {
          move.tile.group.position.set(move.toX, move.toY, move.toZ);
          move.tile.group.scale.set(1, 1, 1);
        }
        this.phase = { type: 'idle' };
        this.onAnimationIdle?.();
      }
    }
  }

  private renderFrame(): void {
    if (this.disposed || this.contextLost) return;
    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDownBound);
    canvas.removeEventListener('pointermove', this.handlePointerMoveBound);
    canvas.removeEventListener('pointerup', this.handlePointerUpBound);
    canvas.removeEventListener('pointercancel', this.handlePointerCancelBound);
    canvas.removeEventListener('webglcontextlost', this.handleContextLostBound, false);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestoredBound, false);
    window.removeEventListener('resize', this.handleWindowResizeBound);

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    this.clearCurrentAnimationState();
    for (const tile of Array.from(this.tilesById.values())) {
      this.disposeTileInstance(tile);
    }
    this.tilesById.clear();

    for (const slot of this.companionSlots) {
      this.disposeCompanionSlot(slot);
    }
    this.companionSlots.length = 0;

    for (const orb of this.orbPool) {
      orb.active = false;
      orb.group.visible = false;
      this.vfxGroup.remove(orb.group);
    }
    this.orbPool.length = 0;

    if (this.dustMotes) {
      this.dustMotes.removeFromParent();
      this.dustMotes = null;
    }
    this.dustMoteData.length = 0;
    this.dustMoteTexture?.dispose();
    this.dustMoteTexture = null;

    for (const p of this.sparklePool) {
      p.active = false;
      p.mesh.visible = false;
      this.vfxGroup.remove(p.mesh);
    }
    this.sparklePool.length = 0;

    for (const ring of this.shockwavePool) {
      ring.active = false;
      ring.mesh.visible = false;
      this.vfxGroup.remove(ring.mesh);
    }
    this.shockwavePool.length = 0;

    for (const slot of this.popupPool) {
      slot.active = false;
      slot.el.style.display = 'none';
    }
    this.popupPool.length = 0;
    if (this.popupOverlayEl.parentElement === this.container) {
      this.container.removeChild(this.popupOverlayEl);
    }

    for (const geo of this.disposableGeometries) {
      geo.dispose();
    }
    for (const mat of this.disposableMaterials) {
      mat.dispose();
    }
    this.trayGlowTexture.dispose();

    disposePawGeometries(this.pawGeometries);
    disposePawMaterialBank(this.pawMaterials);

    this.envTarget.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();

    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
