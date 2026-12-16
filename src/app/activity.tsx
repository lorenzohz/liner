import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import {
  IconBell,
  IconChevronLeft,
  IconComment,
  IconFriends,
  IconSparkle,
} from '@/components/icons/LinerIcons';
import { HoloAvatarDisc } from '@/components/media/HoloAvatarDisc';
import { LinerHeader } from '@/components/layout/LinerHeader';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { useTranslation } from '@/i18n/useTranslation';
import { resolveCatalogItem, useLinerStore } from '@/store/useLinerStore';
import { useLinerTheme } from '@/theme/ThemeProvider';
import type { ActivityNotification } from '@/types/liner';

export default function ActivityScreen() {
  const theme = useLinerTheme();
  const { t } = useTranslation();
  const { isDesktop } = useResponsiveLayout();

  const notifications = useLinerStore((s) => s.notifications);
  const pendingFollowRequests = useLinerStore((s) => s.pendingFollowRequests);
  const catalog = useLinerStore((s) => s.catalog);
  const itemIdAliases = useLinerStore((s) => s.itemIdAliases);
  const refreshNotifications = useLinerStore((s) => s.refreshNotifications);
  const markAllNotificationsRead = useLinerStore((s) => s.markAllNotificationsRead);
  const respondFollowRequest = useLinerStore((s) => s.respondFollowRequest);

  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    void refreshNotifications();
  }, [refreshNotifications]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshNotifications();
    } finally {
      setRefreshing(false);
    }
  }, [refreshNotifications]);

  const hasUnread = notifications.some((n) => !n.read);

  const renderActivityText = (n: ActivityNotification): string => {
    const item = n.itemId ? resolveCatalogItem(catalog, itemIdAliases, n.itemId) : undefined;
    if (n.kind === 'like') {
      return item
        ? t('activity.likedYourNote', { title: item.title })
        : t('activity.likedYourNoteGeneric');
    }
    if (n.kind === 'comment') {
      return item
        ? t('activity.commentedOnNote', { title: item.title })
        : t('activity.commentedGeneric');
    }
    if (n.kind === 'follow_request') {
      return t('activity.requestedFollow');
    }
    return t('activity.followedYou');
  };

  const handleNotificationPress = (n: ActivityNotification) => {
    if ((n.kind === 'like' || n.kind === 'comment') && n.itemId) {
      const resolvedId = itemIdAliases[n.itemId] || n.itemId;
      router.push({ pathname: '/item/[id]', params: { id: resolvedId } });
      return;
    }
    router.push({ pathname: '/user/[handle]', params: { handle: n.actorHandle } });
  };

  const renderKindBadge = (kind: ActivityNotification['kind']) => {
    if (kind === 'like') {
      return <IconSparkle size={12} color={theme.colors.accent} />;
    }
    if (kind === 'comment') {
      return <IconComment size={12} color={theme.colors.muted} />;
    }
    return <IconFriends size={12} color={theme.colors.accent} />;
  };

  const isEmpty = pendingFollowRequests.length === 0 && notifications.length === 0;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      {isDesktop && <LinerHeader />}
      {/* Top Bar */}
      <View
        style={[
          styles.topBar,
          {
            backgroundColor: theme.colors.bgElevated,
            borderBottomColor: theme.colors.border,
          },
          isDesktop && { maxWidth: 820, width: '100%', alignSelf: 'center', paddingHorizontal: 24 },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          style={[
            styles.backBtn,
            { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
          ]}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
        >
          <IconChevronLeft size={18} color={theme.colors.text} />
        </Pressable>

        <Text
          style={{
            flex: 1,
            fontFamily: theme.fonts.mono,
            fontSize: 13,
            fontWeight: '900',
            letterSpacing: 1.5,
            color: theme.colors.text,
          }}
        >
          {t('activity.title')}
        </Text>

        {hasUnread && (
          <Pressable
            onPress={() => void markAllNotificationsRead()}
            style={[
              styles.markAllBtn,
              {
                borderColor: theme.colors.borderStrong,
                backgroundColor: theme.colors.surfaceAlt,
              },
            ]}
          >
            <Text
              style={{
                fontFamily: theme.fonts.mono,
                fontSize: 10.5,
                fontWeight: '800',
                color: theme.colors.accent,
              }}
            >
              {t('activity.markAllRead')}
            </Text>
          </Pressable>
        )}
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          isDesktop && {
            maxWidth: 820,
            width: '100%',
            alignSelf: 'center',
            paddingHorizontal: 24,
            paddingTop: 22,
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={theme.colors.accent}
          />
        }
      >
        {/* Incoming Follow Requests */}
        {pendingFollowRequests.length > 0 && (
          <View style={styles.section}>
            <Text
              style={[
                styles.sectionLabel,
                { fontFamily: theme.fonts.mono, color: theme.colors.muted },
              ]}
            >
              {t('activity.followRequests', { count: pendingFollowRequests.length })}
            </Text>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              {pendingFollowRequests.map((req, idx) => (
                <View
                  key={req.followerId}
                  style={[
                    styles.requestRow,
                    idx > 0 && { borderTopWidth: 1, borderTopColor: theme.colors.border },
                  ]}
                >
                  <Pressable
                    onPress={() =>
                      router.push({ pathname: '/user/[handle]', params: { handle: req.handle } })
                    }
                    style={styles.requestIdentity}
                  >
                    <HoloAvatarDisc
                      initial={req.displayName || req.handle}
                      size={38}
                      ringColor={theme.colors.accent}
                    />
                    <View style={{ flex: 1 }}>
                      <Text
                        numberOfLines={1}
                        style={{ fontSize: 13.5, fontWeight: '800', color: theme.colors.text }}
                      >
                        {req.displayName}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={{
                          fontFamily: theme.fonts.mono,
                          fontSize: 11,
                          color: theme.colors.muted,
                        }}
                      >
                        @{req.handle}
                      </Text>
                    </View>
                  </Pressable>

                  <View style={styles.reqActions}>
                    <Pressable
                      onPress={() => void respondFollowRequest(req.followerId, true)}
                      style={[styles.reqBtn, { backgroundColor: theme.colors.accent }]}
                    >
                      <Text style={styles.reqAcceptText}>{t('common.accept')}</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => void respondFollowRequest(req.followerId, false)}
                      style={[
                        styles.reqBtn,
                        {
                          backgroundColor: theme.colors.surfaceAlt,
                          borderWidth: 1,
                          borderColor: theme.colors.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.colors.muted }}>
                        {t('common.decline')}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Recent Activity Feed */}
        {notifications.length > 0 && (
          <View style={styles.section}>
            <Text
              style={[
                styles.sectionLabel,
                { fontFamily: theme.fonts.mono, color: theme.colors.muted },
              ]}
            >
              {t('activity.recentActivity')}
            </Text>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              {notifications.map((n, idx) => (
                <Pressable
                  key={n.id}
                  onPress={() => handleNotificationPress(n)}
                  style={[
                    styles.notifRow,
                    idx > 0 && { borderTopWidth: 1, borderTopColor: theme.colors.border },
                    !n.read && { backgroundColor: theme.colors.accentSoft },
                  ]}
                >
                  <View style={{ position: 'relative' }}>
                    <HoloAvatarDisc
                      initial={n.actorDisplayName || n.actorHandle}
                      size={38}
                      ringColor={theme.colors.borderStrong}
                      avatarUrl={n.actorAvatarUrl}
                      borderId={n.actorAvatarBorderId}
                    />
                    <View
                      style={[
                        styles.kindPill,
                        {
                          backgroundColor: theme.colors.surface,
                          borderColor: theme.colors.border,
                        },
                      ]}
                    >
                      {renderKindBadge(n.kind)}
                    </View>
                  </View>

                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={{ fontSize: 13.5, lineHeight: 19, color: theme.colors.text }}>
                      <Text style={{ fontWeight: '800' }}>@{n.actorHandle}</Text>{' '}
                      {renderActivityText(n)}
                    </Text>
                    {n.previewText ? (
                      <Text
                        numberOfLines={2}
                        style={{
                          fontSize: 12.5,
                          color: theme.colors.muted,
                          fontStyle: 'italic',
                        }}
                      >
                        &ldquo;{n.previewText}&rdquo;
                      </Text>
                    ) : null}
                    <Text
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 10,
                        color: theme.colors.muted,
                      }}
                    >
                      {n.createdAtLabel}
                    </Text>
                  </View>

                  {!n.read && (
                    <View
                      style={[styles.unreadDot, { backgroundColor: theme.colors.accent }]}
                    />
                  )}
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {/* Empty State */}
        {isEmpty && (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <View
              style={[
                styles.emptyIconWrap,
                { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
              ]}
            >
              <IconBell size={22} color={theme.colors.muted} />
            </View>
            <Text style={{ fontSize: 16, fontWeight: '800', color: theme.colors.text }}>
              {t('activity.emptyTitle')}
            </Text>
            <Text
              style={{
                fontSize: 13,
                lineHeight: 19,
                color: theme.colors.muted,
                textAlign: 'center',
              }}
            >
              {t('activity.emptyBody')}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markAllBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  content: {
    padding: 16,
    gap: 18,
    paddingBottom: 96,
  },
  section: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.3,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  requestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    gap: 10,
  },
  requestIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  reqActions: {
    flexDirection: 'row',
    gap: 6,
  },
  reqBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  reqAcceptText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  notifRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
  },
  kindPill: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  emptyCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 28,
    alignItems: 'center',
    gap: 10,
    marginTop: 24,
  },
  emptyIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
});
