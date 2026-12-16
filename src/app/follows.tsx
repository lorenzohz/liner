import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { IconChevronLeft } from '@/components/icons/LinerIcons';
import { HoloAvatarDisc } from '@/components/media/HoloAvatarDisc';
import { useTranslation } from '@/i18n/useTranslation';
import { useAudioPreview } from '@/services/audio/AudioPreviewProvider';
import {
  fetchFollowListRemote,
  type FollowListProfile,
} from '@/services/linerRepository';
import { useLinerStore } from '@/store/useLinerStore';
import { useLinerTheme } from '@/theme/ThemeProvider';

type FollowTab = 'followers' | 'following';

export default function FollowsListScreen() {
  const theme = useLinerTheme();
  const { t } = useTranslation();
  const audio = useAudioPreview();
  const params = useLocalSearchParams<{ tab?: string; userId?: string; handle?: string }>();

  const initialTab: FollowTab = params.tab === 'following' ? 'following' : 'followers';
  const [activeTab, setActiveTab] = useState<FollowTab>(initialTab);
  const [loading, setLoading] = useState(false);
  const [remoteRows, setRemoteRows] = useState<FollowListProfile[]>([]);

  const authMode = useLinerStore((s) => s.authMode);
  const authUserId = useLinerStore((s) => s.authUserId);
  const myProfile = useLinerStore((s) => s.profile);
  const reviews = useLinerStore((s) => s.reviews);
  const followingIds = useLinerStore((s) => s.followingIds);
  const outgoingPendingFollowIds = useLinerStore((s) => s.outgoingPendingFollowIds);
  const blockedUserIds = useLinerStore((s) => s.settings.blockedUserIds);
  const toggleFollowUser = useLinerStore((s) => s.toggleFollowUser);
  const removeFollower = useLinerStore((s) => s.removeFollower);
  const blockUser = useLinerStore((s) => s.blockUser);

  const currentUserId = authUserId || myProfile.id;
  const targetUserId = String(params.userId || currentUserId);
  const targetHandle = String(params.handle || myProfile.handle);
  const isOwnList = targetUserId === currentUserId;

  useEffect(() => {
    if (authMode !== 'authenticated') return;
    let cancelled = false;
    void Promise.resolve().then(async () => {
      if (cancelled) return;
      setLoading(true);
      try {
        const list = await fetchFollowListRemote(targetUserId, activeTab);
        if (!cancelled) setRemoteRows(list);
      } finally {
        if (!cancelled) setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [authMode, targetUserId, activeTab]);

  const demoRows = useMemo<FollowListProfile[]>(() => {
    if (authMode === 'authenticated') return [];
    const seen = new Set<string>();
    const demoUsers: FollowListProfile[] = [];
    for (const rev of reviews) {
      if (rev.authorId === currentUserId || seen.has(rev.authorId)) continue;
      if (blockedUserIds.includes(rev.authorId)) continue;
      if (activeTab === 'following' && !followingIds.includes(rev.authorId)) continue;
      seen.add(rev.authorId);
      demoUsers.push({
        id: rev.authorId,
        handle: rev.authorHandle,
        displayName: rev.authorHandle,
        avatarUrl: rev.authorAvatarUrl ?? null,
        avatarBorderId: rev.authorAvatarBorderId ?? 'none',
        isPrivateAccount: false,
      });
    }
    return demoUsers;
  }, [authMode, reviews, currentUserId, blockedUserIds, activeTab, followingIds]);

  const rows = authMode === 'authenticated' ? remoteRows : demoRows;

  const visibleRows = useMemo(
    () => rows.filter((u) => !blockedUserIds.includes(u.id)),
    [rows, blockedUserIds]
  );

  const confirmRemoveFollower = (u: FollowListProfile) => {
    const run = async () => {
      const res = await removeFollower(u.id);
      if (res.ok) {
        setRemoteRows((prev) => prev.filter((item) => item.id !== u.id));
      }
    };
    if (Platform.OS === 'web') {
      const ok =
        typeof window !== 'undefined' && typeof window.confirm === 'function'
          ? window.confirm(
              `${t('follows.removeConfirmTitle', { handle: u.handle })}\n\n${t('follows.removeConfirmBody')}`
            )
          : true;
      if (ok) void run();
      return;
    }
    Alert.alert(
      t('follows.removeConfirmTitle', { handle: u.handle }),
      t('follows.removeConfirmBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('follows.removeFollower'), style: 'destructive', onPress: () => void run() },
      ]
    );
  };

  const confirmBlock = (u: FollowListProfile) => {
    const run = async () => {
      const res = await blockUser(u.id);
      if (res.ok) {
        setRemoteRows((prev) => prev.filter((item) => item.id !== u.id));
      }
    };
    if (Platform.OS === 'web') {
      const ok =
        typeof window !== 'undefined' && typeof window.confirm === 'function'
          ? window.confirm(
              `${t('user.blockConfirmTitle', { handle: u.handle })}\n\n${t('user.blockConfirmBody')}`
            )
          : true;
      if (ok) void run();
      return;
    }
    Alert.alert(
      t('user.blockConfirmTitle', { handle: u.handle }),
      t('user.blockConfirmBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('common.block'), style: 'destructive', onPress: () => void run() },
      ]
    );
  };

  const handleToggleFollow = async (u: FollowListProfile) => {
    const wasFollowing = followingIds.includes(u.id);
    const res = await toggleFollowUser(u.id, u.isPrivateAccount);
    if (res.ok && isOwnList && activeTab === 'following' && wasFollowing) {
      setRemoteRows((prev) => prev.filter((item) => item.id !== u.id));
    }
  };

  const hasMiniDeck = Boolean(audio.activeTrack || audio.notice);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      <View
        style={[
          styles.header,
          { backgroundColor: theme.colors.bgElevated, borderBottomColor: theme.colors.border },
        ]}
      >
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
          hitSlop={10}
          style={styles.backRow}
        >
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
            flex: 1,
            textAlign: 'center',
          }}
        >
          @{targetHandle}
        </Text>
        <View style={{ width: 54 }} />
      </View>

      {/* Followers / Following Switcher */}
      <View style={styles.tabWrap}>
        <View
          style={[
            styles.tabSwitch,
            { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
          ]}
        >
          {(
            [
              { id: 'followers', label: t('follows.followersTab') },
              { id: 'following', label: t('follows.followingTab') },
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
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: hasMiniDeck ? 156 : 72 }]}
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="small" color={theme.colors.accent} />
            <Text style={{ fontSize: 12.5, color: theme.colors.muted }}>{t('common.loading')}</Text>
          </View>
        ) : visibleRows.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <Text style={{ fontSize: 13.5, fontWeight: '700', color: theme.colors.muted }}>
              {activeTab === 'followers'
                ? t('follows.emptyFollowers')
                : t('follows.emptyFollowing')}
            </Text>
          </View>
        ) : (
          visibleRows.map((u) => {
            const isSelf = u.id === currentUserId;
            const isFollowing = followingIds.includes(u.id);
            const isRequested = outgoingPendingFollowIds.includes(u.id);

            return (
              <View
                key={u.id}
                style={[
                  styles.userCard,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                ]}
              >
                <Pressable
                  onPress={() =>
                    router.push({ pathname: '/user/[handle]', params: { handle: u.handle } })
                  }
                  style={styles.userInfoRow}
                >
                  <HoloAvatarDisc
                    initial={u.displayName || u.handle}
                    size={42}
                    avatarUrl={u.avatarUrl}
                    borderId={u.avatarBorderId}
                  />
                  <View style={{ flex: 1 }}>
                    <Text
                      numberOfLines={1}
                      style={{ fontSize: 14, fontWeight: '800', color: theme.colors.text }}
                    >
                      {u.displayName}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={{ fontFamily: theme.fonts.mono, fontSize: 11, color: theme.colors.muted }}
                    >
                      @{u.handle}
                    </Text>
                  </View>
                </Pressable>

                {!isSelf && (
                  <View style={styles.actionsRow}>
                    <Pressable
                      onPress={() => void handleToggleFollow(u)}
                      style={[
                        styles.actionChip,
                        {
                          backgroundColor:
                            isFollowing || isRequested
                              ? theme.colors.surfaceAlt
                              : theme.colors.accent,
                          borderColor:
                            isFollowing || isRequested ? theme.colors.border : theme.colors.accent,
                        },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={{
                          fontFamily: theme.fonts.mono,
                          fontSize: 10.5,
                          fontWeight: '800',
                          color:
                            isFollowing || isRequested
                              ? theme.colors.text
                              : theme.colors.accentText,
                        }}
                      >
                        {isFollowing
                          ? isOwnList && activeTab === 'following'
                            ? t('follows.unfollow')
                            : t('common.following')
                          : isRequested
                            ? t('common.requested')
                            : t('common.follow')}
                      </Text>
                    </Pressable>

                    {isOwnList && activeTab === 'followers' && (
                      <Pressable
                        onPress={() => confirmRemoveFollower(u)}
                        style={[
                          styles.actionChip,
                          {
                            backgroundColor: theme.colors.surfaceAlt,
                            borderColor: theme.colors.border,
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={{
                            fontFamily: theme.fonts.mono,
                            fontSize: 10.5,
                            fontWeight: '700',
                            color: theme.colors.muted,
                          }}
                        >
                          {t('follows.removeFollower')}
                        </Text>
                      </Pressable>
                    )}

                    {isOwnList && (
                      <Pressable
                        onPress={() => confirmBlock(u)}
                        style={[
                          styles.actionChip,
                          {
                            backgroundColor: 'rgba(220,38,38,0.1)',
                            borderColor: theme.colors.danger,
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={{
                            fontFamily: theme.fonts.mono,
                            fontSize: 10.5,
                            fontWeight: '700',
                            color: theme.colors.danger,
                          }}
                        >
                          {t('common.block')}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                )}
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minWidth: 54,
  },
  tabWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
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
  scroll: {
    padding: 16,
    gap: 10,
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    gap: 8,
  },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 24,
    alignItems: 'center',
  },
  userCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 10,
  },
  userInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  actionChip: {
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
});
