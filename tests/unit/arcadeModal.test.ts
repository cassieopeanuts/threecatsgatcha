import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GAME_DISC_CATALOG,
  STARTER_DISC_ID,
} from '../../src/arcade/catalog.ts';
import { mountMiniGame } from '../../src/arcade/games/index.ts';
import { chiptune } from '../../src/audio/chiptune.ts';
import { createRng } from '../../src/core/rng.ts';
import { DiscCarousel3D } from '../../src/render3d/DiscCarousel3D.ts';
import { SharedSecondaryStage3D } from '../../src/render3d/stageManager.ts';
import { GameStore } from '../../src/state/gameState.ts';
import {
  openArcadeConsoleModal,
  unmountArcadeConsoleModal,
} from '../../src/ui/ArcadeConsoleModal.ts';

function createMockCanvas(): HTMLCanvasElement {
  return {
    width: 320,
    height: 260,
    style: {},
    getContext: () => null,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 320, height: 260 }),
    addEventListener: () => {},
    removeEventListener: () => {},
  } as unknown as HTMLCanvasElement;
}

class MockElement {
  public id = '';
  public className = '';
  public textContent = '';
  public disabled = false;
  public dataset: Record<string, string> = {};
  public style: Record<string, string> = {};
  public readonly children: MockElement[] = [];
  public readonly attrs = new Map<string, string>();
  public readonly listeners = new Map<string, Array<(ev: unknown) => void>>();
  public readonly classList = {
    add: () => {},
    remove: () => {},
    contains: () => false,
  };
  private _innerHTML = '';

  public get innerHTML(): string {
    return this._innerHTML;
  }

  public set innerHTML(html: string) {
    this._innerHTML = html;
    this.children.length = 0;
    const testIdRegex = /data-testid="([^"]+)"/g;
    let m: RegExpExecArray | null;
    while ((m = testIdRegex.exec(html)) !== null) {
      const child = new MockElement();
      child.attrs.set('data-testid', m[1]);
      if (m[1] === 'arcade-play-selected') {
        const disabledSlice = html.slice(Math.max(0, m.index - 80), m.index + 160);
        child.disabled = /\bdisabled\b/.test(disabledSlice);
      }
      this.children.push(child);
    }
    if (html.includes('id="arcade-game-canvas"')) {
      const canvas = createMockCanvas() as unknown as MockElement;
      canvas.id = 'arcade-game-canvas';
      this.children.push(canvas);
    }
  }

  public getBoundingClientRect() {
    return { left: 0, top: 0, width: 340, height: 184 };
  }

  public addEventListener(ev: string, fn: (ev: unknown) => void): void {
    const arr = this.listeners.get(ev) ?? [];
    arr.push(fn);
    this.listeners.set(ev, arr);
  }

  public removeEventListener(): void {}

  public trigger(ev: string, payload: unknown = {}): void {
    for (const fn of this.listeners.get(ev) ?? []) {
      fn({ target: this, currentTarget: this, preventDefault: () => {}, ...((payload as object) ?? {}) });
    }
  }

  public querySelector<T = MockElement>(selector: string): T | null {
    if (selector.startsWith('[data-testid="')) {
      const id = selector.slice('[data-testid="'.length, -2);
      return (this.children.find((c) => c.attrs.get('data-testid') === id) ?? null) as T | null;
    }
    if (selector.startsWith('#')) {
      const id = selector.slice(1);
      return (this.children.find((c) => c.id === id) ?? null) as T | null;
    }
    return null;
  }
}

describe('DiscCarousel3D, Upgraded Minigames & ArcadeConsoleModal', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    chiptune.stop();
  });

  it('DiscCarousel3D renders 6 PS1 game boxes (unlocked vs matte grey padlocked) and centers at 1.18x scale', () => {
    const carousel = new DiscCarousel3D();
    carousel.setItems(
      GAME_DISC_CATALOG,
      { [STARTER_DISC_ID]: { id: STARTER_DISC_ID, tier: 1 } },
      'en',
    );

    const metrics = carousel.getMetrics();
    expect(metrics.itemCount).toBe(6);
    expect(metrics.unlockedCount).toBe(1);
    expect(metrics.selectedIndex).toBe(0);
    expect(metrics.selectedDiscId).toBe(STARTER_DISC_ID);
    expect(metrics.centerBoxScale).toBeCloseTo(1.18, 2);

    const scene = carousel.getScene();
    // Unlocked starter disc has disc peek mesh and no padlock
    expect(scene.getObjectByName(`game-box-disc-peek-${STARTER_DISC_ID}`)).toBeDefined();
    expect(scene.getObjectByName(`game-box-padlock-${STARTER_DISC_ID}`)).toBeUndefined();

    // Locked disc has matte grey box + padlock emblem and no disc peek
    const lockedId = GAME_DISC_CATALOG[1].id;
    expect(scene.getObjectByName(`game-box-padlock-${lockedId}`)).toBeDefined();
    expect(scene.getObjectByName(`game-box-disc-peek-${lockedId}`)).toBeUndefined();
    const lockedCover = scene.getObjectByName(`game-box-cover-${lockedId}`) as THREE.Mesh;
    expect((lockedCover.material as THREE.MeshStandardMaterial).color.getHexString()).toBe('7b808c');

    // Step selection wraps cleanly and interpolates scale to 1.18
    carousel.stepIndex(1);
    expect(carousel.getSelectedIndex()).toBe(1);
    expect(carousel.getSelectedDisc()?.id).toBe(lockedId);

    for (let i = 0; i < 30; i++) {
      carousel.onUpdate(0.03, i * 0.03);
    }
    expect(carousel.getMetrics().centerBoxScale).toBeCloseTo(1.18, 1);

    carousel.stepIndex(-2);
    expect(carousel.getSelectedIndex()).toBe(5);

    expect(() => carousel.dispose()).not.toThrow();
  });

  it('mounts, starts chiptune, and destroys all 6 upgraded minigames cleanly', () => {
    vi.stubGlobal('window', {
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});

    for (const disc of GAME_DISC_CATALOG) {
      const canvas = createMockCanvas();
      const ctrl = mountMiniGame(disc.genre, canvas, {
        spinScoreTarget: disc.spinScoreTarget,
        locale: 'en',
        onScoreChange: () => {},
        onGameOver: () => {},
      });
      ctrl.start();
      expect(chiptune.getStatus().genre).toBe(disc.genre);
      expect(chiptune.getStatus().isPlaying).toBe(true);
      expect(ctrl.getScore()).toBe(0);
      ctrl.destroy();
      expect(chiptune.getStatus().isPlaying).toBe(false);
    }
  });

  it('ArcadeConsoleModal mounts 3D carousel hub, shows 3 lives & win-only reward, enforces lockout, and pauses/closes cleanly', () => {
    vi.stubGlobal('window', {
      location: { search: '', protocol: 'http:' },
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});

    const store = new GameStore({ rng: createRng(101), skipStorage: true, initialLocale: 'en' });
    store.unlockArcadeDemo();
    const snap = store.getSnapshot();

    const stage = new SharedSecondaryStage3D();
    const attachSpy = vi.spyOn(stage, 'attach').mockImplementation(() => {});
    const setPausedSpy = vi.spyOn(stage, 'setPaused');

    const root = new MockElement();
    const now = 1_700_000_000_000;
    let closedCount = 0;
    let modalClosedCount = 0;

    openArcadeConsoleModal(
      root as unknown as HTMLElement,
      snap,
      {
        onClose: () => {
          closedCount += 1;
        },
        onModalClosed: () => {
          modalClosedCount += 1;
        },
        onBeforeStartRun: (discId) => store.startArcadeRun(discId, now),
        onFinishGame: (discId, score, won) =>
          store.recordArcadeGameResult(discId, score, { won, nowMs: now + 500 }),
        onGoToGacha: () => {},
      },
      { stage, nowMs: () => now },
    );

    expect(attachSpy).toHaveBeenCalledTimes(1);
    expect(stage.getActiveMode()).toBe('arcade_carousel');
    expect(root.innerHTML).toContain('data-testid="arcade-carousel-host"');
    expect(root.innerHTML).toContain('data-testid="arcade-lives"');
    expect(root.innerHTML).toContain('3/3');
    expect(
      root.querySelector<MockElement>('[data-testid="arcade-win-reward"]')?.textContent,
    ).toContain('+1 Gacha Spin');

    // Step to next box via Next button
    root.querySelector<MockElement>('[data-testid="arcade-carousel-next"]')?.trigger('click');
    const titleEl = root.querySelector<MockElement>('[data-testid="arcade-selected-title"]');
    expect(titleEl?.textContent).toBe('Fish Rain');

    // Launch minigame -> invokes onBeforeStartRun (deducts 1 life) and pauses sharedStage
    root.querySelector<MockElement>('[data-testid="arcade-play-selected"]')?.trigger('click');
    expect(store.getSnapshot().arcadeLives).toBe(2);
    expect(setPausedSpy).toHaveBeenCalledWith(true);
    expect(root.innerHTML).toContain('data-testid="arcade-game-modal"');

    // Close modal -> calls onModalClosed & onClose and stops chiptune
    root.querySelector<MockElement>('[data-testid="arcade-back-discs-btn"]')?.trigger('click');
    root.querySelector<MockElement>('[data-testid="arcade-close-btn"]')?.trigger('click');
    expect(closedCount).toBe(1);
    expect(modalClosedCount).toBe(1);
    expect(chiptune.getStatus().isPlaying).toBe(false);

    // Locked state shows "Locked until tomorrow" countdown and disables play
    const lockedSnap = {
      ...store.getSnapshot(),
      locale: 'en' as const,
      arcadeLives: 0,
      arcadeLockedUntilMs: now + 3_600_000,
    };
    openArcadeConsoleModal(
      root as unknown as HTMLElement,
      lockedSnap,
      {
        onClose: () => {},
        onFinishGame: () => ({ coins: 0, spins: 0, isNewBest: false }),
        onGoToGacha: () => {},
      },
      { stage, nowMs: () => now },
    );
    expect(root.innerHTML).toContain('data-testid="arcade-lockout-banner"');
    expect(root.innerHTML).toContain('Locked until tomorrow');
    expect(root.innerHTML).toContain('01:00:00');
    expect(root.querySelector<MockElement>('[data-testid="arcade-play-selected"]')?.disabled).toBe(true);

    unmountArcadeConsoleModal(root as unknown as HTMLElement);
    stage.dispose();
  });
});
