import { Platform } from 'react-native';
import * as AuthSession from 'expo-auth-session';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import type { CatalogItem, CoverSeed, ListeningSuggestion } from '@/types/liner';
import type { MusicProvider } from '@/services/music/types';

export const SPOTIFY_DISCOVERY: AuthSession.DiscoveryDocument = {
  authorizationEndpoint: 'https://accounts.spotify.com/authorize',
  tokenEndpoint: 'https://accounts.spotify.com/api/token',
};

export const SPOTIFY_SCOPES = [
  'user-read-recently-played',
  'user-top-read',
  'user-read-currently-playing',
  'user-read-email',
];

export class SpotifyApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'SpotifyApiError';
    this.status = status;
  }
}

export function isSpotifyForbiddenError(err: unknown): boolean {
  return err instanceof SpotifyApiError && err.status === 403;
}

export function isSpotifyUnauthorizedError(err: unknown): boolean {
  if (err instanceof SpotifyApiError && err.status === 401) return true;
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    return msg.includes('invalid_grant') || msg.includes('revoked') || msg.includes('401');
  }
  return false;
}

export function getSpotifyClientId(): string | undefined {
  const id = process.env.EXPO_PUBLIC_SPOTIFY_CLIENT_ID?.trim();
  return id || undefined;
}

export function isRunningInExpoGo(): boolean {
  return (
    Platform.OS !== 'web' &&
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient
  );
}

export function getSpotifyRedirectUri(): string {
  // In Expo Go, the phone OS only routes `exp://` back to Expo Go — never custom `liner://`.
  if (isRunningInExpoGo()) {
    return AuthSession.makeRedirectUri({
      path: 'spotify-callback',
    });
  }

  return AuthSession.makeRedirectUri({
    native: 'liner://spotify-callback',
    path: 'spotify-callback',
  });
}

const FALLBACK_SEEDS: CoverSeed[] = [
  'amber',
  'horizon',
  'chrome',
  'mint',
  'velvet',
  'vermilion',
  'cobalt',
  'noir',
];

function deterministicSeed(input: string): CoverSeed {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) % FALLBACK_SEEDS.length;
  }
  return FALLBACK_SEEDS[Math.abs(hash) % FALLBACK_SEEDS.length];
}

interface SpotifyTrackObj {
  id: string;
  name: string;
  duration_ms: number;
  preview_url?: string | null;
  artists: { id?: string; name: string }[];
  album: {
    id: string;
    name: string;
    release_date: string;
    total_tracks?: number;
    images: { url: string }[];
  };
}

interface SpotifyRecentItem {
  played_at: string;
  track: SpotifyTrackObj;
}

export async function exchangeSpotifyCode(
  code: string,
  codeVerifier: string,
  redirectUri: string
): Promise<AuthSession.TokenResponse> {
  const clientId = getSpotifyClientId();
  if (!clientId) {
    throw new Error('EXPO_PUBLIC_SPOTIFY_CLIENT_ID is missing.');
  }

  return AuthSession.exchangeCodeAsync(
    {
      clientId,
      code,
      redirectUri,
      extraParams: { code_verifier: codeVerifier },
    },
    SPOTIFY_DISCOVERY
  );
}

export async function fetchSpotifyDisplayName(accessToken: string): Promise<string> {
  const res = await fetch('https://api.spotify.com/v1/me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new SpotifyApiError(res.status, `Spotify /me failed (${res.status})`);
  }
  const data = (await res.json()) as { display_name?: string; id?: string };
  return data.display_name || data.id || 'Spotify Account';
}

export async function fetchSpotifyAlbumTracks(
  accessToken: string,
  spotifyAlbumId: string
): Promise<{
  tracks: string[];
  trackPreviews: { id: string; title: string; durationLabel?: string; previewUrl?: string }[];
  leadPreviewUrl?: string;
}> {
  const cleanId = spotifyAlbumId.replace(/^spotify:album:/, '').trim();
  if (!cleanId) return { tracks: [], trackPreviews: [] };

  const res = await fetch(
    `https://api.spotify.com/v1/albums/${encodeURIComponent(cleanId)}/tracks?limit=50`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) return { tracks: [], trackPreviews: [] };
  const data = (await res.json()) as {
    items?: {
      id: string;
      name: string;
      duration_ms?: number;
      preview_url?: string | null;
    }[];
  };
  const items = data.items ?? [];
  const tracks = items.map((tr, idx) => `${String(idx + 1).padStart(2, '0')}. ${tr.name}`);
  const trackPreviews = items.map((tr, idx) => {
    const mins = Math.floor((tr.duration_ms ?? 0) / 60000);
    const secs = Math.floor(((tr.duration_ms ?? 0) % 60000) / 1000);
    return {
      id: `spotify:track:${tr.id}`,
      title: `${String(idx + 1).padStart(2, '0')}. ${tr.name}`,
      durationLabel: tr.duration_ms ? `${mins}:${String(secs).padStart(2, '0')}` : undefined,
      previewUrl: tr.preview_url || undefined,
    };
  });
  const leadPreviewUrl = trackPreviews.find((t) => Boolean(t.previewUrl))?.previewUrl;
  return { tracks, trackPreviews, leadPreviewUrl };
}

function addTrackAndAlbumToMap(
  catalogMap: Map<string, CatalogItem>,
  track: SpotifyTrackObj
): { albumCatalogId: string; songCatalogId: string } {
  const album = track.album;
  const albumCatalogId = `spotify:album:${album.id}`;
  const songCatalogId = `spotify:track:${track.id}`;

  if (!catalogMap.has(albumCatalogId)) {
    catalogMap.set(albumCatalogId, {
      id: albumCatalogId,
      externalId: album.id,
      provider: 'spotify',
      kind: 'album',
      title: album.name,
      artist: track.artists.map((a) => a.name).join(', '),
      year: Number(album.release_date?.slice(0, 4)) || new Date().getFullYear(),
      durationLabel: album.total_tracks ? `${album.total_tracks} tracks` : 'Album',
      genre: 'Spotify',
      coverUrl: album.images?.[0]?.url,
      coverSeed: deterministicSeed(album.id),
      communityAvg: 0,
      communityCount: 0,
      ratingHistogram: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    });
  }

  if (!catalogMap.has(songCatalogId)) {
    const mins = Math.floor(track.duration_ms / 60000);
    const secs = Math.floor((track.duration_ms % 60000) / 1000)
      .toString()
      .padStart(2, '0');
    catalogMap.set(songCatalogId, {
      id: songCatalogId,
      externalId: track.id,
      provider: 'spotify',
      kind: 'song',
      title: track.name,
      artist: track.artists.map((a) => a.name).join(', '),
      year: Number(album.release_date?.slice(0, 4)) || new Date().getFullYear(),
      durationLabel: `${mins}:${secs}`,
      genre: 'Music',
      coverUrl: album.images?.[0]?.url,
      coverSeed: deterministicSeed(track.id),
      previewUrl: track.preview_url || undefined,
      communityAvg: 0,
      communityCount: 0,
      ratingHistogram: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    });
  }

  return { albumCatalogId, songCatalogId };
}

export async function fetchSpotifyRecentWithCatalog(accessToken: string): Promise<{
  items: CatalogItem[];
  suggestions: ListeningSuggestion[];
}> {
  const res = await fetch('https://api.spotify.com/v1/me/player/recently-played?limit=12', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new SpotifyApiError(res.status, `Spotify recently-played request failed (${res.status})`);
  }

  const json = (await res.json()) as { items?: SpotifyRecentItem[] };
  const raw = json.items ?? [];

  const catalogMap = new Map<string, CatalogItem>();
  const suggestions: ListeningSuggestion[] = [];

  if (raw.length > 0) {
    const albumCounts = new Map<string, number>();
    for (const entry of raw) {
      const aid = entry.track?.album?.id;
      if (aid) albumCounts.set(aid, (albumCounts.get(aid) ?? 0) + 1);
    }

    for (const entry of raw) {
      const track = entry.track;
      if (!track || !track.album) continue;
      const { albumCatalogId } = addTrackAndAlbumToMap(catalogMap, track);
      const isReplayed = (albumCounts.get(track.album.id) ?? 0) > 1;

      if (suggestions.length < 5 && !suggestions.some((s) => s.itemId === albumCatalogId)) {
        suggestions.push({
          id: `sp-sug-${track.album.id}`,
          itemId: albumCatalogId,
          provider: 'spotify',
          reason: isReplayed
            ? `Replayed "${track.name}" on Spotify`
            : `Spun "${track.name}" on Spotify`,
          reasonKind: isReplayed ? 'replayed' : 'spun',
          reasonTrackTitle: track.name,
          playedAtLabel: 'Recently played',
          playedAtIso: entry.played_at || new Date().toISOString(),
        });
      }
    }

    return {
      items: Array.from(catalogMap.values()),
      suggestions,
    };
  }

  // Fallback to short-term top tracks when recently-played is empty (e.g. fresh/private session)
  const topRes = await fetch(
    'https://api.spotify.com/v1/me/top/tracks?time_range=short_term&limit=10',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!topRes.ok) {
    if (topRes.status === 401 || topRes.status === 403) {
      throw new SpotifyApiError(topRes.status, `Spotify top tracks failed (${topRes.status})`);
    }
    return { items: [], suggestions: [] };
  }

  const topJson = (await topRes.json()) as { items?: SpotifyTrackObj[] };
  const nowIso = new Date().toISOString();

  for (const track of topJson.items ?? []) {
    if (!track || !track.album) continue;
    const { albumCatalogId } = addTrackAndAlbumToMap(catalogMap, track);
    if (suggestions.length < 5 && !suggestions.some((s) => s.itemId === albumCatalogId)) {
      suggestions.push({
        id: `sp-top-${track.album.id}`,
        itemId: albumCatalogId,
        provider: 'spotify',
        reason: `Top rotation: "${track.name}"`,
        reasonKind: 'top',
        reasonTrackTitle: track.name,
        playedAtLabel: 'Recently played',
        playedAtIso: nowIso,
      });
    }
  }

  return {
    items: Array.from(catalogMap.values()),
    suggestions,
  };
}

/**
 * Spotify OAuth PKCE & Listening Sync Provider.
 * Listening history is fetched privately on demand to suggest reviews — never auto-posted.
 */
export const spotifyProvider: MusicProvider = {
  id: 'spotify',
  label: 'Spotify',

  isConfigured() {
    return Boolean(getSpotifyClientId());
  },

  async fetchRecentSuggestions(accessToken: string): Promise<ListeningSuggestion[]> {
    const { suggestions } = await fetchSpotifyRecentWithCatalog(accessToken);
    return suggestions;
  },

  async searchCatalog(query: string, accessToken: string): Promise<CatalogItem[]> {
    const encoded = encodeURIComponent(query.trim());
    if (!encoded) return [];

    const res = await fetch(
      `https://api.spotify.com/v1/search?q=${encoded}&type=album,track&limit=6`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (!res.ok) {
      throw new SpotifyApiError(res.status, `Spotify search failed (${res.status})`);
    }
    const data = (await res.json()) as {
      albums?: {
        items?: {
          id: string;
          name: string;
          release_date: string;
          total_tracks: number;
          artists: { name: string }[];
          images: { url: string }[];
        }[];
      };
      tracks?: {
        items?: {
          id: string;
          name: string;
          duration_ms: number;
          preview_url?: string | null;
          artists: { name: string }[];
          album: { release_date: string; images: { url: string }[] };
        }[];
      };
    };

    const albums: CatalogItem[] = (data.albums?.items ?? []).map((a) => ({
      id: `spotify:album:${a.id}`,
      externalId: a.id,
      provider: 'spotify',
      kind: 'album',
      title: a.name,
      artist: a.artists.map((x) => x.name).join(', '),
      year: Number(a.release_date?.slice(0, 4)) || new Date().getFullYear(),
      durationLabel: `${a.total_tracks} tracks`,
      genre: 'Spotify Catalog',
      coverUrl: a.images?.[0]?.url,
      coverSeed: deterministicSeed(a.id),
      communityAvg: 0,
      communityCount: 0,
      ratingHistogram: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    }));

    const songs: CatalogItem[] = (data.tracks?.items ?? []).map((tr) => {
      const mins = Math.floor(tr.duration_ms / 60000);
      const secs = Math.floor((tr.duration_ms % 60000) / 1000)
        .toString()
        .padStart(2, '0');
      return {
        id: `spotify:track:${tr.id}`,
        externalId: tr.id,
        provider: 'spotify',
        kind: 'song',
        title: tr.name,
        artist: tr.artists.map((x) => x.name).join(', '),
        year: Number(tr.album?.release_date?.slice(0, 4)) || new Date().getFullYear(),
        durationLabel: `${mins}:${secs} · Song`,
        genre: 'Spotify Catalog',
        coverUrl: tr.album?.images?.[0]?.url,
        coverSeed: deterministicSeed(tr.id),
        previewUrl: tr.preview_url || undefined,
        communityAvg: 0,
        communityCount: 0,
        ratingHistogram: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      };
    });

    return [...albums, ...songs];
  },
};
