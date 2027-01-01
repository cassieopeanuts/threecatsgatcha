import { midiToHz } from './chiptune.ts';

export type MusicSlotId =
  | 'home'
  | 'map'
  | 'gacha'
  | 'biome_1'
  | 'biome_2'
  | 'biome_3'
  | 'biome_4'
  | 'biome_5'
  | 'biome_6'
  | 'battle_1'
  | 'battle_2'
  | 'battle_3'
  | 'battle_4'
  | 'battle_5'
  | 'battle_6';

export interface MusicManifestEntry {
  url: string;
  populated: boolean;
  title: string;
  bpm: number;
  mood: string;
}

export type MusicManifest = Record<MusicSlotId, MusicManifestEntry>;

export interface MusicStatus {
  currentSlot: MusicSlotId | null;
  isPlaying: boolean;
  isPaused: boolean;
  isMuted: boolean;
  duckFactor: number;
  source: 'none' | 'procedural' | 'lyria';
  manifestLoaded: boolean;
  slotCount: number;
}

export const ALL_MUSIC_SLOTS: readonly MusicSlotId[] = [
  'home',
  'map',
  'gacha',
  'biome_1',
  'biome_2',
  'biome_3',
  'biome_4',
  'biome_5',
  'biome_6',
  'battle_1',
  'battle_2',
  'battle_3',
  'battle_4',
  'battle_5',
  'battle_6',
];

const DEFAULT_MANIFEST: MusicManifest = {
  home: { url: './audio/music/home.mp3', populated: false, title: 'Sunlit Whisker Loft', bpm: 88, mood: 'cozy' },
  map: { url: './audio/music/map.mp3', populated: false, title: 'Pawstep Atlas', bpm: 102, mood: 'adventurous' },
  gacha: { url: './audio/music/gacha.mp3', populated: false, title: 'Wonder Capsule Waltz', bpm: 116, mood: 'playful' },
  biome_1: { url: './audio/music/biome_1.mp3', populated: false, title: 'Sunny Attic Afternoon', bpm: 96, mood: 'warm' },
  biome_2: { url: './audio/music/biome_2.mp3', populated: false, title: 'Matcha Veranda Breeze', bpm: 92, mood: 'serene' },
  biome_3: { url: './audio/music/biome_3.mp3', populated: false, title: 'Berry Patisserie Parlor', bpm: 110, mood: 'sweet' },
  biome_4: { url: './audio/music/biome_4.mp3', populated: false, title: 'Cloud Rooftop Drift', bpm: 104, mood: 'airy' },
  biome_5: { url: './audio/music/biome_5.mp3', populated: false, title: 'Midnight Bakery Glow', bpm: 98, mood: 'mystic' },
  biome_6: { url: './audio/music/biome_6.mp3', populated: false, title: 'Starlight Observatory', bpm: 90, mood: 'celestial' },
  battle_1: { url: './audio/music/battle_1.mp3', populated: false, title: 'Attic Boss Pounce', bpm: 128, mood: 'tense' },
  battle_2: { url: './audio/music/battle_2.mp3', populated: false, title: 'Bamboo Guardian Clash', bpm: 132, mood: 'tense' },
  battle_3: { url: './audio/music/battle_3.mp3', populated: false, title: 'Patisserie Showdown', bpm: 136, mood: 'energetic' },
  battle_4: { url: './audio/music/battle_4.mp3', populated: false, title: 'Rooftop Tempest', bpm: 140, mood: 'dramatic' },
  battle_5: { url: './audio/music/battle_5.mp3', populated: false, title: 'Midnight Hearth Duel', bpm: 144, mood: 'dramatic' },
  battle_6: { url: './audio/music/battle_6.mp3', populated: false, title: 'Astral Empress Finale', bpm: 150, mood: 'epic' },
};

interface ProceduralSlotProfile {
  rootMidi: number;
  scaleOffsets: readonly number[];
  pattern: ReadonlyArray<number | null>;
  bassRoots: readonly number[];
  padWave: OscillatorType;
  leadWave: OscillatorType;
  isBattle: boolean;
}

const SLOT_PROFILES: Record<MusicSlotId, ProceduralSlotProfile> = {
  home: {
    rootMidi: 60,
    scaleOffsets: [0, 2, 4, 7, 9, 12, 14, 16],
    pattern: [0, 2, 4, null, 5, 4, 2, null, 1, 3, 4, null, 2, 0, null, null],
    bassRoots: [36, 36, 41, 43],
    padWave: 'sine',
    leadWave: 'triangle',
    isBattle: false,
  },
  map: {
    rootMidi: 62,
    scaleOffsets: [0, 2, 4, 7, 9, 12, 14, 16],
    pattern: [0, 3, 4, 5, 7, null, 5, 4, 2, 4, 5, null, 3, 2, 0, null],
    bassRoots: [38, 45, 43, 40],
    padWave: 'triangle',
    leadWave: 'triangle',
    isBattle: false,
  },
  gacha: {
    rootMidi: 65,
    scaleOffsets: [0, 2, 4, 7, 9, 12, 14, 16],
    pattern: [0, 4, 2, 5, 4, 7, 5, 4, 3, 5, 4, 2, 1, 3, 2, 0],
    bassRoots: [41, 46, 48, 41],
    padWave: 'sine',
    leadWave: 'triangle',
    isBattle: false,
  },
  biome_1: {
    rootMidi: 60,
    scaleOffsets: [0, 2, 4, 7, 9, 12, 14, 16],
    pattern: [0, null, 2, 4, 5, null, 4, 2, 3, null, 4, 5, 4, 2, 0, null],
    bassRoots: [36, 41, 43, 36],
    padWave: 'sine',
    leadWave: 'triangle',
    isBattle: false,
  },
  biome_2: {
    rootMidi: 64,
    scaleOffsets: [0, 2, 5, 7, 9, 12, 14, 17],
    pattern: [0, 2, null, 4, 5, null, 3, 2, 0, null, 3, 4, 2, null, 1, null],
    bassRoots: [40, 45, 43, 40],
    padWave: 'sine',
    leadWave: 'sine',
    isBattle: false,
  },
  biome_3: {
    rootMidi: 67,
    scaleOffsets: [0, 2, 4, 7, 9, 12, 14, 16],
    pattern: [0, 2, 4, 5, 7, 5, 4, 2, 1, 3, 4, 5, 4, 2, 0, null],
    bassRoots: [43, 48, 45, 50],
    padWave: 'triangle',
    leadWave: 'triangle',
    isBattle: false,
  },
  biome_4: {
    rootMidi: 69,
    scaleOffsets: [0, 2, 4, 7, 9, 12, 14, 16],
    pattern: [4, null, 5, 7, 5, null, 4, 2, 0, null, 2, 4, 5, 4, 2, null],
    bassRoots: [45, 41, 48, 43],
    padWave: 'sine',
    leadWave: 'sine',
    isBattle: false,
  },
  biome_5: {
    rootMidi: 57,
    scaleOffsets: [0, 2, 3, 7, 8, 12, 14, 15],
    pattern: [0, null, 2, 3, 5, null, 4, 2, 1, null, 3, 4, 2, null, 0, null],
    bassRoots: [33, 38, 41, 40],
    padWave: 'triangle',
    leadWave: 'sine',
    isBattle: false,
  },
  biome_6: {
    rootMidi: 63,
    scaleOffsets: [0, 2, 4, 6, 7, 11, 12, 14],
    pattern: [0, 4, 5, null, 7, 5, 4, null, 2, 4, 5, null, 4, 2, 0, null],
    bassRoots: [39, 44, 46, 39],
    padWave: 'sine',
    leadWave: 'triangle',
    isBattle: false,
  },
  battle_1: {
    rootMidi: 57,
    scaleOffsets: [0, 2, 3, 5, 7, 8, 10, 12],
    pattern: [0, 0, 3, 4, 5, null, 4, 3, 2, 2, 4, 5, 7, 5, 4, 2],
    bassRoots: [33, 33, 38, 40],
    padWave: 'sawtooth',
    leadWave: 'square',
    isBattle: true,
  },
  battle_2: {
    rootMidi: 59,
    scaleOffsets: [0, 2, 3, 5, 7, 9, 10, 12],
    pattern: [0, 2, 3, null, 5, 4, 3, 2, 0, 3, 4, 5, 6, 5, 4, 2],
    bassRoots: [35, 38, 40, 42],
    padWave: 'sawtooth',
    leadWave: 'square',
    isBattle: true,
  },
  battle_3: {
    rootMidi: 60,
    scaleOffsets: [0, 1, 4, 5, 7, 8, 10, 12],
    pattern: [0, 3, 4, 5, 7, 5, 4, 3, 1, 3, 4, 6, 5, 4, 2, 1],
    bassRoots: [36, 37, 41, 43],
    padWave: 'sawtooth',
    leadWave: 'sawtooth',
    isBattle: true,
  },
  battle_4: {
    rootMidi: 62,
    scaleOffsets: [0, 2, 3, 5, 7, 8, 10, 12],
    pattern: [0, 4, 3, 5, 7, null, 5, 4, 2, 4, 5, 7, 6, 5, 3, 2],
    bassRoots: [38, 41, 43, 45],
    padWave: 'sawtooth',
    leadWave: 'square',
    isBattle: true,
  },
  battle_5: {
    rootMidi: 56,
    scaleOffsets: [0, 2, 3, 6, 7, 8, 11, 12],
    pattern: [0, 2, 3, 4, 7, 4, 3, 2, 1, 3, 5, 6, 7, 6, 4, 2],
    bassRoots: [32, 35, 39, 38],
    padWave: 'sawtooth',
    leadWave: 'sawtooth',
    isBattle: true,
  },
  battle_6: {
    rootMidi: 52,
    scaleOffsets: [0, 2, 3, 5, 7, 8, 11, 12],
    pattern: [0, 4, 7, 5, 6, 4, 3, 2, 0, 3, 5, 7, 8, 7, 5, 4],
    bassRoots: [28, 33, 35, 36],
    padWave: 'sawtooth',
    leadWave: 'square',
    isBattle: true,
  },
};

const MUTE_STORAGE_KEY = 'threecatsgatcha.muted.v1';

function readInitialMute(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export class MusicManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  private manifest: MusicManifest = { ...DEFAULT_MANIFEST };
  private manifestLoaded = false;
  private manifestPromise: Promise<MusicManifest> | null = null;

  private currentSlot: MusicSlotId | null = null;
  private isPlaying = false;
  private isPaused = false;
  private pausedByVisibility = false;
  private muted = readInitialMute();
  private duckFactor = 1.0;
  private activeSource: 'none' | 'procedural' | 'lyria' = 'none';

  private bufferSource: AudioBufferSourceNode | null = null;
  private readonly bufferCache = new Map<string, AudioBuffer>();
  private readonly maxCachedBuffers = 3;
  private playSeq = 0;

  private procTimer: ReturnType<typeof setInterval> | null = null;
  private procStep = 0;
  private procNextTime = 0;

  private lifecycleBound = false;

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

  private readonly onUnlockGestureBound = () => {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  };

  private bindLifecycleListeners(): void {
    if (this.lifecycleBound) return;
    this.lifecycleBound = true;
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', this.onUnlockGestureBound, { passive: true });
      window.addEventListener('keydown', this.onUnlockGestureBound, { passive: true });
      window.addEventListener('touchstart', this.onUnlockGestureBound, { passive: true });
    }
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
        this.masterGain.gain.setValueAtTime(this.computeTargetGain(), this.ctx.currentTime);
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

  private computeTargetGain(): number {
    if (this.muted || this.isPaused) return 0;
    return Math.max(0, Math.min(1, this.duckFactor)) * 0.16;
  }

  private applyMasterGain(): void {
    if (!this.masterGain || !this.ctx) return;
    try {
      const target = this.computeTargetGain();
      this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.04);
    } catch {
      // Ignore gain automation errors
    }
  }

  public async loadManifest(): Promise<MusicManifest> {
    if (this.manifestLoaded) return this.manifest;
    if (this.manifestPromise) return this.manifestPromise;

    this.manifestPromise = (async () => {
      // Guard cleanly in Node/Vitest or environments without relative fetch base
      const canFetchBrowserManifest =
        typeof window !== 'undefined' &&
        typeof document !== 'undefined' &&
        typeof fetch === 'function' &&
        window.location?.protocol !== 'about:';

      if (canFetchBrowserManifest) {
        try {
          const res = await fetch('./audio/music/manifest.json');
          if (res.ok) {
            const json = (await res.json()) as Partial<MusicManifest>;
            const merged = { ...DEFAULT_MANIFEST };
            for (const slot of ALL_MUSIC_SLOTS) {
              const incoming = json[slot];
              if (incoming && typeof incoming === 'object') {
                merged[slot] = {
                  url: typeof incoming.url === 'string' ? incoming.url : DEFAULT_MANIFEST[slot].url,
                  populated: Boolean(incoming.populated),
                  title: typeof incoming.title === 'string' ? incoming.title : DEFAULT_MANIFEST[slot].title,
                  bpm: typeof incoming.bpm === 'number' && Number.isFinite(incoming.bpm)
                    ? incoming.bpm
                    : DEFAULT_MANIFEST[slot].bpm,
                  mood: typeof incoming.mood === 'string' ? incoming.mood : DEFAULT_MANIFEST[slot].mood,
                };
              }
            }
            this.manifest = merged;
          }
        } catch {
          // Keep default manifest with populated: false (Zero-404 safe)
        }
      }
      this.manifestLoaded = true;
      return this.manifest;
    })();

    return this.manifestPromise;
  }

  public getManifest(): MusicManifest {
    return this.manifest;
  }

  private stopActiveAudioNodes(): void {
    if (this.procTimer !== null) {
      clearInterval(this.procTimer);
      this.procTimer = null;
    }
    if (this.bufferSource) {
      try {
        this.bufferSource.stop();
        this.bufferSource.disconnect();
      } catch {
        // Ignore already-stopped source
      }
      this.bufferSource = null;
    }
  }

  private startProceduralLoop(slotId: MusicSlotId): void {
    this.stopActiveAudioNodes();
    this.activeSource = 'procedural';
    this.procStep = 0;

    if (this.muted || this.isPaused) return;
    const ctx = this.ensureContext();
    if (ctx) {
      this.procNextTime = ctx.currentTime + 0.03;
      this.tickProcedural(slotId);
    }

    if (typeof window !== 'undefined') {
      this.procTimer = setInterval(() => {
        if (this.currentSlot === slotId && this.isPlaying && !this.isPaused && !this.muted) {
          this.tickProcedural(slotId);
        }
      }, 65);
    }
  }

  private tickProcedural(slotId: MusicSlotId): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const entry = this.manifest[slotId] ?? DEFAULT_MANIFEST[slotId];
    const profile = SLOT_PROFILES[slotId];
    const stepDur = 60 / Math.max(60, entry.bpm) / 2; // eighth-note pulse
    const lookahead = 0.18;

    if (this.procNextTime < ctx.currentTime) {
      this.procNextTime = ctx.currentTime + 0.03;
    }

    while (this.procNextTime < ctx.currentTime + lookahead) {
      const idx = this.procStep % profile.pattern.length;
      const scaleIdx = profile.pattern[idx];

      if (scaleIdx !== null) {
        const midi = profile.rootMidi + profile.scaleOffsets[scaleIdx % profile.scaleOffsets.length];
        this.scheduleOsc(
          ctx,
          this.procNextTime,
          midiToHz(midi),
          stepDur * (profile.isBattle ? 0.72 : 1.25),
          profile.leadWave,
          profile.isBattle ? 0.24 : 0.22,
        );
      }

      // Warm chord pad / bass anchor every 4 steps
      if (idx % 4 === 0) {
        const barIdx = Math.floor(idx / 4) % profile.bassRoots.length;
        const bassMidi = profile.bassRoots[barIdx];
        this.scheduleOsc(
          ctx,
          this.procNextTime,
          midiToHz(bassMidi),
          stepDur * 3.6,
          profile.isBattle ? 'sawtooth' : 'sine',
          profile.isBattle ? 0.2 : 0.28,
        );
        this.scheduleOsc(
          ctx,
          this.procNextTime,
          midiToHz(bassMidi + 12 + (profile.isBattle ? 3 : 4)),
          stepDur * 3.4,
          profile.padWave,
          0.11,
        );
      }

      // Subtle rhythmic pulse on battle tracks
      if (profile.isBattle && idx % 2 === 0) {
        const pulseMidi = profile.bassRoots[0] + (idx % 4 === 0 ? 0 : 12);
        this.scheduleOsc(
          ctx,
          this.procNextTime,
          midiToHz(pulseMidi),
          stepDur * 0.45,
          'triangle',
          0.16,
        );
      }

      this.procNextTime += stepDur;
      this.procStep = (this.procStep + 1) % profile.pattern.length;
    }
  }

  private scheduleOsc(
    ctx: AudioContext,
    time: number,
    freq: number,
    dur: number,
    wave: OscillatorType,
    peak: number,
  ): void {
    if (!this.masterGain) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, time);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(peak, time + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    } catch {
      // Ignore oscillator scheduling failures
    }
  }

  private async tryStartLyriaBuffer(entry: MusicManifestEntry, seq: number): Promise<boolean> {
    if (!entry.populated || typeof fetch !== 'function') return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;

    try {
      let decoded = this.bufferCache.get(entry.url);
      if (decoded) {
        // Refresh LRU recency
        this.bufferCache.delete(entry.url);
        this.bufferCache.set(entry.url, decoded);
      } else {
        const res = await fetch(entry.url);
        if (!res.ok) return false;
        const ab = await res.arrayBuffer();
        decoded = await ctx.decodeAudioData(ab);
        this.bufferCache.set(entry.url, decoded);
        while (this.bufferCache.size > this.maxCachedBuffers) {
          const oldestKey = this.bufferCache.keys().next().value;
          if (oldestKey === undefined) break;
          this.bufferCache.delete(oldestKey);
        }
      }
      if (seq !== this.playSeq || !this.isPlaying || this.isPaused || this.muted || !this.masterGain) {
        return false;
      }

      this.stopActiveAudioNodes();
      const source = ctx.createBufferSource();
      source.buffer = decoded;
      source.loop = true;
      source.connect(this.masterGain);
      source.start(0);
      this.bufferSource = source;
      this.activeSource = 'lyria';
      return true;
    } catch {
      return false;
    }
  }

  public async playSlot(slotId: MusicSlotId): Promise<void> {
    this.bindLifecycleListeners();
    const seq = ++this.playSeq;
    this.currentSlot = slotId;
    this.isPlaying = true;
    this.isPaused = typeof document !== 'undefined' ? Boolean(document.hidden) : false;
    this.pausedByVisibility = this.isPaused;

    await this.loadManifest();
    if (seq !== this.playSeq || !this.isPlaying) return;

    const entry = this.manifest[slotId] ?? DEFAULT_MANIFEST[slotId];

    // Zero-404 invariant: ONLY fetch external audio when manifest explicitly marks populated: true
    if (entry.populated) {
      const ok = await this.tryStartLyriaBuffer(entry, seq);
      if (ok) {
        this.applyMasterGain();
        return;
      }
      if (seq !== this.playSeq || !this.isPlaying) return;
    }

    this.startProceduralLoop(slotId);
    this.applyMasterGain();
  }

  public stop(): void {
    this.playSeq += 1;
    this.isPlaying = false;
    this.isPaused = false;
    this.pausedByVisibility = false;
    this.currentSlot = null;
    this.activeSource = 'none';
    this.stopActiveAudioNodes();
  }

  private pauseInternal(): void {
    if (!this.isPlaying) return;
    this.isPaused = true;
    this.stopActiveAudioNodes();
    this.applyMasterGain();
  }

  public pause(): void {
    this.pausedByVisibility = false;
    this.pauseInternal();
  }

  public resume(): void {
    if (!this.isPlaying || !this.currentSlot) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    this.isPaused = false;
    if (this.muted) return;

    const slot = this.currentSlot;
    const entry = this.manifest[slot] ?? DEFAULT_MANIFEST[slot];
    if (entry.populated) {
      const seq = ++this.playSeq;
      void this.tryStartLyriaBuffer(entry, seq).then((ok) => {
        if (!ok && seq === this.playSeq && this.isPlaying && !this.isPaused) {
          this.startProceduralLoop(slot);
        }
      });
    } else {
      this.startProceduralLoop(slot);
    }
    this.applyMasterGain();
  }

  public duck(factor: number): void {
    this.duckFactor = Number.isFinite(factor) ? Math.max(0, Math.min(1, factor)) : 1.0;
    this.applyMasterGain();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopActiveAudioNodes();
      this.applyMasterGain();
    } else if (this.isPlaying && !this.isPaused && this.currentSlot) {
      this.resume();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getStatus(): MusicStatus {
    return {
      currentSlot: this.currentSlot,
      isPlaying: this.isPlaying,
      isPaused: this.isPaused,
      isMuted: this.muted,
      duckFactor: this.duckFactor,
      source: this.activeSource,
      manifestLoaded: this.manifestLoaded,
      slotCount: ALL_MUSIC_SLOTS.length,
    };
  }
}

export const musicManager = new MusicManager();
