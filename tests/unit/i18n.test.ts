import { describe, expect, it } from 'vitest';
import { createRng } from '../../src/core/rng.ts';
import { detectInitialLocale, en, ru, t } from '../../src/i18n/index.ts';
import type { TranslationKey } from '../../src/i18n/types.ts';
import { GameStore } from '../../src/state/gameState.ts';

function extractPlaceholders(template: string): string[] {
  const matches = template.match(/\{([a-zA-Z0-9_]+)\}/g) ?? [];
  return Array.from(new Set(matches)).sort();
}

describe('i18n RU / EN parity and GameStore locale switching', () => {
  it('has 100% key parity between ru and en dictionaries', () => {
    const ruKeys = Object.keys(ru).sort();
    const enKeys = Object.keys(en).sort();
    expect(ruKeys.length).toBeGreaterThan(0);
    expect(enKeys).toEqual(ruKeys);
  });

  it('contains zero empty or whitespace-only translation strings in ru and en', () => {
    for (const key of Object.keys(ru) as TranslationKey[]) {
      expect(typeof ru[key]).toBe('string');
      expect(ru[key].trim().length, `Empty ru string for key: ${key}`).toBeGreaterThan(0);

      expect(typeof en[key]).toBe('string');
      expect(en[key].trim().length, `Empty en string for key: ${key}`).toBeGreaterThan(0);
    }
  });

  it('maintains identical {placeholder} variable sets across every key in ru and en', () => {
    for (const key of Object.keys(ru) as TranslationKey[]) {
      const ruVars = extractPlaceholders(ru[key]);
      const enVars = extractPlaceholders(en[key]);
      expect(enVars, `Placeholder mismatch for key: ${key}`).toEqual(ruVars);
    }
  });

  it('t() interpolates parameters and detectInitialLocale defaults to ru', () => {
    expect(detectInitialLocale('')).toBe('ru');
    expect(detectInitialLocale('?lang=en')).toBe('en');
    expect(detectInitialLocale('?lang=ru')).toBe('ru');

    expect(t('ru', 'hud.level', { level: 3 })).toBe('Уровень 3');
    expect(t('en', 'hud.level', { level: 3 })).toBe('Level 3');
    expect(t('en', 'collection.breedCoat', { breed: 'Tabby', coat: 'Ginger' })).toBe(
      'Tabby · Ginger',
    );
  });

  it('GameStore.toggleLocale() switches cleanly between ru and en', () => {
    const store = new GameStore({
      rng: createRng(1100),
      skipStorage: true,
      initialLocale: 'ru',
    });

    expect(store.getSnapshot().locale).toBe('ru');

    const firstToggle = store.toggleLocale();
    expect(firstToggle).toBe('en');
    expect(store.getSnapshot().locale).toBe('en');

    const secondToggle = store.toggleLocale();
    expect(secondToggle).toBe('ru');
    expect(store.getSnapshot().locale).toBe('ru');

    store.setLocale('en');
    expect(store.getSnapshot().locale).toBe('en');
  });
});
