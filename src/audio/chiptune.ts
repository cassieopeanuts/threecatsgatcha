import type { MiniGameGenre } from '../arcade/catalog.ts';

export type ChiptuneGenre = MiniGameGenre;
export type ChiptuneSfxKind = 'jump' | 'collect' | 'hit' | 'match' | 'win' | 'lose';

export interface ChiptuneTrackSpec {
  genre: ChiptuneGenre;
  title: string;
  bpm: number;
  stepsPerBeat: number;
  leadWave: OscillatorType;
  bassWave: OscillatorType;
  arpWave: OscillatorType;
  /** MIDI note numbers or null for rest (16-step loop) */
  leadSteps: ReadonlyArray<number | null>;
  bassSteps: ReadonlyArray<number | null>;
  arpSteps: ReadonlyArray<number | null>;
  /** 'k' = kick, 's' = snare, 'h' = hihat, null = rest */
  drumSteps: ReadonlyArray<'k' | 's' | 'h' | null>;
}

export interface ChiptuneStatus {
  genre: ChiptuneGenre | null;
  isPlaying: boolean;
  isPaused: boolean;
  isMuted: boolean;
  hasContext: boolean;
}

const MUTE_STORAGE_KEY = 'threecatsgatcha.muted.v1';

// Distinct 16-step 8/16-bit chiptune patterns for all 6 arcade minigames
export const CHIPTUNE_TRACKS: Record<ChiptuneGenre, ChiptuneTrackSpec> = {
  runner: {
    genre: 'runner',
    title: 'Yarn Dash 8-Bit Sprint',
    bpm: 148,
    stepsPerBeat: 4,
    leadWave: 'square',
    bassWave: 'triangle',
    arpWave: 'square',
    // C major upbeat arcade melody
    leadSteps: [72, null, 76, 79, 84, null, 79, 76, 74, null, 77, 81, 79, 76, 74, null],
    bassSteps: [48, null, 48, 60, 48, null, 55, null, 53, null, 53, 65, 55, null, 43, null],
    arpSteps: [60, 64, 67, 72, 60, 64, 67, 72, 62, 65, 69, 74, 67, 71, 74, 79],
    drumSteps: ['k', 'h', 's', 'h', 'k', 'k', 's', 'h', 'k', 'h', 's', 'h', 'k', 'h', 's', 's'],
  },
  catcher: {
    genre: 'catcher',
    title: 'Fish Rain Harbour Bounce',
    bpm: 132,
    stepsPerBeat: 4,
    leadWave: 'square',
    bassWave: 'triangle',
    arpWave: 'triangle',
    // F major cheerful coastal bounce
    leadSteps: [65, 69, 72, null, 77, null, 76, 72, 74, 72, 69, null, 70, 69, 67, null],
    bassSteps: [41, null, 53, null, 41, null, 48, null, 46, null, 58, null, 48, null, 43, null],
    arpSteps: [53, 57, 60, 65, 53, 57, 60, 65, 58, 62, 65, 70, 55, 60, 64, 67],
    drumSteps: ['k', null, 'h', 'h', 's', null, 'h', null, 'k', 'k', 'h', null, 's', null, 'h', 's'],
  },
  reflex: {
    genre: 'reflex',
    title: 'Laser Pop Hyper Dot',
    bpm: 156,
    stepsPerBeat: 4,
    leadWave: 'sawtooth',
    bassWave: 'square',
    arpWave: 'square',
    // D dorian high-energy reflex synth
    leadSteps: [74, null, 77, 81, 86, null, 84, 81, 79, null, 77, 74, 76, 79, 81, null],
    bassSteps: [38, 50, 38, 50, 41, 53, 41, 53, 43, 55, 43, 55, 45, 57, 45, 57],
    arpSteps: [62, 65, 69, 74, 65, 69, 72, 77, 67, 71, 74, 79, 69, 72, 76, 81],
    drumSteps: ['k', 'h', 's', 'h', 'k', 'h', 's', 'k', 'k', 'h', 's', 'h', 'k', 's', 'k', 's'],
  },
  memory: {
    genre: 'memory',
    title: 'Paw Pairs Music Box',
    bpm: 112,
    stepsPerBeat: 4,
    leadWave: 'triangle',
    bassWave: 'triangle',
    arpWave: 'square',
    // G major gentle puzzle loop
    leadSteps: [71, null, 74, null, 79, null, 78, 74, 76, null, 74, null, 72, 71, 69, null],
    bassSteps: [43, null, null, 55, 43, null, 50, null, 48, null, null, 55, 45, null, 50, null],
    arpSteps: [55, 59, 62, 67, 55, 59, 62, 67, 60, 64, 67, 72, 57, 62, 66, 69],
    drumSteps: ['k', null, 'h', null, 's', null, 'h', null, 'k', null, 'h', null, 's', null, 'h', 'h'],
  },
  stacker: {
    genre: 'stacker',
    title: 'Cushion Stack Moon Climb',
    bpm: 124,
    stepsPerBeat: 4,
    leadWave: 'square',
    bassWave: 'triangle',
    arpWave: 'sawtooth',
    // A minor dreamy 16-bit ascension
    leadSteps: [69, null, 72, 76, 81, null, 79, 76, 77, null, 76, 72, 74, null, 76, null],
    bassSteps: [45, null, 57, null, 43, null, 55, null, 41, null, 53, null, 40, null, 52, null],
    arpSteps: [57, 60, 64, 69, 55, 59, 62, 67, 53, 57, 60, 65, 52, 56, 59, 64],
    drumSteps: ['k', null, 'h', null, 's', null, 'h', 'h', 'k', 'k', 'h', null, 's', null, 'h', 's'],
  },
  breaker: {
    genre: 'breaker',
    title: 'Purr Breaker Neon Bounce',
    bpm: 142,
    stepsPerBeat: 4,
    leadWave: 'sawtooth',
    bassWave: 'triangle',
    arpWave: 'square',
    // E minor driving arkanoid groove
    leadSteps: [76, 76, null, 79, 83, null, 81, 79, 78, null, 76, 74, 76, null, 71, null],
    bassSteps: [40, 52, 40, null, 43, 55, 43, null, 45, 57, 45, null, 47, 59, 47, null],
    arpSteps: [64, 67, 71, 76, 67, 71, 74, 79, 69, 72, 76, 81, 71, 75, 78, 83],
    drumSteps: ['k', 'h', 's', 'h', 'k', 'h', 's', 'h', 'k', 'k', 's', 'h', 'k', 'h', 's', 'k'],
  },
};

export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function readInitialMute(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export class ChiptuneEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private activeGenre: ChiptuneGenre | null = null;
  private isPlaying = false;
  private isPaused = false;
  private pausedByVisibility = false;
  private muted = readInitialMute();

  private schedulerTimer: ReturnType<typeof setInterval> | null = null;
  private stepIndex = 0;
  private nextStepTime = 0;
  private visibilityBound = false;

  private readonly onVisibilityChangeBound = () => {
    if (typeof document === 'undefined') return;
    if (document.hidden) {
      if (this.isPlaying && !this.isPaused) {
        this.pausedByVisibility = true;
        this.pauseInternal();
      }
    } else if (this.pausedByVisibility) {
      this.pausedByVisibility = false;
      this.resume();
    }
  };

  private bindVisibilityListener(): void {
    if (this.visibilityBound || typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
    this.visibilityBound = true;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.muted ? 0 : 0.24, this.ctx.currentTime);
        this.masterGain.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (this.noiseBuffer) return this.noiseBuffer;
    try {
      const length = Math.max(1, Math.floor(ctx.sampleRate * 0.14));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
      return buffer;
    } catch {
      return null;
    }
  }

  private scheduleNote(
    ctx: AudioContext,
    time: number,
    freq: number,
    durationSec: number,
    wave: OscillatorType,
    peakGain: number,
  ): void {
    if (!this.masterGain) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, time);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(peakGain, time + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + durationSec);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(time);
      osc.stop(time + durationSec + 0.015);
    } catch {
      // Ignore WebAudio scheduling errors in constrained contexts
    }
  }

  private scheduleDrum(ctx: AudioContext, time: number, kind: 'k' | 's' | 'h'): void {
    if (!this.masterGain) return;
    try {
      if (kind === 'k') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(145, time);
        osc.frequency.exponentialRampToValueAtTime(42, time + 0.09);
        gain.gain.setValueAtTime(0.24, time);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.1);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(time);
        osc.stop(time + 0.11);
        return;
      }

      const buf = this.ensureNoiseBuffer(ctx);
      if (!buf) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = kind === 'h' ? 'highpass' : 'bandpass';
      filter.frequency.setValueAtTime(kind === 'h' ? 5200 : 1850, time);
      const gain = ctx.createGain();
      const dur = kind === 'h' ? 0.045 : 0.095;
      gain.gain.setValueAtTime(kind === 'h' ? 0.065 : 0.13, time);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(time);
      src.stop(time + dur + 0.01);
    } catch {
      // Ignore noise drum failures
    }
  }

  private tickScheduler(): void {
    if (!this.isPlaying || this.isPaused || this.muted || !this.activeGenre) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const track = CHIPTUNE_TRACKS[this.activeGenre];
    const stepDur = 60 / track.bpm / track.stepsPerBeat;
    const lookahead = 0.12;

    if (this.nextStepTime < ctx.currentTime) {
      this.nextStepTime = ctx.currentTime + 0.02;
    }

    while (this.nextStepTime < ctx.currentTime + lookahead) {
      const idx = this.stepIndex % track.leadSteps.length;
      const leadMidi = track.leadSteps[idx];
      const bassMidi = track.bassSteps[idx];
      const arpMidi = track.arpSteps[idx];
      const drum = track.drumSteps[idx];

      if (leadMidi !== null) {
        this.scheduleNote(ctx, this.nextStepTime, midiToHz(leadMidi), stepDur * 0.85, track.leadWave, 0.12);
      }
      if (bassMidi !== null) {
        this.scheduleNote(ctx, this.nextStepTime, midiToHz(bassMidi), stepDur * 1.15, track.bassWave, 0.16);
      }
      if (arpMidi !== null) {
        this.scheduleNote(ctx, this.nextStepTime, midiToHz(arpMidi), stepDur * 0.55, track.arpWave, 0.055);
      }
      if (drum !== null) {
        this.scheduleDrum(ctx, this.nextStepTime, drum);
      }

      this.nextStepTime += stepDur;
      this.stepIndex = (this.stepIndex + 1) % track.leadSteps.length;
    }
  }

  private startLoopTimer(): void {
    this.stopLoopTimer();
    if (typeof window === 'undefined') return;
    this.schedulerTimer = setInterval(() => this.tickScheduler(), 38);
  }

  private stopLoopTimer(): void {
    if (this.schedulerTimer !== null) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  public start(genre: ChiptuneGenre): void {
    this.bindVisibilityListener();
    this.activeGenre = genre;
    this.isPlaying = true;
    this.isPaused = false;
    this.pausedByVisibility = false;
    this.stepIndex = 0;

    if (typeof document !== 'undefined' && document.hidden) {
      this.pausedByVisibility = true;
      this.isPaused = true;
      return;
    }

    const ctx = this.ensureContext();
    if (ctx) {
      this.nextStepTime = ctx.currentTime + 0.03;
      this.tickScheduler();
    }
    this.startLoopTimer();
  }

  public stop(): void {
    this.isPlaying = false;
    this.isPaused = false;
    this.pausedByVisibility = false;
    this.activeGenre = null;
    this.stepIndex = 0;
    this.stopLoopTimer();
  }

  private pauseInternal(): void {
    if (!this.isPlaying) return;
    this.isPaused = true;
    this.stopLoopTimer();
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {});
    }
  }

  public pause(): void {
    this.pausedByVisibility = false;
    this.pauseInternal();
  }

  public resume(): void {
    if (!this.isPlaying || !this.activeGenre) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    this.isPaused = false;
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (ctx) {
      this.nextStepTime = ctx.currentTime + 0.03;
      this.tickScheduler();
    }
    this.startLoopTimer();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      try {
        this.masterGain.gain.setValueAtTime(muted ? 0 : 0.24, this.ctx.currentTime);
      } catch {
        // Ignore gain errors
      }
    }
    if (muted) {
      this.stopLoopTimer();
    } else if (this.isPlaying && !this.isPaused) {
      const ctx = this.ensureContext();
      if (ctx) {
        this.nextStepTime = ctx.currentTime + 0.03;
        this.tickScheduler();
      }
      this.startLoopTimer();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public playChiptuneSfx(kind: ChiptuneSfxKind): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    try {
      const tone = (
        f0: number,
        f1: number,
        dur: number,
        wave: OscillatorType,
        peak: number,
        delay = 0,
      ) => {
        if (!this.masterGain) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t = now + delay;
        osc.type = wave;
        osc.frequency.setValueAtTime(f0, t);
        if (f1 !== f0) {
          osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
        }
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(peak, t + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + dur + 0.015);
      };

      switch (kind) {
        case 'jump':
          tone(330, 740, 0.12, 'square', 0.16);
          break;
        case 'collect':
          tone(660, 988, 0.08, 'square', 0.14);
          tone(988, 1318, 0.1, 'square', 0.13, 0.055);
          break;
        case 'hit':
          tone(220, 72, 0.18, 'sawtooth', 0.19);
          this.scheduleDrum(ctx, now, 's');
          break;
        case 'match':
          tone(523.25, 659.25, 0.09, 'square', 0.14);
          tone(783.99, 1046.5, 0.13, 'triangle', 0.16, 0.06);
          break;
        case 'win':
          [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((hz, i) => {
            tone(hz, hz, 0.14, 'square', 0.15, i * 0.075);
          });
          break;
        case 'lose':
          [392, 349.23, 311.13, 261.63].forEach((hz, i) => {
            tone(hz, hz * 0.92, 0.16, 'sawtooth', 0.13, i * 0.11);
          });
          break;
      }
    } catch {
      // Ignore WebAudio SFX failures
    }
  }

  public getStatus(): ChiptuneStatus {
    return {
      genre: this.activeGenre,
      isPlaying: this.isPlaying,
      isPaused: this.isPaused,
      isMuted: this.muted,
      hasContext: this.ctx !== null,
    };
  }
}

export const chiptune = new ChiptuneEngine();
