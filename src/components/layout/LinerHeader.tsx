import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { LinerLogo } from '@/components/brand/LinerLogo';
import {
  IconBell,
  IconMoon,
  IconPlus,
  IconSearch,
  IconSun,
} from '@/components/icons/LinerIcons';
import { HoloAvatarDisc } from '@/components/media/HoloAvatarDisc';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { useTranslation } from '@/i18n/useTranslation';
import { useLinerStore } from '@/store/useLinerStore';
import { useLinerTheme } from '@/theme/ThemeProvider';

interface LinerHeaderProps {
  /** Optional subtitle next to or under the wordmark (mobile) */
  sectionTitle?: string;
  /** Optional small right-side accessory rendered next to the Bell / Profile Avatar */
  rightAccessory?: React.ReactNode;
}

/**
 * Unified adaptive hardware header:
 * - Mobile (< 900px or native): LINER Logo left + Activity Bell & Profile Avatar right.
 * - PC / Desktop Web (>= 900px): Full top hardware navbar (Logo, Home/Discover/Recap links,
 *   inline global search bar, + LOG NOTE CTA, Acrylic/Midnight toggle, Activity Bell, Profile Avatar).
 */
export function LinerHeader({ sectionTitle, rightAccessory }: LinerHeaderProps) {
  const theme = useLinerTheme();
  const { t } = useTranslation();
  const { isDesktop, contentMaxWidth } = useResponsiveLayout();
  const pathname = usePathname();
  const [searchDraft, setSearchDraft] = useState('');

  const profile = useLinerStore((s) => s.profile);
  const pendingCount = useLinerStore((s) => s.pendingFollowRequests.length);
  const unreadNotifCount = useLinerStore(
    (s) => s.notifications.filter((n) => !n.read).length
  );
  const updateSettings = useLinerStore((s) => s.updateSettings);
  const activityBadgeCount = unreadNotifCount + pendingCount;

  const openProfileLabel = t('header.openProfileA11y');
  const openActivityLabel =
    activityBadgeCount > 0
      ? `${t('activity.bellA11y')} · ${t('header.pendingRequestsBadge', { count: activityBadgeCount })}`
      : t('activity.bellA11y');

  const isHome = pathname === '/' || pathname === '/index' || pathname === '/(tabs)';
  const isDiscover = pathname.includes('/discover');
  const isRecap = pathname.includes('/recap');

  const submitDesktopSearch = () => {
    const q = searchDraft.trim();
    if (!q) {
      router.push('/(tabs)/discover');
      return;
    }
    router.push({ pathname: '/(tabs)/discover', params: { q } });
  };

  if (isDesktop) {
    return (
      <View
        style={[
          styles.desktopBarOuter,
          {
            backgroundColor: theme.colors.bgElevated,
            borderBottomColor: theme.colors.border,
          },
        ]}
      >
        <View style={[styles.desktopBarInner, { maxWidth: contentMaxWidth }]}>
          {/* Brand Logo */}
          <Pressable
            onPress={() => router.push('/(tabs)')}
            style={styles.desktopBrand}
            accessibilityRole="button"
            accessibilityLabel={t('header.homeA11y')}
          >
            <LinerLogo size={28} holeColor={theme.colors.bgElevated} />
            <Text
              style={{
                fontFamily: theme.fonts.mono,
                fontSize: 16,
                fontWeight: '900',
                letterSpacing: 3.2,
                color: theme.colors.text,
              }}
            >
              LINER
            </Text>
          </Pressable>

          {/* Primary Desktop Navigation Tabs */}
          <View style={styles.desktopNav}>
            {(
              [
                { key: 'home', label: t('tabs.home').toUpperCase(), active: isHome, href: '/(tabs)' as const },
                {
                  key: 'discover',
                  label: t('tabs.discover').toUpperCase(),
                  active: isDiscover,
                  href: '/(tabs)/discover' as const,
                },
                {
                  key: 'recap',
                  label: t('tabs.recap').toUpperCase(),
                  active: isRecap,
                  href: '/(tabs)/recap' as const,
                },
              ] as const
            ).map((nav) => (
              <Pressable
                key={nav.key}
                onPress={() => router.push(nav.href)}
                style={[
                  styles.desktopNavBtn,
                  nav.active && { backgroundColor: theme.colors.accentSoft },
                ]}
              >
                <Text
                  style={{
                    fontFamily: theme.fonts.mono,
                    fontSize: 11.5,
                    fontWeight: '800',
                    letterSpacing: 0.9,
                    color: nav.active ? theme.colors.accent : theme.colors.muted,
                  }}
                >
                  {nav.label}
                </Text>
              </Pressable>
            ))}
          </View>

          {/* Inline Global Search Bar */}
          <View
            style={[
              styles.desktopSearch,
              {
                backgroundColor: theme.colors.surfaceAlt,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <IconSearch size={15} color={theme.colors.muted} />
            <TextInput
              value={searchDraft}
              onChangeText={setSearchDraft}
              onSubmitEditing={submitDesktopSearch}
              returnKeyType="search"
              placeholder={t('header.searchPlaceholder')}
              placeholderTextColor={theme.colors.muted}
              style={[styles.desktopSearchInput, { color: theme.colors.text }]}
            />
          </View>

          {/* Right Hardware Actions */}
          <View style={styles.rightRow}>
            {rightAccessory}

            <Pressable
              onPress={() => router.push('/(tabs)/log')}
              style={[styles.desktopLogCta, { backgroundColor: theme.colors.accent }]}
            >
              <IconPlus size={13} color={theme.colors.accentText} />
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 11,
                  fontWeight: '900',
                  letterSpacing: 0.8,
                  color: theme.colors.accentText,
                }}
              >
                {t('header.logNoteBtn')}
              </Text>
            </Pressable>

            <Pressable
              onPress={() =>
                updateSettings({
                  themePreference: theme.isDark ? 'acrylic' : 'midnight',
                })
              }
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={t('header.toggleThemeA11y')}
              style={[
                styles.bellBtn,
                {
                  backgroundColor: theme.colors.surfaceAlt,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              {theme.isDark ? (
                <IconSun size={16} color={theme.colors.text} />
              ) : (
                <IconMoon size={16} color={theme.colors.text} />
              )}
            </Pressable>

            <Pressable
              onPress={() => router.push('/activity')}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={openActivityLabel}
              style={[
                styles.bellBtn,
                {
                  backgroundColor: theme.colors.surfaceAlt,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <IconBell size={17} color={theme.colors.text} />
              {activityBadgeCount > 0 && (
                <View
                  pointerEvents="none"
                  style={[
                    styles.reqBadge,
                    {
                      backgroundColor: theme.colors.accent,
                      borderColor: theme.colors.bgElevated,
                    },
                  ]}
                >
                  <Text style={styles.reqBadgeText}>
                    {activityBadgeCount > 9 ? '9+' : String(activityBadgeCount)}
                  </Text>
                </View>
              )}
            </Pressable>

            <Pressable
              onPress={() => router.push('/profile')}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={openProfileLabel}
              style={styles.avatarBtn}
            >
              <HoloAvatarDisc
                initial={profile.displayName || profile.handle}
                size={36}
                ringColor={profile.customAccent || theme.colors.accent}
                avatarUrl={profile.avatarUrl}
                borderId={profile.avatarBorderId}
              />
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.header,
        {
          backgroundColor: theme.colors.bgElevated,
          borderBottomColor: theme.colors.border,
        },
      ]}
    >
      <Pressable
        onPress={() => router.push('/(tabs)')}
        style={styles.leftRow}
        accessibilityRole="button"
        accessibilityLabel={t('header.homeA11y')}
      >
        <LinerLogo size={28} holeColor={theme.colors.bgElevated} />
        <View style={styles.titleWrap}>
          <Text
            style={{
              fontFamily: theme.fonts.mono,
              fontSize: 15.5,
              fontWeight: '900',
              letterSpacing: 3,
              color: theme.colors.text,
              lineHeight: 18,
            }}
          >
            LINER
          </Text>
          {sectionTitle ? (
            <Text
              numberOfLines={1}
              style={{
                fontFamily: theme.fonts.mono,
                fontSize: 10,
                fontWeight: '700',
                letterSpacing: 0.9,
                color: theme.colors.muted,
              }}
            >
              {sectionTitle.toUpperCase()}
            </Text>
          ) : null}
        </View>
      </Pressable>

      <View style={styles.rightRow}>
        {rightAccessory}
        <Pressable
          onPress={() => router.push('/activity')}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={openActivityLabel}
          style={[
            styles.bellBtn,
            {
              backgroundColor: theme.colors.surfaceAlt,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <IconBell size={18} color={theme.colors.text} />
          {activityBadgeCount > 0 && (
            <View
              pointerEvents="none"
              style={[
                styles.reqBadge,
                {
                  backgroundColor: theme.colors.accent,
                  borderColor: theme.colors.bgElevated,
                },
              ]}
            >
              <Text style={styles.reqBadgeText}>
                {activityBadgeCount > 9 ? '9+' : String(activityBadgeCount)}
              </Text>
            </View>
          )}
        </Pressable>
        <Pressable
          onPress={() => router.push('/profile')}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={openProfileLabel}
          style={styles.avatarBtn}
        >
          <HoloAvatarDisc
            initial={profile.displayName || profile.handle}
            size={36}
            ringColor={profile.customAccent || theme.colors.accent}
            avatarUrl={profile.avatarUrl}
            borderId={profile.avatarBorderId}
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  desktopBarOuter: {
    borderBottomWidth: 1,
    width: '100%',
    alignItems: 'center',
  },
  desktopBarInner: {
    width: '100%',
    height: 62,
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
  },
  desktopBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 0,
  },
  desktopNav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  desktopNavBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
  },
  desktopSearch: {
    flex: 1,
    maxWidth: 340,
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 36,
  },
  desktopSearchInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 0,
  },
  desktopLogCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    height: 35,
    borderRadius: 10,
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  leftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  titleWrap: {
    flexShrink: 1,
    minWidth: 0,
  },
  rightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 0,
  },
  bellBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  avatarBtn: {
    padding: 1,
    position: 'relative',
  },
  reqBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reqBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '900',
    lineHeight: 11,
  },
});
