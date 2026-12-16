import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_CATALOG } from '@/data/seed';
import { useLinerStore } from '@/store/useLinerStore';
import type { Review } from '@/types/liner';
import { computeTasteMatch } from '@/utils/tasteMatch';

function makeReview(overrides: Partial<Review>): Review {
  return {
    id: `rev-${Math.random().toString(36).slice(2, 8)}`,
    itemId: SEED_CATALOG[0].id,
    authorId: 'u-1',
    authorHandle: 'tester',
    authorInitial: 'T',
    createdAtLabel: 'Just now',
    createdAtIso: new Date().toISOString(),
    rating: 4.5,
    format: 'vinyl',
    isFormatOverride: false,
    body: 'Great pressing.',
    privacy: 'public',
    commentPolicy: 'friends',
    likesCount: 0,
    likedByMe: false,
    commentsCount: 0,
    isOwn: true,
    ...overrides,
  };
}

test('toggleSpinLater queues/unqueues items and auto-removes when reviewed', async () => {
  useLinerStore.getState().enterDemoMode();
  const item = SEED_CATALOG[0];

  if (useLinerStore.getState().spinLaterItemIds.includes(item.id)) {
    await useLinerStore.getState().toggleSpinLater(item);
  }
  assert.ok(!useLinerStore.getState().spinLaterItemIds.includes(item.id));

  const addRes = await useLinerStore.getState().toggleSpinLater(item);
  assert.equal(addRes.ok, true);
  assert.ok(useLinerStore.getState().spinLaterItemIds.includes(item.id));

  const pub = await useLinerStore.getState().publishReview({
    itemId: item.id,
    rating: 4.5,
    format: 'vinyl',
    body: 'Finally spun this one!',
    privacy: 'public',
    commentPolicy: 'friends',
  });
  assert.equal(pub.ok, true);
  assert.ok(!useLinerStore.getState().spinLaterItemIds.includes(item.id));

  await useLinerStore.getState().toggleSpinLater(item);
  assert.ok(useLinerStore.getState().spinLaterItemIds.includes(item.id));
  await useLinerStore.getState().toggleSpinLater(item);
  assert.ok(!useLinerStore.getState().spinLaterItemIds.includes(item.id));
});

test('markAllNotificationsRead clears unread notification badges', async () => {
  useLinerStore.getState().enterDemoMode();
  assert.ok(useLinerStore.getState().notifications.some((n) => !n.read));
  await useLinerStore.getState().markAllNotificationsRead();
  assert.ok(useLinerStore.getState().notifications.every((n) => n.read));
});

test('computeTasteMatch calculates compatibility % and handles aliases & empty overlap', () => {
  const itemA = SEED_CATALOG[0];
  const itemB = SEED_CATALOG[1];

  const empty = computeTasteMatch(
    [makeReview({ itemId: itemA.id, rating: 4.5 })],
    [makeReview({ itemId: itemB.id, rating: 4.5, isOwn: false, authorId: 'u-2' })],
    SEED_CATALOG,
    {}
  );
  assert.equal(empty.percent, null);
  assert.equal(empty.sharedCount, 0);

  const identical = computeTasteMatch(
    [
      makeReview({ itemId: itemA.id, rating: 5.0 }),
      makeReview({ itemId: itemB.id, rating: 3.5 }),
    ],
    [
      makeReview({ itemId: itemA.id, rating: 5.0, isOwn: false, authorId: 'u-2' }),
      makeReview({ itemId: itemB.id, rating: 3.5, isOwn: false, authorId: 'u-2' }),
    ],
    SEED_CATALOG,
    {}
  );
  assert.equal(identical.percent, 100);
  assert.equal(identical.sharedCount, 2);

  const opposite = computeTasteMatch(
    [makeReview({ itemId: itemA.id, rating: 5.0 })],
    [makeReview({ itemId: itemA.id, rating: 0.5, isOwn: false, authorId: 'u-2' })],
    SEED_CATALOG,
    {}
  );
  assert.equal(opposite.percent, 0);
  assert.equal(opposite.sharedCount, 1);

  const aliased = computeTasteMatch(
    [makeReview({ itemId: 'legacy-a', rating: 4.0 })],
    [makeReview({ itemId: itemA.id, rating: 4.5, isOwn: false, authorId: 'u-2' })],
    SEED_CATALOG,
    { 'legacy-a': itemA.id }
  );
  assert.equal(aliased.sharedCount, 1);
  assert.equal(aliased.percent, 89);
});
