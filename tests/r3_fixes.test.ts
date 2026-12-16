/// <reference types="node" />
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { DEFAULT_RECAP_CONFIG } from '@/data/seed';
import { fetchArtistDetail } from '@/services/music/openCatalogSearch';
import {
  fetchSpotifyDisplayName,
  fetchSpotifyRecentWithCatalog,
  isSpotifyForbiddenError,
  isSpotifyUnauthorizedError,
  SPOTIFY_DISCOVERY,
  SpotifyApiError,
} from '@/services/music/spotifyProvider';
import {
  claimSpotifyCodeExchange,
  consumePendingSpotifyPkce,
  getValidSpotifyAccessToken,
  loadSpotifyTokens,
  peekPendingSpotifyPkce,
  savePendingSpotifyPkce,
  saveSpotifyTokens,
  SpotifyAuthRevokedError,
  trackSpotifyCodeExchange,
} from '@/services/music/spotifyTokenStore';
import type { CatalogItem, DeckSettings, Review, UserProfile } from '@/types/liner';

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

async function loadFreshRepo(caseName: string) {
  return (await import(
    `../src/services/linerRepository.ts?storeCase=${encodeURIComponent(caseName)}`
  )) as typeof import('@/services/linerRepository');
}

function makeCatalogItem(id: string, kind: 'album' | 'song' = 'album'): CatalogItem {
  return {
    id,
    externalId: id.split(':').slice(2).join(':') || id,
    provider: id.startsWith('spotify:') ? 'spotify' : 'apple_music',
    kind,
    title: 'Test Release',
    artist: 'Test Artist',
    year: 2026,
    durationLabel: kind === 'album' ? '40 min' : '03:30',
    genre: 'Indie',
    coverSeed: 'amber',
    communityAvg: 4.0,
    communityCount: 2,
    ratingHistogram: [0, 0, 0, 0, 0, 0, 0, 2, 0, 0],
  };
}

test('R3: reconcileItemId maps itunes/spotify external IDs to Postgres UUIDs and resolveCatalogItem follows aliases', async () => {
  resetEnvMocks();
  const prevUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.EXPO_PUBLIC_SUPABASE_KEY;
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://mock.supabase.co';
  process.env.EXPO_PUBLIC_SUPABASE_KEY = 'mock-anon-key';

  const itunesUuid = 'aaaaaaaa-1111-4111-8111-111111111111';
  const spotifyUuid = 'bbbbbbbb-2222-4222-8222-222222222222';
  const revUuid1 = 'cccccccc-3333-4333-8333-333333333333';
  const revUuid2 = 'dddddddd-4444-4444-8444-444444444444';
  const userUuid = 'eeeeeeee-5555-4555-8555-555555555555';

  let lastExtId = '';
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
      let currentAction = 'select';
      const chain: Record<string, unknown> = {
        upsert: (payload: Record<string, unknown>) => {
          currentAction = 'upsert';
          if (typeof payload.external_id === 'string') lastExtId = payload.external_id;
          return chain;
        },
        insert: () => {
          currentAction = 'insert';
          return chain;
        },
        select: () => chain,
        eq: (_col: string, val: string) => {
          if (_col === 'external_id') lastExtId = val;
          return chain;
        },
        single: async () => {
          if (table === 'reviews') {
            return {
              data: { id: lastExtId === '998877' ? revUuid1 : revUuid2 },
              error: null,
            };
          }
          return { data: { id: itunesUuid }, error: null };
        },
        maybeSingle: async () => {
          if (currentAction === 'select') return { data: null, error: null };
          return {
            data: { id: lastExtId === '998877' ? itunesUuid : spotifyUuid },
            error: null,
          };
        },
      };
      return chain;
    },
    rpc: async () => ({ data: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1], error: null }),
  };

  try {
    const { useLinerStore, resolveCatalogItem } = await loadFreshStore('r3-reconcile-ext');
    const itunesItem = makeCatalogItem('itunes:album:998877', 'album');
    const spotifyItem = makeCatalogItem('spotify:track:spTrk42', 'song');

    useLinerStore.setState({
      authMode: 'authenticated',
      authUserId: userUuid,
      schemaMissing: false,
      catalog: [itunesItem, spotifyItem],
      profile: {
        ...useLinerStore.getState().profile,
        topFourItemIds: ['itunes:album:998877', 'spotify:track:spTrk42'],
      },
    });

    const r1 = await useLinerStore.getState().publishReview({
      itemId: 'itunes:album:998877',
      rating: 4.5,
      format: 'vinyl',
      body: 'Warm pressing.',
      privacy: 'public',
      commentPolicy: 'friends',
    });
    const r2 = await useLinerStore.getState().publishReview({
      itemId: 'spotify:track:spTrk42',
      rating: 5.0,
      format: 'cd',
      body: 'Crisp single.',
      privacy: 'public',
      commentPolicy: 'friends',
    });

    assert.equal(r1.ok, true);
    assert.equal(r2.ok, true);

    const state = useLinerStore.getState();
    assert.equal(state.itemIdAliases['itunes:album:998877'], itunesUuid);
    assert.equal(state.itemIdAliases['spotify:track:spTrk42'], spotifyUuid);
    assert.equal(resolveCatalogItem(state.catalog, state.itemIdAliases, 'itunes:album:998877')?.id, itunesUuid);
    assert.equal(resolveCatalogItem(state.catalog, state.itemIdAliases, 'spotify:track:spTrk42')?.id, spotifyUuid);
    assert.deepEqual(state.profile.topFourItemIds, [itunesUuid, spotifyUuid]);
  } finally {
    g.__MOCK_SUPABASE_CLIENT__ = undefined;
    if (prevUrl === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    else process.env.EXPO_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_KEY;
    else process.env.EXPO_PUBLIC_SUPABASE_KEY = prevKey;
  }
});

test('R3: toggleFollowUser routes private-account requests to outgoingPendingFollowIds without incrementing followingCount and cancels cleanly', async () => {
  resetEnvMocks();
  const { useLinerStore } = await loadFreshStore('r3-follow-private');
  const startFollowingCount = useLinerStore.getState().profile.followingCount;

  // Request follow on a private account
  const reqRes = await useLinerStore.getState().toggleFollowUser('usr-private-1', true);
  assert.equal(reqRes.ok, true);

  let st = useLinerStore.getState();
  assert.equal(st.outgoingPendingFollowIds.includes('usr-private-1'), true);
  assert.equal(st.followingIds.includes('usr-private-1'), false);
  assert.equal(st.profile.followingCount, startFollowingCount);

  // Cancel pending request cleanly
  const cancelRes = await useLinerStore.getState().toggleFollowUser('usr-private-1', true);
  assert.equal(cancelRes.ok, true);

  st = useLinerStore.getState();
  assert.equal(st.outgoingPendingFollowIds.includes('usr-private-1'), false);
  assert.equal(st.followingIds.includes('usr-private-1'), false);
  assert.equal(st.profile.followingCount, startFollowingCount);

  // Public account follow increments followingCount and adds to followingIds
  const pubRes = await useLinerStore.getState().toggleFollowUser('usr-public-1', false);
  assert.equal(pubRes.ok, true);
  st = useLinerStore.getState();
  assert.equal(st.followingIds.includes('usr-public-1'), true);
  assert.equal(st.profile.followingCount, startFollowingCount + 1);
});

test('R3: blockUser prunes outgoingPendingFollowIds, mutualFriendIds, pendingFollowRequests, and blocked user reviews/comments', async () => {
  resetEnvMocks();
  const { useLinerStore } = await loadFreshStore('r3-block-pruning');

  useLinerStore.setState({
    followingIds: ['usr-maya', 'usr-renato'],
    mutualFriendIds: ['usr-maya', 'usr-renato'],
    outgoingPendingFollowIds: ['usr-maya', 'usr-other'],
    pendingFollowRequests: [
      { followerId: 'usr-maya', handle: 'maya.wav', displayName: 'Maya', createdAtLabel: '1m ago' },
      { followerId: 'usr-keep', handle: 'keep.fm', displayName: 'Keep', createdAtLabel: '2m ago' },
    ],
    reviews: [
      {
        id: 'rev-maya-1',
        itemId: 'alb-amber-static',
        authorId: 'usr-maya',
        authorHandle: 'maya.wav',
        authorInitial: 'M',
        createdAtLabel: '5m ago',
        createdAtIso: new Date().toISOString(),
        rating: 4.5,
        format: 'vinyl',
        isFormatOverride: false,
        body: 'Great album.',
        privacy: 'public',
        commentPolicy: 'friends',
        likesCount: 2,
        likedByMe: false,
        commentsCount: 0,
      },
      {
        id: 'rev-keep-1',
        itemId: 'alb-amber-static',
        authorId: 'usr-renato',
        authorHandle: 'renato_lp',
        authorInitial: 'R',
        createdAtLabel: '10m ago',
        createdAtIso: new Date().toISOString(),
        rating: 5.0,
        format: 'vinyl',
        isFormatOverride: false,
        body: 'Classic.',
        privacy: 'public',
        commentPolicy: 'friends',
        likesCount: 5,
        likedByMe: false,
        commentsCount: 2,
      },
    ],
    commentsByReviewId: {
      'rev-keep-1': [
        {
          id: 'c-maya',
          reviewId: 'rev-keep-1',
          authorId: 'usr-maya',
          authorHandle: 'maya.wav',
          authorInitial: 'M',
          body: 'Blocked comment',
          createdAtLabel: '1m ago',
        },
        {
          id: 'c-renato',
          reviewId: 'rev-keep-1',
          authorId: 'usr-renato',
          authorHandle: 'renato_lp',
          authorInitial: 'R',
          body: 'Kept comment',
          createdAtLabel: '1m ago',
        },
      ],
    },
  });

  const beforeFollowingCount = useLinerStore.getState().profile.followingCount;
  const res = await useLinerStore.getState().blockUser('usr-maya');
  assert.equal(res.ok, true);

  const after = useLinerStore.getState();
  assert.equal(after.settings.blockedUserIds.includes('usr-maya'), true);
  assert.equal(after.followingIds.includes('usr-maya'), false);
  assert.equal(after.mutualFriendIds.includes('usr-maya'), false);
  assert.equal(after.outgoingPendingFollowIds.includes('usr-maya'), false);
  assert.equal(after.outgoingPendingFollowIds.includes('usr-other'), true);
  assert.deepEqual(
    after.pendingFollowRequests.map((r) => r.followerId),
    ['usr-keep']
  );
  assert.deepEqual(
    after.reviews.map((r) => r.id),
    ['rev-keep-1']
  );
  assert.deepEqual(
    after.commentsByReviewId['rev-keep-1'].map((c) => c.id),
    ['c-renato']
  );
  assert.equal(after.reviews[0].commentsCount, 1);
  assert.equal(after.profile.followingCount, beforeFollowingCount - 1);
});

test('R3: recomputeItemStats honors contributeToCommunityScores=false and updates stats cleanly on edit/delete', async () => {
  resetEnvMocks();
  const { recomputeItemStats } = await loadFreshStore('r3-recompute-stats');

  const baseItem: CatalogItem = {
    ...makeCatalogItem('alb-1', 'album'),
    communityAvg: 4.0,
    communityCount: 2,
    ratingHistogram: [0, 0, 0, 0, 0, 0, 0, 2, 0, 0],
  };

  const rev5: Review = {
    id: 'r-1',
    itemId: 'alb-1',
    authorId: 'u-1',
    authorHandle: 'u1',
    authorInitial: 'U',
    createdAtLabel: 'Just now',
    createdAtIso: new Date().toISOString(),
    rating: 5.0,
    format: 'vinyl',
    isFormatOverride: false,
    body: 'Five stars',
    privacy: 'public',
    commentPolicy: 'friends',
    likesCount: 0,
    likedByMe: false,
    commentsCount: 0,
  };

  // Opted out of community scores -> item untouched
  const optedOut = recomputeItemStats(baseItem, null, rev5, false, false);
  assert.equal(optedOut.communityCount, 2);
  assert.equal(optedOut.communityAvg, 4.0);
  assert.deepEqual(optedOut.ratingHistogram, baseItem.ratingHistogram);

  // Private account -> item untouched
  const privateAcc = recomputeItemStats(baseItem, null, rev5, true, true);
  assert.equal(privateAcc.communityCount, 2);

  // Publish public 5.0 review -> count 3, avg (8+5)/3 = 4.33, bucket[9] = 1
  const afterPublish = recomputeItemStats(baseItem, null, rev5, true, false);
  assert.equal(afterPublish.communityCount, 3);
  assert.equal(afterPublish.communityAvg, 4.33);
  assert.equal(afterPublish.ratingHistogram[9], 1);

  // Edit review from 5.0 to 2.0 -> count 3, avg (8+2)/3 = 3.33, bucket[9]=0, bucket[3]=1
  const rev2: Review = { ...rev5, rating: 2.0 };
  const afterEdit = recomputeItemStats(afterPublish, rev5, rev2, true, false);
  assert.equal(afterEdit.communityCount, 3);
  assert.equal(afterEdit.communityAvg, 3.33);
  assert.equal(afterEdit.ratingHistogram[9], 0);
  assert.equal(afterEdit.ratingHistogram[3], 1);

  // Delete review -> back to count 2, avg 4.0, bucket[3]=0
  const afterDelete = recomputeItemStats(afterEdit, rev2, null, true, false);
  assert.equal(afterDelete.communityCount, 2);
  assert.equal(afterDelete.communityAvg, 4.0);
  assert.equal(afterDelete.ratingHistogram[3], 0);
});

test('R3: deleteReviewCommentRemote omits user_id filter and syncProfileSettingsRemote strips data: URIs', async () => {
  resetEnvMocks();
  const prevUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.EXPO_PUBLIC_SUPABASE_KEY;
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://mock.supabase.co';
  process.env.EXPO_PUBLIC_SUPABASE_KEY = 'mock-anon-key';

  const commentDeleteEqCols: string[] = [];
  const captured: { profilePayload: Record<string, unknown> | null } = {
    profilePayload: null,
  };

  g.__MOCK_SUPABASE_CLIENT__ = {
    from(table: string) {
      const chain: Record<string, unknown> = {
        delete: () => chain,
        update: (payload: Record<string, unknown>) => {
          if (table === 'profiles') captured.profilePayload = payload;
          return chain;
        },
        eq: (col: string, _val: unknown) => {
          if (table === 'review_comments') commentDeleteEqCols.push(col);
          return chain;
        },
        select: () => Promise.resolve({ data: [{ id: '11111111-1111-4111-8111-111111111111' }], error: null }),
        then: (onFulfilled: (v: { error: null }) => unknown) =>
          Promise.resolve({ error: null }).then(onFulfilled),
      };
      return chain;
    },
  };

  try {
    const repo = await loadFreshRepo('r3-repo-checks');

    const delRes = await repo.deleteReviewCommentRemote(
      '11111111-1111-4111-8111-111111111111',
      '22222222-2222-4222-8222-222222222222'
    );
    assert.equal(delRes.ok, true);
    assert.deepEqual(commentDeleteEqCols, ['id']);
    assert.equal(commentDeleteEqCols.includes('user_id'), false);

    const baseProfile: UserProfile = {
      id: '22222222-2222-4222-8222-222222222222',
      handle: 'tester',
      displayName: 'Tester',
      bio: 'bio',
      vibeTags: ['#indie'],
      topFourItemIds: [],
      libraryView: 'shelf',
      followersCount: 0,
      followingCount: 0,
      avatarUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      avatarBorderId: 'chrome-holo',
    };
    const baseSettings: DeckSettings = {
      language: 'pt-BR',
      themePreference: 'acrylic',
      albumDefaultFormat: 'vinyl',
      songDefaultFormat: 'cd',
      defaultPrivacy: 'public',
      defaultCommentPolicy: 'friends',
      contributeToCommunityScores: true,
      isPrivateAccount: false,
      spotifyConnected: false,
      onboardingCompleted: true,
      mutedKeywords: [],
      blockedUserIds: [],
    };

    const syncRes = await repo.syncProfileSettingsRemote(
      baseProfile.id,
      baseProfile,
      baseSettings
    );
    assert.equal(syncRes.ok, true);
    if (!captured.profilePayload) {
      assert.fail('Expected profiles.update payload to be captured');
    }
    assert.equal('avatar_url' in captured.profilePayload, false);
    assert.equal(captured.profilePayload.avatar_border_id, 'chrome-holo');
    assert.equal(captured.profilePayload.preferred_language, 'pt-BR');
  } finally {
    g.__MOCK_SUPABASE_CLIENT__ = undefined;
    if (prevUrl === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    else process.env.EXPO_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_KEY;
    else process.env.EXPO_PUBLIC_SUPABASE_KEY = prevKey;
  }
});

test('R3: PendingSpotifyPkce stores state/returnTo and single-use exchange guard prevents double-exchange races', async () => {
  resetEnvMocks();

  await savePendingSpotifyPkce({
    codeVerifier: 'verifier-123',
    redirectUri: 'liner://spotify-callback',
    state: 'csrf-state-xyz',
    returnTo: '/onboarding',
    authUserId: 'usr-1',
    createdAt: Date.now(),
  });

  const peeked = await peekPendingSpotifyPkce();
  assert.equal(peeked?.state, 'csrf-state-xyz');
  assert.equal(peeked?.returnTo, '/onboarding');

  const consumedOnce = await consumePendingSpotifyPkce();
  assert.equal(consumedOnce?.state, 'csrf-state-xyz');
  assert.equal(consumedOnce?.returnTo, '/onboarding');

  const consumedTwice = await consumePendingSpotifyPkce();
  assert.equal(consumedTwice, null);

  // Single-use code exchange claim/track race guard
  const authCode = `code-${Date.now()}`;
  const firstClaim = claimSpotifyCodeExchange(authCode);
  assert.equal(firstClaim.alreadyHandled, false);

  let releaseExchange!: (ok: boolean) => void;
  const inflightPromise = new Promise<boolean>((resolve) => {
    releaseExchange = resolve;
  });
  const tracked = trackSpotifyCodeExchange(authCode, inflightPromise);

  const concurrentClaim = claimSpotifyCodeExchange(authCode);
  assert.equal(concurrentClaim.alreadyHandled, true);
  assert.ok(concurrentClaim.waitForInFlight);

  releaseExchange(true);
  assert.equal(await tracked, true);
  assert.equal(await concurrentClaim.waitForInFlight, true);

  const postClaim = claimSpotifyCodeExchange(authCode);
  assert.equal(postClaim.alreadyHandled, true);
});

test('R3: Spotify 403/401 error propagation, revoked refresh clearing, and openCatalogSearch name: fallback', async () => {
  resetEnvMocks();
  const prevFetch = globalThis.fetch;

  try {
    // 1) Spotify 403 allowlist error & 401 unauthorized propagation
    globalThis.fetch = (async () =>
      new Response('Forbidden', { status: 403 })) as typeof fetch;

    await assert.rejects(
      () => fetchSpotifyDisplayName('tok-403'),
      (err: unknown) => isSpotifyForbiddenError(err) && err instanceof SpotifyApiError
    );

    globalThis.fetch = (async () =>
      new Response('Unauthorized', { status: 401 })) as typeof fetch;

    await assert.rejects(
      () => fetchSpotifyRecentWithCatalog('tok-401'),
      (err: unknown) => isSpotifyUnauthorizedError(err) && err instanceof SpotifyApiError
    );

    // 2) getValidSpotifyAccessToken clears stored tokens & throws SpotifyAuthRevokedError on invalid_grant
    await saveSpotifyTokens(
      {
        accessToken: 'stale-tok',
        refreshToken: 'revoked-ref',
        expiresAt: Date.now() - 10_000,
        authUserId: 'usr-sp-1',
      },
      'usr-sp-1'
    );
    assert.ok(await loadSpotifyTokens('usr-sp-1'));

    g.__MOCK_AUTH_SESSION__ = {
      refreshAsync: async () => {
        throw new Error('invalid_grant: Refresh token revoked');
      },
    };

    await assert.rejects(
      () => getValidSpotifyAccessToken('client-id', SPOTIFY_DISCOVERY, 'usr-sp-1'),
      SpotifyAuthRevokedError
    );
    assert.equal(await loadSpotifyTokens('usr-sp-1'), null);

    // 3) openCatalogSearch fetchArtistDetail('name:...') fallback & artist/[id].tsx name: extraction
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('entity=musicArtist')) {
        return new Response(
          JSON.stringify({
            results: [{ artistId: 555, artistName: 'Velvet Modem', primaryGenreName: 'Shoegaze' }],
          }),
          { status: 200 }
        );
      }
      if (url.includes('lookup?id=555&entity=album')) {
        return new Response(
          JSON.stringify({
            results: [
              { wrapperType: 'artist', artistId: 555, artistName: 'Velvet Modem', primaryGenreName: 'Shoegaze' },
              {
                wrapperType: 'collection',
                collectionId: 777,
                collectionName: 'Chrome Horizon',
                artistId: 555,
                artistName: 'Velvet Modem',
                releaseDate: '2025-05-01',
                trackCount: 11,
                primaryGenreName: 'Shoegaze',
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    }) as typeof fetch;

    const detail = await fetchArtistDetail('name:Velvet Modem');
    assert.ok(detail);
    assert.equal(detail.name, 'Velvet Modem');
    assert.equal(detail.albums[0]?.title, 'Chrome Horizon');

    const artistRouteSource = fs.readFileSync(
      path.join(process.cwd(), 'src', 'app', 'artist', '[id].tsx'),
      'utf8'
    );
    assert.ok(artistRouteSource.includes("artistId.startsWith('name:')"));
  } finally {
    globalThis.fetch = prevFetch;
    g.__MOCK_AUTH_SESSION__ = undefined;
  }
});

test('R3: Migrations 004 & 005 RLS/security structure and locked physical-media invariants hold', async () => {
  resetEnvMocks();
  const root = process.cwd();
  const mig004 = fs.readFileSync(
    path.join(root, 'supabase', 'migrations', '004_avatars_and_borders.sql'),
    'utf8'
  );
  const mig005 = fs.readFileSync(
    path.join(root, 'supabase', 'migrations', '005_security_rls_hardening.sql'),
    'utf8'
  );

  // Migration 004: avatars bucket & storage.objects policies
  assert.match(mig004, /insert into storage\.buckets/i);
  assert.match(mig004, /'avatars'/);
  assert.match(mig004, /2097152/);
  for (const policyName of [
    'avatars_select_public',
    'avatars_insert_own',
    'avatars_update_own',
    'avatars_delete_own',
  ]) {
    assert.ok(mig004.includes(policyName), `Missing 004 storage policy: ${policyName}`);
  }
  assert.match(mig004, /on storage\.objects/i);

  // Migration 005: private schema grants, NULL guard in is_blocked_between, follows immutability trigger, get_my_blocked_accounts SECURITY DEFINER
  assert.match(mig005, /create schema if not exists private;/i);
  assert.match(mig005, /grant usage on schema private to anon, authenticated;/i);
  assert.match(
    mig005,
    /create or replace function private\.is_blocked_between[\s\S]*?\(select auth\.uid\(\)\) is not null/i
  );
  assert.match(mig005, /trg_follows_immutable_participants/i);
  assert.match(mig005, /enforce_follows_immutable_participants/i);
  assert.match(
    mig005,
    /create or replace function public\.get_my_blocked_accounts[\s\S]*?security definer/i
  );
  assert.match(mig005, /revoke all on function public\.get_my_blocked_accounts\(\) from public, anon;/i);
  assert.match(mig005, /grant execute on function public\.get_my_blocked_accounts\(\) to authenticated;/i);

  // Locked physical-media & recap invariants
  const { useLinerStore } = await loadFreshStore('r3-invariants');
  assert.equal(useLinerStore.getState().resolveDefaultFormat('album'), 'vinyl');
  assert.equal(useLinerStore.getState().resolveDefaultFormat('song'), 'cd');
  assert.equal(DEFAULT_RECAP_CONFIG.customTitle, '');
});
