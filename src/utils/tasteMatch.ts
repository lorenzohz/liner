import { resolveCatalogItem } from '@/store/useLinerStore';
import type { CatalogItem, Review } from '@/types/liner';

export interface TasteMatchSharedItem {
  itemId: string;
  item: CatalogItem | null;
  myRating: number;
  theirRating: number;
  diff: number;
}

export interface TasteMatchResult {
  percent: number | null;
  sharedCount: number;
  sharedItems: TasteMatchSharedItem[];
}

function latestRatingsByCanonicalItem(
  reviews: Review[],
  catalog: CatalogItem[],
  itemIdAliases: Record<string, string>
): Map<string, { rating: number; createdAt: number; item: CatalogItem | null }> {
  const map = new Map<string, { rating: number; createdAt: number; item: CatalogItem | null }>();
  for (const rev of reviews) {
    if (rev.rating === null || !Number.isFinite(rev.rating)) continue;
    const resolvedItem = resolveCatalogItem(catalog, itemIdAliases, rev.itemId) ?? null;
    const canonicalId = resolvedItem?.id || itemIdAliases[rev.itemId] || rev.itemId;
    const ts = new Date(rev.createdAtIso).getTime() || 0;
    const prev = map.get(canonicalId);
    if (!prev || ts >= prev.createdAt) {
      map.set(canonicalId, { rating: rev.rating, createdAt: ts, item: resolvedItem });
    }
  }
  return map;
}

/**
 * Pure taste-compatibility calculator comparing the signed-in user's ratings
 * against another user's ratings on shared releases (0.5–5.0 ★ scale).
 */
export function computeTasteMatch(
  myReviews: Review[],
  theirReviews: Review[],
  catalog: CatalogItem[],
  itemIdAliases: Record<string, string>
): TasteMatchResult {
  const mine = latestRatingsByCanonicalItem(myReviews, catalog, itemIdAliases);
  const theirs = latestRatingsByCanonicalItem(theirReviews, catalog, itemIdAliases);

  const sharedItems: TasteMatchSharedItem[] = [];
  let diffSum = 0;

  for (const [itemId, myEntry] of mine.entries()) {
    const theirEntry = theirs.get(itemId);
    if (!theirEntry) continue;
    const diff = Math.abs(myEntry.rating - theirEntry.rating);
    diffSum += diff;
    sharedItems.push({
      itemId,
      item: myEntry.item ?? theirEntry.item,
      myRating: myEntry.rating,
      theirRating: theirEntry.rating,
      diff,
    });
  }

  if (sharedItems.length === 0) {
    return { percent: null, sharedCount: 0, sharedItems: [] };
  }

  sharedItems.sort((a, b) => {
    const avgDiff = b.myRating + b.theirRating - (a.myRating + a.theirRating);
    if (avgDiff !== 0) return avgDiff;
    return a.diff - b.diff;
  });

  const avgAbsDiff = diffSum / sharedItems.length;
  // Max possible difference on a 0.5..5.0 scale is 4.5
  const rawPercent = 100 - (avgAbsDiff / 4.5) * 100;
  const percent = Math.max(0, Math.min(100, Math.round(rawPercent)));

  return {
    percent,
    sharedCount: sharedItems.length,
    sharedItems,
  };
}
