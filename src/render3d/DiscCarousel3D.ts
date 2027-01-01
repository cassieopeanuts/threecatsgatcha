import * as THREE from 'three';
import {
  GAME_DISC_CATALOG,
  getDiscLabel,
  getDiscTitle,
  type GameDiscDefinition,
} from '../arcade/catalog.ts';
import type { OwnedGameDisc, Rarity } from '../core/types.ts';
import type { Locale } from '../i18n/types.ts';
import {
  type CozyLightRig,
  createCozyClayMaterial,
  createCozyLightRig,
  createCozyMetalMaterial,
} from './cozyMaterials.ts';
import type {
  SecondaryStageController,
  SharedSecondaryStage3D,
} from './stageManager.ts';

export interface DiscCarouselMetrics {
  width: number;
  height: number;
  drawCalls: number;
  triangles: number;
  meshCount: number;
  itemCount: number;
  selectedIndex: number;
  selectedDiscId: string | null;
  centerBoxScale: number;
  unlockedCount: number;
}

interface BoxEntry {
  disc: GameDiscDefinition;
  owned: boolean;
  root: THREE.Group;
  boxMesh: THREE.Mesh;
  coverMat: THREE.MeshStandardMaterial;
  caseMat: THREE.MeshStandardMaterial;
  coverTex: THREE.CanvasTexture | null;
  padlockGroup: THREE.Group | null;
  discPeekMesh: THREE.Mesh | null;
  curPos: THREE.Vector3;
  curRotY: number;
  curScale: number;
}

const RARITY_BORDER_HEX: Record<Rarity, string> = {
  common: '#52d6a0',
  rare: '#4da9ff',
  sr: '#b17aff',
  ssr: '#ffd34d',
};

const CENTER_SCALE = 1.18;
const SIDE_SCALE = 0.84;

function createCoverCanvasTexture(
  disc: GameDiscDefinition,
  owned: boolean,
  locale: Locale,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const W = canvas.width;
  const H = canvas.height;

  if (!owned) {
    // Matte grey locked cover
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#7b808c');
    grad.addColorStop(1, '#5d626e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = '#9aa0ad';
    ctx.lineWidth = 14;
    ctx.strokeRect(18, 18, W - 36, H - 36);

    // Subtle embossed diagonal stripes
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    for (let i = -H; i < W + H; i += 44) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 20, 0);
      ctx.lineTo(i - H + 20, H);
      ctx.lineTo(i - H, H);
      ctx.closePath();
      ctx.fill();
    }

    // Center padlock emblem illustration
    ctx.fillStyle = 'rgba(42, 46, 56, 0.55)';
    ctx.beginPath();
    ctx.arc(W * 0.5, H * 0.45, 92, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#b9beca';
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.arc(W * 0.5, H * 0.4, 38, Math.PI, 0);
    ctx.stroke();

    ctx.fillStyle = '#aeb4c2';
    ctx.beginPath();
    ctx.roundRect(W * 0.5 - 52, H * 0.4, 104, 78, 14);
    ctx.fill();
    ctx.fillStyle = '#474c57';
    ctx.beginPath();
    ctx.arc(W * 0.5, H * 0.47, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(W * 0.5 - 5, H * 0.48, 10, 22);

    // Muted LOCKED / ??? label
    ctx.fillStyle = '#d3d7e0';
    ctx.textAlign = 'center';
    ctx.font = '900 38px system-ui, sans-serif';
    ctx.fillText(locale === 'ru' ? 'ЗАКРЫТО' : 'LOCKED', W * 0.5, H * 0.76);
    ctx.fillStyle = '#aeb4c2';
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.fillText('???', W * 0.5, H * 0.85);
  } else {
    // Rich unlocked genre cover art
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, disc.accentHex);
    bg.addColorStop(1, disc.accentDarkHex);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Radial highlight halo
    const halo = ctx.createRadialGradient(W * 0.5, H * 0.44, 20, W * 0.5, H * 0.44, 220);
    halo.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
    halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, H);

    // Rich sunburst sky rays behind cover illustration
    ctx.save();
    ctx.translate(W * 0.52, H * 0.44);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    for (let i = 0; i < 12; i++) {
      const a0 = (i / 12) * Math.PI * 2;
      const a1 = a0 + Math.PI / 12;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, W * 0.9, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Small helper to draw an adorable retro cat head with ears, whiskers & happy eyes
    const drawCoverCat = (cx: number, cy: number, r: number, fur: string, cheek = '#ff99bb') => {
      ctx.save();
      ctx.translate(cx, cy);
      // Ears
      for (const s of [-1, 1] as const) {
        ctx.fillStyle = fur;
        ctx.strokeStyle = '#3b2416';
        ctx.lineWidth = Math.max(4, r * 0.14);
        ctx.beginPath();
        ctx.moveTo(s * r * 0.28, -r * 0.65);
        ctx.lineTo(s * r * 0.88, -r * 1.15);
        ctx.lineTo(s * r * 0.92, -r * 0.28);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = cheek;
        ctx.beginPath();
        ctx.moveTo(s * r * 0.42, -r * 0.62);
        ctx.lineTo(s * r * 0.76, -r * 0.95);
        ctx.lineTo(s * r * 0.76, -r * 0.36);
        ctx.closePath();
        ctx.fill();
      }
      // Head
      ctx.fillStyle = fur;
      ctx.strokeStyle = '#3b2416';
      ctx.lineWidth = Math.max(4, r * 0.14);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.05, r * 0.92, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Cream muzzle
      ctx.fillStyle = '#fff5e6';
      ctx.beginPath();
      ctx.ellipse(0, r * 0.26, r * 0.56, r * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
      // Shiny eyes
      ctx.fillStyle = '#2d1c12';
      for (const s of [-1, 1] as const) {
        ctx.beginPath();
        ctx.arc(s * r * 0.36, -r * 0.06, r * 0.16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(s * r * 0.32, -r * 0.12, r * 0.065, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2d1c12';
      }
      // Rosy cheeks + pink nose + smile
      ctx.fillStyle = 'rgba(255, 110, 155, 0.55)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.58, r * 0.18, r * 0.17, r * 0.1, 0, 0, Math.PI * 2);
      ctx.ellipse(r * 0.58, r * 0.18, r * 0.17, r * 0.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff6d94';
      ctx.beginPath();
      ctx.arc(0, r * 0.16, r * 0.09, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3b2416';
      ctx.lineWidth = Math.max(2.5, r * 0.06);
      ctx.beginPath();
      ctx.arc(-r * 0.1, r * 0.26, r * 0.11, 0.1, Math.PI * 0.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(r * 0.1, r * 0.26, r * 0.11, Math.PI * 0.15, Math.PI - 0.1);
      ctx.stroke();
      ctx.restore();
    };

    const drawSparkle = (sx: number, sy: number, sr: number, col = '#ffffff') => {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, -sr);
      ctx.quadraticCurveTo(sr * 0.18, -sr * 0.18, sr, 0);
      ctx.quadraticCurveTo(sr * 0.18, sr * 0.18, 0, sr);
      ctx.quadraticCurveTo(-sr * 0.18, sr * 0.18, -sr, 0);
      ctx.quadraticCurveTo(-sr * 0.18, -sr * 0.18, 0, -sr);
      ctx.fill();
      ctx.restore();
    };

    // Genre-specific rich illustrated cover art
    ctx.save();
    ctx.translate(W * 0.53, H * 0.45);
    switch (disc.genre) {
      case 'runner': {
        // Fluffy clouds + rolling sunlit green hills + wooden ground track
        ctx.fillStyle = 'rgba(255,255,255,0.82)';
        for (const [cx, cy, cr] of [[-110, -108, 28], [-78, -114, 34], [92, -96, 30], [126, -90, 24]] as const) {
          ctx.beginPath();
          ctx.arc(cx, cy, cr, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#60d69b';
        ctx.beginPath();
        ctx.ellipse(-70, 96, 155, 76, 0, 0, Math.PI * 2);
        ctx.ellipse(90, 108, 150, 72, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d49557';
        ctx.fillRect(-220, 82, 440, 110);
        // Giant wound pink yarn ball with trailing thread
        ctx.strokeStyle = '#ff6aa8';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(45, 74);
        ctx.quadraticCurveTo(-18, 108, -120, 84);
        ctx.stroke();
        ctx.fillStyle = '#ff5ca1';
        ctx.strokeStyle = '#5c1232';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(76, 38, 56, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(76, 38, 36, -0.8, 2.2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(76, 38, 20, 1.0, 4.0);
        ctx.stroke();
        // Flying golden fish above + leaping ginger cat hero
        ctx.fillStyle = '#ffd238';
        ctx.strokeStyle = '#703d00';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.ellipse(18, -68, 28, 15, -0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        drawCoverCat(-62, -4, 56, '#ffb04f');
        drawSparkle(-142, -56, 18, '#fff7b2');
        drawSparkle(128, -42, 22, '#ffffff');
        break;
      }
      case 'catcher': {
        // Sky clouds + splashing ripples + leaping glossy salmon & golden fish + cat
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath();
        ctx.ellipse(0, 96, 156, 38, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.ellipse(0, 96, 184, 48, 0, 0, Math.PI * 2);
        ctx.stroke();
        // Golden fish leaping
        ctx.save();
        ctx.translate(-52, -34);
        ctx.rotate(-0.42);
        ctx.fillStyle = '#ffd238';
        ctx.strokeStyle = '#5a2d12';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.ellipse(0, 0, 62, 34, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-54, 0);
        ctx.lineTo(-96, -28);
        ctx.lineTo(-88, 28);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        drawCoverCat(64, 18, 52, '#a8b8c9');
        drawSparkle(108, -74, 20, '#fff7b2');
        drawSparkle(-116, -82, 16, '#ffffff');
        break;
      }
      case 'reflex': {
        // Pastel quilted cushion + blazing red laser dot + sparkling butterfly
        ctx.fillStyle = '#fff0f6';
        ctx.strokeStyle = '#ff6aa8';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.ellipse(0, 52, 128, 52, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        for (const [r, col] of [[92, 'rgba(255,40,80,0.22)'], [58, 'rgba(255,40,80,0.45)'], [28, '#ff123b']] as const) {
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(-18, -6, r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-26, -14, 9, 0, Math.PI * 2);
        ctx.fill();
        // Butterfly
        ctx.fillStyle = '#4ee8d4';
        ctx.strokeStyle = '#1b5066';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.ellipse(76, -54, 34, 24, -0.4, 0, Math.PI * 2);
        ctx.ellipse(112, -40, 26, 20, 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        drawSparkle(-108, -76, 20, '#ffe875');
        break;
      }
      case 'memory': {
        for (const [ox, oy, rot, col] of [[-58, -10, -0.18, '#fff4df'], [56, 12, 0.16, '#ffd4e8']] as const) {
          ctx.save();
          ctx.translate(ox, oy);
          ctx.rotate(rot);
          ctx.fillStyle = col;
          ctx.strokeStyle = '#1e6e50';
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.roundRect(-64, -84, 128, 168, 22);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#27d493';
          ctx.beginPath();
          ctx.arc(0, 16, 24, 0, Math.PI * 2);
          ctx.fill();
          for (const [px, py] of [[-24, -18], [0, -28], [24, -18]] as const) {
            ctx.beginPath();
            ctx.arc(px, py, 11, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
        drawSparkle(0, -106, 22, '#fff5a8');
        drawSparkle(122, -74, 18, '#ffffff');
        break;
      }
      case 'stacker': {
        ctx.fillStyle = '#fff5c2';
        ctx.beginPath();
        ctx.arc(98, -88, 36, 0, Math.PI * 2);
        ctx.fill();
        const slabCols = ['#c4834b', '#ff7eb3', '#ffd15c', '#5ce1a8'];
        slabCols.forEach((sc, idx) => {
          const sw = 210 - idx * 28;
          const sy = 74 - idx * 38;
          ctx.fillStyle = sc;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.roundRect(-sw * 0.5, sy, sw, 32, 13);
          ctx.fill();
          ctx.stroke();
        });
        drawCoverCat(0, -80, 42, '#ffb864');
        drawSparkle(-118, -78, 18, '#fff5b0');
        break;
      }
      case 'breaker': {
        const bCols = ['#ff6da6', '#ffbe26', '#3ee0a2', '#52b6ff'];
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 4; c++) {
            ctx.fillStyle = bCols[(r + c) % bCols.length];
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.roundRect(-130 + c * 66, -110 + r * 30, 58, 22, 8);
            ctx.fill();
            ctx.stroke();
          }
        }
        // Glowing yarn ball with comet trail
        ctx.strokeStyle = 'rgba(255, 224, 110, 0.55)';
        ctx.lineWidth = 18;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(26, 22);
        ctx.lineTo(-42, -14);
        ctx.stroke();
        ctx.fillStyle = '#ffd24a';
        ctx.strokeStyle = '#854d00';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(32, 26, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        drawCoverCat(0, 62, 34, '#ffb04f');
        ctx.fillStyle = '#fff5e4';
        ctx.strokeStyle = '#ff6aa8';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.roundRect(-78, 76, 156, 24, 12);
        ctx.fill();
        ctx.stroke();
        drawSparkle(120, 0, 18, '#fff7b2');
        break;
      }
    }
    ctx.restore();

    // Diagonal glossy jewel-case cellophane glare reflection!
    ctx.save();
    const glare = ctx.createLinearGradient(0, 0, W * 0.72, H * 0.72);
    glare.addColorStop(0.0, 'rgba(255,255,255,0.28)');
    glare.addColorStop(0.28, 'rgba(255,255,255,0.06)');
    glare.addColorStop(0.42, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = glare;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    // PS1-style black spine stripe on left edge
    ctx.fillStyle = '#1b1d26';
    ctx.fillRect(0, 0, 54, H);
    ctx.fillStyle = '#ffffff';
    ctx.save();
    ctx.translate(34, H * 0.5);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.fillText('MEOWSTATION 1', 0, 0);
    ctx.restore();

    // Top DISC 01..06 pill badge
    ctx.fillStyle = 'rgba(20, 24, 38, 0.85)';
    ctx.beginPath();
    ctx.roundRect(76, 32, 168, 46, 23);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '900 24px system-ui, sans-serif';
    ctx.fillText(getDiscLabel(disc, locale), 160, 63);

    // Rarity badge top-right
    const rarColor = RARITY_BORDER_HEX[disc.rarity];
    ctx.fillStyle = rarColor;
    ctx.beginPath();
    ctx.roundRect(W - 142, 32, 110, 46, 23);
    ctx.fill();
    ctx.fillStyle = '#1b1d26';
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.fillText(disc.rarity.toUpperCase(), W - 87, 63);

    // Bottom title banner
    ctx.fillStyle = 'rgba(18, 22, 34, 0.82)';
    ctx.beginPath();
    ctx.roundRect(72, H - 118, W - 94, 88, 20);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '900 34px system-ui, sans-serif';
    ctx.fillText(getDiscTitle(disc, locale), (72 + W - 22) * 0.5, H - 62, W - 122);

    // Rarity accent border around cover
    ctx.strokeStyle = rarColor;
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, W - 14, H - 14);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class DiscCarousel3D implements SecondaryStageController {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly lightRig: CozyLightRig;
  private readonly carouselRoot = new THREE.Group();

  private readonly sharedBoxGeo = new THREE.BoxGeometry(1.04, 1.16, 0.14);
  private readonly sharedFrontGeo = new THREE.PlaneGeometry(0.98, 1.1);
  private readonly sharedSpineGeo = new THREE.BoxGeometry(0.06, 1.16, 0.145);
  private readonly sharedDiscPeekGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.018, 28);
  private readonly sharedLockBodyGeo = new THREE.BoxGeometry(0.24, 0.2, 0.05);
  private readonly sharedLockShackleGeo = new THREE.TorusGeometry(0.085, 0.024, 8, 18, Math.PI);

  private readonly spineMat: THREE.MeshStandardMaterial;
  private readonly discPeekMat: THREE.MeshStandardMaterial;
  private readonly lockMetalMat: THREE.MeshStandardMaterial;

  private entries: BoxEntry[] = [];
  private discs: readonly GameDiscDefinition[] = GAME_DISC_CATALOG;
  private ownedDiscs: Record<string, OwnedGameDisc> = {};
  private locale: Locale = 'en';
  private selectedIndex = 0;

  private stageRef: SharedSecondaryStage3D | null = null;
  private width = 0;
  private height = 0;
  private disposed = false;
  private unbindPointerFn: (() => void) | null = null;

  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#1d243b');

    this.camera = new THREE.PerspectiveCamera(36, 16 / 10, 0.1, 25);
    this.camera.position.set(0, 0.36, 4.15);
    this.camera.lookAt(0, 0.02, 0);

    this.lightRig = createCozyLightRig(this.scene, {
      keyColor: '#fff4e2',
      keyIntensity: 2.0,
      keyPosition: [2.8, 4.6, 5.0],
      hemiSkyColor: '#bfd9ff',
      hemiGroundColor: '#2d2440',
      hemiIntensity: 0.72,
      rimColor: '#ff96d0',
      rimIntensity: 0.7,
      rimPosition: [-3.2, 2.5, -2.8],
      environmentIntensity: 0.45,
      castShadow: false,
    });

    this.carouselRoot.name = 'disc-carousel-root';
    this.scene.add(this.carouselRoot);

    this.spineMat = createCozyClayMaterial({ color: '#1b1d26', roughness: 0.4 });
    this.discPeekMat = createCozyMetalMaterial({
      color: '#cfdcf5',
      roughness: 0.18,
      metalness: 0.85,
    });
    this.lockMetalMat = createCozyMetalMaterial({
      color: '#9ba2b0',
      roughness: 0.42,
      metalness: 0.62,
    });

    this.rebuildBoxes();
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
    this.applyImmediateTargets();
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
    this.camera.fov = aspect < 1.3 ? 42 : 35;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  public onContextRestored(
    _renderer: THREE.WebGLRenderer,
    envTexture: THREE.Texture,
  ): void {
    this.scene.environment = envTexture;
  }

  public setItems(
    discs: readonly GameDiscDefinition[],
    ownedDiscs: Record<string, OwnedGameDisc>,
    locale: Locale,
  ): void {
    if (this.disposed) return;
    this.discs = discs.length > 0 ? discs : GAME_DISC_CATALOG;
    this.ownedDiscs = ownedDiscs ?? {};
    this.locale = locale;
    this.selectedIndex = Math.max(
      0,
      Math.min(this.discs.length - 1, this.selectedIndex),
    );
    this.rebuildBoxes();
    this.applyImmediateTargets();
    this.stageRef?.renderFrame();
  }

  public selectIndex(idx: number): void {
    if (this.entries.length === 0) return;
    const n = this.entries.length;
    this.selectedIndex = ((Math.trunc(idx) % n) + n) % n;
    this.stageRef?.renderFrame();
  }

  public stepIndex(delta: number): number {
    this.selectIndex(this.selectedIndex + delta);
    return this.selectedIndex;
  }

  public getSelectedIndex(): number {
    return this.selectedIndex;
  }

  public getSelectedDisc(): GameDiscDefinition | null {
    return this.entries[this.selectedIndex]?.disc ?? null;
  }

  private clearBoxes(): void {
    for (const entry of this.entries) {
      entry.root.removeFromParent();
      entry.coverMat.dispose();
      entry.caseMat.dispose();
      entry.coverTex?.dispose();
    }
    this.entries = [];
  }

  private rebuildBoxes(): void {
    this.clearBoxes();

    for (let i = 0; i < this.discs.length; i++) {
      const disc = this.discs[i];
      const owned = Boolean(this.ownedDiscs[disc.id]);

      const root = new THREE.Group();
      root.name = `game-box-${disc.id}`;

      const caseMat = createCozyClayMaterial({
        color: owned ? disc.accentDarkHex : '#646975',
        roughness: owned ? 0.36 : 0.82,
        metalness: owned ? 0.08 : 0.02,
      });

      const boxMesh = new THREE.Mesh(this.sharedBoxGeo, caseMat);
      boxMesh.name = `game-box-case-${disc.id}`;
      root.add(boxMesh);

      const spineMesh = new THREE.Mesh(
        this.sharedSpineGeo,
        owned ? this.spineMat : caseMat,
      );
      spineMesh.position.set(-0.5, 0, 0);
      root.add(spineMesh);

      const coverTex = createCoverCanvasTexture(disc, owned, this.locale);
      const coverMat = createCozyClayMaterial({
        color: owned ? (coverTex ? '#ffffff' : disc.accentHex) : '#7b808c',
        roughness: owned ? 0.34 : 0.85,
        map: coverTex,
      });
      const frontCover = new THREE.Mesh(this.sharedFrontGeo, coverMat);
      frontCover.name = `game-box-cover-${disc.id}`;
      frontCover.position.set(0.015, 0, 0.072);
      root.add(frontCover);

      let discPeekMesh: THREE.Mesh | null = null;
      let padlockGroup: THREE.Group | null = null;

      if (owned) {
        discPeekMesh = new THREE.Mesh(this.sharedDiscPeekGeo, this.discPeekMat);
        discPeekMesh.name = `game-box-disc-peek-${disc.id}`;
        discPeekMesh.rotation.x = Math.PI / 2;
        discPeekMesh.position.set(0.24, 0, 0.0);
        root.add(discPeekMesh);
      } else {
        padlockGroup = new THREE.Group();
        padlockGroup.name = `game-box-padlock-${disc.id}`;
        padlockGroup.position.set(0, -0.02, 0.095);

        const body = new THREE.Mesh(this.sharedLockBodyGeo, this.lockMetalMat);
        const shackle = new THREE.Mesh(this.sharedLockShackleGeo, this.lockMetalMat);
        shackle.position.y = 0.09;
        padlockGroup.add(body, shackle);
        root.add(padlockGroup);
      }

      this.carouselRoot.add(root);
      this.entries.push({
        disc,
        owned,
        root,
        boxMesh,
        coverMat,
        caseMat,
        coverTex,
        padlockGroup,
        discPeekMesh,
        curPos: new THREE.Vector3(),
        curRotY: 0,
        curScale: 1,
      });
    }
  }

  private getTargetPose(index: number): {
    pos: THREE.Vector3;
    rotY: number;
    scale: number;
  } {
    const n = this.entries.length;
    if (n === 0) {
      return { pos: new THREE.Vector3(), rotY: 0, scale: 1 };
    }
    let rel = index - this.selectedIndex;
    if (rel > n / 2) rel -= n;
    if (rel < -n / 2) rel += n;

    const isCenter = rel === 0;
    const x = rel * 1.16;
    const z = isCenter ? 0.72 : -Math.abs(rel) * 0.42;
    const y = isCenter ? 0.05 : -Math.abs(rel) * 0.04;
    const rotY = isCenter ? 0 : -Math.sign(rel) * Math.min(0.58, Math.abs(rel) * 0.28);
    const scale = isCenter ? CENTER_SCALE : Math.max(0.68, SIDE_SCALE - (Math.abs(rel) - 1) * 0.08);
    return { pos: new THREE.Vector3(x, y, z), rotY, scale };
  }

  private applyImmediateTargets(): void {
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      const target = this.getTargetPose(i);
      e.curPos.copy(target.pos);
      e.curRotY = target.rotY;
      e.curScale = target.scale;
      e.root.position.copy(target.pos);
      e.root.rotation.set(0, target.rotY, 0);
      e.root.scale.setScalar(target.scale);
    }
  }

  public onUpdate(dtSec: number, elapsedSec: number): void {
    if (this.disposed) return;
    const alpha = 1 - Math.exp(-Math.min(0.1, dtSec) * 18);

    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      const target = this.getTargetPose(i);
      const isCenter = i === this.selectedIndex;
      const hoverBob = isCenter ? Math.sin(elapsedSec * 2.4) * 0.032 : 0;
      const swayY = isCenter ? Math.sin(elapsedSec * 1.35) * 0.09 : 0;

      e.curPos.lerp(target.pos, alpha);
      e.curRotY += (target.rotY + swayY - e.curRotY) * alpha;
      e.curScale += (target.scale - e.curScale) * alpha;

      e.root.position.set(e.curPos.x, e.curPos.y + hoverBob, e.curPos.z);
      e.root.rotation.set(0, e.curRotY, 0);
      e.root.scale.setScalar(e.curScale);
    }
  }

  public bindPointerEvents(
    hostEl: HTMLElement,
    onSelectChange?: (idx: number, disc: GameDiscDefinition) => void,
    onActivateCenter?: (disc: GameDiscDefinition) => void,
  ): () => void {
    this.unbindPointerFn?.();
    hostEl.style.touchAction = 'none';

    let pointerDownId: number | null = null;
    let startX = 0;
    let swiped = false;

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pointerDownId = e.pointerId;
      startX = e.clientX;
      swiped = false;
    };

    const onMove = (e: PointerEvent) => {
      if (pointerDownId !== e.pointerId || swiped) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) >= 28) {
        swiped = true;
        this.stepIndex(dx < 0 ? 1 : -1);
        const disc = this.getSelectedDisc();
        if (disc) onSelectChange?.(this.selectedIndex, disc);
      }
    };

    const onUp = (e: PointerEvent) => {
      if (pointerDownId !== e.pointerId) return;
      pointerDownId = null;
      if (swiped) return;

      const rect = hostEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const relX = (e.clientX - rect.left) / rect.width;
      if (relX < 0.3) {
        this.stepIndex(-1);
        const disc = this.getSelectedDisc();
        if (disc) onSelectChange?.(this.selectedIndex, disc);
      } else if (relX > 0.7) {
        this.stepIndex(1);
        const disc = this.getSelectedDisc();
        if (disc) onSelectChange?.(this.selectedIndex, disc);
      } else {
        const disc = this.getSelectedDisc();
        if (disc) onActivateCenter?.(disc);
      }
    };

    hostEl.addEventListener('pointerdown', onDown);
    hostEl.addEventListener('pointermove', onMove);
    hostEl.addEventListener('pointerup', onUp);
    hostEl.addEventListener('pointercancel', onUp);

    const unbind = () => {
      hostEl.removeEventListener('pointerdown', onDown);
      hostEl.removeEventListener('pointermove', onMove);
      hostEl.removeEventListener('pointerup', onUp);
      hostEl.removeEventListener('pointercancel', onUp);
      if (this.unbindPointerFn === unbind) {
        this.unbindPointerFn = null;
      }
    };
    this.unbindPointerFn = unbind;
    return unbind;
  }

  public getMetrics(): DiscCarouselMetrics {
    let meshCount = 0;
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) meshCount += 1;
    });
    const stageMetrics = this.stageRef?.getMetrics();
    const selected = this.entries[this.selectedIndex];
    return {
      width: stageMetrics?.width ?? this.width,
      height: stageMetrics?.height ?? this.height,
      drawCalls: stageMetrics?.drawCalls ?? 0,
      triangles: stageMetrics?.triangles ?? 0,
      meshCount,
      itemCount: this.entries.length,
      selectedIndex: this.selectedIndex,
      selectedDiscId: selected?.disc.id ?? null,
      centerBoxScale: selected ? selected.curScale : CENTER_SCALE,
      unlockedCount: this.entries.filter((e) => e.owned).length,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unbindPointerFn?.();
    this.unbindPointerFn = null;
    this.clearBoxes();
    this.sharedBoxGeo.dispose();
    this.sharedFrontGeo.dispose();
    this.sharedSpineGeo.dispose();
    this.sharedDiscPeekGeo.dispose();
    this.sharedLockBodyGeo.dispose();
    this.sharedLockShackleGeo.dispose();
    this.spineMat.dispose();
    this.discPeekMat.dispose();
    this.lockMetalMat.dispose();
    this.lightRig.dispose();
    this.stageRef = null;
  }
}
