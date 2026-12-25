import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { BoardGrid, CascadeStep, CellCoord, Tile, TileKind } from '../core/types.ts';
import { createPawGeometries, disposePawGeometries, type PawGeometries } from './pawGeometry.ts';
import { createPawMaterialBank, disposePawMaterialBank, type PawMaterialBank } from './pawMaterials.ts';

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
}

export interface WebGLMetrics {
  width: number;
  height: number;
  drawCalls: number;
  meshCount: number;
}

interface TileInstance {
  id: number;
  kind: TileKind;
  row: number;
  col: number;
  group: THREE.Group;
  pawMesh: THREE.Mesh;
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
      burstEmitted: boolean;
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
const GRAVITY_DURATION_MS = 240;
const SETTLE_DURATION_MS = 185;
const SPARKLE_POOL_SIZE = 120;
const SPARKLES_PER_TILE = 10;

function easeOutCubic(t: number): number {
  const u = 1 - Math.max(0, Math.min(1, t));
  return 1 - u * u * u;
}

function easeInQuad(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return u * u;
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
  private readonly envTarget: THREE.WebGLRenderTarget;

  private readonly boardGroup: THREE.Group;
  private readonly tilesGroup: THREE.Group;
  private readonly vfxGroup: THREE.Group;
  private readonly selectionRing: THREE.Mesh;

  private readonly pawGeometries: PawGeometries;
  private readonly pawMaterials: PawMaterialBank;
  private readonly sparklePool: SparkleParticle[] = [];
  private readonly disposableGeometries: THREE.BufferGeometry[] = [];
  private readonly disposableMaterials: THREE.Material[] = [];

  private readonly tilesById = new Map<number, TileInstance>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly boardPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

  private pendingSteps: CascadeStep[] = [];
  private pendingFinalGrid: BoardGrid | null = null;
  private phase: AnimationPhase = { type: 'idle' };
  private flipHold = false;
  private selectedCoord: CellCoord | null = null;

  private rafId: number | null = null;
  private lastFrameTimeMs = 0;
  private totalTimeSec = 0;
  private sparkleSeed = 1;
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
    this.renderer.toneMappingExposure = 0.90;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    canvas.style.userSelect = 'none';
    this.container.appendChild(canvas);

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
    this.scene.add(this.boardGroup);
    this.boardGroup.add(this.tilesGroup);
    this.boardGroup.add(this.vfxGroup);

    this.pawGeometries = createPawGeometries();
    this.pawMaterials = createPawMaterialBank(() => {
      if (!this.disposed) {
        this.renderFrame();
      }
    });

    this.buildBoardTray();
    this.selectionRing = this.buildSelectionRing();
    this.boardGroup.add(this.selectionRing);
    this.initSparklePool();

    this.bindInputEvents(canvas);
    this.resize();
    this.startLoop();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight('#fff8f2', '#d1a396', 0.48);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff6eb', 0.78);
    keyLight.position.set(4.2, 5.5, 8.5);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#d8eeff', 0.36);
    rimLight.position.set(-4.5, 3.8, -3.5);
    this.scene.add(rimLight);

    const warmFill = new THREE.DirectionalLight('#ffdcc8', 0.24);
    warmFill.position.set(0.5, -4.5, 6.8);
    this.scene.add(warmFill);
  }

  private buildBoardTray(): void {
    const boardW = this.cols * CELL_SPACING;
    const boardH = this.rows * CELL_SPACING;

    // Outer rounded pastel biscuit-cream tray frame
    const trayGeo = new RoundedBoxGeometry(boardW + 0.56, boardH + 0.56, 0.24, 4, 0.28);
    const trayMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#f4d6c6'),
      roughness: 0.34,
      metalness: 0.02,
      clearcoat: 0.45,
      clearcoatRoughness: 0.20,
      sheen: 0.22,
      sheenRoughness: 0.40,
      sheenColor: new THREE.Color('#ffc4d4'),
      envMapIntensity: 0.45,
    });
    const trayMesh = new THREE.Mesh(trayGeo, trayMat);
    trayMesh.position.set(0, 0, -0.30);
    this.boardGroup.add(trayMesh);

    // Inner recessed warm cocoa-rose macaron bed so cream fur toes pop clearly
    const innerGeo = new RoundedBoxGeometry(boardW + 0.2, boardH + 0.2, 0.08, 3, 0.18);
    const innerMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#c8998f'),
      roughness: 0.62,
      metalness: 0.01,
      clearcoat: 0.10,
      clearcoatRoughness: 0.38,
      envMapIntensity: 0.30,
    });
    const innerMesh = new THREE.Mesh(innerGeo, innerMat);
    innerMesh.position.set(0, 0, -0.20);
    this.boardGroup.add(innerMesh);

    // Alternating warm macaron cell sockets + grounded contact shadow discs
    const socketGeo = new RoundedBoxGeometry(0.86, 0.86, 0.024, 2, 0.15);
    const socketMatEven = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#e2bbb2'),
      roughness: 0.56,
      metalness: 0.01,
      clearcoat: 0.10,
      clearcoatRoughness: 0.34,
      envMapIntensity: 0.28,
    });
    const socketMatOdd = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#d3a69c'),
      roughness: 0.56,
      metalness: 0.01,
      clearcoat: 0.10,
      clearcoatRoughness: 0.34,
      envMapIntensity: 0.28,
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

    this.disposableGeometries.push(trayGeo, innerGeo, socketGeo);
    this.disposableMaterials.push(trayMat, innerMat, socketMatEven, socketMatOdd);
  }

  private buildSelectionRing(): THREE.Mesh {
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

    const haloGeo = new THREE.RingGeometry(0.47, 0.535, 40);
    const haloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ffbe0b'),
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.z = -0.002;
    ring.add(halo);

    this.disposableGeometries.push(ringGeo, haloGeo);
    this.disposableMaterials.push(ringMat, haloMat);
    return ring;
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

  private nextSparkleRand(): number {
    this.sparkleSeed = (this.sparkleSeed * 1664525 + 1013904223) >>> 0;
    return this.sparkleSeed / 4294967296;
  }

  private emitSparkleBurst(x: number, y: number, z: number, kind: TileKind): void {
    const sparkleMat = this.pawMaterials.sets[kind].sparkleMat;
    let spawned = 0;

    for (let i = 0; i < this.sparklePool.length && spawned < SPARKLES_PER_TILE; i++) {
      const p = this.sparklePool[i];
      if (p.active) continue;

      const baseAngle = (spawned / SPARKLES_PER_TILE) * Math.PI * 2;
      const angle = baseAngle + (this.nextSparkleRand() - 0.5) * 0.45;
      const speed = 1.45 + this.nextSparkleRand() * 1.15;

      p.active = true;
      p.elapsedMs = 0;
      p.lifeMs = 300 + this.nextSparkleRand() * 120;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.vz = 0.8 + this.nextSparkleRand() * 0.9;
      p.spinX = (this.nextSparkleRand() - 0.5) * 10;
      p.spinZ = (this.nextSparkleRand() - 0.5) * 12;
      p.maxScale = 0.85 + this.nextSparkleRand() * 0.5;

      p.mesh.material = sparkleMat;
      p.mesh.position.set(x + Math.cos(angle) * 0.14, y + Math.sin(angle) * 0.14, z);
      p.mesh.rotation.set(0, 0, angle);
      p.mesh.scale.set(0.25, 0.25, 0.25);
      p.mesh.visible = true;
      spawned++;
    }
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
      p.vx *= 1 - 1.6 * dtSec;
      p.vy *= 1 - 1.6 * dtSec;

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
    };

    pawMesh.userData.cellTile = instance;

    this.tilesGroup.add(group);
    return instance;
  }

  private removeTileInstance(tile: TileInstance): void {
    this.tilesGroup.remove(tile.group);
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

  public syncGrid(grid: BoardGrid, cascadeSteps?: CascadeStep[]): void {
    if (this.disposed) return;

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
        this.tilesGroup.remove(flip.tile.group);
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
      burstEmitted: false,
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
  }

  public setFlipHold(holdAtPi: boolean): void {
    this.flipHold = holdAtPi;
  }

  public getFlipState(): FlipStateSnapshot {
    if (this.phase.type !== 'flip') {
      return {
        activeFlipCount: 0,
        maxFlipAngleRad: 0,
        flippedKinds: [],
      };
    }

    let maxFlipAngleRad = 0;
    const kinds = new Set<TileKind>();

    for (const entry of this.phase.flips) {
      if (entry.angleRad > maxFlipAngleRad) {
        maxFlipAngleRad = entry.angleRad;
      }
      kinds.add(entry.kind);
    }

    return {
      activeFlipCount: this.phase.flips.length,
      maxFlipAngleRad,
      flippedKinds: Array.from(kinds),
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
      if (py > maxY) maxY = px;
    }

    return {
      x: minX,
      y: minY,
      width: Math.max(0, maxX - minX),
      height: Math.max(0, maxY - minY),
    };
  }

  public getWebGLMetrics(): WebGLMetrics {
    let meshCount = 0;
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        meshCount++;
      }
    });

    return {
      width: this.renderer.domElement.width,
      height: this.renderer.domElement.height,
      drawCalls: this.renderer.info.render.calls,
      meshCount,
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

    // Frame the full pastel tray comfortably with ~9° tilt from top-down
    const boardSpan = Math.max(this.cols, this.rows) * CELL_SPACING + 0.92;
    const halfSpan = boardSpan * 0.5;
    const vFovHalfRad = THREE.MathUtils.degToRad(CAMERA_FOV_DEG * 0.5);
    const hFovHalfRad = Math.atan(Math.tan(vFovHalfRad) * Math.max(aspect, 0.5));

    const distV = halfSpan / Math.tan(vFovHalfRad);
    const distH = halfSpan / Math.tan(hFovHalfRad);
    const dist = Math.max(distV, distH) * 1.06;

    const tiltRad = THREE.MathUtils.degToRad(CAMERA_TILT_DEG);
    this.camera.position.set(0, -dist * Math.sin(tiltRad), dist * Math.cos(tiltRad));
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();

    this.renderFrame();
  }

  private bindInputEvents(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', this.handlePointerDownBound);
    canvas.addEventListener('pointermove', this.handlePointerMoveBound);
    canvas.addEventListener('pointerup', this.handlePointerUpBound);
    canvas.addEventListener('pointercancel', this.handlePointerCancelBound);
    window.addEventListener('resize', this.handleWindowResizeBound);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);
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

    const targets: THREE.Object3D[] = [];
    for (const tile of this.tilesById.values()) {
      targets.push(tile.pawMesh);
    }

    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length > 0) {
      const tile = hits[0].object.userData.cellTile as TileInstance | undefined;
      if (tile && this.isValidCell({ row: tile.row, col: tile.col })) {
        return { row: tile.row, col: tile.col };
      }
    }

    // Fallback to z=0 board plane intersection so toe valleys still select cleanly
    const hitPoint = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.boardPlane, hitPoint)) {
      const col = Math.round(hitPoint.x / CELL_SPACING + (this.cols - 1) * 0.5);
      const row = Math.round((this.rows - 1) * 0.5 - hitPoint.y / CELL_SPACING);
      const coord = { row, col };
      if (this.isValidCell(coord)) {
        return coord;
      }
    }

    return null;
  }

  private onPointerDown(e: PointerEvent): void {
    if (this.disposed || this.isAnimating) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const cell = this.getCellFromClientPos(e.clientX, e.clientY);
    if (!cell) return;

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
    this.lastFrameTimeMs = performance.now();
    const tick = (nowMs: number) => {
      if (this.disposed) return;
      const dtMs = Math.min(50, Math.max(0, nowMs - this.lastFrameTimeMs));
      this.lastFrameTimeMs = nowMs;
      this.totalTimeSec += dtMs * 0.001;

      this.updateAnimations(dtMs);
      this.updateSparkles(dtMs);
      this.updateIdleEffects();
      this.renderFrame();

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private updateIdleEffects(): void {
    if (!this.isAnimating && this.selectedCoord && this.isValidCell(this.selectedCoord)) {
      this.selectionRing.visible = true;
      const pulse = 1.0 + Math.sin(this.totalTimeSec * 6.5) * 0.055;
      this.selectionRing.scale.set(pulse, pulse, 1);

      const selectedTile = this.findTileAtCell(this.selectedCoord.row, this.selectedCoord.col);
      for (const tile of this.tilesById.values()) {
        if (tile === selectedTile) {
          const s = 1.08 + Math.sin(this.totalTimeSec * 6.5) * 0.03;
          tile.group.scale.set(s, s, s);
          tile.group.position.z = 0.14;
        } else {
          tile.group.scale.set(1, 1, 1);
          tile.group.position.z = 0;
        }
      }
    } else {
      this.selectionRing.visible = false;
      if (!this.isAnimating) {
        for (const tile of this.tilesById.values()) {
          tile.group.scale.set(1, 1, 1);
          tile.group.position.z = 0;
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

      for (const move of this.phase.moves) {
        const x = THREE.MathUtils.lerp(move.fromX, move.toX, eased);
        const y = THREE.MathUtils.lerp(move.fromY, move.toY, eased);
        const z = THREE.MathUtils.lerp(move.fromZ, move.toZ, eased) + Math.sin(t * Math.PI) * move.hopZ;
        move.tile.group.position.set(x, y, z);
      }

      if (t >= 1) {
        for (const move of this.phase.moves) {
          move.tile.group.position.set(move.toX, move.toY, move.toZ);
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
        flip.angleRad = rotY;
        flip.tile.group.rotation.set(rotX, rotY, 0);
        flip.tile.group.position.z = zLift;
        flip.tile.group.scale.set(sx, sy, sz);
      }

      if (!this.phase.burstEmitted && !this.flipHold && t >= 0.62) {
        this.phase.burstEmitted = true;
        for (const flip of this.phase.flips) {
          this.emitSparkleBurst(
            flip.tile.group.position.x,
            flip.tile.group.position.y,
            zLift + 0.05,
            flip.kind,
          );
        }
      }

      if (!this.flipHold && t >= 1) {
        const completedStep = this.phase.step;
        for (const flip of this.phase.flips) {
          this.tilesGroup.remove(flip.tile.group);
        }
        this.beginGravityPhase(completedStep.gridAfterRefill);
      }
      return;
    }

    if (this.phase.type === 'gravity') {
      this.phase.elapsedMs += dtMs;
      const t = Math.min(1, this.phase.elapsedMs / this.phase.durationMs);

      const dropT = Math.min(1, t / 0.74);
      const dropEase = easeInQuad(dropT);

      let sx = 1;
      let sy = 1;
      let sz = 1;
      if (t > 0.74) {
        const landP = (t - 0.74) / 0.26;
        const squash = Math.sin(landP * Math.PI);
        sx = 1 + squash * 0.12;
        sy = 1 - squash * 0.12;
        sz = 1 + squash * 0.06;
      }

      for (const move of this.phase.moves) {
        const x = THREE.MathUtils.lerp(move.fromX, move.toX, dropEase);
        const y = THREE.MathUtils.lerp(move.fromY, move.toY, dropEase);
        move.tile.group.position.set(x, y, 0);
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
      const eased = easeOutCubic(t);

      for (const move of this.phase.moves) {
        const x = THREE.MathUtils.lerp(move.fromX, move.toX, eased);
        const y = THREE.MathUtils.lerp(move.fromY, move.toY, eased);
        const z = THREE.MathUtils.lerp(move.fromZ, move.toZ, eased) + Math.sin(t * Math.PI) * move.hopZ;
        move.tile.group.position.set(x, y, z);

        if (move.isSpawn) {
          const s = THREE.MathUtils.lerp(0.25, 1, eased);
          move.tile.group.scale.set(s, s, s);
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
    if (this.disposed) return;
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
    window.removeEventListener('resize', this.handleWindowResizeBound);

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    this.clearCurrentAnimationState();
    for (const tile of Array.from(this.tilesById.values())) {
      this.tilesGroup.remove(tile.group);
    }
    this.tilesById.clear();

    for (const p of this.sparklePool) {
      p.active = false;
      p.mesh.visible = false;
      this.vfxGroup.remove(p.mesh);
    }
    this.sparklePool.length = 0;

    for (const geo of this.disposableGeometries) {
      geo.dispose();
    }
    for (const mat of this.disposableMaterials) {
      mat.dispose();
    }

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
