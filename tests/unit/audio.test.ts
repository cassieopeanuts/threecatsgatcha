import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CHIPTUNE_TRACKS,
  ChiptuneEngine,
  chiptune,
  type ChiptuneGenre,
  type ChiptuneSfxKind,
} from '../../src/audio/chiptune.ts';
import {
  ALL_MUSIC_SLOTS,
  MusicManager,
  musicManager,
  type MusicManifest,
} from '../../src/audio/musicManager.ts';
import { sfx } from '../../src/audio/sfx.ts';

class MockAudioParam {
  public value = 0;
  public setValueAtTime(v: number): void {
    this.value = v;
  }
  public linearRampToValueAtTime(v: number): void {
    this.value = v;
  }
  public exponentialRampToValueAtTime(v: number): void {
    this.value = v;
  }
  public setTargetAtTime(v: number): void {
    this.value = v;
  }
  public cancelScheduledValues(): void {}
}

class MockGainNode {
  public readonly gain = new MockAudioParam();
  public connect(): void {}
  public disconnect(): void {}
}

class MockOscillatorNode {
  public type: OscillatorType = 'sine';
  public readonly frequency = new MockAudioParam();
  public connect(): void {}
  public start(): void {}
  public stop(): void {}
  public disconnect(): void {}
}

class MockBiquadFilterNode {
  public type: BiquadFilterType = 'highpass';
  public readonly frequency = new MockAudioParam();
  public connect(): void {}
}

class MockBufferSourceNode {
  public buffer: AudioBuffer | null = null;
  public loop = false;
  public connect(): void {}
  public start(): void {}
  public stop(): void {}
  public disconnect(): void {}
}

class MockAudioContext {
  public currentTime = 0;
  public sampleRate = 44100;
  public state: AudioContextState = 'running';
  public readonly destination = {};
  public oscCount = 0;

  public createGain(): GainNode {
    return new MockGainNode() as unknown as GainNode;
  }
  public createOscillator(): OscillatorNode {
    this.oscCount += 1;
    return new MockOscillatorNode() as unknown as OscillatorNode;
  }
  public createBiquadFilter(): BiquadFilterNode {
    return new MockBiquadFilterNode() as unknown as BiquadFilterNode;
  }
  public createBuffer(_ch: number, len: number, _sr: number): AudioBuffer {
    const arr = new Float32Array(len);
    return {
      getChannelData: () => arr,
    } as unknown as AudioBuffer;
  }
  public createBufferSource(): AudioBufferSourceNode {
    return new MockBufferSourceNode() as unknown as AudioBufferSourceNode;
  }
  public async decodeAudioData(): Promise<AudioBuffer> {
    return { duration: 1 } as unknown as AudioBuffer;
  }
  public async resume(): Promise<void> {
    this.state = 'running';
  }
  public async suspend(): Promise<void> {
    this.state = 'suspended';
  }
}

describe('Audio System: Manifest, MusicManager, Chiptune & SFX Mute Sync', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sfx.setMuted(false);
    musicManager.stop();
    chiptune.stop();
  });

  it('commits public/audio/music/manifest.json with all 15 populated Lyria MP3 tracks', () => {
    const raw = readFileSync(
      resolve(process.cwd(), 'public/audio/music/manifest.json'),
      'utf8',
    );
    const manifest = JSON.parse(raw) as MusicManifest;

    expect(Object.keys(manifest).sort()).toEqual([...ALL_MUSIC_SLOTS].sort());
    expect(ALL_MUSIC_SLOTS).toHaveLength(15);

    for (const slot of ALL_MUSIC_SLOTS) {
      const entry = manifest[slot];
      expect(entry.url).toBe(`./audio/music/${slot}.mp3`);
      expect(entry.populated).toBe(true);
      const mp3Path = resolve(process.cwd(), `public/audio/music/${slot}.mp3`);
      expect(existsSync(mp3Path)).toBe(true);
      expect(statSync(mp3Path).size).toBeGreaterThan(100_000);
      expect(entry.title.length).toBeGreaterThan(2);
      expect(entry.bpm).toBeGreaterThanOrEqual(70);
      expect(entry.mood.length).toBeGreaterThan(2);
    }
  });

  it('MusicManager runs safely in Node/Vitest, never fetches unpopulated tracks, and supports pause/resume/duck/mute', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const mgr = new MusicManager();
    await mgr.playSlot('biome_1');

    // Zero-404 invariant: no speculative fetches when populated is false
    expect(fetchSpy).not.toHaveBeenCalled();

    let status = mgr.getStatus();
    expect(status.currentSlot).toBe('biome_1');
    expect(status.isPlaying).toBe(true);
    expect(status.isPaused).toBe(false);
    expect(status.source).toBe('procedural');
    expect(status.slotCount).toBe(15);

    mgr.duck(0.25);
    expect(mgr.getStatus().duckFactor).toBeCloseTo(0.25, 5);

    mgr.pause();
    expect(mgr.getStatus().isPaused).toBe(true);

    mgr.resume();
    expect(mgr.getStatus().isPaused).toBe(false);

    mgr.setMuted(true);
    expect(mgr.isMuted()).toBe(true);
    mgr.setMuted(false);
    expect(mgr.isMuted()).toBe(false);

    mgr.stop();
    status = mgr.getStatus();
    expect(status.isPlaying).toBe(false);
    expect(status.currentSlot).toBeNull();
    expect(status.source).toBe('none');
  });

  it('MusicManager handles visibilitychange and fetches external audio ONLY when manifest marks populated: true', async () => {
    const listeners = new Map<string, Array<() => void>>();
    const docMock = {
      hidden: false,
      addEventListener: (ev: string, fn: () => void) => {
        const list = listeners.get(ev) ?? [];
        list.push(fn);
        listeners.set(ev, list);
      },
    };
    const winMock = {
      location: { protocol: 'http:' },
      AudioContext: MockAudioContext,
      addEventListener: () => {},
    };

    const manifestRaw = readFileSync(
      resolve(process.cwd(), 'public/audio/music/manifest.json'),
      'utf8',
    );
    const parsedManifest = JSON.parse(manifestRaw) as MusicManifest;
    parsedManifest.home.populated = false;
    parsedManifest.battle_6.populated = true;

    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('manifest.json')) {
        return new Response(JSON.stringify(parsedManifest), { status: 200 });
      }
      if (url.includes('battle_6.mp3')) {
        return new Response(new Uint8Array([1, 2, 3, 4]).buffer, { status: 200 });
      }
      return new Response(null, { status: 404 });
    });

    vi.stubGlobal('document', docMock);
    vi.stubGlobal('window', winMock);
    vi.stubGlobal('fetch', fetchMock);

    const mgr = new MusicManager();

    // Unpopulated slot: fetches manifest.json once, NEVER fetches home.mp3
    await mgr.playSlot('home');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('./audio/music/manifest.json');
    expect(mgr.getStatus().source).toBe('procedural');

    // Populated slot: fetches battle_6.mp3 and plays via 'lyria' source
    await mgr.playSlot('battle_6');
    expect(fetchMock).toHaveBeenCalledWith('./audio/music/battle_6.mp3');
    expect(mgr.getStatus().source).toBe('lyria');

    // visibilitychange -> hidden pauses; visible resumes
    docMock.hidden = true;
    for (const fn of listeners.get('visibilitychange') ?? []) fn();
    expect(mgr.getStatus().isPaused).toBe(true);

    docMock.hidden = false;
    for (const fn of listeners.get('visibilitychange') ?? []) fn();
    expect(mgr.getStatus().isPaused).toBe(false);

    mgr.stop();
  });

  it('ChiptuneEngine defines 6 distinct genre tracks + SFX and handles visibilitychange & Node guards', () => {
    const genres: ChiptuneGenre[] = [
      'runner',
      'catcher',
      'reflex',
      'memory',
      'stacker',
      'breaker',
    ];
    const titles = new Set<string>();
    for (const g of genres) {
      const track = CHIPTUNE_TRACKS[g];
      expect(track).toBeDefined();
      expect(track.genre).toBe(g);
      expect(track.bpm).toBeGreaterThanOrEqual(100);
      expect(track.leadSteps).toHaveLength(16);
      expect(track.bassSteps).toHaveLength(16);
      expect(track.arpSteps).toHaveLength(16);
      expect(track.drumSteps).toHaveLength(16);
      titles.add(track.title);
    }
    expect(titles.size).toBe(6);

    // Safe in Node without WebAudio
    const engine = new ChiptuneEngine();
    for (const g of genres) {
      engine.start(g);
      expect(engine.getStatus().genre).toBe(g);
      expect(engine.getStatus().isPlaying).toBe(true);
    }
    const sfxKinds: ChiptuneSfxKind[] = ['jump', 'collect', 'hit', 'match', 'win', 'lose'];
    for (const k of sfxKinds) {
      expect(() => engine.playChiptuneSfx(k)).not.toThrow();
    }
    engine.stop();
    expect(engine.getStatus().isPlaying).toBe(false);

    // With MockAudioContext + visibilitychange
    const listeners = new Map<string, Array<() => void>>();
    const docMock = {
      hidden: false,
      addEventListener: (ev: string, fn: () => void) => {
        const list = listeners.get(ev) ?? [];
        list.push(fn);
        listeners.set(ev, list);
      },
    };
    const mockCtx = new MockAudioContext();
    vi.stubGlobal('document', docMock);
    vi.stubGlobal('window', {
      AudioContext: class {
        constructor() {
          return mockCtx;
        }
      },
    });

    const browserEngine = new ChiptuneEngine();
    browserEngine.start('breaker');
    expect(mockCtx.oscCount).toBeGreaterThan(0);
    browserEngine.playChiptuneSfx('win');

    docMock.hidden = true;
    for (const fn of listeners.get('visibilitychange') ?? []) fn();
    expect(browserEngine.getStatus().isPaused).toBe(true);

    docMock.hidden = false;
    for (const fn of listeners.get('visibilitychange') ?? []) fn();
    expect(browserEngine.getStatus().isPaused).toBe(false);

    browserEngine.stop();
  });

  it('sfx.setMuted() synchronizes mute state with musicManager and chiptune', () => {
    sfx.setMuted(true);
    expect(sfx.isMuted()).toBe(true);
    expect(musicManager.isMuted()).toBe(true);
    expect(chiptune.isMuted()).toBe(true);

    sfx.setMuted(false);
    expect(sfx.isMuted()).toBe(false);
    expect(musicManager.isMuted()).toBe(false);
    expect(chiptune.isMuted()).toBe(false);
  });
});
