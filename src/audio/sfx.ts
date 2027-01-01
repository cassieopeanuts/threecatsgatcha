import type { Rarity } from '../core/types.ts';
import { chiptune } from './chiptune.ts';
import { musicManager } from './musicManager.ts';

const MUTE_STORAGE_KEY = 'threecatsgatcha.muted.v1';

// Warm C-major pentatonic scale frequencies (Hz) for cozy marimba-like combos
const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    this.muted = this.loadMutedPreference();
    musicManager.setMuted(this.muted);
    chiptune.setMuted(this.muted);
  }

  private loadMutedPreference(): boolean {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    try {
      return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  private saveMutedPreference(value: boolean): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, value ? '1' : '0');
    } catch {
      // Ignore storage quota / private-mode errors
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(value: boolean): void {
    this.muted = value;
    this.saveMutedPreference(value);
    musicManager.setMuted(value);
    chiptune.setMuted(value);
  }

  public toggleMuted(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.playTap();
    }
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private playTone(
    freq: number,
    durationSec: number,
    options: {
      type?: OscillatorType;
      gain?: number;
      delaySec?: number;
      slideToFreq?: number;
    } = {},
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime + (options.delaySec ?? 0);
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      const peakGain = options.gain ?? 0.08;

      osc.type = options.type ?? 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      if (options.slideToFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(40, options.slideToFreq),
          now + durationSec,
        );
      }

      gainNode.gain.setValueAtTime(0.0001, now);
      gainNode.gain.linearRampToValueAtTime(peakGain, now + 0.012);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // Ignore WebAudio scheduling errors in restricted environments
    }
  }

  public playTap(): void {
    this.playTone(460, 0.075, {
      type: 'sine',
      gain: 0.06,
      slideToFreq: 620,
    });
  }

  public playInvalidSwap(): void {
    this.playTone(210, 0.11, {
      type: 'triangle',
      gain: 0.065,
      slideToFreq: 145,
    });
  }

  public playMatch(comboIndex = 1, clearedCount = 3): void {
    const baseIdx = Math.min(
      PENTATONIC_HZ.length - 2,
      Math.max(0, comboIndex - 1),
    );
    const root = PENTATONIC_HZ[baseIdx];
    const fifth = PENTATONIC_HZ[Math.min(PENTATONIC_HZ.length - 1, baseIdx + 2)];

    this.playTone(root, 0.16, { type: 'triangle', gain: 0.085 });
    this.playTone(fifth, 0.2, {
      type: 'sine',
      gain: 0.072,
      delaySec: 0.055,
    });

    if (clearedCount >= 4 || comboIndex >= 2) {
      const shimmer =
        PENTATONIC_HZ[Math.min(PENTATONIC_HZ.length - 1, baseIdx + 3)] * 1.25;
      this.playTone(shimmer, 0.24, {
        type: 'sine',
        gain: 0.058,
        delaySec: 0.11,
      });
    }

    if (comboIndex >= 3) {
      const crown =
        PENTATONIC_HZ[Math.min(PENTATONIC_HZ.length - 1, baseIdx + 4)] * 1.5;
      this.playTone(crown, 0.28, {
        type: 'sine',
        gain: 0.05,
        delaySec: 0.16,
      });
    }
  }

  public playPowerReady(): void {
    // Gentle warm two-note crystalline chime when Cat Power reaches 100%
    this.playTone(783.99, 0.16, {
      type: 'sine',
      gain: 0.055,
    });
    this.playTone(1046.5, 0.24, {
      type: 'sine',
      gain: 0.06,
      delaySec: 0.07,
    });
  }

  public playSkill(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((hz, i) => {
      this.playTone(hz, 0.22, {
        type: 'sine',
        gain: 0.07,
        delaySec: i * 0.05,
      });
    });
  }

  public playRouletteTick(): void {
    this.playTone(920, 0.035, {
      type: 'triangle',
      gain: 0.04,
      slideToFreq: 540,
    });
  }

  public playReveal(rarity: Rarity): void {
    if (rarity === 'ssr') {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((hz, i) => {
        this.playTone(hz, 0.34, {
          type: 'triangle',
          gain: 0.085,
          delaySec: i * 0.065,
        });
      });
      return;
    }
    if (rarity === 'sr') {
      [523.25, 659.25, 880, 1046.5].forEach((hz, i) => {
        this.playTone(hz, 0.26, {
          type: 'triangle',
          gain: 0.075,
          delaySec: i * 0.06,
        });
      });
      return;
    }
    this.playTone(587.33, 0.18, { type: 'sine', gain: 0.07 });
    this.playTone(880, 0.22, { type: 'sine', gain: 0.065, delaySec: 0.07 });
  }

  public playPetCat(): void {
    // Cozy rising double-chirp purr
    this.playTone(540, 0.1, {
      type: 'sine',
      gain: 0.065,
      slideToFreq: 740,
    });
    this.playTone(680, 0.14, {
      type: 'sine',
      gain: 0.06,
      delaySec: 0.085,
      slideToFreq: 920,
    });
  }

  public playPlaceItem(): void {
    this.playTone(392, 0.09, {
      type: 'triangle',
      gain: 0.07,
      slideToFreq: 587.33,
    });
  }

  public playLevelWin(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((hz, i) => {
      this.playTone(hz, 0.3, {
        type: 'triangle',
        gain: 0.08,
        delaySec: i * 0.09,
      });
    });
  }

  public playLevelLose(): void {
    [392.0, 349.23, 293.66].forEach((hz, i) => {
      this.playTone(hz, 0.26, {
        type: 'sine',
        gain: 0.065,
        delaySec: i * 0.12,
      });
    });
  }

  public playPs1BootChime(): void {
    // Cozy warm retro synth chord inspired by classic 1990s console boot-ups
    this.playTone(261.63, 0.85, { type: 'sine', gain: 0.06, delaySec: 0.0 });
    this.playTone(392.0, 0.85, { type: 'triangle', gain: 0.05, delaySec: 0.06 });
    this.playTone(523.25, 0.9, { type: 'sine', gain: 0.045, delaySec: 0.18 });
    this.playTone(659.25, 0.9, { type: 'triangle', gain: 0.045, delaySec: 0.28 });
    this.playTone(783.99, 1.05, { type: 'sine', gain: 0.04, delaySec: 0.4 });
  }

  public playArcadeJump(): void {
    this.playTone(310, 0.13, { type: 'triangle', gain: 0.065, slideToFreq: 680 });
  }

  public playArcadeCatch(): void {
    this.playTone(660, 0.09, { type: 'sine', gain: 0.06, slideToFreq: 990 });
  }

  public playArcadeHit(): void {
    this.playTone(170, 0.18, { type: 'sawtooth', gain: 0.055, slideToFreq: 75 });
  }

  public playArcadeStack(combo: number): void {
    const hz = PENTATONIC_HZ[combo % PENTATONIC_HZ.length] * (combo >= 7 ? 1.5 : 1);
    this.playTone(hz, 0.16, { type: 'triangle', gain: 0.075 });
  }

  public playArcadeWin(): void {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((hz, i) => {
      this.playTone(hz, 0.22, { type: 'triangle', gain: 0.07, delaySec: i * 0.07 });
    });
  }
}

export const sfx = new SoundEngine();
