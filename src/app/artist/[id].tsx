import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { IconChevronLeft, IconPause, IconPlay } from '@/components/icons/LinerIcons';
import { LinerHeader } from '@/components/layout/LinerHeader';
import { PhysicalMedia } from '@/components/media/PhysicalMedia';
import { ProceduralCover } from '@/components/media/ProceduralCover';
import { CommentsModal } from '@/components/review/CommentsModal';
import { HalfStarDisplay } from '@/components/review/HalfStarRating';
import { ReviewCard } from '@/components/review/ReviewCard';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { useTranslation } from '@/i18n/useTranslation';
import { useAudioPreview } from '@/services/audio/AudioPreviewProvider';
import { dedupeCatalogItems } from '@/services/music/catalogDedupe';
import { deterministicSeed, fetchArtistDetail } from '@/services/music/openCatalogSearch';
import { resolveCatalogItem, useLinerStore } from '@/store/useLinerStore';
import { useLinerTheme } from '@/theme/ThemeProvider';
import type { ArtistDetail, Review } from '@/types/liner';

/**
 * Dedicated Artist Page — full discography (Albums & Top Songs with 30s audio previews)
 * plus all LINER community reviews mentioning this artist.
 */
export default function ArtistDetailScreen() {
  const theme = useLinerTheme();
  const { t } = useTranslation();
  const { isDesktop } = useResponsiveLayout();
  const params = useLocalSearchParams<{ id: string; name?: string }>();
  const artistId = decodeURIComponent(String(params.id || ''));
  const artistNameParam = params.name ? decodeURIComponent(String(params.name)) : undefined;
  const extractedName = artistId.startsWith('name:') ? artistId.slice(5) : undefined;
  const resolvedNameParam = artistNameParam || extractedName;

  const [detail, setDetail] = useState<ArtistDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [showAllSongs, setShowAllSongs] = useState(false);
  const [commentReview, setCommentReview] = useState<Review | null>(null);

  const catalog = useLinerStore((s) => s.catalog);
  const itemIdAliases = useLinerStore((s) => s.itemIdAliases);
  const reviews = useLinerStore((s) => s.reviews);
  const profile = useLinerStore((s) => s.profile);
  const settings = useLinerStore((s) => s.settings);
  const upsertCatalogItems = useLinerStore((s) => s.upsertCatalogItems);
  const resolveDefaultFormat = useLinerStore((s) => s.resolveDefaultFormat);
  const toggleFavoriteArtist = useLinerStore((s) => s.toggleFavoriteArtist);
  const toggleLike = useLinerStore((s) => s.toggleLike);
  const deleteReview = useLinerStore((s) => s.deleteReview);
  const blockUser = useLinerStore((s) => s.blockUser);
  const audio = useAudioPreview();

  const localArtistItems = useMemo(() => {
    const targetName = (resolvedNameParam || '').toLowerCase();
    return catalog.filter(
      (c) =>
        (artistId && c.artistId === artistId) ||
        (targetName && c.artist.toLowerCase().includes(targetName))
    );
  }, [catalog, artistId, resolvedNameParam]);

  useEffect(() => {
    let cancelled = false;
    void fetchArtistDetail(artistId, resolvedNameParam)
      .then((res) => {
        if (cancelled) return;
        if (res) {
          setDetail(res);
          const allItems = [...res.albums, ...res.topSongs];
          if (allItems.length > 0) upsertCatalogItems(allItems);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [artistId, resolvedNameParam, upsertCatalogItems]);

  const artistName =
    detail?.name || resolvedNameParam || localArtistItems[0]?.artist || t('artist.header');
  const artistGenre = detail?.genre || localArtistItems[0]?.genre || 'Music';
  const heroCoverUrl = detail?.coverUrl || localArtistItems[0]?.coverUrl;
  const heroSeed = detail?.coverSeed || deterministicSeed(artistName);
  const canonicalArtistId = detail?.id || artistId || `name:${artistName}`;
  const isFeaturedArtist = (profile.favoriteArtists ?? []).some(
    (a) =>
      a.id.toLowerCase() === canonicalArtistId.toLowerCase() ||
      a.name.toLowerCase() === artistName.toLowerCase()
  );

  const albums = useMemo(() => {
    const localAlbums = localArtistItems.filter((i) => i.kind === 'album');
    return dedupeCatalogItems([...localAlbums, ...(detail?.albums ?? [])]).items;
  }, [localArtistItems, detail?.albums]);

  const topSongs = useMemo(() => {
    const localSongs = localArtistItems.filter((i) => i.kind === 'song');
    return dedupeCatalogItems([...localSongs, ...(detail?.topSongs ?? [])]).items;
  }, [localArtistItems, detail?.topSongs]);

  const artistReviews = useMemo(() => {
    const lowerName = artistName.toLowerCase();
    return reviews.filter((r) => {
      if (settings.blockedUserIds.includes(r.authorId)) return false;
      const item = resolveCatalogItem(catalog, itemIdAliases, r.itemId);
      if (!item) return false;
      return (
        (artistId && item.artistId === artistId) ||
        item.artist.toLowerCase().includes(lowerName)
      );
    });
  }, [reviews, catalog, itemIdAliases, artistId, artistName, settings.blockedUserIds]);

  const communityAverage = useMemo(() => {
    const rated = [...albums, ...topSongs].filter((i) => i.communityCount > 0);
    if (rated.length === 0) return null;
    const sum = rated.reduce((acc, i) => acc + i.communityAvg, 0);
    return sum / rated.length;
  }, [albums, topSongs]);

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
          numberOfLines={1}
          style={{
            fontFamily: theme.fonts.mono,
            fontSize: 11.5,
            fontWeight: '800',
            color: theme.colors.muted,
            flex: 1,
            textAlign: 'center',
          }}
        >
          {t('artist.header')}
        </Text>
        <Pressable
          onPress={() =>
            void toggleFavoriteArtist({
              id: canonicalArtistId,
              name: artistName,
              genre: artistGenre,
              coverUrl: heroCoverUrl,
              coverSeed: heroSeed,
            })
          }
          style={{
            paddingHorizontal: 10,
            paddingVertical: 5,
            borderRadius: 999,
            borderWidth: 1,
            backgroundColor: isFeaturedArtist ? theme.colors.accentSoft : theme.colors.surface,
            borderColor: isFeaturedArtist ? theme.colors.accent : theme.colors.border,
          }}
        >
          <Text
            style={{
              fontFamily: theme.fonts.mono,
              fontSize: 10.5,
              fontWeight: '800',
              color: isFeaturedArtist ? theme.colors.accent : theme.colors.muted,
            }}
          >
            {isFeaturedArtist ? t('artist.featuredOnProfile') : t('artist.featureOnProfile')}
          </Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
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
        {/* Artist Hero Card */}
        <View
          style={[
            styles.heroCard,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          ]}
        >
          <ProceduralCover seed={heroSeed} coverUrl={heroCoverUrl} size={86} borderRadius={43} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text
              style={{
                fontSize: 22,
                fontWeight: '900',
                color: theme.colors.text,
                letterSpacing: -0.3,
              }}
            >
              {artistName}
            </Text>
            <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11, color: theme.colors.muted }}>
              {artistGenre} · {t('artist.metaStats', { albums: albums.length, tracks: topSongs.length })}
            </Text>
            {communityAverage !== null && (
              <View style={{ marginTop: 4 }}>
                <HalfStarDisplay rating={communityAverage} size={14} />
              </View>
            )}
          </View>
        </View>

        {loading && albums.length === 0 && topSongs.length === 0 ? (
          <View style={styles.loaderBox}>
            <ActivityIndicator size="small" color={theme.colors.accent} />
            <Text style={{ fontSize: 13, color: theme.colors.muted }}>
              {t('artist.loadingDiscography')}
            </Text>
          </View>
        ) : null}

        {/* Top Songs with 1-tap 30s Audio Snippet */}
        {topSongs.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionLabel, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
              {t('artist.topTracksPreview')}
            </Text>
            <View
              style={[
                styles.songsCard,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
              ]}
            >
              {(showAllSongs ? topSongs : topSongs.slice(0, 6)).map((song, idx, arr) => {
                const isPlaying = audio.activeTrack?.key === song.id && audio.isPlaying;
                const isLoading = audio.loadingKey === song.id;
                return (
                  <View
                    key={song.id}
                    style={[
                      styles.songRow,
                      idx < arr.length - 1 && {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: theme.colors.border,
                      },
                    ]}
                  >
                    <Pressable
                      onPress={() => void audio.toggleItemPreview(song)}
                      style={[
                        styles.playCircle,
                        {
                          backgroundColor: isPlaying
                            ? theme.colors.accent
                            : theme.colors.surfaceAlt,
                        },
                      ]}
                      accessibilityLabel={t('audio.previewItemA11y', { title: song.title })}
                    >
                      {isLoading ? (
                        <ActivityIndicator size={11} color={theme.colors.accent} />
                      ) : isPlaying ? (
                        <IconPause size={12} color="#FFFFFF" />
                      ) : (
                        <IconPlay size={12} color={theme.colors.text} />
                      )}
                    </Pressable>

                    <Pressable
                      onPress={() => router.push({ pathname: '/item/[id]', params: { id: song.id } })}
                      style={{ flex: 1 }}
                    >
                      <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '700', color: theme.colors.text }}>
                        {song.title}
                      </Text>
                      <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10.5, color: theme.colors.muted }}>
                        {song.year} · {song.durationLabel}
                      </Text>
                    </Pressable>

                    {song.communityCount > 0 ? (
                      <HalfStarDisplay rating={song.communityAvg} size={12} />
                    ) : (
                      <Pressable
                        onPress={() =>
                          router.push({ pathname: '/(tabs)/log', params: { itemId: song.id } })
                        }
                        style={[styles.rateChip, { borderColor: theme.colors.border }]}
                      >
                        <Text
                          style={{
                            fontFamily: theme.fonts.mono,
                            fontSize: 10,
                            fontWeight: '700',
                            color: theme.colors.accent,
                          }}
                        >
                          {t('artist.rate')}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                );
              })}
              {topSongs.length > 6 && (
                <Pressable
                  onPress={() => setShowAllSongs((prev) => !prev)}
                  style={{
                    paddingVertical: 10,
                    alignItems: 'center',
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: theme.colors.border,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 11,
                      fontWeight: '800',
                      color: theme.colors.accent,
                    }}
                  >
                    {showAllSongs
                      ? t('artist.showLess')
                      : t('artist.showAllTracks', { count: topSongs.length })}
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
        )}

        {/* Albums Discography Grid */}
        {albums.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionLabel, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
              {t('artist.discography')}
            </Text>
            <View style={styles.grid}>
              {albums.map((alb) => (
                <View
                  key={alb.id}
                  style={[
                    styles.albumTile,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                  ]}
                >
                  <PhysicalMedia
                    format={resolveDefaultFormat('album')}
                    coverSeed={alb.coverSeed}
                    coverUrl={alb.coverUrl}
                    size={84}
                    previewItem={alb}
                  />
                  <Pressable
                    onPress={() => router.push({ pathname: '/item/[id]', params: { id: alb.id } })}
                    style={styles.albumTextWrap}
                  >
                    <Text
                      numberOfLines={1}
                      style={{
                        fontSize: 13.5,
                        fontWeight: '800',
                        color: theme.colors.text,
                        textAlign: 'center',
                      }}
                    >
                      {alb.title}
                    </Text>
                    <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10.5, color: theme.colors.muted }}>
                      {alb.year}
                      {alb.communityCount > 0 ? ` · ${alb.communityAvg.toFixed(1)}★` : ''}
                    </Text>
                  </Pressable>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Community Liner Notes for This Artist */}
        {artistReviews.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionLabel, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
              {t('artist.communityNotes', { count: artistReviews.length })}
            </Text>
            {artistReviews.map((rev) => {
              const item = resolveCatalogItem(catalog, itemIdAliases, rev.itemId);
              if (!item) return null;
              return (
                <ReviewCard
                  key={rev.id}
                  review={rev}
                  item={item}
                  onPressItem={() => router.push({ pathname: '/item/[id]', params: { id: item.id } })}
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
              );
            })}
          </View>
        )}
      </ScrollView>

      <CommentsModal review={commentReview} onClose={() => setCommentReview(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minWidth: 60,
    flexShrink: 1,
  },
  scroll: {
    padding: 14,
    gap: 18,
  },
  heroCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  loaderBox: {
    alignItems: 'center',
    paddingVertical: 28,
    gap: 8,
  },
  section: {
    gap: 10,
  },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  songsCard: {
    borderWidth: 1,
    borderRadius: 16,
    overflow: 'hidden',
  },
  songRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  playCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rateChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  albumTile: {
    flexBasis: '47%',
    flexGrow: 1,
    maxWidth: '49%',
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    alignItems: 'center',
    gap: 8,
  },
  albumTextWrap: {
    width: '100%',
    alignItems: 'center',
    gap: 2,
  },
});
