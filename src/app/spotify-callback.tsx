import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { LinerLogo } from '@/components/brand/LinerLogo';
import { useTranslation } from '@/i18n/useTranslation';
import {
  exchangeSpotifyCode,
  fetchSpotifyDisplayName,
  fetchSpotifyRecentWithCatalog,
  isSpotifyForbiddenError,
  isSpotifyUnauthorizedError,
} from '@/services/music/spotifyProvider';
import {
  claimSpotifyCodeExchange,
  clearSpotifyTokens,
  consumePendingSpotifyPkce,
  saveSpotifyTokens,
  trackSpotifyCodeExchange,
} from '@/services/music/spotifyTokenStore';
import { useLinerStore } from '@/store/useLinerStore';
import { useLinerTheme } from '@/theme/ThemeProvider';

// Completes Web OAuth popups by returning the auth response to the opener window.
const popupCompletion = WebBrowser.maybeCompleteAuthSession();

/**
 * Handles Spotify OAuth PKCE redirects for both:
 * 1) Web popup sessions (handled immediately by WebBrowser.maybeCompleteAuthSession)
 * 2) Direct mobile deep links (liner://spotify-callback?code=...&state=...) or same-tab web redirects
 */
export default function SpotifyCallbackScreen() {
  const theme = useLinerTheme();
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ code?: string; error?: string; state?: string }>();
  const errorParam = typeof params.error === 'string' ? params.error : undefined;
  const codeParam = typeof params.code === 'string' ? params.code : undefined;
  const stateParam = typeof params.state === 'string' ? params.state : undefined;

  const [status, setStatus] = useState<'working' | 'done' | 'error'>(
    errorParam ? 'error' : 'working'
  );
  const [returnTarget, setReturnTarget] = useState<'/onboarding' | '/settings'>('/settings');
  const [errorMsg, setErrorMsg] = useState<string | null>(
    errorParam ? t('spotify.declined', { error: errorParam }) : null
  );
  const [connectedName, setConnectedName] = useState<string | null>(null);

  const authUserId = useLinerStore((s) => s.authUserId);
  const connectSpotifyLocal = useLinerStore((s) => s.connectSpotifyLocal);
  const disconnectSpotifyLocal = useLinerStore((s) => s.disconnectSpotifyLocal);
  const upsertCatalogItems = useLinerStore((s) => s.upsertCatalogItems);
  const setSuggestions = useLinerStore((s) => s.setSuggestions);

  useEffect(() => {
    if (popupCompletion.type === 'success' || errorParam) {
      return;
    }

    if (!codeParam) {
      const timer = setTimeout(() => {
        router.replace('/settings');
      }, 900);
      return () => clearTimeout(timer);
    }

    let cancelled = false;
    void (async () => {
      try {
        const pending = await consumePendingSpotifyPkce();
        if (!pending) {
          // Check if `useSpotifySync` already claimed/completed this exact code
          const claim = claimSpotifyCodeExchange(codeParam);
          if (claim.alreadyHandled) {
            if (claim.waitForInFlight) {
              await claim.waitForInFlight.catch(() => false);
            }
            if (!cancelled) {
              router.replace(returnTarget);
            }
            return;
          }
          if (!cancelled) {
            setStatus('error');
            setErrorMsg(t('spotify.sessionExpired'));
          }
          return;
        }

        const nextReturn = pending.returnTo === '/onboarding' ? '/onboarding' : '/settings';
        if (!cancelled) setReturnTarget(nextReturn);

        if (pending.state && stateParam !== pending.state) {
          if (!cancelled) {
            setStatus('error');
            setErrorMsg(t('spotify.stateMismatch'));
          }
          return;
        }

        const claim = claimSpotifyCodeExchange(codeParam);
        if (claim.alreadyHandled) {
          if (claim.waitForInFlight) {
            await claim.waitForInFlight.catch(() => false);
          }
          if (!cancelled) {
            router.replace(nextReturn);
          }
          return;
        }

        const targetUserId = pending.authUserId !== undefined ? pending.authUserId : authUserId;
        let resolvedDisplayName = '';

        const exchangePromise = (async () => {
          const tokenRes = await exchangeSpotifyCode(
            codeParam,
            pending.codeVerifier,
            pending.redirectUri
          );
          const displayName = await fetchSpotifyDisplayName(tokenRes.accessToken);
          resolvedDisplayName = displayName;

          await saveSpotifyTokens(
            {
              accessToken: tokenRes.accessToken,
              refreshToken: tokenRes.refreshToken,
              expiresAt: Date.now() + (tokenRes.expiresIn ?? 3600) * 1000,
              displayName,
              authUserId: targetUserId,
            },
            targetUserId
          );

          connectSpotifyLocal(displayName);

          try {
            const { items, suggestions } = await fetchSpotifyRecentWithCatalog(tokenRes.accessToken);
            if (items.length > 0) upsertCatalogItems(items);
            if (suggestions.length > 0) setSuggestions(suggestions);
          } catch (recentErr) {
            if (isSpotifyForbiddenError(recentErr)) {
              throw recentErr;
            }
            if (isSpotifyUnauthorizedError(recentErr)) {
              throw recentErr;
            }
          }

          return true;
        })();

        await trackSpotifyCodeExchange(codeParam, exchangePromise);

        if (!cancelled) {
          setConnectedName(resolvedDisplayName);
          setStatus('done');
          setTimeout(() => {
            router.replace(nextReturn);
          }, 700);
        }
      } catch (err) {
        if (isSpotifyForbiddenError(err)) {
          await clearSpotifyTokens(authUserId);
          disconnectSpotifyLocal();
          if (!cancelled) {
            setStatus('error');
            setErrorMsg(t('spotify.forbidden403'));
          }
          return;
        }
        if (isSpotifyUnauthorizedError(err)) {
          await clearSpotifyTokens(authUserId);
          disconnectSpotifyLocal();
          if (!cancelled) {
            setStatus('error');
            setErrorMsg(t('spotify.revoked'));
          }
          return;
        }
        if (!cancelled) {
          setStatus('error');
          setErrorMsg(
            err instanceof Error
              ? t('spotify.exchangeFailed', { error: err.message })
              : t('spotify.exchangeUnknown')
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    codeParam,
    errorParam,
    stateParam,
    authUserId,
    returnTarget,
    connectSpotifyLocal,
    disconnectSpotifyLocal,
    upsertCatalogItems,
    setSuggestions,
    t,
  ]);

  const displayMessage =
    status === 'error'
      ? errorMsg || t('spotify.exchangeUnknown')
      : status === 'done' && connectedName
        ? t('spotify.connectedAs', { name: connectedName })
        : t('spotify.finishing');

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.bg }]}>
      <View
        style={[
          styles.card,
          { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
        ]}
      >
        <LinerLogo size={48} holeColor={theme.colors.surface} />
        {status === 'working' && (
          <ActivityIndicator size="small" color={theme.colors.accent} style={{ marginTop: 8 }} />
        )}
        <Text
          style={{
            fontFamily: theme.fonts.mono,
            fontSize: 13,
            fontWeight: '800',
            color: status === 'error' ? theme.colors.danger : theme.colors.text,
            textAlign: 'center',
          }}
        >
          {displayMessage}
        </Text>

        {status !== 'working' && (
          <Pressable
            onPress={() => router.replace(returnTarget)}
            style={[styles.btn, { backgroundColor: theme.colors.accent }]}
          >
            <Text style={{ fontFamily: theme.fonts.mono, fontSize: 12, fontWeight: '800', color: '#fff' }}>
              {t('spotify.returnToLiner')}
            </Text>
          </Pressable>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    borderWidth: 1,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  btn: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
  },
});
