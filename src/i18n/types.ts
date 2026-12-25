import type { ru } from './ru.ts';

export type Locale = 'ru' | 'en';
export type TranslationKey = keyof typeof ru;
