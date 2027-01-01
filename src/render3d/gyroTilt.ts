/**
 * Holographic Phone-Tilt / Gyroscope Parallax Controller (`src/render3d/gyroTilt.ts`)
 * ----------------------------------------------------------------------------------
 * Smoothly blends `DeviceOrientationEvent` (mobile gyro tilt, incl. iOS 13+ permission
 * flow) with pointer parallax fallback on desktop. Exposes normalized damped values
 * `x, y` in [-1, 1] and mirrors them to CSS custom properties `--holo-x` / `--holo-y`
 * for subtle iridescent glass-card sheen synced to the 3D diorama camera parallax.
 */

export interface TiltSample {
  x: number;
  y: number;
}

type TiltListener = (sample: TiltSample) => void;

function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max);
}

class GyroTiltController {
  private targetX = 0;
  private targetY = 0;
  private currentX = 0;
  private currentY = 0;
  private velX = 0;
  private velY = 0;

  private baselineBeta: number | null = null;
  private baselineGamma: number | null = null;
  private gyroActive = false;
  private simulated = false;
  private permissionRequested = false;
  private installed = false;
  private listeners = new Set<TiltListener>();
  private rafId: number | null = null;
  private lastTs = 0;

  public start(): void {
    if (this.installed || typeof window === 'undefined') return;
    this.installed = true;

    window.addEventListener('deviceorientation', this.handleOrientation, true);
    window.addEventListener('pointermove', this.handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', this.handleFirstGesture, { passive: true, once: true });

    this.lastTs = performance.now();
    this.scheduleLoop();
  }

  public stop(): void {
    if (!this.installed || typeof window === 'undefined') return;
    this.installed = false;
    window.removeEventListener('deviceorientation', this.handleOrientation, true);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerdown', this.handleFirstGesture);
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  /**
   * Requests iOS 13+ DeviceOrientation permission on user gesture when required.
   */
  public async requestPermissionIfNeeded(): Promise<boolean> {
    if (this.permissionRequested || typeof window === 'undefined') return true;
    this.permissionRequested = true;
    const DOE = window.DeviceOrientationEvent as unknown as
      | (typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> })
      | undefined;
    if (DOE && typeof DOE.requestPermission === 'function') {
      try {
        const res = await DOE.requestPermission();
        return res === 'granted';
      } catch {
        return false;
      }
    }
    return true;
  }

  public recenter(): void {
    this.baselineBeta = null;
    this.baselineGamma = null;
    this.targetX = 0;
    this.targetY = 0;
  }

  /**
   * Deterministic override for automated visual verification (pass null to resume live sensors).
   */
  public setSimulatedTilt(x: number | null, y: number | null): void {
    if (x === null || y === null) {
      this.simulated = false;
      return;
    }
    this.simulated = true;
    this.targetX = clamp(x, -1, 1);
    this.targetY = clamp(y, -1, 1);
    this.currentX = this.targetX;
    this.currentY = this.targetY;
    this.velX = 0;
    this.velY = 0;
    this.pushCssVars(this.currentX, this.currentY);
    this.emit();
  }

  public getTilt(): TiltSample {
    return { x: this.currentX, y: this.currentY };
  }

  public subscribe(listener: TiltListener): () => void {
    this.listeners.add(listener);
    listener(this.getTilt());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public isGyroActive(): boolean {
    return this.gyroActive;
  }

  private handleFirstGesture = (): void => {
    void this.requestPermissionIfNeeded();
  };

  private handleOrientation = (ev: DeviceOrientationEvent): void => {
    if (this.simulated) return;
    if (ev.beta === null || ev.gamma === null) return;
    this.gyroActive = true;

    if (this.baselineBeta === null || this.baselineGamma === null) {
      this.baselineBeta = ev.beta;
      this.baselineGamma = ev.gamma;
    }

    // Gentle auto-recenter drift so holding phone at a new angle stays comfortable
    this.baselineBeta += (ev.beta - this.baselineBeta) * 0.004;
    this.baselineGamma += (ev.gamma - this.baselineGamma) * 0.004;

    const dGamma = ev.gamma - this.baselineGamma; // left/right tilt (deg)
    const dBeta = ev.beta - this.baselineBeta;    // forward/back tilt (deg)

    this.targetX = clamp(dGamma / 22, -1, 1);
    this.targetY = clamp(dBeta / 20, -1, 1);
  };

  private handlePointerMove = (ev: PointerEvent): void => {
    if (this.simulated || this.gyroActive) return;
    if (typeof window === 'undefined' || window.innerWidth <= 0 || window.innerHeight <= 0) return;
    const nx = (ev.clientX / window.innerWidth) * 2 - 1;
    const ny = (ev.clientY / window.innerHeight) * 2 - 1;
    this.targetX = clamp(nx, -1, 1);
    this.targetY = clamp(ny, -1, 1);
  };

  private pushCssVars(x: number, y: number): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.style.setProperty('--holo-x', x.toFixed(4));
    root.style.setProperty('--holo-y', y.toFixed(4));
    root.style.setProperty('--holo-px', `${(50 + x * 42).toFixed(1)}%`);
    root.style.setProperty('--holo-py', `${(50 + y * 42).toFixed(1)}%`);
    const angleDeg = 115 + x * 42 + y * 24;
    root.style.setProperty('--holo-angle', `${angleDeg.toFixed(1)}deg`);
    const mag = Math.min(1, Math.hypot(x, y));
    root.style.setProperty('--holo-strength', mag.toFixed(3));
  }

  private emit(): void {
    const sample = { x: this.currentX, y: this.currentY };
    for (const cb of this.listeners) {
      cb(sample);
    }
  }

  private scheduleLoop(): void {
    if (!this.installed) return;
    this.rafId = requestAnimationFrame(this.step);
  }

  private step = (now: number): void => {
    if (!this.installed) return;
    const dt = Math.min(Math.max((now - this.lastTs) / 1000, 0.001), 0.05);
    this.lastTs = now;

    if (!this.simulated) {
      const stiffness = 120;
      const damping = 18;
      const ax = -stiffness * (this.currentX - this.targetX) - damping * this.velX;
      const ay = -stiffness * (this.currentY - this.targetY) - damping * this.velY;
      this.velX += ax * dt;
      this.velY += ay * dt;
      this.currentX = clamp(this.currentX + this.velX * dt, -1, 1);
      this.currentY = clamp(this.currentY + this.velY * dt, -1, 1);
      this.pushCssVars(this.currentX, this.currentY);
    }

    this.scheduleLoop();
  };
}

export const gyroTilt = new GyroTiltController();
