/// <reference types="node" />
import assert from 'node:assert/strict';
import test from 'node:test';
import { en } from '@/i18n/en';
import {
  detectDeviceLocale,
  formatMonthYear,
  formatNumber,
  formatRelativeTime,
  normalizeAppLocale,
  resolveLocaleFromLocales,
  translate,
} from '@/i18n/locale';
import { ptBR } from '@/i18n/ptBR';
import type { DeviceLocaleEntry, TranslationKey } from '@/i18n/types';

function extractPlaceholders(text: string): string[] {
  const matches = text.match(/\{\{(\w+)\}\}/g) ?? [];
  return Array.from(new Set(matches.map((m) => m.slice(2, -2)))).sort();
}

function setMockLocales(locales: DeviceLocaleEntry[]): void {
  (globalThis as Record<string, unknown>).__MOCK_LOCALES__ = locales;
}

test('en and ptBR dictionaries have 100% key parity, non-empty values, and matching placeholders', () => {
  const enKeys = Object.keys(en).sort();
  const ptKeys = Object.keys(ptBR).sort();

  assert.deepEqual(ptKeys, enKeys, 'en and ptBR must contain the exact same translation keys');
  assert.ok(enKeys.length > 200, 'Expected substantial translation dictionary coverage');

  for (const key of enKeys as TranslationKey[]) {
    const enVal = en[key];
    const ptVal = ptBR[key];

    assert.equal(typeof enVal, 'string', `en["${key}"] must be a string`);
    assert.equal(typeof ptVal, 'string', `ptBR["${key}"] must be a string`);
    assert.ok(enVal.trim().length > 0, `en["${key}"] must be non-empty`);
    assert.ok(ptVal.trim().length > 0, `ptBR["${key}"] must be non-empty`);

    assert.deepEqual(
      extractPlaceholders(ptVal),
      extractPlaceholders(enVal),
      `Placeholder mismatch for key "${key}"`
    );
  }
});

test('resolveLocaleFromLocales and detectDeviceLocale map Portuguese locales to pt-BR and others to en', () => {
  const cases: {
    name: string;
    locales: DeviceLocaleEntry[] | null | undefined;
    expected: 'pt-BR' | 'en';
  }[] = [
    { name: 'pt-BR', locales: [{ languageCode: 'pt', languageTag: 'pt-BR' }], expected: 'pt-BR' },
    { name: 'pt-PT', locales: [{ languageCode: 'pt', languageTag: 'pt-PT' }], expected: 'pt-BR' },
    { name: 'pt', locales: [{ languageCode: 'pt', languageTag: 'pt' }], expected: 'pt-BR' },
    { name: 'pt_BR tag only', locales: [{ languageTag: 'pt_BR' }], expected: 'pt-BR' },
    { name: 'en-US', locales: [{ languageCode: 'en', languageTag: 'en-US' }], expected: 'en' },
    { name: 'fr-FR', locales: [{ languageCode: 'fr', languageTag: 'fr-FR' }], expected: 'en' },
    { name: 'empty array', locales: [], expected: 'en' },
    { name: 'null', locales: null, expected: 'en' },
    { name: 'undefined', locales: undefined, expected: 'en' },
  ];

  for (const c of cases) {
    assert.equal(resolveLocaleFromLocales(c.locales), c.expected, `resolveLocaleFromLocales(${c.name})`);
    if (c.locales !== undefined) {
      assert.equal(detectDeviceLocale(c.locales), c.expected, `detectDeviceLocale(${c.name})`);
    }
  }

  // Test detectDeviceLocale() reading mocked expo-localization module
  setMockLocales([{ languageCode: 'pt', languageTag: 'pt-BR' }]);
  assert.equal(detectDeviceLocale(), 'pt-BR');

  setMockLocales([{ languageCode: 'pt', languageTag: 'pt-PT' }]);
  assert.equal(detectDeviceLocale(), 'pt-BR');

  setMockLocales([{ languageCode: 'pt', languageTag: 'pt' }]);
  assert.equal(detectDeviceLocale(), 'pt-BR');

  setMockLocales([{ languageCode: 'en', languageTag: 'en-US' }]);
  assert.equal(detectDeviceLocale(), 'en');

  setMockLocales([{ languageCode: 'fr', languageTag: 'fr-FR' }]);
  assert.equal(detectDeviceLocale(), 'en');
});

test('normalizeAppLocale validates only supported app locales', () => {
  assert.equal(normalizeAppLocale('pt-BR'), 'pt-BR');
  assert.equal(normalizeAppLocale('en'), 'en');
  assert.equal(normalizeAppLocale('pt-PT'), undefined);
  assert.equal(normalizeAppLocale(null), undefined);
  assert.equal(normalizeAppLocale(undefined), undefined);
});

test('translate interpolates placeholders accurately in en and pt-BR', () => {
  assert.equal(translate('en', 'tabs.home'), 'Home');
  assert.equal(translate('pt-BR', 'tabs.home'), 'Início');

  assert.equal(
    translate('en', 'onboarding.step', { step: 2 }),
    'DECK SETUP · STEP 2/3'
  );
  assert.equal(
    translate('pt-BR', 'onboarding.step', { step: 2 }),
    'AJUSTE DO DECK · PASSO 2/3'
  );

  assert.equal(
    translate('en', 'artist.metaStats', { albums: 4, tracks: 12 }),
    '4 albums · 12 tracks'
  );
  assert.equal(
    translate('pt-BR', 'artist.metaStats', { albums: 4, tracks: 12 }),
    '4 álbuns · 12 faixas'
  );
});

test('formatRelativeTime formats seconds, minutes, hours, days, and >=30d dates in both locales', () => {
  const now = Date.UTC(2026, 11, 15, 12, 0, 0);

  assert.equal(
    formatRelativeTime(new Date(now - 20_000).toISOString(), 'en', now),
    'Just now'
  );
  assert.equal(
    formatRelativeTime(new Date(now - 20_000).toISOString(), 'pt-BR', now),
    'Agora mesmo'
  );

  assert.equal(
    formatRelativeTime(new Date(now - 14 * 60_000).toISOString(), 'en', now),
    '14m ago'
  );
  assert.equal(
    formatRelativeTime(new Date(now - 14 * 60_000).toISOString(), 'pt-BR', now),
    'há 14 min'
  );

  assert.equal(
    formatRelativeTime(new Date(now - 3 * 3_600_000).toISOString(), 'en', now),
    '3h ago'
  );
  assert.equal(
    formatRelativeTime(new Date(now - 3 * 3_600_000).toISOString(), 'pt-BR', now),
    'há 3 h'
  );

  assert.equal(
    formatRelativeTime(new Date(now - 5 * 86_400_000).toISOString(), 'en', now),
    '5d ago'
  );
  assert.equal(
    formatRelativeTime(new Date(now - 5 * 86_400_000).toISOString(), 'pt-BR', now),
    'há 5 d'
  );

  const oldEn = formatRelativeTime(new Date(now - 45 * 86_400_000).toISOString(), 'en', now);
  const oldPt = formatRelativeTime(new Date(now - 45 * 86_400_000).toISOString(), 'pt-BR', now);
  assert.ok(oldEn.includes('2026') && !oldEn.includes('d ago'));
  assert.ok(oldPt.includes('2026') && !oldPt.includes('há '));

  assert.equal(formatRelativeTime('not-a-date', 'en', now), '');
});

test('formatNumber and formatMonthYear follow locale formatting rules', () => {
  assert.equal(formatNumber(1842, 'en'), '1,842');
  assert.equal(formatNumber(1842, 'pt-BR'), '1.842');

  const decDate = new Date(2026, 11, 15, 12, 0, 0);
  const enMonth = formatMonthYear(decDate, 'en');
  const ptMonth = formatMonthYear(decDate, 'pt-BR');

  assert.equal(enMonth, 'DECEMBER 2026');
  assert.ok(ptMonth.includes('DEZEMBRO') && ptMonth.includes('2026'), `Unexpected pt-BR month: ${ptMonth}`);
  assert.equal(formatMonthYear(new Date('invalid'), 'en'), '');
});
