/// <reference types="node" />
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  AVATAR_BORDERS,
  normalizeAvatarBorderId,
} from '@/components/media/AvatarBorders';
import { en } from '@/i18n/en';
import {
  detectDeviceLocale,
  formatMonthYear,
  formatNumber,
  formatRelativeTime,
  resolveLocaleFromLocales,
  translate,
} from '@/i18n/locale';
import { ptBR } from '@/i18n/ptBR';
import type { DeviceLocaleEntry } from '@/i18n/types';
import {
  base64ToUint8Array,
  buildAvatarStoragePath,
  MAX_AVATAR_BYTES,
  validateAvatarCandidate,
} from '@/services/avatarService';
import type { CatalogItem, Review } from '@/types/liner';

const g = globalThis as Record<string, unknown>;

function resetEnvMocks(): void {
  g.__MOCK_LOCALES__ = [{ languageCode: 'en', languageTag: 'en-US' }];
  g.__MOCK_STORAGE__ = new Map<string, string>();
  g.__MOCK_SECURE_STORE__ = new Map<string, string>();
  g.__MOCK_PLATFORM_OS__ = 'android';
  g.__MOCK_SUPABASE_CLIENT__ = undefined;
  g.__MOCK_AUTH_SESSION__ = undefined;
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

function walkFiles(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.toLowerCase().endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

function makeCatalogItem(id: string, kind: 'album' | 'song' = 'album'): CatalogItem {
  return {
    id,
    externalId: id.split(':').slice(2).join(':') || id,
    provider: id.startsWith('spotify:') ? 'spotify' : 'apple_music',
    kind,
    title: 'Challenger Release',
    artist: 'Challenger Artist',
    year: 2026,
    durationLabel: kind === 'album' ? '42 min' : '03:45',
    genre: 'Shoegaze',
    coverSeed: 'amber',
    communityAvg: 4.0,
    communityCount: 1,
    ratingHistogram: [0, 0, 0, 0, 0, 0, 0, 1, 0, 0],
  };
}

// ============================================================================
// 1. LOCALIZATION & FORMATTING EDGES
// ============================================================================

test('Probe 1A: Locale detection handles pt-BR, pt-PT, pt-AO, en-US, and malformed/empty arrays', () => {
  assert.equal(resolveLocaleFromLocales([{ languageCode: 'pt', languageTag: 'pt-BR' }]), 'pt-BR');
  assert.equal(resolveLocaleFromLocales([{ languageCode: 'pt', languageTag: 'pt-PT' }]), 'pt-BR');
  assert.equal(resolveLocaleFromLocales([{ languageCode: 'pt', languageTag: 'pt-AO' }]), 'pt-BR');
  assert.equal(resolveLocaleFromLocales([{ languageCode: 'en', languageTag: 'en-US' }]), 'en');

  // Whitespace / uppercase / tag-only variants
  assert.equal(resolveLocaleFromLocales([{ languageCode: '  PT  ', languageTag: 'pt-AO' }]), 'pt-BR');
  assert.equal(resolveLocaleFromLocales([{ languageTag: 'pt_AO' }]), 'pt-BR');

  // Malformed / empty locale inputs
  assert.equal(resolveLocaleFromLocales([]), 'en');
  assert.equal(resolveLocaleFromLocales(null), 'en');
  assert.equal(resolveLocaleFromLocales(undefined), 'en');
  assert.equal(resolveLocaleFromLocales([{} as DeviceLocaleEntry]), 'en');
  assert.equal(
    resolveLocaleFromLocales([{ languageCode: '', languageTag: '' }]),
    'en'
  );
  assert.equal(
    resolveLocaleFromLocales([
      { languageCode: null as unknown as string, languageTag: null as unknown as string },
    ]),
    'en'
  );
  assert.equal(
    resolveLocaleFromLocales('pt-BR' as unknown as DeviceLocaleEntry[]),
    'en'
  );

  // detectDeviceLocale with empty mocked expo-localization array falls back to navigator or 'en'
  g.__MOCK_LOCALES__ = [];
  const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    Object.defineProperty(globalThis, 'navigator', {
      value: { language: 'en-US', languages: ['en-US'] },
      configurable: true,
    });
    assert.equal(detectDeviceLocale(), 'en');

    Object.defineProperty(globalThis, 'navigator', {
      value: { language: 'pt-AO', languages: ['pt-AO'] },
      configurable: true,
    });
    assert.equal(detectDeviceLocale(), 'pt-BR');

    Object.defineProperty(globalThis, 'navigator', {
      value: undefined,
      configurable: true,
    });
    assert.equal(detectDeviceLocale(), 'en');
  } finally {
    if (origNavDesc) {
      Object.defineProperty(globalThis, 'navigator', origNavDesc);
    }
  }
});

test('Probe 1B: translate interpolation edges (missing/extra/zero params) and formatRelativeTime future/negative ISO edges', () => {
  // Zero value must interpolate as "0", not ""
  assert.equal(translate('en', 'onboarding.step', { step: 0 }), 'DECK SETUP · STEP 0/3');
  // Extra params are ignored
  assert.equal(
    translate('pt-BR', 'onboarding.step', { step: 2, extra: 'ignored' }),
    'AJUSTE DO DECK · PASSO 2/3'
  );
  // Missing param in params object strips placeholder cleanly
  assert.equal(translate('en', 'onboarding.step', {}), 'DECK SETUP · STEP /3');
  // Invalid runtime locale falls back to en
  assert.equal(translate('fr' as 'en', 'tabs.home'), 'Home');

  const now = Date.UTC(2026, 11, 15, 12, 0, 0);
  // Future ISO dates clamp to Just now / Agora mesmo
  assert.equal(formatRelativeTime(new Date(now + 60_000).toISOString(), 'en', now), 'Just now');
  assert.equal(formatRelativeTime(new Date(now + 10 * 86_400_000).toISOString(), 'pt-BR', now), 'Agora mesmo');

  // Negative epoch (pre-1970) formats cleanly without throwing
  const pre1970 = formatRelativeTime('1969-07-20T20:17:00.000Z', 'pt-BR', now);
  assert.ok(pre1970.includes('1969'), `Expected formatted pre-1970 year, got: ${pre1970}`);

  // Invalid / empty dates
  assert.equal(formatRelativeTime('', 'en', now), '');
  assert.equal(formatRelativeTime('   ', 'pt-BR', now), '');
  assert.equal(formatRelativeTime('2026-13-45T99:99:99Z', 'en', now), '');

  // Locale number & month formatting
  assert.equal(formatNumber(0, 'pt-BR'), '0');
  assert.equal(formatNumber(12345.6, 'pt-BR'), '12.345,6');
  assert.ok(formatMonthYear(new Date(2026, 0, 15), 'pt-BR').includes('JANEIRO'));
});

test('Probe 1C: Every t(...) and translate(..., key) across src/app and src/components exists in en.ts and ptBR.ts', () => {
  const root = process.cwd();
  const files = [
    ...walkFiles(path.join(root, 'src', 'app'), ['.ts', '.tsx']),
    ...walkFiles(path.join(root, 'src', 'components'), ['.ts', '.tsx']),
    ...walkFiles(path.join(root, 'src', 'hooks'), ['.ts', '.tsx']),
    ...walkFiles(path.join(root, 'src', 'services'), ['.ts', '.tsx']),
    ...walkFiles(path.join(root, 'src', 'store'), ['.ts', '.tsx']),
  ];

  const enSet = new Set(Object.keys(en));
  const ptSet = new Set(Object.keys(ptBR));
  const missingKeys: string[] = [];

  const tCallRegex = /\bt\(\s*['"`]([^'"`${}]+)['"`]/g;
  const translateCallRegex = /\btranslate\([^,]+,\s*['"`]([^'"`${}]+)['"`]/g;

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    for (const regex of [tCallRegex, translateCallRegex]) {
      regex.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = regex.exec(content)) !== null) {
        const key = m[1];
        if (!enSet.has(key) || !ptSet.has(key)) {
          missingKeys.push(`${path.relative(root, file)}: "${key}"`);
        }
      }
    }
  }

  assert.deepEqual(missingKeys, [], `Raw/missing translation keys found: ${missingKeys.join(', ')}`);
});

// ============================================================================
// 2. AVATAR & BORDER EDGES
// ============================================================================

test('Probe 2A: Boundary file sizes (2097152 vs 2097153, NaN/Infinity) and spoofed/missing MIME types', () => {
  // Exact 2MB boundary
  assert.deepEqual(
    validateAvatarCandidate('image/jpeg', MAX_AVATAR_BYTES, 'file:///exact.jpg'),
    { ok: true, mimeType: 'image/jpeg' }
  );
  assert.deepEqual(
    validateAvatarCandidate('image/jpeg', MAX_AVATAR_BYTES + 1, 'file:///over.jpg'),
    { ok: false, errorKey: 'avatar.errTooLarge' }
  );

  // Spoofed MIME with innocent extension must be rejected
  assert.deepEqual(
    validateAvatarCandidate('text/plain', 500, 'file:///avatar.jpg'),
    { ok: false, errorKey: 'avatar.errInvalidMime' }
  );
  assert.deepEqual(
    validateAvatarCandidate('application/octet-stream', 500, 'file:///avatar.png'),
    { ok: false, errorKey: 'avatar.errInvalidMime' }
  );

  // Non-finite fileSize (NaN / Infinity) should not silently pass as valid size
  assert.deepEqual(
    validateAvatarCandidate('image/jpeg', Number.POSITIVE_INFINITY, 'file:///inf.jpg'),
    { ok: false, errorKey: 'avatar.errTooLarge' }
  );
});

test('Probe 2B-1: Path traversal hardening in buildAvatarStoragePath', () => {
  // Standard traversal
  assert.throws(() => buildAvatarStoragePath('../other'));
  assert.throws(() => buildAvatarStoragePath('a/b'));
  // Windows backslash / single-dot / null-byte traversal probes
  assert.throws(() => buildAvatarStoragePath('..\\other'));
  assert.throws(() => buildAvatarStoragePath('a\\b'));
  assert.throws(() => buildAvatarStoragePath('.'));
  assert.throws(() => buildAvatarStoragePath('user\0id'));
});

test('Probe 2B-2: Malformed base64 hardening in base64ToUint8Array', () => {
  // Malformed base64 probes
  assert.throws(() => base64ToUint8Array('!!!!'));
  // Length not divisible by 4
  assert.throws(() => base64ToUint8Array('AA'));
  // Padding '=' in non-terminal position
  assert.throws(() => base64ToUint8Array('AA=A'));
  // Non-ASCII character whose low byte collides with 'A' (0x0141 & 0xff === 0x41)
  assert.throws(() => base64ToUint8Array('\u0141AAA'));
});

test('Probe 2C: Unknown avatarBorderId normalization and zero AI raster images across src/ and assets/', () => {
  assert.equal(normalizeAvatarBorderId('unknown-border'), 'none');
  assert.equal(normalizeAvatarBorderId(''), 'none');
  assert.equal(normalizeAvatarBorderId('__proto__'), 'none');
  assert.equal(normalizeAvatarBorderId('constructor'), 'none');
  assert.equal(AVATAR_BORDERS.length, 14);

  const root = process.cwd();
  const srcFiles = walkFiles(path.join(root, 'src'), ['.ts', '.tsx', '.js', '.jsx']);
  const rasterRefs: string[] = [];
  const rasterPattern = /require\s*\([^)]*\.(png|jpe?g|webp|gif|bmp|avif)|from\s+['"][^'"]*\.(png|jpe?g|webp|gif|bmp|avif)['"]/i;

  for (const file of srcFiles) {
    const text = fs.readFileSync(file, 'utf8');
    if (rasterPattern.test(text)) {
      rasterRefs.push(path.relative(root, file));
    }
  }
  assert.deepEqual(rasterRefs, [], `Unexpected raster image imports in src/: ${rasterRefs.join(', ')}`);

  // Verify assets/ contains zero extra raster images beyond standard app icons in app.json
  const appJson = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')) as {
    expo?: {
      icon?: string;
      splash?: { image?: string };
      web?: { favicon?: string };
      android?: {
        adaptiveIcon?: {
          foregroundImage?: string;
          backgroundImage?: string;
          monochromeImage?: string;
        };
      };
    };
  };

  const allowedAssetBasenames = new Set<string>([
    'icon.png',
    'splash-icon.png',
    'favicon.png',
    'android-icon-foreground.png',
    'android-icon-background.png',
    'android-icon-monochrome.png',
  ]);
  for (const p of [
    appJson.expo?.icon,
    appJson.expo?.splash?.image,
    appJson.expo?.web?.favicon,
    appJson.expo?.android?.adaptiveIcon?.foregroundImage,
    appJson.expo?.android?.adaptiveIcon?.backgroundImage,
    appJson.expo?.android?.adaptiveIcon?.monochromeImage,
  ]) {
    if (p) allowedAssetBasenames.add(path.basename(p));
  }

  const assetRasters = walkFiles(path.join(root, 'assets'), [
    '.png',
    '.jpg',
    '.jpeg',
    '.webp',
    '.gif',
    '.bmp',
    '.avif',
  ]);
  const unexpectedAssets = assetRasters
    .map((f) => path.basename(f))
    .filter((name) => !allowedAssetBasenames.has(name));

  assert.deepEqual(
    unexpectedAssets,
    [],
    `Unexpected raster assets in assets/: ${unexpectedAssets.join(', ')}`
  );
});

// ============================================================================
// 3. STORE & CONCURRENCY / ROLLBACK EDGES
// ============================================================================

test('Probe 3A: createCollection tempId queue stress — update + addItem + reorder + delete while createCollectionRemote is pending', async () => {
  resetEnvMocks();
  const prevUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.EXPO_PUBLIC_SUPABASE_KEY;
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://mock.supabase.co';
  process.env.EXPO_PUBLIC_SUPABASE_KEY = 'mock-anon-key';

  const colUuid = '11111111-1111-4111-8111-111111111111';
  const itemUuid = '22222222-2222-4222-8222-222222222222';
  const userUuid = '33333333-3333-4333-8333-333333333333';

  let releaseCreate!: (v: { data: { id: string } | null; error: null }) => void;
  const createPromise = new Promise<{ data: { id: string } | null; error: null }>((resolve) => {
    releaseCreate = resolve;
  });

  const remoteLog: string[] = [];
  let deletedOnServer = false;

  g.__MOCK_SUPABASE_CLIENT__ = {
    auth: {
      async getSession() { return { data: { session: null }, error: null }; },
      async signOut() { return { error: null }; },
    },
    from(table: string) {
      let action = 'select';
      let eqId = '';
      const chain: Record<string, unknown> = {
        insert: () => {
          action = 'insert';
          return chain;
        },
        update: () => {
          action = 'update';
          return chain;
        },
        upsert: () => {
          action = 'upsert';
          return chain;
        },
        delete: () => {
          action = 'delete';
          return chain;
        },
        select: () => chain,
        eq: (col: string, val: string) => {
          if (col === 'id') eqId = val;
          return chain;
        },
        single: async () => {
          if (table === 'collections' && action === 'insert') {
            remoteLog.push('collections.insert:start');
            const res = await createPromise;
            remoteLog.push('collections.insert:done');
            return res;
          }
          return { data: { id: itemUuid }, error: null };
        },
        maybeSingle: async () => {
          if (table === 'catalog_items') {
            if (action === 'select') return { data: null, error: null };
            return { data: { id: itemUuid }, error: null };
          }
          return { data: null, error: null };
        },
        then: (onFulfilled: (v: { error: { message: string } | null }) => unknown) => {
          remoteLog.push(`${table}.${action}(${eqId})`);
          if (table === 'collections' && action === 'delete') {
            deletedOnServer = true;
            return Promise.resolve({ error: null }).then(onFulfilled);
          }
          if (table === 'collection_items' && deletedOnServer) {
            // Once deleted on server, inserting collection_items fails FK/RLS
            return Promise.resolve({
              error: { message: 'insert or update on table "collection_items" violates foreign key constraint' },
            }).then(onFulfilled);
          }
          return Promise.resolve({ error: null }).then(onFulfilled);
        },
      };
      return chain;
    },
  };

  try {
    const { useLinerStore } = await loadFreshStore('probe-3a-tempid-queue');
    const itunesItem = makeCatalogItem('itunes:album:123', 'album');
    const existingItem = makeCatalogItem('44444444-4444-4444-8444-444444444444', 'song');

    useLinerStore.setState({
      authMode: 'authenticated',
      authUserId: userUuid,
      schemaMissing: false,
      collections: [],
      catalog: [itunesItem, existingItem],
    });

    // Fire createCollection without awaiting
    const pCreate = useLinerStore.getState().createCollection('Initial', 'desc', true);
    const tempCol = useLinerStore.getState().collections[0];
    assert.ok(tempCol?.id.startsWith('col-'), 'Expected optimistic tempId collection');

    // Immediately queue update + addItem + reorder + delete while createCollectionRemote is still pending
    const pUpdate = useLinerStore.getState().updateCollection(tempCol.id, {
      title: 'Renamed',
      description: 'updated',
      isPublic: false,
    });
    const pAdd = useLinerStore.getState().addItemToCollection(tempCol.id, 'itunes:album:123');
    const pReorder = useLinerStore
      .getState()
      .reorderCollectionItems(tempCol.id, ['itunes:album:123', existingItem.id]);
    const pDelete = useLinerStore.getState().deleteCollection(tempCol.id);

    // Now resolve createCollectionRemote
    releaseCreate({ data: { id: colUuid }, error: null });

    await Promise.all([pCreate, pUpdate, pAdd, pReorder, pDelete]);

    // After deleteCollection completed, the collection MUST remain deleted (never resurrected by failed addItem/reorder rollback!)
    assert.equal(
      useLinerStore.getState().collections.length,
      0,
      `Deleted tempId collection was resurrected in store: ${JSON.stringify(useLinerStore.getState().collections)}`
    );
  } finally {
    g.__MOCK_SUPABASE_CLIENT__ = undefined;
    if (prevUrl === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    else process.env.EXPO_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_KEY;
    else process.env.EXPO_PUBLIC_SUPABASE_KEY = prevKey;
  }
});

test('Probe 3B: Failed createCollection does NOT allow queued addItemToCollection to resurrect tempId collection', async () => {
  resetEnvMocks();
  const prevUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.EXPO_PUBLIC_SUPABASE_KEY;
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://mock.supabase.co';
  process.env.EXPO_PUBLIC_SUPABASE_KEY = 'mock-anon-key';

  const userUuid = '33333333-3333-4333-8333-333333333333';
  let releaseCreate!: (v: { data: null; error: { code: string; message: string } }) => void;
  const createPromise = new Promise<{ data: null; error: { code: string; message: string } }>((resolve) => {
    releaseCreate = resolve;
  });

  g.__MOCK_SUPABASE_CLIENT__ = {
    auth: {
      async getSession() { return { data: { session: null }, error: null }; },
      async signOut() { return { error: null }; },
    },
    from() {
      const chain: Record<string, unknown> = {
        insert: () => chain,
        update: () => chain,
        select: () => chain,
        eq: () => chain,
        single: async () => createPromise,
      };
      return chain;
    },
  };

  try {
    const { useLinerStore } = await loadFreshStore('probe-3b-create-fail');
    const item = makeCatalogItem('itunes:album:123', 'album');
    useLinerStore.setState({
      authMode: 'authenticated',
      authUserId: userUuid,
      schemaMissing: false,
      collections: [],
      catalog: [item],
    });

    const pCreate = useLinerStore.getState().createCollection('Will Fail', 'desc', true);
    const tempColId = useLinerStore.getState().collections[0].id;
    const pAdd = useLinerStore.getState().addItemToCollection(tempColId, item.id);

    releaseCreate({ data: null, error: { code: '42501', message: 'permission denied' } });
    const [createRes, addRes] = await Promise.all([pCreate, pAdd]);

    assert.equal(createRes.ok, false);
    assert.equal(addRes.ok, false);
    assert.equal(
      useLinerStore.getState().collections.length,
      0,
      `Failed createCollection was resurrected by addItemToCollection rollback: ${JSON.stringify(useLinerStore.getState().collections)}`
    );
  } finally {
    g.__MOCK_SUPABASE_CLIENT__ = undefined;
    if (prevUrl === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    else process.env.EXPO_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_KEY;
    else process.env.EXPO_PUBLIC_SUPABASE_KEY = prevKey;
  }
});

test('Probe 3C: Network reject & 42501/23505 rollback tests for publishReview, toggleLike, updateProfile, toggleFollowUser', async () => {
  resetEnvMocks();
  const prevUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.EXPO_PUBLIC_SUPABASE_KEY;
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://mock.supabase.co';
  process.env.EXPO_PUBLIC_SUPABASE_KEY = 'mock-anon-key';

  const userUuid = '33333333-3333-4333-8333-333333333333';
  const itemUuid = '44444444-4444-4444-8444-444444444444';
  const revUuid1 = '55555555-5555-4555-8555-555555555555';
  const revUuid2 = '66666666-6666-4666-8666-666666666666';
  const targetUserUuid = '77777777-7777-4777-8777-777777777777';

  let mode: '42501' | '23505' | 'reject' | 'concurrent_like' = '42501';

  g.__MOCK_SUPABASE_CLIENT__ = {
    auth: {
      async getSession() { return { data: { session: null }, error: null }; },
      async signOut() { return { error: null }; },
    },
    from(table: string) {
      let reviewIdFilter = '';
      const chain: Record<string, unknown> = {
        insert: () => chain,
        upsert: (payload: Record<string, unknown>) => {
          if (table === 'review_reactions' && typeof payload.review_id === 'string') {
            reviewIdFilter = payload.review_id;
          }
          return chain;
        },
        update: () => chain,
        delete: () => chain,
        select: () => chain,
        eq: (col: string, val: string) => {
          if (col === 'review_id') reviewIdFilter = val;
          return chain;
        },
        single: async () => {
          if (mode === 'reject') throw new Error('Network request failed');
          const code = mode === '23505' ? '23505' : '42501';
          return { data: null, error: { code, message: `Mock ${code}` } };
        },
        maybeSingle: async () => {
          if (mode === 'reject') throw new Error('Network request failed');
          return { data: null, error: { code: '42501', message: 'Mock 42501' } };
        },
        then: (
          onFulfilled: (v: { error: { code: string; message: string } | null }) => unknown,
          onRejected?: (err: unknown) => unknown
        ) => {
          if (mode === 'reject') {
            return Promise.reject(new Error('Network request failed')).then(onFulfilled, onRejected);
          }
          if (mode === 'concurrent_like') {
            // revUuid1 fails 42501 after 20ms, revUuid2 succeeds immediately
            if (reviewIdFilter === revUuid1) {
              return new Promise((resolve) =>
                setTimeout(() => resolve({ error: { code: '42501', message: 'Denied' } }), 25)
              ).then(onFulfilled as (v: unknown) => unknown);
            }
            return Promise.resolve({ error: null }).then(onFulfilled);
          }
          const code = mode === '23505' ? '23505' : '42501';
          return Promise.resolve({ error: { code, message: `Mock ${code}` } }).then(onFulfilled);
        },
      };
      return chain;
    },
  };

  try {
    const { useLinerStore } = await loadFreshStore('probe-3c-rollbacks');
    const item = makeCatalogItem(itemUuid, 'album');
    const rev1: Review = {
      id: revUuid1,
      itemId: itemUuid,
      authorId: 'other-1',
      authorHandle: 'other1',
      authorInitial: 'O',
      createdAtLabel: '1m ago',
      createdAtIso: new Date().toISOString(),
      rating: 4.0,
      format: 'vinyl',
      isFormatOverride: false,
      body: 'Rev 1',
      privacy: 'public',
      commentPolicy: 'friends',
      likesCount: 0,
      likedByMe: false,
      commentsCount: 0,
    };
    const rev2: Review = { ...rev1, id: revUuid2, body: 'Rev 2' };

    useLinerStore.setState({
      authMode: 'authenticated',
      authUserId: userUuid,
      schemaMissing: false,
      catalog: [item],
      reviews: [rev1, rev2],
      followingIds: [],
      mutualFriendIds: [],
      outgoingPendingFollowIds: [],
      profile: {
        ...useLinerStore.getState().profile,
        id: userUuid,
        displayName: 'Original Name',
        followingCount: 3,
      },
    });

    // 1) Error 42501 & 23505 rollback verification
    for (const errMode of ['42501', '23505'] as const) {
      mode = errMode;
      const pubRes = await useLinerStore.getState().publishReview({
        itemId: itemUuid,
        rating: 5.0,
        format: 'vinyl',
        body: 'Should roll back',
        privacy: 'public',
        commentPolicy: 'friends',
      });
      assert.equal(pubRes.ok, false);
      assert.equal(useLinerStore.getState().reviews.length, 2);
      assert.equal(useLinerStore.getState().catalog[0].communityCount, 1);

      const likeRes = await useLinerStore.getState().toggleLike(revUuid1);
      assert.equal(likeRes.ok, false);
      assert.equal(useLinerStore.getState().reviews[0].likedByMe, false);
      assert.equal(useLinerStore.getState().reviews[0].likesCount, 0);

      const profRes = await useLinerStore.getState().updateProfile({ displayName: 'Mutated' });
      assert.equal(profRes.ok, false);
      assert.equal(useLinerStore.getState().profile.displayName, 'Original Name');

      const followRes = await useLinerStore.getState().toggleFollowUser(targetUserUuid, false);
      assert.equal(followRes.ok, false);
      assert.equal(useLinerStore.getState().followingIds.includes(targetUserUuid), false);
      assert.equal(useLinerStore.getState().profile.followingCount, 3);
    }

    // 2) Concurrent toggleLike(rev1 fails, rev2 succeeds) must NOT wipe out rev2's successful like!
    mode = 'concurrent_like';
    const [r1Like, r2Like] = await Promise.all([
      useLinerStore.getState().toggleLike(revUuid1),
      useLinerStore.getState().toggleLike(revUuid2),
    ]);
    assert.equal(r1Like.ok, false);
    assert.equal(r2Like.ok, true);
    const rev2After = useLinerStore.getState().reviews.find((r) => r.id === revUuid2);
    assert.equal(
      rev2After?.likedByMe,
      true,
      'Failed toggleLike(rev1) rollback wiped out concurrent successful toggleLike(rev2)!'
    );
  } finally {
    g.__MOCK_SUPABASE_CLIENT__ = undefined;
    if (prevUrl === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    else process.env.EXPO_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_KEY;
    else process.env.EXPO_PUBLIC_SUPABASE_KEY = prevKey;
  }
});

test('Probe 3C-2: Network Promise.reject in Supabase client rolls back cleanly instead of throwing unhandled rejection', async () => {
  resetEnvMocks();
  const prevUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.EXPO_PUBLIC_SUPABASE_KEY;
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://mock.supabase.co';
  process.env.EXPO_PUBLIC_SUPABASE_KEY = 'mock-anon-key';

  const userUuid = '33333333-3333-4333-8333-333333333333';
  const itemUuid = '44444444-4444-4444-8444-444444444444';
  const revUuid1 = '55555555-5555-4555-8555-555555555555';
  const targetUserUuid = '77777777-7777-4777-8777-777777777777';

  g.__MOCK_SUPABASE_CLIENT__ = {
    auth: {
      async getSession() { return { data: { session: null }, error: null }; },
      async signOut() { return { error: null }; },
    },
    from() {
      const chain: Record<string, unknown> = {
        insert: () => chain,
        upsert: () => chain,
        update: () => chain,
        delete: () => chain,
        select: () => chain,
        eq: () => chain,
        single: async () => {
          throw new Error('Network request failed');
        },
        maybeSingle: async () => {
          throw new Error('Network request failed');
        },
        then: (
          onFulfilled: (v: unknown) => unknown,
          onRejected?: (err: unknown) => unknown
        ) => Promise.reject(new Error('Network request failed')).then(onFulfilled, onRejected),
      };
      return chain;
    },
  };

  try {
    const { useLinerStore } = await loadFreshStore('probe-3c-network-reject');
    const item = makeCatalogItem(itemUuid, 'album');
    const rev1: Review = {
      id: revUuid1,
      itemId: itemUuid,
      authorId: 'other-1',
      authorHandle: 'other1',
      authorInitial: 'O',
      createdAtLabel: '1m ago',
      createdAtIso: new Date().toISOString(),
      rating: 4.0,
      format: 'vinyl',
      isFormatOverride: false,
      body: 'Rev 1',
      privacy: 'public',
      commentPolicy: 'friends',
      likesCount: 0,
      likedByMe: false,
      commentsCount: 0,
    };

    useLinerStore.setState({
      authMode: 'authenticated',
      authUserId: userUuid,
      schemaMissing: false,
      catalog: [item],
      reviews: [rev1],
      followingIds: [],
      profile: {
        ...useLinerStore.getState().profile,
        id: userUuid,
        displayName: 'Original Name',
        followingCount: 3,
      },
    });

    const rejLike = await useLinerStore.getState().toggleLike(revUuid1);
    assert.equal(rejLike.ok, false);
    assert.equal(useLinerStore.getState().reviews[0].likedByMe, false);

    const rejProf = await useLinerStore.getState().updateProfile({ displayName: 'Rejected' });
    assert.equal(rejProf.ok, false);
    assert.equal(useLinerStore.getState().profile.displayName, 'Original Name');

    const rejFollow = await useLinerStore.getState().toggleFollowUser(targetUserUuid, false);
    assert.equal(rejFollow.ok, false);
    assert.equal(useLinerStore.getState().followingIds.includes(targetUserUuid), false);

    const rejPub = await useLinerStore.getState().publishReview({
      itemId: itemUuid,
      rating: 5.0,
      format: 'vinyl',
      body: 'Rejected publish',
      privacy: 'public',
      commentPolicy: 'friends',
    });
    assert.equal(rejPub.ok, false);
    assert.equal(useLinerStore.getState().reviews.length, 1);
  } finally {
    g.__MOCK_SUPABASE_CLIENT__ = undefined;
    if (prevUrl === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    else process.env.EXPO_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_KEY;
    else process.env.EXPO_PUBLIC_SUPABASE_KEY = prevKey;
  }
});

test('Probe 3D: reconcileItemId transitions itunes:album:123 -> UUID across topFourItemIds, collections, and reviews', async () => {
  resetEnvMocks();
  const prevUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.EXPO_PUBLIC_SUPABASE_KEY;
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://mock.supabase.co';
  process.env.EXPO_PUBLIC_SUPABASE_KEY = 'mock-anon-key';

  const dbItemUuid = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const dbRevUuid = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const userUuid = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  g.__MOCK_SUPABASE_CLIENT__ = {
    auth: {
      async getSession() { return { data: { session: null }, error: null }; },
      async signOut() { return { error: null }; },
    },
    from(table: string) {
      const targetId = table === 'catalog_items' ? dbItemUuid : dbRevUuid;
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
    rpc: async () => ({ data: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1], error: null }),
  };

  try {
    const { useLinerStore, resolveCatalogItem } = await loadFreshStore('probe-3d-reconcile');
    const item = makeCatalogItem('itunes:album:123', 'album');
    const preExistingRev: Review = {
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      itemId: 'itunes:album:123',
      authorId: 'other-user',
      authorHandle: 'friend',
      authorInitial: 'F',
      createdAtLabel: '5m ago',
      createdAtIso: new Date().toISOString(),
      rating: 4.0,
      format: 'vinyl',
      isFormatOverride: false,
      body: 'Earlier note',
      privacy: 'public',
      commentPolicy: 'friends',
      likesCount: 0,
      likedByMe: false,
      commentsCount: 0,
    };

    useLinerStore.setState({
      authMode: 'authenticated',
      authUserId: userUuid,
      schemaMissing: false,
      catalog: [item],
      reviews: [preExistingRev],
      collections: [
        {
          id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
          title: 'Crate',
          description: '',
          isPublic: true,
          itemIds: ['itunes:album:123'],
        },
      ],
      profile: {
        ...useLinerStore.getState().profile,
        id: userUuid,
        topFourItemIds: ['itunes:album:123'],
      },
    });

    const pub = await useLinerStore.getState().publishReview({
      itemId: 'itunes:album:123',
      rating: 5.0,
      format: 'vinyl',
      body: 'Transition test',
      privacy: 'public',
      commentPolicy: 'friends',
    });

    assert.equal(pub.ok, true);
    const st = useLinerStore.getState();
    assert.deepEqual(st.profile.topFourItemIds, [dbItemUuid]);
    assert.deepEqual(st.collections[0].itemIds, [dbItemUuid]);
    assert.ok(st.reviews.every((r) => r.itemId === dbItemUuid));
    assert.equal(st.itemIdAliases['itunes:album:123'], dbItemUuid);
    assert.equal(resolveCatalogItem(st.catalog, st.itemIdAliases, 'itunes:album:123')?.id, dbItemUuid);
  } finally {
    g.__MOCK_SUPABASE_CLIENT__ = undefined;
    if (prevUrl === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    else process.env.EXPO_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_KEY;
    else process.env.EXPO_PUBLIC_SUPABASE_KEY = prevKey;
  }
});

test('Probe 3E: Recap month boundary UTC vs local & diary filtering verification', () => {
  // Verify how recap.tsx filters currentMonthKey vs createdAtIso
  const recapSrc = fs.readFileSync(
    path.join(process.cwd(), 'src', 'app', '(tabs)', 'recap.tsx'),
    'utf8'
  );

  // Check if recap.tsx slices UTC ISO prefix (`createdAtIso.slice(0, 7)` / `startsWith(activePeriodKey)`)
  // while generating `currentMonthKey` from local `now.getFullYear()` / `now.getMonth()`.
  // Simulate UTC-3 (Brazil) late-evening review on Nov 30, 2026 at 22:30 BRT (= 2026-12-01T01:30:00.000Z):
  const localNov30Night = new Date('2026-12-01T01:30:00.000Z');
  // In BRT (UTC-3), local year-month is 2026-11:
  const brtTime = new Date(localNov30Night.getTime() - 3 * 3600_000);
  const brtMonthKey = `${brtTime.getUTCFullYear()}-${String(brtTime.getUTCMonth() + 1).padStart(2, '0')}`;
  const utcIsoPrefix = localNov30Night.toISOString().slice(0, 7);

  assert.equal(brtMonthKey, '2026-11');
  assert.equal(utcIsoPrefix, '2026-12');

  // If recap.tsx uses `r.createdAtIso?.startsWith(activePeriodKey)` instead of converting to local month key,
  // a Brazilian user logging on Nov 30 at 22:30 BRT misses their review in Nov 2026 Recap!
  assert.equal(
    recapSrc.includes('r.createdAtIso?.startsWith(activePeriodKey)'),
    false,
    'Recap filters by UTC ISO prefix while currentMonthKey uses local time — causes month-boundary mismatch in BRT (UTC-3)!'
  );
});
