import type { en } from './en';

export type AppLocale = 'pt-BR' | 'en';

export type TranslationKey = keyof typeof en;

export type TranslationParams = Record<string, string | number>;

export interface DeviceLocaleEntry {
  languageCode?: string | null;
  languageTag?: string | null;
}
