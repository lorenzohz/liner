import React, { useEffect, useMemo, useState } from 'react';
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
import { router } from 'expo-router';
import {
  IconBookmark,
  IconChevronLeft,
  IconChevronRight,
  IconEdit,
  IconGlobe,
  IconList,
  IconLock,
  IconPlus,
  IconSettings,
} from '@/components/icons/LinerIcons';
import { AVATAR_BORDERS, normalizeAvatarBorderId } from '@/components/media/AvatarBorders';
import { HoloAvatarDisc } from '@/components/media/HoloAvatarDisc';
import { LinerHeader } from '@/components/layout/LinerHeader';
import { PhysicalMedia } from '@/components/media/PhysicalMedia';
import { ProceduralCover } from '@/components/media/ProceduralCover';
import { CommentsModal } from '@/components/review/CommentsModal';
import { RatingHistogram } from '@/components/review/RatingHistogram';
import { ReviewCard } from '@/components/review/ReviewCard';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { useTranslation } from '@/i18n/useTranslation';
import { pickAndUploadAvatar, removeAvatar } from '@/services/avatarService';
import { deterministicSeed, searchOpenArtists } from '@/services/music/openCatalogSearch';
import { resolveCatalogItem, useLinerStore } from '@/store/useLinerStore';
import { useLinerTheme } from '@/theme/ThemeProvider';
import { ADVANCED_ACCENT_SWATCHES } from '@/theme/tokens';
import type { AvatarBorderId, FavoriteArtist, Review } from '@/types/liner';

/**
 * Customizable User Profile Screen (1-tap from LinerHeader right avatar).
 * Includes synced photo & pure-SVG border picker, Top 4 picker with search & reorder,
 * Shelf ↔ Vinyl/CD Binder library, personal Reviews with Edit/Delete, and Collections.
 */
export default function ProfileScreen() {
  const theme = useLinerTheme();
  const { t, locale, formatNumber } = useTranslation();
  const { isDesktop } = useResponsiveLayout();

  const [editingProfile, setEditingProfile] = useState(false);
  const [editingTopFour, setEditingTopFour] = useState(false);
  const [topFourSearch, setTopFourSearch] = useState('');
  const [editingFavArtists, setEditingFavArtists] = useState(false);
  const [favArtistSearch, setFavArtistSearch] = useState('');
  const [favArtistResults, setFavArtistResults] = useState<FavoriteArtist[]>([]);
  const [searchingFavArtists, setSearchingFavArtists] = useState(false);
  const [creatingCollection, setCreatingCollection] = useState(false);
  const [activeTab, setActiveTab] = useState<'crate' | 'reviews'>('crate');
  const [commentReview, setCommentReview] = useState<Review | null>(null);

  const [draftName, setDraftName] = useState('');
  const [draftHandle, setDraftHandle] = useState('');
  const [draftBio, setDraftBio] = useState('');
  const [draftTags, setDraftTags] = useState('');
  const [draftRingColor, setDraftRingColor] = useState<string | null>(null);
  const [draftBorderId, setDraftBorderId] = useState<AvatarBorderId>('none');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [newColTitle, setNewColTitle] = useState('');
  const [newColDesc, setNewColDesc] = useState('');
  const [newColPublic, setNewColPublic] = useState(true);

  const authMode = useLinerStore((s) => s.authMode);
  const authUserId = useLinerStore((s) => s.authUserId);
  const profile = useLinerStore((s) => s.profile);
  const catalog = useLinerStore((s) => s.catalog);
  const itemIdAliases = useLinerStore((s) => s.itemIdAliases);
  const reviews = useLinerStore((s) => s.reviews);
  const collections = useLinerStore((s) => s.collections);
  const spinLaterItemIds = useLinerStore((s) => s.spinLaterItemIds);
  const pendingFollowRequests = useLinerStore((s) => s.pendingFollowRequests);
  const updateProfile = useLinerStore((s) => s.updateProfile);
  const togglePinInTopFour = useLinerStore((s) => s.togglePinInTopFour);
  const toggleFavoriteArtist = useLinerStore((s) => s.toggleFavoriteArtist);
  const toggleSpinLater = useLinerStore((s) => s.toggleSpinLater);
  const setTopFourItems = useLinerStore((s) => s.setTopFourItems);
  const createCollection = useLinerStore((s) => s.createCollection);
  const resolveDefaultFormat = useLinerStore((s) => s.resolveDefaultFormat);
  const toggleLike = useLinerStore((s) => s.toggleLike);
  const deleteReview = useLinerStore((s) => s.deleteReview);

  const ownReviews = useMemo(() => reviews.filter((r) => r.isOwn), [reviews]);

  const favoriteArtists = useMemo(
    () => profile.favoriteArtists ?? [],
    [profile.favoriteArtists]
  );

  const localArtistSuggestions = useMemo(() => {
    const map = new Map<string, FavoriteArtist>();
    for (const c of catalog) {
      const key = c.artist.toLowerCase();
      if (!key || map.has(key)) continue;
      map.set(key, {
        id: c.artistId || `name:${c.artist}`,
        name: c.artist,
        genre: c.genre,
        coverUrl: c.coverUrl,
        coverSeed: c.coverSeed || deterministicSeed(c.artist),
      });
    }
    return Array.from(map.values()).slice(0, 12);
  }, [catalog]);

  useEffect(() => {
    if (!editingFavArtists) return;
    const q = favArtistSearch.trim();
    if (q.length < 2) {
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      setSearchingFavArtists(true);
      void searchOpenArtists(q)
        .then((res) => {
          if (cancelled) return;
          setFavArtistResults(
            res.map((a) => ({
              id: a.id,
              name: a.name,
              genre: a.genre,
              coverUrl: a.coverUrl,
              coverSeed: a.coverSeed,
            }))
          );
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setSearchingFavArtists(false);
        });
    }, 320);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [editingFavArtists, favArtistSearch]);

  const displayedArtistChoices =
    favArtistSearch.trim().length >= 2 ? favArtistResults : localArtistSuggestions;

  const spinLaterItems = useMemo(() => {
    const out = [];
    const seen = new Set<string>();
    for (const id of spinLaterItemIds) {
      const resolved = resolveCatalogItem(catalog, itemIdAliases, id);
      if (resolved && !seen.has(resolved.id)) {
        seen.add(resolved.id);
        out.push(resolved);
      }
    }
    return out;
  }, [spinLaterItemIds, catalog, itemIdAliases]);

  const shelvedItemIds = useMemo(() => {
    const ids = new Set<string>(profile.topFourItemIds);
    ownReviews.forEach((r) => ids.add(r.itemId));
    collections.forEach((c) => c.itemIds.forEach((id) => ids.add(id)));
    return Array.from(ids);
  }, [ownReviews, profile.topFourItemIds, collections]);

  const userHistogram = useMemo(() => {
    const counts = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    ownReviews.forEach((r) => {
      if (r.rating !== null) {
        const idx = Math.min(9, Math.max(0, Math.round(r.rating * 2) - 1));
        counts[idx] += 1;
      }
    });
    return counts;
  }, [ownReviews]);

  const avgScore = useMemo(() => {
    const scored = ownReviews.filter((r) => r.rating !== null);
    if (scored.length === 0) return 0;
    return scored.reduce((acc, r) => acc + (r.rating ?? 0), 0) / scored.length;
  }, [ownReviews]);

  const topFourItems = useMemo(() => {
    const pinned = profile.topFourItemIds
      .map((id) => resolveCatalogItem(catalog, itemIdAliases, id))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    if (pinned.length > 0) return pinned;
    const seen = new Set<string>();
    const recent = [];
    for (const r of ownReviews) {
      const resolved = resolveCatalogItem(catalog, itemIdAliases, r.itemId);
      if (resolved && !seen.has(resolved.id)) {
        seen.add(resolved.id);
        recent.push(resolved);
        if (recent.length === 4) break;
      }
    }
    return recent;
  }, [profile.topFourItemIds, catalog, itemIdAliases, ownReviews]);

  const filteredTopFourCatalog = useMemo(() => {
    const q = topFourSearch.trim().toLowerCase();
    if (!q) return catalog.slice(0, 24);
    return catalog
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) || item.artist.toLowerCase().includes(q)
      )
      .slice(0, 24);
  }, [catalog, topFourSearch]);

  const openEditProfile = () => {
    setSaveError(null);
    setPhotoError(null);
    setDraftName(profile.displayName);
    setDraftHandle(profile.handle);
    setDraftBio(profile.bio);
    setDraftTags(profile.vibeTags.join(', '));
    setDraftRingColor(profile.customAccent ?? null);
    setDraftBorderId(normalizeAvatarBorderId(profile.avatarBorderId));
    setEditingProfile(true);
  };

  const handlePickPhoto = async () => {
    setPhotoError(null);
    setPhotoBusy(true);
    try {
      const res = await pickAndUploadAvatar({
        authMode,
        userId: authUserId,
        locale,
      });
      if (!res.ok) {
        setPhotoError(res.error || t('avatar.errUpload'));
        return;
      }
      if (!res.canceled && res.avatarUrl !== undefined) {
        const upRes = await updateProfile({ avatarUrl: res.avatarUrl });
        if (!upRes.ok) {
          setPhotoError(upRes.error || t('avatar.errUpload'));
        }
      }
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleRemovePhoto = async () => {
    setPhotoError(null);
    setPhotoBusy(true);
    try {
      const res = await removeAvatar({
        authMode,
        userId: authUserId,
        locale,
      });
      if (!res.ok) {
        setPhotoError(res.error || t('avatar.errRemove'));
        return;
      }
      await updateProfile({ avatarUrl: null });
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleSelectBorder = async (borderId: AvatarBorderId) => {
    setDraftBorderId(borderId);
    setSaveError(null);
    const res = await updateProfile({ avatarBorderId: borderId });
    if (!res.ok) {
      setSaveError(res.error || t('profile.errUpdateFailed'));
    }
  };

  const handleSaveProfile = async () => {
    setSaveError(null);
    const parsedTags = draftTags
      .split(',')
      .map((tItem) => tItem.trim())
      .filter(Boolean)
      .map((tItem) => (tItem.startsWith('#') ? tItem : `#${tItem}`))
      .slice(0, 5);

    const cleanHandle = draftHandle
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '')
      .slice(0, 24);

    if (cleanHandle.length < 2) {
      setSaveError(t('profile.errHandleShort'));
      return;
    }

    const res = await updateProfile({
      displayName: draftName.trim().slice(0, 40) || cleanHandle,
      handle: cleanHandle,
      bio: draftBio.trim().slice(0, 200),
      vibeTags: parsedTags,
      customAccent: draftRingColor,
      avatarBorderId: draftBorderId,
    });

    if (!res.ok) {
      setSaveError(res.error || t('profile.errUpdateFailed'));
      return;
    }
    setEditingProfile(false);
  };

  const moveTopFourLeft = (itemId: string) => {
    const resolvedTarget = itemIdAliases[itemId] || itemId;
    const idx = profile.topFourItemIds.findIndex(
      (id) => id === itemId || id === resolvedTarget || itemIdAliases[id] === resolvedTarget
    );
    if (idx <= 0) return;
    const next = [...profile.topFourItemIds];
    const tmp = next[idx - 1];
    next[idx - 1] = next[idx];
    next[idx] = tmp;
    setTopFourItems(next);
  };

  const activeBorderPreview = editingProfile
    ? draftBorderId
    : normalizeAvatarBorderId(profile.avatarBorderId);
  const activeRingPreview =
    (editingProfile ? draftRingColor : profile.customAccent) || theme.colors.accent;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      {isDesktop && <LinerHeader />}
      {/* Clean Top Bar: Back + Handle + Settings Gear with Follow Request Badge */}
      <View
        style={[
          styles.header,
          { backgroundColor: theme.colors.bgElevated, borderBottomColor: theme.colors.border },
          isDesktop && { maxWidth: 1080, width: '100%', alignSelf: 'center', paddingHorizontal: 24 },
        ]}
      >
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          hitSlop={10}
          style={styles.backRow}
        >
          <IconChevronLeft size={20} color={theme.colors.accent} />
          <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '700', color: theme.colors.accent }}>
            {t('common.back')}
          </Text>
        </Pressable>

        <Text
          numberOfLines={1}
          style={{
            fontFamily: theme.fonts.mono,
            fontSize: 12.5,
            fontWeight: '800',
            color: theme.colors.text,
            flexShrink: 1,
          }}
        >
          @{profile.handle}
        </Text>

        <Pressable
          onPress={() => router.push('/settings')}
          hitSlop={10}
          style={[
            styles.gearBtn,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          ]}
          accessibilityRole="button"
          accessibilityLabel={t('profile.openSettingsA11y')}
        >
          <IconSettings size={18} color={theme.colors.text} />
          {pendingFollowRequests.length > 0 && (
            <View
              pointerEvents="none"
              style={[
                styles.gearBadge,
                { backgroundColor: theme.colors.accent, borderColor: theme.colors.bgElevated },
              ]}
            >
              <Text style={styles.gearBadgeText}>
                {pendingFollowRequests.length > 9 ? '9+' : String(pendingFollowRequests.length)}
              </Text>
            </View>
          )}
        </Pressable>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            isDesktop && {
              maxWidth: 1080,
              width: '100%',
              alignSelf: 'center',
              paddingHorizontal: 24,
              paddingTop: 22,
            },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Pending Follow Requests Banner */}
          {pendingFollowRequests.length > 0 && (
            <Pressable
              onPress={() => router.push('/settings')}
              style={[
                styles.pendingBanner,
                { backgroundColor: theme.colors.accentSoft, borderColor: theme.colors.accent },
              ]}
            >
              <Text style={{ fontSize: 12.5, fontWeight: '800', color: theme.colors.text, flex: 1 }}>
                {t('profile.pendingRequestsBanner', { count: pendingFollowRequests.length })}
              </Text>
              <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11, fontWeight: '800', color: theme.colors.accent }}>
                {t('profile.reviewInSettings')}
              </Text>
            </Pressable>
          )}

          {/* Customizable Profile Card */}
          <View
            style={[
              styles.card,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <View style={styles.profileRow}>
              <HoloAvatarDisc
                initial={profile.displayName || profile.handle}
                size={68}
                ringColor={activeRingPreview}
                avatarUrl={profile.avatarUrl}
                borderId={activeBorderPreview}
              />
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <View style={styles.nameRow}>
                  <Text
                    numberOfLines={1}
                    style={{ fontSize: 18, fontWeight: '900', color: theme.colors.text, flexShrink: 1 }}
                  >
                    {profile.displayName}
                  </Text>
                  <Pressable
                    onPress={editingProfile ? () => setEditingProfile(false) : openEditProfile}
                    style={[
                      styles.editPill,
                      { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
                    ]}
                  >
                    <IconEdit size={12} color={theme.colors.text} />
                    <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.colors.text }}>
                      {editingProfile ? t('common.cancel') : t('common.edit')}
                    </Text>
                  </Pressable>
                </View>

                {profile.bio ? (
                  <Text style={{ fontSize: 13, color: theme.colors.muted, lineHeight: 19 }}>
                    {profile.bio}
                  </Text>
                ) : (
                  <Text style={{ fontSize: 12.5, color: theme.colors.muted, fontStyle: 'italic' }}>
                    {t('profile.bioPlaceholderHint')}
                  </Text>
                )}

                {profile.vibeTags.length > 0 && (
                  <View style={styles.tagsWrap}>
                    {profile.vibeTags.map((tag) => (
                      <View
                        key={tag}
                        style={[
                          styles.tagPill,
                          {
                            backgroundColor: theme.colors.surfaceAlt,
                            borderColor: theme.colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontFamily: theme.fonts.mono,
                            fontSize: 10.5,
                            color: theme.colors.muted,
                          }}
                        >
                          {tag}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </View>

            {/* Inline Full Profile Customization Form */}
            {editingProfile && (
              <View style={[styles.editForm, { borderTopColor: theme.colors.border }]}>
                {/* Profile Photo Picker */}
                <View style={{ gap: 6 }}>
                  <Text style={[styles.fieldLabel, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
                    {t('profile.photoLabel')}
                  </Text>
                  <View style={styles.photoActionRow}>
                    <Pressable
                      onPress={() => void handlePickPhoto()}
                      disabled={photoBusy}
                      style={[
                        styles.photoBtn,
                        { backgroundColor: theme.colors.accentSoft, borderColor: theme.colors.accent },
                      ]}
                    >
                      {photoBusy ? (
                        <ActivityIndicator size="small" color={theme.colors.accent} />
                      ) : (
                        <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11, fontWeight: '800', color: theme.colors.accent }}>
                          {t('profile.changePhoto')}
                        </Text>
                      )}
                    </Pressable>

                    {profile.avatarUrl ? (
                      <Pressable
                        onPress={() => void handleRemovePhoto()}
                        disabled={photoBusy}
                        style={[
                          styles.photoBtn,
                          { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
                        ]}
                      >
                        <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11, fontWeight: '800', color: theme.colors.danger }}>
                          {t('profile.removePhoto')}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>

                  {photoBusy && (
                    <Text style={{ fontSize: 11, color: theme.colors.muted }}>
                      {t('profile.uploadingPhoto')}
                    </Text>
                  )}
                  {photoError && (
                    <Text style={{ fontSize: 11.5, color: theme.colors.danger }}>{photoError}</Text>
                  )}
                  {authMode !== 'authenticated' && (
                    <Text style={{ fontSize: 11, color: theme.colors.muted }}>
                      {t('profile.photoDemoHint')}
                    </Text>
                  )}
                </View>

                {/* Live Pure-SVG Discord-Style Avatar Border Picker (Zero Unlock Gates) */}
                <View style={{ gap: 6 }}>
                  <Text style={[styles.fieldLabel, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
                    {t('profile.borderLabel')}
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
                  >
                    {AVATAR_BORDERS.map((b) => {
                      const active = draftBorderId === b.id;
                      return (
                        <Pressable
                          key={b.id}
                          onPress={() => void handleSelectBorder(b.id)}
                          style={[
                            styles.borderOptionCard,
                            {
                              backgroundColor: active ? theme.colors.accentSoft : theme.colors.surfaceAlt,
                              borderColor: active ? theme.colors.accent : theme.colors.border,
                            },
                          ]}
                        >
                          <HoloAvatarDisc
                            initial={draftName || profile.displayName || profile.handle}
                            size={44}
                            avatarUrl={profile.avatarUrl}
                            borderId={b.id}
                            ringColor={draftRingColor || theme.colors.accent}
                          />
                          <Text
                            numberOfLines={1}
                            style={{
                              fontFamily: theme.fonts.mono,
                              fontSize: 9.5,
                              fontWeight: '800',
                              color: active ? theme.colors.accent : theme.colors.text,
                            }}
                          >
                            {t(b.labelKey)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>

                <View style={styles.fieldRow}>
                  <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                    <Text style={[styles.fieldLabel, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
                      {t('profile.displayNameLabel')}
                    </Text>
                    <TextInput
                      value={draftName}
                      onChangeText={setDraftName}
                      maxLength={40}
                      placeholder={t('profile.displayNamePlaceholder')}
                      placeholderTextColor={theme.colors.muted}
                      style={[
                        styles.input,
                        {
                          backgroundColor: theme.colors.surfaceAlt,
                          borderColor: theme.colors.border,
                          color: theme.colors.text,
                        },
                      ]}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                    <Text style={[styles.fieldLabel, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
                      {t('profile.handleLabel')}
                    </Text>
                    <TextInput
                      value={draftHandle}
                      onChangeText={setDraftHandle}
                      autoCapitalize="none"
                      autoCorrect={false}
                      maxLength={24}
                      placeholder={t('profile.handlePlaceholder')}
                      placeholderTextColor={theme.colors.muted}
                      style={[
                        styles.input,
                        {
                          backgroundColor: theme.colors.surfaceAlt,
                          borderColor: theme.colors.border,
                          color: theme.colors.text,
                        },
                      ]}
                    />
                  </View>
                </View>

                <View style={{ gap: 4 }}>
                  <Text style={[styles.fieldLabel, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
                    {t('profile.bioLabel')}
                  </Text>
                  <TextInput
                    value={draftBio}
                    onChangeText={setDraftBio}
                    multiline
                    maxLength={200}
                    placeholder={t('profile.bioPlaceholder')}
                    placeholderTextColor={theme.colors.muted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.colors.surfaceAlt,
                        borderColor: theme.colors.border,
                        color: theme.colors.text,
                        minHeight: 58,
                      },
                    ]}
                  />
                </View>

                <View style={{ gap: 4 }}>
                  <Text style={[styles.fieldLabel, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
                    {t('profile.vibeTagsLabel')}
                  </Text>
                  <TextInput
                    value={draftTags}
                    onChangeText={setDraftTags}
                    maxLength={100}
                    placeholder={t('profile.vibeTagsPlaceholder')}
                    placeholderTextColor={theme.colors.muted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.colors.surfaceAlt,
                        borderColor: theme.colors.border,
                        color: theme.colors.text,
                      },
                    ]}
                  />
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={[styles.fieldLabel, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
                    {t('profile.ringTintLabel')}
                  </Text>
                  <View style={styles.swatchRow}>
                    {ADVANCED_ACCENT_SWATCHES.map((sw) => {
                      const active = (draftRingColor || theme.colors.accent) === sw.hex;
                      return (
                        <Pressable
                          key={sw.id}
                          onPress={() => setDraftRingColor(sw.hex)}
                          style={[
                            styles.swatch,
                            {
                              backgroundColor: sw.hex,
                              borderColor: active ? theme.colors.text : 'transparent',
                            },
                          ]}
                        />
                      );
                    })}
                  </View>
                </View>

                {saveError && (
                  <Text style={{ fontSize: 12, color: theme.colors.danger }}>{saveError}</Text>
                )}

                <Pressable
                  onPress={() => void handleSaveProfile()}
                  style={[styles.primaryBtn, { backgroundColor: theme.colors.accent }]}
                >
                  <Text style={{ fontFamily: theme.fonts.mono, fontSize: 12, fontWeight: '800', color: '#fff' }}>
                    {t('profile.saveProfileBtn')}
                  </Text>
                </Pressable>
              </View>
            )}

            {/* Metrics Bar (Followers & Following open interactive lists!) */}
            <View style={styles.statsRow}>
              {(
                [
                  { key: 'shelved', val: formatNumber(shelvedItemIds.length), label: t('common.shelved') },
                  { key: 'reviews', val: formatNumber(ownReviews.length), label: t('common.reviews') },
                  { key: 'avg', val: avgScore > 0 ? avgScore.toFixed(1) : '—', label: t('common.avg') },
                  {
                    key: 'followers',
                    val: formatNumber(profile.followersCount),
                    label: t('common.followers'),
                    onPress: () =>
                      router.push({
                        pathname: '/follows',
                        params: {
                          tab: 'followers',
                          userId: authUserId || profile.id,
                          handle: profile.handle,
                        },
                      }),
                  },
                  {
                    key: 'following',
                    val: formatNumber(profile.followingCount),
                    label: t('common.followingCount'),
                    onPress: () =>
                      router.push({
                        pathname: '/follows',
                        params: {
                          tab: 'following',
                          userId: authUserId || profile.id,
                          handle: profile.handle,
                        },
                      }),
                  },
                ] as { key: string; val: string; label: string; onPress?: () => void }[]
              ).map((st) => {
                const BoxComp = st.onPress ? Pressable : View;
                return (
                  <BoxComp
                    key={st.key}
                    onPress={st.onPress}
                    style={[
                      styles.statBox,
                      {
                        backgroundColor: theme.colors.surfaceAlt,
                        borderWidth: st.onPress ? 1 : 0,
                        borderColor: st.onPress ? theme.colors.border : 'transparent',
                      },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 13.5,
                        fontWeight: '900',
                        color: st.onPress ? theme.colors.accent : theme.colors.text,
                      }}
                    >
                      {st.val}
                    </Text>
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 8.5,
                        color: theme.colors.muted,
                        textAlign: 'center',
                      }}
                    >
                      {st.label}
                    </Text>
                  </BoxComp>
                );
              })}
            </View>

            <RatingHistogram buckets={userHistogram} label={t('profile.ratingDistLabel')} />
          </View>

          {/* Profile Content Tabs: Crate & Lists vs Your Reviews */}
          <View
            style={[
              styles.tabSwitch,
              { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
            ]}
          >
            {(
              [
                { id: 'crate', label: t('profile.tabCrate') },
                { id: 'reviews', label: t('profile.tabReviews', { count: ownReviews.length }) },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <Pressable
                  key={tab.id}
                  onPress={() => setActiveTab(tab.id)}
                  style={[
                    styles.tabBtn,
                    { backgroundColor: active ? theme.colors.accent : 'transparent' },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 11.5,
                      fontWeight: '800',
                      color: active ? theme.colors.accentText : theme.colors.muted,
                    }}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {activeTab === 'crate' ? (
            <>
              {/* Favorite Artists Section + Live Artist Picker */}
              <View style={styles.sectionHeader}>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.sectionLabel,
                    { fontFamily: theme.fonts.mono, color: theme.colors.muted, flexShrink: 1 },
                  ]}
                >
                  {t('profile.favoriteArtistsTitle')}
                </Text>
                <Pressable onPress={() => setEditingFavArtists((prev) => !prev)} hitSlop={8}>
                  <Text
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 10.5,
                      fontWeight: '800',
                      color: theme.colors.accent,
                    }}
                  >
                    {editingFavArtists ? t('common.done') : t('common.customize')}
                  </Text>
                </Pressable>
              </View>

              {editingFavArtists && (
                <View
                  style={[
                    styles.card,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.accent },
                  ]}
                >
                  <Text style={{ fontSize: 12.5, color: theme.colors.muted }}>
                    {t('profile.favoriteArtistsHint')}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <TextInput
                      value={favArtistSearch}
                      onChangeText={(txt) => {
                        setFavArtistSearch(txt);
                        if (txt.trim().length < 2) setFavArtistResults([]);
                      }}
                      placeholder={t('profile.favoriteArtistsSearchPlaceholder')}
                      placeholderTextColor={theme.colors.muted}
                      style={[
                        styles.input,
                        {
                          flex: 1,
                          backgroundColor: theme.colors.surfaceAlt,
                          borderColor: theme.colors.border,
                          color: theme.colors.text,
                        },
                      ]}
                    />
                    {searchingFavArtists && (
                      <ActivityIndicator size="small" color={theme.colors.accent} />
                    )}
                  </View>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8 }}
                  >
                    {displayedArtistChoices.map((art) => {
                      const featured = favoriteArtists.some(
                        (a) =>
                          a.id.toLowerCase() === art.id.toLowerCase() ||
                          a.name.toLowerCase() === art.name.toLowerCase()
                      );
                      return (
                        <Pressable
                          key={art.id}
                          onPress={() => void toggleFavoriteArtist(art)}
                          style={[
                            styles.topPickChip,
                            {
                              backgroundColor: featured
                                ? theme.colors.accentSoft
                                : theme.colors.surfaceAlt,
                              borderColor: featured ? theme.colors.accent : theme.colors.border,
                            },
                          ]}
                        >
                          <ProceduralCover
                            seed={art.coverSeed}
                            coverUrl={art.coverUrl}
                            size={30}
                            borderRadius={15}
                          />
                          <Text
                            numberOfLines={1}
                            style={{
                              fontSize: 12,
                              fontWeight: '700',
                              color: featured ? theme.colors.accent : theme.colors.text,
                              maxWidth: 110,
                            }}
                          >
                            {art.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              )}

              {favoriteArtists.length === 0 ? (
                <Pressable
                  onPress={() => setEditingFavArtists(true)}
                  style={[
                    styles.card,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.border,
                      paddingVertical: 14,
                      alignItems: 'center',
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12.5, color: theme.colors.muted, textAlign: 'center' }}>
                    {t('profile.favoriteArtistsEmpty')}
                  </Text>
                </Pressable>
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 10, paddingRight: 4 }}
                >
                  {favoriteArtists.map((art) => (
                    <Pressable
                      key={art.id}
                      onPress={() =>
                        router.push({
                          pathname: '/artist/[id]',
                          params: { id: art.id, name: art.name },
                        })
                      }
                      style={[
                        styles.card,
                        {
                          width: 98,
                          padding: 10,
                          alignItems: 'center',
                          gap: 6,
                          backgroundColor: theme.colors.surface,
                          borderColor: theme.colors.border,
                        },
                      ]}
                    >
                      <ProceduralCover
                        seed={art.coverSeed}
                        coverUrl={art.coverUrl}
                        size={52}
                        borderRadius={26}
                      />
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: 11.5,
                          fontWeight: '800',
                          color: theme.colors.text,
                          textAlign: 'center',
                        }}
                      >
                        {art.name}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              )}

              {/* Top 4 Shelf Section + Customize Top 4 */}
              <View style={styles.sectionHeader}>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.sectionLabel,
                    { fontFamily: theme.fonts.mono, color: theme.colors.muted, flexShrink: 1 },
                  ]}
                >
                  {t('profile.topFourTitle')}
                </Text>
                <Pressable onPress={() => setEditingTopFour((prev) => !prev)} hitSlop={8}>
                  <Text
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 10.5,
                      fontWeight: '800',
                      color: theme.colors.accent,
                    }}
                  >
                    {editingTopFour ? t('common.done') : t('common.customize')}
                  </Text>
                </Pressable>
              </View>

              {editingTopFour && (
                <View
                  style={[
                    styles.card,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.accent },
                  ]}
                >
                  <Text style={{ fontSize: 12.5, color: theme.colors.muted }}>
                    {t('profile.topFourHint')}
                  </Text>
                  <TextInput
                    value={topFourSearch}
                    onChangeText={setTopFourSearch}
                    placeholder={t('profile.topFourSearchPlaceholder')}
                    placeholderTextColor={theme.colors.muted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.colors.surfaceAlt,
                        borderColor: theme.colors.border,
                        color: theme.colors.text,
                      },
                    ]}
                  />
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {filteredTopFourCatalog.map((item) => {
                      const resolvedId = itemIdAliases[item.id] || item.id;
                      const pinned =
                        profile.topFourItemIds.includes(item.id) ||
                        profile.topFourItemIds.includes(resolvedId);
                      return (
                        <Pressable
                          key={item.id}
                          onPress={() => togglePinInTopFour(item.id)}
                          style={[
                            styles.topPickChip,
                            {
                              backgroundColor: pinned
                                ? theme.colors.accentSoft
                                : theme.colors.surfaceAlt,
                              borderColor: pinned ? theme.colors.accent : theme.colors.border,
                            },
                          ]}
                        >
                          <ProceduralCover
                            seed={item.coverSeed}
                            coverUrl={item.coverUrl}
                            size={34}
                            borderRadius={5}
                          />
                          <Text
                            numberOfLines={1}
                            style={{
                              fontSize: 12,
                              fontWeight: '700',
                              color: pinned ? theme.colors.accent : theme.colors.text,
                              maxWidth: 110,
                            }}
                          >
                            {item.title}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              )}

              {topFourItems.length === 0 ? (
                <Pressable
                  onPress={() => router.push('/(tabs)/discover')}
                  style={[
                    styles.card,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.border,
                      alignItems: 'center',
                      paddingVertical: 24,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 14, fontWeight: '800', color: theme.colors.text }}>
                    {t('profile.topFourEmptyTitle')}
                  </Text>
                  <Text
                    style={{
                      fontSize: 12.5,
                      color: theme.colors.muted,
                      textAlign: 'center',
                    }}
                  >
                    {t('profile.topFourEmptyBody')}
                  </Text>
                </Pressable>
              ) : (
                <View style={styles.gridTwo}>
                  {topFourItems.map((item) => {
                    const ownRev = ownReviews.find(
                      (r) =>
                        r.itemId === item.id ||
                        itemIdAliases[r.itemId] === item.id
                    );
                    const fmt = ownRev ? ownRev.format : resolveDefaultFormat(item.kind);
                    const score =
                      ownRev?.rating ?? (item.communityCount > 0 ? item.communityAvg : null);
                    const pinIndex = profile.topFourItemIds.findIndex(
                      (id) =>
                        id === item.id || itemIdAliases[id] === item.id
                    );
                    const canMoveLeft = editingTopFour && pinIndex > 0;
                    return (
                      <View
                        key={item.id}
                        style={[
                          styles.shelfCard,
                          {
                            backgroundColor: theme.colors.surface,
                            borderColor: theme.colors.border,
                          },
                        ]}
                      >
                        <PhysicalMedia
                          format={fmt}
                          coverSeed={item.coverSeed}
                          coverUrl={item.coverUrl}
                          size={72}
                          previewItem={item}
                        />
                        <Pressable
                          onPress={() =>
                            router.push({ pathname: '/item/[id]', params: { id: item.id } })
                          }
                          style={{ width: '100%', alignItems: 'center', marginTop: 4 }}
                        >
                          <Text
                            numberOfLines={1}
                            style={{ fontSize: 13, fontWeight: '800', color: theme.colors.text }}
                          >
                            {item.title}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={{
                              fontFamily: theme.fonts.mono,
                              fontSize: 10.5,
                              fontWeight: '700',
                              color: score ? theme.colors.accent : theme.colors.muted,
                            }}
                          >
                            {score ? `${score.toFixed(1)} ★` : item.artist}
                          </Text>
                        </Pressable>

                        {canMoveLeft && (
                          <Pressable
                            onPress={() => moveTopFourLeft(item.id)}
                            style={[styles.reorderBtn, { backgroundColor: theme.colors.surfaceAlt }]}
                          >
                            <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10, color: theme.colors.accent }}>
                              {t('profile.moveLeft')}
                            </Text>
                          </Pressable>
                        )}
                      </View>
                    );
                  })}
                </View>
              )}

              {/* Spin Later Queue Section */}
              {spinLaterItems.length > 0 && (
                <>
                  <View style={styles.sectionHeader}>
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
                        fontSize: 10.5,
                        fontWeight: '800',
                        color: theme.colors.accent,
                      }}
                    >
                      {t('spinLater.count', { count: spinLaterItems.length })}
                    </Text>
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 10, paddingRight: 4 }}
                  >
                    {spinLaterItems.map((item) => (
                      <View
                        key={item.id}
                        style={[
                          styles.card,
                          {
                            width: 146,
                            padding: 10,
                            alignItems: 'center',
                            gap: 6,
                            backgroundColor: theme.colors.surface,
                            borderColor: theme.colors.border,
                            position: 'relative',
                          },
                        ]}
                      >
                        <Pressable
                          onPress={() => void toggleSpinLater(item)}
                          hitSlop={8}
                          style={{ position: 'absolute', top: 8, right: 8, zIndex: 10 }}
                          accessibilityRole="button"
                          accessibilityLabel={t('spinLater.removeA11y')}
                        >
                          <IconBookmark size={14} color={theme.colors.accent} filled />
                        </Pressable>
                        <PhysicalMedia
                          format={resolveDefaultFormat(item.kind)}
                          coverSeed={item.coverSeed}
                          coverUrl={item.coverUrl}
                          size={72}
                          previewItem={item}
                        />
                        <Pressable
                          onPress={() =>
                            router.push({ pathname: '/item/[id]', params: { id: item.id } })
                          }
                          style={{ width: '100%', alignItems: 'center', gap: 1 }}
                        >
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
                        </Pressable>
                      </View>
                    ))}
                  </ScrollView>
                </>
              )}

              {/* Collections Section */}
              <View style={styles.sectionHeader}>
                <Text
                  style={[
                    styles.sectionLabel,
                    { fontFamily: theme.fonts.mono, color: theme.colors.muted },
                  ]}
                >
                  {t('profile.collectionsTitle', { count: collections.length })}
                </Text>
                <Pressable
                  onPress={() => setCreatingCollection((prev) => !prev)}
                  style={styles.inlineAction}
                >
                  <IconPlus size={13} color={theme.colors.accent} />
                  <Text
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 11,
                      fontWeight: '800',
                      color: theme.colors.accent,
                    }}
                  >
                    {creatingCollection ? t('common.close') : t('profile.newListBtn')}
                  </Text>
                </Pressable>
              </View>

              {creatingCollection && (
                <View
                  style={[
                    styles.card,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.accent },
                  ]}
                >
                  <TextInput
                    value={newColTitle}
                    onChangeText={setNewColTitle}
                    maxLength={80}
                    placeholder={t('profile.colTitlePlaceholder')}
                    placeholderTextColor={theme.colors.muted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.colors.surfaceAlt,
                        borderColor: theme.colors.border,
                        color: theme.colors.text,
                      },
                    ]}
                  />
                  <TextInput
                    value={newColDesc}
                    onChangeText={setNewColDesc}
                    maxLength={200}
                    placeholder={t('profile.colDescPlaceholder')}
                    placeholderTextColor={theme.colors.muted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.colors.surfaceAlt,
                        borderColor: theme.colors.border,
                        color: theme.colors.text,
                      },
                    ]}
                  />
                  <Pressable
                    onPress={() => setNewColPublic((prev) => !prev)}
                    style={[
                      styles.visBtn,
                      { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
                    ]}
                  >
                    {newColPublic ? (
                      <IconGlobe size={14} color={theme.colors.accent} />
                    ) : (
                      <IconLock size={14} color={theme.colors.muted} />
                    )}
                    <Text style={{ fontSize: 12.5, fontWeight: '700', color: theme.colors.text }}>
                      {newColPublic ? t('profile.publicList') : t('profile.privateList')}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      if (!newColTitle.trim()) return;
                      void createCollection(newColTitle, newColDesc, newColPublic);
                      setNewColTitle('');
                      setNewColDesc('');
                      setCreatingCollection(false);
                    }}
                    style={[styles.primaryBtn, { backgroundColor: theme.colors.accent }]}
                  >
                    <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11.5, fontWeight: '800', color: '#fff' }}>
                      {t('profile.createColBtn')}
                    </Text>
                  </Pressable>
                </View>
              )}

              <View style={{ gap: 10 }}>
                {collections.map((col) => (
                  <Pressable
                    key={col.id}
                    onPress={() =>
                      router.push({ pathname: '/collection/[id]', params: { id: col.id } })
                    }
                    style={[
                      styles.collectionCard,
                      { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                    ]}
                  >
                    <View style={styles.collectionTop}>
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <IconList size={14} color={theme.colors.accent} />
                          <Text
                            numberOfLines={1}
                            style={{ fontSize: 14.5, fontWeight: '800', color: theme.colors.text, flexShrink: 1 }}
                          >
                            {col.title}
                          </Text>
                        </View>
                        {col.description ? (
                          <Text numberOfLines={1} style={{ fontSize: 12.5, color: theme.colors.muted }}>
                            {col.description}
                          </Text>
                        ) : null}
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <View
                          style={[
                            styles.colVisBadge,
                            {
                              backgroundColor: theme.colors.surfaceAlt,
                              borderColor: theme.colors.border,
                            },
                          ]}
                        >
                          {col.isPublic ? (
                            <IconGlobe size={11} color={theme.colors.accent} />
                          ) : (
                            <IconLock size={11} color={theme.colors.muted} />
                          )}
                          <Text
                            style={{
                              fontFamily: theme.fonts.mono,
                              fontSize: 9.5,
                              fontWeight: '700',
                              color: col.isPublic ? theme.colors.accent : theme.colors.muted,
                            }}
                          >
                            {col.isPublic ? t('common.public') : t('common.private')}
                          </Text>
                        </View>
                        <Text
                          style={{
                            fontFamily: theme.fonts.mono,
                            fontSize: 11,
                            fontWeight: '700',
                            color: theme.colors.muted,
                          }}
                        >
                          {col.itemIds.length}
                        </Text>
                        <IconChevronRight size={15} color={theme.colors.muted} />
                      </View>
                    </View>
                    {col.itemIds.length > 0 && (
                      <View style={styles.miniCoversRow}>
                        {col.itemIds.slice(0, 5).map((id) => {
                          const it = resolveCatalogItem(catalog, itemIdAliases, id);
                          if (!it) return null;
                          return (
                            <ProceduralCover
                              key={id}
                              seed={it.coverSeed}
                              coverUrl={it.coverUrl}
                              size={42}
                              borderRadius={6}
                            />
                          );
                        })}
                      </View>
                    )}
                  </Pressable>
                ))}
              </View>
            </>
          ) : (
            /* Your Liner Notes Tab with full Edit & Delete */
            <View style={{ gap: 12 }}>
              {ownReviews.length === 0 ? (
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.border,
                      alignItems: 'center',
                      paddingVertical: 28,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 14, fontWeight: '800', color: theme.colors.text }}>
                    {t('profile.noReviewsTitle')}
                  </Text>
                  <Text style={{ fontSize: 12.5, color: theme.colors.muted, textAlign: 'center' }}>
                    {t('profile.noReviewsBody')}
                  </Text>
                </View>
              ) : (
                ownReviews.map((rev) => {
                  const item = resolveCatalogItem(catalog, itemIdAliases, rev.itemId);
                  if (!item) return null;
                  return (
                    <ReviewCard
                      key={rev.id}
                      review={rev}
                      item={item}
                      onPressItem={() =>
                        router.push({ pathname: '/item/[id]', params: { id: item.id } })
                      }
                      onPressArtist={() =>
                        router.push({
                          pathname: '/artist/[id]',
                          params: { id: item.artistId || `name:${item.artist}`, name: item.artist },
                        })
                      }
                      onPressComments={() => setCommentReview(rev)}
                      onToggleLike={() => void toggleLike(rev.id)}
                      onEditReview={() =>
                        router.push({
                          pathname: '/(tabs)/log',
                          params: { editReviewId: rev.id },
                        })
                      }
                      onDeleteReview={() => void deleteReview(rev.id)}
                    />
                  );
                })
              )}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <CommentsModal review={commentReview} onClose={() => setCommentReview(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minWidth: 64,
    flexShrink: 1,
  },
  gearBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    flexShrink: 0,
  },
  gearBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gearBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '900',
    lineHeight: 11,
  },
  scrollContent: {
    padding: 14,
    paddingBottom: 96,
    gap: 14,
  },
  pendingBanner: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 15,
    gap: 12,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  editPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 0,
  },
  tagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  tagPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  editForm: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    gap: 12,
  },
  photoActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  photoBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  borderOptionCard: {
    width: 82,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    gap: 6,
  },
  fieldRow: {
    flexDirection: 'row',
    gap: 10,
  },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontSize: 13.5,
  },
  swatchRow: {
    flexDirection: 'row',
    gap: 10,
  },
  swatch: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
  },
  primaryBtn: {
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  statBox: {
    flex: 1,
    minWidth: '18%',
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 10,
    alignItems: 'center',
    gap: 2,
  },
  tabSwitch: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  inlineAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  viewToggle: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 10,
    borderWidth: 1,
    gap: 3,
    flexShrink: 0,
  },
  togglePill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
  },
  topPickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 6,
    paddingRight: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  gridTwo: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  shelfCard: {
    flexBasis: '47%',
    flexGrow: 1,
    maxWidth: '49%',
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    alignItems: 'center',
    gap: 4,
  },
  reorderBtn: {
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  binderCase: {
    backgroundColor: '#141418',
    borderWidth: 1,
    borderRadius: 18,
    padding: 12,
    gap: 10,
  },
  binderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  binderSlot: {
    flexBasis: '47%',
    flexGrow: 1,
    maxWidth: '49%',
    backgroundColor: '#1E1E24',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#32323D',
    padding: 12,
    alignItems: 'center',
  },
  binderDiscWrap: {
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  binderCenterCover: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sleeveLip: {
    width: '100%',
    height: 10,
    marginTop: -12,
    borderBottomLeftRadius: 8,
    borderBottomRightRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  visBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  collectionCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  collectionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  colVisBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  miniCoversRow: {
    flexDirection: 'row',
    gap: 8,
  },
});
