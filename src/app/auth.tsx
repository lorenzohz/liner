import React, { useEffect, useState } from 'react';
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
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { LinerLogo } from '@/components/brand/LinerLogo';
import { IconMoon, IconSun } from '@/components/icons/LinerIcons';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { useTranslation } from '@/i18n/useTranslation';
import { ensureUserProfile } from '@/services/linerRepository';
import { getSupabaseClient } from '@/services/supabase';
import { useLinerStore } from '@/store/useLinerStore';
import { useLinerTheme } from '@/theme/ThemeProvider';

type AuthScreenMode = 'signin' | 'signup' | 'forgot' | 'verify' | 'recovery';

function getAuthEmailRedirectUrl(): string {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}/`;
    }
    return 'https://lorenzohzz-liner.expo.app/';
  }
  return Linking.createURL('auth-callback');
}

export default function AuthScreen() {
  const theme = useLinerTheme();
  const { t, locale } = useTranslation();
  const { isDesktop } = useResponsiveLayout();
  const params = useLocalSearchParams<{ mode?: string }>();

  const [mode, setMode] = useState<AuthScreenMode>(
    params.mode === 'recovery' ? 'recovery' : 'signin'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [handle, setHandle] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [showUnconfirmedAction, setShowUnconfirmedAction] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);

  const hydrateFromSupabase = useLinerStore((s) => s.hydrateFromSupabase);
  const enterDemoMode = useLinerStore((s) => s.enterDemoMode);
  const authMode = useLinerStore((s) => s.authMode);
  const updateSettings = useLinerStore((s) => s.updateSettings);
  const setLanguage = useLinerStore((s) => s.setLanguage);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const handleResendVerification = async () => {
    const supabase = getSupabaseClient();
    const trimmedEmail = email.trim();
    if (!supabase || !trimmedEmail || resendCooldown > 0 || resending) return;

    setResending(true);
    setMessage(null);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: trimmedEmail,
        options: {
          emailRedirectTo: getAuthEmailRedirectUrl(),
        },
      });
      if (error) {
        setMessage({ kind: 'error', text: error.message });
      } else {
        setResendCooldown(60);
        setMessage({ kind: 'info', text: t('auth.infoResent') });
      }
    } catch {
      setMessage({ kind: 'error', text: t('auth.errNetwork') });
    } finally {
      setResending(false);
    }
  };

  const handleSubmit = async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setMessage({ kind: 'error', text: t('auth.errNotConfigured') });
      return;
    }

    const trimmedEmail = email.trim();
    setShowUnconfirmedAction(false);

    if (mode === 'recovery') {
      if (password.length < 6) {
        setMessage({ kind: 'error', text: t('auth.errInvalidCreds') });
        return;
      }
      setLoading(true);
      setMessage(null);
      try {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) {
          setMessage({ kind: 'error', text: error.message });
        } else {
          setMessage({ kind: 'info', text: t('auth.infoPasswordUpdated') });
          router.replace('/(tabs)');
        }
      } catch {
        setMessage({ kind: 'error', text: t('auth.errNetwork') });
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === 'verify') {
      const cleanToken = otpCode.replace(/\D/g, '').slice(0, 10);
      if (cleanToken.length < 6 || cleanToken.length > 10) {
        setMessage({ kind: 'error', text: t('auth.errInvalidCode') });
        return;
      }
      setLoading(true);
      setMessage(null);
      try {
        const { data, error } = await supabase.auth.verifyOtp({
          email: trimmedEmail,
          token: cleanToken,
          type: 'signup',
        });
        if (error) {
          setMessage({ kind: 'error', text: error.message });
          return;
        }
        if (data.user) {
          const meta = data.user.user_metadata as { handle?: string; display_name?: string };
          const fallbackHandle = (handle.trim() || trimmedEmail.split('@')[0] || 'liner')
            .toLowerCase()
            .replace(/[^a-z0-9._-]/g, '');
          await ensureUserProfile(
            data.user.id,
            meta.handle || fallbackHandle,
            meta.display_name || displayName.trim() || fallbackHandle
          );
          await hydrateFromSupabase(data.user.id, data.user.email ?? trimmedEmail);
          router.replace('/onboarding');
        }
      } catch {
        setMessage({ kind: 'error', text: t('auth.errNetwork') });
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === 'forgot') {
      if (!trimmedEmail || !trimmedEmail.includes('@')) {
        setMessage({ kind: 'error', text: t('auth.errResetEmail') });
        return;
      }
      setLoading(true);
      setMessage(null);
      try {
        const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
          redirectTo: getAuthEmailRedirectUrl(),
        });
        if (error) {
          setMessage({ kind: 'error', text: error.message });
        } else {
          setMessage({ kind: 'info', text: t('auth.infoResetSent') });
        }
      } catch {
        setMessage({ kind: 'error', text: t('auth.errNetwork') });
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!trimmedEmail || password.length < 6) {
      setMessage({
        kind: 'error',
        text: t('auth.errInvalidCreds'),
      });
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      if (mode === 'signup') {
        const cleanHandle = (handle.trim() || trimmedEmail.split('@')[0])
          .toLowerCase()
          .replace(/[^a-z0-9._-]/g, '');

        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            emailRedirectTo: getAuthEmailRedirectUrl(),
            data: {
              handle: cleanHandle,
              display_name: displayName.trim() || cleanHandle,
              language: locale,
            },
          },
        });

        if (error) {
          setMessage({ kind: 'error', text: error.message });
          setLoading(false);
          return;
        }

        if (data.user && data.session) {
          await ensureUserProfile(
            data.user.id,
            cleanHandle,
            displayName.trim() || cleanHandle
          );
          await hydrateFromSupabase(data.user.id, data.user.email ?? trimmedEmail);
          router.replace('/onboarding');
        } else {
          setOtpCode('');
          setResendCooldown(60);
          setMode('verify');
          setMessage({
            kind: 'info',
            text: t('auth.infoAccountCreated'),
          });
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });

        if (error) {
          if (/email not confirmed/i.test(error.message)) {
            setShowUnconfirmedAction(true);
            setMessage({ kind: 'error', text: t('auth.unconfirmedPrompt') });
          } else {
            setMessage({ kind: 'error', text: error.message });
          }
          setLoading(false);
          return;
        }

        if (data.user) {
          const meta = data.user.user_metadata as { handle?: string; display_name?: string };
          await ensureUserProfile(
            data.user.id,
            meta.handle || trimmedEmail.split('@')[0],
            meta.display_name || meta.handle || trimmedEmail.split('@')[0]
          );
          await hydrateFromSupabase(data.user.id, data.user.email ?? trimmedEmail);
          const completed = useLinerStore.getState().settings.onboardingCompleted;
          router.replace(completed ? '/(tabs)' : '/onboarding');
        }
      }
    } catch {
      setMessage({ kind: 'error', text: t('auth.errNetwork') });
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.bg }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            isDesktop && styles.desktopScroll,
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.contentShell,
              isDesktop && [
                styles.desktopShell,
                {
                  backgroundColor: theme.colors.bgElevated,
                  borderColor: theme.colors.border,
                },
              ],
            ]}
          >
          <View style={styles.topBar}>
            {authMode === 'authenticated' && mode !== 'recovery' ? (
              <Pressable onPress={() => router.back()} hitSlop={8}>
                <Text style={{ fontFamily: theme.fonts.mono, fontSize: 12, fontWeight: '800', color: theme.colors.muted }}>
                  ← {t('common.back')}
                </Text>
              </Pressable>
            ) : (
              <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10.5, fontWeight: '800', color: theme.colors.accent }}>
                {t('auth.liveAccount')}
              </Text>
            )}

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Pressable
                onPress={() => setLanguage(locale === 'pt-BR' ? 'en' : 'pt-BR')}
                hitSlop={6}
                style={[
                  styles.utilBtn,
                  { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
                ]}
              >
                <Text
                  style={{
                    fontFamily: theme.fonts.mono,
                    fontSize: 10,
                    fontWeight: '800',
                    color: theme.colors.muted,
                  }}
                >
                  {locale === 'pt-BR' ? 'PT' : 'EN'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() =>
                  updateSettings({ themePreference: theme.isDark ? 'acrylic' : 'midnight' })
                }
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('header.toggleThemeA11y')}
                style={[
                  styles.utilBtn,
                  { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
                ]}
              >
                {theme.isDark ? (
                  <IconSun size={14} color={theme.colors.text} />
                ) : (
                  <IconMoon size={14} color={theme.colors.text} />
                )}
              </Pressable>
            </View>
          </View>

          <View style={styles.hero}>
            <View
              style={[
                styles.iconBox,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
              ]}
            >
              <LinerLogo size={54} holeColor={theme.colors.surface} />
            </View>
            <Text
              style={{
                fontFamily: theme.fonts.mono,
                fontSize: 22,
                fontWeight: '900',
                letterSpacing: 4,
                color: theme.colors.text,
              }}
            >
              LINER
            </Text>
            <Text style={{ fontSize: 13, color: theme.colors.muted, textAlign: 'center' }}>
              {mode === 'verify'
                ? t('auth.verifySubtitle', { email: email.trim() || '...' })
                : t('auth.subtitle')}
            </Text>
          </View>

          {/* Mode Toggle or Sub-Flow Header */}
          {mode === 'signin' || mode === 'signup' ? (
            <View
              style={[
                styles.switchBar,
                { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
              ]}
            >
              {(
                [
                  { id: 'signin', label: t('auth.signIn') },
                  { id: 'signup', label: t('auth.createAccount') },
                ] as const
              ).map((tab) => {
                const active = mode === tab.id;
                return (
                  <Pressable
                    key={tab.id}
                    onPress={() => {
                      setMode(tab.id);
                      setMessage(null);
                      setShowUnconfirmedAction(false);
                    }}
                    style={[
                      styles.switchBtn,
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
          ) : (
            <View style={styles.resetHeaderRow}>
              <Text style={{ fontFamily: theme.fonts.mono, fontSize: 12, fontWeight: '900', color: theme.colors.text }}>
                {mode === 'verify'
                  ? t('auth.verifyTitle')
                  : mode === 'recovery'
                    ? t('auth.newPasswordTitle')
                    : t('auth.resetTitle')}
              </Text>
              {mode !== 'recovery' && (
                <Pressable
                  onPress={() => {
                    setMode('signin');
                    setMessage(null);
                    setShowUnconfirmedAction(false);
                  }}
                >
                  <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11.5, fontWeight: '700', color: theme.colors.accent }}>
                    {t('auth.backToSignIn')}
                  </Text>
                </Pressable>
              )}
            </View>
          )}

          {/* Form Card */}
          <View
            style={[
              styles.card,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            {mode === 'signup' && (
              <>
                <View style={styles.field}>
                  <Text style={[styles.label, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
                    {t('auth.handleLabel')}
                  </Text>
                  <TextInput
                    value={handle}
                    onChangeText={setHandle}
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={24}
                    placeholder={t('auth.handlePlaceholder')}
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

                <View style={styles.field}>
                  <Text style={[styles.label, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
                    {t('auth.displayNameLabel')}
                  </Text>
                  <TextInput
                    value={displayName}
                    onChangeText={setDisplayName}
                    maxLength={40}
                    placeholder={t('auth.displayNamePlaceholder')}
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
              </>
            )}

            {mode !== 'verify' && mode !== 'recovery' && (
              <View style={styles.field}>
                <Text style={[styles.label, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
                  {t('auth.emailLabel')}
                </Text>
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  autoComplete="email"
                  placeholder={t('auth.emailPlaceholder')}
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
            )}

            {mode === 'verify' && (
              <View style={styles.field}>
                <Text style={[styles.label, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
                  {t('auth.verifyCodeLabel')}
                </Text>
                <TextInput
                  value={otpCode}
                  onChangeText={(val) => setOtpCode(val.replace(/\D/g, '').slice(0, 10))}
                  keyboardType="number-pad"
                  maxLength={10}
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  placeholder={t('auth.verifyCodePlaceholder')}
                  placeholderTextColor={theme.colors.muted}
                  style={[
                    styles.input,
                    styles.codeInput,
                    {
                      fontFamily: theme.fonts.mono,
                      backgroundColor: theme.colors.surfaceAlt,
                      borderColor: theme.colors.border,
                      color: theme.colors.text,
                    },
                  ]}
                />
              </View>
            )}

            {(mode === 'signin' || mode === 'signup' || mode === 'recovery') && (
              <View style={styles.field}>
                <View style={styles.passwordLabelRow}>
                  <Text style={[styles.label, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
                    {t('auth.passwordLabel')}
                  </Text>
                  {mode === 'signin' && (
                    <Pressable
                      onPress={() => {
                        setMode('forgot');
                        setMessage(null);
                        setShowUnconfirmedAction(false);
                      }}
                      hitSlop={6}
                    >
                      <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10.5, fontWeight: '700', color: theme.colors.accent }}>
                        {t('auth.forgotPassword')}
                      </Text>
                    </Pressable>
                  )}
                </View>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  placeholder={t('auth.passwordPlaceholder')}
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
            )}

            {message && (
              <View
                style={[
                  styles.msgBox,
                  {
                    backgroundColor:
                      message.kind === 'error' ? 'rgba(220,38,38,0.12)' : theme.colors.accentSoft,
                    borderColor:
                      message.kind === 'error' ? theme.colors.danger : theme.colors.accent,
                  },
                ]}
              >
                <Text
                  style={{
                    fontFamily: theme.fonts.mono,
                    fontSize: 11,
                    color: message.kind === 'error' ? theme.colors.danger : theme.colors.accent,
                  }}
                >
                  {message.text}
                </Text>
                {showUnconfirmedAction && (
                  <Pressable
                    onPress={() => {
                      setShowUnconfirmedAction(false);
                      setOtpCode('');
                      setMode('verify');
                      setMessage(null);
                    }}
                    style={{ marginTop: 8 }}
                  >
                    <Text
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 11.5,
                        fontWeight: '900',
                        color: theme.colors.accent,
                      }}
                    >
                      {t('auth.openVerifyScreen')}
                    </Text>
                  </Pressable>
                )}
              </View>
            )}

            <Pressable
              onPress={handleSubmit}
              disabled={loading}
              style={[styles.primaryBtn, { backgroundColor: theme.colors.accent, opacity: loading ? 0.7 : 1 }]}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text
                  style={{
                    fontFamily: theme.fonts.mono,
                    fontSize: 13,
                    fontWeight: '900',
                    color: theme.colors.accentText,
                    letterSpacing: 1,
                    textAlign: 'center',
                  }}
                >
                  {mode === 'signin'
                    ? t('auth.signInBtn')
                    : mode === 'signup'
                      ? t('auth.createAccountBtn')
                      : mode === 'verify'
                        ? t('auth.verifyCodeBtn')
                        : mode === 'recovery'
                          ? t('auth.newPasswordBtn')
                          : t('auth.sendResetBtn')}
                </Text>
              )}
            </Pressable>

            {mode === 'verify' && (
              <Pressable
                onPress={handleResendVerification}
                disabled={resending || resendCooldown > 0}
                style={[
                  styles.secondaryBtn,
                  {
                    borderColor: theme.colors.border,
                    backgroundColor: theme.colors.surfaceAlt,
                    opacity: resending || resendCooldown > 0 ? 0.6 : 1,
                  },
                ]}
              >
                <Text
                  style={{
                    fontFamily: theme.fonts.mono,
                    fontSize: 11.5,
                    fontWeight: '800',
                    color: theme.colors.text,
                    textAlign: 'center',
                  }}
                >
                  {resendCooldown > 0
                    ? t('auth.resendCooldown', { seconds: resendCooldown })
                    : t('auth.resendBtn')}
                </Text>
              </Pressable>
            )}
          </View>

          {mode !== 'recovery' && (
            <Pressable
              onPress={() => {
                enterDemoMode();
                router.replace('/(tabs)');
              }}
              style={styles.demoBtn}
            >
              <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11.5, color: theme.colors.muted, textAlign: 'center' }}>
                {t('auth.continueDemo')}
              </Text>
            </Pressable>
          )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    padding: 18,
    flexGrow: 1,
  },
  desktopScroll: {
    padding: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  contentShell: {
    width: '100%',
    gap: 16,
  },
  desktopShell: {
    maxWidth: 440,
    borderRadius: 24,
    borderWidth: 1,
    padding: 28,
  },
  utilBtn: {
    height: 30,
    minWidth: 30,
    paddingHorizontal: 8,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  hero: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
  },
  iconBox: {
    width: 82,
    height: 82,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchBar: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  switchBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
  },
  resetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  card: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    gap: 14,
  },
  field: {
    gap: 5,
  },
  passwordLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  label: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  input: {
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  codeInput: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 5,
    textAlign: 'center',
    paddingVertical: 12,
  },
  msgBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  primaryBtn: {
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  secondaryBtn: {
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
  },
  demoBtn: {
    alignItems: 'center',
    paddingVertical: 10,
  },
});
