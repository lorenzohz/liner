import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { LinerLogo } from '@/components/brand/LinerLogo';
import { useTranslation } from '@/i18n/useTranslation';
import { useLinerStore } from '@/store/useLinerStore';
import { useLinerTheme } from '@/theme/ThemeProvider';

/**
 * Landing route for Supabase email verification & password recovery deep links
 * (`liner://auth-callback` on Android/iOS). Session exchange happens in `_layout.tsx`.
 */
export default function AuthCallbackScreen() {
  const theme = useLinerTheme();
  const { t } = useTranslation();

  const authInitialized = useLinerStore((s) => s.authInitialized);
  const authMode = useLinerStore((s) => s.authMode);
  const hydrating = useLinerStore((s) => s.hydrating);
  const onboardingCompleted = useLinerStore((s) => s.settings.onboardingCompleted);

  useEffect(() => {
    if (!authInitialized || hydrating) return;
    if (authMode === 'authenticated') {
      router.replace(onboardingCompleted ? '/(tabs)' : '/onboarding');
      return;
    }
    const timer = setTimeout(() => {
      router.replace('/auth');
    }, 3500);
    return () => clearTimeout(timer);
  }, [authInitialized, hydrating, authMode, onboardingCompleted]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.bg }]}>
      <View style={styles.center}>
        <LinerLogo size={54} holeColor={theme.colors.bg} />
        <ActivityIndicator color={theme.colors.accent} style={{ marginTop: 18 }} />
        <Text
          style={{
            marginTop: 12,
            fontFamily: theme.fonts.mono,
            fontSize: 12,
            color: theme.colors.muted,
            textAlign: 'center',
          }}
        >
          {t('auth.completingVerification')}
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
});
