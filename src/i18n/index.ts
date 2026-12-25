import { en } from './en.ts';
import { ru } from './ru.ts';
import type { Locale, TranslationKey } from './types.ts';

export type { Locale, TranslationKey } from './types.ts';
export { ru, en };

const DICTIONARIES: Record<Locale, Record<TranslationKey, string>> = {
  ru,
  en,
};

export function t(
  locale: Locale,
  key: TranslationKey,
  params?: Record<string, string | number>,
): string {
  const dict = DICTIONARIES[locale] ?? DICTIONARIES.ru;
  let template = dict[key] ?? DICTIONARIES.ru[key] ?? key;

  if (params) {
    for (const [paramKey, value] of Object.entries(params)) {
      template = template.replaceAll(`{${paramKey}}`, String(value));
    }
  }

  return template;
}

export function detectInitialLocale(search?: string): Locale {
  const queryString =
    search ?? (typeof window !== 'undefined' ? window.location.search : '');
  if (queryString) {
    const params = new URLSearchParams(queryString);
    const langParam = params.get('lang');
    if (langParam === 'en' || langParam === 'ru') {
      return langParam;
    }
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const saved = window.localStorage.getItem('threecatsgatcha.locale');
      if (saved === 'en' || saved === 'ru') {
        return saved;
      }
    } catch {
      // Ignore storage restrictions
    }
  }

  return 'ru';
}
