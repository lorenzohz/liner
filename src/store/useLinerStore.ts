import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { normalizeAvatarBorderId } from '@/components/media/AvatarBorders';
import {
  DEFAULT_PROFILE,
  DEFAULT_RECAP_CONFIG,
  DEFAULT_SETTINGS,
  SEED_CATALOG,
  SEED_COLLECTIONS,
  SEED_COMMENTS,
  SEED_REVIEWS,
  SEED_SUGGESTIONS,
} from '@/data/seed';
import { detectDeviceLocale, normalizeAppLocale, translate } from '@/i18n/locale';
import {
  addItemToCollectionRemote,
  createCollectionRemote,
  deleteBlockRemote,
  deleteCollectionRemote,
  deleteMutedKeywordRemote,
  deleteReviewCommentRemote,
  deleteReviewRemote,
  fetchCatalogHistogramRemote,
  fetchHydrationBundle,
  fetchNotificationsRemote,
  insertBlockRemote,
  insertReviewRemote,
  isUuid,
  markNotificationsReadRemote,
  postReviewCommentRemote,
  removeFollowerRemote,
  removeItemFromCollectionRemote,
  reorderCollectionItemsRemote,
  respondFollowRequestRemote,
  syncProfileSettingsRemote,
  toggleFollowRemote,
  toggleLikeRemote,
  toggleSpinLaterRemote,
  updateCollectionRemote,
  updateReviewRemote,
  upsertCatalogItemRemote,
  upsertMutedKeywordRemote,
} from '@/services/linerRepository';
import { dedupeCatalogItems } from '@/services/music/catalogDedupe';
import { clearSpotifyTokens } from '@/services/music/spotifyTokenStore';
import { getSupabaseClient } from '@/services/supabase';
import type {
  ActivityNotification,
  AppLocale,
  AuthMode,
  CatalogItem,
  CollectionList,
  CommentPolicy,
  DeckSettings,
  FavoriteArtist,
  LibraryViewMode,
  ListeningSuggestion,
  MediaFormat,
  MusicKind,
  PendingFollowRequest,
  RecapConfig,
  Review,
  ReviewComment,
  ReviewPrivacy,
  UserProfile,
} from '@/types/liner';

export interface PublishReviewInput {
  itemId: string;
  rating: number | null;
  format: MediaFormat;
  bestTrack?: string;
  trackRatings?: Record<string, number>;
  body: string;
  stickerTag?: string;
  privacy: ReviewPrivacy;
  commentPolicy: CommentPolicy;
  contentWarning?: string;
}

export interface UpdateReviewInput {
  rating: number | null;
  format: MediaFormat;
  bestTrack?: string;
  trackRatings?: Record<string, number>;
  body: string;
  stickerTag?: string;
  privacy: ReviewPrivacy;
  commentPolicy: CommentPolicy;
  contentWarning?: string;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
}

export interface PublishReviewResult extends ActionResult {
  review?: Review;
}

export interface CreateCollectionResult extends ActionResult {
  id?: string;
}

interface LinerState {
  authInitialized: boolean;
  authMode: AuthMode;
  explicitDemoOptIn: boolean;
  authUserId: string | null;
  authEmail: string | null;
  schemaMissing: boolean;
  permissionError: string | null;
  hydrationError: string | null;
  hydrating: boolean;

  settings: DeckSettings;
  profile: UserProfile;
  catalog: CatalogItem[];
  reviews: Review[];
  commentsByReviewId: Record<string, ReviewComment[]>;
  followingIds: string[];
  mutualFriendIds: string[];
  outgoingPendingFollowIds: string[];
  pendingFollowRequests: PendingFollowRequest[];
  spinLaterItemIds: string[];
  notifications: ActivityNotification[];
  suggestions: ListeningSuggestion[];
  dismissedSuggestionIds: string[];
  collections: CollectionList[];
  collectionIdAliases: Record<string, string>;
  deletedCollectionIds: string[];
  recapConfig: RecapConfig;
  itemIdAliases: Record<string, string>;

  // Auth & Hydration
  markAuthInitialized: () => void;
  hydrateFromSupabase: (userId: string, email: string | null) => Promise<void>;
  enterDemoMode: () => void;
  signOutLocal: () => void;

  // Helpers & Actions
  setLanguage: (locale: AppLocale) => void;
  resolveDefaultFormat: (kind: MusicKind) => MediaFormat;
  upsertCatalogItems: (items: CatalogItem[]) => void;
  setSuggestions: (items: ListeningSuggestion[]) => void;
  updateSettings: (partial: Partial<DeckSettings>) => void;
  updateProfile: (partial: Partial<UserProfile>) => Promise<ActionResult>;
  setLibraryView: (view: LibraryViewMode) => void;
  publishReview: (input: PublishReviewInput) => Promise<PublishReviewResult>;
  updateReview: (reviewId: string, input: UpdateReviewInput) => Promise<ActionResult>;
  deleteReview: (reviewId: string) => Promise<ActionResult>;
  toggleLike: (reviewId: string) => Promise<ActionResult>;
  addComment: (reviewId: string, body: string) => Promise<ActionResult>;
  deleteComment: (reviewId: string, commentId: string) => Promise<ActionResult>;
  setReviewComments: (reviewId: string, comments: ReviewComment[]) => void;
  toggleFollowUser: (targetUserId: string, targetIsPrivate?: boolean) => Promise<ActionResult>;
  respondFollowRequest: (followerId: string, accept: boolean) => Promise<ActionResult>;
  removeFollower: (followerId: string) => Promise<ActionResult>;
  toggleSpinLater: (item: CatalogItem) => Promise<ActionResult>;
  refreshNotifications: () => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  dismissSuggestion: (suggestionId: string) => void;
  clearDismissedSuggestions: () => void;
  blockUser: (userId: string) => Promise<ActionResult>;
  unblockUser: (userId: string) => Promise<ActionResult>;
  addMutedKeyword: (keyword: string) => void;
  removeMutedKeyword: (keyword: string) => void;
  togglePinInTopFour: (itemId: string) => void;
  setTopFourItems: (itemIds: string[]) => void;
  toggleFavoriteArtist: (artist: FavoriteArtist) => Promise<ActionResult>;
  createCollection: (
    title: string,
    description: string,
    isPublic?: boolean
  ) => Promise<CreateCollectionResult>;
  updateCollection: (
    collectionId: string,
    updates: { title: string; description: string; isPublic: boolean }
  ) => Promise<ActionResult>;
  deleteCollection: (collectionId: string) => Promise<ActionResult>;
  addItemToCollection: (collectionId: string, itemId: string) => Promise<ActionResult>;
  removeItemFromCollection: (collectionId: string, itemId: string) => Promise<ActionResult>;
  reorderCollectionItems: (collectionId: string, orderedItemIds: string[]) => Promise<ActionResult>;
  updateRecapConfig: (partial: Partial<RecapConfig>) => void;
  connectSpotifyLocal: (displayName: string) => void;
  disconnectSpotifyLocal: () => void;
}

const pendingCollectionCreations = new Map<string, Promise<string | null>>();
const resolvedCollectionIds = new Map<string, string>();
const collectionQueueRoots = new Map<string, string>();
const deletedCollectionIds = new Set<string>();
const failedCollectionTempIds = new Set<string>();
const collectionOpQueues = new Map<string, Promise<unknown>>();

function clearCollectionTracking(): void {
  resolvedCollectionIds.clear();
  collectionQueueRoots.clear();
  pendingCollectionCreations.clear();
  deletedCollectionIds.clear();
  failedCollectionTempIds.clear();
  collectionOpQueues.clear();
}

function getCollectionQueueKey(collectionId: string): string {
  return (
    collectionQueueRoots.get(collectionId) ||
    resolvedCollectionIds.get(collectionId) ||
    collectionId
  );
}

function enqueueCollectionOp<T>(collectionId: string, op: () => Promise<T>): Promise<T> {
  const key = getCollectionQueueKey(collectionId);
  const prev = collectionOpQueues.get(key) ?? Promise.resolve();
  const next = prev.then(op, op);
  const tracked = next.catch(() => {});
  collectionOpQueues.set(key, tracked);
  void tracked.finally(() => {
    if (collectionOpQueues.get(key) === tracked) {
      collectionOpQueues.delete(key);
    }
  });
  return next;
}

async function awaitResolvedCollectionId(collectionId: string): Promise<string> {
  const already = resolvedCollectionIds.get(collectionId);
  if (already) return already;
  const inflight = pendingCollectionCreations.get(collectionId);
  if (inflight) {
    try {
      const resolved = await inflight;
      if (resolved) return resolved;
    } catch {
      return collectionId;
    }
  }
  return resolvedCollectionIds.get(collectionId) || collectionId;
}

export function resolveCollectionId(
  collectionIdAliases: Record<string, string>,
  id: string
): string;
export function resolveCollectionId(
  collectionIdAliases: Record<string, string>,
  id: string | undefined | null
): string | undefined;
export function resolveCollectionId(
  collectionIdAliases: Record<string, string>,
  id: string | undefined | null
): string | undefined {
  if (!id) return id === '' ? '' : undefined;
  let current = id;
  const visited = new Set<string>();
  while (collectionIdAliases[current] && !visited.has(current)) {
    visited.add(current);
    current = collectionIdAliases[current];
  }
  return current;
}

function isCollectionTombstoned(
  state: Pick<LinerState, 'deletedCollectionIds' | 'collectionIdAliases'>,
  collectionId: string,
  realColId?: string
): boolean {
  if (failedCollectionTempIds.has(collectionId)) return true;
  if (deletedCollectionIds.has(collectionId)) return true;
  if (state.deletedCollectionIds.includes(collectionId)) return true;
  const modAlias = resolvedCollectionIds.get(collectionId);
  if (
    modAlias &&
    (deletedCollectionIds.has(modAlias) || state.deletedCollectionIds.includes(modAlias))
  ) {
    return true;
  }
  const aliased = resolveCollectionId(state.collectionIdAliases, collectionId);
  if (
    aliased &&
    (deletedCollectionIds.has(aliased) || state.deletedCollectionIds.includes(aliased))
  ) {
    return true;
  }
  if (
    realColId &&
    (deletedCollectionIds.has(realColId) || state.deletedCollectionIds.includes(realColId))
  ) {
    return true;
  }
  return false;
}

function matchesCollectionId(
  colId: string,
  targetId: string,
  resolvedSync: string,
  realId?: string
): boolean {
  return colId === targetId || colId === resolvedSync || (Boolean(realId) && colId === realId);
}

function toSafeErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  return fallback;
}

function dedupeStrings(arr: string[]): string[] {
  return Array.from(new Set(arr));
}

function dedupeById<T extends { id: string }>(arr: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of arr) {
    map.set(item.id, item);
  }
  return Array.from(map.values());
}

function getActiveLocale(state: Pick<LinerState, 'settings'>): AppLocale {
  return normalizeAppLocale(state.settings.language) ?? detectDeviceLocale();
}

export function resolveCatalogItem(
  catalog: CatalogItem[],
  itemIdAliases: Record<string, string>,
  id: string | undefined | null
): CatalogItem | undefined {
  if (!id) return undefined;
  const direct = catalog.find((c) => c.id === id);
  if (direct) return direct;

  let current = id;
  const visited = new Set<string>();
  while (itemIdAliases[current] && !visited.has(current)) {
    visited.add(current);
    current = itemIdAliases[current];
    const hit = catalog.find((c) => c.id === current);
    if (hit) return hit;
  }
  return undefined;
}

export function recomputeItemStats(
  item: CatalogItem,
  prevReview: Review | null,
  nextReview: Review | null,
  contributeToCommunityScores: boolean,
  isPrivateAccount: boolean
): CatalogItem {
  const canContribute = contributeToCommunityScores && !isPrivateAccount;
  const wasCounted = Boolean(
    prevReview && prevReview.privacy === 'public' && prevReview.rating !== null && canContribute
  );
  const isCounted = Boolean(
    nextReview && nextReview.privacy === 'public' && nextReview.rating !== null && canContribute
  );

  if (!wasCounted && !isCounted) return item;

  let count = item.communityCount;
  let totalSum = item.communityAvg * item.communityCount;
  const hist =
    item.ratingHistogram.length === 10
      ? [...item.ratingHistogram]
      : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

  if (wasCounted && prevReview && prevReview.rating !== null) {
    count = Math.max(0, count - 1);
    totalSum = Math.max(0, totalSum - prevReview.rating);
    const oldIdx = Math.min(9, Math.max(0, Math.round(prevReview.rating * 2) - 1));
    hist[oldIdx] = Math.max(0, (hist[oldIdx] ?? 0) - 1);
  }

  if (isCounted && nextReview && nextReview.rating !== null) {
    count += 1;
    totalSum += nextReview.rating;
    const newIdx = Math.min(9, Math.max(0, Math.round(nextReview.rating * 2) - 1));
    hist[newIdx] = (hist[newIdx] ?? 0) + 1;
  }

  const nextAvg = count === 0 ? 0 : Number((totalSum / count).toFixed(2));
  return {
    ...item,
    communityCount: count,
    communityAvg: Math.max(0, nextAvg),
    ratingHistogram: hist,
  };
}

function mergeCatalogItemPreservingMeta(existing: CatalogItem | undefined, next: CatalogItem): CatalogItem {
  if (!existing) return next;
  return {
    ...existing,
    ...next,
    communityAvg: next.communityCount > 0 ? next.communityAvg : existing.communityAvg,
    communityCount: next.communityCount > 0 ? next.communityCount : existing.communityCount,
    ratingHistogram: next.communityCount > 0 ? next.ratingHistogram : existing.ratingHistogram,
    tracks:
      (next.tracks?.length ?? 0) >= (existing.tracks?.length ?? 0) && (next.tracks?.length ?? 0) > 0
        ? next.tracks
        : existing.tracks,
    trackPreviews:
      (next.trackPreviews?.length ?? 0) >= (existing.trackPreviews?.length ?? 0) &&
      (next.trackPreviews?.length ?? 0) > 0
        ? next.trackPreviews
        : existing.trackPreviews,
    previewUrl: next.previewUrl || existing.previewUrl,
    artistId: next.artistId || existing.artistId,
  };
}

function reconcileItemId(state: LinerState, oldId: string, newId: string): Partial<LinerState> {
  if (oldId === newId) return {};
  const catalogMap = new Map<string, CatalogItem>();
  for (const c of state.catalog) {
    const next = c.id === oldId ? { ...c, id: newId } : c;
    catalogMap.set(next.id, mergeCatalogItemPreservingMeta(catalogMap.get(next.id), next));
  }
  return {
    catalog: Array.from(catalogMap.values()),
    reviews: state.reviews.map((r) => (r.itemId === oldId ? { ...r, itemId: newId } : r)),
    profile: {
      ...state.profile,
      topFourItemIds: dedupeStrings(
        state.profile.topFourItemIds.map((id) => (id === oldId ? newId : id))
      ),
    },
    collections: state.collections.map((col) => ({
      ...col,
      itemIds: dedupeStrings(col.itemIds.map((id) => (id === oldId ? newId : id))),
    })),
    spinLaterItemIds: dedupeStrings(
      state.spinLaterItemIds.map((id) => (id === oldId ? newId : id))
    ),
    suggestions: state.suggestions.map((s) => (s.itemId === oldId ? { ...s, itemId: newId } : s)),
    itemIdAliases: {
      ...state.itemIdAliases,
      [oldId]: newId,
    },
  };
}

const INITIAL_SETTINGS: DeckSettings = {
  ...DEFAULT_SETTINGS,
  language: detectDeviceLocale(),
};

export const useLinerStore = create<LinerState>()(
  persist(
    (set, get) => ({
      authInitialized: false,
      authMode: 'demo',
      explicitDemoOptIn: false,
      authUserId: null,
      authEmail: null,
      schemaMissing: false,
      permissionError: null,
      hydrationError: null,
      hydrating: false,

      settings: INITIAL_SETTINGS,
      profile: DEFAULT_PROFILE,
      catalog: SEED_CATALOG,
      reviews: SEED_REVIEWS,
      commentsByReviewId: SEED_COMMENTS,
      followingIds: ['usr-maya', 'usr-renato', 'usr-kiko'],
      mutualFriendIds: ['usr-maya', 'usr-renato', 'usr-kiko'],
      outgoingPendingFollowIds: [],
      pendingFollowRequests: [],
      spinLaterItemIds: SEED_CATALOG.slice(2, 4).map((c) => c.id),
      notifications: [],
      suggestions: SEED_SUGGESTIONS,
      dismissedSuggestionIds: [],
      collections: SEED_COLLECTIONS,
      collectionIdAliases: {},
      deletedCollectionIds: [],
      recapConfig: DEFAULT_RECAP_CONFIG,
      itemIdAliases: {},

      markAuthInitialized: () => set({ authInitialized: true }),

      hydrateFromSupabase: async (userId, email) => {
        const prev = get();
        const isSwitchingUsers = Boolean(prev.authUserId && prev.authUserId !== userId);
        const wasDemoOrDifferent = prev.authMode !== 'authenticated' || isSwitchingUsers;

        clearCollectionTracking();
        if (isSwitchingUsers) {
          void clearSpotifyTokens();
        }

        const initialHandle = (email?.split('@')[0] || 'listener')
          .toLowerCase()
          .replace(/[^a-z0-9._-]/g, '');

        // Clear Demo seed data (including Demo 84/62 follower counts!) immediately on authenticated hydration start
        set((state) => ({
          hydrating: true,
          authInitialized: true,
          authMode: 'authenticated',
          explicitDemoOptIn: false,
          authUserId: userId,
          authEmail: email,
          schemaMissing: false,
          permissionError: null,
          hydrationError: null,
          ...(wasDemoOrDifferent
            ? {
                profile: {
                  id: userId,
                  handle: initialHandle || 'listener',
                  displayName: initialHandle || 'listener',
                  bio: '',
                  vibeTags: [],
                  topFourItemIds: [],
                  favoriteArtists: [],
                  libraryView: 'shelf',
                  followersCount: 0,
                  followingCount: 0,
                  isPrivateAccount: false,
                  avatarUrl: null,
                  avatarBorderId: 'none',
                  customAccent: null,
                },
                catalog: [],
                reviews: [],
                collections: [],
                collectionIdAliases: {},
                deletedCollectionIds: [],
                commentsByReviewId: {},
                followingIds: [],
                mutualFriendIds: [],
                outgoingPendingFollowIds: [],
                pendingFollowRequests: [],
                spinLaterItemIds: [],
                notifications: [],
                suggestions: [],
                dismissedSuggestionIds: isSwitchingUsers ? [] : state.dismissedSuggestionIds,
                itemIdAliases: {},
                settings: {
                  ...state.settings,
                  ...(isSwitchingUsers
                    ? { spotifyConnected: false, spotifyDisplayName: undefined }
                    : {}),
                },
              }
            : {}),
        }));

        try {
          const bundle = await fetchHydrationBundle(userId);
          if (bundle.schemaMissing) {
            set({ schemaMissing: true, hydrating: false });
            return;
          }
          if (bundle.permissionError) {
            set({ permissionError: bundle.permissionError, hydrating: false });
            return;
          }
          if (bundle.hydrateError) {
            set({ hydrationError: bundle.hydrateError, hydrating: false });
            return;
          }

          const fallbackHandle = (email?.split('@')[0] || 'listener')
            .toLowerCase()
            .replace(/[^a-z0-9._-]/g, '');

          set((state) => {
            const liveProfile: UserProfile = {
              id: userId,
              handle: bundle.profile?.handle || fallbackHandle,
              displayName: bundle.profile?.displayName || fallbackHandle,
              bio: bundle.profile?.bio ?? '',
              vibeTags: bundle.profile?.vibeTags ?? [],
              topFourItemIds: bundle.profile?.topFourItemIds ?? [],
              favoriteArtists: bundle.profile?.favoriteArtists ?? [],
              libraryView: bundle.profile?.libraryView ?? 'shelf',
              followersCount: bundle.profile?.followersCount ?? 0,
              followingCount: bundle.profile?.followingCount ?? 0,
              isPrivateAccount: bundle.profile?.isPrivateAccount ?? false,
              avatarUrl: bundle.profile?.avatarUrl ?? null,
              avatarBorderId: normalizeAvatarBorderId(bundle.profile?.avatarBorderId),
              customAccent: bundle.profile?.customAccent ?? null,
            };

            const preservedLanguage =
              normalizeAppLocale(bundle.settings?.language) ??
              normalizeAppLocale(state.settings.language) ??
              detectDeviceLocale();

            const liveSettings: DeckSettings = {
              ...DEFAULT_SETTINGS,
              ...(bundle.settings ?? {}),
              language: preservedLanguage,
              albumDefaultFormat: 'vinyl',
              songDefaultFormat: 'cd',
              spotifyConnected: state.settings.spotifyConnected,
              spotifyDisplayName: state.settings.spotifyDisplayName,
            };

            const dismissedSet = new Set(state.dismissedSuggestionIds);
            const liveSuggestions = state.settings.spotifyConnected
              ? dedupeById(state.suggestions).map((s) =>
                  dismissedSet.has(s.id) ? { ...s, dismissed: true } : s
                )
              : [];

            const activeSuggestionIds = new Set(liveSuggestions.map((s) => s.itemId));
            const preservedSuggestionItems = state.catalog.filter(
              (c) =>
                activeSuggestionIds.has(c.id) ||
                state.spinLaterItemIds.includes(c.id)
            );
            const dedupedHydrated = dedupeCatalogItems([
              ...(bundle.catalog ?? []),
              ...preservedSuggestionItems,
            ]);
            return {
              schemaMissing: false,
              permissionError: null,
              hydrationError: null,
              hydrating: false,
              profile: liveProfile,
              settings: liveSettings,
              catalog: dedupedHydrated.items,
              itemIdAliases: { ...state.itemIdAliases, ...dedupedHydrated.aliases },
              reviews: dedupeById(bundle.reviews ?? []),
              collections: dedupeById(bundle.collections ?? []),
              collectionIdAliases: {},
              deletedCollectionIds: [],
              followingIds: dedupeStrings(bundle.followingIds ?? []),
              mutualFriendIds: dedupeStrings(bundle.mutualFriendIds ?? []),
              outgoingPendingFollowIds: dedupeStrings(bundle.outgoingPendingFollowIds ?? []),
              pendingFollowRequests: bundle.pendingFollowRequests ?? [],
              spinLaterItemIds: dedupeStrings(
                (bundle.spinLaterItemIds ?? []).map(
                  (id) => dedupedHydrated.aliases[id] || id
                )
              ),
              notifications: bundle.notifications ?? [],
              suggestions: liveSuggestions,
              commentsByReviewId: {},
            };
          });
        } catch {
          const locale = getActiveLocale(get());
          set({
            hydrating: false,
            hydrationError: translate(locale, 'common.networkError'),
          });
        }
      },

      enterDemoMode: () => {
        const keepLanguage = getActiveLocale(get());
        clearCollectionTracking();
        set({
          authInitialized: true,
          authMode: 'demo',
          explicitDemoOptIn: true,
          authUserId: null,
          authEmail: null,
          schemaMissing: false,
          permissionError: null,
          hydrationError: null,
          hydrating: false,
          profile: DEFAULT_PROFILE,
          settings: {
            ...DEFAULT_SETTINGS,
            language: keepLanguage,
            albumDefaultFormat: 'vinyl',
            songDefaultFormat: 'cd',
          },
          catalog: SEED_CATALOG,
          reviews: SEED_REVIEWS,
          collections: SEED_COLLECTIONS,
          collectionIdAliases: {},
          deletedCollectionIds: [],
          suggestions: SEED_SUGGESTIONS,
          dismissedSuggestionIds: [],
          commentsByReviewId: SEED_COMMENTS,
          followingIds: ['usr-maya', 'usr-renato', 'usr-kiko'],
          mutualFriendIds: ['usr-maya', 'usr-renato', 'usr-kiko'],
          outgoingPendingFollowIds: [],
          pendingFollowRequests: [],
          spinLaterItemIds: SEED_CATALOG.slice(2, 4).map((c) => c.id),
          notifications: [
            {
              id: 'demo-notif-1',
              kind: 'like',
              actorId: 'usr-maya',
              actorHandle: 'maya.wav',
              actorDisplayName: 'Maya',
              actorAvatarUrl: null,
              actorAvatarBorderId: 'chrome-holo',
              reviewId: SEED_REVIEWS[0]?.id ?? null,
              itemId: SEED_REVIEWS[0]?.itemId ?? null,
              previewText: null,
              read: false,
              createdAtIso: new Date(Date.now() - 15 * 60000).toISOString(),
              createdAtLabel: '15m ago',
            },
            {
              id: 'demo-notif-2',
              kind: 'follow',
              actorId: 'usr-renato',
              actorHandle: 'renato.lp',
              actorDisplayName: 'Renato',
              actorAvatarUrl: null,
              actorAvatarBorderId: 'vfd-eq',
              reviewId: null,
              itemId: null,
              previewText: null,
              read: true,
              createdAtIso: new Date(Date.now() - 3 * 3600000).toISOString(),
              createdAtLabel: '3h ago',
            },
          ],
          recapConfig: DEFAULT_RECAP_CONFIG,
          itemIdAliases: {},
        });
      },

      signOutLocal: () => {
        const prev = get();
        const keepLanguage = getActiveLocale(prev);
        const wasAuth = prev.authMode === 'authenticated' || Boolean(prev.authUserId);
        clearCollectionTracking();
        void clearSpotifyTokens();

        set({
          authInitialized: true,
          authMode: 'demo',
          explicitDemoOptIn: false,
          authUserId: null,
          authEmail: null,
          schemaMissing: false,
          permissionError: null,
          hydrationError: null,
          hydrating: false,
          profile: DEFAULT_PROFILE,
          settings: {
            ...DEFAULT_SETTINGS,
            language: keepLanguage,
            albumDefaultFormat: 'vinyl',
            songDefaultFormat: 'cd',
            spotifyConnected: false,
            spotifyDisplayName: undefined,
          },
          catalog: [],
          reviews: [],
          collections: [],
          collectionIdAliases: {},
          deletedCollectionIds: [],
          suggestions: [],
          dismissedSuggestionIds: [],
          commentsByReviewId: {},
          followingIds: [],
          mutualFriendIds: [],
          outgoingPendingFollowIds: [],
          pendingFollowRequests: [],
          spinLaterItemIds: [],
          notifications: [],
          recapConfig: DEFAULT_RECAP_CONFIG,
          itemIdAliases: {},
        });

        if (wasAuth) {
          const supabase = getSupabaseClient();
          if (supabase) {
            void supabase.auth.signOut({ scope: 'local' }).catch(() => {});
          }
        }
      },

      setLanguage: (locale) => {
        const normalized = normalizeAppLocale(locale) ?? detectDeviceLocale();
        set((state) => ({
          settings: { ...state.settings, language: normalized },
        }));
        const s = get();
        if (s.authMode === 'authenticated' && s.authUserId && !s.schemaMissing) {
          void syncProfileSettingsRemote(s.authUserId, s.profile, s.settings).catch(() => {});
        }
      },

      // Locked Y2K physical media invariant: Albums press to Vinyl LP, Songs live in CD Jewel Cases
      resolveDefaultFormat: (kind) => (kind === 'album' ? 'vinyl' : 'cd'),

      upsertCatalogItems: (incoming) =>
        set((state) => {
          const normalizedIncoming = incoming.map((item) => {
            const resolvedTargetId = state.itemIdAliases[item.id] || item.id;
            return resolvedTargetId !== item.id ? { ...item, id: resolvedTargetId } : item;
          });
          const { items, aliases } = dedupeCatalogItems([...state.catalog, ...normalizedIncoming]);
          return {
            catalog: items,
            itemIdAliases:
              Object.keys(aliases).length > 0
                ? { ...state.itemIdAliases, ...aliases }
                : state.itemIdAliases,
          };
        }),

      setSuggestions: (items) =>
        set((state) => {
          const dismissedSet = new Set(state.dismissedSuggestionIds);
          return {
            suggestions: dedupeById(items).map((s) =>
              dismissedSet.has(s.id) ? { ...s, dismissed: true } : s
            ),
          };
        }),

      updateSettings: (partial) => {
        set((state) => ({
          settings: {
            ...state.settings,
            ...partial,
            albumDefaultFormat: 'vinyl',
            songDefaultFormat: 'cd',
          },
        }));
        const s = get();
        if (s.authMode === 'authenticated' && s.authUserId && !s.schemaMissing) {
          void syncProfileSettingsRemote(s.authUserId, s.profile, s.settings).catch(() => {});
        }
      },

      updateProfile: async (partial) => {
        const prevState = get();
        const prevProfile = prevState.profile;
        const prevReviews = prevState.reviews;
        const prevComments = prevState.commentsByReviewId;
        const locale = getActiveLocale(prevState);
        const currentUserId = prevState.authUserId || prevProfile.id;
        const prevSlice: Partial<UserProfile> = {};
        for (const key of Object.keys(partial) as (keyof UserProfile)[]) {
          (prevSlice as Record<string, unknown>)[key] = prevProfile[key];
        }

        const applyProfileAuthorSync = (
          reviewsList: Review[],
          commentsMap: Record<string, ReviewComment[]>,
          prof: UserProfile
        ) => {
          const nextHandle = prof.handle;
          const nextInitial = (prof.displayName || prof.handle).slice(0, 1).toUpperCase() || 'L';
          const nextAvatarUrl = prof.avatarUrl ?? null;
          const nextBorderId = normalizeAvatarBorderId(prof.avatarBorderId);

          const syncedReviews = reviewsList.map((r) =>
            r.isOwn || r.authorId === currentUserId
              ? {
                  ...r,
                  authorHandle: nextHandle,
                  authorInitial: nextInitial,
                  authorAvatarUrl: nextAvatarUrl,
                  authorAvatarBorderId: nextBorderId,
                }
              : r
          );

          const syncedComments: Record<string, ReviewComment[]> = {};
          for (const [revId, list] of Object.entries(commentsMap)) {
            syncedComments[revId] = list.map((c) =>
              c.authorId === currentUserId
                ? {
                    ...c,
                    authorHandle: nextHandle,
                    authorInitial: nextInitial,
                    authorAvatarUrl: nextAvatarUrl,
                    authorAvatarBorderId: nextBorderId,
                  }
                : c
            );
          }
          return { syncedReviews, syncedComments };
        };

        set((state) => {
          const nextProfile = { ...state.profile, ...partial };
          const { syncedReviews, syncedComments } = applyProfileAuthorSync(
            state.reviews,
            state.commentsByReviewId,
            nextProfile
          );
          return {
            profile: nextProfile,
            reviews: syncedReviews,
            commentsByReviewId: syncedComments,
          };
        });

        const s = get();
        if (s.authMode === 'authenticated' && s.authUserId && !s.schemaMissing) {
          try {
            const res = await syncProfileSettingsRemote(s.authUserId, s.profile, s.settings);
            if (!res.ok) {
              set((curr) => ({
                profile: { ...curr.profile, ...prevSlice },
                reviews: prevReviews,
                commentsByReviewId: prevComments,
              }));
            }
            return res;
          } catch (err) {
            set((curr) => ({
              profile: { ...curr.profile, ...prevSlice },
              reviews: prevReviews,
              commentsByReviewId: prevComments,
            }));
            return {
              ok: false,
              error: toSafeErrorMessage(err, translate(locale, 'store.mutationFailed')),
            };
          }
        }
        return { ok: true };
      },

      setLibraryView: (view) => {
        set((state) => ({
          profile: { ...state.profile, libraryView: view },
        }));
        const s = get();
        if (s.authMode === 'authenticated' && s.authUserId && !s.schemaMissing) {
          void syncProfileSettingsRemote(s.authUserId, s.profile, s.settings).catch(() => {});
        }
      },

      publishReview: async (input) => {
        const state = get();
        const locale = getActiveLocale(state);
        const item = resolveCatalogItem(state.catalog, state.itemIdAliases, input.itemId);
        const resolvedItemId = item?.id || state.itemIdAliases[input.itemId] || input.itemId;
        const defaultFmt = item ? state.resolveDefaultFormat(item.kind) : 'vinyl';

        const tempId = `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const createdAtIso = new Date().toISOString();
        const newReview: Review = {
          id: tempId,
          itemId: resolvedItemId,
          authorId: state.authUserId || state.profile.id,
          authorHandle: state.profile.handle,
          authorInitial: state.profile.displayName.slice(0, 1).toUpperCase() || 'Z',
          authorAvatarUrl: state.profile.avatarUrl ?? null,
          authorAvatarBorderId: state.profile.avatarBorderId ?? 'none',
          createdAtLabel: translate(locale, 'time.justNow'),
          createdAtIso,
          rating: input.rating,
          format: input.format,
          isFormatOverride: input.format !== defaultFmt,
          bestTrack: input.bestTrack?.trim() || undefined,
          trackRatings:
            input.trackRatings && Object.keys(input.trackRatings).length > 0
              ? { ...input.trackRatings }
              : undefined,
          body: input.body.trim(),
          stickerTag: input.stickerTag?.trim() || undefined,
          privacy: input.privacy,
          commentPolicy: input.commentPolicy,
          contentWarning: input.contentWarning?.trim() || undefined,
          likesCount: 0,
          likedByMe: false,
          commentsCount: 0,
          isOwn: true,
        };

        const prevDismissedSet = new Set(state.dismissedSuggestionIds);
        const matchingSugIds = state.suggestions
          .filter((s) => s.itemId === resolvedItemId || s.itemId === input.itemId)
          .map((s) => s.id);
        const newlyDismissedIds = matchingSugIds.filter((id) => !prevDismissedSet.has(id));
        const newlyDismissedSet = new Set(newlyDismissedIds);

        const wasQueuedSpinLater =
          state.spinLaterItemIds.includes(resolvedItemId) ||
          state.spinLaterItemIds.includes(input.itemId);

        set((curr) => ({
          reviews: [newReview, ...curr.reviews],
          spinLaterItemIds: curr.spinLaterItemIds.filter(
            (id) => id !== resolvedItemId && id !== input.itemId
          ),
          catalog: curr.catalog.map((c) =>
            c.id === resolvedItemId
              ? recomputeItemStats(
                  c,
                  null,
                  newReview,
                  curr.settings.contributeToCommunityScores,
                  Boolean(curr.settings.isPrivateAccount)
                )
              : c
          ),
          suggestions: curr.suggestions.map((s) =>
            s.itemId === resolvedItemId || s.itemId === input.itemId
              ? { ...s, dismissed: true }
              : s
          ),
          dismissedSuggestionIds: dedupeStrings([
            ...curr.dismissedSuggestionIds,
            ...matchingSugIds,
          ]),
        }));

        const rollbackPublish = () => {
          set((curr) => {
            const targetItemId = curr.itemIdAliases[resolvedItemId] || resolvedItemId;
            return {
              reviews: curr.reviews.filter((r) => r.id !== tempId),
              catalog: curr.catalog.map((c) =>
                c.id === targetItemId
                  ? recomputeItemStats(
                      c,
                      newReview,
                      null,
                      curr.settings.contributeToCommunityScores,
                      Boolean(curr.settings.isPrivateAccount)
                    )
                  : c
              ),
              suggestions: curr.suggestions.map((s) =>
                newlyDismissedSet.has(s.id) ? { ...s, dismissed: false } : s
              ),
              dismissedSuggestionIds: curr.dismissedSuggestionIds.filter(
                (id) => !newlyDismissedSet.has(id)
              ),
            };
          });
        };

        if (state.authMode === 'authenticated' && state.authUserId && item && !state.schemaMissing) {
          try {
            const saved = await insertReviewRemote(state.authUserId, item, newReview);
            if (!saved) {
              rollbackPublish();
              return { ok: false, error: translate(locale, 'store.mutationFailed') };
            }

            set((curr) => {
              const reconciled = reconcileItemId(curr, item.id, saved.dbItemId);
              const baseReviews = reconciled.reviews ?? curr.reviews;
              return {
                ...reconciled,
                reviews: baseReviews.map((r) =>
                  r.id === tempId ? { ...r, id: saved.reviewId, itemId: saved.dbItemId } : r
                ),
              };
            });

            void fetchCatalogHistogramRemote(saved.dbItemId)
              .then((hist) => {
                set((curr) => ({
                  catalog: curr.catalog.map((c) =>
                    c.id === saved.dbItemId ? { ...c, ratingHistogram: hist } : c
                  ),
                }));
              })
              .catch(() => {});

            if (wasQueuedSpinLater) {
              void toggleSpinLaterRemote(
                state.authUserId,
                { ...item, id: saved.dbItemId },
                false
              ).catch(() => {});
            }

            return {
              ok: true,
              review: { ...newReview, id: saved.reviewId, itemId: saved.dbItemId },
            };
          } catch (err) {
            rollbackPublish();
            return {
              ok: false,
              error: toSafeErrorMessage(err, translate(locale, 'store.mutationFailed')),
            };
          }
        }

        return { ok: true, review: newReview };
      },

      updateReview: async (reviewId, input) => {
        const state = get();
        const locale = getActiveLocale(state);
        const existing = state.reviews.find((r) => r.id === reviewId);
        if (!existing) return { ok: false, error: translate(locale, 'store.reviewNotFound') };

        const item = resolveCatalogItem(state.catalog, state.itemIdAliases, existing.itemId);
        const defaultFmt = item ? state.resolveDefaultFormat(item.kind) : 'vinyl';
        const isFormatOverride = input.format !== defaultFmt;

        const updatedReview: Review = {
          ...existing,
          rating: input.rating,
          format: input.format,
          isFormatOverride,
          bestTrack: input.bestTrack?.trim() || undefined,
          trackRatings:
            input.trackRatings && Object.keys(input.trackRatings).length > 0
              ? { ...input.trackRatings }
              : undefined,
          body: input.body.trim(),
          stickerTag: input.stickerTag?.trim() || undefined,
          privacy: input.privacy,
          commentPolicy: input.commentPolicy,
          contentWarning: input.contentWarning?.trim() || undefined,
        };

        set((curr) => ({
          reviews: curr.reviews.map((r) => (r.id === reviewId ? updatedReview : r)),
          catalog: curr.catalog.map((c) =>
            c.id === existing.itemId
              ? recomputeItemStats(
                  c,
                  existing,
                  updatedReview,
                  curr.settings.contributeToCommunityScores,
                  Boolean(curr.settings.isPrivateAccount)
                )
              : c
          ),
        }));

        const rollbackUpdate = () => {
          set((curr) => {
            const targetItemId = curr.itemIdAliases[existing.itemId] || existing.itemId;
            return {
              reviews: curr.reviews.map((r) =>
                r.id === reviewId ? { ...existing, itemId: targetItemId } : r
              ),
              catalog: curr.catalog.map((c) =>
                c.id === targetItemId
                  ? recomputeItemStats(
                      c,
                      updatedReview,
                      existing,
                      curr.settings.contributeToCommunityScores,
                      Boolean(curr.settings.isPrivateAccount)
                    )
                  : c
              ),
            };
          });
        };

        if (state.authMode === 'authenticated' && state.authUserId && !state.schemaMissing) {
          try {
            const res = await updateReviewRemote(reviewId, state.authUserId, {
              rating: updatedReview.rating,
              format: updatedReview.format,
              isFormatOverride,
              bestTrack: updatedReview.bestTrack,
              trackRatings: updatedReview.trackRatings,
              body: updatedReview.body,
              stickerTag: updatedReview.stickerTag,
              privacy: updatedReview.privacy,
              commentPolicy: updatedReview.commentPolicy,
              contentWarning: updatedReview.contentWarning,
            });

            if (!res.ok) {
              rollbackUpdate();
              return { ok: false, error: res.error || translate(locale, 'store.mutationFailed') };
            }

            void fetchCatalogHistogramRemote(existing.itemId)
              .then((hist) => {
                set((curr) => ({
                  catalog: curr.catalog.map((c) =>
                    c.id === existing.itemId ? { ...c, ratingHistogram: hist } : c
                  ),
                }));
              })
              .catch(() => {});
          } catch (err) {
            rollbackUpdate();
            return {
              ok: false,
              error: toSafeErrorMessage(err, translate(locale, 'store.mutationFailed')),
            };
          }
        }

        return { ok: true };
      },

      deleteReview: async (reviewId) => {
        const state = get();
        const locale = getActiveLocale(state);
        const targetIndex = state.reviews.findIndex((r) => r.id === reviewId);
        const target = targetIndex >= 0 ? state.reviews[targetIndex] : undefined;
        if (!target) return { ok: false, error: translate(locale, 'store.reviewNotFound') };

        const prevReviewComments = state.commentsByReviewId[reviewId];

        set((curr) => {
          const nextComments = { ...curr.commentsByReviewId };
          delete nextComments[reviewId];
          return {
            reviews: curr.reviews.filter((r) => r.id !== reviewId),
            commentsByReviewId: nextComments,
            catalog: curr.catalog.map((c) =>
              c.id === target.itemId
                ? recomputeItemStats(
                    c,
                    target,
                    null,
                    curr.settings.contributeToCommunityScores,
                    Boolean(curr.settings.isPrivateAccount)
                  )
                : c
            ),
          };
        });

        const rollbackDelete = () => {
          set((curr) => {
            const targetItemId = curr.itemIdAliases[target.itemId] || target.itemId;
            const restoredTarget =
              targetItemId !== target.itemId ? { ...target, itemId: targetItemId } : target;
            const alreadyBack = curr.reviews.some((r) => r.id === reviewId);
            const nextReviews = [...curr.reviews];
            if (!alreadyBack) {
              nextReviews.splice(Math.min(targetIndex, nextReviews.length), 0, restoredTarget);
            }
            const nextComments = { ...curr.commentsByReviewId };
            if (prevReviewComments !== undefined) {
              nextComments[reviewId] = prevReviewComments;
            }
            return {
              reviews: nextReviews,
              commentsByReviewId: nextComments,
              catalog: curr.catalog.map((c) =>
                c.id === targetItemId
                  ? recomputeItemStats(
                      c,
                      null,
                      restoredTarget,
                      curr.settings.contributeToCommunityScores,
                      Boolean(curr.settings.isPrivateAccount)
                    )
                  : c
              ),
            };
          });
        };

        if (state.authMode === 'authenticated' && state.authUserId && !state.schemaMissing) {
          try {
            const res = await deleteReviewRemote(reviewId, state.authUserId);
            if (!res.ok) {
              rollbackDelete();
              return { ok: false, error: res.error || translate(locale, 'store.mutationFailed') };
            }

            void fetchCatalogHistogramRemote(target.itemId)
              .then((hist) => {
                set((curr) => ({
                  catalog: curr.catalog.map((c) =>
                    c.id === target.itemId ? { ...c, ratingHistogram: hist } : c
                  ),
                }));
              })
              .catch(() => {});
          } catch (err) {
            rollbackDelete();
            return {
              ok: false,
              error: toSafeErrorMessage(err, translate(locale, 'store.mutationFailed')),
            };
          }
        }

        return { ok: true };
      },

      toggleLike: async (reviewId) => {
        const state = get();
        const locale = getActiveLocale(state);
        const existing = state.reviews.find((r) => r.id === reviewId);
        if (!existing) return { ok: false, error: translate(locale, 'store.reviewNotFound') };

        const prevLiked = existing.likedByMe;
        const prevCount = existing.likesCount;
        const nextLikedVal = !prevLiked;

        set((curr) => ({
          reviews: curr.reviews.map((r) =>
            r.id === reviewId
              ? {
                  ...r,
                  likedByMe: nextLikedVal,
                  likesCount: Math.max(0, r.likesCount + (nextLikedVal ? 1 : -1)),
                }
              : r
          ),
        }));

        const rollbackLike = () => {
          set((curr) => ({
            reviews: curr.reviews.map((r) =>
              r.id === reviewId
                ? {
                    ...r,
                    likedByMe: prevLiked,
                    likesCount: prevCount,
                  }
                : r
            ),
          }));
        };

        if (state.authMode === 'authenticated' && state.authUserId && !state.schemaMissing) {
          try {
            const res = await toggleLikeRemote(reviewId, state.authUserId, nextLikedVal);
            if (!res.ok) {
              rollbackLike();
              return { ok: false, error: res.error || translate(locale, 'store.mutationFailed') };
            }
          } catch (err) {
            rollbackLike();
            return {
              ok: false,
              error: toSafeErrorMessage(err, translate(locale, 'store.mutationFailed')),
            };
          }
        }
        return { ok: true };
      },

      addComment: async (reviewId, body) => {
        const state = get();
        const locale = getActiveLocale(state);
        const clean = body.trim();
        if (!clean) return { ok: false, error: translate(locale, 'comments.errEmpty') };

        const tempId = `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const createdAtIso = new Date().toISOString();
        const newComment: ReviewComment = {
          id: tempId,
          reviewId,
          authorId: state.authUserId || state.profile.id,
          authorHandle: state.profile.handle,
          authorInitial: state.profile.displayName.slice(0, 1).toUpperCase() || 'Z',
          authorAvatarUrl: state.profile.avatarUrl ?? null,
          authorAvatarBorderId: state.profile.avatarBorderId ?? 'none',
          body: clean,
          createdAtLabel: translate(locale, 'time.justNow'),
          createdAtIso,
        };

        set((curr) => ({
          commentsByReviewId: {
            ...curr.commentsByReviewId,
            [reviewId]: [...(curr.commentsByReviewId[reviewId] ?? []), newComment],
          },
          reviews: curr.reviews.map((r) =>
            r.id === reviewId ? { ...r, commentsCount: r.commentsCount + 1 } : r
          ),
        }));

        const rollbackAddComment = () => {
          set((curr) => ({
            commentsByReviewId: {
              ...curr.commentsByReviewId,
              [reviewId]: (curr.commentsByReviewId[reviewId] ?? []).filter(
                (c) => c.id !== tempId
              ),
            },
            reviews: curr.reviews.map((r) =>
              r.id === reviewId
                ? { ...r, commentsCount: Math.max(0, r.commentsCount - 1) }
                : r
            ),
          }));
        };

        if (state.authMode === 'authenticated' && state.authUserId && !state.schemaMissing) {
          try {
            const res = await postReviewCommentRemote(reviewId, state.authUserId, clean);
            if (!res.ok) {
              rollbackAddComment();
              return { ok: false, error: res.error || translate(locale, 'comments.errMutualOnly') };
            }
            if (res.commentId) {
              set((curr) => ({
                commentsByReviewId: {
                  ...curr.commentsByReviewId,
                  [reviewId]: (curr.commentsByReviewId[reviewId] ?? []).map((c) =>
                    c.id === tempId ? { ...c, id: res.commentId as string } : c
                  ),
                },
              }));
            }
          } catch (err) {
            rollbackAddComment();
            return {
              ok: false,
              error: toSafeErrorMessage(err, translate(locale, 'comments.errFailed')),
            };
          }
        }
        return { ok: true };
      },

      deleteComment: async (reviewId, commentId) => {
        const state = get();
        const locale = getActiveLocale(state);
        const list = state.commentsByReviewId[reviewId] ?? [];
        const removedIdx = list.findIndex((c) => c.id === commentId);
        const removedComment = removedIdx >= 0 ? list[removedIdx] : undefined;

        set((curr) => ({
          commentsByReviewId: {
            ...curr.commentsByReviewId,
            [reviewId]: (curr.commentsByReviewId[reviewId] ?? []).filter((c) => c.id !== commentId),
          },
          reviews: curr.reviews.map((r) =>
            r.id === reviewId ? { ...r, commentsCount: Math.max(0, r.commentsCount - 1) } : r
          ),
        }));

        const rollbackDeleteComment = () => {
          if (!removedComment) return;
          set((curr) => {
            const curList = curr.commentsByReviewId[reviewId] ?? [];
            if (curList.some((c) => c.id === commentId)) return curr;
            const restored = [...curList];
            restored.splice(Math.min(removedIdx, restored.length), 0, removedComment);
            return {
              commentsByReviewId: {
                ...curr.commentsByReviewId,
                [reviewId]: restored,
              },
              reviews: curr.reviews.map((r) =>
                r.id === reviewId ? { ...r, commentsCount: r.commentsCount + 1 } : r
              ),
            };
          });
        };

        if (state.authMode === 'authenticated' && state.authUserId && !state.schemaMissing) {
          try {
            const res = await deleteReviewCommentRemote(commentId, state.authUserId);
            if (!res.ok) {
              rollbackDeleteComment();
              return { ok: false, error: res.error || translate(locale, 'store.mutationFailed') };
            }
          } catch (err) {
            rollbackDeleteComment();
            return {
              ok: false,
              error: toSafeErrorMessage(err, translate(locale, 'store.mutationFailed')),
            };
          }
        }
        return { ok: true };
      },

      setReviewComments: (reviewId, comments) =>
        set((state) => ({
          commentsByReviewId: {
            ...state.commentsByReviewId,
            [reviewId]: comments,
          },
          reviews: state.reviews.map((r) =>
            r.id === reviewId ? { ...r, commentsCount: comments.length } : r
          ),
        })),

      toggleFollowUser: async (targetUserId, targetIsPrivate = false) => {
        const state = get();
        const locale = getActiveLocale(state);
        const wasFollowing = state.followingIds.includes(targetUserId);
        const wasMutual = state.mutualFriendIds.includes(targetUserId);
        const wasPending = state.outgoingPendingFollowIds.includes(targetUserId);
        const wasActiveOrPending = wasFollowing || wasPending;

        let followingCountDelta = 0;

        if (wasFollowing) {
          followingCountDelta = -1;
          set((curr) => ({
            followingIds: curr.followingIds.filter((id) => id !== targetUserId),
            mutualFriendIds: curr.mutualFriendIds.filter((id) => id !== targetUserId),
            profile: {
              ...curr.profile,
              followingCount: Math.max(0, curr.profile.followingCount - 1),
            },
          }));
        } else if (wasPending) {
          set((curr) => ({
            outgoingPendingFollowIds: curr.outgoingPendingFollowIds.filter(
              (id) => id !== targetUserId
            ),
          }));
        } else if (targetIsPrivate) {
          set((curr) => ({
            outgoingPendingFollowIds: dedupeStrings([
              ...curr.outgoingPendingFollowIds,
              targetUserId,
            ]),
          }));
        } else {
          followingCountDelta = 1;
          set((curr) => ({
            followingIds: dedupeStrings([...curr.followingIds, targetUserId]),
            profile: {
              ...curr.profile,
              followingCount: curr.profile.followingCount + 1,
            },
          }));
        }

        const rollbackFollow = () => {
          set((curr) => ({
            followingIds: wasFollowing
              ? dedupeStrings([...curr.followingIds, targetUserId])
              : curr.followingIds.filter((id) => id !== targetUserId),
            mutualFriendIds: wasMutual
              ? dedupeStrings([...curr.mutualFriendIds, targetUserId])
              : curr.mutualFriendIds.filter((id) => id !== targetUserId),
            outgoingPendingFollowIds: wasPending
              ? dedupeStrings([...curr.outgoingPendingFollowIds, targetUserId])
              : curr.outgoingPendingFollowIds.filter((id) => id !== targetUserId),
            profile:
              followingCountDelta !== 0
                ? {
                    ...curr.profile,
                    followingCount: Math.max(0, curr.profile.followingCount - followingCountDelta),
                  }
                : curr.profile,
          }));
        };

        if (state.authMode === 'authenticated' && state.authUserId && !state.schemaMissing) {
          try {
            const res = await toggleFollowRemote(
              state.authUserId,
              targetUserId,
              wasActiveOrPending,
              targetIsPrivate
            );
            if (!res.ok) {
              rollbackFollow();
              return { ok: false, error: res.error || translate(locale, 'store.mutationFailed') };
            }
          } catch (err) {
            rollbackFollow();
            return {
              ok: false,
              error: toSafeErrorMessage(err, translate(locale, 'store.mutationFailed')),
            };
          }
        }
        return { ok: true };
      },

      respondFollowRequest: async (followerId, accept) => {
        const state = get();
        const locale = getActiveLocale(state);
        const removedReq = state.pendingFollowRequests.find((r) => r.followerId === followerId);
        const hadMutual = state.mutualFriendIds.includes(followerId);
        const shouldAddMutual = Boolean(accept && state.followingIds.includes(followerId) && !hadMutual);

        set((curr) => ({
          pendingFollowRequests: curr.pendingFollowRequests.filter(
            (r) => r.followerId !== followerId
          ),
          profile: {
            ...curr.profile,
            followersCount: curr.profile.followersCount + (accept ? 1 : 0),
          },
          mutualFriendIds: shouldAddMutual
            ? dedupeStrings([...curr.mutualFriendIds, followerId])
            : curr.mutualFriendIds,
        }));

        const rollbackRespond = () => {
          set((curr) => ({
            pendingFollowRequests:
              removedReq && !curr.pendingFollowRequests.some((r) => r.followerId === followerId)
                ? [removedReq, ...curr.pendingFollowRequests]
                : curr.pendingFollowRequests,
            profile: accept
              ? {
                  ...curr.profile,
                  followersCount: Math.max(0, curr.profile.followersCount - 1),
                }
              : curr.profile,
            mutualFriendIds: shouldAddMutual
              ? curr.mutualFriendIds.filter((id) => id !== followerId)
              : curr.mutualFriendIds,
          }));
        };

        if (state.authMode === 'authenticated' && state.authUserId && !state.schemaMissing) {
          try {
            const res = await respondFollowRequestRemote(followerId, state.authUserId, accept);
            if (!res.ok) {
              rollbackRespond();
              return { ok: false, error: res.error || translate(locale, 'store.mutationFailed') };
            }
          } catch (err) {
            rollbackRespond();
            return {
              ok: false,
              error: toSafeErrorMessage(err, translate(locale, 'store.mutationFailed')),
            };
          }
        }
        return { ok: true };
      },

      removeFollower: async (followerId) => {
        const state = get();
        const locale = getActiveLocale(state);
        const hadMutual = state.mutualFriendIds.includes(followerId);
        const prevFollowersCount = state.profile.followersCount;

        set((curr) => ({
          mutualFriendIds: curr.mutualFriendIds.filter((id) => id !== followerId),
          profile: {
            ...curr.profile,
            followersCount: Math.max(0, curr.profile.followersCount - 1),
          },
        }));

        const rollbackRemove = () => {
          set((curr) => ({
            mutualFriendIds: hadMutual
              ? dedupeStrings([...curr.mutualFriendIds, followerId])
              : curr.mutualFriendIds,
            profile: {
              ...curr.profile,
              followersCount: prevFollowersCount,
            },
          }));
        };

        if (state.authMode === 'authenticated' && state.authUserId && !state.schemaMissing) {
          try {
            const res = await removeFollowerRemote(state.authUserId, followerId);
            if (!res.ok) {
              rollbackRemove();
              return { ok: false, error: res.error || translate(locale, 'store.mutationFailed') };
            }
          } catch (err) {
            rollbackRemove();
            return {
              ok: false,
              error: toSafeErrorMessage(err, translate(locale, 'store.mutationFailed')),
            };
          }
        }
        return { ok: true };
      },

      dismissSuggestion: (suggestionId) =>
        set((state) => ({
          suggestions: state.suggestions.map((s) =>
            s.id === suggestionId ? { ...s, dismissed: true } : s
          ),
          dismissedSuggestionIds: dedupeStrings([...state.dismissedSuggestionIds, suggestionId]),
        })),

      clearDismissedSuggestions: () =>
        set((state) => ({
          dismissedSuggestionIds: [],
          suggestions: state.suggestions.map((s) => ({ ...s, dismissed: false })),
        })),

      blockUser: async (userId) => {
        const state = get();
        const locale = getActiveLocale(state);

        const wasFollowing = state.followingIds.includes(userId);
        const wasMutual = state.mutualFriendIds.includes(userId);
        const wasPending = state.outgoingPendingFollowIds.includes(userId);
        const wasAlreadyBlocked = state.settings.blockedUserIds.includes(userId);
        const removedReqs = state.pendingFollowRequests.filter((r) => r.followerId === userId);
        const removedReviews = state.reviews.filter((r) => r.authorId === userId);
        const removedCommentsByRev = new Map<string, ReviewComment[]>();

        for (const [revId, list] of Object.entries(state.commentsByReviewId)) {
          const dropped = list.filter((c) => c.authorId === userId);
          if (dropped.length > 0) removedCommentsByRev.set(revId, dropped);
        }

        set((curr) => {
          const prunedComments: Record<string, ReviewComment[]> = {};
          const removedCounts = new Map<string, number>();
          for (const [revId, list] of Object.entries(curr.commentsByReviewId)) {
            const kept = list.filter((c) => c.authorId !== userId);
            prunedComments[revId] = kept;
            const diff = list.length - kept.length;
            if (diff > 0) removedCounts.set(revId, diff);
          }

          return {
            followingIds: curr.followingIds.filter((id) => id !== userId),
            mutualFriendIds: curr.mutualFriendIds.filter((id) => id !== userId),
            outgoingPendingFollowIds: curr.outgoingPendingFollowIds.filter((id) => id !== userId),
            pendingFollowRequests: curr.pendingFollowRequests.filter(
              (r) => r.followerId !== userId
            ),
            reviews: curr.reviews
              .filter((r) => r.authorId !== userId)
              .map((r) => {
                const dec = removedCounts.get(r.id) ?? 0;
                return dec > 0 ? { ...r, commentsCount: Math.max(0, r.commentsCount - dec) } : r;
              }),
            commentsByReviewId: prunedComments,
            profile: wasFollowing
              ? { ...curr.profile, followingCount: Math.max(0, curr.profile.followingCount - 1) }
              : curr.profile,
            settings: {
              ...curr.settings,
              blockedUserIds: curr.settings.blockedUserIds.includes(userId)
                ? curr.settings.blockedUserIds
                : [...curr.settings.blockedUserIds, userId],
            },
          };
        });

        const rollbackBlock = () => {
          set((curr) => {
            const nextComments = { ...curr.commentsByReviewId };
            for (const [revId, dropped] of removedCommentsByRev.entries()) {
              const curList = nextComments[revId] ?? [];
              const existingIds = new Set(curList.map((c) => c.id));
              const toRestore = dropped.filter((c) => !existingIds.has(c.id));
              if (toRestore.length > 0) {
                nextComments[revId] = [...curList, ...toRestore];
              }
            }
            const existingRevIds = new Set(curr.reviews.map((r) => r.id));
            const restoredReviews = [
              ...curr.reviews.map((r) => {
                const restoredCnt = removedCommentsByRev.get(r.id)?.length ?? 0;
                return restoredCnt > 0
                  ? { ...r, commentsCount: r.commentsCount + restoredCnt }
                  : r;
              }),
              ...removedReviews.filter((r) => !existingRevIds.has(r.id)),
            ];
            return {
              followingIds: wasFollowing
                ? dedupeStrings([...curr.followingIds, userId])
                : curr.followingIds,
              mutualFriendIds: wasMutual
                ? dedupeStrings([...curr.mutualFriendIds, userId])
                : curr.mutualFriendIds,
              outgoingPendingFollowIds: wasPending
                ? dedupeStrings([...curr.outgoingPendingFollowIds, userId])
                : curr.outgoingPendingFollowIds,
              pendingFollowRequests: [
                ...curr.pendingFollowRequests,
                ...removedReqs.filter(
                  (rr) => !curr.pendingFollowRequests.some((x) => x.followerId === rr.followerId)
                ),
              ],
              reviews: restoredReviews,
              commentsByReviewId: nextComments,
              profile: wasFollowing
                ? { ...curr.profile, followingCount: curr.profile.followingCount + 1 }
                : curr.profile,
              settings: wasAlreadyBlocked
                ? curr.settings
                : {
                    ...curr.settings,
                    blockedUserIds: curr.settings.blockedUserIds.filter((id) => id !== userId),
                  },
            };
          });
        };

        if (state.authMode === 'authenticated' && state.authUserId && !state.schemaMissing) {
          try {
            const res = await insertBlockRemote(state.authUserId, userId);
            if (!res.ok) {
              rollbackBlock();
              return { ok: false, error: res.error || translate(locale, 'store.mutationFailed') };
            }
          } catch (err) {
            rollbackBlock();
            return {
              ok: false,
              error: toSafeErrorMessage(err, translate(locale, 'store.mutationFailed')),
            };
          }
        }
        return { ok: true };
      },

      unblockUser: async (userId) => {
        const state = get();
        const locale = getActiveLocale(state);
        const wasBlocked = state.settings.blockedUserIds.includes(userId);

        set((curr) => ({
          settings: {
            ...curr.settings,
            blockedUserIds: curr.settings.blockedUserIds.filter((id) => id !== userId),
          },
        }));

        const rollbackUnblock = () => {
          if (!wasBlocked) return;
          set((curr) => ({
            settings: {
              ...curr.settings,
              blockedUserIds: curr.settings.blockedUserIds.includes(userId)
                ? curr.settings.blockedUserIds
                : [...curr.settings.blockedUserIds, userId],
            },
          }));
        };

        if (state.authMode === 'authenticated' && state.authUserId && !state.schemaMissing) {
          try {
            const res = await deleteBlockRemote(state.authUserId, userId);
            if (!res.ok) {
              rollbackUnblock();
              return { ok: false, error: res.error || translate(locale, 'store.mutationFailed') };
            }
          } catch (err) {
            rollbackUnblock();
            return {
              ok: false,
              error: toSafeErrorMessage(err, translate(locale, 'store.mutationFailed')),
            };
          }
        }
        return { ok: true };
      },

      addMutedKeyword: (keyword) => {
        const clean = keyword.trim().toLowerCase();
        if (!clean) return;
        const state = get();
        set({
          settings: {
            ...state.settings,
            mutedKeywords: state.settings.mutedKeywords.includes(clean)
              ? state.settings.mutedKeywords
              : [...state.settings.mutedKeywords, clean],
          },
        });
        if (state.authMode === 'authenticated' && state.authUserId && !state.schemaMissing) {
          void upsertMutedKeywordRemote(state.authUserId, clean).catch(() => {});
        }
      },

      removeMutedKeyword: (keyword) => {
        const state = get();
        set({
          settings: {
            ...state.settings,
            mutedKeywords: state.settings.mutedKeywords.filter((k) => k !== keyword),
          },
        });
        if (state.authMode === 'authenticated' && state.authUserId && !state.schemaMissing) {
          void deleteMutedKeywordRemote(state.authUserId, keyword).catch(() => {});
        }
      },

      togglePinInTopFour: (itemId) => {
        const state = get();
        const resolvedId = state.itemIdAliases[itemId] || itemId;
        const cur = state.profile.topFourItemIds;
        const exists = cur.includes(resolvedId) || cur.includes(itemId);
        const next = exists
          ? cur.filter((id) => id !== resolvedId && id !== itemId)
          : [resolvedId, ...cur].slice(0, 4);
        get().setTopFourItems(next);
      },

      setTopFourItems: (itemIds) => {
        const clean = dedupeStrings(itemIds).slice(0, 4);
        set((state) => ({
          profile: { ...state.profile, topFourItemIds: clean },
        }));

        const s = get();
        if (s.authMode === 'authenticated' && s.authUserId && !s.schemaMissing) {
          // Ensure every pinned catalog item has a canonical Postgres UUID before persisting top_four_item_ids
          void (async () => {
            try {
              const resolvedIds: string[] = [];
              for (const id of clean) {
                const currState = get();
                const item = resolveCatalogItem(currState.catalog, currState.itemIdAliases, id);
                if (item) {
                  const dbId = await upsertCatalogItemRemote(item);
                  if (dbId) {
                    if (dbId !== item.id) {
                      set((curr) => reconcileItemId(curr, item.id, dbId));
                    }
                    resolvedIds.push(dbId);
                    continue;
                  }
                }
                resolvedIds.push(currState.itemIdAliases[id] || id);
              }
              const latest = get();
              if (latest.authUserId) {
                await syncProfileSettingsRemote(
                  latest.authUserId,
                  { ...latest.profile, topFourItemIds: dedupeStrings(resolvedIds) },
                  latest.settings
                );
              }
            } catch {
              // Ignore background sync failure
            }
          })();
        }
      },

      createCollection: async (title, description, isPublic = true) => {
        const state = get();
        const locale = getActiveLocale(state);
        const cleanTitle = title.trim();
        if (!cleanTitle) return { ok: false, error: translate(locale, 'store.mutationFailed') };

        const tempId = `col-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const newCol: CollectionList = {
          id: tempId,
          title: cleanTitle,
          description: description.trim() || '',
          itemIds: [],
          isPublic,
        };
        set((curr) => ({
          collections: [newCol, ...curr.collections],
        }));

        if (state.authMode === 'authenticated' && state.authUserId && !state.schemaMissing) {
          const creationPromise = createCollectionRemote(
            state.authUserId,
            cleanTitle,
            newCol.description,
            isPublic
          ).catch(() => null);
          pendingCollectionCreations.set(tempId, creationPromise);

          try {
            const realId = await creationPromise;
            if (!realId) {
              failedCollectionTempIds.add(tempId);
              deletedCollectionIds.add(tempId);
              set((curr) => ({
                collections: curr.collections.filter((c) => c.id !== tempId),
                deletedCollectionIds: dedupeStrings([...curr.deletedCollectionIds, tempId]),
              }));
              return { ok: false, error: translate(locale, 'store.mutationFailed') };
            }
            resolvedCollectionIds.set(tempId, realId);
            collectionQueueRoots.set(realId, tempId);

            if (isCollectionTombstoned(get(), tempId, realId)) {
              deletedCollectionIds.add(realId);
              set((curr) => ({
                collections: curr.collections.filter((c) => c.id !== tempId && c.id !== realId),
                collectionIdAliases: {
                  ...curr.collectionIdAliases,
                  [tempId]: realId,
                },
                deletedCollectionIds: dedupeStrings([
                  ...curr.deletedCollectionIds,
                  tempId,
                  realId,
                ]),
              }));
              return { ok: true, id: realId };
            }

            set((curr) => ({
              collections: curr.collections.map((c) =>
                c.id === tempId ? { ...c, id: realId } : c
              ),
              collectionIdAliases: {
                ...curr.collectionIdAliases,
                [tempId]: realId,
              },
            }));
            return { ok: true, id: realId };
          } catch (err) {
            failedCollectionTempIds.add(tempId);
            deletedCollectionIds.add(tempId);
            set((curr) => ({
              collections: curr.collections.filter((c) => c.id !== tempId),
              deletedCollectionIds: dedupeStrings([...curr.deletedCollectionIds, tempId]),
            }));
            return {
              ok: false,
              error: toSafeErrorMessage(err, translate(locale, 'store.mutationFailed')),
            };
          } finally {
            pendingCollectionCreations.delete(tempId);
          }
        }
        return { ok: true, id: tempId };
      },

      updateCollection: async (collectionId, updates) => {
        const state = get();
        const locale = getActiveLocale(state);
        const resolvedIdSync =
          resolvedCollectionIds.get(collectionId) ||
          resolveCollectionId(state.collectionIdAliases, collectionId) ||
          collectionId;

        if (isCollectionTombstoned(state, collectionId, resolvedIdSync)) {
          return { ok: false, error: translate(locale, 'store.mutationFailed') };
        }

        const existing = state.collections.find((col) =>
          matchesCollectionId(col.id, collectionId, resolvedIdSync)
        );
        if (!existing) {
          return { ok: false, error: translate(locale, 'store.mutationFailed') };
        }

        const prevMeta = {
          title: existing.title,
          description: existing.description,
          isPublic: existing.isPublic,
        };

        set((curr) => ({
          collections: curr.collections.map((col) =>
            matchesCollectionId(col.id, collectionId, resolvedIdSync)
              ? {
                  ...col,
                  title: updates.title.trim() || col.title,
                  description: updates.description.trim(),
                  isPublic: updates.isPublic,
                }
              : col
          ),
        }));

        if (state.authMode === 'authenticated' && state.authUserId && !state.schemaMissing) {
          const authUserId = state.authUserId;
          return enqueueCollectionOp(collectionId, async () => {
            const realColId = await awaitResolvedCollectionId(collectionId);
            const currState = get();

            const rollbackUpdate = () => {
              set((curr) => {
                if (isCollectionTombstoned(curr, collectionId, realColId)) return curr;
                const existsNow = curr.collections.some((col) =>
                  matchesCollectionId(col.id, collectionId, resolvedIdSync, realColId)
                );
                if (!existsNow) return curr;
                return {
                  collections: curr.collections.map((col) =>
                    matchesCollectionId(col.id, collectionId, resolvedIdSync, realColId)
                      ? {
                          ...col,
                          title: prevMeta.title,
                          description: prevMeta.description,
                          isPublic: prevMeta.isPublic,
                        }
                      : col
                  ),
                };
              });
            };

            if (
              isCollectionTombstoned(currState, collectionId, realColId) ||
              !isUuid(realColId) ||
              !currState.collections.some((col) =>
                matchesCollectionId(col.id, collectionId, resolvedIdSync, realColId)
              )
            ) {
              rollbackUpdate();
              return { ok: false, error: translate(locale, 'store.mutationFailed') };
            }

            try {
              const res = await updateCollectionRemote(realColId, authUserId, updates);
              if (!res.ok) {
                rollbackUpdate();
                return {
                  ok: false,
                  error: res.error || translate(locale, 'store.mutationFailed'),
                };
              }
              return { ok: true };
            } catch (err) {
              rollbackUpdate();
              return {
                ok: false,
                error: toSafeErrorMessage(err, translate(locale, 'store.mutationFailed')),
              };
            }
          });
        }
        return { ok: true };
      },

      deleteCollection: async (collectionId) => {
        const state = get();
        const locale = getActiveLocale(state);
        const resolvedIdSync =
          resolvedCollectionIds.get(collectionId) ||
          resolveCollectionId(state.collectionIdAliases, collectionId) ||
          collectionId;

        const targetIndex = state.collections.findIndex((col) =>
          matchesCollectionId(col.id, collectionId, resolvedIdSync)
        );
        const targetCol = targetIndex >= 0 ? state.collections[targetIndex] : undefined;

        const idsToTombstone = dedupeStrings([collectionId, resolvedIdSync]);
        for (const id of idsToTombstone) {
          deletedCollectionIds.add(id);
        }

        set((curr) => ({
          collections: curr.collections.filter(
            (col) => !matchesCollectionId(col.id, collectionId, resolvedIdSync)
          ),
          deletedCollectionIds: dedupeStrings([...curr.deletedCollectionIds, ...idsToTombstone]),
        }));

        if (state.authMode === 'authenticated' && state.authUserId && !state.schemaMissing) {
          const authUserId = state.authUserId;
          return enqueueCollectionOp(collectionId, async () => {
            const realColId = await awaitResolvedCollectionId(collectionId);
            deletedCollectionIds.add(realColId);
            set((curr) => ({
              collections: curr.collections.filter(
                (col) => !matchesCollectionId(col.id, collectionId, resolvedIdSync, realColId)
              ),
              deletedCollectionIds: dedupeStrings([...curr.deletedCollectionIds, realColId]),
            }));

            if (failedCollectionTempIds.has(collectionId) || !isUuid(realColId)) {
              return { ok: true };
            }

            const rollbackDelete = () => {
              for (const id of [collectionId, resolvedIdSync, realColId]) {
                deletedCollectionIds.delete(id);
              }
              set((curr) => {
                const nextDeleted = curr.deletedCollectionIds.filter(
                  (id) => id !== collectionId && id !== resolvedIdSync && id !== realColId
                );
                if (!targetCol) {
                  return { deletedCollectionIds: nextDeleted };
                }
                const alreadyBack = curr.collections.some((col) =>
                  matchesCollectionId(col.id, collectionId, resolvedIdSync, realColId)
                );
                if (alreadyBack) {
                  return { deletedCollectionIds: nextDeleted };
                }
                const restoredCol: CollectionList = {
                  ...targetCol,
                  id: isUuid(realColId) ? realColId : targetCol.id,
                };
                const nextCols = [...curr.collections];
                nextCols.splice(Math.min(targetIndex, nextCols.length), 0, restoredCol);
                return {
                  collections: nextCols,
                  deletedCollectionIds: nextDeleted,
                };
              });
            };

            try {
              const res = await deleteCollectionRemote(realColId, authUserId);
              if (!res.ok) {
                rollbackDelete();
                return {
                  ok: false,
                  error: res.error || translate(locale, 'store.mutationFailed'),
                };
              }
              return { ok: true };
            } catch (err) {
              rollbackDelete();
              return {
                ok: false,
                error: toSafeErrorMessage(err, translate(locale, 'store.mutationFailed')),
              };
            }
          });
        }
        return { ok: true };
      },

      addItemToCollection: async (collectionId, itemId) => {
        const state = get();
        const locale = getActiveLocale(state);
        const item = resolveCatalogItem(state.catalog, state.itemIdAliases, itemId);
        const resolvedItemId = item?.id || state.itemIdAliases[itemId] || itemId;
        const resolvedColIdSync =
          resolvedCollectionIds.get(collectionId) ||
          resolveCollectionId(state.collectionIdAliases, collectionId) ||
          collectionId;

        if (isCollectionTombstoned(state, collectionId, resolvedColIdSync)) {
          return { ok: false, error: translate(locale, 'store.mutationFailed') };
        }

        const targetBefore = state.collections.find((col) =>
          matchesCollectionId(col.id, collectionId, resolvedColIdSync)
        );
        if (!targetBefore) {
          return { ok: false, error: translate(locale, 'store.mutationFailed') };
        }
        const wasAlreadyIn = targetBefore.itemIds.some(
          (id) =>
            id === itemId || id === resolvedItemId || state.itemIdAliases[id] === resolvedItemId
        );

        set((curr) => ({
          collections: curr.collections.map((col) => {
            if (!matchesCollectionId(col.id, collectionId, resolvedColIdSync)) return col;
            if (col.itemIds.includes(resolvedItemId)) return col;
            return { ...col, itemIds: [resolvedItemId, ...col.itemIds] };
          }),
        }));

        if (state.authMode === 'authenticated' && item && !state.schemaMissing) {
          return enqueueCollectionOp(collectionId, async () => {
            const realColId = await awaitResolvedCollectionId(collectionId);
            const currState = get();

            const rollbackAdd = () => {
              if (wasAlreadyIn) return;
              set((curr) => {
                if (isCollectionTombstoned(curr, collectionId, realColId)) return curr;
                const existsNow = curr.collections.some((col) =>
                  matchesCollectionId(col.id, collectionId, resolvedColIdSync, realColId)
                );
                if (!existsNow) return curr;
                const aliasedId = curr.itemIdAliases[itemId] || curr.itemIdAliases[resolvedItemId];
                return {
                  collections: curr.collections.map((col) =>
                    matchesCollectionId(col.id, collectionId, resolvedColIdSync, realColId)
                      ? {
                          ...col,
                          itemIds: col.itemIds.filter(
                            (id) =>
                              id !== itemId &&
                              id !== resolvedItemId &&
                              (!aliasedId || id !== aliasedId)
                          ),
                        }
                      : col
                  ),
                };
              });
            };

            if (
              isCollectionTombstoned(currState, collectionId, realColId) ||
              !isUuid(realColId) ||
              !currState.collections.some((col) =>
                matchesCollectionId(col.id, collectionId, resolvedColIdSync, realColId)
              )
            ) {
              rollbackAdd();
              return { ok: false, error: translate(locale, 'store.mutationFailed') };
            }

            try {
              const dbItemId = await addItemToCollectionRemote(realColId, item, 0);
              if (!dbItemId) {
                rollbackAdd();
                return { ok: false, error: translate(locale, 'store.mutationFailed') };
              }
              if (dbItemId !== item.id) {
                set((curr) => reconcileItemId(curr, item.id, dbItemId));
              }
              const afterState = get();
              if (!isCollectionTombstoned(afterState, collectionId, realColId)) {
                const targetCol = afterState.collections.find((c) =>
                  matchesCollectionId(c.id, collectionId, resolvedColIdSync, realColId)
                );
                if (targetCol) {
                  const orderedIds = dedupeStrings(
                    targetCol.itemIds.map((id) => afterState.itemIdAliases[id] || id)
                  );
                  try {
                    await reorderCollectionItemsRemote(realColId, orderedIds);
                  } catch {
                    // Item insertion succeeded; position sync failure is non-fatal
                  }
                }
              }
              return { ok: true };
            } catch (err) {
              rollbackAdd();
              return {
                ok: false,
                error: toSafeErrorMessage(err, translate(locale, 'store.mutationFailed')),
              };
            }
          });
        }
        return { ok: true };
      },

      removeItemFromCollection: async (collectionId, itemId) => {
        const state = get();
        const locale = getActiveLocale(state);
        const resolvedItemId = state.itemIdAliases[itemId] || itemId;
        const resolvedColIdSync =
          resolvedCollectionIds.get(collectionId) ||
          resolveCollectionId(state.collectionIdAliases, collectionId) ||
          collectionId;

        if (isCollectionTombstoned(state, collectionId, resolvedColIdSync)) {
          return { ok: false, error: translate(locale, 'store.mutationFailed') };
        }

        const targetCol = state.collections.find((col) =>
          matchesCollectionId(col.id, collectionId, resolvedColIdSync)
        );
        if (!targetCol) {
          return { ok: false, error: translate(locale, 'store.mutationFailed') };
        }
        const removedIndex = targetCol.itemIds.findIndex(
          (id) => id === itemId || id === resolvedItemId
        );

        set((curr) => ({
          collections: curr.collections.map((col) =>
            matchesCollectionId(col.id, collectionId, resolvedColIdSync)
              ? {
                  ...col,
                  itemIds: col.itemIds.filter((id) => id !== itemId && id !== resolvedItemId),
                }
              : col
          ),
        }));

        if (state.authMode === 'authenticated' && !state.schemaMissing) {
          return enqueueCollectionOp(collectionId, async () => {
            const realColId = await awaitResolvedCollectionId(collectionId);
            const currState = get();
            const latestItemId = currState.itemIdAliases[itemId] || resolvedItemId;

            const rollbackRemove = () => {
              if (removedIndex < 0) return;
              set((curr) => {
                if (isCollectionTombstoned(curr, collectionId, realColId)) return curr;
                const restoreId = curr.itemIdAliases[itemId] || latestItemId;
                return {
                  collections: curr.collections.map((col) => {
                    if (!matchesCollectionId(col.id, collectionId, resolvedColIdSync, realColId)) {
                      return col;
                    }
                    if (col.itemIds.includes(restoreId) || col.itemIds.includes(itemId)) {
                      return col;
                    }
                    const nextIds = [...col.itemIds];
                    nextIds.splice(Math.min(removedIndex, nextIds.length), 0, restoreId);
                    return { ...col, itemIds: nextIds };
                  }),
                };
              });
            };

            if (
              isCollectionTombstoned(currState, collectionId, realColId) ||
              !isUuid(realColId) ||
              !currState.collections.some((col) =>
                matchesCollectionId(col.id, collectionId, resolvedColIdSync, realColId)
              )
            ) {
              rollbackRemove();
              return { ok: false, error: translate(locale, 'store.mutationFailed') };
            }

            try {
              const res = await removeItemFromCollectionRemote(realColId, latestItemId);
              if (!res.ok) {
                rollbackRemove();
                return {
                  ok: false,
                  error: res.error || translate(locale, 'store.mutationFailed'),
                };
              }
              return { ok: true };
            } catch (err) {
              rollbackRemove();
              return {
                ok: false,
                error: toSafeErrorMessage(err, translate(locale, 'store.mutationFailed')),
              };
            }
          });
        }
        return { ok: true };
      },

      reorderCollectionItems: async (collectionId, orderedItemIds) => {
        const state = get();
        const locale = getActiveLocale(state);
        const resolvedColIdSync =
          resolvedCollectionIds.get(collectionId) ||
          resolveCollectionId(state.collectionIdAliases, collectionId) ||
          collectionId;

        if (isCollectionTombstoned(state, collectionId, resolvedColIdSync)) {
          return { ok: false, error: translate(locale, 'store.mutationFailed') };
        }

        const targetCol = state.collections.find((col) =>
          matchesCollectionId(col.id, collectionId, resolvedColIdSync)
        );
        if (!targetCol) {
          return { ok: false, error: translate(locale, 'store.mutationFailed') };
        }

        const prevItemIds = [...targetCol.itemIds];
        const cleanOrder = dedupeStrings(
          orderedItemIds.map(
            (id) =>
              resolveCatalogItem(state.catalog, state.itemIdAliases, id)?.id ||
              state.itemIdAliases[id] ||
              id
          )
        );

        set((curr) => ({
          collections: curr.collections.map((col) =>
            matchesCollectionId(col.id, collectionId, resolvedColIdSync)
              ? { ...col, itemIds: cleanOrder }
              : col
          ),
        }));

        if (state.authMode === 'authenticated' && !state.schemaMissing) {
          return enqueueCollectionOp(collectionId, async () => {
            const realColId = await awaitResolvedCollectionId(collectionId);
            const currState = get();

            const rollbackReorder = () => {
              set((curr) => {
                if (isCollectionTombstoned(curr, collectionId, realColId)) return curr;
                const existsNow = curr.collections.some((col) =>
                  matchesCollectionId(col.id, collectionId, resolvedColIdSync, realColId)
                );
                if (!existsNow) return curr;
                const restoredIds = dedupeStrings(
                  prevItemIds.map(
                    (id) =>
                      resolveCatalogItem(curr.catalog, curr.itemIdAliases, id)?.id ||
                      curr.itemIdAliases[id] ||
                      id
                  )
                );
                return {
                  collections: curr.collections.map((col) =>
                    matchesCollectionId(col.id, collectionId, resolvedColIdSync, realColId)
                      ? { ...col, itemIds: restoredIds }
                      : col
                  ),
                };
              });
            };

            if (
              isCollectionTombstoned(currState, collectionId, realColId) ||
              !isUuid(realColId) ||
              !currState.collections.some((col) =>
                matchesCollectionId(col.id, collectionId, resolvedColIdSync, realColId)
              )
            ) {
              rollbackReorder();
              return { ok: false, error: translate(locale, 'store.mutationFailed') };
            }

            const resolvedOrder = dedupeStrings(
              orderedItemIds.map(
                (id) =>
                  resolveCatalogItem(currState.catalog, currState.itemIdAliases, id)?.id ||
                  currState.itemIdAliases[id] ||
                  id
              )
            );
            set((curr) => {
              if (isCollectionTombstoned(curr, collectionId, realColId)) return curr;
              return {
                collections: curr.collections.map((col) =>
                  matchesCollectionId(col.id, collectionId, resolvedColIdSync, realColId)
                    ? { ...col, itemIds: resolvedOrder }
                    : col
                ),
              };
            });

            try {
              const res = await reorderCollectionItemsRemote(realColId, resolvedOrder);
              if (!res.ok) {
                rollbackReorder();
                return {
                  ok: false,
                  error: res.error || translate(locale, 'store.mutationFailed'),
                };
              }
              return { ok: true };
            } catch (err) {
              rollbackReorder();
              return {
                ok: false,
                error: toSafeErrorMessage(err, translate(locale, 'store.mutationFailed')),
              };
            }
          });
        }
        return { ok: true };
      },

      toggleFavoriteArtist: async (artist) => {
        const curr = get().profile.favoriteArtists ?? [];
        const matchIdx = curr.findIndex(
          (a) =>
            a.id.toLowerCase() === artist.id.toLowerCase() ||
            a.name.toLowerCase() === artist.name.toLowerCase()
        );
        const next =
          matchIdx >= 0
            ? curr.filter((_, idx) => idx !== matchIdx)
            : [...curr.slice(0, 5), artist];
        return get().updateProfile({ favoriteArtists: next });
      },

      updateRecapConfig: (partial) =>
        set((state) => ({
          recapConfig: { ...state.recapConfig, ...partial },
        })),

      toggleSpinLater: async (item) => {
        const state = get();
        const locale = getActiveLocale(state);
        const existing = resolveCatalogItem(state.catalog, state.itemIdAliases, item.id);
        const targetItem = existing ?? item;
        const resolvedId = targetItem.id;
        const isQueued =
          state.spinLaterItemIds.includes(resolvedId) || state.spinLaterItemIds.includes(item.id);
        const shouldQueue = !isQueued;

        const prevQueue = state.spinLaterItemIds;
        set((curr) => {
          const catalogHas = curr.catalog.some((c) => c.id === resolvedId);
          return {
            catalog: catalogHas ? curr.catalog : [targetItem, ...curr.catalog],
            spinLaterItemIds: shouldQueue
              ? dedupeStrings([resolvedId, ...curr.spinLaterItemIds])
              : curr.spinLaterItemIds.filter((id) => id !== resolvedId && id !== item.id),
          };
        });

        if (state.authMode === 'authenticated' && state.authUserId && !state.schemaMissing) {
          try {
            const res = await toggleSpinLaterRemote(state.authUserId, targetItem, shouldQueue);
            if (!res.ok) {
              set({ spinLaterItemIds: prevQueue });
              return {
                ok: false,
                error: res.error || translate(locale, 'store.mutationFailed'),
              };
            }
            if (res.dbItemId && res.dbItemId !== resolvedId) {
              set((curr) => reconcileItemId(curr, resolvedId, res.dbItemId!));
            }
            return { ok: true };
          } catch (err) {
            set({ spinLaterItemIds: prevQueue });
            return {
              ok: false,
              error: toSafeErrorMessage(err, translate(locale, 'store.mutationFailed')),
            };
          }
        }
        return { ok: true };
      },

      refreshNotifications: async () => {
        const state = get();
        if (state.authMode !== 'authenticated' || !state.authUserId || state.schemaMissing) {
          return;
        }
        const list = await fetchNotificationsRemote(state.authUserId);
        set({ notifications: list });
      },

      markAllNotificationsRead: async () => {
        const state = get();
        const hasUnread = state.notifications.some((n) => !n.read);
        if (!hasUnread) return;
        set((curr) => ({
          notifications: curr.notifications.map((n) => ({ ...n, read: true })),
        }));
        if (state.authMode === 'authenticated' && state.authUserId && !state.schemaMissing) {
          void markNotificationsReadRemote(state.authUserId).catch(() => {});
        }
      },

      connectSpotifyLocal: (displayName) =>
        set((state) => {
          const dismissedSet = new Set(state.dismissedSuggestionIds);
          return {
            settings: {
              ...state.settings,
              spotifyConnected: true,
              spotifyDisplayName: displayName,
            },
            suggestions: state.suggestions.map((s) => ({
              ...s,
              dismissed: dismissedSet.has(s.id),
            })),
          };
        }),

      disconnectSpotifyLocal: () =>
        set((state) => ({
          settings: {
            ...state.settings,
            spotifyConnected: false,
            spotifyDisplayName: undefined,
          },
        })),
    }),
    {
      name: 'liner-app-store-v3',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        authMode: state.authMode,
        authUserId: state.authUserId,
        authEmail: state.authEmail,
        settings: state.settings,
        profile: state.profile,
        catalog: state.catalog,
        reviews: state.reviews,
        commentsByReviewId: state.commentsByReviewId,
        followingIds: state.followingIds,
        mutualFriendIds: state.mutualFriendIds,
        outgoingPendingFollowIds: state.outgoingPendingFollowIds,
        collections: state.collections,
        spinLaterItemIds: state.spinLaterItemIds,
        suggestions: state.suggestions,
        notifications: state.notifications,
        recapConfig: state.recapConfig,
        itemIdAliases: state.itemIdAliases,
      }),
      merge: (persistedState, currentState) => {
        const persisted = (persistedState as Partial<LinerState>) || {};
        const persistedSettings = (persisted.settings ?? {}) as Partial<DeckSettings>;
        const resolvedLanguage =
          normalizeAppLocale(persistedSettings.language) ?? detectDeviceLocale();

        const mergedSettings: DeckSettings = {
          ...currentState.settings,
          ...persistedSettings,
          language: resolvedLanguage,
          albumDefaultFormat: 'vinyl',
          songDefaultFormat: 'cd',
        };

        const mergedProfile: UserProfile = {
          ...currentState.profile,
          ...(persisted.profile ?? {}),
          topFourItemIds: dedupeStrings(
            persisted.profile?.topFourItemIds ?? currentState.profile.topFourItemIds
          ),
          avatarUrl: persisted.profile?.avatarUrl ?? currentState.profile.avatarUrl ?? null,
          avatarBorderId: normalizeAvatarBorderId(
            persisted.profile?.avatarBorderId ?? currentState.profile.avatarBorderId
          ),
        };

        const dedupedPersisted = dedupeCatalogItems(persisted.catalog ?? currentState.catalog);

        return {
          ...currentState,
          ...persisted,
          settings: mergedSettings,
          profile: mergedProfile,
          catalog: dedupedPersisted.items,
          reviews: dedupeById(persisted.reviews ?? currentState.reviews),
          collections: dedupeById(persisted.collections ?? currentState.collections).map((c) => ({
            ...c,
            itemIds: dedupeStrings(c.itemIds ?? []),
          })),
          followingIds: dedupeStrings(persisted.followingIds ?? currentState.followingIds),
          mutualFriendIds: dedupeStrings(
            persisted.mutualFriendIds ?? currentState.mutualFriendIds
          ),
          outgoingPendingFollowIds: dedupeStrings(
            persisted.outgoingPendingFollowIds ?? currentState.outgoingPendingFollowIds
          ),
          spinLaterItemIds: dedupeStrings(
            (persisted.spinLaterItemIds ?? currentState.spinLaterItemIds).map(
              (id) => dedupedPersisted.aliases[id] || id
            )
          ),
          dismissedSuggestionIds: dedupeStrings(
            persisted.dismissedSuggestionIds ?? currentState.dismissedSuggestionIds
          ),
          itemIdAliases: {
            ...(persisted.itemIdAliases ?? currentState.itemIdAliases),
            ...dedupedPersisted.aliases,
          },
        };
      },
    }
  )
);
