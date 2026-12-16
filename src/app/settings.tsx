import React, { useEffect, useState } from 'react';
import {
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
import { router } from 'expo-router';
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconDisc,
  IconMoon,
  IconShield,
  IconSun,
} from '@/components/icons/LinerIcons';
import { HoloAvatarDisc } from '@/components/media/HoloAvatarDisc';
import { LinerHeader } from '@/components/layout/LinerHeader';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { useSpotifySync } from '@/hooks/useSpotifySync';
import { useTranslation } from '@/i18n/useTranslation';
import { getMyBlockedAccountsRemote } from '@/services/linerRepository';
import { getSupabaseClient } from '@/services/supabase';
import { useLinerStore } from '@/store/useLinerStore';
import { useLinerTheme } from '@/theme/ThemeProvider';
import {
  DEFAULT_WIDGET_THEME,
  getWidgetPalette,
  loadWidgetSnapshot,
  saveWidgetTheme,
  WIDGET_ACCENT_PRESETS,
  type WidgetSurfaceTheme,
  type WidgetThemeConfig,
} from '@/widgets/widgetStorage';
import type {
  AppLocale,
  BlockedAccountSummary,
  CommentPolicy,
  ReviewPrivacy,
  ThemePreference,
} from '@/types/liner';

/**
 * Dedicated Settings & Configuration Screen (accessed via Gear icon on Profile).
 * Includes prominent Language / Idioma selector, Hardware Finish, Y2K Physical Media Grammar,
 * Spotify Listening Sync, Privacy & Safety (with resolved Blocked Accounts), and Account.
 */
export default function SettingsScreen() {
  const theme = useLinerTheme();
  const { t, locale, formatRelativeTime } = useTranslation();
  const { isDesktop } = useResponsiveLayout();

  const [keywordDraft, setKeywordDraft] = useState('');
  const [showCallbackUri, setShowCallbackUri] = useState(false);
  const [blockedAccounts, setBlockedAccounts] = useState<BlockedAccountSummary[]>([]);
  const [widgetTheme, setWidgetTheme] = useState<WidgetThemeConfig>(DEFAULT_WIDGET_THEME);

  useEffect(() => {
    void loadWidgetSnapshot().then((snap) => setWidgetTheme(snap.theme));
  }, []);

  const updateWidgetTheme = (partial: Partial<WidgetThemeConfig>) => {
    const next = { ...widgetTheme, ...partial };
    setWidgetTheme(next);
    void saveWidgetTheme(next);
  };
  const widgetPalette = getWidgetPalette(widgetTheme);

  const authMode = useLinerStore((s) => s.authMode);
  const authEmail = useLinerStore((s) => s.authEmail);
  const profile = useLinerStore((s) => s.profile);
  const settings = useLinerStore((s) => s.settings);
  const pendingFollowRequests = useLinerStore((s) => s.pendingFollowRequests);
  const setLanguage = useLinerStore((s) => s.setLanguage);
  const updateSettings = useLinerStore((s) => s.updateSettings);
  const addMutedKeyword = useLinerStore((s) => s.addMutedKeyword);
  const removeMutedKeyword = useLinerStore((s) => s.removeMutedKeyword);
  const unblockUser = useLinerStore((s) => s.unblockUser);
  const respondFollowRequest = useLinerStore((s) => s.respondFollowRequest);
  const signOutLocal = useLinerStore((s) => s.signOutLocal);
  const spotify = useSpotifySync();

  const haptic = () => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
  };

  useEffect(() => {
    if (authMode !== 'authenticated' || settings.blockedUserIds.length === 0) {
      return;
    }
    let cancelled = false;
    void getMyBlockedAccountsRemote().then((rows) => {
      if (!cancelled) {
        setBlockedAccounts(rows);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [authMode, settings.blockedUserIds]);

  const handleSignOut = async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut({ scope: 'local' });
    }
    signOutLocal();
    router.replace('/auth');
  };

  const blockedById = new Map(
    (authMode === 'authenticated' ? blockedAccounts : []).map((acc) => [acc.id, acc])
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      {isDesktop && <LinerHeader />}
      <View
        style={[
          styles.header,
          { backgroundColor: theme.colors.bgElevated, borderBottomColor: theme.colors.border },
          isDesktop && { maxWidth: 820, width: '100%', alignSelf: 'center', paddingHorizontal: 24 },
        ]}
      >
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.backRow}>
          <IconChevronLeft size={20} color={theme.colors.accent} />
          <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '700', color: theme.colors.accent }}>
            {t('common.profile')}
          </Text>
        </Pressable>
        <Text
          numberOfLines={1}
          style={{
            fontFamily: theme.fonts.mono,
            fontSize: 12,
            fontWeight: '900',
            color: theme.colors.text,
            flexShrink: 1,
          }}
        >
          {t('settings.title')}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          isDesktop && {
            maxWidth: 820,
            width: '100%',
            alignSelf: 'center',
            paddingHorizontal: 24,
            paddingTop: 22,
          },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* 0. LANGUAGE / IDIOMA */}
        <View style={styles.group}>
          <Text style={[styles.groupTitle, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
            {t('settings.languageGroup')}
          </Text>
          <View
            style={[
              styles.card,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <View style={styles.segmentRow}>
              {(
                [
                  { id: 'pt-BR', label: t('settings.languagePtBr') },
                  { id: 'en', label: t('settings.languageEn') },
                ] as { id: AppLocale; label: string }[]
              ).map((langOpt) => {
                const active = locale === langOpt.id;
                return (
                  <Pressable
                    key={langOpt.id}
                    onPress={() => {
                      haptic();
                      setLanguage(langOpt.id);
                    }}
                    style={[
                      styles.segmentBtn,
                      {
                        backgroundColor: active ? theme.colors.accent : theme.colors.surfaceAlt,
                      },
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
                      {langOpt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={{ fontSize: 11.5, color: theme.colors.muted }}>
              {t('settings.languageHint')}
            </Text>
          </View>
        </View>

        {/* 1. APPEARANCE */}
        <View style={styles.group}>
          <Text style={[styles.groupTitle, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
            {t('settings.hardwareFinish')}
          </Text>
          <View
            style={[
              styles.card,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <View style={styles.segmentRow}>
              {(
                [
                  { id: 'acrylic', label: t('common.acrylic'), icon: 'sun' },
                  { id: 'midnight', label: t('common.midnight'), icon: 'moon' },
                  { id: 'system', label: t('common.system'), icon: 'disc' },
                ] as { id: ThemePreference; label: string; icon: 'sun' | 'moon' | 'disc' }[]
              ).map((opt) => {
                const active = settings.themePreference === opt.id;
                const fg = active ? theme.colors.accentText : theme.colors.muted;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => {
                      haptic();
                      updateSettings({ themePreference: opt.id });
                    }}
                    style={[
                      styles.segmentBtn,
                      {
                        backgroundColor: active ? theme.colors.accent : theme.colors.surfaceAlt,
                      },
                    ]}
                  >
                    {opt.icon === 'sun' && <IconSun size={14} color={fg} />}
                    {opt.icon === 'moon' && <IconMoon size={14} color={fg} />}
                    {opt.icon === 'disc' && <IconDisc size={14} color={fg} />}
                    <Text
                      numberOfLines={1}
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 11,
                        fontWeight: '800',
                        color: fg,
                        flexShrink: 1,
                      }}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        {/* HOME SCREEN WIDGETS (Color Customizable Android Widgets + Live Preview) */}
        <View style={styles.group}>
          <Text style={[styles.groupTitle, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
            {t('settings.widgetsTitle')}
          </Text>
          <View
            style={[
              styles.card,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <Text style={{ fontSize: 12.5, lineHeight: 18, color: theme.colors.muted }}>
              {t('settings.widgetsDesc')}
            </Text>

            <View style={{ gap: 6 }}>
              <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10, fontWeight: '800', color: theme.colors.muted }}>
                {t('settings.widgetSurfaceLabel')}
              </Text>
              <View style={styles.segmentRow}>
                {(
                  [
                    { id: 'acrylic', label: 'ACRYLIC' },
                    { id: 'midnight', label: 'MIDNIGHT' },
                    { id: 'chrome', label: 'CHROME' },
                  ] as { id: WidgetSurfaceTheme; label: string }[]
                ).map((s) => {
                  const active = widgetTheme.surface === s.id;
                  return (
                    <Pressable
                      key={s.id}
                      onPress={() => updateWidgetTheme({ surface: s.id })}
                      style={[
                        styles.segmentBtn,
                        { backgroundColor: active ? theme.colors.accent : theme.colors.surfaceAlt },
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
                        {s.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={{ gap: 6 }}>
              <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10, fontWeight: '800', color: theme.colors.muted }}>
                {t('settings.widgetAccentLabel')}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {WIDGET_ACCENT_PRESETS.map((sw) => {
                  const active = widgetTheme.accent.toLowerCase() === sw.hex.toLowerCase();
                  return (
                    <Pressable
                      key={sw.id}
                      onPress={() => updateWidgetTheme({ accent: sw.hex })}
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 15,
                        backgroundColor: sw.hex,
                        borderWidth: active ? 2.5 : 1,
                        borderColor: active ? theme.colors.text : 'rgba(0,0,0,0.18)',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                      accessibilityLabel={sw.label}
                    >
                      {active && <IconCheck size={13} color="#FFFFFF" />}
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Live Mini Previews */}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
              {/* Small Recent Widget Preview */}
              <View
                style={{
                  width: 118,
                  height: 118,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: widgetPalette.border,
                  backgroundColor: widgetPalette.bg,
                  padding: 10,
                  justifyContent: 'space-between',
                }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ fontFamily: theme.fonts.mono, fontSize: 8.5, fontWeight: '900', color: widgetPalette.accent }}>
                    LINER
                  </Text>
                  <Text style={{ fontFamily: theme.fonts.mono, fontSize: 8, color: widgetPalette.muted }}>
                    LP
                  </Text>
                </View>
                <View>
                  <Text numberOfLines={1} style={{ fontSize: 11.5, fontWeight: '800', color: widgetPalette.text }}>
                    Blonde
                  </Text>
                  <Text numberOfLines={1} style={{ fontSize: 9.5, color: widgetPalette.muted }}>
                    Frank Ocean
                  </Text>
                </View>
                <View
                  style={{
                    backgroundColor: widgetPalette.accent,
                    borderRadius: 7,
                    paddingVertical: 4,
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ fontFamily: theme.fonts.mono, fontSize: 8.5, fontWeight: '900', color: '#FFFFFF' }}>
                    REVIEW →
                  </Text>
                </View>
              </View>

              {/* Activity Widget Preview */}
              <View
                style={{
                  flex: 1,
                  height: 118,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: widgetPalette.border,
                  backgroundColor: widgetPalette.bg,
                  padding: 10,
                  justifyContent: 'space-between',
                }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontFamily: theme.fonts.mono, fontSize: 8.5, fontWeight: '900', color: widgetPalette.accent }}>
                    ACTIVITY
                  </Text>
                  <View style={{ backgroundColor: widgetPalette.accent, borderRadius: 99, paddingHorizontal: 6, paddingVertical: 1 }}>
                    <Text style={{ fontFamily: theme.fonts.mono, fontSize: 7.5, fontWeight: '900', color: '#FFFFFF' }}>
                      2 NEW
                    </Text>
                  </View>
                </View>
                <View style={{ gap: 5 }}>
                  <View style={{ backgroundColor: widgetPalette.card, borderRadius: 8, borderWidth: 1, borderColor: widgetPalette.accent, padding: 6 }}>
                    <Text numberOfLines={1} style={{ fontSize: 9.5, fontWeight: '700', color: widgetPalette.text }}>
                      @maya.wav liked your note
                    </Text>
                  </View>
                  <View style={{ backgroundColor: widgetPalette.card, borderRadius: 8, borderWidth: 1, borderColor: widgetPalette.border, padding: 6 }}>
                    <Text numberOfLines={1} style={{ fontSize: 9.5, color: widgetPalette.muted }}>
                      @renato.lp followed you
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          </View>
        </View>

        {/* 2. LOCKED Y2K PHYSICAL MEDIA GRAMMAR */}
        <View style={styles.group}>
          <Text style={[styles.groupTitle, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
            {t('settings.physicalGrammar')}
          </Text>
          <View
            style={[
              styles.card,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <View style={styles.settingRow}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: theme.colors.text, flexShrink: 1 }}>
                {t('settings.fullAlbums')}
              </Text>
              <View style={[styles.grammarPill, { backgroundColor: theme.colors.accentSoft, borderColor: theme.colors.accent }]}>
                <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11, fontWeight: '800', color: theme.colors.accent }}>
                  {t('common.vinylLp')}
                </Text>
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />

            <View style={styles.settingRow}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: theme.colors.text, flexShrink: 1 }}>
                {t('settings.songsSingles')}
              </Text>
              <View style={[styles.grammarPill, { backgroundColor: theme.colors.accentSoft, borderColor: theme.colors.accent }]}>
                <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11, fontWeight: '800', color: theme.colors.accent }}>
                  {t('common.cdJewel')}
                </Text>
              </View>
            </View>

            <Text style={{ fontSize: 11.5, color: theme.colors.muted, lineHeight: 16 }}>
              {t('settings.grammarHint')}
            </Text>
          </View>
        </View>

        {/* 3. CONNECTED PLATFORMS */}
        <View style={styles.group}>
          <Text style={[styles.groupTitle, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
            {t('settings.connectedServices')}
          </Text>
          <View
            style={[
              styles.card,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <View style={styles.settingRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                  <View style={[styles.spotifyDot, { backgroundColor: theme.colors.spotify }]} />
                  <Text style={{ fontSize: 14, fontWeight: '800', color: theme.colors.text, flexShrink: 1 }}>
                    {t('settings.spotifyTitle')}
                  </Text>
                </View>
                <Text style={{ fontSize: 12, color: theme.colors.muted, marginTop: 3 }}>
                  {spotify.isConnected
                    ? t('settings.spotifyLinkedAs', { name: spotify.displayName || 'Spotify' })
                    : t('settings.spotifySubtitle')}
                </Text>
              </View>
              <Pressable
                onPress={() => void spotify.connectOrDisconnect()}
                style={[
                  styles.actionChip,
                  {
                    backgroundColor: spotify.isConnected
                      ? theme.colors.surfaceAlt
                      : theme.colors.spotify,
                    borderColor: spotify.isConnected ? theme.colors.border : theme.colors.spotify,
                  },
                ]}
              >
                <Text
                  style={{
                    fontFamily: theme.fonts.mono,
                    fontSize: 11,
                    fontWeight: '900',
                    color: spotify.isConnected ? theme.colors.text : '#052E16',
                  }}
                >
                  {spotify.busy
                    ? '...'
                    : spotify.isConnected
                      ? t('settings.disconnect')
                      : t('settings.connect')}
                </Text>
              </Pressable>
            </View>

            {spotify.statusMessage && (
              <Text style={{ fontSize: 12, color: theme.colors.accent }}>
                {spotify.statusMessage}
              </Text>
            )}

            <Pressable onPress={() => setShowCallbackUri((prev) => !prev)} hitSlop={6}>
              <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10.5, fontWeight: '700', color: theme.colors.muted }}>
                {showCallbackUri ? t('settings.hideUri') : t('settings.showUri')}
              </Text>
            </Pressable>
            {showCallbackUri && (
              <Text selectable style={{ fontFamily: theme.fonts.mono, fontSize: 10, color: theme.colors.muted }}>
                {t('settings.callbackUri', { uri: spotify.redirectUri })}
              </Text>
            )}
          </View>
        </View>

        {/* 4. PRIVACY & SAFETY */}
        <View style={styles.group}>
          <Text style={[styles.groupTitle, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
            {t('settings.privacySafety')}
          </Text>
          <View
            style={[
              styles.card,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: theme.colors.text }}>
                {t('settings.defaultAudience')}
              </Text>
              <View style={styles.segmentRow}>
                {(
                  [
                    { id: 'public', label: t('common.public') },
                    { id: 'friends', label: t('common.friends') },
                    { id: 'diary', label: t('common.diary') },
                  ] as { id: ReviewPrivacy; label: string }[]
                ).map((p) => {
                  const active = settings.defaultPrivacy === p.id;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => updateSettings({ defaultPrivacy: p.id })}
                      style={[
                        styles.segmentBtn,
                        { backgroundColor: active ? theme.colors.accent : theme.colors.surfaceAlt },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={{
                          fontFamily: theme.fonts.mono,
                          fontSize: 11,
                          fontWeight: '800',
                          color: active ? theme.colors.accentText : theme.colors.muted,
                        }}
                      >
                        {p.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: theme.colors.text }}>
                {t('settings.defaultCommentPolicy')}
              </Text>
              <View style={styles.segmentRow}>
                {(
                  [
                    { id: 'friends', label: t('settings.friendsOnly') },
                    { id: 'everyone', label: t('common.everyone') },
                    { id: 'off', label: t('common.off') },
                  ] as { id: CommentPolicy; label: string }[]
                ).map((c) => {
                  const active = settings.defaultCommentPolicy === c.id;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => updateSettings({ defaultCommentPolicy: c.id })}
                      style={[
                        styles.segmentBtn,
                        { backgroundColor: active ? theme.colors.accent : theme.colors.surfaceAlt },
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
                        {c.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />

            <Pressable
              onPress={() =>
                updateSettings({
                  contributeToCommunityScores: !settings.contributeToCommunityScores,
                })
              }
              style={styles.settingRow}
            >
              <Text style={{ fontSize: 13.5, color: theme.colors.text, flex: 1, paddingRight: 10 }}>
                {t('settings.includeCommunityScores')}
              </Text>
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 11,
                  fontWeight: '800',
                  color: settings.contributeToCommunityScores
                    ? theme.colors.accent
                    : theme.colors.muted,
                }}
              >
                {settings.contributeToCommunityScores ? t('common.on') : t('common.off').toUpperCase()}
              </Text>
            </Pressable>

            <Pressable
              onPress={() =>
                updateSettings({ isPrivateAccount: !settings.isPrivateAccount })
              }
              style={styles.settingRow}
            >
              <Text style={{ fontSize: 13.5, color: theme.colors.text, flex: 1, paddingRight: 10 }}>
                {t('settings.privateAccount')}
              </Text>
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 11,
                  fontWeight: '800',
                  color: settings.isPrivateAccount ? theme.colors.accent : theme.colors.muted,
                }}
              >
                {settings.isPrivateAccount
                  ? t('onboarding.privateStatus')
                  : t('onboarding.openStatus')}
              </Text>
            </Pressable>

            {/* Pending Follow Requests */}
            {pendingFollowRequests.length > 0 && (
              <>
                <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />
                <View style={{ gap: 8 }}>
                  <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10.5, fontWeight: '800', color: theme.colors.accent }}>
                    {t('settings.followRequests', { count: pendingFollowRequests.length })}
                  </Text>
                  {pendingFollowRequests.map((req) => {
                    const rel =
                      (req.createdAtIso ? formatRelativeTime(req.createdAtIso) : '') ||
                      req.createdAtLabel;
                    return (
                      <View key={req.followerId} style={styles.settingRow}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '700', color: theme.colors.text }}>
                            @{req.handle}
                          </Text>
                          <Text style={{ fontSize: 11, color: theme.colors.muted }}>
                            {rel}
                          </Text>
                        </View>
                        <View style={{ flexDirection: 'row', gap: 6 }}>
                          <Pressable
                            onPress={() => void respondFollowRequest(req.followerId, true)}
                            style={[styles.miniPill, { backgroundColor: theme.colors.accent }]}
                          >
                            <IconCheck size={13} color="#FFFFFF" />
                          </Pressable>
                          <Pressable
                            onPress={() => void respondFollowRequest(req.followerId, false)}
                            style={[styles.miniPill, { backgroundColor: theme.colors.surfaceAlt }]}
                          >
                            <IconClose size={13} color={theme.colors.muted} />
                          </Pressable>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </>
            )}

            <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />

            {/* Muted Keywords */}
            <View style={{ gap: 8 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: theme.colors.text }}>
                {t('settings.mutedKeywords')}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  value={keywordDraft}
                  onChangeText={setKeywordDraft}
                  placeholder={t('settings.mutedPlaceholder')}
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
                <Pressable
                  onPress={() => {
                    addMutedKeyword(keywordDraft);
                    setKeywordDraft('');
                  }}
                  style={[styles.actionChip, { backgroundColor: theme.colors.accent, borderColor: theme.colors.accent }]}
                >
                  <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11, fontWeight: '800', color: '#fff' }}>
                    {t('settings.muteBtn')}
                  </Text>
                </Pressable>
              </View>
              {settings.mutedKeywords.length > 0 && (
                <View style={styles.chipWrap}>
                  {settings.mutedKeywords.map((kw) => (
                    <Pressable
                      key={kw}
                      onPress={() => removeMutedKeyword(kw)}
                      style={[
                        styles.mutedChip,
                        { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
                      ]}
                    >
                      <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11, color: theme.colors.text }}>
                        {kw}
                      </Text>
                      <IconClose size={11} color={theme.colors.muted} />
                    </Pressable>
                  ))}
                </View>
              )}
            </View>

            {/* Blocked Users with Unblock */}
            {settings.blockedUserIds.length > 0 && (
              <>
                <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />
                <View style={{ gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <IconShield size={14} color={theme.colors.danger} />
                    <Text style={{ fontSize: 13, fontWeight: '700', color: theme.colors.text }}>
                      {t('settings.blockedAccounts', { count: settings.blockedUserIds.length })}
                    </Text>
                  </View>
                  {settings.blockedUserIds.map((uid) => {
                    const summary = blockedById.get(uid);
                    const label = summary ? `@${summary.handle}` : uid.slice(0, 14);
                    const initial = summary?.displayName || summary?.handle || 'U';
                    return (
                      <View key={uid} style={styles.settingRow}>
                        <View style={styles.blockedUserLeft}>
                          <HoloAvatarDisc
                            initial={initial}
                            size={28}
                            avatarUrl={summary?.avatarUrl}
                            borderId={summary?.avatarBorderId}
                          />
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '700', color: theme.colors.text }}>
                              {label}
                            </Text>
                            {summary?.displayName && summary.displayName !== summary.handle ? (
                              <Text numberOfLines={1} style={{ fontSize: 11, color: theme.colors.muted }}>
                                {summary.displayName}
                              </Text>
                            ) : null}
                          </View>
                        </View>
                        <Pressable
                          onPress={() => void unblockUser(uid)}
                          style={[
                            styles.actionChip,
                            { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
                          ]}
                        >
                          <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11, fontWeight: '700', color: theme.colors.text }}>
                            {t('common.unblock')}
                          </Text>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              </>
            )}
          </View>
        </View>

        {/* 5. ACCOUNT */}
        <View style={styles.group}>
          <Text style={[styles.groupTitle, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
            {t('settings.accountGroup')}
          </Text>
          <View
            style={[
              styles.card,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <Pressable
              onPress={() => router.push('/onboarding')}
              style={styles.settingRow}
            >
              <Text style={{ fontSize: 14, fontWeight: '700', color: theme.colors.text }}>
                {t('settings.runOnboarding')}
              </Text>
              <IconChevronRight size={16} color={theme.colors.muted} />
            </Pressable>

            <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />

            <View style={styles.settingRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '700', color: theme.colors.text }}>
                  {authMode === 'authenticated'
                    ? authEmail || `@${profile.handle}`
                    : t('settings.offlineDemo')}
                </Text>
                <Text style={{ fontSize: 11.5, color: theme.colors.muted }}>
                  {authMode === 'authenticated'
                    ? t('settings.syncedLive')
                    : t('settings.signInPrompt')}
                </Text>
              </View>
              {authMode === 'authenticated' ? (
                <Pressable
                  onPress={() => void handleSignOut()}
                  style={[
                    styles.actionChip,
                    { backgroundColor: 'rgba(220,38,38,0.12)', borderColor: theme.colors.danger },
                  ]}
                >
                  <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11, fontWeight: '800', color: theme.colors.danger }}>
                    {t('settings.signOut')}
                  </Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => router.push('/auth')}
                  style={[
                    styles.actionChip,
                    { backgroundColor: theme.colors.accent, borderColor: theme.colors.accent },
                  ]}
                >
                  <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11, fontWeight: '800', color: '#fff' }}>
                    {t('auth.signIn')}
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
        </View>
      </ScrollView>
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
    justifyContent: 'space-between',
    gap: 8,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minWidth: 72,
    flexShrink: 1,
  },
  headerSpacer: {
    minWidth: 56,
    flexShrink: 1,
  },
  scroll: {
    padding: 14,
    paddingBottom: 96,
    gap: 18,
  },
  group: { gap: 8 },
  groupTitle: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    paddingHorizontal: 2,
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 12,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 6,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    width: '100%',
  },
  grammarPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  miniPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spotifyDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  actionChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: 'center',
    flexShrink: 0,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontSize: 13.5,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  mutedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  blockedUserLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
    minWidth: 0,
  },
});
