import type { MiniGameGenre } from '../catalog.ts';
import { createFishRainGame } from './fishRain.ts';
import { createLaserPopGame } from './laserPop.ts';
import { createPawMemoryGame } from './pawMemory.ts';
import { createPurrBreakerGame } from './purrBreaker.ts';
import { createTowerStackGame } from './towerStack.ts';
import type { MiniGameController, MiniGameHooks } from './types.ts';
import { createYarnDashGame } from './yarnDash.ts';

export type { MiniGameController, MiniGameHooks } from './types.ts';

export function mountMiniGame(
  genre: MiniGameGenre,
  canvas: HTMLCanvasElement,
  hooks: MiniGameHooks,
): MiniGameController {
  switch (genre) {
    case 'runner':
      return createYarnDashGame(canvas, hooks);
    case 'catcher':
      return createFishRainGame(canvas, hooks);
    case 'reflex':
      return createLaserPopGame(canvas, hooks);
    case 'memory':
      return createPawMemoryGame(canvas, hooks);
    case 'stacker':
      return createTowerStackGame(canvas, hooks);
    case 'breaker':
      return createPurrBreakerGame(canvas, hooks);
  }
}
