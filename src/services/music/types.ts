import type { CatalogItem, ListeningSuggestion } from '@/types/liner';

export type MusicProviderId = 'spotify' | 'apple_music' | 'lastfm';

export interface MusicProviderSession {
  provider: MusicProviderId;
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  displayName?: string;
}

/**
 * Platform-agnostic music provider contract.
 * Spotify implements this first; Apple Music, Last.fm, and Tidal plug into
 * the exact same interface without changing UI or review screens.
 */
export interface MusicProvider {
  readonly id: MusicProviderId;
  readonly label: string;
  isConfigured(): boolean;
  fetchRecentSuggestions(accessToken: string): Promise<ListeningSuggestion[]>;
  searchCatalog(query: string, accessToken: string): Promise<CatalogItem[]>;
}
