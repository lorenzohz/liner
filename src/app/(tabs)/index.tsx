import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { IconBookmark, IconClose, IconPlus } from '@/components/icons/LinerIcons';
import { LinerHeader } from '@/components/layout/LinerHeader';
import { PhysicalMedia } from '@/components/media/PhysicalMedia';
import { ProceduralCover } from '@/components/media/ProceduralCover';
import { CommentsModal } from '@/components/review/CommentsModal';
import { HalfStarDisplay } from '@/components/review/HalfStarRating';
import { ReviewCard } from '@/components/review/ReviewCard';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { useTranslation } from '@/i18n/useTranslation';
import { useAudioPreview } from '@/services/audio/AudioPreviewProvider';
import { fetchScopedReviewsRemote } from '@/services/linerRepository';
import { dedupeCatalogItems } from '@/services/music/catalogDedupe';
import { fetchPopularAndRecentReleases } from '@/services/music/openCatalogSearch';
import {
  fetchSpotifyDisplayName,
  fetchSpotifyRecentWithCatalog,
  getSpotifyClientId,
  SPOTIFY_DISCOVERY,
} from '@/services/music/spotifyProvider';
import { getValidSpotifyAccessToken } from '@/services/music/spotifyTokenStore';
import { resolveCatalogItem, useLinerStore } from '@/store/useLinerStore';
import { useLinerTheme } from '@/theme/ThemeProvider';
import type { CatalogItem, ListeningSuggestion, MusicKind, Review } from '@/types/liner';

type FeedScope = 'all' | 'following' | 'friends';

/**
 * Letterboxd-inspired Home screen:
 * 1. Clean LinerHeader (Logo left, Profile avatar right)
 * 2. Retryable hydration / schema banners when applicable
 * 3. Shelf 1: Ready to Review (from recent listens / Spotify, excluding already-reviewed items)
 * 4. Shelf 2: Popular & New Releases (trending albums & tracks)
 * 5. Editorial Following / Friends / All Liner Notes feed
 */
export default function HomeScreen() {
  const theme = useLinerTheme();
  const { t, formatRelativeTime } = useTranslation();
  const { isDesktop, contentMaxWidth } = useResponsiveLayout();
  const audio = useAudioPreview();

  const [feedScope, setFeedScope] = useState<FeedScope>('all');
  const [filterKind, setFilterKind] = useState<'all' | MusicKind>('all');
  const [commentReview, setCommentReview] = useState<Review | null>(null);
  const [popularReleases, setPopularReleases] = useState<CatalogItem[]>([]);
  const [scopedExtraReviews, setScopedExtraReviews] = useState<Review[]>([]);
  const [loadingScope, setLoadingScope] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [reloadingSpotify, setReloadingSpotify] = useState(false);

  const authMode = useLinerStore((s) => s.authMode);
  const authUserId = useLinerStore((s) => s.authUserId);
  const authEmail = useLinerStore((s) => s.authEmail);
  const profile = useLinerStore((s) => s.profile);
  const schemaMissing = useLinerStore((s) => s.schemaMissing);
  const permissionError = useLinerStore((s) => s.permissionError);
  const hydrationError = useLinerStore((s) => s.hydrationError);
  const hydrating = useLinerStore((s) => s.hydrating);
  const catalog = useLinerStore((s) => s.catalog);
  const itemIdAliases = useLinerStore((s) => s.itemIdAliases);
  const reviews = useLinerStore((s) => s.reviews);
  const followingIds = useLinerStore((s) => s.followingIds);
  const mutualFriendIds = useLinerStore((s) => s.mutualFriendIds);
  const spinLaterItemIds = useLinerStore((s) => s.spinLaterItemIds);
  const notifications = useLinerStore((s) => s.notifications);
  const pendingFollowRequests = useLinerStore((s) => s.pendingFollowRequests);
  const suggestions = useLinerStore((s) => s.suggestions);
  const settings = useLinerStore((s) => s.settings);
  const resolveDefaultFormat = useLinerStore((s) => s.resolveDefaultFormat);
  const upsertCatalogItems = useLinerStore((s) => s.upsertCatalogItems);
  const setSuggestions = useLinerStore((s) => s.setSuggestions);
  const connectSpotifyLocal = useLinerStore((s) => s.connectSpotifyLocal);
  const hydrateFromSupabase = useLinerStore((s) => s.hydrateFromSupabase);
  const toggleLike = useLinerStore((s) => s.toggleLike);
  const toggleSpinLater = useLinerStore((s) => s.toggleSpinLater);
  const deleteReview = useLinerStore((s) => s.deleteReview);
  const dismissSuggestion = useLinerStore((s) => s.dismissSuggestion);
  const clearDismissedSuggestions = useLinerStore((s) => s.clearDismissedSuggestions);
  const blockUser = useLinerStore((s) => s.blockUser);

  const currentUserId = authUserId || profile.id;

  const loadPopular = useCallback(async () => {
    const res = await fetchPopularAndRecentReleases();
    const combined = [...res.albums.slice(0, 6), ...res.songs.slice(0, 4)];
    if (combined.length > 0) {
      upsertCatalogItems(combined);
      setPopularReleases(combined);
    }
  }, [upsertCatalogItems]);

  useEffect(() => {
    let cancelled = false;
    void fetchPopularAndRecentReleases().then((res) => {
      if (cancelled) return;
      const combined = [...res.albums.slice(0, 6), ...res.songs.slice(0, 4)];
      if (combined.length > 0) {
        upsertCatalogItems(combined);
        setPopularReleases(combined);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [upsertCatalogItems]);

  // Fetch scoped reviews remotely when authenticated so Following/Friends notes are never drowned out
  useEffect(() => {
    if (authMode !== 'authenticated' || !authUserId || feedScope === 'all') {
      return;
    }
    const targetIds = feedScope === 'following' ? followingIds : mutualFriendIds;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) setLoadingScope(true);
    });
    void fetchScopedReviewsRemote(authUserId, feedScope, targetIds)
      .then((res) => {
        if (cancelled) return;
        if (res.catalog.length > 0) upsertCatalogItems(res.catalog);
        setScopedExtraReviews(res.reviews);
      })
      .finally(() => {
        if (!cancelled) setLoadingScope(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authMode, authUserId, feedScope, followingIds, mutualFriendIds, upsertCatalogItems]);

  const handleReloadSpotifyRecs = useCallback(async () => {
    if (reloadingSpotify) return;
    clearDismissedSuggestions();
    const clientId = getSpotifyClientId();
    if (!clientId) return;
    setReloadingSpotify(true);
    try {
      const token = await getValidSpotifyAccessToken(clientId, SPOTIFY_DISCOVERY).catch(
        () => null
      );
      if (!token) return;
      if (!settings.spotifyConnected) {
        const name = await fetchSpotifyDisplayName(token).catch(() => 'Spotify');
        connectSpotifyLocal(name);
      }
      const res = await fetchSpotifyRecentWithCatalog(token).catch(() => null);
      if (res) {
        if (res.items.length > 0) upsertCatalogItems(res.items);
        if (res.suggestions.length > 0) setSuggestions(res.suggestions);
      }
    } finally {
      setReloadingSpotify(false);
    }
  }, [
    reloadingSpotify,
    clearDismissedSuggestions,
    settings.spotifyConnected,
    connectSpotifyLocal,
    upsertCatalogItems,
    setSuggestions,
  ]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadPopular();
      if (authMode === 'authenticated' && authUserId) {
        await hydrateFromSupabase(authUserId, authEmail);
        const clientId = getSpotifyClientId();
        if (clientId) {
          const token = await getValidSpotifyAccessToken(clientId, SPOTIFY_DISCOVERY).catch(
            () => null
          );
          if (token) {
            if (!settings.spotifyConnected) {
              const name = await fetchSpotifyDisplayName(token).catch(() => 'Spotify');
              connectSpotifyLocal(name);
            }
            const res = await fetchSpotifyRecentWithCatalog(token).catch(() => null);
            if (res) {
              if (res.items.length > 0) upsertCatalogItems(res.items);
              if (res.suggestions.length > 0) setSuggestions(res.suggestions);
            }
          }
        }
        if (feedScope !== 'all') {
          const targetIds = feedScope === 'following' ? followingIds : mutualFriendIds;
          const scoped = await fetchScopedReviewsRemote(authUserId, feedScope, targetIds);
          if (scoped.catalog.length > 0) upsertCatalogItems(scoped.catalog);
          setScopedExtraReviews(scoped.reviews);
        }
      }
    } finally {
      setRefreshing(false);
    }
  }, [
    loadPopular,
    authMode,
    authUserId,
    authEmail,
    hydrateFromSupabase,
    settings.spotifyConnected,
    connectSpotifyLocal,
    setSuggestions,
    feedScope,
    followingIds,
    mutualFriendIds,
    upsertCatalogItems,
  ]);

  const catalogById = useMemo(
    () => Object.fromEntries(catalog.map((c) => [c.id, c])),
    [catalog]
  );

  const ownReviewedItemIds = useMemo(() => {
    const ids = new Set<string>();
    for (const r of reviews) {
      if (r.isOwn || r.authorId === currentUserId) {
        ids.add(r.itemId);
        const resolved = resolveCatalogItem(catalog, itemIdAliases, r.itemId);
        if (resolved) ids.add(resolved.id);
      }
    }
    return ids;
  }, [reviews, currentUserId, catalog, itemIdAliases]);

  const readyToReview = useMemo(() => {
    return suggestions.filter((s) => {
      if (s.dismissed) return false;
      const item = resolveCatalogItem(catalog, itemIdAliases, s.itemId);
      if (!item) return false;
      if (ownReviewedItemIds.has(s.itemId) || ownReviewedItemIds.has(item.id)) return false;
      return true;
    });
  }, [suggestions, catalog, itemIdAliases, ownReviewedItemIds]);

  const popularShelf = useMemo(() => {
    const communityTop = [...catalog]
      .filter((c) => c.communityCount > 0)
      .sort((a, b) => b.communityAvg - a.communityAvg)
      .slice(0, 5);
    return dedupeCatalogItems([...communityTop, ...popularReleases]).items.slice(0, 10);
  }, [catalog, popularReleases]);

  const spinLaterItems = useMemo(() => {
    const seen = new Set<string>();
    const out: CatalogItem[] = [];
    for (const id of spinLaterItemIds) {
      const resolved = resolveCatalogItem(catalog, itemIdAliases, id);
      if (resolved && !seen.has(resolved.id)) {
        seen.add(resolved.id);
        out.push(resolved);
      }
    }
    return out;
  }, [spinLaterItemIds, catalog, itemIdAliases]);

  const mergedFeedReviews = useMemo(() => {
    if (feedScope === 'all' || scopedExtraReviews.length === 0) return reviews;
    const map = new Map<string, Review>();
    for (const r of reviews) map.set(r.id, r);
    for (const r of scopedExtraReviews) {
      if (!map.has(r.id)) map.set(r.id, r);
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAtIso).getTime() - new Date(a.createdAtIso).getTime()
    );
  }, [reviews, scopedExtraReviews, feedScope]);

  const visibleReviews = useMemo(() => {
    return mergedFeedReviews.filter((rev) => {
      if (settings.blockedUserIds.includes(rev.authorId)) return false;
      const isMine = Boolean(rev.isOwn) || rev.authorId === currentUserId;
      if (feedScope === 'following' && !isMine && !followingIds.includes(rev.authorId)) {
        return false;
      }
      if (feedScope === 'friends' && !isMine && !mutualFriendIds.includes(rev.authorId)) {
        return false;
      }

      const item = resolveCatalogItem(catalog, itemIdAliases, rev.itemId);
      if (!item) return false;
      if (filterKind !== 'all' && item.kind !== filterKind) return false;

      if (settings.mutedKeywords.length > 0) {
        const haystack = `${rev.body} ${item.title} ${item.artist}`.toLowerCase();
        if (settings.mutedKeywords.some((kw) => haystack.includes(kw))) return false;
      }
      return true;
    });
  }, [
    mergedFeedReviews,
    catalog,
    itemIdAliases,
    filterKind,
    feedScope,
    currentUserId,
    followingIds,
    mutualFriendIds,
    settings.blockedUserIds,
    settings.mutedKeywords,
  ]);

  const formatSuggestionReason = (sug: ListeningSuggestion, itemTitle: string): string => {
    const trackTitle = sug.reasonTrackTitle || itemTitle;
    if (sug.reasonKind === 'spun') return t('spotify.reasonSpun', { track: trackTitle });
    if (sug.reasonKind === 'replayed') return t('spotify.reasonReplayed', { track: trackTitle });
    if (sug.reasonKind === 'top') return t('spotify.reasonTop', { track: trackTitle });
    if (sug.reasonKind === 'recent') return t('spotify.reasonRecent');
    return sug.reason;
  };

  const formatSuggestionTime = (sug: ListeningSuggestion): string => {
    if (sug.playedAtIso) {
      const formatted = formatRelativeTime(sug.playedAtIso);
      if (formatted) return formatted;
    }
    return sug.playedAtLabel;
  };

  const hasMiniDeck = Boolean(audio.activeTrack || audio.notice);
  const unreadActivityCount =
    pendingFollowRequests.length + notifications.filter((n) => !n.read).length;

  const renderFeedReviewCard = (review: Review) => {
    const catalogItem =
      catalogById[review.itemId] ?? resolveCatalogItem(catalog, itemIdAliases, review.itemId);
    if (!catalogItem) return null;
    return (
      <ReviewCard
        key={review.id}
        review={review}
        item={catalogItem}
        onPressItem={() =>
          router.push({ pathname: '/item/[id]', params: { id: catalogItem.id } })
        }
        onPressArtist={() =>
          router.push({
            pathname: '/artist/[id]',
            params: {
              id: catalogItem.artistId || `name:${catalogItem.artist}`,
              name: catalogItem.artist,
            },
          })
        }
        onPressAuthor={() =>
          router.push({
            pathname: '/user/[handle]',
            params: { handle: review.authorHandle },
          })
        }
        onPressComments={() => setCommentReview(review)}
        onToggleLike={() => toggleLike(review.id)}
        onEditReview={
          review.isOwn
            ? () =>
                router.push({
                  pathname: '/(tabs)/log',
                  params: { editReviewId: review.id },
                })
            : undefined
        }
        onDeleteReview={review.isOwn ? () => void deleteReview(review.id) : undefined}
        onBlockAuthor={!review.isOwn ? () => blockUser(review.authorId) : undefined}
      />
    );
  };

  if (isDesktop) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.bg }]} edges={['top']}>
        <LinerHeader />
        <ScrollView
          contentContainerStyle={[
            styles.desktopScroll,
            { paddingBottom: hasMiniDeck ? 110 : 64 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.desktopContainer, { maxWidth: contentMaxWidth }]}>
            {/* LEFT MAIN EDITORIAL COLUMN */}
            <View style={styles.desktopMainCol}>
              {/* Banners */}
              {(schemaMissing || permissionError) && (
                <View
                  style={[
                    styles.alertCard,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.warning },
                  ]}
                >
                  <Text
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 10.5,
                      fontWeight: '800',
                      color: theme.colors.warning,
                    }}
                  >
                    {permissionError
                      ? t('home.grantsRequiredTitle')
                      : t('home.migrationRequiredTitle')}
                  </Text>
                  <Text style={{ fontSize: 12.5, color: theme.colors.muted, marginTop: 2 }}>
                    {permissionError
                      ? t('home.grantsRequiredDesc')
                      : t('home.migrationRequiredDesc')}
                  </Text>
                </View>
              )}

              {hydrationError && !schemaMissing && !permissionError && (
                <View
                  style={[
                    styles.alertCard,
                    styles.retryBanner,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.danger },
                  ]}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 10.5,
                        fontWeight: '800',
                        color: theme.colors.danger,
                      }}
                    >
                      {t('home.hydrationErrorTitle')}
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.colors.muted }}>
                      {t('home.hydrationErrorDesc')}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      if (authUserId) void hydrateFromSupabase(authUserId, authEmail);
                    }}
                    disabled={hydrating}
                    style={[styles.retryBtn, { backgroundColor: theme.colors.accent }]}
                  >
                    <Text
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 10.5,
                        fontWeight: '800',
                        color: theme.colors.accentText,
                      }}
                    >
                      {t('common.retry')}
                    </Text>
                  </Pressable>
                </View>
              )}

              {/* Popular & New Releases 4-Up Desktop Grid */}
              {popularShelf.length > 0 && (
                <View style={styles.shelfSection}>
                  <View style={styles.shelfHeader}>
                    <Text
                      style={[
                        styles.sectionLabel,
                        { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                      ]}
                    >
                      {t('home.popularReleases')}
                    </Text>
                    <Pressable onPress={() => router.push('/(tabs)/discover')}>
                      <Text
                        style={{
                          fontFamily: theme.fonts.mono,
                          fontSize: 11,
                          fontWeight: '800',
                          color: theme.colors.accent,
                        }}
                      >
                        {t('home.exploreLink')}
                      </Text>
                    </Pressable>
                  </View>

                  <View style={styles.desktopShelfGrid}>
                    {popularShelf.slice(0, 4).map((item) => {
                      const queued = spinLaterItemIds.includes(item.id);
                      return (
                        <View
                          key={item.id}
                          style={[
                            styles.desktopShelfTile,
                            {
                              backgroundColor: theme.colors.surface,
                              borderColor: theme.colors.border,
                            },
                          ]}
                        >
                          <Pressable
                            onPress={() => void toggleSpinLater(item)}
                            hitSlop={8}
                            style={styles.dismissBtn}
                            accessibilityRole="button"
                            accessibilityLabel={
                              queued ? t('spinLater.removeA11y') : t('spinLater.addA11y')
                            }
                          >
                            <IconBookmark
                              size={14}
                              color={queued ? theme.colors.accent : theme.colors.muted}
                              filled={queued}
                            />
                          </Pressable>
                          <PhysicalMedia
                            format={resolveDefaultFormat(item.kind)}
                            coverSeed={item.coverSeed}
                            coverUrl={item.coverUrl}
                            size={86}
                            previewItem={item}
                          />
                          <Pressable
                            onPress={() =>
                              router.push({ pathname: '/item/[id]', params: { id: item.id } })
                            }
                            style={styles.popularMeta}
                          >
                            <Text
                              numberOfLines={1}
                              style={{ fontSize: 13.5, fontWeight: '800', color: theme.colors.text }}
                            >
                              {item.title}
                            </Text>
                            <Text
                              numberOfLines={1}
                              style={{ fontSize: 12, color: theme.colors.muted }}
                            >
                              {item.artist}
                            </Text>
                            {item.communityCount > 0 ? (
                              <View style={{ marginTop: 3 }}>
                                <HalfStarDisplay rating={item.communityAvg} size={11.5} />
                              </View>
                            ) : (
                              <Text
                                style={{
                                  fontFamily: theme.fonts.mono,
                                  fontSize: 10.5,
                                  color: theme.colors.muted,
                                  marginTop: 2,
                                }}
                              >
                                {item.year}
                              </Text>
                            )}
                          </Pressable>
                        </View>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* Desktop Feed Bar (Scope left + Media Filter right) */}
              <View style={styles.desktopFeedBar}>
                <View
                  style={[
                    styles.scopeSegment,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.border,
                      width: 310,
                    },
                  ]}
                >
                  {(
                    [
                      { id: 'following', label: t('home.feedScopeFollowing') },
                      { id: 'friends', label: t('home.feedScopeFriends') },
                      { id: 'all', label: t('home.feedScopeAll') },
                    ] as const
                  ).map((sc) => {
                    const active = feedScope === sc.id;
                    return (
                      <Pressable
                        key={sc.id}
                        onPress={() => setFeedScope(sc.id)}
                        style={[
                          styles.scopeBtn,
                          active && { backgroundColor: theme.colors.accent },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={{
                            fontFamily: theme.fonts.mono,
                            fontSize: 10.5,
                            fontWeight: '800',
                            color: active ? theme.colors.accentText : theme.colors.muted,
                          }}
                        >
                          {sc.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.filterRow}>
                  {(
                    [
                      { id: 'all', label: t('common.all') },
                      { id: 'album', label: t('common.albums') },
                      { id: 'song', label: t('common.songs') },
                    ] as const
                  ).map((tab) => {
                    const active = filterKind === tab.id;
                    return (
                      <Pressable
                        key={tab.id}
                        onPress={() => setFilterKind(tab.id)}
                        style={[
                          styles.filterChip,
                          {
                            backgroundColor: active ? theme.colors.accent : theme.colors.surface,
                            borderColor: active ? theme.colors.accent : theme.colors.border,
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={{
                            fontFamily: theme.fonts.mono,
                            fontSize: 10.5,
                            fontWeight: '700',
                            color: active ? theme.colors.accentText : theme.colors.muted,
                          }}
                        >
                          {tab.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Feed Cards or Empty/Skeleton */}
              <View style={{ gap: 14 }}>
                {visibleReviews.length > 0 ? (
                  visibleReviews.map(renderFeedReviewCard)
                ) : hydrating || loadingScope ? (
                  [0, 1, 2].map((idx) => (
                    <View
                      key={idx}
                      style={{
                        borderRadius: 16,
                        borderWidth: 1,
                        borderColor: theme.colors.border,
                        backgroundColor: theme.colors.surface,
                        padding: 18,
                        gap: 12,
                      }}
                    >
                      <View
                        style={{
                          width: '32%',
                          height: 12,
                          borderRadius: 6,
                          backgroundColor: theme.colors.surfaceAlt,
                        }}
                      />
                      <View
                        style={{
                          width: '78%',
                          height: 14,
                          borderRadius: 6,
                          backgroundColor: theme.colors.surfaceAlt,
                        }}
                      />
                      <View
                        style={{
                          width: '56%',
                          height: 11,
                          borderRadius: 5,
                          backgroundColor: theme.colors.surfaceAlt,
                        }}
                      />
                    </View>
                  ))
                ) : (
                  <View
                    style={[
                      styles.emptyBox,
                      { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                    ]}
                  >
                    <Text style={{ fontSize: 15, fontWeight: '800', color: theme.colors.text }}>
                      {feedScope !== 'all' ? t('home.emptyCircleTitle') : t('home.emptyTitle')}
                    </Text>
                    <Text style={{ fontSize: 13, color: theme.colors.muted, textAlign: 'center' }}>
                      {feedScope !== 'all' ? t('home.emptyCircleBody') : t('home.emptyBody')}
                    </Text>
                    <Pressable
                      onPress={() =>
                        feedScope !== 'all'
                          ? router.push({ pathname: '/(tabs)/discover', params: { tab: 'people' } })
                          : router.push('/(tabs)/log')
                      }
                      style={[styles.emptyCta, { backgroundColor: theme.colors.accent }]}
                    >
                      <Text
                        style={{
                          fontFamily: theme.fonts.mono,
                          fontSize: 11.5,
                          fontWeight: '800',
                          color: theme.colors.accentText,
                        }}
                      >
                        {feedScope !== 'all' ? t('home.findFriendsCta') : t('header.logNoteBtn')}
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>
            </View>

            {/* RIGHT SIDEBAR RAIL */}
            <View style={styles.desktopRail}>
              {/* Ready to Review (Spotify) */}
              {(readyToReview.length > 0 || settings.spotifyConnected) && (
                <View
                  style={[
                    styles.railCard,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                  ]}
                >
                  <View style={styles.shelfHeader}>
                    <Text
                      style={[
                        styles.sectionLabel,
                        { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                      ]}
                    >
                      {t('home.readyToReview')}
                    </Text>
                    {settings.spotifyConnected ? (
                      <Pressable
                        onPress={() => void handleReloadSpotifyRecs()}
                        disabled={reloadingSpotify}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={t('home.reloadRecsA11y')}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 5,
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: 999,
                          backgroundColor: theme.colors.surfaceAlt,
                          borderWidth: 1,
                          borderColor: theme.colors.border,
                        }}
                      >
                        {reloadingSpotify ? (
                          <ActivityIndicator size={10} color={theme.colors.accent} />
                        ) : (
                          <Text
                            style={{
                              fontFamily: theme.fonts.mono,
                              fontSize: 9.5,
                              fontWeight: '800',
                              color: theme.colors.accent,
                            }}
                          >
                            ↻ {t('home.reloadBtn')}
                          </Text>
                        )}
                      </Pressable>
                    ) : (
                      <Text
                        style={{
                          fontFamily: theme.fonts.mono,
                          fontSize: 9.5,
                          fontWeight: '800',
                          color: '#10B981',
                        }}
                      >
                        ● SPOTIFY
                      </Text>
                    )}
                  </View>
                  {readyToReview.slice(0, 4).map((sug, idx) => {
                    const item = resolveCatalogItem(catalog, itemIdAliases, sug.itemId);
                    if (!item) return null;
                    return (
                      <View
                        key={sug.id}
                        style={[
                          styles.railRow,
                          idx > 0 && { borderTopWidth: 1, borderTopColor: theme.colors.border },
                        ]}
                      >
                        <ProceduralCover
                          seed={item.coverSeed}
                          coverUrl={item.coverUrl}
                          size={42}
                          borderRadius={8}
                        />
                        <Pressable
                          onPress={() =>
                            router.push({ pathname: '/(tabs)/log', params: { itemId: item.id } })
                          }
                          style={{ flex: 1, minWidth: 0 }}
                        >
                          <Text
                            numberOfLines={1}
                            style={{ fontSize: 13, fontWeight: '800', color: theme.colors.text }}
                          >
                            {item.title}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={{ fontSize: 11, color: theme.colors.muted }}
                          >
                            {formatSuggestionTime(sug)} · {item.artist}
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() =>
                            router.push({ pathname: '/(tabs)/log', params: { itemId: item.id } })
                          }
                          hitSlop={6}
                        >
                          <Text
                            style={{
                              fontFamily: theme.fonts.mono,
                              fontSize: 10.5,
                              fontWeight: '800',
                              color: theme.colors.accent,
                            }}
                          >
                            {t('home.reviewBtn')} →
                          </Text>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              )}

              {/* Spin Later Crate */}
              <View
                style={[
                  styles.railCard,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                ]}
              >
                <View style={styles.shelfHeader}>
                  <Text
                    style={[
                      styles.sectionLabel,
                      { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                    ]}
                  >
                    {t('spinLater.title')}
                  </Text>
                  <Text
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 10,
                      fontWeight: '800',
                      color: theme.colors.accent,
                    }}
                  >
                    {t('spinLater.count', { count: spinLaterItems.length })}
                  </Text>
                </View>
                {spinLaterItems.length === 0 ? (
                  <Text style={{ fontSize: 12, color: theme.colors.muted, lineHeight: 18 }}>
                    {t('spinLater.emptyBody')}
                  </Text>
                ) : (
                  spinLaterItems.slice(0, 5).map((item, idx) => (
                    <View
                      key={item.id}
                      style={[
                        styles.railRow,
                        idx > 0 && { borderTopWidth: 1, borderTopColor: theme.colors.border },
                      ]}
                    >
                      <ProceduralCover
                        seed={item.coverSeed}
                        coverUrl={item.coverUrl}
                        size={38}
                        borderRadius={7}
                      />
                      <Pressable
                        onPress={() =>
                          router.push({ pathname: '/item/[id]', params: { id: item.id } })
                        }
                        style={{ flex: 1, minWidth: 0 }}
                      >
                        <Text
                          numberOfLines={1}
                          style={{ fontSize: 13, fontWeight: '800', color: theme.colors.text }}
                        >
                          {item.title}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={{ fontSize: 11, color: theme.colors.muted }}
                        >
                          {item.artist}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => void toggleSpinLater(item)}
                        hitSlop={8}
                        accessibilityLabel={t('spinLater.removeA11y')}
                      >
                        <IconBookmark size={14} color={theme.colors.accent} filled />
                      </Pressable>
                    </View>
                  ))
                )}
              </View>

              {/* Activity Mini-Inbox */}
              <Pressable
                onPress={() => router.push('/activity')}
                style={[
                  styles.railCard,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                ]}
              >
                <View style={styles.shelfHeader}>
                  <Text
                    style={[
                      styles.sectionLabel,
                      { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                    ]}
                  >
                    {t('activity.title')}
                  </Text>
                  {unreadActivityCount > 0 && (
                    <Text
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 10,
                        fontWeight: '900',
                        color: theme.colors.accent,
                      }}
                    >
                      {unreadActivityCount} NEW
                    </Text>
                  )}
                </View>
                {notifications.length === 0 && pendingFollowRequests.length === 0 ? (
                  <Text style={{ fontSize: 12, color: theme.colors.muted, lineHeight: 18 }}>
                    {t('activity.emptyBody')}
                  </Text>
                ) : (
                  <View style={{ gap: 8 }}>
                    {pendingFollowRequests.slice(0, 2).map((req) => (
                      <Text
                        key={req.followerId}
                        numberOfLines={1}
                        style={{ fontSize: 12.5, color: theme.colors.text }}
                      >
                        <Text style={{ fontWeight: '800' }}>@{req.handle}</Text>{' '}
                        {t('activity.requestedFollow')}
                      </Text>
                    ))}
                    {notifications.slice(0, 3).map((n) => (
                      <Text
                        key={n.id}
                        numberOfLines={1}
                        style={{ fontSize: 12.5, color: theme.colors.text }}
                      >
                        <Text style={{ fontWeight: '800' }}>@{n.actorHandle}</Text>{' '}
                        {n.kind === 'like'
                          ? t('activity.likedYourNoteGeneric')
                          : n.kind === 'comment'
                            ? t('activity.commentedGeneric')
                            : t('activity.followedYou')}
                      </Text>
                    ))}
                  </View>
                )}
              </Pressable>
            </View>
          </View>
        </ScrollView>

        <CommentsModal review={commentReview} onClose={() => setCommentReview(null)} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      <LinerHeader />

      <FlatList
        data={visibleReviews}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: hasMiniDeck ? 156 : 96 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={theme.colors.accent}
          />
        }
        ListHeaderComponent={
          <View style={styles.listHeader}>
            {/* DB Migration / Grants Alert */}
            {(schemaMissing || permissionError) && (
              <View
                style={[
                  styles.alertCard,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.warning },
                ]}
              >
                <Text
                  style={{
                    fontFamily: theme.fonts.mono,
                    fontSize: 10.5,
                    fontWeight: '800',
                    color: theme.colors.warning,
                  }}
                >
                  {permissionError
                    ? t('home.grantsRequiredTitle')
                    : t('home.migrationRequiredTitle')}
                </Text>
                <Text style={{ fontSize: 12.5, color: theme.colors.muted, marginTop: 2 }}>
                  {permissionError
                    ? t('home.grantsRequiredDesc')
                    : t('home.migrationRequiredDesc')}
                </Text>
              </View>
            )}

            {/* Retryable Hydration Error Banner */}
            {hydrationError && !schemaMissing && !permissionError && (
              <View
                style={[
                  styles.alertCard,
                  styles.retryBanner,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.danger },
                ]}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 10.5,
                      fontWeight: '800',
                      color: theme.colors.danger,
                    }}
                  >
                    {t('home.hydrationErrorTitle')}
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.colors.muted }}>
                    {t('home.hydrationErrorDesc')}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    if (authUserId) void hydrateFromSupabase(authUserId, authEmail);
                  }}
                  disabled={hydrating}
                  style={[styles.retryBtn, { backgroundColor: theme.colors.accent }]}
                >
                  {hydrating ? (
                    <ActivityIndicator size="small" color={theme.colors.accentText} />
                  ) : (
                    <Text
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 10.5,
                        fontWeight: '800',
                        color: theme.colors.accentText,
                      }}
                    >
                      {t('common.retry')}
                    </Text>
                  )}
                </Pressable>
              </View>
            )}

            {/* SHELF 1: Ready to Review (from recent listens / Spotify) */}
            {(readyToReview.length > 0 || settings.spotifyConnected) && (
              <View style={styles.shelfSection}>
                <View style={styles.shelfHeader}>
                  <Text
                    style={[
                      styles.sectionLabel,
                      { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                    ]}
                  >
                    {t('home.readyToReview')}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    {settings.spotifyConnected ? (
                      <Pressable
                        onPress={() => void handleReloadSpotifyRecs()}
                        disabled={reloadingSpotify}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={t('home.reloadRecsA11y')}
                        style={{
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: 999,
                          backgroundColor: theme.colors.surface,
                          borderWidth: 1,
                          borderColor: theme.colors.border,
                        }}
                      >
                        {reloadingSpotify ? (
                          <ActivityIndicator size={10} color={theme.colors.accent} />
                        ) : (
                          <Text
                            style={{
                              fontFamily: theme.fonts.mono,
                              fontSize: 9.5,
                              fontWeight: '800',
                              color: theme.colors.accent,
                            }}
                          >
                            ↻ {t('home.reloadBtn')}
                          </Text>
                        )}
                      </Pressable>
                    ) : (
                      <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10, color: theme.colors.muted }}>
                        {t('home.recentListensPrivate')}
                      </Text>
                    )}
                  </View>
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.shelfRow}
                >
                  {readyToReview.map((sug) => {
                    const item = resolveCatalogItem(catalog, itemIdAliases, sug.itemId);
                    if (!item) return null;
                    const reasonText = formatSuggestionReason(sug, item.title);
                    const timeText = formatSuggestionTime(sug);
                    return (
                      <View
                        key={sug.id}
                        style={[
                          styles.suggestCard,
                          {
                            backgroundColor: theme.colors.surface,
                            borderColor: theme.colors.border,
                          },
                        ]}
                      >
                        <Pressable
                          onPress={() => dismissSuggestion(sug.id)}
                          hitSlop={8}
                          style={styles.dismissBtn}
                          accessibilityLabel={t('home.dismissSuggestionA11y')}
                        >
                          <IconClose size={12} color={theme.colors.muted} />
                        </Pressable>

                        <PhysicalMedia
                          format={resolveDefaultFormat(item.kind)}
                          coverSeed={item.coverSeed}
                          coverUrl={item.coverUrl}
                          size={74}
                          previewItem={item}
                        />

                        <Pressable
                          onPress={() =>
                            router.push({ pathname: '/(tabs)/log', params: { itemId: item.id } })
                          }
                          style={styles.suggestMeta}
                        >
                          <Text
                            numberOfLines={1}
                            style={{ fontSize: 13, fontWeight: '800', color: theme.colors.text }}
                          >
                            {item.title}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={{ fontSize: 11.5, color: theme.colors.muted }}
                          >
                            {item.artist}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={{
                              fontFamily: theme.fonts.mono,
                              fontSize: 9.5,
                              color: theme.colors.muted,
                              marginTop: 2,
                              textAlign: 'center',
                            }}
                          >
                            {reasonText} · {timeText}
                          </Text>
                          <View style={[styles.logPill, { backgroundColor: theme.colors.accentSoft }]}>
                            <IconPlus size={11} color={theme.colors.accent} />
                            <Text
                              style={{
                                fontFamily: theme.fonts.mono,
                                fontSize: 10.5,
                                fontWeight: '800',
                                color: theme.colors.accent,
                              }}
                            >
                              {t('home.reviewBtn')}
                            </Text>
                          </View>
                        </Pressable>
                      </View>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            {/* SHELF 2: Spin Later Queue (Ouvir Depois) */}
            {spinLaterItems.length > 0 && (
              <View style={styles.shelfSection}>
                <View style={styles.shelfHeader}>
                  <Text
                    style={[
                      styles.sectionLabel,
                      { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                    ]}
                  >
                    {t('spinLater.title')}
                  </Text>
                  <Text
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 10,
                      fontWeight: '700',
                      color: theme.colors.accent,
                    }}
                  >
                    {t('spinLater.count', { count: spinLaterItems.length })}
                  </Text>
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.shelfRow}
                >
                  {spinLaterItems.map((item) => (
                    <View
                      key={item.id}
                      style={[
                        styles.popularTile,
                        {
                          backgroundColor: theme.colors.surface,
                          borderColor: theme.colors.border,
                        },
                      ]}
                    >
                      <Pressable
                        onPress={() => void toggleSpinLater(item)}
                        hitSlop={8}
                        style={styles.dismissBtn}
                        accessibilityRole="button"
                        accessibilityLabel={t('spinLater.removeA11y')}
                      >
                        <IconBookmark size={14} color={theme.colors.accent} filled />
                      </Pressable>
                      <PhysicalMedia
                        format={resolveDefaultFormat(item.kind)}
                        coverSeed={item.coverSeed}
                        coverUrl={item.coverUrl}
                        size={80}
                        previewItem={item}
                      />
                      <Pressable
                        onPress={() =>
                          router.push({ pathname: '/item/[id]', params: { id: item.id } })
                        }
                        style={styles.popularMeta}
                      >
                        <Text
                          numberOfLines={1}
                          style={{ fontSize: 13, fontWeight: '800', color: theme.colors.text }}
                        >
                          {item.title}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={{ fontSize: 11.5, color: theme.colors.muted }}
                        >
                          {item.artist}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() =>
                          router.push({ pathname: '/(tabs)/log', params: { itemId: item.id } })
                        }
                        style={[styles.logPill, { backgroundColor: theme.colors.accentSoft }]}
                      >
                        <IconPlus size={11} color={theme.colors.accent} />
                        <Text
                          style={{
                            fontFamily: theme.fonts.mono,
                            fontSize: 10.5,
                            fontWeight: '800',
                            color: theme.colors.accent,
                          }}
                        >
                          {t('home.reviewBtn')}
                        </Text>
                      </Pressable>
                    </View>
                  ))}
                </ScrollView>
              </View>
            )}

            {/* SHELF 3: Popular & New Releases (Letterboxd-style cover shelf) */}
            {popularShelf.length > 0 && (
              <View style={styles.shelfSection}>
                <View style={styles.shelfHeader}>
                  <Text
                    style={[
                      styles.sectionLabel,
                      { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                    ]}
                  >
                    {t('home.popularReleases')}
                  </Text>
                  <Pressable onPress={() => router.push('/(tabs)/discover')}>
                    <Text
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 10.5,
                        fontWeight: '800',
                        color: theme.colors.accent,
                      }}
                    >
                      {t('home.exploreLink')}
                    </Text>
                  </Pressable>
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.shelfRow}
                >
                  {popularShelf.map((item) => {
                    const queued = spinLaterItemIds.includes(item.id);
                    return (
                    <View
                      key={item.id}
                      style={[
                        styles.popularTile,
                        {
                          backgroundColor: theme.colors.surface,
                          borderColor: theme.colors.border,
                        },
                      ]}
                    >
                      <Pressable
                        onPress={() => void toggleSpinLater(item)}
                        hitSlop={8}
                        style={styles.dismissBtn}
                        accessibilityRole="button"
                        accessibilityLabel={
                          queued ? t('spinLater.removeA11y') : t('spinLater.addA11y')
                        }
                      >
                        <IconBookmark
                          size={14}
                          color={queued ? theme.colors.accent : theme.colors.muted}
                          filled={queued}
                        />
                      </Pressable>
                      <PhysicalMedia
                        format={resolveDefaultFormat(item.kind)}
                        coverSeed={item.coverSeed}
                        coverUrl={item.coverUrl}
                        size={86}
                        previewItem={item}
                      />
                      <Pressable
                        onPress={() =>
                          router.push({ pathname: '/item/[id]', params: { id: item.id } })
                        }
                        style={styles.popularMeta}
                      >
                        <Text
                          numberOfLines={1}
                          style={{ fontSize: 13, fontWeight: '800', color: theme.colors.text }}
                        >
                          {item.title}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={{ fontSize: 11.5, color: theme.colors.muted }}
                        >
                          {item.artist}
                        </Text>
                        {item.communityCount > 0 ? (
                          <View style={{ marginTop: 3 }}>
                            <HalfStarDisplay rating={item.communityAvg} size={11} />
                          </View>
                        ) : (
                          <Text
                            style={{
                              fontFamily: theme.fonts.mono,
                              fontSize: 10,
                              color: theme.colors.muted,
                              marginTop: 2,
                            }}
                          >
                            {item.year}
                          </Text>
                        )}
                      </Pressable>
                    </View>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            {/* SECTION 3: Feed Scope Tabs (Following / Friends / All) + Media Filter */}
            <View style={styles.feedControlsWrap}>
              <View style={styles.feedHeaderRow}>
                <Text
                  style={[
                    styles.sectionLabel,
                    { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                  ]}
                >
                  {t('home.linerNotes')}
                </Text>

                <View style={styles.filterRow}>
                  {(
                    [
                      { id: 'all', label: t('common.all') },
                      { id: 'album', label: t('common.albums') },
                      { id: 'song', label: t('common.songs') },
                    ] as const
                  ).map((tab) => {
                    const active = filterKind === tab.id;
                    return (
                      <Pressable
                        key={tab.id}
                        onPress={() => setFilterKind(tab.id)}
                        style={[
                          styles.filterChip,
                          {
                            backgroundColor: active ? theme.colors.accent : theme.colors.surface,
                            borderColor: active ? theme.colors.accent : theme.colors.border,
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={{
                            fontFamily: theme.fonts.mono,
                            fontSize: 10.5,
                            fontWeight: '700',
                            color: active ? theme.colors.accentText : theme.colors.muted,
                          }}
                        >
                          {tab.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View
                style={[
                  styles.scopeSegment,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                ]}
              >
                {(
                  [
                    { id: 'following', label: t('home.feedScopeFollowing') },
                    { id: 'friends', label: t('home.feedScopeFriends') },
                    { id: 'all', label: t('home.feedScopeAll') },
                  ] as const
                ).map((sc) => {
                  const active = feedScope === sc.id;
                  return (
                    <Pressable
                      key={sc.id}
                      onPress={() => setFeedScope(sc.id)}
                      style={[
                        styles.scopeBtn,
                        { backgroundColor: active ? theme.colors.accentSoft : 'transparent' },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={{
                          fontFamily: theme.fonts.mono,
                          fontSize: 11,
                          fontWeight: '800',
                          color: active ? theme.colors.accent : theme.colors.muted,
                        }}
                      >
                        {sc.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        }
        renderItem={({ item: review }) => {
          const catalogItem =
            catalogById[review.itemId] || resolveCatalogItem(catalog, itemIdAliases, review.itemId);
          if (!catalogItem) return null;
          return (
            <ReviewCard
              review={review}
              item={catalogItem}
              onPressItem={() =>
                router.push({ pathname: '/item/[id]', params: { id: catalogItem.id } })
              }
              onPressArtist={() =>
                router.push({
                  pathname: '/artist/[id]',
                  params: {
                    id: catalogItem.artistId || `name:${catalogItem.artist}`,
                    name: catalogItem.artist,
                  },
                })
              }
              onPressAuthor={() =>
                router.push({
                  pathname: '/user/[handle]',
                  params: { handle: review.authorHandle },
                })
              }
              onPressComments={() => setCommentReview(review)}
              onToggleLike={() => toggleLike(review.id)}
              onEditReview={
                review.isOwn
                  ? () =>
                      router.push({
                        pathname: '/(tabs)/log',
                        params: { editReviewId: review.id },
                      })
                  : undefined
              }
              onDeleteReview={review.isOwn ? () => void deleteReview(review.id) : undefined}
              onBlockAuthor={!review.isOwn ? () => blockUser(review.authorId) : undefined}
            />
          );
        }}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        ListEmptyComponent={
          hydrating || loadingScope ? (
            <View style={{ gap: 12 }}>
              {[0, 1, 2].map((idx) => (
                <View
                  key={idx}
                  style={{
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                    backgroundColor: theme.colors.surface,
                    padding: 15,
                    gap: 12,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 17,
                        backgroundColor: theme.colors.surfaceAlt,
                      }}
                    />
                    <View style={{ gap: 5, flex: 1 }}>
                      <View
                        style={{
                          width: '38%',
                          height: 11,
                          borderRadius: 5,
                          backgroundColor: theme.colors.surfaceAlt,
                        }}
                      />
                      <View
                        style={{
                          width: '22%',
                          height: 9,
                          borderRadius: 4,
                          backgroundColor: theme.colors.surfaceAlt,
                        }}
                      />
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                    <View
                      style={{
                        width: 68,
                        height: 68,
                        borderRadius: 8,
                        backgroundColor: theme.colors.surfaceAlt,
                      }}
                    />
                    <View style={{ flex: 1, gap: 7 }}>
                      <View
                        style={{
                          width: '72%',
                          height: 13,
                          borderRadius: 6,
                          backgroundColor: theme.colors.surfaceAlt,
                        }}
                      />
                      <View
                        style={{
                          width: '48%',
                          height: 10,
                          borderRadius: 5,
                          backgroundColor: theme.colors.surfaceAlt,
                        }}
                      />
                      <View
                        style={{
                          width: '90%',
                          height: 10,
                          borderRadius: 5,
                          backgroundColor: theme.colors.surfaceAlt,
                        }}
                      />
                    </View>
                  </View>
                </View>
              ))}
            </View>
          ) : feedScope !== 'all' ? (
            <View
              style={[
                styles.emptyBox,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
              ]}
            >
              <Text style={{ fontSize: 15, fontWeight: '800', color: theme.colors.text, textAlign: 'center' }}>
                {t('home.emptyCircleTitle')}
              </Text>
              <Text style={{ fontSize: 13, color: theme.colors.muted, textAlign: 'center' }}>
                {t('home.emptyCircleBody')}
              </Text>
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/(tabs)/discover', params: { tab: 'people' } })
                }
                style={[styles.emptyCta, { backgroundColor: theme.colors.accent }]}
              >
                <Text
                  style={{
                    fontFamily: theme.fonts.mono,
                    fontSize: 11.5,
                    fontWeight: '800',
                    color: theme.colors.accentText,
                  }}
                >
                  {t('home.findFriendsCta')}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View
              style={[
                styles.emptyBox,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
              ]}
            >
              <Text style={{ fontSize: 15, fontWeight: '800', color: theme.colors.text }}>
                {t('home.emptyTitle')}
              </Text>
              <Text style={{ fontSize: 13, color: theme.colors.muted, textAlign: 'center' }}>
                {t('home.emptyBody')}
              </Text>
              <Pressable
                onPress={() => router.push('/(tabs)/log')}
                style={[styles.emptyCta, { backgroundColor: theme.colors.accent }]}
              >
                <Text
                  style={{
                    fontFamily: theme.fonts.mono,
                    fontSize: 11.5,
                    fontWeight: '800',
                    color: theme.colors.accentText,
                  }}
                >
                  {t('home.emptyCta')}
                </Text>
              </Pressable>
            </View>
          )
        }
      />

      <CommentsModal review={commentReview} onClose={() => setCommentReview(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  listContent: {
    padding: 14,
  },
  listHeader: {
    gap: 18,
    marginBottom: 14,
  },
  alertCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  retryBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  retryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
  },
  shelfSection: {
    gap: 10,
  },
  shelfHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.9,
    flexShrink: 1,
  },
  shelfRow: {
    gap: 10,
    paddingRight: 4,
  },
  suggestCard: {
    width: 162,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    alignItems: 'center',
    gap: 8,
    position: 'relative',
  },
  dismissBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    zIndex: 10,
  },
  suggestMeta: {
    width: '100%',
    alignItems: 'center',
    gap: 2,
  },
  logPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginTop: 5,
  },
  popularTile: {
    width: 152,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    alignItems: 'center',
    gap: 8,
    position: 'relative',
  },
  popularMeta: {
    width: '100%',
    gap: 1,
  },
  feedControlsWrap: {
    gap: 10,
  },
  feedHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'nowrap',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 5,
    flexWrap: 'nowrap',
    flexShrink: 0,
  },
  filterChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  scopeSegment: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  scopeBtn: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    padding: 24,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    gap: 10,
  },
  emptyCta: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 2,
  },
  desktopScroll: {
    paddingTop: 24,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  desktopContainer: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 24,
  },
  desktopMainCol: {
    flex: 1,
    minWidth: 0,
    gap: 20,
  },
  desktopRail: {
    width: 320,
    flexShrink: 0,
    gap: 16,
  },
  desktopShelfGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  desktopShelfTile: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    borderRadius: 16,
    padding: 13,
    alignItems: 'center',
    gap: 8,
    position: 'relative',
  },
  desktopFeedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  railCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 15,
    gap: 10,
  },
  railRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 8,
  },
});
