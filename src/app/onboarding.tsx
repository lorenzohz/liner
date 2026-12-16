import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { LinerLogo } from '@/components/brand/LinerLogo';
import { PhysicalMedia } from '@/components/media/PhysicalMedia';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { useSpotifySync } from '@/hooks/useSpotifySync';
import { useTranslation } from '@/i18n/useTranslation';
import { useLinerStore } from '@/store/useLinerStore';
import { useLinerTheme } from '@/theme/ThemeProvider';
import type { AppLocale, ReviewPrivacy, ThemePreference } from '@/types/liner';

/**
 * Skippable, Reopen-Anytime "Deck Setup" Onboarding Flow.
 * Step 1: Language / Idioma & Hardware Finish (Acrylic Day / Midnight Night / System)
 * Step 2: Locked Y2K Physical Media Grammar (Full Albums → Vinyl LP, Songs → CD Jewel Case)
 * Step 3: Safety Baseline, Community Scores Opt-Out & Consent-First Spotify PKCE Link
 */
export default function OnboardingModal() {
  const theme = useLinerTheme();
  const { t, locale } = useTranslation();
  const { isDesktop } = useResponsiveLayout();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [showCallback, setShowCallback] = useState(false);

  const settings = useLinerStore((s) => s.settings);
  const updateSettings = useLinerStore((s) => s.updateSettings);
  const setLanguage = useLinerStore((s) => s.setLanguage);
  const spotify = useSpotifySync();

  const tapHaptic = () => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
  };

  const handleSpotifyConnect = async () => {
    tapHaptic();
    await spotify.connectOrDisconnect();
  };

  const closeOrHome = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  const finishSetup = () => {
    updateSettings({ onboardingCompleted: true });
    closeOrHome();
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.bg }]}>
      {/* Modal Header */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.colors.bgElevated,
            borderBottomColor: theme.colors.border,
          },
        ]}
      >
        <View style={styles.headerLeft}>
          <LinerLogo size={28} holeColor={theme.colors.bgElevated} />
          <View style={{ flexShrink: 1 }}>
            <Text style={{ fontFamily: theme.fonts.mono, fontSize: 13, fontWeight: '900', letterSpacing: 2, color: theme.colors.text }}>
              LINER
            </Text>
            <Text numberOfLines={1} style={{ fontFamily: theme.fonts.mono, fontSize: 10, color: theme.colors.muted }}>
              {t('onboarding.step', { step })}
            </Text>
          </View>
        </View>

        <Pressable
          onPress={closeOrHome}
          style={[
            styles.skipBtn,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          ]}
        >
          <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11, fontWeight: '700', color: theme.colors.muted }}>
            {t('onboarding.finishLater')}
          </Text>
        </Pressable>
      </View>

      {/* Progress Bar */}
      <View style={styles.progressTrack}>
        {[1, 2, 3].map((n) => (
          <View
            key={n}
            style={[
              styles.progressSeg,
              { backgroundColor: n <= step ? theme.colors.accent : theme.colors.border },
            ]}
          />
        ))}
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollBody,
          isDesktop && { maxWidth: 680, width: '100%', alignSelf: 'center', paddingHorizontal: 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {step === 1 && (
          <View style={styles.stepWrap}>
            <View style={styles.heroCenter}>
              <View
                style={[
                  styles.logoTile,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                ]}
              >
                <LinerLogo size={54} holeColor={theme.colors.surface} />
              </View>
              <Text style={[styles.stepTitle, { color: theme.colors.text, textAlign: 'center' }]}>
                {t('onboarding.step1Title')}
              </Text>
              <Text style={[styles.stepSub, { color: theme.colors.muted }]}>
                {t('onboarding.step1Sub')}
              </Text>
            </View>

            {/* Language Selector */}
            <View
              style={[
                styles.card,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
              ]}
            >
              <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10, fontWeight: '800', color: theme.colors.muted }}>
                {t('settings.languageGroup')}
              </Text>
              <View style={styles.langRow}>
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
                        tapHaptic();
                        setLanguage(langOpt.id);
                      }}
                      style={[
                        styles.langPill,
                        {
                          backgroundColor: active ? theme.colors.accent : theme.colors.surfaceAlt,
                          borderColor: active ? theme.colors.accent : theme.colors.border,
                        },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={{
                          fontFamily: theme.fonts.mono,
                          fontSize: 11,
                          fontWeight: '800',
                          color: active ? theme.colors.accentText : theme.colors.text,
                        }}
                      >
                        {langOpt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {(
              [
                {
                  id: 'acrylic',
                  title: t('onboarding.finishAcrylicTitle'),
                  desc: t('onboarding.finishAcrylicDesc'),
                  previewBg: '#F5F4F0',
                  previewText: '#151412',
                },
                {
                  id: 'midnight',
                  title: t('onboarding.finishMidnightTitle'),
                  desc: t('onboarding.finishMidnightDesc'),
                  previewBg: '#0C0C0E',
                  previewText: '#F6F4EF',
                },
                {
                  id: 'system',
                  title: t('onboarding.finishSystemTitle'),
                  desc: t('onboarding.finishSystemDesc'),
                  previewBg: theme.colors.surface,
                  previewText: theme.colors.text,
                },
              ] as {
                id: ThemePreference;
                title: string;
                desc: string;
                previewBg: string;
                previewText: string;
              }[]
            ).map((opt) => {
              const active = settings.themePreference === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => {
                    tapHaptic();
                    updateSettings({ themePreference: opt.id });
                  }}
                  style={[
                    styles.choiceCard,
                    {
                      backgroundColor: opt.previewBg,
                      borderColor: active ? theme.colors.accent : theme.colors.border,
                      borderWidth: active ? 2 : 1,
                    },
                  ]}
                >
                  <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                    <Text
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 12,
                        fontWeight: '800',
                        color: active ? theme.colors.accent : opt.previewText,
                      }}
                    >
                      {opt.title}
                    </Text>
                    <Text style={{ fontSize: 12, color: opt.previewText, opacity: 0.78 }}>
                      {opt.desc}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.radioDot,
                      {
                        borderColor: theme.colors.accent,
                        backgroundColor: active ? theme.colors.accent : 'transparent',
                      },
                    ]}
                  >
                    {active && <Text style={{ color: '#fff', fontSize: 11, fontWeight: '900' }}>✓</Text>}
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        {step === 2 && (
          <View style={styles.stepWrap}>
            <View style={{ gap: 4 }}>
              <Text style={[styles.stepTitle, { color: theme.colors.text }]}>
                {t('onboarding.step2Title')}
              </Text>
              <Text style={[styles.stepSub, { color: theme.colors.muted, textAlign: 'left' }]}>
                {t('onboarding.step2Sub')}
              </Text>
            </View>

            {/* Full Albums → Vinyl LP (Locked Invariant) */}
            <View
              style={[
                styles.formatCard,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
              ]}
            >
              <PhysicalMedia
                format="vinyl"
                coverSeed="amber"
                size={72}
                active
              />
              <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                <Text style={{ fontSize: 14, fontWeight: '900', color: theme.colors.text }}>
                  {t('onboarding.fullAlbums')}
                </Text>
                <View
                  style={[
                    styles.lockedBadge,
                    { backgroundColor: theme.colors.accentSoft, borderColor: theme.colors.accent },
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
                    {t('onboarding.lockedToFormat', { format: t('common.vinylLp') })}
                  </Text>
                </View>
              </View>
            </View>

            {/* Individual Songs → CD Jewel Case (Locked Invariant) */}
            <View
              style={[
                styles.formatCard,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
              ]}
            >
              <PhysicalMedia
                format="cd"
                coverSeed="chrome"
                size={72}
                active
              />
              <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                <Text style={{ fontSize: 14, fontWeight: '900', color: theme.colors.text }}>
                  {t('onboarding.songsSingles')}
                </Text>
                <View
                  style={[
                    styles.lockedBadge,
                    { backgroundColor: theme.colors.accentSoft, borderColor: theme.colors.accent },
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
                    {t('onboarding.lockedToFormat', { format: t('common.cdJewel') })}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        )}

        {step === 3 && (
          <View style={styles.stepWrap}>
            <View style={{ gap: 4 }}>
              <Text style={[styles.stepTitle, { color: theme.colors.text }]}>
                {t('onboarding.step3Title')}
              </Text>
              <Text style={[styles.stepSub, { color: theme.colors.muted, textAlign: 'left' }]}>
                {t('onboarding.step3Sub')}
              </Text>
            </View>

            {/* Default Review Visibility */}
            <View
              style={[
                styles.card,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
              ]}
            >
              <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10, fontWeight: '800', color: theme.colors.muted }}>
                {t('onboarding.defaultAudience')}
              </Text>
              {(
                [
                  {
                    id: 'public',
                    title: t('onboarding.audPublicTitle'),
                    desc: t('onboarding.audPublicDesc'),
                  },
                  {
                    id: 'friends',
                    title: t('onboarding.audFriendsTitle'),
                    desc: t('onboarding.audFriendsDesc'),
                  },
                  {
                    id: 'diary',
                    title: t('onboarding.audDiaryTitle'),
                    desc: t('onboarding.audDiaryDesc'),
                  },
                ] as { id: ReviewPrivacy; title: string; desc: string }[]
              ).map((p) => {
                const active = settings.defaultPrivacy === p.id;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => {
                      tapHaptic();
                      updateSettings({ defaultPrivacy: p.id });
                    }}
                    style={[
                      styles.subChoice,
                      {
                        backgroundColor: active ? theme.colors.accentSoft : theme.colors.surfaceAlt,
                        borderColor: active ? theme.colors.accent : theme.colors.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '800', color: theme.colors.text }}>
                      {p.title}
                    </Text>
                    <Text style={{ fontSize: 11.5, color: theme.colors.muted, marginTop: 2 }}>
                      {p.desc}
                    </Text>
                  </Pressable>
                );
              })}

              {/* Opt-out toggles */}
              <Pressable
                onPress={() =>
                  updateSettings({
                    contributeToCommunityScores: !settings.contributeToCommunityScores,
                  })
                }
                style={styles.toggleRow}
              >
                <Text style={{ fontSize: 12.5, color: theme.colors.text, flex: 1 }}>
                  {t('onboarding.optInScores')}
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
                  {settings.contributeToCommunityScores ? t('common.on') : t('onboarding.optedOut')}
                </Text>
              </Pressable>

              <Pressable
                onPress={() =>
                  updateSettings({ isPrivateAccount: !settings.isPrivateAccount })
                }
                style={styles.toggleRow}
              >
                <Text style={{ fontSize: 12.5, color: theme.colors.text, flex: 1 }}>
                  {t('onboarding.privateAccountToggle')}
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
            </View>

            {/* Spotify Consent-First Card */}
            <View
              style={[
                styles.card,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
              ]}
            >
              <View style={styles.spotifyTop}>
                <View style={styles.spotifyLabelRow}>
                  <View style={[styles.spotifyDot, { backgroundColor: theme.colors.spotify }]} />
                  <Text
                    numberOfLines={2}
                    style={{ fontSize: 14, fontWeight: '900', color: theme.colors.text, flexShrink: 1 }}
                  >
                    {t('onboarding.spotifyTitle')}
                  </Text>
                </View>
                <Pressable
                  onPress={handleSpotifyConnect}
                  style={[
                    styles.spotifyBtn,
                    {
                      backgroundColor: settings.spotifyConnected
                        ? theme.colors.foil
                        : theme.colors.spotify,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 11,
                      fontWeight: '900',
                      color: settings.spotifyConnected ? theme.colors.foilText : '#052E16',
                    }}
                  >
                    {spotify.busy
                      ? t('onboarding.spotifySyncing')
                      : settings.spotifyConnected
                        ? t('onboarding.spotifyConnected')
                        : t('onboarding.spotifyConnect')}
                  </Text>
                </Pressable>
              </View>
              {spotify.statusMessage ? (
                <Text
                  style={{
                    fontFamily: theme.fonts.mono,
                    fontSize: 10.5,
                    color: theme.colors.accent,
                  }}
                >
                  {spotify.statusMessage}
                </Text>
              ) : null}
              <Text style={{ fontSize: 12, color: theme.colors.muted, lineHeight: 17 }}>
                {t('onboarding.spotifyDesc')}
              </Text>

              <Pressable onPress={() => setShowCallback((prev) => !prev)} hitSlop={6}>
                <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10.5, fontWeight: '700', color: theme.colors.muted }}>
                  {showCallback ? t('onboarding.hideCallback') : t('onboarding.showCallback')}
                </Text>
              </Pressable>
              {showCallback && (
                <Text selectable style={{ fontFamily: theme.fonts.mono, fontSize: 10, color: theme.colors.muted }}>
                  {t('onboarding.redirectUri', { uri: spotify.redirectUri })}
                </Text>
              )}
            </View>
          </View>
        )}
      </ScrollView>

      {/* Bottom Action Bar */}
      <View
        style={[
          styles.footer,
          { backgroundColor: theme.colors.surface, borderTopColor: theme.colors.border },
        ]}
      >
        {step > 1 && (
          <Pressable
            onPress={() => setStep((s) => (s === 3 ? 2 : 1))}
            style={[
              styles.backBtn,
              { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
            ]}
          >
            <Text style={{ fontFamily: theme.fonts.mono, fontSize: 12, fontWeight: '800', color: theme.colors.text }}>
              ← {t('common.back')}
            </Text>
          </Pressable>
        )}

        <Pressable
          onPress={() => {
            tapHaptic();
            if (step < 3) {
              setStep((s) => (s === 1 ? 2 : 3));
            } else {
              finishSetup();
            }
          }}
          style={[styles.nextBtn, { backgroundColor: theme.colors.accent }]}
        >
          <Text
            style={{
              fontFamily: theme.fonts.mono,
              fontSize: 12,
              fontWeight: '900',
              color: theme.colors.accentText,
              letterSpacing: 0.6,
              textAlign: 'center',
            }}
          >
            {step === 1
              ? t('onboarding.nextStep2')
              : step === 2
                ? t('onboarding.nextStep3')
                : t('onboarding.finishBtn')}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  skipBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 0,
  },
  progressTrack: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  progressSeg: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  scrollBody: {
    padding: 16,
    paddingBottom: 32,
  },
  stepWrap: {
    gap: 14,
  },
  heroCenter: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  logoTile: {
    width: 78,
    height: 78,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepTitle: {
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  stepSub: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  langRow: {
    flexDirection: 'row',
    gap: 8,
  },
  langPill: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceCard: {
    borderRadius: 16,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  radioDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.8,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  formatCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  lockedBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  subChoice: {
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
    gap: 10,
  },
  spotifyTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  spotifyLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  spotifyDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    flexShrink: 0,
  },
  spotifyBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    flexShrink: 0,
  },
  footer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: 10,
  },
  backBtn: {
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    flexShrink: 0,
  },
  nextBtn: {
    flex: 1,
    paddingVertical: 13,
    paddingHorizontal: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
