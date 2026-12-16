import React, { useEffect, useRef } from 'react';
import { Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Linking from 'expo-linking';
import { router, Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import { MiniDeckBar } from '@/components/audio/MiniDeckBar';
import { AudioPreviewProvider } from '@/services/audio/AudioPreviewProvider';
import {
  fetchSpotifyDisplayName,
  fetchSpotifyRecentWithCatalog,
  getSpotifyClientId,
  SPOTIFY_DISCOVERY,
} from '@/services/music/spotifyProvider';
import { getValidSpotifyAccessToken } from '@/services/music/spotifyTokenStore';
import { getSupabaseClient, isSupabaseConfigured } from '@/services/supabase';
import { resolveCatalogItem, useLinerStore } from '@/store/useLinerStore';
import { LinerThemeProvider, useLinerTheme } from '@/theme/ThemeProvider';
import { saveWidgetSnapshot } from '@/widgets/widgetStorage';

if (Platform.OS !== 'web' || (typeof window !== 'undefined' && Boolean(window.opener))) {
  WebBrowser.maybeCompleteAuthSession();
}

function parseAuthLinkParams(url: string): Record<string, string> {
  const out: Record<string, string> = {};
  const collect = (part?: string) => {
    if (!part) return;
    for (const pair of part.split('&')) {
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      try {
        out[decodeURIComponent(pair.slice(0, eq))] = decodeURIComponent(pair.slice(eq + 1));
      } catch {
        // Ignore malformed percent-encoding
      }
    }
  };
  const hashIdx = url.indexOf('#');
  const queryIdx = url.indexOf('?');
  if (queryIdx >= 0) {
    collect(hashIdx > queryIdx ? url.slice(queryIdx + 1, hashIdx) : url.slice(queryIdx + 1));
  }
  if (hashIdx >= 0) {
    collect(url.slice(hashIdx + 1));
  }
  return out;
}

function SessionBootstrap() {
  const segments = useSegments();
  const hydratedUserIdRef = useRef<string | null>(null);
  const onboardingRoutedForUserRef = useRef<string | null>(null);
  const spotifySyncedUserRef = useRef<string | null>(null);

  const authInitialized = useLinerStore((s) => s.authInitialized);
  const authMode = useLinerStore((s) => s.authMode);
  const authUserId = useLinerStore((s) => s.authUserId);
  const hydrating = useLinerStore((s) => s.hydrating);
  const explicitDemoOptIn = useLinerStore((s) => s.explicitDemoOptIn);
  const onboardingCompleted = useLinerStore((s) => s.settings.onboardingCompleted);
  const markAuthInitialized = useLinerStore((s) => s.markAuthInitialized);
  const hydrateFromSupabase = useLinerStore((s) => s.hydrateFromSupabase);
  const signOutLocal = useLinerStore((s) => s.signOutLocal);
  const upsertCatalogItems = useLinerStore((s) => s.upsertCatalogItems);
  const setSuggestions = useLinerStore((s) => s.setSuggestions);
  const connectSpotifyLocal = useLinerStore((s) => s.connectSpotifyLocal);
  const spotifyConnected = useLinerStore((s) => s.settings.spotifyConnected);
  const spotifyDisplayName = useLinerStore((s) => s.settings.spotifyDisplayName);
  const catalog = useLinerStore((s) => s.catalog);
  const itemIdAliases = useLinerStore((s) => s.itemIdAliases);
  const suggestions = useLinerStore((s) => s.suggestions);
  const spinLaterItemIds = useLinerStore((s) => s.spinLaterItemIds);
  const notifications = useLinerStore((s) => s.notifications);
  const pendingFollowRequests = useLinerStore((s) => s.pendingFollowRequests);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      markAuthInitialized();
      return;
    }

    void supabase.auth.getSession().then(({ data }) => {
      const user = data.session?.user;
      if (user) {
        hydratedUserIdRef.current = user.id;
        void hydrateFromSupabase(user.id, user.email ?? null);
      } else {
        markAuthInitialized();
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' && session?.user) {
        if (hydratedUserIdRef.current !== session.user.id) {
          hydratedUserIdRef.current = session.user.id;
          void hydrateFromSupabase(session.user.id, session.user.email ?? null);
        }
        router.replace({ pathname: '/auth', params: { mode: 'recovery' } });
        return;
      }
      // Only hydrate on genuine sign-in for a new user — never wipe state on silent TOKEN_REFRESHED
      if (event === 'SIGNED_IN' && session?.user) {
        if (hydratedUserIdRef.current !== session.user.id) {
          hydratedUserIdRef.current = session.user.id;
          void hydrateFromSupabase(session.user.id, session.user.email ?? null);
        }
      } else if (event === 'SIGNED_OUT') {
        hydratedUserIdRef.current = null;
        onboardingRoutedForUserRef.current = null;
        spotifySyncedUserRef.current = null;
        signOutLocal();
      }
    });

    // Handle native email verification / password recovery deep links (`liner://auth-callback`)
    const handleNativeAuthUrl = async (url: string | null) => {
      if (!url || Platform.OS === 'web' || url.includes('spotify-callback')) return;
      const params = parseAuthLinkParams(url);
      if (params.access_token && params.refresh_token) {
        const { error } = await supabase.auth.setSession({
          access_token: params.access_token,
          refresh_token: params.refresh_token,
        });
        if (!error && params.type === 'recovery') {
          router.replace({ pathname: '/auth', params: { mode: 'recovery' } });
        }
      } else if (params.code && url.includes('auth-callback')) {
        await supabase.auth.exchangeCodeForSession(params.code);
      }
    };

    void Linking.getInitialURL().then((initialUrl) => {
      void handleNativeAuthUrl(initialUrl);
    });
    const linkSub = Linking.addEventListener('url', ({ url }) => {
      void handleNativeAuthUrl(url);
    });

    return () => {
      sub.subscription.unsubscribe();
      linkSub.remove();
    };
  }, [hydrateFromSupabase, signOutLocal, markAuthInitialized]);

  // Live Auth Gate: route signed-out users cleanly to /auth when Supabase is configured
  useEffect(() => {
    if (!authInitialized || !isSupabaseConfigured) return;
    const rootSeg = segments[0] as string | undefined;
    const onPublicRoute =
      rootSeg === 'auth' || rootSeg === 'auth-callback' || rootSeg === 'spotify-callback';
    if (authMode !== 'authenticated' && !explicitDemoOptIn && !onPublicRoute) {
      router.replace('/auth');
    }
  }, [authInitialized, authMode, explicitDemoOptIn, segments]);

  // First-time Authenticated Onboarding Gate: route once per user if onboardingCompleted === false
  useEffect(() => {
    if (!authInitialized || hydrating || authMode !== 'authenticated' || !authUserId) return;
    if (onboardingCompleted) return;
    const rootSeg = segments[0] as string | undefined;
    if (
      rootSeg === 'onboarding' ||
      rootSeg === 'auth' ||
      rootSeg === 'auth-callback' ||
      rootSeg === 'spotify-callback'
    ) {
      return;
    }
    if (onboardingRoutedForUserRef.current === authUserId) return;
    onboardingRoutedForUserRef.current = authUserId;
    router.replace('/onboarding');
  }, [authInitialized, hydrating, authMode, authUserId, onboardingCompleted, segments]);

  // Spotify startup sync guarded behind authenticated mode (restores spotifyConnected when valid token exists)
  useEffect(() => {
    if (!authInitialized || hydrating || authMode !== 'authenticated' || !authUserId) return;
    if (spotifySyncedUserRef.current === authUserId) return;
    const clientId = getSpotifyClientId();
    if (!clientId) return;

    spotifySyncedUserRef.current = authUserId;
    void getValidSpotifyAccessToken(clientId, SPOTIFY_DISCOVERY).then(async (token) => {
      if (!token) return;
      try {
        if (!spotifyConnected || !spotifyDisplayName) {
          const name = await fetchSpotifyDisplayName(token).catch(() => 'Spotify');
          connectSpotifyLocal(name);
        }
        const { items, suggestions: freshSuggestions } =
          await fetchSpotifyRecentWithCatalog(token);
        if (items.length > 0) upsertCatalogItems(items);
        if (freshSuggestions.length > 0) setSuggestions(freshSuggestions);
      } catch {
        // Ignore transient startup network errors
      }
    });
  }, [
    authInitialized,
    hydrating,
    authMode,
    authUserId,
    spotifyConnected,
    spotifyDisplayName,
    connectSpotifyLocal,
    upsertCatalogItems,
    setSuggestions,
  ]);

  // Keep Android Home Screen Widgets snapshot synchronized with latest listens & activity
  useEffect(() => {
    if (!authInitialized) return;
    const seen = new Set<string>();
    const recentItems: {
      id: string;
      title: string;
      artist: string;
      format: 'LP' | 'CD';
    }[] = [];

    for (const s of suggestions) {
      if (s.dismissed) continue;
      const item = resolveCatalogItem(catalog, itemIdAliases, s.itemId);
      if (item && !seen.has(item.id)) {
        seen.add(item.id);
        recentItems.push({
          id: item.id,
          title: item.title,
          artist: item.artist,
          format: item.kind === 'album' ? 'LP' : 'CD',
        });
      }
      if (recentItems.length >= 5) break;
    }

    if (recentItems.length < 5) {
      for (const id of spinLaterItemIds) {
        const item = resolveCatalogItem(catalog, itemIdAliases, id);
        if (item && !seen.has(item.id)) {
          seen.add(item.id);
          recentItems.push({
            id: item.id,
            title: item.title,
            artist: item.artist,
            format: item.kind === 'album' ? 'LP' : 'CD',
          });
        }
        if (recentItems.length >= 5) break;
      }
    }

    const activityItems = [
      ...pendingFollowRequests.map((req) => ({
        id: `req-${req.followerId}`,
        actorHandle: req.handle,
        summary: 'requested to follow you',
        timeLabel: req.createdAtLabel,
        unread: true,
      })),
      ...notifications.map((n) => ({
        id: n.id,
        actorHandle: n.actorHandle,
        summary:
          n.kind === 'like'
            ? 'liked your note'
            : n.kind === 'comment'
              ? 'commented on your note'
              : n.kind === 'follow_request'
                ? 'requested to follow you'
                : 'followed you',
        timeLabel: n.createdAtLabel,
        unread: !n.read,
      })),
    ].slice(0, 4);

    const unreadCount =
      pendingFollowRequests.length + notifications.filter((n) => !n.read).length;

    void saveWidgetSnapshot({
      recentItems,
      activityItems,
      unreadCount,
    });
  }, [
    authInitialized,
    suggestions,
    spinLaterItemIds,
    catalog,
    itemIdAliases,
    notifications,
    pendingFollowRequests,
  ]);

  return null;
}

function RootNavigator() {
  const theme = useLinerTheme();

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <SessionBootstrap />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="auth" options={{ animation: 'fade' }} />
        <Stack.Screen name="auth-callback" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="spotify-callback" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen
          name="onboarding"
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <Stack.Screen name="profile" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="activity" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="follows" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="settings" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="item/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="artist/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="collection/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="user/[handle]" options={{ animation: 'slide_from_right' }} />
      </Stack>
      <MiniDeckBar />
    </View>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <LinerThemeProvider>
          <AudioPreviewProvider>
            <RootNavigator />
          </AudioPreviewProvider>
        </LinerThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
