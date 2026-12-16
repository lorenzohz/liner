import { useCallback, useMemo } from 'react';
import { useLinerStore } from '@/store/useLinerStore';
import {
  detectDeviceLocale,
  formatDate,
  formatMonthYear,
  formatNumber,
  formatRelativeTime,
  normalizeAppLocale,
  translate,
} from './locale';
import type { AppLocale, TranslationKey, TranslationParams } from './types';

export { translate } from './locale';
export type { AppLocale, TranslationKey, TranslationParams } from './types';

export function useAppLocale(): AppLocale {
  const storedLanguage = useLinerStore((s) => s.settings.language);
  return useMemo(
    () => normalizeAppLocale(storedLanguage) ?? detectDeviceLocale(),
    [storedLanguage]
  );
}

export function useTranslation() {
  const locale = useAppLocale();

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) => translate(locale, key, params),
    [locale]
  );

  const relTime = useCallback(
    (iso: string) => formatRelativeTime(iso, locale),
    [locale]
  );

  const num = useCallback(
    (value: number, options?: Intl.NumberFormatOptions) => formatNumber(value, locale, options),
    [locale]
  );

  const date = useCallback(
    (isoOrDate: string | Date, options?: Intl.DateTimeFormatOptions) =>
      formatDate(isoOrDate, locale, options),
    [locale]
  );

  const monthYear = useCallback(
    (d: Date) => formatMonthYear(d, locale),
    [locale]
  );

  return useMemo(
    () => ({
      locale,
      t,
      formatRelativeTime: relTime,
      formatNumber: num,
      formatDate: date,
      formatMonthYear: monthYear,
    }),
    [locale, t, relTime, num, date, monthYear]
  );
}
