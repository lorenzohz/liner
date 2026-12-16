import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as AuthSession from 'expo-auth-session';
import { usePathname } from 'expo-router';
import { useAppLocale } from '@/i18n/useTranslation';
import { translate } from '@/i18n/locale';
import {
  exchangeSpotifyCode,
  fetchSpotifyDisplayName,
  fetchSpotifyRecentWithCatalog,
  getSpotifyClientId,
  getSpotifyRedirectUri,
  isSpotifyForbiddenError,
  isSpotifyUnauthorizedError,
  SPOTIFY_DISCOVERY,
  SPOTIFY_SCOPES,
  spotifyProvider,
} from '@/services/music/spotifyProvider';
import {
  claimSpotifyCodeExchange,
  clearSpotifyTokens,
  getValidSpotifyAccessToken,
  savePendingSpotifyPkce,
  saveSpotifyTokens,
  SpotifyAuthRevokedError,
  trackSpotifyCodeExchange,
} from '@/services/music/spotifyTokenStore';
import { useLinerStore } from '@/store/useLinerStore';
import type { CatalogItem } from '@/types/liner';

/**
 * End-to-end Spotify PKCE auth, user-scoped secure token storage, private recently-played sync,
 * and live catalog search hook.
 * Keeps `connectOrDisconnect()` zero-arg by deriving `returnTo` internally via `usePathname()`.
 */
export function useSpotifySync() {
  const locale = useAppLocale();
  const pathname = usePathname();
  const returnTo: '/onboarding' | '/settings' = pathname?.includes('onboarding')
    ? '/onboarding'
    : '/settings';

  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const handledCodeRef = useRef<string | null>(null);

  const authMode = useLinerStore((s) => s.authMode);
  const authUserId = useLinerStore((s) => s.authUserId);
  const settings = useLinerStore((s) => s.settings);
  const connectSpotifyLocal = useLinerStore((s) => s.connectSpotifyLocal);
  const disconnectSpotifyLocal = useLinerStore((s) => s.disconnectSpotifyLocal);
  const upsertCatalogItems = useLinerStore((s) => s.upsertCatalogItems);
  const setSuggestions = useLinerStore((s) => s.setSuggestions);

  const clientId = getSpotifyClientId();
  const redirectUri = getSpotifyRedirectUri();

  const [request, response, promptAsync] = AuthSession.useAuthRequest(
    {
      clientId: clientId || 'demo-placeholder',
      responseType: AuthSession.ResponseType.Code,
      scopes: SPOTIFY_SCOPES,
      usePKCE: true,
      redirectUri,
    },
    SPOTIFY_DISCOVERY
  );

  const handleRevokedSession = useCallback(async () => {
    await clearSpotifyTokens(authUserId);
    disconnectSpotifyLocal();
    setStatusMessage(translate(locale, 'spotify.revoked'));
  }, [authUserId, disconnectSpotifyLocal, locale]);

  const syncRecentlyPlayed = useCallback(
    async (tokenOverride?: string) => {
      if (!clientId) return;
      let token: string | null = tokenOverride ?? null;
      try {
        if (!token) {
          token = await getValidSpotifyAccessToken(clientId, SPOTIFY_DISCOVERY, authUserId);
        }
        if (!token) return;

        const { items, suggestions } = await fetchSpotifyRecentWithCatalog(token);
        if (items.length > 0) upsertCatalogItems(items);
        if (suggestions.length > 0) setSuggestions(suggestions);
      } catch (err) {
        if (err instanceof SpotifyAuthRevokedError || isSpotifyUnauthorizedError(err)) {
          await handleRevokedSession();
        } else if (isSpotifyForbiddenError(err)) {
          setStatusMessage(translate(locale, 'spotify.forbidden403'));
        }
      }
    },
    [clientId, authUserId, upsertCatalogItems, setSuggestions, handleRevokedSession, locale]
  );

  const completeCodeExchange = useCallback(
    async (code: string, codeVerifier: string) => {
      if (handledCodeRef.current === code) return;
      const claim = claimSpotifyCodeExchange(code);
      if (claim.alreadyHandled) {
        handledCodeRef.current = code;
        if (claim.waitForInFlight) {
          await claim.waitForInFlight.catch(() => false);
        }
        return;
      }

      handledCodeRef.current = code;

      const exchangePromise = (async () => {
        try {
          const tokenRes = await exchangeSpotifyCode(code, codeVerifier, redirectUri);
          const displayName = await fetchSpotifyDisplayName(tokenRes.accessToken);
          await saveSpotifyTokens(
            {
              accessToken: tokenRes.accessToken,
              refreshToken: tokenRes.refreshToken,
              expiresAt: Date.now() + (tokenRes.expiresIn ?? 3600) * 1000,
              displayName,
              authUserId,
            },
            authUserId
          );
          connectSpotifyLocal(displayName);
          await syncRecentlyPlayed(tokenRes.accessToken);
          setStatusMessage(translate(locale, 'spotify.connectedAs', { name: displayName }));
          return true;
        } catch (err) {
          if (isSpotifyForbiddenError(err)) {
            await clearSpotifyTokens(authUserId);
            disconnectSpotifyLocal();
            setStatusMessage(translate(locale, 'spotify.forbidden403'));
          } else if (isSpotifyUnauthorizedError(err)) {
            await handleRevokedSession();
          } else {
            const detail =
              err instanceof Error
                ? err.message
                : translate(locale, 'spotify.exchangeUnknown');
            setStatusMessage(translate(locale, 'spotify.exchangeFailed', { error: detail }));
          }
          return false;
        } finally {
          setBusy(false);
        }
      })();

      await trackSpotifyCodeExchange(code, exchangePromise);
    },
    [
      redirectUri,
      authUserId,
      connectSpotifyLocal,
      disconnectSpotifyLocal,
      syncRecentlyPlayed,
      handleRevokedSession,
      locale,
    ]
  );

  useEffect(() => {
    if (response?.type === 'success' && response.params.code && request?.codeVerifier) {
      const returnedState = response.params.state;
      if (request.state && returnedState && returnedState !== request.state) {
        return;
      }
      const code = response.params.code;
      const verifier = request.codeVerifier;
      void Promise.resolve().then(() => completeCodeExchange(code, verifier));
    }
  }, [response, request?.codeVerifier, request?.state, completeCodeExchange]);

  const derivedResponseError =
    response?.type === 'error'
      ? translate(locale, 'spotify.oauthError', {
          detail: response.error?.message || response.params?.error || 'OAuth error',
        })
      : response?.type === 'success' &&
          request?.state &&
          response.params.state &&
          response.params.state !== request.state
        ? translate(locale, 'spotify.stateMismatch')
        : null;

  const connectOrDisconnect = useCallback(async () => {
    setStatusMessage(null);
    if (settings.spotifyConnected) {
      await clearSpotifyTokens(authUserId);
      disconnectSpotifyLocal();
      setStatusMessage(translate(locale, 'spotify.disconnected'));
      return;
    }

    if (!clientId) {
      if (authMode === 'demo') {
        connectSpotifyLocal('Demo Spotify Deck');
        setStatusMessage(translate(locale, 'spotify.demoConnected'));
      } else {
        setStatusMessage(translate(locale, 'spotify.missingClientId'));
      }
      return;
    }

    if (!request) {
      setStatusMessage(translate(locale, 'spotify.preparing'));
      return;
    }

    setBusy(true);
    try {
      if (request.codeVerifier) {
        await savePendingSpotifyPkce({
          codeVerifier: request.codeVerifier,
          redirectUri,
          state: request.state || '',
          returnTo,
          authUserId,
          createdAt: Date.now(),
        });
      }

      const result = await promptAsync();
      if (result.type === 'success' && result.params.code && request.codeVerifier) {
        const returnedState = result.params.state;
        if (request.state && returnedState && returnedState !== request.state) {
          setStatusMessage(translate(locale, 'spotify.stateMismatch'));
          return;
        }
        await completeCodeExchange(result.params.code, request.codeVerifier);
      } else if (result.type === 'error') {
        const errDetail = result.error?.message || result.params?.error || 'OAuth error';
        setStatusMessage(translate(locale, 'spotify.oauthError', { detail: errDetail }));
      } else if (result.type === 'dismiss' || result.type === 'cancel') {
        setStatusMessage(translate(locale, 'spotify.windowClosed', { uri: redirectUri }));
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Unknown error';
      setStatusMessage(translate(locale, 'spotify.startError', { detail }));
    } finally {
      setBusy(false);
    }
  }, [
    settings.spotifyConnected,
    authMode,
    authUserId,
    clientId,
    request,
    redirectUri,
    returnTo,
    promptAsync,
    completeCodeExchange,
    connectSpotifyLocal,
    disconnectSpotifyLocal,
    locale,
  ]);

  const searchLiveSpotify = useCallback(
    async (query: string): Promise<CatalogItem[]> => {
      if (!clientId || !query.trim()) return [];
      try {
        const token = await getValidSpotifyAccessToken(clientId, SPOTIFY_DISCOVERY, authUserId);
        if (!token) return [];
        const results = await spotifyProvider.searchCatalog(query, token);
        if (results.length > 0) {
          upsertCatalogItems(results);
        }
        return results;
      } catch (err) {
        if (err instanceof SpotifyAuthRevokedError || isSpotifyUnauthorizedError(err)) {
          await handleRevokedSession();
        }
        return [];
      }
    },
    [clientId, authUserId, upsertCatalogItems, handleRevokedSession]
  );

  return useMemo(
    () => ({
      busy,
      statusMessage: statusMessage || derivedResponseError,
      redirectUri,
      isConnected: settings.spotifyConnected,
      displayName: settings.spotifyDisplayName,
      connectOrDisconnect,
      syncRecentlyPlayed,
      searchLiveSpotify,
    }),
    [
      busy,
      statusMessage,
      derivedResponseError,
      redirectUri,
      settings.spotifyConnected,
      settings.spotifyDisplayName,
      connectOrDisconnect,
      syncRecentlyPlayed,
      searchLiveSpotify,
    ]
  );
}
