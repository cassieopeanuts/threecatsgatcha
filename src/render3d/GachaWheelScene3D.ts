import * as THREE from 'three';
import { hasReady3DModel } from '../assets/modelRegistry.ts';
import {
  type AnimatedActor3D,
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
import { gyroTilt } from './gyroTilt.ts';
import { createWoodPlankTexture } from './roomTextures.ts';
import type {
  SecondaryStageController,
  SharedSecondaryStage3D,
} from './stageManager.ts';

interface CheerCat {
  actor: AnimatedActor3D;
  baseY: number;
  phase: number;
  jumpSpring: SpringValue;
  excitedTimer: number;
}

interface MarqueeBulb {
  mat: THREE.MeshStandardMaterial;
  phase: number;
}

/**
 * Full-3D Carnival Fortune Wheel stage (`gacha_wheel` mode on `SharedSecondaryStage3D`).
 * Wraps the live `RouletteWheel` CanvasTexture onto a chunky carved-wood & brass 3D drum
 * mounted on an A-frame stand over a floating toybox island with blinking marquee bulbs,
 * physical ticking golden flapper pointer, drifting clouds, cheering cats & gyro tilt.
 */
export class GachaWheelScene3D implements SecondaryStageController {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly baseCamPos = new THREE.Vector3(0, 2.05, 7.65);
  private readonly lookAtTarget = new THREE.Vector3(0, 1.56, 0);
  private readonly lightRig: CozyLightRig;

  private readonly wheelGroup = new THREE.Group();
  private readonly flapperPivot = new THREE.Group();
  private readonly flapperSpring = new SpringValue(0, 420, 14);
  private readonly marqueeBulbs: MarqueeBulb[] = [];
  private readonly cheerCats: CheerCat[] = [];
  private readonly resources: Array<THREE.BufferGeometry | THREE.Material | THREE.Texture> = [];

  private faceTexture: THREE.CanvasTexture | null = null;
  private sourceCanvas: HTMLCanvasElement | null = null;
  private faceMat: THREE.MeshStandardMaterial | null = null;
  private isSpinningFlag = false;
  private lastTextureSyncMs = 0;
  private disposed = false;

  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#7ec8f2');

    this.camera = new THREE.PerspectiveCamera(36, 390 / 420, 0.1, 40);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.lookAtTarget);

    this.lightRig = createCozyLightRig(this.scene, {
      keyColor: '#fff4d8',
      keyIntensity: 2.25,
      keyPosition: [4.8, 7.6, 5.8],
      hemiSkyColor: '#d0ebff',
      hemiGroundColor: '#7a4d2c',
      hemiIntensity: 0.78,
      rimColor: '#ffc2e2',
      rimIntensity: 0.65,
      rimPosition: [-4.5, 4.0, -3.5],
      environmentIntensity: 0.38,
      castShadow: true,
    });

    this.buildStage();
    this.spawnCheerCats();
  }

  private buildStage(): void {
    const woodTex = createWoodPlankTexture('#cf9257', '#824c27', '#542d14');
    const woodTop = createCozyWoodMaterial({ color: '#ffffff', roughness: 0.38 });
    woodTop.map = woodTex;
    const woodTrim = createCozyWoodMaterial({ color: '#7d4624', roughness: 0.44 });
    const walnutDark = createCozyWoodMaterial({ color: '#4d2914', roughness: 0.54 });
    const goldMat = createCozyMetalMaterial({ color: '#f5c542', roughness: 0.2, metalness: 0.8 });
    const crimsonMat = createCozyClayMaterial({ color: '#f04278', roughness: 0.32 });
    const cloudMat = createCozyClayMaterial({
      color: '#ffffff',
      roughness: 0.92,
      emissive: '#e8f5ff',
      emissiveIntensity: 0.22,
    });

    // Floating oak & brass island platform
    const islandTopGeo = new THREE.CylinderGeometry(2.65, 2.55, 0.24, 32);
    const islandTop = new THREE.Mesh(islandTopGeo, woodTop);
    islandTop.position.set(0, -0.12, 0);
    islandTop.receiveShadow = true;
    islandTop.castShadow = true;

    const islandBodyGeo = new THREE.CylinderGeometry(2.55, 2.05, 0.52, 32);
    const islandBody = new THREE.Mesh(islandBodyGeo, woodTrim);
    islandBody.position.set(0, -0.5, 0);

    const brassRimGeo = new THREE.TorusGeometry(2.62, 0.055, 10, 44);
    const brassRim = new THREE.Mesh(brassRimGeo, goldMat);
    brassRim.rotation.x = Math.PI / 2;
    brassRim.position.set(0, -0.02, 0);

    this.scene.add(islandTop, islandBody, brassRim);

    // Drifting clouds behind the wheel
    const cloudGeo = new THREE.SphereGeometry(0.46, 12, 10);
    const addCloud = (cx: number, cy: number, cz: number, s: number) => {
      const g = new THREE.Group();
      const c1 = new THREE.Mesh(cloudGeo, cloudMat);
      const c2 = new THREE.Mesh(cloudGeo, cloudMat);
      c2.scale.setScalar(0.72);
      c2.position.set(0.44, -0.08, 0.02);
      const c3 = new THREE.Mesh(cloudGeo, cloudMat);
      c3.scale.setScalar(0.65);
      c3.position.set(-0.4, -0.1, -0.04);
      g.add(c1, c2, c3);
      g.scale.set(s * 1.3, s * 0.72, s * 0.75);
      g.position.set(cx, cy, cz);
      this.scene.add(g);
    };
    addCloud(-2.9, 2.75, -3.5, 0.95);
    addCloud(2.85, 2.15, -4.0, 0.85);
    addCloud(0.2, 3.65, -4.8, 0.72);

    // Carved wooden A-frame stand holding the 3D fortune wheel upright
    const legGeo = new THREE.BoxGeometry(0.24, 2.15, 0.28);
    for (const s of [-1, 1] as const) {
      const leg = new THREE.Mesh(legGeo, walnutDark);
      leg.position.set(s * 0.68, 0.92, -0.45);
      leg.rotation.z = s * 0.34;
      leg.castShadow = true;
      leg.receiveShadow = true;
      this.scene.add(leg);
    }
    const baseBarGeo = new THREE.BoxGeometry(2.15, 0.16, 0.66);
    const baseBar = new THREE.Mesh(baseBarGeo, woodTrim);
    baseBar.position.set(0, 0.08, -0.42);
    baseBar.receiveShadow = true;
    baseBar.castShadow = true;
    const axleGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.85, 16);
    axleGeo.rotateX(Math.PI / 2);
    const axle = new THREE.Mesh(axleGeo, goldMat);
    axle.position.set(0, 1.72, -0.2);
    this.scene.add(baseBar, axle);

    // Chunky 3D Wheel Drum centered at (0, 1.72, 0.05)
    this.wheelGroup.position.set(0, 1.72, 0.05);
    this.scene.add(this.wheelGroup);

    const wheelRadius = 1.48;
    const drumGeo = new THREE.CylinderGeometry(wheelRadius + 0.08, wheelRadius + 0.08, 0.28, 40);
    drumGeo.rotateX(Math.PI / 2);
    const drum = new THREE.Mesh(drumGeo, woodTrim);
    drum.castShadow = true;
    drum.receiveShadow = true;

    const rimGeo = new THREE.TorusGeometry(wheelRadius + 0.06, 0.085, 12, 48);
    const rimFront = new THREE.Mesh(rimGeo, goldMat);
    rimFront.position.z = 0.13;
    const rimBack = new THREE.Mesh(rimGeo, goldMat);
    rimBack.position.z = -0.13;

    // Live CanvasTexture front face
    const faceGeo = new THREE.CircleGeometry(wheelRadius - 0.01, 48);
    this.faceMat = createCozyClayMaterial({
      color: '#ffffff',
      roughness: 0.28,
      metalness: 0.04,
      emissive: '#ffffff',
      emissiveIntensity: 0.08,
    });
    const faceMesh = new THREE.Mesh(faceGeo, this.faceMat);
    faceMesh.position.z = 0.15;

    // Raised 3D golden/crimson center star boss hub
    const hubRimGeo = new THREE.CylinderGeometry(0.28, 0.31, 0.12, 24);
    hubRimGeo.rotateX(Math.PI / 2);
    const hubRim = new THREE.Mesh(hubRimGeo, goldMat);
    hubRim.position.z = 0.2;
    const hubCapGeo = new THREE.CylinderGeometry(0.21, 0.24, 0.09, 24);
    hubCapGeo.rotateX(Math.PI / 2);
    const hubCap = new THREE.Mesh(hubCapGeo, crimsonMat);
    hubCap.position.z = 0.26;
    const hubStarGeo = new THREE.OctahedronGeometry(0.11, 0);
    const hubStar = new THREE.Mesh(hubStarGeo, goldMat);
    hubStar.scale.set(1, 1, 0.45);
    hubStar.position.z = 0.31;

    // 12 blinking carnival fairy marquee bulbs around the brass bezel
    const bulbGeo = new THREE.SphereGeometry(0.062, 10, 8);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const bulbMat = createCozyClayMaterial({
        color: i % 2 === 0 ? '#fff5b0' : '#ffbad6',
        emissive: i % 2 === 0 ? '#ffbb26' : '#ff4d94',
        emissiveIntensity: 1.0,
        roughness: 0.18,
      });
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(
        Math.cos(a) * (wheelRadius + 0.06),
        Math.sin(a) * (wheelRadius + 0.06),
        0.21,
      );
      this.wheelGroup.add(bulb);
      this.marqueeBulbs.push({ mat: bulbMat, phase: i * 0.52 });
      this.resources.push(bulbMat);
    }

    this.wheelGroup.add(drum, rimFront, rimBack, faceMesh, hubRim, hubCap, hubStar);

    // Physical 3D Golden Flapper Pointer at top center (ticks dynamically!)
    this.flapperPivot.position.set(0, 1.72 + wheelRadius + 0.14, 0.27);
    const bracketGeo = new THREE.BoxGeometry(0.32, 0.18, 0.16);
    const bracket = new THREE.Mesh(bracketGeo, walnutDark);
    bracket.position.set(0, 0.06, -0.06);
    const pointerGeo = new THREE.ConeGeometry(0.15, 0.44, 4);
    pointerGeo.rotateX(Math.PI);
    pointerGeo.scale(1, 1, 0.45);
    const pointer = new THREE.Mesh(pointerGeo, goldMat);
    pointer.position.set(0, -0.18, 0);
    pointer.rotation.y = Math.PI / 4;
    const tipPinGeo = new THREE.SphereGeometry(0.08, 10, 8);
    const tipPin = new THREE.Mesh(tipPinGeo, crimsonMat);
    tipPin.position.set(0, 0.02, 0.05);
    this.flapperPivot.add(bracket, pointer, tipPin);
    this.scene.add(this.flapperPivot);

    this.resources.push(
      woodTex, woodTop, woodTrim, walnutDark, goldMat, crimsonMat, cloudMat,
      islandTopGeo, islandBodyGeo, brassRimGeo, cloudGeo, legGeo, baseBarGeo,
      axleGeo, drumGeo, rimGeo, faceGeo, this.faceMat, hubRimGeo, hubCapGeo,
      hubStarGeo, bulbGeo, bracketGeo, pointerGeo, tipPinGeo,
    );
  }

  private spawnCheerCats(): void {
    const specs = [
      { id: 'cat_tabby', x: -1.78, z: 0.72, yaw: 0.52, scale: 0.76, phase: 0.0 },
      { id: 'cat_berry', x: 1.78, z: 0.68, yaw: -0.52, scale: 0.74, phase: 1.4 },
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
        actor.root.rotation.y = sp.yaw;
        actor.playClip('idle', 0.15, false);
        this.scene.add(actor.root);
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

  public bindSourceCanvas(canvas: HTMLCanvasElement): void {
    if (this.sourceCanvas === canvas && this.faceTexture) return;
    this.faceTexture?.dispose();
    this.sourceCanvas = canvas;
    this.faceTexture = new THREE.CanvasTexture(canvas);
    this.faceTexture.colorSpace = THREE.SRGBColorSpace;
    this.faceTexture.needsUpdate = true;
    if (this.faceMat) {
      this.faceMat.map = this.faceTexture;
      this.faceMat.needsUpdate = true;
    }
  }

  public triggerTick(): void {
    this.flapperSpring.position = 0.42;
    this.flapperSpring.velocity = 2.6;
  }

  public setSpinning(spinning: boolean): void {
    if (spinning && !this.isSpinningFlag) {
      for (const c of this.cheerCats) {
        c.jumpSpring.position = 0.22;
        c.jumpSpring.velocity = 1.4;
        c.excitedTimer = 2.4;
        c.actor.playClip('happy', 0.12, false);
      }
    }
    this.isSpinningFlag = spinning;
  }

  public markTextureDirty(): void {
    if (this.faceTexture) {
      this.faceTexture.needsUpdate = true;
    }
  }

  public getScene(): THREE.Scene {
    return this.scene;
  }

  public getCamera(): THREE.Camera {
    return this.camera;
  }

  public onAttach(hostEl: HTMLElement, _stage: SharedSecondaryStage3D): void {
    const rect = hostEl.getBoundingClientRect();
    const w = Math.floor(rect.width || hostEl.clientWidth || 0);
    const h = Math.floor(rect.height || hostEl.clientHeight || 0);
    if (w > 0 && h > 0) {
      this.onResize(w, h, Math.min(window.devicePixelRatio || 1, 2));
    }
    this.markTextureDirty();
  }

  public onDetach(): void {
    // Nothing held per-attach
  }

  public onResize(width: number, height: number, _dpr: number): void {
    if (width <= 0 || height <= 0 || this.disposed) return;
    this.camera.aspect = width / height;
    this.camera.fov = width / height < 1.0 ? 44 : 38;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  public onContextRestored(
    _renderer: THREE.WebGLRenderer,
    envTexture: THREE.Texture,
  ): void {
    this.scene.environment = envTexture;
    this.markTextureDirty();
  }

  public onUpdate(dtSec: number, elapsedSec: number): void {
    if (this.disposed) return;

    const tilt = gyroTilt.getTilt();
    this.camera.position.set(
      this.baseCamPos.x + tilt.x * 0.72 + Math.sin(elapsedSec * 0.42) * 0.06,
      this.baseCamPos.y + tilt.y * 0.34 + Math.cos(elapsedSec * 0.32) * 0.03,
      this.baseCamPos.z,
    );
    this.camera.lookAt(
      this.lookAtTarget.x + tilt.x * 0.14,
      this.lookAtTarget.y + tilt.y * 0.08,
      this.lookAtTarget.z,
    );

    // Gentle parallax yaw on wheel frame + lively flapper kick
    this.wheelGroup.rotation.y = tilt.x * 0.18 + Math.sin(elapsedSec * 0.65) * 0.04;
    this.flapperPivot.rotation.z = this.flapperSpring.step(dtSec);

    // Chase marquee bulbs around the brass rim (faster when spinning!)
    const bulbRate = this.isSpinningFlag ? 11.0 : 3.2;
    for (const b of this.marqueeBulbs) {
      b.mat.emissiveIntensity = 0.5 + 0.75 * Math.max(0, Math.sin(elapsedSec * bulbRate + b.phase));
    }

    // Refresh wheel canvas texture smoothly during spins & periodic idle thumbnail loads
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this.faceTexture && (this.isSpinningFlag || now - this.lastTextureSyncMs > 180)) {
      this.faceTexture.needsUpdate = true;
      this.lastTextureSyncMs = now;
    }

    for (const c of this.cheerCats) {
      const jy = Math.max(0, c.jumpSpring.step(dtSec));
      const idleHop =
        c.excitedTimer > 0
          ? Math.abs(Math.sin(elapsedSec * 9.5 + c.phase)) * 0.14
          : Math.max(0, Math.sin(elapsedSec * 2.2 + c.phase)) * 0.012;
      c.actor.root.position.y = c.baseY + jy + idleHop;
      c.actor.update(dtSec);
      if (c.excitedTimer > 0) {
        c.excitedTimer -= dtSec;
        if (c.excitedTimer <= 0) {
          c.excitedTimer = 0;
          c.actor.playClip('idle', 0.25, false);
        }
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.faceTexture?.dispose();
    for (const c of this.cheerCats) {
      c.actor.dispose();
    }
    this.cheerCats.length = 0;
    for (const r of this.resources) {
      r.dispose();
    }
    this.lightRig.dispose();
  }
}
