/// <reference types="node" />
import assert from 'node:assert/strict';
import test from 'node:test';
import { dedupeCatalogItems } from '@/services/music/catalogDedupe';
import type { CatalogItem } from '@/types/liner';

const g = globalThis as Record<string, unknown>;

async function loadFreshStore(caseName: string) {
  g.__MOCK_LOCALES__ = [{ languageCode: 'pt', languageTag: 'pt-BR' }];
  g.__MOCK_STORAGE__ = new Map<string, string>();
  g.__MOCK_SUPABASE_CLIENT__ = undefined;

  const mod = (await import(
    `../src/store/useLinerStore.ts?fixCase=${encodeURIComponent(caseName)}`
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

function makeItem(overrides: Partial<CatalogItem>): CatalogItem {
  return {
    id: 'itunes:album:100',
    externalId: '100',
    provider: 'apple_music',
    kind: 'album',
    title: 'Blonde',
    artist: 'Frank Ocean',
    year: 2016,
    durationLabel: '17 tracks',
    genre: 'R&B',
    coverSeed: 'amber',
    communityAvg: 0,
    communityCount: 0,
    ratingHistogram: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ...overrides,
  };
}

test('dedupeCatalogItems collapses Clean/Explicit/Deluxe editions and merges external ID into UUID', () => {
  const uuid = '11111111-1111-4111-8111-111111111111';
  const dbRecord = makeItem({
    id: uuid,
    externalId: '100',
    title: 'Blonde',
    communityAvg: 4.8,
    communityCount: 12,
  });
  const itunesDup = makeItem({
    id: 'itunes:album:100',
    externalId: '100',
    title: 'Blonde',
    previewUrl: 'https://example.com/preview.m4a',
  });
  const deluxeEdition = makeItem({
    id: 'itunes:album:200',
    externalId: '200',
    title: 'Blonde (Deluxe Edition)',
    artist: 'Frank Ocean',
  });

  const { items, aliases } = dedupeCatalogItems([itunesDup, dbRecord, deluxeEdition]);
  assert.equal(items.length, 1);
  assert.equal(items[0].id, uuid);
  assert.equal(items[0].communityAvg, 4.8);
  assert.equal(items[0].previewUrl, 'https://example.com/preview.m4a');
  assert.equal(aliases['itunes:album:100'], uuid);
  assert.equal(aliases['itunes:album:200'], uuid);
});

test('updateProfile propagates handle/initial/avatar changes onto existing own reviews and comments', async () => {
  const { useLinerStore } = await loadFreshStore('author-sync');
  useLinerStore.getState().enterDemoMode();

  const item = useLinerStore.getState().catalog[0];
  const pub = await useLinerStore.getState().publishReview({
    itemId: item.id,
    rating: 4.5,
    format: 'vinyl',
    trackRatings: { '01. Opening': 5.0, '02. Interlude': 4.0 },
    body: 'Testing author consistency & track ratings.',
    privacy: 'public',
    commentPolicy: 'friends',
  });
  assert.equal(pub.ok, true);
  assert.ok(pub.review);
  assert.deepEqual(pub.review.trackRatings, { '01. Opening': 5.0, '02. Interlude': 4.0 });

  await useLinerStore.getState().addComment(pub.review.id, 'My own follow-up comment');

  const res = await useLinerStore.getState().updateProfile({
    handle: 'novo_handle',
    displayName: 'Carlos',
    avatarBorderId: 'vinyl-groove',
  });
  assert.equal(res.ok, true);

  const updatedRev = useLinerStore.getState().reviews.find((r) => r.id === pub.review?.id);
  assert.equal(updatedRev?.authorHandle, 'novo_handle');
  assert.equal(updatedRev?.authorInitial, 'C');
  assert.equal(updatedRev?.authorAvatarBorderId, 'vinyl-groove');

  const updatedComments = useLinerStore.getState().commentsByReviewId[pub.review.id] ?? [];
  assert.equal(updatedComments[0]?.authorHandle, 'novo_handle');
  assert.equal(updatedComments[0]?.authorInitial, 'C');
});

test('removeFollower decrements followersCount and prunes mutualFriendIds', async () => {
  const { useLinerStore } = await loadFreshStore('remove-follower');
  useLinerStore.getState().enterDemoMode();
  const prevCount = useLinerStore.getState().profile.followersCount;
  assert.equal(useLinerStore.getState().mutualFriendIds.includes('usr-maya'), true);

  const res = await useLinerStore.getState().removeFollower('usr-maya');
  assert.equal(res.ok, true);
  assert.equal(useLinerStore.getState().profile.followersCount, prevCount - 1);
  assert.equal(useLinerStore.getState().mutualFriendIds.includes('usr-maya'), false);
});
