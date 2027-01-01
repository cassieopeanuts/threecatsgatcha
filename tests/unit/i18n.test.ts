import { describe, expect, it } from 'vitest';
import { createRng } from '../../src/core/rng.ts';
import { CAT_CATALOG } from '../../src/gacha/catalog.ts';
import { FURNISHING_CATALOG, HOME_CATALOG } from '../../src/home/catalog.ts';
import { detectInitialLocale, en, ru, t } from '../../src/i18n/index.ts';
import type { TranslationKey } from '../../src/i18n/types.ts';
import { GameStore } from '../../src/state/gameState.ts';

function extractPlaceholders(template: string): string[] {
  const matches = template.match(/\{([a-zA-Z0-9_]+)\}/g) ?? [];
  return Array.from(new Set(matches)).sort();
}

describe('i18n RU / EN parity and GameStore locale switching', () => {
  it('has 100% key parity between ru and en dictionaries including all 27 cats, 4 homes, 15 furnishings, roulette, and Cat Home keys', () => {
    const ruKeys = Object.keys(ru).sort();
    const enKeys = Object.keys(en).sort();
    expect(ruKeys.length).toBeGreaterThan(0);
    expect(enKeys).toEqual(ruKeys);

    const requiredKeys: TranslationKey[] = [
      'nav.home',
      'hud.coins',
      'hud.homeBonus',
      'hud.levelUpper',
      'hud.movesColon',
      'hud.scoreColon',
      'hud.pawCharge',
      'hud.catPower',
      'hud.openCollection',
      'hud.levelLocked',
      'hud.levelCleared',
      'hud.openMenu',
      'menu.title',
      'menu.close',
      'menu.levelLabel',
      'menu.actionsTitle',
      'menu.homeBonusesActive',
      'menu.homeBonusesNone',
      'menu.visitHome',
      'menu.visitGacha',
      'menu.languageLabel',
      'gacha.spinWheel',
      'gacha.spinning',
      'gacha.buySpinCoins',
      'gacha.itemType.cat',
      'gacha.itemType.furniture',
      'gacha.itemType.scratcher',
      'gacha.itemType.toy',
      'gacha.itemType.home',
      'gacha.duplicateCoins',
      'gacha.tierUp',
      'gacha.goToHome',
      'home.title',
      'home.comfort',
      'home.homesTitle',
      'home.slot.furn_left',
      'home.slot.furn_right',
      'home.slot.scratch_left',
      'home.slot.scratch_right',
      'home.slot.toy_center',
      'home.slot.toy_nook',
      'home.emptySlot',
      'home.place',
      'home.remove',
      'home.equipped',
      'home.lockedHint',
      'home.bonusMoves',
      'home.bonusScore',
      'home.bonusCoins',
      'home.bonusCharge',
      'home.bonusDiscount',
      'home.petToast.1',
      'home.petToast.2',
      'home.petToast.3',
      'home.inventoryTitle',
      'home.filter.all',
      'home.filter.furniture',
      'home.filter.scratcher',
      'home.filter.toy',
      'collection.filter.all',
      'collection.filter.owned',
      'collection.filter.locked',
      'hud.objective.clear_blocker',
      'hud.objective.trigger_special',
      'blocker.ice',
      'blocker.crate',
      'blocker.yarn_lock',
      'blocker.honey',
      'blocker.crust',
      'collection.unlockProgress',
      'collection.pawXp',
      'collection.powerRank',
      'collection.battleStats',
      'home.zoomLabel',
      'home.zoomToMap',
      'home.zoomToRoom',
      'home.returnToMap',
      'map.biomeLocked',
      'map.bossChallenge',
      'map.bossDefeated',
      'map.bossLocked',
      'map.enterHouse',
      'map.tapHint',
      'modal.bossGateTitle',
      'modal.challengeBoss',
      'menu.openMap',
      'menu.challengeBoss',
    ];
    for (const k of requiredKeys) {
      expect(ru[k]).toBeDefined();
      expect(en[k]).toBeDefined();
    }

    for (const cat of CAT_CATALOG) {
      expect(ru[cat.nameKey]).toBeDefined();
      expect(ru[cat.breedKey]).toBeDefined();
      expect(ru[cat.coatKey]).toBeDefined();
      expect(ru[cat.taglineKey]).toBeDefined();
      expect(ru[`cat.${cat.id}.lore` as TranslationKey]).toBeDefined();
      expect(en[`cat.${cat.id}.lore` as TranslationKey]).toBeDefined();
      expect(ru[cat.ability.nameKey]).toBeDefined();
      expect(ru[cat.ability.descriptionKey]).toBeDefined();
    }
    for (const home of HOME_CATALOG) {
      expect(ru[home.nameKey]).toBeDefined();
      expect(ru[home.descKey]).toBeDefined();
    }
    for (const item of FURNISHING_CATALOG) {
      expect(ru[item.nameKey]).toBeDefined();
      expect(ru[item.descKey]).toBeDefined();
    }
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
    expect(t('en', 'gacha.buySpinCoins', { cost: 100, count: 1 })).toContain('100');
    expect(t('ru', 'home.comfort', { comfort: 42 })).toContain('42');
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
