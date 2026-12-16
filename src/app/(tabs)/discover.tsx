import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import {
  IconBookmark,
  IconChevronRight,
  IconClose,
  IconLock,
  IconSearch,
} from '@/components/icons/LinerIcons';
import { LinerHeader } from '@/components/layout/LinerHeader';
import { HoloAvatarDisc } from '@/components/media/HoloAvatarDisc';
import { PhysicalMedia } from '@/components/media/PhysicalMedia';
import { ProceduralCover } from '@/components/media/ProceduralCover';
import { HalfStarDisplay } from '@/components/review/HalfStarRating';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { useSpotifySync } from '@/hooks/useSpotifySync';
import type { TranslationKey } from '@/i18n/types';
import { useTranslation } from '@/i18n/useTranslation';
import { useAudioPreview } from '@/services/audio/AudioPreviewProvider';
import { searchProfilesRemote } from '@/services/linerRepository';
import { dedupeCatalogItems } from '@/services/music/catalogDedupe';
import {
  CURATED_GENRES,
  fetchGenreHighlights,
  searchOpenArtists,
  searchOpenMusicCatalog,
} from '@/services/music/openCatalogSearch';
import { useLinerStore } from '@/store/useLinerStore';
import { useLinerTheme } from '@/theme/ThemeProvider';
import type {
  ArtistSummary,
  CatalogItem,
  GenreDefinition,
  UserProfileSummary,
} from '@/types/liner';

type DiscoverTab = 'all' | 'album' | 'song' | 'artist' | 'people';

const GENRE_LABEL_KEYS: Record<string, TranslationKey> = {
  all: 'discover.genreAll',
  indie: 'discover.genreIndie',
  shoegaze: 'discover.genreShoegaze',
  neosoul: 'discover.genreNeosoul',
  electronic: 'discover.genreElectronic',
  hiphop: 'discover.genreHiphop',
  jazz: 'discover.genreJazz',
  bossa: 'discover.genreBossa',
  rock: 'discover.genreRock',
  pop: 'discover.genrePop',
  ambient: 'discover.genreAmbient',
  metal: 'discover.genreMetal',
};

/**
 * Redesigned Discover Hub:
 * - Unified search across People, Artists, Albums, and Songs
 * - Independent & curated Genre Charts (Top Rated Albums + Top Rated Tracks per genre)
 * - Retryable error banner on offline/failed catalog searches
 * - Clickable discs play 30-second audio previews directly in charts & search results
 */
export default function DiscoverScreen() {
  const theme = useLinerTheme();
  const { t } = useTranslation();
  const { isDesktop, contentMaxWidth } = useResponsiveLayout();
  const audio = useAudioPreview();
  const params = useLocalSearchParams<{ tab?: string; q?: string }>();

  const [query, setQuery] = useState(params.q ? String(params.q) : '');
  const [prevQParam, setPrevQParam] = useState(params.q);
  if (params.q !== prevQParam) {
    setPrevQParam(params.q);
    if (typeof params.q === 'string' && params.q.trim()) {
      setQuery(params.q);
    }
  }
  const [activeTab, setActiveTab] = useState<DiscoverTab>(
    params.tab === 'people' ? 'people' : 'all'
  );
  const [prevTabParam, setPrevTabParam] = useState(params.tab);
  if (params.tab !== prevTabParam) {
    setPrevTabParam(params.tab);
    if (params.tab === 'people') {
      setActiveTab('people');
    }
  }
  const [selectedGenre, setSelectedGenre] = useState<GenreDefinition>(CURATED_GENRES[0]);

  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchRetryTick, setSearchRetryTick] = useState(0);
  const [searchItems, setSearchItems] = useState<CatalogItem[]>([]);
  const [searchArtists, setSearchArtists] = useState<ArtistSummary[]>([]);
  const [searchPeople, setSearchPeople] = useState<UserProfileSummary[]>([]);

  const [genreLoading, setGenreLoading] = useState(false);
  const [genreAlbums, setGenreAlbums] = useState<CatalogItem[]>([]);
  const [genreSongs, setGenreSongs] = useState<CatalogItem[]>([]);

  const authMode = useLinerStore((s) => s.authMode);
  const catalog = useLinerStore((s) => s.catalog);
  const spinLaterItemIds = useLinerStore((s) => s.spinLaterItemIds);
  const toggleSpinLater = useLinerStore((s) => s.toggleSpinLater);
  const upsertCatalogItems = useLinerStore((s) => s.upsertCatalogItems);
  const resolveDefaultFormat = useLinerStore((s) => s.resolveDefaultFormat);
  const { isConnected: spotifyConnected, searchLiveSpotify } = useSpotifySync();

  // Fetch curated/independent genre top albums & tracks whenever genre changes
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) setGenreLoading(true);
    });
    void fetchGenreHighlights(selectedGenre)
      .then((res) => {
        if (cancelled) return;
        const all = [...res.albums, ...res.songs];
        if (all.length > 0) upsertCatalogItems(all);
        setGenreAlbums(res.albums);
        setGenreSongs(res.songs);
      })
      .finally(() => {
        if (!cancelled) setGenreLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedGenre, upsertCatalogItems]);

  // Debounced live search across People + Artists + Albums + Songs
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      setSearching(true);
      setSearchError(null);

      const itemsPromise =
        activeTab === 'people'
          ? Promise.resolve<CatalogItem[]>([])
          : spotifyConnected
            ? searchLiveSpotify(trimmed).then((sp) =>
                sp.length > 0 ? sp : searchOpenMusicCatalog(trimmed)
              )
            : searchOpenMusicCatalog(trimmed);

      const artistsPromise =
        activeTab === 'people'
          ? Promise.resolve<ArtistSummary[]>([])
          : searchOpenArtists(trimmed);

      const peoplePromise =
        authMode === 'authenticated'
          ? searchProfilesRemote(trimmed)
          : Promise.resolve<UserProfileSummary[]>([]);

      void Promise.all([itemsPromise, artistsPromise, peoplePromise])
        .then(([items, artists, people]) => {
          if (cancelled) return;
          if (items.length > 0) upsertCatalogItems(items);
          setSearchItems(items);
          setSearchArtists(artists);
          setSearchPeople(people);
        })
        .catch(() => {
          if (!cancelled) {
            setSearchError(t('discover.searchError'));
          }
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 340);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    query,
    activeTab,
    authMode,
    spotifyConnected,
    searchLiveSpotify,
    upsertCatalogItems,
    searchRetryTick,
    t,
  ]);

  const isSearching = query.trim().length > 0;

  const filteredSearchItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const localMatches = catalog.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.artist.toLowerCase().includes(q) ||
        c.genre.toLowerCase().includes(q)
    );
    const combined = dedupeCatalogItems([...searchItems, ...localMatches]).items;
    if (activeTab === 'album') return combined.filter((i) => i.kind === 'album');
    if (activeTab === 'song') return combined.filter((i) => i.kind === 'song');
    return combined;
  }, [catalog, searchItems, query, activeTab]);

  const topGenreAlbums = useMemo(() => {
    const gLabel = selectedGenre.label.toLowerCase();
    const local = catalog
      .filter(
        (c) =>
          c.kind === 'album' &&
          (selectedGenre.id === 'all' || c.genre.toLowerCase().includes(gLabel))
      )
      .sort((a, b) => b.communityAvg - a.communityAvg);
    return dedupeCatalogItems([...local, ...genreAlbums]).items.slice(0, 12);
  }, [catalog, genreAlbums, selectedGenre]);

  const topGenreSongs = useMemo(() => {
    const gLabel = selectedGenre.label.toLowerCase();
    const local = catalog
      .filter(
        (c) =>
          c.kind === 'song' &&
          (selectedGenre.id === 'all' || c.genre.toLowerCase().includes(gLabel))
      )
      .sort((a, b) => b.communityAvg - a.communityAvg);
    return dedupeCatalogItems([...local, ...genreSongs]).items.slice(0, 12);
  }, [catalog, genreSongs, selectedGenre]);

  const featuredArtists = useMemo(() => {
    const map = new Map<string, ArtistSummary>();
    for (const item of [...topGenreAlbums, ...topGenreSongs]) {
      const artId = item.artistId || `name:${item.artist.toLowerCase()}`;
      if (!map.has(artId)) {
        map.set(artId, {
          id: artId,
          name: item.artist,
          genre: item.genre,
          coverUrl: item.coverUrl,
          coverSeed: item.coverSeed,
          provider: 'apple_music',
        });
      }
      if (map.size >= 10) break;
    }
    return Array.from(map.values());
  }, [topGenreAlbums, topGenreSongs]);

  const getGenreLabel = (g: GenreDefinition) => {
    const key = GENRE_LABEL_KEYS[g.id];
    return key ? t(key) : g.label;
  };

  const activeGenreLabel = getGenreLabel(selectedGenre);
  const hasMiniDeck = Boolean(audio.activeTrack || audio.notice);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      <LinerHeader sectionTitle={t('discover.title')} />

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: hasMiniDeck ? 156 : 96 },
          isDesktop && {
            width: '100%',
            maxWidth: contentMaxWidth,
            alignSelf: 'center',
            paddingHorizontal: 24,
            paddingTop: 22,
          },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Clean Search Input */}
        <View
          style={[
            styles.searchBar,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          ]}
        >
          <IconSearch size={17} color={theme.colors.muted} />
          <TextInput
            value={query}
            onChangeText={(txt) => {
              setQuery(txt);
              if (!txt.trim()) {
                setSearchItems([]);
                setSearchArtists([]);
                setSearchPeople([]);
                setSearchError(null);
                setSearching(false);
              }
            }}
            placeholder={t('discover.searchPlaceholder')}
            placeholderTextColor={theme.colors.muted}
            style={[styles.searchInput, { color: theme.colors.text }]}
          />
          {searching ? (
            <ActivityIndicator size="small" color={theme.colors.accent} />
          ) : isSearching ? (
            <Pressable
              onPress={() => {
                setQuery('');
                setSearchItems([]);
                setSearchArtists([]);
                setSearchPeople([]);
                setSearchError(null);
              }}
              hitSlop={8}
            >
              <IconClose size={16} color={theme.colors.muted} />
            </Pressable>
          ) : null}
        </View>

        {/* Entity Filter Tabs (Single clean horizontal row in all languages) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabRow}
        >
          {(
            [
              { id: 'all', label: t('common.all') },
              { id: 'album', label: t('common.albums') },
              { id: 'song', label: t('common.songs') },
              { id: 'artist', label: t('common.artists') },
              { id: 'people', label: t('common.people') },
            ] as { id: DiscoverTab; label: string }[]
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => setActiveTab(tab.id)}
                style={[
                  styles.tabChip,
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
                    fontSize: 11,
                    fontWeight: '700',
                    color: active ? theme.colors.accentText : theme.colors.muted,
                  }}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Search Error Banner */}
        {searchError && isSearching && (
          <View
            style={[
              styles.errorBanner,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.danger },
            ]}
          >
            <Text style={{ fontSize: 12.5, color: theme.colors.danger, flex: 1 }}>
              {searchError}
            </Text>
            <Pressable
              onPress={() => setSearchRetryTick((n) => n + 1)}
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

        {isSearching ? (
          /* LIVE SEARCH RESULTS VIEW */
          <View style={{ gap: 16 }}>
            {/* Matching People */}
            {(activeTab === 'all' || activeTab === 'people') &&
              (searchPeople.length > 0 || activeTab === 'people') && (
                <View style={styles.section}>
                  <Text
                    style={[
                      styles.sectionLabel,
                      { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                    ]}
                  >
                    {t('discover.peopleSection')}
                  </Text>
                  {searching && activeTab === 'people' && searchPeople.length === 0 ? (
                    <View
                      style={[
                        styles.emptyCard,
                        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                      ]}
                    >
                      <ActivityIndicator size="small" color={theme.colors.accent} />
                      <Text style={{ fontSize: 13, color: theme.colors.muted }}>
                        {t('discover.searchingPeople')}
                      </Text>
                    </View>
                  ) : searchPeople.length === 0 ? (
                    <View
                      style={[
                        styles.emptyCard,
                        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                      ]}
                    >
                      <Text style={{ fontSize: 14, fontWeight: '700', color: theme.colors.text }}>
                        {t('discover.noPeopleTitle', { query: query.trim() })}
                      </Text>
                      <Text style={{ fontSize: 12.5, color: theme.colors.muted, textAlign: 'center' }}>
                        {authMode === 'demo'
                          ? t('discover.peopleDemoNote')
                          : t('discover.noPeopleBody')}
                      </Text>
                    </View>
                  ) : (
                    <View style={{ gap: 8 }}>
                      {searchPeople.map((person) => (
                        <Pressable
                          key={person.id}
                          onPress={() =>
                            router.push({
                              pathname: '/user/[handle]',
                              params: { handle: person.handle },
                            })
                          }
                          style={[
                            styles.personRow,
                            {
                              backgroundColor: theme.colors.surface,
                              borderColor: theme.colors.border,
                            },
                          ]}
                        >
                          <HoloAvatarDisc
                            initial={person.displayName || person.handle}
                            size={42}
                            ringColor={person.customAccent || theme.colors.accent}
                            avatarUrl={person.avatarUrl}
                            borderId={person.avatarBorderId}
                          />
                          <View style={{ flex: 1, gap: 2 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                              <Text
                                numberOfLines={1}
                                style={{ fontSize: 14.5, fontWeight: '800', color: theme.colors.text }}
                              >
                                {person.displayName}
                              </Text>
                              {person.isPrivateAccount && (
                                <IconLock size={12} color={theme.colors.muted} />
                              )}
                            </View>
                            <Text
                              numberOfLines={1}
                              style={{
                                fontFamily: theme.fonts.mono,
                                fontSize: 11.5,
                                color: theme.colors.muted,
                              }}
                            >
                              @{person.handle}
                            </Text>
                          </View>
                          <IconChevronRight size={16} color={theme.colors.muted} />
                        </Pressable>
                      ))}
                    </View>
                  )}
                </View>
              )}

            {/* Matching Artists */}
            {(activeTab === 'all' || activeTab === 'artist') &&
              (searchArtists.length > 0 || activeTab === 'artist') && (
                <View style={styles.section}>
                  <Text
                    style={[
                      styles.sectionLabel,
                      { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                    ]}
                  >
                    {t('discover.artistsSection')}
                  </Text>
                  {searchArtists.length === 0 ? (
                    <View
                      style={[
                        styles.emptyCard,
                        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                      ]}
                    >
                      <Text style={{ fontSize: 14, fontWeight: '700', color: theme.colors.text }}>
                        {searching
                          ? t('discover.searchingCatalog')
                          : t('discover.noMatchesTitle', { query: query.trim() })}
                      </Text>
                      {!searching && (
                        <Text style={{ fontSize: 12.5, color: theme.colors.muted, textAlign: 'center' }}>
                          {t('discover.noMatchesBody')}
                        </Text>
                      )}
                    </View>
                  ) : (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.horizontalRow}
                    >
                      {searchArtists.map((art) => (
                        <Pressable
                          key={art.id}
                          onPress={() =>
                            router.push({
                              pathname: '/artist/[id]',
                              params: { id: art.id, name: art.name },
                            })
                          }
                          style={[
                            styles.artistCard,
                            {
                              backgroundColor: theme.colors.surface,
                              borderColor: theme.colors.border,
                            },
                          ]}
                        >
                          <ProceduralCover
                            seed={art.coverSeed}
                            coverUrl={art.coverUrl}
                            size={64}
                            borderRadius={32}
                          />
                          <Text
                            numberOfLines={1}
                            style={{
                              fontSize: 12.5,
                              fontWeight: '800',
                              color: theme.colors.text,
                              textAlign: 'center',
                            }}
                          >
                            {art.name}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={{
                              fontFamily: theme.fonts.mono,
                              fontSize: 10,
                              color: theme.colors.muted,
                            }}
                          >
                            {art.genre}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  )}
                </View>
              )}

            {/* Matching Releases */}
            {activeTab !== 'artist' && activeTab !== 'people' && (
              <View style={styles.section}>
                <Text
                  style={[
                    styles.sectionLabel,
                    { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                  ]}
                >
                  {t('discover.releasesSection')}
                </Text>
                {filteredSearchItems.length === 0 ? (
                  <View
                    style={[
                      styles.emptyCard,
                      { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                    ]}
                  >
                    <Text style={{ fontSize: 14, fontWeight: '700', color: theme.colors.text }}>
                      {searching
                        ? t('discover.searchingCatalog')
                        : t('discover.noMatchesTitle', { query: query.trim() })}
                    </Text>
                    {!searching && (
                      <Text style={{ fontSize: 12.5, color: theme.colors.muted, textAlign: 'center' }}>
                        {t('discover.noMatchesBody')}
                      </Text>
                    )}
                  </View>
                ) : (
                  <View style={{ gap: 10 }}>
                    {filteredSearchItems.map((item) => (
                      <View
                        key={item.id}
                        style={[
                          styles.releaseRow,
                          {
                            backgroundColor: theme.colors.surface,
                            borderColor: theme.colors.border,
                          },
                        ]}
                      >
                        <PhysicalMedia
                          format={resolveDefaultFormat(item.kind)}
                          coverSeed={item.coverSeed}
                          coverUrl={item.coverUrl}
                          size={62}
                          previewItem={item}
                        />
                        <Pressable
                          onPress={() =>
                            router.push({ pathname: '/item/[id]', params: { id: item.id } })
                          }
                          style={{ flex: 1, gap: 2 }}
                        >
                          <Text
                            numberOfLines={1}
                            style={{ fontSize: 15, fontWeight: '800', color: theme.colors.text }}
                          >
                            {item.title}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={{ fontSize: 12.5, color: theme.colors.muted }}
                          >
                            {item.artist} · {item.year}
                          </Text>
                          <View style={{ marginTop: 2 }}>
                            {item.communityCount > 0 ? (
                              <HalfStarDisplay rating={item.communityAvg} size={12.5} />
                            ) : (
                              <Text
                                style={{
                                  fontFamily: theme.fonts.mono,
                                  fontSize: 10.5,
                                  color: theme.colors.muted,
                                }}
                              >
                                {item.genre} ·{' '}
                                {item.kind === 'album' ? t('common.album') : t('common.track')}
                              </Text>
                            )}
                          </View>
                        </Pressable>
                        <Pressable
                          onPress={() => void toggleSpinLater(item)}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel={
                            spinLaterItemIds.includes(item.id)
                              ? t('spinLater.removeA11y')
                              : t('spinLater.addA11y')
                          }
                          style={{ padding: 6 }}
                        >
                          <IconBookmark
                            size={16}
                            color={
                              spinLaterItemIds.includes(item.id)
                                ? theme.colors.accent
                                : theme.colors.muted
                            }
                            filled={spinLaterItemIds.includes(item.id)}
                          />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            )}
          </View>
        ) : activeTab === 'people' ? (
          /* PEOPLE TAB PROMPT WHEN QUERY IS EMPTY */
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <Text style={{ fontSize: 15, fontWeight: '800', color: theme.colors.text }}>
              {t('discover.peoplePromptTitle')}
            </Text>
            <Text style={{ fontSize: 13, color: theme.colors.muted, textAlign: 'center' }}>
              {authMode === 'demo'
                ? t('discover.peopleDemoNote')
                : t('discover.peoplePromptBody')}
            </Text>
          </View>
        ) : (
          /* BROWSE MODE: INDEPENDENT & CURATED GENRE CHARTS + ARTISTS */
          <View style={{ gap: 18 }}>
            {/* Genre Pills Bar */}
            <View style={styles.section}>
              <Text
                style={[
                  styles.sectionLabel,
                  { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                ]}
              >
                {t('discover.browseByGenre')}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 7 }}
              >
                {CURATED_GENRES.map((g) => {
                  const active = selectedGenre.id === g.id;
                  return (
                    <Pressable
                      key={g.id}
                      onPress={() => setSelectedGenre(g)}
                      style={[
                        styles.genreChip,
                        {
                          backgroundColor: active ? theme.colors.accentSoft : theme.colors.surface,
                          borderColor: active ? theme.colors.accent : theme.colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontFamily: theme.fonts.mono,
                          fontSize: 11,
                          fontWeight: active ? '800' : '600',
                          color: active ? theme.colors.accent : theme.colors.text,
                        }}
                      >
                        {getGenreLabel(g)}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {genreLoading && topGenreAlbums.length === 0 && topGenreSongs.length === 0 && (
              <View style={{ alignItems: 'center', paddingVertical: 24 }}>
                <ActivityIndicator size="small" color={theme.colors.accent} />
              </View>
            )}

            {/* Artists in Genre */}
            {(activeTab === 'all' || activeTab === 'artist') &&
              (featuredArtists.length > 0 ? (
                <View style={styles.section}>
                  <Text
                    style={[
                      styles.sectionLabel,
                      { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                    ]}
                  >
                    {selectedGenre.id === 'all'
                      ? t('discover.artistsToExplore')
                      : t('discover.genreArtists', { genre: activeGenreLabel.toUpperCase() })}
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.horizontalRow}
                  >
                    {featuredArtists.map((art) => (
                      <Pressable
                        key={art.id}
                        onPress={() =>
                          router.push({
                            pathname: '/artist/[id]',
                            params: { id: art.id, name: art.name },
                          })
                        }
                        style={[
                          styles.artistCard,
                          {
                            backgroundColor: theme.colors.surface,
                            borderColor: theme.colors.border,
                          },
                        ]}
                      >
                        <ProceduralCover
                          seed={art.coverSeed}
                          coverUrl={art.coverUrl}
                          size={64}
                          borderRadius={32}
                        />
                        <Text
                          numberOfLines={1}
                          style={{
                            fontSize: 12.5,
                            fontWeight: '800',
                            color: theme.colors.text,
                            textAlign: 'center',
                          }}
                        >
                          {art.name}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={{
                            fontFamily: theme.fonts.mono,
                            fontSize: 10,
                            color: theme.colors.muted,
                          }}
                        >
                          {art.genre}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              ) : !genreLoading && activeTab === 'artist' ? (
                <View
                  style={[
                    styles.emptyCard,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                  ]}
                >
                  <Text style={{ fontSize: 14, fontWeight: '700', color: theme.colors.text }}>
                    {t('discover.noMatchesTitle', { query: activeGenreLabel })}
                  </Text>
                  <Text style={{ fontSize: 12.5, color: theme.colors.muted, textAlign: 'center' }}>
                    {t('discover.noMatchesBody')}
                  </Text>
                </View>
              ) : null)}

            {/* Top Rated Albums in Selected Genre */}
            {(activeTab === 'all' || activeTab === 'album') && topGenreAlbums.length > 0 && (
              <View style={styles.section}>
                <Text
                  style={[
                    styles.sectionLabel,
                    { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                  ]}
                >
                  {selectedGenre.id === 'all'
                    ? t('discover.topRatedAlbums')
                    : t('discover.topGenreAlbums', { genre: activeGenreLabel.toUpperCase() })}
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalRow}
                >
                  {topGenreAlbums.map((alb, idx) => (
                    <View
                      key={alb.id}
                      style={[
                        styles.chartAlbumTile,
                        {
                          backgroundColor: theme.colors.surface,
                          borderColor: theme.colors.border,
                        },
                      ]}
                    >
                      <View
                        style={{
                          width: '100%',
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: theme.fonts.mono,
                            fontSize: 10,
                            fontWeight: '900',
                            color: idx < 3 ? theme.colors.accent : theme.colors.muted,
                          }}
                        >
                          #{idx + 1}
                        </Text>
                        <Pressable
                          onPress={() => void toggleSpinLater(alb)}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel={
                            spinLaterItemIds.includes(alb.id)
                              ? t('spinLater.removeA11y')
                              : t('spinLater.addA11y')
                          }
                        >
                          <IconBookmark
                            size={14}
                            color={
                              spinLaterItemIds.includes(alb.id)
                                ? theme.colors.accent
                                : theme.colors.muted
                            }
                            filled={spinLaterItemIds.includes(alb.id)}
                          />
                        </Pressable>
                      </View>
                      <PhysicalMedia
                        format={resolveDefaultFormat('album')}
                        coverSeed={alb.coverSeed}
                        coverUrl={alb.coverUrl}
                        size={86}
                        previewItem={alb}
                      />
                      <Pressable
                        onPress={() =>
                          router.push({ pathname: '/item/[id]', params: { id: alb.id } })
                        }
                        style={{ width: '100%', gap: 2 }}
                      >
                        <Text
                          numberOfLines={1}
                          style={{ fontSize: 13, fontWeight: '800', color: theme.colors.text }}
                        >
                          {alb.title}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={{ fontSize: 11.5, color: theme.colors.muted }}
                        >
                          {alb.artist}
                        </Text>
                        {alb.communityCount > 0 ? (
                          <View style={{ marginTop: 2 }}>
                            <HalfStarDisplay rating={alb.communityAvg} size={11} />
                          </View>
                        ) : (
                          <Text
                            style={{
                              fontFamily: theme.fonts.mono,
                              fontSize: 10,
                              color: theme.colors.muted,
                            }}
                          >
                            {alb.year}
                          </Text>
                        )}
                      </Pressable>
                    </View>
                  ))}
                </ScrollView>
              </View>
            )}

            {/* Top Rated Tracks in Selected Genre */}
            {(activeTab === 'all' || activeTab === 'song') && topGenreSongs.length > 0 && (
              <View style={styles.section}>
                <Text
                  style={[
                    styles.sectionLabel,
                    { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                  ]}
                >
                  {selectedGenre.id === 'all'
                    ? t('discover.topRatedTracks')
                    : t('discover.topGenreTracks', { genre: activeGenreLabel.toUpperCase() })}
                </Text>
                <View style={{ gap: 10 }}>
                  {topGenreSongs.map((song, idx) => (
                    <View
                      key={song.id}
                      style={[
                        styles.releaseRow,
                        {
                          backgroundColor: theme.colors.surface,
                          borderColor: theme.colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontFamily: theme.fonts.mono,
                          fontSize: 12.5,
                          fontWeight: '900',
                          color: idx < 3 ? theme.colors.accent : theme.colors.muted,
                          width: 22,
                        }}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </Text>
                      <PhysicalMedia
                        format={resolveDefaultFormat('song')}
                        coverSeed={song.coverSeed}
                        coverUrl={song.coverUrl}
                        size={58}
                        previewItem={song}
                      />
                      <Pressable
                        onPress={() =>
                          router.push({ pathname: '/item/[id]', params: { id: song.id } })
                        }
                        style={{ flex: 1, gap: 2 }}
                      >
                        <Text
                          numberOfLines={1}
                          style={{ fontSize: 14.5, fontWeight: '800', color: theme.colors.text }}
                        >
                          {song.title}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={{ fontSize: 12.5, color: theme.colors.muted }}
                        >
                          {song.artist}
                        </Text>
                        {song.communityCount > 0 ? (
                          <HalfStarDisplay rating={song.communityAvg} size={12} />
                        ) : (
                          <Text
                            style={{
                              fontFamily: theme.fonts.mono,
                              fontSize: 10.5,
                              color: theme.colors.muted,
                            }}
                          >
                            {song.durationLabel} · {song.year}
                          </Text>
                        )}
                      </Pressable>
                      <Pressable
                        onPress={() => void toggleSpinLater(song)}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={
                          spinLaterItemIds.includes(song.id)
                            ? t('spinLater.removeA11y')
                            : t('spinLater.addA11y')
                        }
                        style={{ padding: 6 }}
                      >
                        <IconBookmark
                          size={16}
                          color={
                            spinLaterItemIds.includes(song.id)
                              ? theme.colors.accent
                              : theme.colors.muted
                          }
                          filled={spinLaterItemIds.includes(song.id)}
                        />
                      </Pressable>
                    </View>
                  ))}
                </View>
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    padding: 14,
    gap: 14,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  tabRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  tabChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  errorBanner: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  retryBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
  },
  section: {
    gap: 10,
  },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  genreChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  horizontalRow: {
    gap: 10,
    paddingRight: 4,
  },
  personRow: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  artistCard: {
    width: 112,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    alignItems: 'center',
    gap: 6,
  },
  chartAlbumTile: {
    width: 150,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    alignItems: 'center',
    gap: 7,
  },
  releaseRow: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    gap: 6,
  },
});
