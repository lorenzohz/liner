/// <reference types="node" />
import assert from 'node:assert/strict';
import test from 'node:test';
import type { DeviceLocaleEntry } from '@/i18n/types';

const g = globalThis as Record<string, unknown>;

function resetMocks(locales: DeviceLocaleEntry[], initialStorage?: Map<string, string>): void {
  g.__MOCK_LOCALES__ = locales;
  g.__MOCK_STORAGE__ = initialStorage ?? new Map<string, string>();
  g.__MOCK_SUPABASE_CLIENT__ = undefined;
}

async function flushAsync(ms = 20): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, ms));
}

async function loadFreshStore(caseName: string) {
  const mod = (await import(
    `../src/store/useLinerStore.ts?storeCase=${encodeURIComponent(caseName)}`
  )) as typeof import('@/store/useLinerStore');

  if (!mod.useLinerStore.persist.hasHydrated()) {
    await new Promise<void>((resolve) => {
      const unsub = mod.useLinerStore.persist.onFinishHydration(() => {
        unsub();
        resolve();
      });
    });
  }
  return mod;
}

test('store initializes settings.language from mocked expo-localization when no preference is saved', async () => {
  resetMocks([{ languageCode: 'pt', languageTag: 'pt-BR' }]);
  const { useLinerStore: ptStore } = await loadFreshStore('init-pt-br');
  assert.equal(ptStore.getState().settings.language, 'pt-BR');

  resetMocks([{ languageCode: 'pt', languageTag: 'pt-PT' }]);
  const { useLinerStore: ptPtStore } = await loadFreshStore('init-pt-pt');
  assert.equal(ptPtStore.getState().settings.language, 'pt-BR');

  resetMocks([{ languageCode: 'en', languageTag: 'en-US' }]);
  const { useLinerStore: enStore } = await loadFreshStore('init-en-us');
  assert.equal(enStore.getState().settings.language, 'en');

  resetMocks([{ languageCode: 'fr', languageTag: 'fr-FR' }]);
  const { useLinerStore: frStore } = await loadFreshStore('init-fr-fr');
  assert.equal(frStore.getState().settings.language, 'en');

  // Legacy persisted payload missing settings.language falls back to device locale in merge
  const legacyStorage = new Map<string, string>([
    [
      'liner-app-store-v3',
      JSON.stringify({
        state: {
          settings: { themePreference: 'midnight' },
        },
        version: 0,
      }),
    ],
  ]);
  resetMocks([{ languageCode: 'pt', languageTag: 'pt-BR' }], legacyStorage);
  const { useLinerStore: upgradedStore } = await loadFreshStore('init-legacy-upgrade');
  assert.equal(upgradedStore.getState().settings.language, 'pt-BR');
  assert.equal(upgradedStore.getState().settings.themePreference, 'midnight');
});

test('setLanguage persists in AsyncStorage and survives re-hydration, signOutLocal, and enterDemoMode', async () => {
  const sharedStorage = new Map<string, string>();
  resetMocks([{ languageCode: 'en', languageTag: 'en-US' }], sharedStorage);

  const { useLinerStore: firstStore } = await loadFreshStore('persist-lang-1');
  assert.equal(firstStore.getState().settings.language, 'en');

  // Switch to pt-BR and verify persistence in mocked AsyncStorage
  firstStore.getState().setLanguage('pt-BR');
  await flushAsync();

  const rawSaved = sharedStorage.get('liner-app-store-v3');
  if (!rawSaved) {
    assert.fail('Expected Zustand persist payload in AsyncStorage');
  }
  const parsed = JSON.parse(rawSaved) as { state?: { settings?: { language?: string } } };
  assert.equal(parsed.state?.settings?.language, 'pt-BR');

  // Re-hydrate a new store instance even while device locale is en-US
  g.__MOCK_LOCALES__ = [{ languageCode: 'en', languageTag: 'en-US' }];
  const { useLinerStore: rehydratedStore } = await loadFreshStore('persist-lang-2');
  assert.equal(rehydratedStore.getState().settings.language, 'pt-BR');

  // Survives signOutLocal() and enterDemoMode()
  rehydratedStore.getState().signOutLocal();
  assert.equal(rehydratedStore.getState().settings.language, 'pt-BR');

  rehydratedStore.getState().enterDemoMode();
  assert.equal(rehydratedStore.getState().settings.language, 'pt-BR');

  // Switch back to en and verify re-hydration when device locale is pt-BR
  rehydratedStore.getState().setLanguage('en');
  await flushAsync();

  g.__MOCK_LOCALES__ = [{ languageCode: 'pt', languageTag: 'pt-BR' }];
  const { useLinerStore: thirdStore } = await loadFreshStore('persist-lang-3');
  assert.equal(thirdStore.getState().settings.language, 'en');
});

test('updateProfile updates avatarUrl & avatarBorderId and resolveDefaultFormat enforces locked formats', async () => {
  resetMocks([{ languageCode: 'en', languageTag: 'en-US' }]);
  const { useLinerStore } = await loadFreshStore('profile-and-format');
  const store = useLinerStore.getState();

  assert.equal(store.resolveDefaultFormat('album'), 'vinyl');
  assert.equal(store.resolveDefaultFormat('song'), 'cd');

  // Locked format invariant resists updateSettings overrides
  store.updateSettings({
    albumDefaultFormat: 'cd',
    songDefaultFormat: 'vinyl',
  });
  assert.equal(useLinerStore.getState().settings.albumDefaultFormat, 'vinyl');
  assert.equal(useLinerStore.getState().settings.songDefaultFormat, 'cd');

  const res = await store.updateProfile({
    avatarUrl: 'https://cdn.example.com/u1/avatar.jpg?v=123',
    avatarBorderId: 'vinyl-groove',
  });
  assert.equal(res.ok, true);
  assert.equal(
    useLinerStore.getState().profile.avatarUrl,
    'https://cdn.example.com/u1/avatar.jpg?v=123'
  );
  assert.equal(useLinerStore.getState().profile.avatarBorderId, 'vinyl-groove');
});

test('resolveCatalogItem resolves aliased IDs directly and after reconcileItemId on authenticated publish', async () => {
  resetMocks([{ languageCode: 'en', languageTag: 'en-US' }]);
  const prevUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.EXPO_PUBLIC_SUPABASE_KEY;

  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://mock.supabase.co';
  process.env.EXPO_PUBLIC_SUPABASE_KEY = 'mock-anon-key';

  const dbItemUuid = '11111111-1111-4111-8111-111111111111';
  const dbReviewUuid = '22222222-2222-4222-8222-222222222222';
  const mockUserUuid = '33333333-3333-4333-8333-333333333333';

  g.__MOCK_SUPABASE_CLIENT__ = {
    auth: {
      async getSession() {
        return { data: { session: null }, error: null };
      },
      async signOut() {
        return { error: null };
      },
    },
    from(table: string) {
      const targetId = table === 'catalog_items' ? dbItemUuid : dbReviewUuid;
      const chain: Record<string, unknown> = {
        upsert: () => chain,
        insert: () => chain,
        select: () => chain,
        eq: () => chain,
        single: async () => ({ data: { id: targetId }, error: null }),
        maybeSingle: async () => ({ data: { id: targetId }, error: null }),
      };
      return chain;
    },
    rpc: async () => ({
      data: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
      error: null,
    }),
  };

  try {
    const { useLinerStore, resolveCatalogItem } = await loadFreshStore('reconcile-alias-e2e');

    // Direct helper verification: multi-hop alias & cycle safety
    const sampleCatalog = useLinerStore.getState().catalog;
    const directHit = resolveCatalogItem(
      sampleCatalog,
      { 'itunes:100': 'spotify:200', 'spotify:200': 'alb-amber-static' },
      'itunes:100'
    );
    assert.equal(directHit?.id, 'alb-amber-static');
    assert.equal(resolveCatalogItem(sampleCatalog, { a: 'b', b: 'a' }, 'a'), undefined);
    assert.equal(resolveCatalogItem(sampleCatalog, {}, null), undefined);

    // End-to-end reconcileItemId triggered by authenticated publishReview
    useLinerStore.setState({
      authMode: 'authenticated',
      authUserId: mockUserUuid,
      schemaMissing: false,
    });

    const pub = await useLinerStore.getState().publishReview({
      itemId: 'alb-amber-static',
      rating: 4.5,
      format: 'vinyl',
      body: 'Crystal clear pressing.',
      privacy: 'public',
      commentPolicy: 'friends',
    });

    assert.equal(pub.ok, true);
    assert.equal(pub.review?.id, dbReviewUuid);
    assert.equal(pub.review?.itemId, dbItemUuid);

    const after = useLinerStore.getState();
    assert.equal(after.itemIdAliases['alb-amber-static'], dbItemUuid);

    // Old ID 'alb-amber-static' still resolves via itemIdAliases to reconciled UUID item
    const resolved = resolveCatalogItem(after.catalog, after.itemIdAliases, 'alb-amber-static');
    assert.equal(resolved?.id, dbItemUuid);
    assert.equal(resolved?.title, 'Amber Static');
    assert.ok(after.profile.topFourItemIds.includes(dbItemUuid));
    assert.equal(after.profile.topFourItemIds.includes('alb-amber-static'), false);
  } finally {
    g.__MOCK_SUPABASE_CLIENT__ = undefined;
    if (prevUrl === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    else process.env.EXPO_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_KEY;
    else process.env.EXPO_PUBLIC_SUPABASE_KEY = prevKey;
  }
});
