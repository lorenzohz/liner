import { en } from './en';
import { ptBR } from './ptBR';
import type { AppLocale, DeviceLocaleEntry, TranslationKey, TranslationParams } from './types';

const DICTIONARIES: Record<AppLocale, Record<TranslationKey, string>> = {
  en,
  'pt-BR': ptBR,
};

export function normalizeAppLocale(raw: unknown): AppLocale | undefined {
  if (raw === 'pt-BR' || raw === 'en') return raw;
  return undefined;
}

export function resolveLocaleFromLocales(
  locales?: readonly DeviceLocaleEntry[] | null
): AppLocale {
  const first = locales?.[0];
  if (!first) return 'en';
  const code = first.languageCode?.trim().toLowerCase() ?? '';
  const tag = first.languageTag?.trim().toLowerCase() ?? '';
  if (code === 'pt' || tag === 'pt' || tag.startsWith('pt-') || tag.startsWith('pt_')) {
    return 'pt-BR';
  }
  return 'en';
}

/**
 * Detects device locale on first launch:
 * Portuguese (`pt`, `pt-BR`, `pt-PT`, etc.) -> 'pt-BR', otherwise 'en'.
 * Accepts an optional override list for deterministic unit testing.
 */
export function detectDeviceLocale(
  localesOverride?: readonly DeviceLocaleEntry[] | null
): AppLocale {
  if (localesOverride !== undefined) {
    return resolveLocaleFromLocales(localesOverride);
  }

  try {
    if (typeof require === 'function') {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const expoLoc = require('expo-localization') as {
        getLocales?: () => readonly DeviceLocaleEntry[];
      };
      if (typeof expoLoc?.getLocales === 'function') {
        const locales = expoLoc.getLocales();
        if (Array.isArray(locales) && locales.length > 0) {
          return resolveLocaleFromLocales(locales);
        }
      }
    }
  } catch {
    // Fall back to navigator / Intl when expo-localization native module is unavailable
  }

  try {
    if (typeof navigator !== 'undefined') {
      const navLang =
        (Array.isArray(navigator.languages) && navigator.languages[0]) || navigator.language;
      if (navLang) {
        return resolveLocaleFromLocales([{ languageTag: navLang }]);
      }
    }
  } catch {
    // Ignore global navigator access issues
  }

  return 'en';
}

export function translate(
  locale: AppLocale,
  key: TranslationKey,
  params?: TranslationParams
): string {
  const dict = DICTIONARIES[locale] ?? en;
  const template = dict[key] ?? en[key] ?? String(key);
  if (!params) return template;

  return template.replace(/\{\{(\w+)\}\}/g, (_match, paramName: string) => {
    const val = params[paramName];
    return val !== undefined && val !== null ? String(val) : '';
  });
}

export function formatRelativeTime(
  iso: string,
  locale: AppLocale,
  nowMs: number = Date.now()
): string {
  const parsed = new Date(iso);
  const ts = parsed.getTime();
  if (Number.isNaN(ts)) return '';

  const diffMs = Math.max(0, nowMs - ts);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) {
    return translate(locale, 'time.justNow');
  }
  if (mins < 60) {
    return translate(locale, 'time.minutesAgo', { n: mins });
  }
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) {
    return translate(locale, 'time.hoursAgo', { n: hrs });
  }
  const days = Math.floor(hrs / 24);
  if (days < 30) {
    return translate(locale, 'time.daysAgo', { n: days });
  }

  return formatDate(parsed, locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatNumber(
  value: number,
  locale: AppLocale,
  options?: Intl.NumberFormatOptions
): string {
  try {
    return new Intl.NumberFormat(locale, options).format(value);
  } catch {
    return String(value);
  }
}

export function formatDate(
  isoOrDate: string | Date,
  locale: AppLocale,
  options?: Intl.DateTimeFormatOptions
): string {
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(locale, options).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function formatMonthYear(date: Date, locale: AppLocale): string {
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(locale, {
      month: 'long',
      year: 'numeric',
    })
      .format(date)
      .toUpperCase();
  } catch {
    const monthsEn = [
      'JANUARY',
      'FEBRUARY',
      'MARCH',
      'APRIL',
      'MAY',
      'JUNE',
      'JULY',
      'AUGUST',
      'SEPTEMBER',
      'OCTOBER',
      'NOVEMBER',
      'DECEMBER',
    ];
    return `${monthsEn[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
  }
}
