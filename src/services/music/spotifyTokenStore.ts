import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as AuthSession from 'expo-auth-session';
import * as SecureStore from 'expo-secure-store';

const STORAGE_KEY_PREFIX = 'liner_spotify_pkce_tokens_v2';
const LEGACY_STORAGE_KEY = 'liner_spotify_pkce_tokens_v1';
const PENDING_PKCE_KEY = 'liner_spotify_pending_pkce_v2';
const KNOWN_USER_SCOPES_KEY = 'liner_spotify_token_scopes_v1';

export interface PendingSpotifyPkce {
  codeVerifier: string;
  redirectUri: string;
  state: string;
  returnTo: '/onboarding' | '/settings';
  authUserId?: string | null;
  createdAt: number;
  consumed?: boolean;
}

const inFlightCodeExchanges = new Map<string, Promise<boolean>>();
const completedCodeExchanges = new Set<string>();

/**
 * Coordinates PKCE authorization code exchange across `useSpotifySync` and `spotify-callback`
 * so the single-use authorization code is never exchanged twice in parallel.
 */
export function claimSpotifyCodeExchange(
  code: string
): { alreadyHandled: boolean; waitForInFlight?: Promise<boolean> } {
  if (completedCodeExchanges.has(code)) {
    return { alreadyHandled: true };
  }
  const existing = inFlightCodeExchanges.get(code);
  if (existing) {
    return { alreadyHandled: true, waitForInFlight: existing };
  }
  return { alreadyHandled: false };
}

export function trackSpotifyCodeExchange(code: string, promise: Promise<boolean>): Promise<boolean> {
  inFlightCodeExchanges.set(code, promise);
  return promise.finally(() => {
    inFlightCodeExchanges.delete(code);
    completedCodeExchanges.add(code);
    if (completedCodeExchanges.size > 20) {
      const first = completedCodeExchanges.values().next().value;
      if (first) completedCodeExchanges.delete(first);
    }
  });
}

export async function savePendingSpotifyPkce(data: PendingSpotifyPkce): Promise<void> {
  await AsyncStorage.setItem(PENDING_PKCE_KEY, JSON.stringify({ ...data, consumed: false }));
}

export async function peekPendingSpotifyPkce(): Promise<PendingSpotifyPkce | null> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_PKCE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingSpotifyPkce;
    if (Date.now() - parsed.createdAt > 10 * 60 * 1000) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function consumePendingSpotifyPkce(): Promise<PendingSpotifyPkce | null> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_PKCE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingSpotifyPkce;
    if (parsed.consumed) return null;
    await AsyncStorage.removeItem(PENDING_PKCE_KEY);
    if (Date.now() - parsed.createdAt > 10 * 60 * 1000) return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface StoredSpotifyTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number; // epoch ms
  displayName?: string;
  authUserId?: string | null;
}

function getScopedStorageKey(userId?: string | null): string {
  const clean = (userId || 'anon').replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${STORAGE_KEY_PREFIX}_${clean}`;
}

async function registerScopedKey(key: string): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(KNOWN_USER_SCOPES_KEY);
    const list: string[] = raw ? (JSON.parse(raw) as string[]) : [];
    if (!list.includes(key)) {
      await AsyncStorage.setItem(KNOWN_USER_SCOPES_KEY, JSON.stringify([...list, key]));
    }
  } catch {
    // Ignore scope index write failure
  }
}

async function readItemForPlatform(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return AsyncStorage.getItem(key);
  }
  return SecureStore.getItemAsync(key);
}

async function writeItemForPlatform(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.setItem(key, value);
  } else {
    await SecureStore.setItemAsync(key, value);
  }
}

async function deleteItemForPlatform(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.removeItem(key);
  } else {
    await SecureStore.deleteItemAsync(key);
  }
}

export async function saveSpotifyTokens(
  tokens: StoredSpotifyTokens,
  userId?: string | null
): Promise<void> {
  const effectiveUserId = userId !== undefined ? userId : tokens.authUserId ?? null;
  const scopedKey = getScopedStorageKey(effectiveUserId);
  const payload = JSON.stringify({ ...tokens, authUserId: effectiveUserId });
  await registerScopedKey(scopedKey);
  await writeItemForPlatform(scopedKey, payload);
}

export async function loadSpotifyTokens(
  userId?: string | null
): Promise<StoredSpotifyTokens | null> {
  try {
    const scopedKey = getScopedStorageKey(userId);
    const raw = await readItemForPlatform(scopedKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSpotifyTokens;
    if (userId && parsed.authUserId && parsed.authUserId !== userId) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function clearSpotifyTokens(userId?: string | null): Promise<void> {
  await AsyncStorage.removeItem(PENDING_PKCE_KEY).catch(() => {});
  if (userId !== undefined) {
    await deleteItemForPlatform(getScopedStorageKey(userId)).catch(() => {});
    return;
  }

  // Clear legacy key plus all known user-scoped keys
  await deleteItemForPlatform(LEGACY_STORAGE_KEY).catch(() => {});
  await deleteItemForPlatform(getScopedStorageKey(null)).catch(() => {});
  try {
    const raw = await AsyncStorage.getItem(KNOWN_USER_SCOPES_KEY);
    const list: string[] = raw ? (JSON.parse(raw) as string[]) : [];
    await Promise.all(list.map((k) => deleteItemForPlatform(k).catch(() => {})));
    await AsyncStorage.removeItem(KNOWN_USER_SCOPES_KEY);
  } catch {
    // Ignore cleanup errors
  }
}

export class SpotifyAuthRevokedError extends Error {
  constructor(message = 'Spotify session revoked or expired') {
    super(message);
    this.name = 'SpotifyAuthRevokedError';
  }
}

/**
 * Returns a valid Spotify access token, transparently refreshing via PKCE
 * if the stored token is within 2 minutes of expiry.
 * Throws `SpotifyAuthRevokedError` if the refresh token was revoked (`invalid_grant` / 401).
 */
export async function getValidSpotifyAccessToken(
  clientId: string,
  discovery: AuthSession.DiscoveryDocument,
  userId?: string | null
): Promise<string | null> {
  const stored = await loadSpotifyTokens(userId);
  if (!stored) return null;

  const isFresh = stored.expiresAt > Date.now() + 120_000;
  if (isFresh) return stored.accessToken;

  if (!stored.refreshToken) {
    return null;
  }

  try {
    const refreshed = await AuthSession.refreshAsync(
      {
        clientId,
        refreshToken: stored.refreshToken,
      },
      discovery
    );

    const nextTokens: StoredSpotifyTokens = {
      accessToken: refreshed.accessToken,
      refreshToken: refreshed.refreshToken || stored.refreshToken,
      expiresAt: Date.now() + (refreshed.expiresIn ?? 3600) * 1000,
      displayName: stored.displayName,
      authUserId: stored.authUserId ?? userId ?? null,
    };
    await saveSpotifyTokens(nextTokens, stored.authUserId ?? userId ?? null);
    return nextTokens.accessToken;
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('invalid_grant') || msg.includes('401') || msg.includes('revoked')) {
      await clearSpotifyTokens(userId);
      throw new SpotifyAuthRevokedError(msg);
    }
    return null;
  }
}
