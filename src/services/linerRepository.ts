import { normalizeAvatarBorderId } from '@/components/media/AvatarBorders';
import { detectDeviceLocale, normalizeAppLocale, translate } from '@/i18n/locale';
import { getSupabaseClient } from '@/services/supabase';
import type {
  ActivityNotification,
  AppLocale,
  AvatarBorderId,
  BlockedAccountSummary,
  CatalogItem,
  CollectionList,
  CommentPolicy,
  ContentReportInput,
  CoverSeed,
  DeckSettings,
  FavoriteArtist,
  LibraryViewMode,
  MediaFormat,
  MusicKind,
  NotificationKind,
  PendingFollowRequest,
  Review,
  ReviewComment,
  ReviewPrivacy,
  ThemePreference,
  UserProfile,
  UserProfileSummary,
} from '@/types/liner';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMPTY_HISTOGRAM = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

export function isUuid(id: string | undefined | null): boolean {
  return Boolean(id && UUID_REGEX.test(id));
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

const VALID_SEEDS = new Set<CoverSeed>([
  'amber',
  'horizon',
  'chrome',
  'mint',
  'velvet',
  'vermilion',
  'cobalt',
  'noir',
]);

function normalizeSeed(raw: string | null | undefined): CoverSeed {
  if (raw && VALID_SEEDS.has(raw as CoverSeed)) {
    return raw as CoverSeed;
  }
  return 'amber';
}

function isMissingColumnError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    msg.includes('column') ||
    msg.includes('schema cache')
  );
}

function isMissingRpcOrTableError(
  err: { code?: string; message?: string } | null | undefined
): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === '42883' ||
    err.code === 'PGRST202' ||
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    msg.includes('could not find the function') ||
    msg.includes('does not exist')
  );
}

function toErrorMessage(err: unknown, fallback = 'Network error'): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  return fallback;
}

function mapCatalogRow(
  row: Record<string, unknown>,
  statsMap?: Map<string, { avg: number; count: number }>,
  histMap?: Map<string, number[]>
): CatalogItem {
  const id = row.id as string;
  const st = statsMap?.get(id);
  return {
    id,
    externalId: (row.external_id as string) || undefined,
    provider: (row.provider as CatalogItem['provider']) || 'spotify',
    kind: (row.kind as MusicKind) || 'album',
    title: (row.title as string) || 'Untitled',
    artist: (row.artist as string) || 'Unknown',
    artistId: (row.artist_external_id as string) || undefined,
    year: Number(row.release_year) || new Date().getFullYear(),
    durationLabel: (row.duration_label as string) || '',
    genre: (row.genre as string) || 'Music',
    coverUrl: (row.cover_url as string) || undefined,
    coverSeed: normalizeSeed(row.cover_seed as string),
    previewUrl: (row.preview_url as string) || undefined,
    tracks: Array.isArray(row.tracks) ? (row.tracks as string[]) : undefined,
    communityAvg: st?.avg ?? 0,
    communityCount: st?.count ?? 0,
    ratingHistogram: histMap?.get(id) ?? [...EMPTY_HISTOGRAM],
  };
}

function sanitizeTrackRatings(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = k.trim();
    const num = Number(v);
    if (key && Number.isFinite(num) && num >= 0.5 && num <= 5) {
      out[key] = Math.round(num * 2) / 2;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function mapReviewRow(
  row: Record<string, unknown>,
  viewerId: string | null,
  likesByReview: Map<string, Set<string>>,
  commentsCountMap: Map<string, number>
): Review {
  const prof =
    (row.profiles as {
      handle?: string;
      display_name?: string;
      avatar_url?: string | null;
      avatar_border_id?: string | null;
    } | null) || {};
  const handle = prof.handle || 'listener';
  const initial = (prof.display_name || handle).slice(0, 1).toUpperCase();
  const id = row.id as string;
  const likers = likesByReview.get(id) ?? new Set<string>();
  const createdAtIso = row.created_at as string;

  return {
    id,
    itemId: row.item_id as string,
    authorId: row.user_id as string,
    authorHandle: handle,
    authorInitial: initial,
    authorAvatarUrl: (prof.avatar_url as string | null) ?? null,
    authorAvatarBorderId: normalizeAvatarBorderId(prof.avatar_border_id),
    createdAtIso,
    createdAtLabel: formatRelativeTime(createdAtIso),
    rating: row.rating !== null && row.rating !== undefined ? Number(row.rating) : null,
    format: (row.format as MediaFormat) || 'vinyl',
    isFormatOverride: Boolean(row.is_format_override),
    bestTrack: (row.best_track as string) || undefined,
    trackRatings: sanitizeTrackRatings(row.track_ratings),
    body: (row.body as string) || '',
    stickerTag: (row.sticker_tag as string) || undefined,
    privacy: (row.privacy as ReviewPrivacy) || 'public',
    commentPolicy: (row.comment_policy as CommentPolicy) || 'friends',
    contentWarning: (row.content_warning as string) || undefined,
    likesCount: likers.size,
    likedByMe: Boolean(viewerId && likers.has(viewerId)),
    commentsCount: commentsCountMap.get(id) ?? 0,
    isOwn: Boolean(viewerId && row.user_id === viewerId),
  };
}

export interface HydrationResult {
  schemaMissing: boolean;
  permissionError?: string;
  hydrateError?: string;
  profile?: Partial<UserProfile>;
  settings?: Partial<DeckSettings>;
  catalog?: CatalogItem[];
  reviews?: Review[];
  collections?: CollectionList[];
  followingIds?: string[];
  mutualFriendIds?: string[];
  outgoingPendingFollowIds?: string[];
  pendingFollowRequests?: PendingFollowRequest[];
  spinLaterItemIds?: string[];
  notifications?: ActivityNotification[];
}

/**
 * Inserts a profile ONLY if missing (`ignoreDuplicates: true`) so existing
 * edited display names, bios, and handles are never overwritten on sign-in.
 */
export async function ensureUserProfile(
  userId: string,
  handle: string,
  displayName: string
): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Supabase not configured' };

  const cleanHandle = handle
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 24);

  const { error } = await supabase.from('profiles').upsert(
    {
      id: userId,
      handle: cleanHandle || `liner_${userId.slice(0, 6)}`,
      display_name: displayName.trim() || cleanHandle || 'Liner Listener',
    },
    { onConflict: 'id', ignoreDuplicates: true }
  );

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

async function queryReviewsWithFallback(
  userFilterIds: string[] | null,
  limitCount: number
) {
  const supabase = getSupabaseClient();
  if (!supabase) return { data: [] as Record<string, unknown>[], error: null };

  const buildQuery = (withAvatarCols: boolean) => {
    const profileCols = withAvatarCols
      ? 'handle, display_name, avatar_url, avatar_border_id'
      : 'handle, display_name';
    let q = supabase
      .from('reviews')
      .select(`*, catalog_items(*), profiles:profiles!reviews_user_id_fkey(${profileCols})`)
      .order('created_at', { ascending: false })
      .limit(limitCount);
    if (userFilterIds && userFilterIds.length > 0) {
      q = q.in('user_id', userFilterIds);
    }
    return q;
  };

  const first = await buildQuery(true);
  if (!first.error) {
    return { data: (first.data ?? []) as Record<string, unknown>[], error: null };
  }
  if (isMissingColumnError(first.error)) {
    const fallback = await buildQuery(false);
    return {
      data: (fallback.data ?? []) as Record<string, unknown>[],
      error: fallback.error,
    };
  }
  return { data: [] as Record<string, unknown>[], error: first.error };
}

function sanitizeFavoriteArtists(raw: unknown): FavoriteArtist[] {
  if (!Array.isArray(raw)) return [];
  const validSeeds = new Set<CoverSeed>([
    'amber',
    'horizon',
    'chrome',
    'mint',
    'velvet',
    'vermilion',
    'cobalt',
    'noir',
  ]);
  const out: FavoriteArtist[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (!id || !name || seen.has(id.toLowerCase())) continue;
    seen.add(id.toLowerCase());
    const seedRaw = typeof obj.coverSeed === 'string' ? (obj.coverSeed as CoverSeed) : 'vermilion';
    out.push({
      id,
      name,
      genre: typeof obj.genre === 'string' ? obj.genre : undefined,
      coverUrl: typeof obj.coverUrl === 'string' ? obj.coverUrl : undefined,
      coverSeed: validSeeds.has(seedRaw) ? seedRaw : 'vermilion',
    });
    if (out.length >= 6) break;
  }
  return out;
}

export async function fetchHydrationBundle(userId: string): Promise<HydrationResult> {
  const supabase = getSupabaseClient();
  if (!supabase) return { schemaMissing: false };

  const { data: profileRow, error: profileErr } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (profileErr) {
    const msg = profileErr.message.toLowerCase();
    if (profileErr.code === '42501' || msg.includes('permission denied')) {
      return { schemaMissing: false, permissionError: profileErr.message };
    }
    if (
      profileErr.code === '42P01' ||
      profileErr.code === 'PGRST205' ||
      msg.includes('could not find the table') ||
      msg.includes('does not exist')
    ) {
      return { schemaMissing: true };
    }
    return { schemaMissing: false, hydrateError: profileErr.message };
  }

  const [catalogRes, reviewsRes, followsRes, blocksRes, mutesRes, collectionsRes] =
    await Promise.all([
      supabase.from('catalog_items').select('*').order('created_at', { ascending: false }).limit(80),
      queryReviewsWithFallback(null, 60),
      supabase
        .from('follows')
        .select('follower_id, following_id, status, created_at')
        .or(`follower_id.eq.${userId},following_id.eq.${userId}`)
        .limit(500),
      supabase.from('blocks').select('blocked_id').eq('blocker_id', userId),
      supabase.from('muted_keywords').select('keyword').eq('user_id', userId),
      supabase
        .from('collections')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(50),
    ]);

  const primaryError = reviewsRes.error || followsRes.error || collectionsRes.error;
  if (primaryError) {
    const msg = primaryError.message.toLowerCase();
    if (primaryError.code === '42501' || msg.includes('permission denied')) {
      return { schemaMissing: false, permissionError: primaryError.message };
    }
    return { schemaMissing: false, hydrateError: primaryError.message };
  }

  const follows = followsRes.data ?? [];
  const followingIds = follows
    .filter((f) => f.follower_id === userId && f.status === 'approved')
    .map((f) => f.following_id as string);
  const approvedFollowerIdSet = new Set(
    follows
      .filter((f) => f.following_id === userId && f.status === 'approved')
      .map((f) => f.follower_id as string)
  );
  const mutualFriendIds = followingIds.filter((id) => approvedFollowerIdSet.has(id));
  const outgoingPendingFollowIds = follows
    .filter((f) => f.follower_id === userId && f.status === 'pending')
    .map((f) => f.following_id as string);
  const followersCount = approvedFollowerIdSet.size;

  // Fetch scoped following reviews so friends' notes are never drowned out by global limit(60)
  let mergedReviewRows = [...reviewsRes.data];
  if (followingIds.length > 0) {
    const scopedRes = await queryReviewsWithFallback([userId, ...followingIds], 60);
    if (!scopedRes.error && scopedRes.data.length > 0) {
      const seen = new Set(mergedReviewRows.map((r) => r.id as string));
      for (const row of scopedRes.data) {
        const id = row.id as string;
        if (!seen.has(id)) {
          seen.add(id);
          mergedReviewRows.push(row);
        }
      }
      mergedReviewRows.sort(
        (a, b) =>
          new Date(b.created_at as string).getTime() -
          new Date(a.created_at as string).getTime()
      );
    }
  }

  const reviewIds = mergedReviewRows.map((r) => r.id as string);
  const collectionIds = (collectionsRes.data ?? []).map((c) => c.id as string);

  const [reactionsRes, commentCountRes, colItemsRes, spinLaterRes, notifications] = await Promise.all([
    reviewIds.length > 0
      ? supabase
          .from('review_reactions')
          .select('review_id, user_id, reaction_key')
          .in('review_id', reviewIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    reviewIds.length > 0
      ? supabase.from('review_comments').select('review_id').in('review_id', reviewIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    collectionIds.length > 0
      ? supabase
          .from('collection_items')
          .select('collection_id, item_id, position, catalog_items(*)')
          .in('collection_id', collectionIds)
          .order('position', { ascending: true })
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    supabase
      .from('spin_later')
      .select('item_id, created_at, catalog_items(*)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(100),
    fetchNotificationsRemote(userId),
  ]);

  const spinLaterRows = !spinLaterRes.error
    ? ((spinLaterRes.data ?? []) as Record<string, unknown>[])
    : [];
  const spinLaterItemIds = spinLaterRows
    .map((r) => r.item_id as string)
    .filter((id): id is string => Boolean(id));

  // Build catalog map from recent catalog, review joins, collection item joins, spin_later joins, and missing top-4 pins
  const rawCatalogRows = new Map<string, Record<string, unknown>>();
  for (const row of (catalogRes.data ?? []) as Record<string, unknown>[]) {
    if (typeof row.id === 'string') rawCatalogRows.set(row.id, row);
  }
  for (const row of mergedReviewRows) {
    const joined = row.catalog_items as Record<string, unknown> | null;
    if (joined && typeof joined.id === 'string' && !rawCatalogRows.has(joined.id)) {
      rawCatalogRows.set(joined.id, joined);
    }
  }
  for (const ci of (colItemsRes.data ?? []) as Record<string, unknown>[]) {
    const joined = ci.catalog_items as Record<string, unknown> | null;
    if (joined && typeof joined.id === 'string' && !rawCatalogRows.has(joined.id)) {
      rawCatalogRows.set(joined.id, joined);
    }
  }
  for (const sl of spinLaterRows) {
    const joined = sl.catalog_items as Record<string, unknown> | null;
    if (joined && typeof joined.id === 'string' && !rawCatalogRows.has(joined.id)) {
      rawCatalogRows.set(joined.id, joined);
    }
  }

  const topFourIds = Array.isArray(profileRow?.top_four_item_ids)
    ? (profileRow.top_four_item_ids as string[]).filter((id) => isUuid(id))
    : [];
  const missingTopFourIds = topFourIds.filter((id) => !rawCatalogRows.has(id));
  if (missingTopFourIds.length > 0) {
    const { data: missingRows } = await supabase
      .from('catalog_items')
      .select('*')
      .in('id', missingTopFourIds);
    for (const row of (missingRows ?? []) as Record<string, unknown>[]) {
      if (typeof row.id === 'string') rawCatalogRows.set(row.id, row);
    }
  }

  const allCatalogIds = Array.from(rawCatalogRows.keys());
  const statsRes =
    allCatalogIds.length > 0
      ? await supabase
          .from('catalog_community_stats')
          .select('*')
          .in('item_id', allCatalogIds.slice(0, 200))
      : { data: [] as Record<string, unknown>[] };

  const statsMap = new Map<string, { avg: number; count: number }>();
  for (const row of (statsRes.data ?? []) as Record<string, unknown>[]) {
    statsMap.set(row.item_id as string, {
      avg: Number(row.community_avg) || 0,
      count: Number(row.rating_count) || 0,
    });
  }

  const histMap = new Map<string, number[]>();
  for (const rev of mergedReviewRows) {
    if (rev.privacy === 'public' && rev.rating !== null && rev.rating !== undefined) {
      const arr = histMap.get(rev.item_id as string) ?? [...EMPTY_HISTOGRAM];
      const idx = Math.min(9, Math.max(0, Math.round(Number(rev.rating) * 2) - 1));
      arr[idx] += 1;
      histMap.set(rev.item_id as string, arr);
    }
  }

  const catalog: CatalogItem[] = Array.from(rawCatalogRows.values()).map((row) =>
    mapCatalogRow(row, statsMap, histMap)
  );

  const likesByReview = new Map<string, Set<string>>();
  for (const rx of (reactionsRes.data ?? []) as Record<string, unknown>[]) {
    const rId = rx.review_id as string;
    const uId = rx.user_id as string;
    const set = likesByReview.get(rId) ?? new Set<string>();
    set.add(uId);
    likesByReview.set(rId, set);
  }

  const commentsCountMap = new Map<string, number>();
  for (const cm of (commentCountRes.data ?? []) as Record<string, unknown>[]) {
    const rId = cm.review_id as string;
    commentsCountMap.set(rId, (commentsCountMap.get(rId) ?? 0) + 1);
  }

  const reviews: Review[] = mergedReviewRows.map((row) =>
    mapReviewRow(row, userId, likesByReview, commentsCountMap)
  );

  const pendingFollowerRows = follows.filter(
    (f) => f.following_id === userId && f.status === 'pending'
  );
  let pendingFollowRequests: PendingFollowRequest[] = [];
  if (pendingFollowerRows.length > 0) {
    const ids = pendingFollowerRows.map((r) => r.follower_id as string);
    let { data: reqProfiles, error: reqErr } = await supabase
      .from('profiles')
      .select('id, handle, display_name, avatar_url, avatar_border_id')
      .in('id', ids);
    if (reqErr && isMissingColumnError(reqErr)) {
      const fallback = await supabase
        .from('profiles')
        .select('id, handle, display_name')
        .in('id', ids);
      reqProfiles = fallback.data as typeof reqProfiles;
    }
    const pMap = new Map(((reqProfiles ?? []) as Record<string, unknown>[]).map((p) => [p.id as string, p]));
    pendingFollowRequests = pendingFollowerRows.map((r) => {
      const p = pMap.get(r.follower_id as string);
      const createdAtIso = r.created_at as string;
      return {
        followerId: r.follower_id as string,
        handle: (p?.handle as string) || 'listener',
        displayName: (p?.display_name as string) || 'Listener',
        createdAtLabel: formatRelativeTime(createdAtIso),
        createdAtIso,
      };
    });
  }

  const colItems = (colItemsRes.data ?? []) as Record<string, unknown>[];
  const collections: CollectionList[] = (collectionsRes.data ?? []).map((c) => ({
    id: c.id as string,
    title: c.title as string,
    description: (c.description as string) || '',
    isPublic: Boolean(c.is_public),
    itemIds: colItems
      .filter((ci) => ci.collection_id === c.id)
      .map((ci) => ci.item_id as string),
  }));

  const blockedUserIds = (blocksRes.data ?? []).map((b) => b.blocked_id as string);
  const mutedKeywords = (mutesRes.data ?? []).map((m) => m.keyword as string);

  const profile: Partial<UserProfile> | undefined = profileRow
    ? {
        id: profileRow.id as string,
        handle: profileRow.handle as string,
        displayName: profileRow.display_name as string,
        bio: (profileRow.bio as string) || '',
        vibeTags: Array.isArray(profileRow.vibe_tags) ? (profileRow.vibe_tags as string[]) : [],
        topFourItemIds: Array.isArray(profileRow.top_four_item_ids)
          ? (profileRow.top_four_item_ids as string[])
          : [],
        favoriteArtists: sanitizeFavoriteArtists(profileRow.favorite_artists),
        libraryView: (profileRow.library_view as LibraryViewMode) || 'shelf',
        followersCount,
        followingCount: followingIds.length,
        isPrivateAccount: Boolean(profileRow.is_private_account),
        avatarUrl: (profileRow.avatar_url as string | null) ?? null,
        avatarBorderId: normalizeAvatarBorderId(profileRow.avatar_border_id as string | undefined),
        customAccent: (profileRow.custom_accent as string | null) ?? null,
      }
    : undefined;

  const settings: Partial<DeckSettings> | undefined = profileRow
    ? {
        language: normalizeAppLocale(profileRow.preferred_language),
        themePreference: (profileRow.theme_preference as ThemePreference) || 'acrylic',
        albumDefaultFormat: 'vinyl',
        songDefaultFormat: 'cd',
        defaultPrivacy: (profileRow.default_privacy as ReviewPrivacy) || 'public',
        defaultCommentPolicy: (profileRow.default_comment_policy as CommentPolicy) || 'friends',
        contributeToCommunityScores: Boolean(profileRow.contribute_to_community_scores),
        isPrivateAccount: Boolean(profileRow.is_private_account),
        onboardingCompleted: Boolean(profileRow.onboarding_completed),
        blockedUserIds,
        mutedKeywords,
      }
    : undefined;

  return {
    schemaMissing: false,
    profile,
    settings,
    catalog,
    reviews,
    collections,
    followingIds,
    mutualFriendIds,
    outgoingPendingFollowIds,
    pendingFollowRequests,
    spinLaterItemIds,
    notifications,
  };
}

export async function fetchScopedReviewsRemote(
  userId: string,
  scope: 'following' | 'friends' | 'all',
  filterAuthorIds?: string[]
): Promise<{ reviews: Review[]; catalog: CatalogItem[]; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { reviews: [], catalog: [] };

  const authorIds =
    scope === 'all'
      ? null
      : Array.from(new Set([userId, ...(filterAuthorIds ?? [])].filter((id) => isUuid(id))));

  if (scope !== 'all' && (!authorIds || authorIds.length === 0)) {
    return { reviews: [], catalog: [] };
  }

  const res = await queryReviewsWithFallback(authorIds, 60);
  if (res.error) {
    return { reviews: [], catalog: [], error: res.error.message };
  }

  const reviewRows = res.data;
  const reviewIds = reviewRows.map((r) => r.id as string);

  const [reactionsRes, commentCountRes] = await Promise.all([
    reviewIds.length > 0
      ? supabase
          .from('review_reactions')
          .select('review_id, user_id')
          .in('review_id', reviewIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    reviewIds.length > 0
      ? supabase.from('review_comments').select('review_id').in('review_id', reviewIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ]);

  const likesByReview = new Map<string, Set<string>>();
  for (const rx of (reactionsRes.data ?? []) as Record<string, unknown>[]) {
    const set = likesByReview.get(rx.review_id as string) ?? new Set<string>();
    set.add(rx.user_id as string);
    likesByReview.set(rx.review_id as string, set);
  }
  const commentsCountMap = new Map<string, number>();
  for (const cm of (commentCountRes.data ?? []) as Record<string, unknown>[]) {
    commentsCountMap.set(
      cm.review_id as string,
      (commentsCountMap.get(cm.review_id as string) ?? 0) + 1
    );
  }

  const catalogMap = new Map<string, CatalogItem>();
  for (const row of reviewRows) {
    const joined = row.catalog_items as Record<string, unknown> | null;
    if (joined && typeof joined.id === 'string' && !catalogMap.has(joined.id)) {
      catalogMap.set(joined.id, mapCatalogRow(joined));
    }
  }

  const reviews = reviewRows.map((row) =>
    mapReviewRow(row, userId, likesByReview, commentsCountMap)
  );

  return { reviews, catalog: Array.from(catalogMap.values()) };
}

export async function syncProfileSettingsRemote(
  userId: string,
  profile: UserProfile,
  settings: DeckSettings
): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: true };

  const activeLocale: AppLocale = normalizeAppLocale(settings.language) ?? detectDeviceLocale();

  const cleanHandle = profile.handle
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 24);

  // Never persist Demo Mode base64 data URIs to Postgres
  const safeAvatarUrl =
    profile.avatarUrl && !profile.avatarUrl.startsWith('data:')
      ? profile.avatarUrl
      : profile.avatarUrl === null
        ? null
        : undefined;
  const safeBorderId = normalizeAvatarBorderId(profile.avatarBorderId);

  const basePayload = {
    handle: cleanHandle.length >= 2 ? cleanHandle : undefined,
    display_name: profile.displayName.trim() || cleanHandle || 'Listener',
    bio: profile.bio,
    vibe_tags: profile.vibeTags,
    library_view: profile.libraryView,
    top_four_item_ids: profile.topFourItemIds.filter((id) => isUuid(id)),
    custom_accent: profile.customAccent ?? null,
    theme_preference: settings.themePreference,
    album_default_format: 'vinyl' as const,
    song_default_format: 'cd' as const,
    default_privacy: settings.defaultPrivacy,
    default_comment_policy: settings.defaultCommentPolicy,
    contribute_to_community_scores: settings.contributeToCommunityScores,
    is_private_account: settings.isPrivateAccount,
    onboarding_completed: settings.onboardingCompleted,
    updated_at: new Date().toISOString(),
  };

  const fullPayload = {
    ...basePayload,
    ...(safeAvatarUrl !== undefined ? { avatar_url: safeAvatarUrl } : {}),
    avatar_border_id: safeBorderId,
    preferred_language: normalizeAppLocale(settings.language) ?? null,
    favorite_artists: sanitizeFavoriteArtists(profile.favoriteArtists),
  };

  try {
    const { error } = await supabase.from('profiles').update(fullPayload).eq('id', userId);

    if (!error) return { ok: true };

    if (error.code === '23505') {
      return { ok: false, error: translate(activeLocale, 'profile.errUpdateFailed') };
    }

    if (isMissingColumnError(error)) {
      const retry = await supabase.from('profiles').update(basePayload).eq('id', userId);
      if (retry.error) {
        if (retry.error.code === '23505') {
          return { ok: false, error: translate(activeLocale, 'profile.errUpdateFailed') };
        }
        return { ok: false, error: retry.error.message };
      }
      if (Boolean(safeAvatarUrl) || safeBorderId !== 'none') {
        return {
          ok: false,
          error: 'Run migration 004_avatars_and_borders.sql to sync custom avatars and borders.',
        };
      }
      return { ok: true };
    }

    return { ok: false, error: error.message };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export async function searchProfilesRemote(query: string): Promise<UserProfileSummary[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];

  const clean = query.trim().replace(/^@+/, '').replace(/[%_\\,()]/g, '');
  if (!clean) return [];

  const pattern = `%${clean}%`;
  try {
    let { data, error } = await supabase
      .from('profiles')
      .select('id, handle, display_name, avatar_url, avatar_border_id, custom_accent, is_private_account')
      .or(`handle.ilike.${pattern},display_name.ilike.${pattern}`)
      .limit(20);

    if (error && isMissingColumnError(error)) {
      const fallback = await supabase
        .from('profiles')
        .select('id, handle, display_name, custom_accent, is_private_account')
        .or(`handle.ilike.${pattern},display_name.ilike.${pattern}`)
        .limit(20);
      data = fallback.data as typeof data;
      error = fallback.error;
    }

    if (error || !data) return [];

    return (data as Record<string, unknown>[]).map((row) => ({
      id: row.id as string,
      handle: row.handle as string,
      displayName: (row.display_name as string) || (row.handle as string),
      avatarUrl: (row.avatar_url as string | null) ?? null,
      avatarBorderId: normalizeAvatarBorderId(row.avatar_border_id as string | undefined),
      customAccent: (row.custom_accent as string | null) ?? null,
      isPrivateAccount: Boolean(row.is_private_account),
    }));
  } catch {
    return [];
  }
}

export async function fetchCatalogHistogramRemote(itemId: string): Promise<number[]> {
  const supabase = getSupabaseClient();
  if (!supabase || !isUuid(itemId)) return [...EMPTY_HISTOGRAM];

  try {
    const { data, error } = await supabase.rpc('get_catalog_rating_histogram', {
      target_item_id: itemId,
    });

    if (error || !Array.isArray(data) || data.length !== 10) {
      return [...EMPTY_HISTOGRAM];
    }
    return data.map((v) => Math.max(0, Number(v) || 0));
  } catch {
    return [...EMPTY_HISTOGRAM];
  }
}

export async function fetchItemDetailRemote(
  id: string,
  viewerId: string | null = null
): Promise<{ item: CatalogItem | null; reviews: Review[] }> {
  const supabase = getSupabaseClient();
  if (!supabase || !id) return { item: null, reviews: [] };

  let catalogRow: Record<string, unknown> | null = null;

  if (isUuid(id)) {
    const { data } = await supabase.from('catalog_items').select('*').eq('id', id).maybeSingle();
    catalogRow = (data as Record<string, unknown> | null) ?? null;
  } else {
    const parts = id.split(':');
    const maybeExtId = parts.length >= 3 ? parts.slice(2).join(':') : id;
    const { data } = await supabase
      .from('catalog_items')
      .select('*')
      .eq('external_id', maybeExtId)
      .maybeSingle();
    catalogRow = (data as Record<string, unknown> | null) ?? null;
  }

  if (!catalogRow || typeof catalogRow.id !== 'string') {
    return { item: null, reviews: [] };
  }

  const dbItemId = catalogRow.id;

  const queryItemReviews = async (withAvatarCols: boolean) => {
    const profileCols = withAvatarCols
      ? 'handle, display_name, avatar_url, avatar_border_id'
      : 'handle, display_name';
    return supabase
      .from('reviews')
      .select(`*, profiles:profiles!reviews_user_id_fkey(${profileCols})`)
      .eq('item_id', dbItemId)
      .order('created_at', { ascending: false })
      .limit(50);
  };

  const [statsRes, histogram, firstReviewsRes] = await Promise.all([
    supabase
      .from('catalog_community_stats')
      .select('*')
      .eq('item_id', dbItemId)
      .maybeSingle(),
    fetchCatalogHistogramRemote(dbItemId),
    queryItemReviews(true),
  ]);

  let reviewRows = (firstReviewsRes.data ?? []) as Record<string, unknown>[];
  if (firstReviewsRes.error && isMissingColumnError(firstReviewsRes.error)) {
    const fallbackRes = await queryItemReviews(false);
    reviewRows = (fallbackRes.data ?? []) as Record<string, unknown>[];
  }

  const reviewIds = reviewRows.map((r) => r.id as string);
  const [reactionsRes, commentCountRes] = await Promise.all([
    reviewIds.length > 0
      ? supabase
          .from('review_reactions')
          .select('review_id, user_id')
          .in('review_id', reviewIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    reviewIds.length > 0
      ? supabase.from('review_comments').select('review_id').in('review_id', reviewIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ]);

  const likesByReview = new Map<string, Set<string>>();
  for (const rx of (reactionsRes.data ?? []) as Record<string, unknown>[]) {
    const set = likesByReview.get(rx.review_id as string) ?? new Set<string>();
    set.add(rx.user_id as string);
    likesByReview.set(rx.review_id as string, set);
  }
  const commentsCountMap = new Map<string, number>();
  for (const cm of (commentCountRes.data ?? []) as Record<string, unknown>[]) {
    commentsCountMap.set(
      cm.review_id as string,
      (commentsCountMap.get(cm.review_id as string) ?? 0) + 1
    );
  }

  const statsMap = new Map<string, { avg: number; count: number }>();
  if (statsRes.data) {
    statsMap.set(dbItemId, {
      avg: Number(statsRes.data.community_avg) || 0,
      count: Number(statsRes.data.rating_count) || 0,
    });
  }
  const histMap = new Map<string, number[]>([[dbItemId, histogram]]);

  return {
    item: mapCatalogRow(catalogRow, statsMap, histMap),
    reviews: reviewRows.map((row) =>
      mapReviewRow(row, viewerId, likesByReview, commentsCountMap)
    ),
  };
}

export async function upsertCatalogItemRemote(item: CatalogItem): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  if (isUuid(item.id)) return item.id;

  const externalId = item.externalId || item.id;
  const provider = item.provider || 'manual';

  try {
    const { data: existing } = await supabase
      .from('catalog_items')
      .select('id')
      .eq('provider', provider)
      .eq('external_id', externalId)
      .maybeSingle();

    if (existing?.id) return existing.id as string;

    const basePayload = {
      provider,
      external_id: externalId,
      kind: item.kind,
      title: item.title,
      artist: item.artist,
      release_year: item.year,
      duration_label: item.durationLabel,
      genre: item.genre,
      cover_url: item.coverUrl || null,
      cover_seed: item.coverSeed,
      tracks: item.tracks || [],
    };

    const payloadWithExtras = {
      ...basePayload,
      preview_url: item.previewUrl || null,
      artist_external_id: item.artistId || null,
    };

    const firstAttempt = await supabase
      .from('catalog_items')
      .upsert(payloadWithExtras, {
        onConflict: 'provider,external_id',
        ignoreDuplicates: true,
      })
      .select('id')
      .maybeSingle();

    if (!firstAttempt.error && firstAttempt.data?.id) {
      return firstAttempt.data.id as string;
    }

    if (firstAttempt.error && isMissingColumnError(firstAttempt.error)) {
      const fallbackAttempt = await supabase
        .from('catalog_items')
        .upsert(basePayload, {
          onConflict: 'provider,external_id',
          ignoreDuplicates: true,
        })
        .select('id')
        .maybeSingle();

      if (!fallbackAttempt.error && fallbackAttempt.data?.id) {
        return fallbackAttempt.data.id as string;
      }
    }

    // Re-select after conflict/ignoreDuplicates so concurrent inserts resolve cleanly
    const { data: resolved } = await supabase
      .from('catalog_items')
      .select('id')
      .eq('provider', provider)
      .eq('external_id', externalId)
      .maybeSingle();

    return (resolved?.id as string) ?? null;
  } catch {
    return null;
  }
}

export async function insertReviewRemote(
  userId: string,
  item: CatalogItem,
  review: Review
): Promise<{ reviewId: string; dbItemId: string } | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  try {
    const dbItemId = await upsertCatalogItemRemote(item);
    if (!dbItemId) return null;

    const basePayload = {
      user_id: userId,
      item_id: dbItemId,
      rating: review.rating,
      format: review.format,
      is_format_override: review.isFormatOverride,
      best_track: review.bestTrack || null,
      body: review.body,
      sticker_tag: review.stickerTag || null,
      privacy: review.privacy,
      comment_policy: review.commentPolicy,
      content_warning: review.contentWarning || null,
    };

    const fullPayload = {
      ...basePayload,
      track_ratings: sanitizeTrackRatings(review.trackRatings) ?? {},
    };

    let { data, error } = await supabase
      .from('reviews')
      .insert(fullPayload)
      .select('id')
      .single();

    if (error && isMissingColumnError(error)) {
      const fallback = await supabase
        .from('reviews')
        .insert(basePayload)
        .select('id')
        .single();
      data = fallback.data;
      error = fallback.error;
    }

    if (error || !data) return null;
    return { reviewId: data.id as string, dbItemId };
  } catch {
    return null;
  }
}

export async function updateReviewRemote(
  reviewId: string,
  userId: string,
  updates: {
    rating: number | null;
    format: MediaFormat;
    isFormatOverride: boolean;
    bestTrack?: string;
    trackRatings?: Record<string, number>;
    body: string;
    stickerTag?: string;
    privacy: ReviewPrivacy;
    commentPolicy: CommentPolicy;
    contentWarning?: string;
  }
): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase || !isUuid(reviewId)) return { ok: true };

  try {
    const basePayload = {
      rating: updates.rating,
      format: updates.format,
      is_format_override: updates.isFormatOverride,
      best_track: updates.bestTrack || null,
      body: updates.body,
      sticker_tag: updates.stickerTag || null,
      privacy: updates.privacy,
      comment_policy: updates.commentPolicy,
      content_warning: updates.contentWarning || null,
      updated_at: new Date().toISOString(),
    };

    let { error } = await supabase
      .from('reviews')
      .update({
        ...basePayload,
        track_ratings: sanitizeTrackRatings(updates.trackRatings) ?? {},
      })
      .eq('id', reviewId)
      .eq('user_id', userId);

    if (error && isMissingColumnError(error)) {
      const fallback = await supabase
        .from('reviews')
        .update(basePayload)
        .eq('id', reviewId)
        .eq('user_id', userId);
      error = fallback.error;
    }

    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export async function deleteReviewRemote(
  reviewId: string,
  userId: string
): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase || !isUuid(reviewId)) return { ok: true };

  try {
    const { error } = await supabase
      .from('reviews')
      .delete()
      .eq('id', reviewId)
      .eq('user_id', userId);

    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export async function toggleLikeRemote(
  reviewId: string,
  userId: string,
  nextLiked: boolean
): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase || !isUuid(reviewId)) return { ok: true };

  try {
    if (nextLiked) {
      const res = await supabase.from('review_reactions').upsert({
        review_id: reviewId,
        user_id: userId,
        reaction_key: 'like',
      });
      if (res.error) {
        const fallback = await supabase.from('review_reactions').upsert({
          review_id: reviewId,
          user_id: userId,
          reaction_key: 'spin',
        });
        if (fallback.error) return { ok: false, error: fallback.error.message };
      }
      return { ok: true };
    } else {
      const { error } = await supabase
        .from('review_reactions')
        .delete()
        .eq('review_id', reviewId)
        .eq('user_id', userId);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export async function fetchReviewCommentsRemote(reviewId: string): Promise<ReviewComment[]> {
  const supabase = getSupabaseClient();
  if (!supabase || !isUuid(reviewId)) return [];

  let { data, error } = await supabase
    .from('review_comments')
    .select('*, profiles:profiles!review_comments_user_id_fkey(handle, display_name, avatar_url, avatar_border_id)')
    .eq('review_id', reviewId)
    .order('created_at', { ascending: true });

  if (error && isMissingColumnError(error)) {
    const fallback = await supabase
      .from('review_comments')
      .select('*, profiles:profiles!review_comments_user_id_fkey(handle, display_name)')
      .eq('review_id', reviewId)
      .order('created_at', { ascending: true });
    data = fallback.data as typeof data;
    error = fallback.error;
  }

  if (error || !data) return [];

  return (data as Record<string, unknown>[]).map((row) => {
    const prof =
      (row.profiles as {
        handle?: string;
        display_name?: string;
        avatar_url?: string | null;
        avatar_border_id?: string | null;
      } | null) || {};
    const handle = prof.handle || 'listener';
    const createdAtIso = row.created_at as string;
    return {
      id: row.id as string,
      reviewId: row.review_id as string,
      authorId: row.user_id as string,
      authorHandle: handle,
      authorInitial: (prof.display_name || handle).slice(0, 1).toUpperCase(),
      authorAvatarUrl: (prof.avatar_url as string | null) ?? null,
      authorAvatarBorderId: normalizeAvatarBorderId(prof.avatar_border_id),
      body: row.body as string,
      createdAtLabel: formatRelativeTime(createdAtIso),
      createdAtIso,
    };
  });
}

export async function postReviewCommentRemote(
  reviewId: string,
  userId: string,
  body: string
): Promise<{ ok: boolean; commentId?: string; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase || !isUuid(reviewId)) {
    return { ok: true };
  }

  try {
    const { data, error } = await supabase
      .from('review_comments')
      .insert({
        review_id: reviewId,
        user_id: userId,
        body: body.trim(),
      })
      .select('id')
      .single();

    if (error) return { ok: false, error: error.message };
    return { ok: true, commentId: data?.id as string | undefined };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export async function deleteReviewCommentRemote(
  commentId: string,
  _userId?: string
): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase || !isUuid(commentId)) return { ok: true };

  try {
    // Do NOT filter by .eq('user_id', userId) so review authors can delete others' comments on their own reviews (per 003/005 RLS).
    const { data, error } = await supabase
      .from('review_comments')
      .delete()
      .eq('id', commentId)
      .select('id');

    if (error) return { ok: false, error: error.message };
    if (!data || data.length === 0) {
      return { ok: false, error: 'Permission denied or comment already deleted.' };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export async function toggleFollowRemote(
  followerId: string,
  followingId: string,
  isCurrentlyFollowingOrPending: boolean,
  targetIsPrivate = false
): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase || !isUuid(followingId)) return { ok: true };

  try {
    if (isCurrentlyFollowingOrPending) {
      const { error } = await supabase
        .from('follows')
        .delete()
        .eq('follower_id', followerId)
        .eq('following_id', followingId);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    const { error } = await supabase.from('follows').upsert(
      {
        follower_id: followerId,
        following_id: followingId,
        status: targetIsPrivate ? 'pending' : 'approved',
      },
      { onConflict: 'follower_id,following_id' }
    );
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export async function respondFollowRequestRemote(
  followerId: string,
  targetUserId: string,
  accept: boolean
): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase || !isUuid(followerId)) return { ok: true };

  try {
    if (accept) {
      const { error } = await supabase
        .from('follows')
        .update({ status: 'approved' })
        .eq('follower_id', followerId)
        .eq('following_id', targetUserId);
      if (error) return { ok: false, error: error.message };
    } else {
      const { error } = await supabase
        .from('follows')
        .delete()
        .eq('follower_id', followerId)
        .eq('following_id', targetUserId);
      if (error) return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export async function insertBlockRemote(
  blockerId: string,
  blockedId: string
): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase || !isUuid(blockedId)) return { ok: true };
  try {
    const [blockRes, followRes] = await Promise.all([
      supabase.from('blocks').upsert({ blocker_id: blockerId, blocked_id: blockedId }),
      supabase
        .from('follows')
        .delete()
        .or(
          `and(follower_id.eq.${blockerId},following_id.eq.${blockedId}),and(follower_id.eq.${blockedId},following_id.eq.${blockerId})`
        ),
    ]);
    if (blockRes.error) return { ok: false, error: blockRes.error.message };
    if (followRes.error) return { ok: false, error: followRes.error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export async function deleteBlockRemote(
  blockerId: string,
  blockedId: string
): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase || !isUuid(blockedId)) return { ok: true };
  try {
    const { error } = await supabase
      .from('blocks')
      .delete()
      .eq('blocker_id', blockerId)
      .eq('blocked_id', blockedId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export async function getMyBlockedAccountsRemote(): Promise<BlockedAccountSummary[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];

  try {
    const { data, error } = await supabase.rpc('get_my_blocked_accounts');
    if (!error && Array.isArray(data)) {
      return (data as Record<string, unknown>[]).map((row) => ({
        id: row.id as string,
        handle: (row.handle as string) || 'listener',
        displayName: (row.display_name as string) || (row.handle as string) || 'Listener',
        avatarUrl: (row.avatar_url as string | null) ?? null,
        avatarBorderId: normalizeAvatarBorderId(row.avatar_border_id as string | undefined),
      }));
    }

    // Graceful fallback for environments before migration 005
    if (error && isMissingRpcOrTableError(error)) {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) return [];
      const { data: blocks } = await supabase
        .from('blocks')
        .select('blocked_id')
        .eq('blocker_id', uid);
      const ids = (blocks ?? []).map((b) => b.blocked_id as string);
      if (ids.length === 0) return [];
      const { data: profs } = await supabase
        .from('profiles')
        .select('id, handle, display_name')
        .in('id', ids);
      return ((profs ?? []) as Record<string, unknown>[]).map((row) => ({
        id: row.id as string,
        handle: (row.handle as string) || 'listener',
        displayName: (row.display_name as string) || (row.handle as string) || 'Listener',
        avatarUrl: null,
        avatarBorderId: 'none' as const,
      }));
    }

    return [];
  } catch {
    return [];
  }
}

export async function submitContentReportRemote(
  input: ContentReportInput,
  userId?: string,
  locale?: AppLocale
): Promise<{ ok: boolean; error?: string }> {
  const activeLocale = locale ?? detectDeviceLocale();
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { ok: false, error: translate(activeLocale, 'report.signInRequired') };
  }

  try {
    let reporterId = userId;
    if (!reporterId) {
      const { data } = await supabase.auth.getUser();
      reporterId = data.user?.id;
    }

    if (!reporterId || !isUuid(input.targetId)) {
      return { ok: false, error: translate(activeLocale, 'report.signInRequired') };
    }

    const reason = input.reason.trim().slice(0, 120);
    if (reason.length < 2) {
      return { ok: false, error: translate(activeLocale, 'report.failed') };
    }

    const { error } = await supabase.from('content_reports').insert({
      reporter_id: reporterId,
      target_type: input.targetType,
      target_id: input.targetId,
      reason,
      details: (input.details ?? '').trim().slice(0, 500),
      status: 'open',
    });

    if (error) {
      return { ok: false, error: translate(activeLocale, 'report.failed') };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: translate(activeLocale, 'report.failed') };
  }
}

export async function upsertMutedKeywordRemote(userId: string, keyword: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  try {
    await supabase.from('muted_keywords').upsert({ user_id: userId, keyword });
  } catch {
    // Ignore transient failure
  }
}

export async function deleteMutedKeywordRemote(userId: string, keyword: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  try {
    await supabase.from('muted_keywords').delete().eq('user_id', userId).eq('keyword', keyword);
  } catch {
    // Ignore transient failure
  }
}

export async function createCollectionRemote(
  userId: string,
  title: string,
  description: string,
  isPublic: boolean
): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('collections')
      .insert({ user_id: userId, title, description, is_public: isPublic })
      .select('id')
      .single();
    if (error || !data) return null;
    return data.id as string;
  } catch {
    return null;
  }
}

export async function updateCollectionRemote(
  collectionId: string,
  userId: string,
  updates: { title: string; description: string; isPublic: boolean }
): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: true };
  if (!isUuid(collectionId)) {
    return { ok: false, error: 'Collection not synced yet' };
  }
  try {
    const { error } = await supabase
      .from('collections')
      .update({
        title: updates.title,
        description: updates.description,
        is_public: updates.isPublic,
      })
      .eq('id', collectionId)
      .eq('user_id', userId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export async function deleteCollectionRemote(
  collectionId: string,
  userId: string
): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: true };
  if (!isUuid(collectionId)) {
    return { ok: false, error: 'Collection not synced yet' };
  }
  try {
    const { error } = await supabase
      .from('collections')
      .delete()
      .eq('id', collectionId)
      .eq('user_id', userId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export async function addItemToCollectionRemote(
  collectionId: string,
  item: CatalogItem,
  position = 0
): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase || !isUuid(collectionId)) return null;
  try {
    const dbItemId = await upsertCatalogItemRemote(item);
    if (!dbItemId) return null;
    const { error } = await supabase.from('collection_items').upsert(
      { collection_id: collectionId, item_id: dbItemId, position },
      { onConflict: 'collection_id,item_id' }
    );
    if (error) return null;
    return dbItemId;
  } catch {
    return null;
  }
}

export async function removeItemFromCollectionRemote(
  collectionId: string,
  itemId: string
): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: true };
  if (!isUuid(collectionId)) return { ok: false, error: 'Collection not synced yet' };
  if (!isUuid(itemId)) return { ok: true };
  try {
    const { error } = await supabase
      .from('collection_items')
      .delete()
      .eq('collection_id', collectionId)
      .eq('item_id', itemId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export async function reorderCollectionItemsRemote(
  collectionId: string,
  orderedItemIds: string[]
): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: true };
  if (!isUuid(collectionId)) {
    return { ok: false, error: 'Collection not synced yet' };
  }

  const validRows = orderedItemIds
    .filter((id) => isUuid(id))
    .map((itemId, idx) => ({
      collection_id: collectionId,
      item_id: itemId,
      position: idx,
    }));

  if (validRows.length === 0) return { ok: true };

  try {
    const { error } = await supabase
      .from('collection_items')
      .upsert(validRows, { onConflict: 'collection_id,item_id' });

    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export const updateCollectionItemPositionsRemote = reorderCollectionItemsRemote;

export async function fetchUserProfileByHandleRemote(
  handle: string,
  viewerId: string | null
): Promise<{
  profile: UserProfile | null;
  reviews: Review[];
  catalog: CatalogItem[];
  collections: CollectionList[];
}> {
  const supabase = getSupabaseClient();
  if (!supabase) return { profile: null, reviews: [], catalog: [], collections: [] };

  const { data: pRow } = await supabase
    .from('profiles')
    .select('*')
    .eq('handle', handle)
    .maybeSingle();

  if (!pRow) return { profile: null, reviews: [], catalog: [], collections: [] };

  const [revRes, followsRes, colsRes] = await Promise.all([
    supabase
      .from('reviews')
      .select('*, catalog_items(*)')
      .eq('user_id', pRow.id)
      .order('created_at', { ascending: false })
      .limit(40),
    supabase
      .from('follows')
      .select('follower_id, following_id')
      .eq('status', 'approved')
      .or(`follower_id.eq.${pRow.id},following_id.eq.${pRow.id}`),
    supabase
      .from('collections')
      .select('*, collection_items(item_id, position, catalog_items(*))')
      .eq('user_id', pRow.id)
      .eq('is_public', true)
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  const revRows = (revRes.data ?? []) as Record<string, unknown>[];
  const revIds = revRows.map((r) => r.id as string);

  const [reactionsRes, commentsRes] = await Promise.all([
    revIds.length > 0
      ? supabase.from('review_reactions').select('review_id, user_id').in('review_id', revIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    revIds.length > 0
      ? supabase.from('review_comments').select('review_id').in('review_id', revIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ]);

  const likesMap = new Map<string, Set<string>>();
  for (const rx of (reactionsRes.data ?? []) as Record<string, unknown>[]) {
    const set = likesMap.get(rx.review_id as string) ?? new Set<string>();
    set.add(rx.user_id as string);
    likesMap.set(rx.review_id as string, set);
  }
  const commentCounts = new Map<string, number>();
  for (const cm of (commentsRes.data ?? []) as Record<string, unknown>[]) {
    commentCounts.set(cm.review_id as string, (commentCounts.get(cm.review_id as string) ?? 0) + 1);
  }

  const follows = followsRes.data ?? [];
  const followersCount = follows.filter((f) => f.following_id === pRow.id).length;
  const followingCount = follows.filter((f) => f.follower_id === pRow.id).length;

  const avatarUrl = (pRow.avatar_url as string | null) ?? null;
  const avatarBorderId = normalizeAvatarBorderId(pRow.avatar_border_id as string | undefined);

  const profile: UserProfile = {
    id: pRow.id as string,
    handle: pRow.handle as string,
    displayName: (pRow.display_name as string) || (pRow.handle as string),
    bio: (pRow.bio as string) || '',
    vibeTags: Array.isArray(pRow.vibe_tags) ? (pRow.vibe_tags as string[]) : [],
    topFourItemIds: Array.isArray(pRow.top_four_item_ids)
      ? (pRow.top_four_item_ids as string[])
      : [],
    favoriteArtists: sanitizeFavoriteArtists(pRow.favorite_artists),
    libraryView: (pRow.library_view as LibraryViewMode) || 'shelf',
    followersCount,
    followingCount,
    isPrivateAccount: Boolean(pRow.is_private_account),
    avatarUrl,
    avatarBorderId,
    customAccent: (pRow.custom_accent as string | null) ?? null,
  };

  const catalogMap = new Map<string, CatalogItem>();
  const reviews: Review[] = revRows.map((row) => {
    const cRow = row.catalog_items as Record<string, unknown> | null;
    if (cRow && typeof cRow.id === 'string' && !catalogMap.has(cRow.id)) {
      catalogMap.set(cRow.id, mapCatalogRow(cRow));
    }

    const likers = likesMap.get(row.id as string) ?? new Set<string>();
    const createdAtIso = row.created_at as string;
    return {
      id: row.id as string,
      itemId: row.item_id as string,
      authorId: pRow.id as string,
      authorHandle: profile.handle,
      authorInitial: profile.displayName.slice(0, 1).toUpperCase(),
      authorAvatarUrl: avatarUrl,
      authorAvatarBorderId: avatarBorderId,
      createdAtIso,
      createdAtLabel: formatRelativeTime(createdAtIso),
      rating: row.rating !== null && row.rating !== undefined ? Number(row.rating) : null,
      format: (row.format as MediaFormat) || 'vinyl',
      isFormatOverride: Boolean(row.is_format_override),
      bestTrack: (row.best_track as string) || undefined,
      trackRatings: sanitizeTrackRatings(row.track_ratings),
      body: (row.body as string) || '',
      stickerTag: (row.sticker_tag as string) || undefined,
      privacy: (row.privacy as ReviewPrivacy) || 'public',
      commentPolicy: (row.comment_policy as CommentPolicy) || 'friends',
      contentWarning: (row.content_warning as string) || undefined,
      likesCount: likers.size,
      likedByMe: Boolean(viewerId && likers.has(viewerId)),
      commentsCount: commentCounts.get(row.id as string) ?? 0,
      isOwn: Boolean(viewerId && pRow.id === viewerId),
    };
  });

  // Also hydrate Top 4 items if not already loaded from reviews
  const missingTopFour = profile.topFourItemIds.filter(
    (id) => isUuid(id) && !catalogMap.has(id)
  );
  if (missingTopFour.length > 0) {
    const { data: topRows } = await supabase
      .from('catalog_items')
      .select('*')
      .in('id', missingTopFour);
    for (const row of (topRows ?? []) as Record<string, unknown>[]) {
      if (typeof row.id === 'string' && !catalogMap.has(row.id)) {
        catalogMap.set(row.id, mapCatalogRow(row));
      }
    }
  }

  const collections: CollectionList[] = ((colsRes.data ?? []) as Record<string, unknown>[]).map(
    (c) => {
      const itemsArr = Array.isArray(c.collection_items)
        ? ([...(c.collection_items as Record<string, unknown>[])] as Record<string, unknown>[])
        : [];
      itemsArr.sort((a, b) => (Number(a.position) || 0) - (Number(b.position) || 0));
      const itemIds: string[] = [];
      for (const ci of itemsArr) {
        const itemId = ci.item_id as string;
        if (itemId) itemIds.push(itemId);
        const joined = ci.catalog_items as Record<string, unknown> | null;
        if (joined && typeof joined.id === 'string' && !catalogMap.has(joined.id)) {
          catalogMap.set(joined.id, mapCatalogRow(joined));
        }
      }
      return {
        id: c.id as string,
        title: (c.title as string) || 'Collection',
        description: (c.description as string) || '',
        isPublic: Boolean(c.is_public),
        itemIds,
      };
    }
  );

  return { profile, reviews, catalog: Array.from(catalogMap.values()), collections };
}

export interface FollowListProfile {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  avatarBorderId: AvatarBorderId;
  isPrivateAccount: boolean;
}

export async function fetchFollowListRemote(
  targetUserId: string,
  kind: 'followers' | 'following'
): Promise<FollowListProfile[]> {
  const supabase = getSupabaseClient();
  if (!supabase || !isUuid(targetUserId)) return [];

  const isFollowers = kind === 'followers';
  const fkHint = isFollowers ? 'follows_follower_id_fkey' : 'follows_following_id_fkey';
  const filterCol = isFollowers ? 'following_id' : 'follower_id';

  const runQuery = async (withAvatarCols: boolean) => {
    const profileCols = withAvatarCols
      ? 'id, handle, display_name, avatar_url, avatar_border_id, is_private_account'
      : 'id, handle, display_name, is_private_account';
    return supabase
      .from('follows')
      .select(`created_at, profiles:profiles!${fkHint}(${profileCols})`)
      .eq(filterCol, targetUserId)
      .eq('status', 'approved')
      .order('created_at', { ascending: false })
      .limit(200);
  };

  let res = await runQuery(true);
  if (res.error && isMissingColumnError(res.error)) {
    res = await runQuery(false);
  }
  if (res.error || !res.data) return [];

  const out: FollowListProfile[] = [];
  const seen = new Set<string>();
  for (const row of res.data as Record<string, unknown>[]) {
    const prof = row.profiles as {
      id?: string;
      handle?: string;
      display_name?: string;
      avatar_url?: string | null;
      avatar_border_id?: string | null;
      is_private_account?: boolean;
    } | null;
    if (!prof?.id || seen.has(prof.id)) continue;
    seen.add(prof.id);
    out.push({
      id: prof.id,
      handle: prof.handle || 'listener',
      displayName: prof.display_name || prof.handle || 'Listener',
      avatarUrl: prof.avatar_url ?? null,
      avatarBorderId: normalizeAvatarBorderId(prof.avatar_border_id),
      isPrivateAccount: Boolean(prof.is_private_account),
    });
  }
  return out;
}

export async function removeFollowerRemote(
  currentUserId: string,
  followerId: string
): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase || !isUuid(followerId)) return { ok: true };

  try {
    const { error } = await supabase
      .from('follows')
      .delete()
      .eq('follower_id', followerId)
      .eq('following_id', currentUserId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export async function toggleSpinLaterRemote(
  userId: string,
  item: CatalogItem,
  shouldQueue: boolean
): Promise<{ ok: boolean; dbItemId?: string; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase || !isUuid(userId)) return { ok: true };

  try {
    const dbItemId = await upsertCatalogItemRemote(item);
    if (!dbItemId) {
      return { ok: false, error: 'Could not resolve catalog item' };
    }

    if (shouldQueue) {
      const { error } = await supabase
        .from('spin_later')
        .upsert(
          { user_id: userId, item_id: dbItemId },
          { onConflict: 'user_id,item_id', ignoreDuplicates: true }
        );
      if (error) return { ok: false, error: error.message };
      return { ok: true, dbItemId };
    }

    const { error } = await supabase
      .from('spin_later')
      .delete()
      .eq('user_id', userId)
      .eq('item_id', dbItemId);
    if (error) return { ok: false, error: error.message };
    return { ok: true, dbItemId };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export async function fetchNotificationsRemote(
  userId: string
): Promise<ActivityNotification[]> {
  const supabase = getSupabaseClient();
  if (!supabase || !isUuid(userId)) return [];

  const runQuery = async (withAvatarCols: boolean) => {
    const actorCols = withAvatarCols
      ? 'id, handle, display_name, avatar_url, avatar_border_id'
      : 'id, handle, display_name';
    return supabase
      .from('notifications')
      .select(
        `id, kind, review_id, item_id, preview_text, read_at, created_at, actor:profiles!notifications_actor_id_fkey(${actorCols})`
      )
      .eq('recipient_id', userId)
      .order('created_at', { ascending: false })
      .limit(60);
  };

  try {
    let res = await runQuery(true);
    if (res.error && isMissingColumnError(res.error)) {
      res = await runQuery(false);
    }
    if (res.error || !res.data) return [];

    const validKinds = new Set<NotificationKind>([
      'like',
      'comment',
      'follow',
      'follow_request',
    ]);
    const out: ActivityNotification[] = [];
    for (const row of res.data as Record<string, unknown>[]) {
      const kind = row.kind as NotificationKind;
      if (!validKinds.has(kind)) continue;
      const actor = row.actor as {
        id?: string;
        handle?: string;
        display_name?: string;
        avatar_url?: string | null;
        avatar_border_id?: string | null;
      } | null;
      if (!actor?.id) continue;
      const createdAtIso = (row.created_at as string) || new Date().toISOString();
      out.push({
        id: row.id as string,
        kind,
        actorId: actor.id,
        actorHandle: actor.handle || 'listener',
        actorDisplayName: actor.display_name || actor.handle || 'Listener',
        actorAvatarUrl: actor.avatar_url ?? null,
        actorAvatarBorderId: normalizeAvatarBorderId(actor.avatar_border_id),
        reviewId: (row.review_id as string | null) ?? null,
        itemId: (row.item_id as string | null) ?? null,
        previewText: (row.preview_text as string | null) ?? null,
        read: Boolean(row.read_at),
        createdAtIso,
        createdAtLabel: formatRelativeTime(createdAtIso),
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function markNotificationsReadRemote(
  userId: string
): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase || !isUuid(userId)) return { ok: true };

  try {
    const { error } = await supabase
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('recipient_id', userId)
      .is('read_at', null);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}
