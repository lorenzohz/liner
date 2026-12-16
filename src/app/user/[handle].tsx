import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { router, useLocalSearchParams } from 'expo-router';
import { IconChevronLeft, IconClose, IconLock } from '@/components/icons/LinerIcons';
import { HoloAvatarDisc } from '@/components/media/HoloAvatarDisc';
import { LinerHeader } from '@/components/layout/LinerHeader';
import { PhysicalMedia } from '@/components/media/PhysicalMedia';
import { ProceduralCover } from '@/components/media/ProceduralCover';
import { CommentsModal } from '@/components/review/CommentsModal';
import { RatingHistogram } from '@/components/review/RatingHistogram';
import { ReviewCard } from '@/components/review/ReviewCard';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { useTranslation } from '@/i18n/useTranslation';
import { useAudioPreview } from '@/services/audio/AudioPreviewProvider';
import {
  fetchUserProfileByHandleRemote,
  submitContentReportRemote,
} from '@/services/linerRepository';
import { resolveCatalogItem, useLinerStore } from '@/store/useLinerStore';
import { useLinerTheme } from '@/theme/ThemeProvider';
import type { CollectionList, Review, UserProfile } from '@/types/liner';
import { computeTasteMatch } from '@/utils/tasteMatch';

/**
 * Other-User Profile Screen:
 * - Renders synced avatarUrl & pure-SVG avatarBorderId
 * - Shows "Requested" (cancelable) for outgoing pending private-account follow requests
 * - Shows "Profile unavailable" when missing or blocked
 * - Cross-platform Block/Unblock confirmation + Report User modal (content_reports)
 * - Renders user's public collections
 */
export default function UserProfileScreen() {
  const theme = useLinerTheme();
  const { t, locale } = useTranslation();
  const { isDesktop } = useResponsiveLayout();
  const audio = useAudioPreview();
  const { handle } = useLocalSearchParams<{ handle: string }>();
  const cleanHandle = String(handle || '');

  const [commentReview, setCommentReview] = useState<Review | null>(null);
  const [remoteProfile, setRemoteProfile] = useState<UserProfile | null>(null);
  const [remoteReviews, setRemoteReviews] = useState<Review[] | null>(null);
  const [remoteCollections, setRemoteCollections] = useState<CollectionList[]>([]);
  const [loadedHandle, setLoadedHandle] = useState<string>('');
  const [loadingProfile, setLoadingProfile] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<string>('');
  const [reportDetails, setReportDetails] = useState('');
  const [reportStatus, setReportStatus] = useState<string | null>(null);
  const [reportSubmitting, setReportSubmitting] = useState(false);

  const authMode = useLinerStore((s) => s.authMode);
  const authUserId = useLinerStore((s) => s.authUserId);
  const myProfile = useLinerStore((s) => s.profile);
  const catalog = useLinerStore((s) => s.catalog);
  const itemIdAliases = useLinerStore((s) => s.itemIdAliases);
  const reviews = useLinerStore((s) => s.reviews);
  const myCollections = useLinerStore((s) => s.collections);
  const followingIds = useLinerStore((s) => s.followingIds);
  const outgoingPendingFollowIds = useLinerStore((s) => s.outgoingPendingFollowIds);
  const settings = useLinerStore((s) => s.settings);
  const resolveDefaultFormat = useLinerStore((s) => s.resolveDefaultFormat);
  const upsertCatalogItems = useLinerStore((s) => s.upsertCatalogItems);
  const toggleFollowUser = useLinerStore((s) => s.toggleFollowUser);
  const toggleLike = useLinerStore((s) => s.toggleLike);
  const deleteReview = useLinerStore((s) => s.deleteReview);
  const blockUser = useLinerStore((s) => s.blockUser);
  const unblockUser = useLinerStore((s) => s.unblockUser);

  const currentUserId = authUserId || myProfile.id;

  useEffect(() => {
    if (authMode !== 'authenticated' || !cleanHandle) return;
    let cancelled = false;
    void Promise.resolve()
      .then(() => {
        if (!cancelled) setLoadingProfile(true);
        return fetchUserProfileByHandleRemote(cleanHandle, currentUserId);
      })
      .then((res) => {
        if (cancelled) return;
        if (res.catalog.length > 0) upsertCatalogItems(res.catalog);
        setLoadedHandle(cleanHandle);
        setRemoteProfile(res.profile);
        setRemoteReviews(res.reviews);
        setRemoteCollections(res.collections);
      })
      .finally(() => {
        if (!cancelled) setLoadingProfile(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authMode, cleanHandle, currentUserId, upsertCatalogItems]);

  const activeRemoteProfile = loadedHandle === cleanHandle ? remoteProfile : null;
  const activeRemoteReviews = loadedHandle === cleanHandle ? remoteReviews : null;
  const activeRemoteCollections = useMemo(
    () => (loadedHandle === cleanHandle ? remoteCollections : []),
    [loadedHandle, cleanHandle, remoteCollections]
  );

  const userReviews = useMemo(() => {
    const base = activeRemoteReviews ?? reviews.filter((r) => r.authorHandle === cleanHandle);
    const storeById = new Map(reviews.map((r) => [r.id, r]));
    return base.map((r) => {
      const live = storeById.get(r.id);
      return live
        ? {
            ...r,
            likesCount: live.likesCount,
            likedByMe: live.likedByMe,
            commentsCount: live.commentsCount,
          }
        : r;
    });
  }, [activeRemoteReviews, reviews, cleanHandle]);

  const targetUserId = activeRemoteProfile?.id || userReviews[0]?.authorId || `usr-${cleanHandle}`;
  const isOwn =
    cleanHandle.toLowerCase() === myProfile.handle.toLowerCase() ||
    targetUserId === currentUserId;
  const isFollowing = followingIds.includes(targetUserId);
  const isRequested = !isFollowing && outgoingPendingFollowIds.includes(targetUserId);
  const isBlocked = settings.blockedUserIds.includes(targetUserId);

  const isUnavailable =
    isBlocked ||
    (authMode === 'authenticated' &&
      !isOwn &&
      loadedHandle === cleanHandle &&
      !activeRemoteProfile) ||
    (authMode === 'demo' && !isOwn && userReviews.length === 0);

  const displayName = isOwn
    ? myProfile.displayName
    : activeRemoteProfile?.displayName || cleanHandle;
  const bio = isOwn ? myProfile.bio : activeRemoteProfile?.bio || '';
  const vibeTags = isOwn ? myProfile.vibeTags : activeRemoteProfile?.vibeTags ?? [];
  const avatarUrl = isOwn
    ? myProfile.avatarUrl
    : activeRemoteProfile?.avatarUrl ?? userReviews[0]?.authorAvatarUrl ?? null;
  const avatarBorderId = isOwn
    ? myProfile.avatarBorderId
    : activeRemoteProfile?.avatarBorderId ?? userReviews[0]?.authorAvatarBorderId ?? 'none';
  const favoriteArtists = isOwn
    ? myProfile.favoriteArtists ?? []
    : activeRemoteProfile?.favoriteArtists ?? [];

  const publicCollections = useMemo(
    () =>
      isOwn
        ? myCollections.filter((c) => c.isPublic)
        : activeRemoteCollections.filter((c) => c.isPublic),
    [isOwn, myCollections, activeRemoteCollections]
  );

  const histogram = useMemo(() => {
    const h = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    userReviews.forEach((r) => {
      if (r.rating !== null) {
        const idx = Math.min(9, Math.max(0, Math.round(r.rating * 2) - 1));
        h[idx] += 1;
      }
    });
    return h;
  }, [userReviews]);

  const myOwnReviews = useMemo(
    () => reviews.filter((r) => r.isOwn || r.authorId === currentUserId),
    [reviews, currentUserId]
  );

  const tasteMatch = useMemo(() => {
    if (isOwn) return null;
    return computeTasteMatch(myOwnReviews, userReviews, catalog, itemIdAliases);
  }, [isOwn, myOwnReviews, userReviews, catalog, itemIdAliases]);

  const featuredSleeves = useMemo(() => {
    const topIds = isOwn ? myProfile.topFourItemIds : activeRemoteProfile?.topFourItemIds;
    if (topIds?.length) {
      return topIds
        .map((itemId) => {
          const item = resolveCatalogItem(catalog, itemIdAliases, itemId);
          if (!item) return null;
          const rev = userReviews.find((r) => r.itemId === item.id || r.itemId === itemId);
          return {
            itemId: item.id,
            format: rev?.format || resolveDefaultFormat(item.kind),
            rating: rev?.rating ?? null,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .slice(0, 4);
    }
    const seen = new Set<string>();
    const out: { itemId: string; format: 'vinyl' | 'cd'; rating: number | null }[] = [];
    for (const rev of userReviews) {
      const item = resolveCatalogItem(catalog, itemIdAliases, rev.itemId);
      if (item && !seen.has(item.id)) {
        seen.add(item.id);
        out.push({ itemId: item.id, format: rev.format, rating: rev.rating });
      }
    }
    return out.slice(0, 4);
  }, [
    isOwn,
    myProfile.topFourItemIds,
    activeRemoteProfile,
    userReviews,
    catalog,
    itemIdAliases,
    resolveDefaultFormat,
  ]);

  const handleToggleLikeLocal = (reviewId: string) => {
    void toggleLike(reviewId);
    if (activeRemoteReviews) {
      setRemoteReviews((prev) =>
        prev
          ? prev.map((r) =>
              r.id === reviewId
                ? {
                    ...r,
                    likedByMe: !r.likedByMe,
                    likesCount: Math.max(0, r.likesCount + (!r.likedByMe ? 1 : -1)),
                  }
                : r
            )
          : prev
      );
    }
  };

  const handleBlockOrUnblock = () => {
    if (isBlocked) {
      void unblockUser(targetUserId);
      return;
    }

    const executeBlock = () => {
      void blockUser(targetUserId).then((res) => {
        if (res.ok) router.back();
      });
    };

    if (Platform.OS === 'web') {
      if (
        typeof window !== 'undefined' &&
        window.confirm(
          `${t('user.blockConfirmTitle', { handle: cleanHandle })}\n${t('user.blockConfirmBody')}`
        )
      ) {
        executeBlock();
      }
      return;
    }

    Alert.alert(
      t('user.blockConfirmTitle', { handle: cleanHandle }),
      t('user.blockConfirmBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('common.block'), style: 'destructive', onPress: executeBlock },
      ]
    );
  };

  const handleSubmitReport = async () => {
    if (!reportReason || reportSubmitting) return;
    setReportSubmitting(true);
    setReportStatus(null);
    try {
      const res = await submitContentReportRemote(
        {
          targetType: 'profile',
          targetId: targetUserId,
          reason: reportReason,
          details: reportDetails,
        },
        authUserId ?? undefined,
        locale
      );
      if (res.ok) {
        setReportStatus(t('report.submitted'));
        setReportDetails('');
        setTimeout(() => {
          setReportOpen(false);
          setReportStatus(null);
          setReportReason('');
        }, 1200);
      } else {
        setReportStatus(res.error || t('report.failed'));
      }
    } finally {
      setReportSubmitting(false);
    }
  };

  const reportReasons = [
    t('report.reasonAbuse'),
    t('report.reasonSpam'),
    t('report.reasonHate'),
    t('report.reasonInappropriate'),
  ];

  const hasMiniDeck = Boolean(audio.activeTrack || audio.notice);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      {isDesktop && <LinerHeader />}
      <View
        style={[
          styles.header,
          { backgroundColor: theme.colors.bgElevated, borderBottomColor: theme.colors.border },
          isDesktop && { maxWidth: 1080, width: '100%', alignSelf: 'center', paddingHorizontal: 24 },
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
            fontSize: 12,
            fontWeight: '800',
            color: theme.colors.text,
            flexShrink: 1,
          }}
        >
          @{cleanHandle}
        </Text>

        {!isOwn ? (
          <View style={styles.headerActions}>
            {!isUnavailable && (
              <Pressable
                onPress={() => {
                  setReportReason(reportReasons[0]);
                  setReportStatus(null);
                  setReportOpen(true);
                }}
                hitSlop={6}
              >
                <Text
                  style={{
                    fontFamily: theme.fonts.mono,
                    fontSize: 11,
                    fontWeight: '700',
                    color: theme.colors.muted,
                  }}
                >
                  {t('common.report')}
                </Text>
              </Pressable>
            )}
            <Pressable onPress={handleBlockOrUnblock} hitSlop={6}>
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 11,
                  fontWeight: '700',
                  color: isBlocked ? theme.colors.accent : theme.colors.danger,
                }}
              >
                {isBlocked ? t('common.unblock') : t('common.block')}
              </Text>
            </Pressable>
          </View>
        ) : (
          <Pressable onPress={() => router.replace('/profile')}>
            <Text
              style={{
                fontFamily: theme.fonts.mono,
                fontSize: 11,
                fontWeight: '800',
                color: theme.colors.accent,
              }}
            >
              {t('common.edit')}
            </Text>
          </Pressable>
        )}
      </View>

      {loadingProfile && authMode === 'authenticated' && loadedHandle !== cleanHandle ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="small" color={theme.colors.accent} />
          <Text style={{ fontSize: 13, color: theme.colors.muted }}>{t('common.loading')}</Text>
        </View>
      ) : isUnavailable ? (
        <View style={styles.centerBox}>
          <View
            style={[
              styles.unavailableCard,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <Text style={{ fontSize: 16, fontWeight: '800', color: theme.colors.text, textAlign: 'center' }}>
              {t('user.unavailableTitle')}
            </Text>
            <Text style={{ fontSize: 13, color: theme.colors.muted, textAlign: 'center' }}>
              {t('user.unavailableBody')}
            </Text>
            {isBlocked && (
              <Pressable
                onPress={() => void unblockUser(targetUserId)}
                style={[styles.unblockBtn, { backgroundColor: theme.colors.accent }]}
              >
                <Text
                  style={{
                    fontFamily: theme.fonts.mono,
                    fontSize: 11.5,
                    fontWeight: '800',
                    color: theme.colors.accentText,
                  }}
                >
                  {t('common.unblock')}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            { paddingBottom: hasMiniDeck ? 156 : 96 },
            isDesktop && {
              maxWidth: 1080,
              width: '100%',
              alignSelf: 'center',
              paddingHorizontal: 24,
              paddingTop: 22,
            },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.card,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <View style={styles.profileTop}>
              <HoloAvatarDisc
                initial={displayName}
                size={58}
                ringColor={activeRemoteProfile?.customAccent || theme.colors.accent}
                avatarUrl={avatarUrl}
                borderId={avatarBorderId}
              />
              <View style={{ flex: 1, gap: 3 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text
                    numberOfLines={1}
                    style={{ fontSize: 18, fontWeight: '900', color: theme.colors.text, flexShrink: 1 }}
                  >
                    {displayName}
                  </Text>
                  {activeRemoteProfile?.isPrivateAccount && (
                    <IconLock size={13} color={theme.colors.muted} />
                  )}
                </View>
                {bio ? (
                  <Text style={{ fontSize: 13, color: theme.colors.muted, lineHeight: 19 }}>
                    {bio}
                  </Text>
                ) : (
                  <Text style={{ fontSize: 12.5, color: theme.colors.muted }}>
                    @{cleanHandle} · {t('user.notesCount', { count: userReviews.length })}
                  </Text>
                )}
                {vibeTags.length > 0 && (
                  <View style={styles.tagsWrap}>
                    {vibeTags.map((tag) => (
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
                            fontSize: 10,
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

              {!isOwn && (
                <Pressable
                  onPress={() =>
                    void toggleFollowUser(
                      targetUserId,
                      Boolean(activeRemoteProfile?.isPrivateAccount)
                    )
                  }
                  style={[
                    styles.followBtn,
                    {
                      backgroundColor:
                        isFollowing || isRequested ? theme.colors.surfaceAlt : theme.colors.accent,
                      borderColor:
                        isFollowing || isRequested ? theme.colors.border : theme.colors.accent,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 11,
                      fontWeight: '800',
                      color:
                        isFollowing || isRequested ? theme.colors.text : theme.colors.accentText,
                    }}
                  >
                    {isFollowing
                      ? t('common.following')
                      : isRequested
                        ? t('common.requested')
                        : t('common.follow')}
                  </Text>
                </Pressable>
              )}
            </View>

            {activeRemoteProfile && (
              <View style={styles.statsRow}>
                {(
                  [
                    { key: 'reviews', val: String(userReviews.length), label: t('common.reviews') },
                    {
                      key: 'followers',
                      val: String(activeRemoteProfile.followersCount),
                      label: t('common.followers'),
                      onPress: () =>
                        router.push({
                          pathname: '/follows',
                          params: {
                            tab: 'followers',
                            userId: activeRemoteProfile.id,
                            handle: activeRemoteProfile.handle,
                          },
                        }),
                    },
                    {
                      key: 'following',
                      val: String(activeRemoteProfile.followingCount),
                      label: t('common.followingCount'),
                      onPress: () =>
                        router.push({
                          pathname: '/follows',
                          params: {
                            tab: 'following',
                            userId: activeRemoteProfile.id,
                            handle: activeRemoteProfile.handle,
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
                        style={{
                          fontFamily: theme.fonts.mono,
                          fontSize: 9,
                          color: theme.colors.muted,
                        }}
                      >
                        {st.label}
                      </Text>
                    </BoxComp>
                  );
                })}
              </View>
            )}

            <RatingHistogram buckets={histogram} label={t('user.tasteProfile')} />
          </View>

          {/* Pure-SVG Taste Match % Card */}
          {!isOwn && tasteMatch && (
            <View
              style={[
                styles.card,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                {(() => {
                  const pct = tasteMatch.percent ?? 0;
                  const radius = 25;
                  const circumference = 2 * Math.PI * radius;
                  const strokeDashoffset =
                    tasteMatch.percent === null
                      ? circumference
                      : circumference * (1 - pct / 100);
                  return (
                    <View
                      style={{
                        width: 64,
                        height: 64,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Svg width={64} height={64} viewBox="0 0 64 64">
                        <Circle
                          cx={32}
                          cy={32}
                          r={radius}
                          stroke={theme.colors.border}
                          strokeWidth={5}
                          fill="none"
                        />
                        {tasteMatch.percent !== null && (
                          <Circle
                            cx={32}
                            cy={32}
                            r={radius}
                            stroke={theme.colors.accent}
                            strokeWidth={5}
                            fill="none"
                            strokeDasharray={`${circumference} ${circumference}`}
                            strokeDashoffset={strokeDashoffset}
                            strokeLinecap="round"
                            rotation={-90}
                            origin="32, 32"
                          />
                        )}
                      </Svg>
                      <Text
                        style={{
                          position: 'absolute',
                          fontFamily: theme.fonts.mono,
                          fontSize: 13,
                          fontWeight: '900',
                          color:
                            tasteMatch.percent !== null
                              ? theme.colors.text
                              : theme.colors.muted,
                        }}
                      >
                        {tasteMatch.percent !== null ? `${tasteMatch.percent}%` : '—'}
                      </Text>
                    </View>
                  );
                })()}

                <View style={{ flex: 1, gap: 3 }}>
                  <Text
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 10.5,
                      fontWeight: '800',
                      letterSpacing: 1.1,
                      color: theme.colors.accent,
                    }}
                  >
                    {t('user.tasteMatchTitle')}
                  </Text>
                  <Text style={{ fontSize: 13.5, fontWeight: '800', color: theme.colors.text }}>
                    {tasteMatch.percent === null
                      ? t('user.tasteMatchNeedMore')
                      : tasteMatch.percent >= 78
                      ? t('user.tasteMatchHigh')
                      : tasteMatch.percent >= 48
                      ? t('user.tasteMatchMid')
                      : t('user.tasteMatchLow')}
                  </Text>
                  {tasteMatch.sharedCount > 0 && (
                    <Text
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 10.5,
                        color: theme.colors.muted,
                      }}
                    >
                      {t('user.tasteMatchShared', { count: tasteMatch.sharedCount })}
                    </Text>
                  )}
                </View>
              </View>

              {tasteMatch.sharedItems.length > 0 && (
                <View style={{ gap: 6, marginTop: 4 }}>
                  <Text
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 9.5,
                      fontWeight: '800',
                      color: theme.colors.muted,
                      letterSpacing: 1,
                    }}
                  >
                    {t('user.sharedFavorites')}
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8 }}
                  >
                    {tasteMatch.sharedItems.slice(0, 6).map((sh) => {
                      if (!sh.item) return null;
                      return (
                        <Pressable
                          key={sh.itemId}
                          onPress={() =>
                            router.push({ pathname: '/item/[id]', params: { id: sh.itemId } })
                          }
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 8,
                            padding: 7,
                            borderRadius: 11,
                            borderWidth: 1,
                            borderColor: theme.colors.border,
                            backgroundColor: theme.colors.surfaceAlt,
                            maxWidth: 200,
                          }}
                        >
                          <ProceduralCover
                            seed={sh.item.coverSeed}
                            coverUrl={sh.item.coverUrl}
                            size={34}
                            borderRadius={6}
                          />
                          <View style={{ flexShrink: 1 }}>
                            <Text
                              numberOfLines={1}
                              style={{
                                fontSize: 11.5,
                                fontWeight: '800',
                                color: theme.colors.text,
                              }}
                            >
                              {sh.item.title}
                            </Text>
                            <Text
                              style={{
                                fontFamily: theme.fonts.mono,
                                fontSize: 10,
                                fontWeight: '700',
                                color: '#FBBF24',
                              }}
                            >
                              {sh.myRating.toFixed(1)}★ · {sh.theirRating.toFixed(1)}★
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              )}
            </View>
          )}

          {/* Featured Favorite Artists */}
          {favoriteArtists.length > 0 && (
            <View style={{ gap: 8 }}>
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 10.5,
                  fontWeight: '800',
                  color: theme.colors.muted,
                }}
              >
                {t('user.favoriteArtistsTitle')}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 10 }}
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
                    style={{
                      width: 96,
                      alignItems: 'center',
                      gap: 6,
                      padding: 10,
                      borderRadius: 14,
                      borderWidth: 1,
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.border,
                    }}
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
            </View>
          )}

          {featuredSleeves.length > 0 && (
            <View style={{ gap: 8 }}>
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 10.5,
                  fontWeight: '800',
                  color: theme.colors.muted,
                }}
              >
                {t('user.onDisplay')}
              </Text>
              <View style={styles.grid}>
                {featuredSleeves.map((s) => {
                  const item = resolveCatalogItem(catalog, itemIdAliases, s.itemId);
                  if (!item) return null;
                  return (
                    <View
                      key={s.itemId}
                      style={[
                        styles.tile,
                        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                      ]}
                    >
                      <PhysicalMedia
                        format={s.format}
                        coverSeed={item.coverSeed}
                        coverUrl={item.coverUrl}
                        size={68}
                        previewItem={item}
                      />
                      <Pressable
                        onPress={() => router.push({ pathname: '/item/[id]', params: { id: item.id } })}
                        style={{ width: '100%', alignItems: 'center', marginTop: 4 }}
                      >
                        <Text numberOfLines={1} style={{ fontSize: 12.5, fontWeight: '800', color: theme.colors.text }}>
                          {item.title}
                        </Text>
                        {s.rating !== null && (
                          <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10.5, color: theme.colors.accent }}>
                            {s.rating.toFixed(1)} ★
                          </Text>
                        )}
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            </View>
          )}

          {/* Public Collections */}
          {publicCollections.length > 0 && (
            <View style={{ gap: 8 }}>
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 10.5,
                  fontWeight: '800',
                  color: theme.colors.muted,
                }}
              >
                {t('user.collections')}
              </Text>
              {publicCollections.map((col) => {
                const colItems = col.itemIds
                  .map((cid) => resolveCatalogItem(catalog, itemIdAliases, cid))
                  .filter((x): x is NonNullable<typeof x> => Boolean(x));
                return (
                  <Pressable
                    key={col.id}
                    disabled={!isOwn}
                    onPress={() =>
                      isOwn && router.push({ pathname: '/collection/[id]', params: { id: col.id } })
                    }
                    style={[
                      styles.collectionCard,
                      { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                      <Text style={{ fontSize: 14.5, fontWeight: '800', color: theme.colors.text, flex: 1 }}>
                        {col.title}
                      </Text>
                      <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10.5, color: theme.colors.accent }}>
                        {col.itemIds.length === 1
                          ? t('collection.releaseSingular', { count: col.itemIds.length })
                          : t('collection.releasePlural', { count: col.itemIds.length })}
                      </Text>
                    </View>
                    {col.description ? (
                      <Text numberOfLines={2} style={{ fontSize: 12.5, color: theme.colors.muted }}>
                        {col.description}
                      </Text>
                    ) : null}
                    {colItems.length > 0 && (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={{ gap: 6, marginTop: 4 }}
                      >
                        {colItems.slice(0, 6).map((ci) => (
                          <Pressable
                            key={ci.id}
                            onPress={() =>
                              router.push({ pathname: '/item/[id]', params: { id: ci.id } })
                            }
                          >
                            <ProceduralCover
                              seed={ci.coverSeed}
                              coverUrl={ci.coverUrl}
                              size={42}
                              borderRadius={6}
                            />
                          </Pressable>
                        ))}
                      </ScrollView>
                    )}
                  </Pressable>
                );
              })}
            </View>
          )}

          <Text
            style={{
              fontFamily: theme.fonts.mono,
              fontSize: 10.5,
              fontWeight: '800',
              color: theme.colors.muted,
            }}
          >
            {t('user.linerNotes', { count: userReviews.length })}
          </Text>

          {activeRemoteProfile?.isPrivateAccount && !isOwn && !isFollowing && userReviews.length === 0 ? (
            <View
              style={[
                styles.card,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, alignItems: 'center' },
              ]}
            >
              <IconLock size={20} color={theme.colors.muted} />
              <Text style={{ fontSize: 13, color: theme.colors.muted, textAlign: 'center' }}>
                {t('user.privateEmpty')}
              </Text>
            </View>
          ) : (
            userReviews.map((rev) => {
              const item = resolveCatalogItem(catalog, itemIdAliases, rev.itemId);
              if (!item) return null;
              return (
                <ReviewCard
                  key={rev.id}
                  review={rev}
                  item={item}
                  onPressItem={() => router.push({ pathname: '/item/[id]', params: { id: item.id } })}
                  onPressArtist={() =>
                    router.push({
                      pathname: '/artist/[id]',
                      params: { id: item.artistId || `name:${item.artist}`, name: item.artist },
                    })
                  }
                  onPressComments={() => setCommentReview(rev)}
                  onToggleLike={() => handleToggleLikeLocal(rev.id)}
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
                />
              );
            })
          )}
        </ScrollView>
      )}

      {/* Report User Modal */}
      <Modal
        visible={reportOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setReportOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={{ fontSize: 15.5, fontWeight: '800', color: theme.colors.text }}>
                {t('report.title')}
              </Text>
              <Pressable onPress={() => setReportOpen(false)} hitSlop={8}>
                <IconClose size={18} color={theme.colors.muted} />
              </Pressable>
            </View>

            <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10.5, color: theme.colors.muted }}>
              {t('report.reasonPrompt')}
            </Text>

            <View style={{ gap: 6 }}>
              {reportReasons.map((reason) => {
                const selected = reportReason === reason;
                return (
                  <Pressable
                    key={reason}
                    onPress={() => setReportReason(reason)}
                    style={[
                      styles.reasonBtn,
                      {
                        backgroundColor: selected
                          ? theme.colors.accentSoft
                          : theme.colors.surfaceAlt,
                        borderColor: selected ? theme.colors.accent : theme.colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: '700',
                        color: selected ? theme.colors.accent : theme.colors.text,
                      }}
                    >
                      {reason}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <TextInput
              value={reportDetails}
              onChangeText={setReportDetails}
              placeholder={t('report.detailsPlaceholder')}
              placeholderTextColor={theme.colors.muted}
              multiline
              style={[
                styles.reportInput,
                {
                  backgroundColor: theme.colors.surfaceAlt,
                  borderColor: theme.colors.border,
                  color: theme.colors.text,
                },
              ]}
            />

            {reportStatus && (
              <Text style={{ fontSize: 12.5, color: theme.colors.accent, textAlign: 'center' }}>
                {reportStatus}
              </Text>
            )}

            <Pressable
              onPress={() => void handleSubmitReport()}
              disabled={reportSubmitting || !reportReason}
              style={[
                styles.submitReportBtn,
                {
                  backgroundColor: theme.colors.accent,
                  opacity: reportSubmitting || !reportReason ? 0.6 : 1,
                },
              ]}
            >
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 12,
                  fontWeight: '800',
                  color: theme.colors.accentText,
                }}
              >
                {t('report.submit')}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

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
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 2, minWidth: 60 },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    gap: 10,
  },
  unavailableCard: {
    width: '100%',
    maxWidth: 340,
    borderWidth: 1,
    borderRadius: 18,
    padding: 22,
    alignItems: 'center',
    gap: 10,
  },
  unblockBtn: {
    marginTop: 4,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
  },
  scroll: {
    padding: 14,
    gap: 14,
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 14,
  },
  profileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  tagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    marginTop: 2,
  },
  tagPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  followBtn: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statBox: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
    gap: 2,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    maxWidth: '49%',
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    alignItems: 'center',
  },
  collectionCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 13,
    gap: 6,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    borderWidth: 1,
    borderRadius: 18,
    padding: 18,
    gap: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  reasonBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  reportInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    minHeight: 68,
    fontSize: 13.5,
    textAlignVertical: 'top',
  },
  submitReportBtn: {
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
});
