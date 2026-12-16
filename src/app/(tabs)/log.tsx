import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import {
  IconClose,
  IconFriends,
  IconGlobe,
  IconLock,
  IconMusicNote,
  IconSearch,
} from '@/components/icons/LinerIcons';
import { LinerHeader } from '@/components/layout/LinerHeader';
import { PhysicalMedia } from '@/components/media/PhysicalMedia';
import { ProceduralCover } from '@/components/media/ProceduralCover';
import { HalfStarPicker } from '@/components/review/HalfStarRating';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { useSpotifySync } from '@/hooks/useSpotifySync';
import type { TranslationKey } from '@/i18n/types';
import { useTranslation } from '@/i18n/useTranslation';
import { useAudioPreview } from '@/services/audio/AudioPreviewProvider';
import { fetchItemDetailRemote } from '@/services/linerRepository';
import { dedupeCatalogItems } from '@/services/music/catalogDedupe';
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
import type { CatalogItem, CommentPolicy, MediaFormat, ReviewPrivacy } from '@/types/liner';

const STICKER_TAGS: { value: string; labelKey: TranslationKey }[] = [
  { value: 'NO SKIPS', labelKey: 'log.tagNoSkips' },
  { value: 'AOTY', labelKey: 'log.tagAoty' },
  { value: 'MUST HEAR', labelKey: 'log.tagMustHear' },
  { value: 'ESSENTIAL', labelKey: 'log.tagEssential' },
];

/**
 * Unified Create & Edit Liner Note Composer.
 * Pass `?editReviewId=<id>` to edit an existing review, or `?itemId=<id>` to pre-select a release.
 */
export default function LogScreen() {
  const theme = useLinerTheme();
  const { t } = useTranslation();
  const { isDesktop } = useResponsiveLayout();
  const audio = useAudioPreview();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const params = useLocalSearchParams<{ itemId?: string; editReviewId?: string }>();

  const authMode = useLinerStore((s) => s.authMode);
  const authUserId = useLinerStore((s) => s.authUserId);
  const profile = useLinerStore((s) => s.profile);
  const catalog = useLinerStore((s) => s.catalog);
  const itemIdAliases = useLinerStore((s) => s.itemIdAliases);
  const reviews = useLinerStore((s) => s.reviews);
  const settings = useLinerStore((s) => s.settings);
  const upsertCatalogItems = useLinerStore((s) => s.upsertCatalogItems);
  const resolveDefaultFormat = useLinerStore((s) => s.resolveDefaultFormat);
  const publishReview = useLinerStore((s) => s.publishReview);
  const updateReview = useLinerStore((s) => s.updateReview);
  const { isConnected: spotifyConnected, searchLiveSpotify } = useSpotifySync();

  const currentUserId = authUserId || profile.id;

  const editingReview = useMemo(
    () => (params.editReviewId ? reviews.find((r) => r.id === params.editReviewId) : undefined),
    [params.editReviewId, reviews]
  );

  const initialResolvedParam = useMemo(
    () => (params.itemId ? resolveCatalogItem(catalog, itemIdAliases, params.itemId) : undefined),
    [catalog, itemIdAliases, params.itemId]
  );

  const [selectedItemId, setSelectedItemId] = useState<string>(
    editingReview?.itemId ||
      initialResolvedParam?.id ||
      params.itemId ||
      catalog[0]?.id ||
      ''
  );

  const [formatOverride, setFormatOverride] = useState<MediaFormat | null>(
    editingReview ? editingReview.format : null
  );
  const [rating, setRating] = useState<number | null>(
    editingReview ? editingReview.rating : 4.5
  );
  const [bestTrack, setBestTrack] = useState<string>(editingReview?.bestTrack || '');
  const [trackRatings, setTrackRatings] = useState<Record<string, number>>(
    editingReview?.trackRatings ? { ...editingReview.trackRatings } : {}
  );
  const [loadingTracks, setLoadingTracks] = useState(false);
  const [body, setBody] = useState<string>(editingReview?.body || '');
  const [stickerTag, setStickerTag] = useState<string>(editingReview?.stickerTag || '');
  const [privacy, setPrivacy] = useState<ReviewPrivacy>(
    editingReview?.privacy || settings.defaultPrivacy
  );
  const [commentPolicy, setCommentPolicy] = useState<CommentPolicy>(
    editingReview?.commentPolicy || settings.defaultCommentPolicy
  );
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [liveMatches, setLiveMatches] = useState<CatalogItem[]>([]);
  const [searching, setSearching] = useState(false);

  // Sync composer state cleanly when route params change (Create vs Edit vs pre-picked item vs '|')
  const routeKey = `${params.editReviewId || ''}|${params.itemId || ''}`;
  const [prevRouteKey, setPrevRouteKey] = useState(routeKey);
  if (routeKey !== prevRouteKey) {
    setPrevRouteKey(routeKey);
    setSavedBanner(null);
    setSaveError(null);
    if (editingReview) {
      setSelectedItemId(editingReview.itemId);
      setFormatOverride(editingReview.format);
      setRating(editingReview.rating);
      setBestTrack(editingReview.bestTrack || '');
      setTrackRatings(editingReview.trackRatings ? { ...editingReview.trackRatings } : {});
      setBody(editingReview.body);
      setStickerTag(editingReview.stickerTag || '');
      setPrivacy(editingReview.privacy);
      setCommentPolicy(editingReview.commentPolicy);
    } else if (params.itemId) {
      const resolved = resolveCatalogItem(catalog, itemIdAliases, params.itemId);
      setSelectedItemId(resolved?.id || params.itemId);
      setFormatOverride(null);
      setRating(4.5);
      setBestTrack('');
      setTrackRatings({});
      setBody('');
      setStickerTag('');
      setPrivacy(settings.defaultPrivacy);
      setCommentPolicy(settings.defaultCommentPolicy);
    } else {
      setSelectedItemId(catalog[0]?.id || '');
      setFormatOverride(null);
      setRating(4.5);
      setBestTrack('');
      setTrackRatings({});
      setBody('');
      setStickerTag('');
      setPrivacy(settings.defaultPrivacy);
      setCommentPolicy(settings.defaultCommentPolicy);
    }
  }

  // Hydrate deep-linked `?itemId=` if not already in local catalog
  useEffect(() => {
    const targetId = params.itemId;
    if (!targetId) return;
    if (resolveCatalogItem(catalog, itemIdAliases, targetId)) return;

    let cancelled = false;
    void (async () => {
      if (authMode === 'authenticated') {
        const remote = await fetchItemDetailRemote(targetId, currentUserId);
        if (!cancelled && remote.item) {
          upsertCatalogItems([remote.item]);
          setSelectedItemId(remote.item.id);
          return;
        }
      }
      const openItem = await fetchOpenItemByExternalId(targetId);
      if (!cancelled && openItem) {
        upsertCatalogItems([openItem]);
        setSelectedItemId(openItem.id);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [params.itemId, catalog, itemIdAliases, authMode, currentUserId, upsertCatalogItems]);

  // Stable debounced search
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      setSearching(true);
      const searchPromise = spotifyConnected
        ? searchLiveSpotify(trimmed).then((sp) =>
            sp.length > 0 ? sp : searchOpenMusicCatalog(trimmed)
          )
        : searchOpenMusicCatalog(trimmed);

      void searchPromise
        .then((res) => {
          if (!cancelled) {
            if (res.length > 0) upsertCatalogItems(res);
            setLiveMatches(res);
          }
        })
        .catch(() => {
          if (!cancelled) setLiveMatches([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 340);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, spotifyConnected, searchLiveSpotify, upsertCatalogItems]);

  // Prioritize fresh liveMatches over stale cached catalog items when searching
  const pickerCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return dedupeCatalogItems(catalog).items;
    const local = catalog.filter(
      (c) => c.title.toLowerCase().includes(q) || c.artist.toLowerCase().includes(q)
    );
    return dedupeCatalogItems([...liveMatches, ...local]).items;
  }, [catalog, liveMatches, searchQuery]);

  const selectedItem = useMemo(() => {
    const resolved = resolveCatalogItem(catalog, itemIdAliases, selectedItemId);
    if (resolved) return resolved;
    if (!params.itemId && !editingReview) return catalog[0];
    return undefined;
  }, [catalog, itemIdAliases, selectedItemId, params.itemId, editingReview]);

  // Auto-load album tracklist when reviewing an album (also repairs partial 1-track caches)
  useEffect(() => {
    if (!selectedItem || selectedItem.kind !== 'album') return;
    const expectedCount = parseExpectedTrackCount(selectedItem.durationLabel);
    const currentCount = selectedItem.tracks?.length ?? 0;
    if (currentCount > 0 && (expectedCount <= 1 || currentCount >= expectedCount)) return;

    let cancelled = false;
    void (async () => {
      setLoadingTracks(true);
      try {
        if (selectedItem.provider === 'spotify' && selectedItem.externalId) {
          const clientId = getSpotifyClientId();
          if (clientId) {
            const token = await getValidSpotifyAccessToken(clientId, SPOTIFY_DISCOVERY).catch(
              () => null
            );
            if (token && !cancelled) {
              const spDetails = await fetchSpotifyAlbumTracks(
                token,
                selectedItem.externalId
              ).catch(() => ({ tracks: [], trackPreviews: [], leadPreviewUrl: undefined }));
              if (!cancelled && spDetails.tracks.length > currentCount) {
                upsertCatalogItems([
                  {
                    ...selectedItem,
                    tracks: spDetails.tracks,
                    trackPreviews: spDetails.trackPreviews,
                    previewUrl: selectedItem.previewUrl || spDetails.leadPreviewUrl,
                  },
                ]);
                return;
              }
            }
          }
        }

        let appleExternalId =
          selectedItem.provider === 'apple_music' && selectedItem.externalId
            ? selectedItem.externalId
            : '';

        if (!appleExternalId) {
          const candidates = await searchOpenMusicCatalog(
            `${selectedItem.title} ${selectedItem.artist}`
          );
          const match = candidates.find(
            (c) =>
              c.kind === 'album' &&
              Boolean(c.externalId) &&
              isMatchingAlbumCandidate(c.title, c.artist, selectedItem.title, selectedItem.artist)
          );
          appleExternalId = match?.externalId || '';
        }

        if (!cancelled) {
          const details = await fetchOpenAlbumDetails(appleExternalId, {
            title: selectedItem.title,
            artist: selectedItem.artist,
            expectedTrackCount: expectedCount,
          });
          if (!cancelled && details.tracks.length > currentCount) {
            upsertCatalogItems([
              {
                ...selectedItem,
                tracks: details.tracks,
                trackPreviews: details.trackPreviews,
                previewUrl: selectedItem.previewUrl || details.leadPreviewUrl,
              },
            ]);
          }
        }
      } catch {
        // Ignore network error quietly
      } finally {
        if (!cancelled) setLoadingTracks(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedItem, upsertCatalogItems]);

  const trackRatingsAvg = useMemo(() => {
    const vals = Object.values(trackRatings).filter((v) => Number.isFinite(v) && v >= 0.5 && v <= 5);
    if (vals.length === 0) return null;
    const raw = vals.reduce((sum, v) => sum + v, 0) / vals.length;
    return Math.round(raw * 2) / 2;
  }, [trackRatings]);

  const setSingleTrackRating = (trackTitle: string, nextScore: number | null) => {
    setTrackRatings((prev) => {
      const copy = { ...prev };
      if (nextScore === null) {
        delete copy[trackTitle];
      } else {
        copy[trackTitle] = Math.min(5, Math.max(0.5, Math.round(nextScore * 2) / 2));
      }
      return copy;
    });
  };

  const existingOwnReview = useMemo(() => {
    if (editingReview || !selectedItem) return undefined;
    return reviews.find((r) => {
      const isMine = Boolean(r.isOwn) || r.authorId === currentUserId;
      if (!isMine) return false;
      const revItem = resolveCatalogItem(catalog, itemIdAliases, r.itemId);
      return r.itemId === selectedItem.id || revItem?.id === selectedItem.id;
    });
  }, [editingReview, selectedItem, reviews, currentUserId, catalog, itemIdAliases]);

  const defaultFormat = useMemo(
    () => (selectedItem ? resolveDefaultFormat(selectedItem.kind) : 'vinyl'),
    [selectedItem, resolveDefaultFormat]
  );

  const activeFormat: MediaFormat = formatOverride || defaultFormat;
  const isOverridden = Boolean(formatOverride && formatOverride !== defaultFormat);

  const handleSubmit = async () => {
    if (!selectedItem || submitting) return;
    setSubmitting(true);
    setSaveError(null);
    setSavedBanner(null);

    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }

    try {
      const cleanTag = stickerTag.trim() || undefined;

      if (editingReview) {
        const res = await updateReview(editingReview.id, {
          rating,
          format: activeFormat,
          bestTrack: bestTrack || undefined,
          trackRatings:
            selectedItem.kind === 'album' && Object.keys(trackRatings).length > 0
              ? trackRatings
              : undefined,
          body,
          stickerTag: cleanTag,
          privacy,
          commentPolicy,
        });
        if (!res.ok) {
          setSaveError(res.error || t('log.saveError'));
          scrollRef.current?.scrollTo({ y: 0, animated: true });
          return;
        }
        router.setParams({ editReviewId: undefined, itemId: undefined });
        router.replace('/(tabs)');
        return;
      }

      const res = await publishReview({
        itemId: selectedItem.id,
        rating,
        format: activeFormat,
        bestTrack: bestTrack || undefined,
        trackRatings:
          selectedItem.kind === 'album' && Object.keys(trackRatings).length > 0
            ? trackRatings
            : undefined,
        body,
        stickerTag: cleanTag,
        privacy,
        commentPolicy,
      });

      if (!res.ok) {
        setSaveError(res.error || t('log.saveError'));
        scrollRef.current?.scrollTo({ y: 0, animated: true });
        return;
      }

      setBody('');
      setBestTrack('');
      setTrackRatings({});
      setStickerTag('');
      setSavedBanner(t('log.shelvedBanner', { title: selectedItem.title }));
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    } finally {
      setSubmitting(false);
    }
  };

  const hasMiniDeck = Boolean(audio.activeTrack || audio.notice);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      <LinerHeader
        sectionTitle={editingReview ? t('log.titleEdit') : t('log.titleCreate')}
        rightAccessory={
          editingReview ? (
            <Pressable
              onPress={() => {
                router.setParams({ editReviewId: undefined, itemId: undefined });
                router.back();
              }}
              style={[
                styles.cancelEditBtn,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
              ]}
            >
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 11,
                  fontWeight: '700',
                  color: theme.colors.muted,
                }}
              >
                {t('common.cancel')}
              </Text>
            </Pressable>
          ) : undefined
        }
      />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: hasMiniDeck ? 172 : 120 },
            isDesktop && {
              maxWidth: 780,
              width: '100%',
              alignSelf: 'center',
              paddingHorizontal: 24,
              paddingTop: 22,
            },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {saveError && (
            <View
              style={[
                styles.toastBanner,
                { backgroundColor: 'rgba(220,38,38,0.12)', borderColor: theme.colors.danger },
              ]}
            >
              <Text style={{ fontSize: 13, fontWeight: '800', color: theme.colors.danger, textAlign: 'center' }}>
                {saveError}
              </Text>
            </View>
          )}

          {savedBanner && (
            <Pressable
              onPress={() => router.push('/(tabs)')}
              style={[
                styles.toastBanner,
                { backgroundColor: theme.colors.accentSoft, borderColor: theme.colors.accent },
              ]}
            >
              <Text style={{ fontSize: 13, fontWeight: '800', color: theme.colors.accent, textAlign: 'center' }}>
                {savedBanner} {t('log.viewInHome')}
              </Text>
            </Pressable>
          )}

          {/* Release Picker */}
          {!editingReview && (
            <View style={styles.section}>
              <View
                style={[
                  styles.searchBar,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                ]}
              >
                <IconSearch size={16} color={theme.colors.muted} />
                <TextInput
                  value={searchQuery}
                  onChangeText={(txt) => {
                    setSearchQuery(txt);
                    if (!txt.trim()) {
                      setLiveMatches([]);
                      setSearching(false);
                    }
                  }}
                  placeholder={t('log.searchPlaceholder')}
                  placeholderTextColor={theme.colors.muted}
                  style={[styles.searchInput, { color: theme.colors.text }]}
                />
                {searching ? (
                  <ActivityIndicator size="small" color={theme.colors.accent} />
                ) : searchQuery.trim() ? (
                  <Pressable
                    onPress={() => {
                      setSearchQuery('');
                      setLiveMatches([]);
                    }}
                    hitSlop={8}
                  >
                    <IconClose size={15} color={theme.colors.muted} />
                  </Pressable>
                ) : null}
              </View>

              {searchQuery.trim() && !searching && pickerCatalog.length === 0 ? (
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.border,
                      alignItems: 'center',
                      paddingVertical: 18,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 13.5, fontWeight: '800', color: theme.colors.text }}>
                    {t('log.noResultsTitle', { query: searchQuery.trim() })}
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.colors.muted, textAlign: 'center' }}>
                    {t('log.noResultsBody')}
                  </Text>
                </View>
              ) : pickerCatalog.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.pickerStrip}
                >
                  {pickerCatalog.slice(0, 16).map((item) => {
                    const active = item.id === selectedItem?.id;
                    return (
                      <Pressable
                        key={item.id}
                        onPress={() => {
                          setSelectedItemId(item.id);
                          setFormatOverride(null);
                          setBestTrack('');
                          setTrackRatings({});
                          setSavedBanner(null);
                          setSaveError(null);
                        }}
                        style={[
                          styles.miniPick,
                          {
                            backgroundColor: active
                              ? theme.colors.accentSoft
                              : theme.colors.surface,
                            borderColor: active ? theme.colors.accent : theme.colors.border,
                          },
                        ]}
                      >
                        <ProceduralCover
                          seed={item.coverSeed}
                          coverUrl={item.coverUrl}
                          size={36}
                          borderRadius={5}
                        />
                        <View style={{ maxWidth: 120 }}>
                          <Text
                            numberOfLines={1}
                            style={{ fontSize: 12.5, fontWeight: '800', color: theme.colors.text }}
                          >
                            {item.title}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={{ fontSize: 11, color: theme.colors.muted }}
                          >
                            {item.artist}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}
            </View>
          )}

          {/* Already Reviewed Banner */}
          {existingOwnReview && selectedItem && (
            <Pressable
              onPress={() =>
                router.setParams({ editReviewId: existingOwnReview.id, itemId: undefined })
              }
              style={[
                styles.toastBanner,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.warning,
                },
              ]}
            >
              <Text style={{ fontSize: 12.5, fontWeight: '700', color: theme.colors.text, textAlign: 'center' }}>
                {t('log.alreadyReviewedBanner', { title: selectedItem.title })}{' '}
                <Text style={{ color: theme.colors.accent, fontWeight: '800' }}>
                  {t('log.editExistingLink')}
                </Text>
              </Text>
            </Pressable>
          )}

          {!selectedItem ? (
            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  alignItems: 'center',
                  paddingVertical: 30,
                },
              ]}
            >
              <Text style={{ fontSize: 15, fontWeight: '800', color: theme.colors.text, textAlign: 'center' }}>
                {t('log.pickEmptyTitle')}
              </Text>
              <Text style={{ fontSize: 13, color: theme.colors.muted, textAlign: 'center' }}>
                {t('log.pickEmptyBody')}
              </Text>
            </View>
          ) : (
            <>
              {/* Selected Release + Per-Item Format Override */}
              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                ]}
              >
                <View style={styles.selectedRow}>
                  <PhysicalMedia
                    format={activeFormat}
                    coverSeed={selectedItem.coverSeed}
                    coverUrl={selectedItem.coverUrl}
                    size={76}
                    previewItem={selectedItem}
                  />
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={{ fontSize: 16, fontWeight: '900', color: theme.colors.text }}>
                      {selectedItem.title}
                    </Text>
                    <Text style={{ fontSize: 13, color: theme.colors.muted }}>
                      {selectedItem.artist} · {selectedItem.year}
                    </Text>
                    <View style={styles.fmtSwitchRow}>
                      {(['vinyl', 'cd'] as const).map((fmt) => {
                        const chosen = activeFormat === fmt;
                        return (
                          <Pressable
                            key={fmt}
                            onPress={() => setFormatOverride(fmt === defaultFormat ? null : fmt)}
                            style={[
                              styles.fmtBtn,
                              {
                                backgroundColor: chosen
                                  ? theme.colors.accent
                                  : theme.colors.surfaceAlt,
                                borderColor: chosen ? theme.colors.accent : theme.colors.border,
                              },
                            ]}
                          >
                            <Text
                              style={{
                                fontFamily: theme.fonts.mono,
                                fontSize: 10.5,
                                fontWeight: '800',
                                color: chosen ? theme.colors.accentText : theme.colors.muted,
                              }}
                            >
                              {fmt === 'vinyl' ? t('common.vinyl') : t('common.cd')}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    {isOverridden && (
                      <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10, color: theme.colors.accent }}>
                        {t('log.customOverride')}
                      </Text>
                    )}
                  </View>
                </View>
              </View>

              {/* Half-Star Rating */}
              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                ]}
              >
                <Text
                  style={[
                    styles.sectionLabel,
                    { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                  ]}
                >
                  {t('log.ratingLabel')}
                </Text>
                <HalfStarPicker value={rating} onChange={setRating} />
              </View>

              {/* Individual Track Ratings (Full Album Reviews) */}
              {selectedItem.kind === 'album' && (
                <View
                  style={[
                    styles.card,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                  ]}
                >
                  <View style={styles.trackScoreHeader}>
                    <Text
                      style={[
                        styles.sectionLabel,
                        { fontFamily: theme.fonts.mono, color: theme.colors.muted, flexShrink: 1 },
                      ]}
                    >
                      {t('log.trackRatingsLabel')}
                    </Text>
                    {trackRatingsAvg !== null && (
                      <Pressable
                        onPress={() => setRating(trackRatingsAvg)}
                        style={[
                          styles.useAvgBtn,
                          { backgroundColor: theme.colors.accentSoft, borderColor: theme.colors.accent },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={{
                            fontFamily: theme.fonts.mono,
                            fontSize: 10,
                            fontWeight: '800',
                            color: theme.colors.accent,
                          }}
                        >
                          {t('log.useTrackAvg', { avg: trackRatingsAvg.toFixed(1) })}
                        </Text>
                      </Pressable>
                    )}
                  </View>

                  {loadingTracks && !(selectedItem.tracks && selectedItem.tracks.length > 0) ? (
                    <View style={styles.trackLoadingRow}>
                      <ActivityIndicator size="small" color={theme.colors.accent} />
                      <Text style={{ fontSize: 12, color: theme.colors.muted }}>
                        {t('log.loadingTracks')}
                      </Text>
                    </View>
                  ) : selectedItem.tracks && selectedItem.tracks.length > 0 ? (
                    <View style={{ gap: 6 }}>
                      <Text style={{ fontSize: 11.5, color: theme.colors.muted }}>
                        {t('log.trackRatingsHint')}
                      </Text>
                      {selectedItem.tracks.map((tr, idx) => {
                        const score = trackRatings[tr];
                        const hasScore = score !== undefined;
                        return (
                          <View
                            key={`${tr}-rate-${idx}`}
                            style={[
                              styles.trackRatingRow,
                              {
                                backgroundColor: hasScore
                                  ? theme.colors.accentSoft
                                  : theme.colors.surfaceAlt,
                                borderColor: hasScore ? theme.colors.accent : theme.colors.border,
                              },
                            ]}
                          >
                            <Pressable
                              onPress={() => setSingleTrackRating(tr, hasScore ? null : 4.0)}
                              style={{ flex: 1, minWidth: 0 }}
                            >
                              <Text
                                numberOfLines={1}
                                style={{
                                  fontSize: 12.5,
                                  fontWeight: hasScore ? '800' : '600',
                                  color: theme.colors.text,
                                }}
                              >
                                {tr}
                              </Text>
                            </Pressable>

                            {hasScore ? (
                              <View style={styles.stepperRow}>
                                <Pressable
                                  onPress={() =>
                                    setSingleTrackRating(tr, score <= 0.5 ? null : score - 0.5)
                                  }
                                  hitSlop={6}
                                  style={[
                                    styles.stepBtn,
                                    {
                                      backgroundColor: theme.colors.surface,
                                      borderColor: theme.colors.border,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={{
                                      fontFamily: theme.fonts.mono,
                                      fontSize: 12,
                                      fontWeight: '900',
                                      color: theme.colors.text,
                                    }}
                                  >
                                    −
                                  </Text>
                                </Pressable>
                                <Text
                                  style={{
                                    fontFamily: theme.fonts.mono,
                                    fontSize: 11.5,
                                    fontWeight: '900',
                                    color: theme.colors.accent,
                                    minWidth: 38,
                                    textAlign: 'center',
                                  }}
                                >
                                  {score.toFixed(1)}★
                                </Text>
                                <Pressable
                                  onPress={() =>
                                    setSingleTrackRating(tr, Math.min(5, score + 0.5))
                                  }
                                  hitSlop={6}
                                  style={[
                                    styles.stepBtn,
                                    {
                                      backgroundColor: theme.colors.surface,
                                      borderColor: theme.colors.border,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={{
                                      fontFamily: theme.fonts.mono,
                                      fontSize: 12,
                                      fontWeight: '900',
                                      color: theme.colors.text,
                                    }}
                                  >
                                    +
                                  </Text>
                                </Pressable>
                              </View>
                            ) : (
                              <Pressable
                                onPress={() => setSingleTrackRating(tr, 4.0)}
                                hitSlop={6}
                                style={[
                                  styles.rateNowChip,
                                  {
                                    backgroundColor: theme.colors.surface,
                                    borderColor: theme.colors.border,
                                  },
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
                                  + ★
                                </Text>
                              </Pressable>
                            )}
                          </View>
                        );
                      })}
                    </View>
                  ) : null}
                </View>
              )}

              {/* Liner Note Copy + Best Track + Sticker Tag */}
              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                ]}
              >
                <Text
                  style={[
                    styles.sectionLabel,
                    { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                  ]}
                >
                  {t('log.noteLabel')}
                </Text>
                <TextInput
                  value={body}
                  onChangeText={setBody}
                  multiline
                  numberOfLines={4}
                  placeholder={t('log.notePlaceholder')}
                  placeholderTextColor={theme.colors.muted}
                  style={[
                    styles.textArea,
                    {
                      backgroundColor: theme.colors.surfaceAlt,
                      borderColor: theme.colors.border,
                      color: theme.colors.text,
                    },
                  ]}
                />

                {selectedItem.tracks && selectedItem.tracks.length > 0 && (
                  <View style={{ gap: 6 }}>
                    <Text
                      style={[
                        styles.sectionLabel,
                        { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                      ]}
                    >
                      {t('log.bestTrackLabel')}
                    </Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.chipRow}
                    >
                      {selectedItem.tracks.map((tr, idx) => {
                        const active = bestTrack === tr;
                        return (
                          <Pressable
                            key={`${tr}-${idx}`}
                            onPress={() => setBestTrack(active ? '' : tr)}
                            style={[
                              styles.chip,
                              {
                                backgroundColor: active
                                  ? theme.colors.accentSoft
                                  : theme.colors.surfaceAlt,
                                borderColor: active ? theme.colors.accent : theme.colors.border,
                              },
                            ]}
                          >
                            <IconMusicNote
                              size={11}
                              color={active ? theme.colors.accent : theme.colors.muted}
                            />
                            <Text
                              style={{
                                fontFamily: theme.fonts.mono,
                                fontSize: 10.5,
                                fontWeight: '700',
                                color: active ? theme.colors.accent : theme.colors.muted,
                              }}
                            >
                              {tr}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  </View>
                )}

                <View style={{ gap: 8 }}>
                  <Text
                    style={[
                      styles.sectionLabel,
                      { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                    ]}
                  >
                    {t('log.stampTagLabel')}
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.chipRow}
                  >
                    {STICKER_TAGS.map((tag) => {
                      const active = stickerTag.trim().toUpperCase() === tag.value;
                      return (
                        <Pressable
                          key={tag.value}
                          onPress={() => setStickerTag(active ? '' : tag.value)}
                          style={[
                            styles.chip,
                            {
                              backgroundColor: active ? theme.colors.foil : theme.colors.surfaceAlt,
                              borderColor: active ? theme.colors.foil : theme.colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={{
                              fontFamily: theme.fonts.mono,
                              fontSize: 10.5,
                              fontWeight: '800',
                              color: active ? theme.colors.foilText : theme.colors.muted,
                            }}
                          >
                            {t(tag.labelKey)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                  <View
                    style={[
                      styles.customTagRow,
                      {
                        backgroundColor: theme.colors.surfaceAlt,
                        borderColor: stickerTag.trim() ? theme.colors.foil : theme.colors.border,
                      },
                    ]}
                  >
                    <TextInput
                      value={stickerTag}
                      onChangeText={(txt) => setStickerTag(txt.slice(0, 28))}
                      placeholder={t('log.customTagPlaceholder')}
                      placeholderTextColor={theme.colors.muted}
                      maxLength={28}
                      style={[
                        styles.customTagInput,
                        { fontFamily: theme.fonts.mono, color: theme.colors.text },
                      ]}
                    />
                    {stickerTag.length > 0 && (
                      <Pressable onPress={() => setStickerTag('')} hitSlop={8}>
                        <IconClose size={14} color={theme.colors.muted} />
                      </Pressable>
                    )}
                  </View>
                </View>
              </View>

              {/* Audience, Replies & Content Warning */}
              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                ]}
              >
                <Text
                  style={[
                    styles.sectionLabel,
                    { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                  ]}
                >
                  {t('log.audienceSafetyLabel')}
                </Text>

                <View style={styles.chipRowWrap}>
                  {(
                    [
                      { id: 'public', label: t('common.public') },
                      { id: 'friends', label: t('common.friends') },
                      { id: 'diary', label: t('common.diary') },
                    ] as const
                  ).map((opt) => {
                    const active = privacy === opt.id;
                    const fg = active ? theme.colors.accent : theme.colors.muted;
                    return (
                      <Pressable
                        key={opt.id}
                        onPress={() => setPrivacy(opt.id)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active
                              ? theme.colors.accentSoft
                              : theme.colors.surfaceAlt,
                            borderColor: active ? theme.colors.accent : theme.colors.border,
                          },
                        ]}
                      >
                        {opt.id === 'public' && <IconGlobe size={12} color={fg} />}
                        {opt.id === 'friends' && <IconFriends size={12} color={fg} />}
                        {opt.id === 'diary' && <IconLock size={12} color={fg} />}
                        <Text
                          style={{
                            fontFamily: theme.fonts.mono,
                            fontSize: 11,
                            fontWeight: '700',
                            color: fg,
                          }}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.commentRow}>
                  <Text
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 10.5,
                      color: theme.colors.muted,
                    }}
                  >
                    {t('log.repliesLabel')}
                  </Text>
                  {(
                    [
                      { id: 'friends', label: t('common.friends') },
                      { id: 'everyone', label: t('common.everyone') },
                      { id: 'off', label: t('common.off') },
                    ] as const
                  ).map((cp) => {
                    const active = commentPolicy === cp.id;
                    return (
                      <Pressable
                        key={cp.id}
                        onPress={() => setCommentPolicy(cp.id)}
                        style={[
                          styles.miniChip,
                          {
                            backgroundColor: active ? theme.colors.accent : theme.colors.surfaceAlt,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontFamily: theme.fonts.mono,
                            fontSize: 10.5,
                            fontWeight: '700',
                            color: active ? theme.colors.accentText : theme.colors.muted,
                          }}
                        >
                          {cp.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <Pressable
                onPress={() => void handleSubmit()}
                disabled={submitting}
                style={[
                  styles.publishBtn,
                  {
                    backgroundColor: theme.colors.accent,
                    opacity: submitting ? 0.7 : 1,
                  },
                ]}
              >
                <Text
                  style={{
                    fontFamily: theme.fonts.mono,
                    fontSize: 13,
                    fontWeight: '900',
                    color: theme.colors.accentText,
                    letterSpacing: 1,
                  }}
                >
                  {submitting
                    ? t('common.saving')
                    : editingReview
                      ? t('log.saveChangesBtn')
                      : t('log.publishBtn')}
                </Text>
              </Pressable>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  cancelEditBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  scrollContent: {
    padding: 14,
    gap: 14,
  },
  toastBanner: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  section: { gap: 10 },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  pickerStrip: { gap: 8 },
  miniPick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 15,
    gap: 12,
  },
  selectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  fmtSwitchRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 5,
  },
  fmtBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  textArea: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    minHeight: 88,
    textAlignVertical: 'top',
    fontSize: 14,
  },
  chipRow: { gap: 6 },
  chipRowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  commentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  miniChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  cwToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  cwInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 13.5,
  },
  publishBtn: {
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
  },
  trackScoreHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  useAvgBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  trackLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  trackRatingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  stepBtn: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rateNowChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  customTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    gap: 8,
  },
  customTagInput: {
    flex: 1,
    paddingVertical: 8,
    fontSize: 12,
  },
});
