import type { CatalogItem } from '@/types/liner';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuidId(id: string): boolean {
  return UUID_RE.test(id);
}

/**
 * Strips accents, punctuation noise, and common Clean/Explicit/Single/EP edition suffixes
 * so duplicate iTunes/Spotify listings of the same release collapse into one clean card.
 */
export function normalizeReleaseTitle(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(
      /\s*[\(\[](?:explicit|clean|single|ep|deluxe(?:\s+edition)?|standard(?:\s+edition)?|remastered(?:\s+\d{4})?|bonus\s+track(?:\s+version)?|apple\s+music\s+edition)[\)\]]/gi,
      ''
    )
    .replace(/\s*-\s*(?:single|ep)\s*$/i, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeArtistName(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s*(?:feat\.?|ft\.?|featuring)\s+.*$/i, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getExternalIdentityKey(item: Pick<CatalogItem, 'provider' | 'kind' | 'externalId'>): string | null {
  if (!item.externalId) return null;
  return `${item.provider}:${item.kind}:${item.externalId.trim().toLowerCase()}`;
}

export function getCanonicalReleaseKey(item: Pick<CatalogItem, 'kind' | 'title' | 'artist'>): string {
  const normTitle = normalizeReleaseTitle(item.title);
  const normArtist = normalizeArtistName(item.artist);
  if (!normTitle || !normArtist) return '';
  return `${item.kind}|${normTitle}|${normArtist}`;
}

/**
 * Merges two representations of the same catalog item, preferring:
 * - Postgres UUID as canonical ID (if either is a UUID)
 * - Live community stats (if either has communityCount > 0)
 * - Richer artwork, audio preview, artistId, and tracklists
 */
export function mergeDuplicateCatalogItems(a: CatalogItem, b: CatalogItem): CatalogItem {
  const preferA =
    (isUuidId(a.id) && !isUuidId(b.id)) ||
    (isUuidId(a.id) === isUuidId(b.id) && a.communityCount >= b.communityCount);

  const primary = preferA ? a : b;
  const secondary = preferA ? b : a;

  const hasPrimaryStats = primary.communityCount > 0;
  const hasSecondaryStats = secondary.communityCount > 0;

  return {
    ...secondary,
    ...primary,
    id: primary.id,
    externalId: primary.externalId || secondary.externalId,
    coverUrl: primary.coverUrl || secondary.coverUrl,
    previewUrl: primary.previewUrl || secondary.previewUrl,
    artistId: primary.artistId || secondary.artistId,
    tracks:
      (secondary.tracks?.length ?? 0) > (primary.tracks?.length ?? 0)
        ? secondary.tracks
        : primary.tracks && primary.tracks.length > 0
          ? primary.tracks
          : secondary.tracks,
    trackPreviews:
      (secondary.trackPreviews?.length ?? 0) > (primary.trackPreviews?.length ?? 0)
        ? secondary.trackPreviews
        : primary.trackPreviews && primary.trackPreviews.length > 0
          ? primary.trackPreviews
          : secondary.trackPreviews,
    communityAvg: hasPrimaryStats
      ? primary.communityAvg
      : hasSecondaryStats
        ? secondary.communityAvg
        : 0,
    communityCount: hasPrimaryStats
      ? primary.communityCount
      : hasSecondaryStats
        ? secondary.communityCount
        : 0,
    ratingHistogram: hasPrimaryStats
      ? primary.ratingHistogram
      : hasSecondaryStats
        ? secondary.ratingHistogram
        : primary.ratingHistogram,
  };
}

/**
 * Deduplicates a list of catalog items by:
 * 1) Exact ID
 * 2) Exact `(provider, kind, externalId)` (merges Postgres UUID + `itunes:...` / `spotify:...`)
 * 3) Normalized `(kind, title, artist)` (collapses Clean/Explicit/Deluxe duplicates)
 *
 * Also returns any `id -> canonicalId` aliases produced when merging duplicates.
 */
export function dedupeCatalogItems(items: CatalogItem[]): {
  items: CatalogItem[];
  aliases: Record<string, string>;
} {
  const byId = new Map<string, CatalogItem>();
  const extToId = new Map<string, string>();
  const canonToId = new Map<string, string>();
  const aliases: Record<string, string> = {};

  const registerKeys = (item: CatalogItem) => {
    const extKey = getExternalIdentityKey(item);
    if (extKey) extToId.set(extKey, item.id);
    const canonKey = getCanonicalReleaseKey(item);
    if (canonKey) canonToId.set(canonKey, item.id);
  };

  for (const raw of items) {
    const extKey = getExternalIdentityKey(raw);
    const canonKey = getCanonicalReleaseKey(raw);

    const existingId =
      (byId.has(raw.id) ? raw.id : undefined) ||
      (extKey ? extToId.get(extKey) : undefined) ||
      (canonKey ? canonToId.get(canonKey) : undefined);

    if (!existingId) {
      byId.set(raw.id, raw);
      registerKeys(raw);
      continue;
    }

    const existing = byId.get(existingId);
    if (!existing) {
      byId.set(raw.id, raw);
      registerKeys(raw);
      continue;
    }

    const merged = mergeDuplicateCatalogItems(existing, raw);
    if (merged.id !== existing.id) {
      byId.delete(existing.id);
      aliases[existing.id] = merged.id;
    }
    if (merged.id !== raw.id) {
      aliases[raw.id] = merged.id;
    }

    byId.set(merged.id, merged);
    registerKeys(existing);
    registerKeys(raw);
    registerKeys(merged);
  }

  return {
    items: Array.from(byId.values()),
    aliases,
  };
}
