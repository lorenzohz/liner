import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import {
  IconBookmark,
  IconCheck,
  IconChevronLeft,
  IconList,
  IconPause,
  IconPlay,
  IconPlus,
} from '@/components/icons/LinerIcons';
import { HoloAvatarDisc } from '@/components/media/HoloAvatarDisc';
import { LinerHeader } from '@/components/layout/LinerHeader';
import { PhysicalMedia } from '@/components/media/PhysicalMedia';
import { CommentsModal } from '@/components/review/CommentsModal';
import { HalfStarDisplay } from '@/components/review/HalfStarRating';
import { RatingHistogram } from '@/components/review/RatingHistogram';
import { ReviewCard } from '@/components/review/ReviewCard';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { useTranslation } from '@/i18n/useTranslation';
import { useAudioPreview } from '@/services/audio/AudioPreviewProvider';
import {
  fetchCatalogHistogramRemote,
  fetchItemDetailRemote,
  isUuid,
} from '@/services/linerRepository';
import {
  fetchOpenAlbumDetails,
  fetchOpenItemByExternalId,
  isMatchingAlbumCandidate,
  parseExpectedTrackCount,
  searchOpenMusicCatalog,
} from '@/services/music/openCatalogSearch';
import {
  fetchSpotifyAlbumTracks,
  getSpotifyClientId,
  SPOTIFY_DISCOVERY,
} from '@/services/music/spotifyProvider';
import { getValidSpotifyAccessToken } from '@/services/music/spotifyTokenStore';
import { resolveCatalogItem, useLinerStore } from '@/store/useLinerStore';
import { useLinerTheme } from '@/theme/ThemeProvider';
import type { Review } from '@/types/liner';

export default function ItemDetailScreen() {
  const theme = useLinerTheme();
  const { t, formatNumber } = useTranslation();
  const { isDesktop } = useResponsiveLayout();
  const { id } = useLocalSearchParams<{ id: string }>();
  const rawId = decodeURIComponent(String(id || ''));

  const [commentReview, setCommentReview] = useState<Review | null>(null);
  const [showColPicker, setShowColPicker] = useState(false);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [remoteReviews, setRemoteReviews] = useState<Review[]>([]);
  const [liveHistogram, setLiveHistogram] = useState<number[] | null>(null);

  const authMode = useLinerStore((s) => s.authMode);
  const authUserId = useLinerStore((s) => s.authUserId);
  const catalog = useLinerStore((s) => s.catalog);
  const itemIdAliases = useLinerStore((s) => s.itemIdAliases);
  const reviews = useLinerStore((s) => s.reviews);
  const profile = useLinerStore((s) => s.profile);
  const settings = useLinerStore((s) => s.settings);
  const collections = useLinerStore((s) => s.collections);
  const followingIds = useLinerStore((s) => s.followingIds);
  const spinLaterItemIds = useLinerStore((s) => s.spinLaterItemIds);
  const resolveDefaultFormat = useLinerStore((s) => s.resolveDefaultFormat);
  const upsertCatalogItems = useLinerStore((s) => s.upsertCatalogItems);
  const togglePinInTopFour = useLinerStore((s) => s.togglePinInTopFour);
  const toggleSpinLater = useLinerStore((s) => s.toggleSpinLater);
  const addItemToCollection = useLinerStore((s) => s.addItemToCollection);
  const removeItemFromCollection = useLinerStore((s) => s.removeItemFromCollection);
  const toggleLike = useLinerStore((s) => s.toggleLike);
  const deleteReview = useLinerStore((s) => s.deleteReview);
  const blockUser = useLinerStore((s) => s.blockUser);
  const audio = useAudioPreview();

  const currentUserId = authUserId || profile.id;
  const item = useMemo(
    () => resolveCatalogItem(catalog, itemIdAliases, rawId),
    [catalog, itemIdAliases, rawId]
  );

  const hasLocalItem = Boolean(item);
  const currentItemId = item?.id;

  // Hydrate missing deep-linked items + fresh DB reviews & RPC histogram
  useEffect(() => {
    if (!rawId) return;
    let cancelled = false;

    void (async () => {
      if (!hasLocalItem && !cancelled) {
        setLoadingRemote(true);
      }
      try {
        const lookupId = currentItemId || itemIdAliases[rawId] || rawId;
        if (authMode === 'authenticated') {
          const detail = await fetchItemDetailRemote(lookupId, currentUserId);
          if (cancelled) return;
          if (detail.item) {
            upsertCatalogItems([detail.item]);
            setLiveHistogram(detail.item.ratingHistogram);
            setRemoteReviews(detail.reviews);
            return;
          }
        }

        if (!hasLocalItem) {
          const openItem = await fetchOpenItemByExternalId(rawId);
          if (!cancelled && openItem) {
            upsertCatalogItems([openItem]);
          }
        } else if (authMode === 'authenticated' && isUuid(currentItemId)) {
          const hist = await fetchCatalogHistogramRemote(currentItemId as string);
          if (!cancelled) setLiveHistogram(hist);
        }
      } finally {
        if (!cancelled) setLoadingRemote(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [rawId, hasLocalItem, currentItemId, authMode, currentUserId, itemIdAliases, upsertCatalogItems]);

  // Tracklist & 30s preview hydration (also repairs stale 1-track partial caches when durationLabel indicates more tracks!)
  useEffect(() => {
    if (!item || item.kind !== 'album') {
      return;
    }
    const expectedCount = parseExpectedTrackCount(item.durationLabel);
    const currentCount = Math.max(item.tracks?.length ?? 0, item.trackPreviews?.length ?? 0);
    const alreadyComplete =
      currentCount > 0 && (expectedCount <= 1 || currentCount >= expectedCount);
    if (alreadyComplete) {
      return;
    }

    let cancelled = false;
    void (async () => {
      // 1. If this is a Spotify album and we have a Spotify token, pull tracks straight from Spotify
      if (item.provider === 'spotify' && item.externalId) {
        const clientId = getSpotifyClientId();
        if (clientId) {
          const token = await getValidSpotifyAccessToken(clientId, SPOTIFY_DISCOVERY).catch(
            () => null
          );
          if (token && !cancelled) {
            const spDetails = await fetchSpotifyAlbumTracks(token, item.externalId).catch(() => ({
              tracks: [],
              trackPreviews: [],
              leadPreviewUrl: undefined,
            }));
            if (!cancelled && spDetails.tracks.length > currentCount) {
              upsertCatalogItems([
                {
                  ...item,
                  tracks: spDetails.tracks,
                  trackPreviews: spDetails.trackPreviews,
                  previewUrl: item.previewUrl || spDetails.leadPreviewUrl,
                },
              ]);
              return;
            }
          }
        }
      }

      // 2. Try Apple Music BR/US lookup (strictly verifying album title matches!) + MusicBrainz fallback
      let appleExternalId =
        item.provider === 'apple_music' && item.externalId ? item.externalId : '';

      if (!appleExternalId) {
        const matches = await searchOpenMusicCatalog(`${item.title} ${item.artist}`).catch(
          () => []
        );
        const albumMatch = matches.find(
          (m) =>
            m.kind === 'album' &&
            Boolean(m.externalId) &&
            isMatchingAlbumCandidate(m.title, m.artist, item.title, item.artist)
        );
        appleExternalId = albumMatch?.externalId || '';
      }

      if (cancelled) return;
      const details = await fetchOpenAlbumDetails(appleExternalId, {
        title: item.title,
        artist: item.artist,
        expectedTrackCount: expectedCount,
      });
      if (!cancelled && details.tracks.length > currentCount) {
        upsertCatalogItems([
          {
            ...item,
            tracks: details.tracks,
            trackPreviews: details.trackPreviews,
            previewUrl: item.previewUrl || details.leadPreviewUrl,
          },
        ]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [item, upsertCatalogItems]);

  const itemReviews = useMemo(() => {
    const targetId = item?.id || rawId;
    const map = new Map<string, Review>();
    for (const r of remoteReviews) {
      map.set(r.id, r);
    }
    for (const r of reviews) {
      const resolvedRevItemId = itemIdAliases[r.itemId] || r.itemId;
      if (r.itemId === targetId || r.itemId === rawId || resolvedRevItemId === targetId) {
        map.set(r.id, r);
      }
    }
    return Array.from(map.values())
      .filter((r) => {
        if (settings.blockedUserIds.includes(r.authorId)) return false;
        if (settings.mutedKeywords.length > 0) {
          const hay = r.body.toLowerCase();
          if (settings.mutedKeywords.some((kw) => hay.includes(kw))) return false;
        }
        return true;
      })
      .sort(
        (a, b) => new Date(b.createdAtIso).getTime() - new Date(a.createdAtIso).getTime()
      );
  }, [
    reviews,
    remoteReviews,
    item?.id,
    rawId,
    itemIdAliases,
    settings.blockedUserIds,
    settings.mutedKeywords,
  ]);

  if (!item) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.bg }]}>
        <View style={styles.missing}>
          {loadingRemote ? (
            <View style={{ alignItems: 'center', gap: 10 }}>
              <ActivityIndicator size="small" color={theme.colors.accent} />
              <Text style={{ color: theme.colors.muted, fontSize: 13 }}>
                {t('item.loading')}
              </Text>
            </View>
          ) : (
            <>
              <Text style={{ color: theme.colors.text, fontSize: 15, fontWeight: '700' }}>
                {t('item.notFound')}
              </Text>
              <Pressable onPress={() => router.back()} style={{ marginTop: 12 }}>
                <Text style={{ color: theme.colors.accent, fontWeight: '800' }}>
                  {t('common.goBack')}
                </Text>
              </Pressable>
            </>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const fmt = resolveDefaultFormat(item.kind);
  const isPinned =
    profile.topFourItemIds.includes(item.id) || profile.topFourItemIds.includes(rawId);
  const isSpinLater =
    spinLaterItemIds.includes(item.id) || spinLaterItemIds.includes(rawId);

  // Friends (followed accounts) who rated this release (deduped by author, latest first)
  const friendRatings: Review[] = [];
  const seenFriends = new Set<string>();
  for (const rev of itemReviews) {
    if (
      rev.rating !== null &&
      rev.authorId !== currentUserId &&
      followingIds.includes(rev.authorId) &&
      !seenFriends.has(rev.authorId)
    ) {
      seenFriends.add(rev.authorId);
      friendRatings.push(rev);
    }
  }
  const displayTracks =
    item.trackPreviews && item.trackPreviews.length > 0
      ? item.trackPreviews
      : (item.tracks ?? []).map((title, idx) => ({ id: `t-${idx}`, title }));
  const histogramBuckets = liveHistogram ?? item.ratingHistogram;
  const hasMiniDeck = Boolean(audio.activeTrack || audio.notice);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      {isDesktop && <LinerHeader />}
      <View
        style={[
          styles.header,
          { backgroundColor: theme.colors.bgElevated, borderBottomColor: theme.colors.border },
          isDesktop && { maxWidth: 1120, width: '100%', alignSelf: 'center', paddingHorizontal: 24 },
        ]}
      >
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.backRow}>
          <IconChevronLeft size={20} color={theme.colors.accent} />
          <Text style={{ fontSize: 13.5, fontWeight: '700', color: theme.colors.accent }}>
            {t('common.back')}
          </Text>
        </Pressable>

        <Text
          style={{
            fontFamily: theme.fonts.mono,
            fontSize: 11,
            fontWeight: '800',
            color: theme.colors.muted,
          }}
        >
          {item.kind === 'album' ? t('item.albumHeader') : t('item.trackHeader')}
        </Text>

        <Pressable
          onPress={() => togglePinInTopFour(item.id)}
          style={[
            styles.pinBtn,
            {
              backgroundColor: isPinned ? theme.colors.accentSoft : theme.colors.surface,
              borderColor: isPinned ? theme.colors.accent : theme.colors.border,
            },
          ]}
        >
          <Text
            style={{
              fontFamily: theme.fonts.mono,
              fontSize: 10.5,
              fontWeight: '800',
              color: isPinned ? theme.colors.accent : theme.colors.muted,
            }}
          >
            {isPinned ? t('item.topFourPinned') : t('item.topFourAdd')}
          </Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: hasMiniDeck ? 156 : 96 },
          isDesktop && {
            maxWidth: 1120,
            width: '100%',
            alignSelf: 'center',
            paddingHorizontal: 24,
            paddingTop: 22,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero Sleeve Card */}
        <View
          style={[
            styles.heroCard,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          ]}
        >
          <View style={styles.heroMediaRow}>
            <PhysicalMedia
              format={fmt}
              coverSeed={item.coverSeed}
              coverUrl={item.coverUrl}
              size={102}
              previewItem={item}
            />
            <View style={{ flex: 1, gap: 4 }}>
              <Text
                style={{
                  fontSize: 20,
                  fontWeight: '900',
                  color: theme.colors.text,
                  letterSpacing: -0.3,
                }}
              >
                {item.title}
              </Text>
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: '/artist/[id]',
                    params: { id: item.artistId || `name:${item.artist}`, name: item.artist },
                  })
                }
                hitSlop={4}
              >
                <Text style={{ fontSize: 14.5, fontWeight: '700', color: theme.colors.accent }}>
                  {item.artist} →
                </Text>
              </Pressable>
              <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11, color: theme.colors.muted }}>
                {item.year} · {item.genre}
              </Text>
              <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11, color: theme.colors.muted }}>
                {item.durationLabel} · {t('item.tapDiscPreview')}
              </Text>
            </View>
          </View>

          {/* Community Score & Distribution */}
          <View
            style={[
              styles.communityBox,
              { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
            ]}
          >
            <View style={styles.communityTop}>
              <View>
                <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10, color: theme.colors.muted }}>
                  {t('item.communityAverage')}
                </Text>
                <View style={{ marginTop: 3 }}>
                  <HalfStarDisplay
                    rating={item.communityCount > 0 ? item.communityAvg : null}
                    size={17}
                  />
                </View>
              </View>
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 11,
                  fontWeight: '700',
                  color: theme.colors.muted,
                }}
              >
                {t('item.ratingsCount', { count: formatNumber(item.communityCount) })}
              </Text>
            </View>

            <RatingHistogram buckets={histogramBuckets} label={t('item.publicScoreCurve')} />
          </View>

          {/* Primary CTAs */}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={() => router.push({ pathname: '/(tabs)/log', params: { itemId: item.id } })}
              style={[styles.ctaBtn, { backgroundColor: theme.colors.accent, flex: 1 }]}
            >
              <IconPlus size={14} color={theme.colors.accentText} />
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 11.5,
                  fontWeight: '900',
                  color: theme.colors.accentText,
                  letterSpacing: 0.5,
                  flexShrink: 1,
                }}
              >
                {t('item.logLinerNote')}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void toggleSpinLater(item)}
              accessibilityRole="button"
              accessibilityLabel={
                isSpinLater ? t('spinLater.removeA11y') : t('spinLater.addA11y')
              }
              style={[
                styles.ctaBtn,
                {
                  backgroundColor: isSpinLater ? theme.colors.accentSoft : theme.colors.surfaceAlt,
                  borderWidth: 1,
                  borderColor: isSpinLater ? theme.colors.accent : theme.colors.border,
                  paddingHorizontal: 12,
                },
              ]}
            >
              <IconBookmark
                size={15}
                color={isSpinLater ? theme.colors.accent : theme.colors.text}
                filled={isSpinLater}
              />
            </Pressable>
            <Pressable
              onPress={() => setShowColPicker((prev) => !prev)}
              style={[
                styles.ctaBtn,
                {
                  backgroundColor: theme.colors.surfaceAlt,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  paddingHorizontal: 14,
                },
              ]}
            >
              <IconList size={14} color={theme.colors.text} />
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 11.5,
                  fontWeight: '800',
                  color: theme.colors.text,
                }}
              >
                {t('item.listsBtn')}
              </Text>
            </Pressable>
          </View>

          {showColPicker && (
            <View style={{ gap: 6 }}>
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 10,
                  fontWeight: '800',
                  color: theme.colors.muted,
                }}
              >
                {t('item.collectionsPickerLabel')}
              </Text>
              {collections.length === 0 ? (
                <Text style={{ fontSize: 12.5, color: theme.colors.muted }}>
                  {t('item.noCollectionsHint')}
                </Text>
              ) : (
                collections.map((col) => {
                  const added = col.itemIds.includes(item.id);
                  return (
                    <Pressable
                      key={col.id}
                      onPress={() =>
                        added
                          ? void removeItemFromCollection(col.id, item.id)
                          : void addItemToCollection(col.id, item.id)
                      }
                      style={[
                        styles.colPickRow,
                        {
                          backgroundColor: theme.colors.surfaceAlt,
                          borderColor: added ? theme.colors.accent : theme.colors.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 13, fontWeight: '700', color: theme.colors.text, flex: 1 }}>
                        {col.title}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        {added && <IconCheck size={13} color={theme.colors.accent} />}
                        <Text
                          style={{
                            fontFamily: theme.fonts.mono,
                            fontSize: 11,
                            fontWeight: '800',
                            color: added ? theme.colors.accent : theme.colors.muted,
                          }}
                        >
                          {added ? t('item.saved') : t('item.add')}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })
              )}
            </View>
          )}
        </View>

        {/* Friends Who Rated This Strip */}
        {friendRatings.length > 0 && (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <Text
              style={{
                fontFamily: theme.fonts.mono,
                fontSize: 10.5,
                fontWeight: '800',
                letterSpacing: 1.1,
                color: theme.colors.muted,
              }}
            >
              {t('item.friendsRatings')}
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 10, paddingTop: 2 }}
            >
              {friendRatings.map((fr) => (
                <Pressable
                  key={fr.authorId}
                  onPress={() =>
                    router.push({
                      pathname: '/user/[handle]',
                      params: { handle: fr.authorHandle },
                    })
                  }
                  style={[
                    styles.friendChip,
                    {
                      backgroundColor: theme.colors.surfaceAlt,
                      borderColor: theme.colors.border,
                    },
                  ]}
                >
                  <HoloAvatarDisc
                    initial={fr.authorInitial || fr.authorHandle}
                    size={30}
                    ringColor={theme.colors.accent}
                    avatarUrl={fr.authorAvatarUrl}
                    borderId={fr.authorAvatarBorderId}
                  />
                  <View>
                    <Text
                      numberOfLines={1}
                      style={{
                        fontSize: 11.5,
                        fontWeight: '800',
                        color: theme.colors.text,
                        maxWidth: 96,
                      }}
                    >
                      @{fr.authorHandle}
                    </Text>
                    <Text
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 11,
                        fontWeight: '900',
                        color: '#FBBF24',
                      }}
                    >
                      {(fr.rating ?? 0).toFixed(1)} ★
                    </Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Tracklist with Direct 30s Audio Preview Buttons */}
        {displayTracks.length > 0 && (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <Text
              style={{
                fontFamily: theme.fonts.mono,
                fontSize: 10.5,
                fontWeight: '800',
                color: theme.colors.muted,
              }}
            >
              {t('item.tracklist')}
            </Text>
            {displayTracks.map((tr, idx) => {
              const trackKey = `${item.id}:${tr.id || 't'}:${idx}`;
              const isPlayingTrack = audio.activeTrack?.key === trackKey && audio.isPlaying;
              const previewUrl = 'previewUrl' in tr ? tr.previewUrl : undefined;
              const duration = 'durationLabel' in tr ? tr.durationLabel : undefined;

              return (
                <View
                  key={trackKey}
                  style={[styles.trackRow, { borderBottomColor: theme.colors.border }]}
                >
                  {previewUrl ? (
                    <Pressable
                      onPress={() =>
                        audio.toggleCustomPreview({
                          key: trackKey,
                          itemId: item.id,
                          title: tr.title,
                          artist: item.artist,
                          coverSeed: item.coverSeed,
                          coverUrl: item.coverUrl,
                          previewUrl,
                        })
                      }
                      style={[
                        styles.trackPlayBtn,
                        {
                          backgroundColor: isPlayingTrack
                            ? theme.colors.accent
                            : theme.colors.surfaceAlt,
                        },
                      ]}
                      accessibilityLabel={
                        isPlayingTrack
                          ? t('audio.pauseItemA11y', { title: tr.title })
                          : t('audio.previewItemA11y', { title: tr.title })
                      }
                    >
                      {isPlayingTrack ? (
                        <IconPause size={10} color="#FFFFFF" />
                      ) : (
                        <IconPlay size={10} color={theme.colors.text} />
                      )}
                    </Pressable>
                  ) : null}

                  <Text
                    numberOfLines={1}
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 12,
                      color: isPlayingTrack ? theme.colors.accent : theme.colors.text,
                      flex: 1,
                    }}
                  >
                    {tr.title}
                  </Text>

                  {duration ? (
                    <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10.5, color: theme.colors.muted }}>
                      {duration}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </View>
        )}

        {/* Community Liner Notes */}
        <Text
          style={{
            fontFamily: theme.fonts.mono,
            fontSize: 10.5,
            fontWeight: '800',
            color: theme.colors.muted,
          }}
        >
          {t('item.communityNotes', { count: itemReviews.length })}
        </Text>

        {itemReviews.length > 0 ? (
          itemReviews.map((rev) => (
            <ReviewCard
              key={rev.id}
              review={rev}
              item={item}
              onPressArtist={() =>
                router.push({
                  pathname: '/artist/[id]',
                  params: { id: item.artistId || `name:${item.artist}`, name: item.artist },
                })
              }
              onPressAuthor={() =>
                router.push({ pathname: '/user/[handle]', params: { handle: rev.authorHandle } })
              }
              onPressComments={() => setCommentReview(rev)}
              onToggleLike={() => toggleLike(rev.id)}
              onEditReview={
                rev.isOwn
                  ? () =>
                      router.push({
                        pathname: '/(tabs)/log',
                        params: { editReviewId: rev.id },
                      })
                  : undefined
              }
              onDeleteReview={rev.isOwn ? () => void deleteReview(rev.id) : undefined}
              onBlockAuthor={!rev.isOwn ? () => blockUser(rev.authorId) : undefined}
            />
          ))
        ) : (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <Text style={{ fontSize: 13, color: theme.colors.muted }}>
              {t('item.beFirst', { title: item.title })}
            </Text>
          </View>
        )}
      </ScrollView>

      <CommentsModal review={commentReview} onClose={() => setCommentReview(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  header: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 2, minWidth: 60 },
  pinBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  scrollContent: {
    padding: 14,
    gap: 14,
  },
  heroCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    gap: 14,
  },
  heroMediaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  communityBox: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 12,
  },
  communityTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  ctaBtn: {
    paddingVertical: 13,
    paddingHorizontal: 10,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  colPickRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    gap: 8,
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 8,
  },
  trackRow: {
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  trackPlayBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  friendChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
  },
});
