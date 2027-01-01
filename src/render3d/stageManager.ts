import * as THREE from 'three';
import {
  configureCozyRenderer,
  createCozyRoomEnv,
  disposeCozyRoomEnv,
} from './cozyMaterials.ts';

export type SecondaryStageMode =
  | 'gacha'
  | 'gacha_wheel'
  | 'home'
  | 'collection'
  | 'map'
  | 'battle'
  | 'arcade_carousel';

export interface SecondaryStageController {
  getScene(): THREE.Scene;
  getCamera(): THREE.Camera;
  onAttach?(hostEl: HTMLElement, stage: SharedSecondaryStage3D): void;
  onDetach?(): void;
  onResize?(width: number, height: number, dpr: number): void;
  onUpdate?(dtSec: number, elapsedSec: number): void;
  onContextRestored?(renderer: THREE.WebGLRenderer, envTexture: THREE.Texture): void;
}

export interface SecondaryStageMetrics {
  width: number;
  height: number;
  drawCalls: number;
  triangles: number;
  activeMode: SecondaryStageMode | null;
  isPaused: boolean;
  contextLost: boolean;
  hasRenderer: boolean;
}

/**
 * Tab-scoped WebGL context pool (`Context #2` alongside `BoardScene3D` as `Context #1`).
 * Lazily initializes a single `THREE.WebGLRenderer` and single `RoomEnvironment`
 * shared across Gacha, Cat Home, and Collection so the app strictly stays at
 * 2 WebGL contexts total.
 */
export class SharedSecondaryStage3D {
  private renderer: THREE.WebGLRenderer | null = null;
  private envTexture: THREE.Texture | null = null;
  private readonly controllers = new Map<SecondaryStageMode, SecondaryStageController>();

  private activeMode: SecondaryStageMode | null = null;
  private hostEl: HTMLElement | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private isPaused = true;
  private contextLost = false;
  private disposed = false;

  private rafId: number | null = null;
  private lastFrameTimeMs = 0;
  private elapsedSec = 0;
  private width = 0;
  private height = 0;
  private dpr = 1;

  private readonly onContextLostBound = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    this.stopLoop();
  };

  private readonly onContextRestoredBound = () => {
    this.contextLost = false;
    if (!this.renderer || this.disposed) return;

    disposeCozyRoomEnv(this.envTexture);
    this.envTexture = createCozyRoomEnv(this.renderer);

    for (const controller of this.controllers.values()) {
      const scene = controller.getScene();
      scene.environment = this.envTexture;
      controller.onContextRestored?.(this.renderer, this.envTexture);
    }

    this.resize();
    this.renderFrame();
    if (!this.isPaused) {
      this.startLoop();
    }
  };

  private readonly onWindowResizeBound = () => {
    this.resize();
  };

  public registerController(
    mode: SecondaryStageMode,
    controller: SecondaryStageController,
  ): void {
    this.controllers.set(mode, controller);
    if (this.envTexture) {
      const scene = controller.getScene();
      if (!scene.environment) {
        scene.environment = this.envTexture;
      }
    }
  }

  public unregisterController(mode: SecondaryStageMode): void {
    if (this.activeMode === mode) {
      this.deactivate();
    }
    this.controllers.delete(mode);
  }

  public getRenderer(): THREE.WebGLRenderer | null {
    return this.renderer;
  }

  public getEnvTexture(): THREE.Texture | null {
    return this.envTexture;
  }

  public getActiveMode(): SecondaryStageMode | null {
    return this.activeMode;
  }

  private ensureRenderer(): THREE.WebGLRenderer {
    if (this.renderer) return this.renderer;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    configureCozyRenderer(renderer);
    this.dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    renderer.setPixelRatio(this.dpr);

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.userSelect = 'none';
    canvas.dataset.stage = 'secondary-3d';

    canvas.addEventListener('webglcontextlost', this.onContextLostBound, false);
    canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound, false);

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.onWindowResizeBound);
    }

    this.envTexture = createCozyRoomEnv(renderer);
    for (const controller of this.controllers.values()) {
      const scene = controller.getScene();
      if (!scene.environment) {
        scene.environment = this.envTexture;
      }
    }

    this.renderer = renderer;
    return renderer;
  }

  /**
   * Moves the shared `renderer.domElement` into `hostEl` without recreating the
   * WebGLRenderer, resizes immediately, and synchronously draws a frame so
   * `preserveDrawingBuffer: false` never leaves a blank canvas.
   */
  public attach(hostEl: HTMLElement): void {
    if (this.disposed) return;
    const renderer = this.ensureRenderer();
    const canvas = renderer.domElement;

    if (this.hostEl !== hostEl) {
      this.disconnectResizeObserver();
      this.hostEl = hostEl;
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => {
          this.resize();
        });
        this.resizeObserver.observe(hostEl);
      }
    }

    if (canvas.parentElement !== hostEl) {
      hostEl.appendChild(canvas);
    }

    if (this.activeMode) {
      const controller = this.controllers.get(this.activeMode);
      if (controller) {
        const scene = controller.getScene();
        if (!scene.environment && this.envTexture) {
          scene.environment = this.envTexture;
        }
        controller.onAttach?.(hostEl, this);
      }
    }

    this.resize();
    this.renderFrame();
  }

  public activate(mode: SecondaryStageMode, hostEl: HTMLElement): void {
    if (this.disposed) return;

    if (this.activeMode && this.activeMode !== mode) {
      this.controllers.get(this.activeMode)?.onDetach?.();
    }

    this.activeMode = mode;
    this.isPaused = false;
    this.attach(hostEl);
    this.startLoop();
  }

  public deactivate(): void {
    if (this.activeMode) {
      this.controllers.get(this.activeMode)?.onDetach?.();
      this.activeMode = null;
    }
    this.setPaused(true);
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
    if (paused) {
      this.stopLoop();
    } else if (this.activeMode && !this.contextLost && !this.disposed) {
      this.resize();
      this.renderFrame();
      this.startLoop();
    }
  }

  public resize(): void {
    if (!this.renderer || !this.hostEl || this.disposed) return;
    const rect = this.hostEl.getBoundingClientRect();
    const w = Math.floor(rect.width || this.hostEl.clientWidth || 0);
    const h = Math.floor(rect.height || this.hostEl.clientHeight || 0);
    if (w <= 0 || h <= 0) {
      this.width = 0;
      this.height = 0;
      return;
    }

    this.dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    this.renderer.setPixelRatio(this.dpr);
    let didResize = false;
    if (this.width !== w || this.height !== h) {
      this.width = w;
      this.height = h;
      this.renderer.setSize(w, h, false);
      didResize = true;
    }

    if (this.activeMode) {
      this.controllers.get(this.activeMode)?.onResize?.(w, h, this.dpr);
    }

    if (didResize && !this.isPaused) {
      this.renderFrame();
    }
  }

  public renderFrame(): void {
    if (!this.renderer || !this.activeMode || this.contextLost || this.disposed) return;
    if (this.width <= 0 || this.height <= 0) return;

    const controller = this.controllers.get(this.activeMode);
    if (!controller) return;

    const scene = controller.getScene();
    if (!scene.environment && this.envTexture) {
      scene.environment = this.envTexture;
    }
    this.renderer.render(scene, controller.getCamera());
  }

  public stepAndRender(dtSec: number): void {
    if (!this.activeMode || this.disposed) return;
    const safeDt = Math.min(Math.max(dtSec, 0), 0.1);
    this.elapsedSec += safeDt;
    const controller = this.controllers.get(this.activeMode);
    controller?.onUpdate?.(safeDt, this.elapsedSec);
    this.renderFrame();
  }

  public getMetrics(): SecondaryStageMetrics {
    const info = this.renderer?.info.render;
    return {
      width: this.width,
      height: this.height,
      drawCalls: info?.calls ?? 0,
      triangles: info?.triangles ?? 0,
      activeMode: this.activeMode,
      isPaused: this.isPaused,
      contextLost: this.contextLost,
      hasRenderer: this.renderer !== null,
    };
  }

  private startLoop(): void {
    if (this.rafId !== null || this.isPaused || this.contextLost || this.disposed) return;
    if (typeof requestAnimationFrame === 'undefined') return;

    this.lastFrameTimeMs = performance.now();
    const tick = (nowMs: number) => {
      if (this.isPaused || this.contextLost || this.disposed || !this.activeMode) {
        this.rafId = null;
        return;
      }
      const dtSec = Math.min(Math.max((nowMs - this.lastFrameTimeMs) / 1000, 0), 0.05);
      this.lastFrameTimeMs = nowMs;
      this.elapsedSec += dtSec;

      const controller = this.controllers.get(this.activeMode);
      controller?.onUpdate?.(dtSec, this.elapsedSec);
      this.renderFrame();

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
  }

  private disconnectResizeObserver(): void {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.deactivate();
    this.disconnectResizeObserver();

    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.onWindowResizeBound);
    }

    if (this.renderer) {
      const canvas = this.renderer.domElement;
      canvas.removeEventListener('webglcontextlost', this.onContextLostBound, false);
      canvas.removeEventListener('webglcontextrestored', this.onContextRestoredBound, false);
      canvas.remove();
      disposeCozyRoomEnv(this.envTexture);
      this.envTexture = null;
      this.renderer.dispose();
      this.renderer = null;
    }
    this.controllers.clear();
    this.hostEl = null;
  }
}

let sharedInstance: SharedSecondaryStage3D | null = null;

export function getSharedSecondaryStage(): SharedSecondaryStage3D {
  if (!sharedInstance) {
    sharedInstance = new SharedSecondaryStage3D();
  }
  return sharedInstance;
}
