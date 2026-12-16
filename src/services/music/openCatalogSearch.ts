import { dedupeCatalogItems } from '@/services/music/catalogDedupe';
import type {
  ArtistDetail,
  ArtistSummary,
  CatalogItem,
  CoverSeed,
  GenreDefinition,
  TrackPreviewItem,
} from '@/types/liner';

const ITUNES_TIMEOUT_MS = 8000;

async function fetchWithTimeout(url: string, timeoutMs = ITUNES_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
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

export function deterministicSeed(input: string): CoverSeed {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) % FALLBACK_SEEDS.length;
  }
  return FALLBACK_SEEDS[Math.abs(hash) % FALLBACK_SEEDS.length];
}

function upgradeArtworkUrl(url?: string): string | undefined {
  if (!url) return undefined;
  return url.replace('100x100bb', '600x600bb');
}

function formatMs(ms?: number): string {
  if (!ms || ms <= 0) return '';
  const mins = Math.floor(ms / 60000);
  const secs = Math.floor((ms % 60000) / 1000)
    .toString()
    .padStart(2, '0');
  return `${mins}:${secs}`;
}

const JUNK_TITLE_RE = /\b(abrsm|exam pieces|karaoke|tribute to|lullaby|fight song|ringtone|instrumental version)\b/i;

function isCleanRelease(title: string): boolean {
  return !JUNK_TITLE_RE.test(title);
}

export const CURATED_GENRES: GenreDefinition[] = [
  { id: 'all', label: 'All Genres', queryTerm: 'alternative indie album' },
  { id: 'indie', label: 'Indie', queryTerm: 'clairo mitski men i trust alvvays', genreId: 20, isIndependent: true },
  { id: 'shoegaze', label: 'Shoegaze', queryTerm: 'slowdive my bloody valentine cocteau twins beach house', isIndependent: true },
  { id: 'neosoul', label: 'Neo-Soul', queryTerm: 'erykah badu frank ocean solange hiatus kaiyote', genreId: 15, isIndependent: true },
  { id: 'electronic', label: 'Electronic', queryTerm: 'daft punk aphex twin four tet fred again', genreId: 7 },
  { id: 'hiphop', label: 'Hip-Hop', queryTerm: 'kendrick lamar tyler the creator mf doom', genreId: 18 },
  { id: 'jazz', label: 'Jazz', queryTerm: 'kamasi washington badbadnotgood miles davis', genreId: 11, isIndependent: true },
  { id: 'bossa', label: 'Bossa Nova', queryTerm: 'antonio carlos jobim joao gilberto gal costa', isIndependent: true },
  { id: 'rock', label: 'Rock', queryTerm: 'radiohead the strokes arctic monkeys', genreId: 21 },
  { id: 'pop', label: 'Pop', queryTerm: 'charli xcx lorde magdalena bay caroline polachek', genreId: 14 },
  { id: 'ambient', label: 'Ambient', queryTerm: 'brian eno ichiko aoba boards of canada', isIndependent: true },
  { id: 'metal', label: 'Metal', queryTerm: 'deftones tool mastodon gojira', genreId: 1153 },
];

interface ItunesResult {
  wrapperType?: string;
  collectionType?: string;
  kind?: string;
  artistId?: number;
  collectionId?: number;
  trackId?: number;
  collectionName?: string;
  trackName?: string;
  artistName?: string;
  releaseDate?: string;
  trackCount?: number;
  trackTimeMillis?: number;
  primaryGenreName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
}

function mapItunesAlbum(a: ItunesResult): CatalogItem | null {
  if (!a.collectionId || !a.collectionName || !a.artistName) return null;
  const id = `itunes:album:${a.collectionId}`;
  return {
    id,
    externalId: String(a.collectionId),
    provider: 'apple_music',
    kind: 'album',
    title: a.collectionName,
    artist: a.artistName,
    artistId: a.artistId ? `itunes:artist:${a.artistId}` : undefined,
    year: Number(a.releaseDate?.slice(0, 4)) || new Date().getFullYear(),
    durationLabel: a.trackCount ? `${a.trackCount} tracks` : 'Album',
    genre: a.primaryGenreName || 'Music',
    coverUrl: upgradeArtworkUrl(a.artworkUrl100),
    coverSeed: deterministicSeed(id),
    previewUrl: a.previewUrl || undefined,
    communityAvg: 0,
    communityCount: 0,
    ratingHistogram: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

function mapItunesSong(s: ItunesResult): CatalogItem | null {
  if (!s.trackId || !s.trackName || !s.artistName) return null;
  const id = `itunes:track:${s.trackId}`;
  const dur = formatMs(s.trackTimeMillis);
  return {
    id,
    externalId: String(s.trackId),
    provider: 'apple_music',
    kind: 'song',
    title: s.trackName,
    artist: s.artistName,
    artistId: s.artistId ? `itunes:artist:${s.artistId}` : undefined,
    year: Number(s.releaseDate?.slice(0, 4)) || new Date().getFullYear(),
    durationLabel: dur || 'Track',
    genre: s.primaryGenreName || 'Music',
    coverUrl: upgradeArtworkUrl(s.artworkUrl100),
    coverSeed: deterministicSeed(id),
    previewUrl: s.previewUrl || undefined,
    communityAvg: 0,
    communityCount: 0,
    ratingHistogram: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

/**
 * Looks up a single album or track on iTunes by external ID (supports raw ID or `itunes:album:...` / `itunes:track:...`).
 */
export async function fetchOpenItemByExternalId(externalId: string): Promise<CatalogItem | null> {
  const trimmed = externalId.trim();
  if (!trimmed) return null;

  const isExplicitAlbum = trimmed.startsWith('itunes:album:');
  const isExplicitTrack = trimmed.startsWith('itunes:track:');
  const rawId = trimmed.replace(/^itunes:(album|track):/, '');
  if (!/^\d+$/.test(rawId)) return null;

  try {
    const entityQuery = isExplicitAlbum ? '&entity=song' : '';
    const res = await fetchWithTimeout(
      `https://itunes.apple.com/lookup?id=${encodeURIComponent(rawId)}${entityQuery}`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { results?: ItunesResult[] };
    const rows = data.results ?? [];
    if (rows.length === 0) return null;

    if (isExplicitTrack) {
      const trackRow = rows.find((r) => r.wrapperType === 'track') ?? rows[0];
      return mapItunesSong(trackRow);
    }

    const collectionRow = rows.find((r) => r.wrapperType === 'collection');
    if (collectionRow && (isExplicitAlbum || rows[0]?.wrapperType === 'collection')) {
      const mapped = mapItunesAlbum(collectionRow);
      if (!mapped) return null;
      const trackRows = rows.filter((r) => r.wrapperType === 'track' && Boolean(r.trackName));
      if (trackRows.length > 0) {
        mapped.tracks = trackRows.map(
          (r, idx) => `${String(idx + 1).padStart(2, '0')}. ${r.trackName}`
        );
        mapped.trackPreviews = trackRows.map((r, idx) => ({
          id: r.trackId ? `itunes:track:${r.trackId}` : `tr-${idx}`,
          title: `${String(idx + 1).padStart(2, '0')}. ${r.trackName}`,
          durationLabel: formatMs(r.trackTimeMillis),
          previewUrl: r.previewUrl || undefined,
        }));
        mapped.previewUrl =
          mapped.previewUrl ||
          mapped.trackPreviews.find((t) => Boolean(t.previewUrl))?.previewUrl;
      }
      return mapped;
    }

    const first = rows[0];
    if (first.wrapperType === 'track') return mapItunesSong(first);
    if (first.wrapperType === 'collection') return mapItunesAlbum(first);
    return null;
  } catch {
    return null;
  }
}

/**
 * Free, zero-auth real-world music catalog search (iTunes Search API).
 * Returns official 600x600 album covers, artist IDs, and 30-second audio `previewUrl`s.
 */
export async function searchOpenMusicCatalog(query: string): Promise<CatalogItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const encoded = encodeURIComponent(trimmed);
  const [albumRows, songRows] = await Promise.all([
    lookupItunesWithStorefrontFallback(
      `https://itunes.apple.com/search?term=${encoded}&media=music&entity=album&limit=10`
    ),
    lookupItunesWithStorefrontFallback(
      `https://itunes.apple.com/search?term=${encoded}&media=music&entity=song&limit=10`
    ),
  ]);

  const items: CatalogItem[] = [];
  const seen = new Set<string>();

  for (const raw of albumRows) {
    const mapped = mapItunesAlbum(raw);
    if (mapped && !seen.has(mapped.id)) {
      seen.add(mapped.id);
      items.push(mapped);
    }
  }
  for (const raw of songRows) {
    const mapped = mapItunesSong(raw);
    if (mapped && !seen.has(mapped.id)) {
      seen.add(mapped.id);
      items.push(mapped);
    }
  }

  return dedupeCatalogItems(items).items;
}

/**
 * Searches real artists and pairs each with representative album cover artwork.
 */
export async function searchOpenArtists(query: string): Promise<ArtistSummary[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const encoded = encodeURIComponent(trimmed);
  const [artistRes, albumRes] = await Promise.all([
    fetchWithTimeout(
      `https://itunes.apple.com/search?term=${encoded}&media=music&entity=musicArtist&limit=6`
    ),
    fetchWithTimeout(
      `https://itunes.apple.com/search?term=${encoded}&media=music&entity=album&limit=12`
    ),
  ]);

  const artistJson = artistRes.ok
    ? ((await artistRes.json()) as { results?: ItunesResult[] })
    : { results: [] };
  const albumJson = albumRes.ok
    ? ((await albumRes.json()) as { results?: ItunesResult[] })
    : { results: [] };

  const artByArtistId = new Map<number, string>();
  for (const alb of albumJson.results ?? []) {
    if (alb.artistId && alb.artworkUrl100 && !artByArtistId.has(alb.artistId)) {
      const upgraded = upgradeArtworkUrl(alb.artworkUrl100);
      if (upgraded) artByArtistId.set(alb.artistId, upgraded);
    }
  }

  const results: ArtistSummary[] = [];
  const seen = new Set<string>();
  for (const a of artistJson.results ?? []) {
    if (!a.artistId || !a.artistName) continue;
    const id = `itunes:artist:${a.artistId}`;
    if (seen.has(id)) continue;
    seen.add(id);
    results.push({
      id,
      name: a.artistName,
      genre: a.primaryGenreName || 'Artist',
      coverUrl: artByArtistId.get(a.artistId),
      coverSeed: deterministicSeed(a.artistName),
      provider: 'apple_music',
    });
  }

  // Prioritize real matched artists that have album artwork & closest name match
  const lowerQ = trimmed.toLowerCase();
  return results
    .sort((a, b) => {
      const aExact = a.name.toLowerCase() === lowerQ ? 2 : 0;
      const bExact = b.name.toLowerCase() === lowerQ ? 2 : 0;
      const aArt = a.coverUrl ? 1 : 0;
      const bArt = b.coverUrl ? 1 : 0;
      return bExact + bArt - (aExact + aArt);
    })
    .filter((a, idx) => idx === 0 || Boolean(a.coverUrl) || a.name.toLowerCase() === lowerQ);
}

/**
 * Loads full Artist Detail page data: albums discography + top songs (with 30s audio previews).
 */
export async function fetchArtistDetail(
  artistId: string,
  fallbackName?: string
): Promise<ArtistDetail | null> {
  const numericMatch = artistId.match(/(\d+)$/);

  if (numericMatch) {
    const rawId = numericMatch[1];
    try {
      const [albRows, sngRows] = await Promise.all([
        lookupItunesWithStorefrontFallback(
          `https://itunes.apple.com/lookup?id=${rawId}&entity=album&limit=25`
        ),
        lookupItunesWithStorefrontFallback(
          `https://itunes.apple.com/lookup?id=${rawId}&entity=song&limit=15`
        ),
      ]);

      const artistHeader = albRows.find((r) => r.wrapperType === 'artist');
      const albums: CatalogItem[] = [];
      const seenAlb = new Set<string>();
      for (const r of albRows) {
        if (r.wrapperType === 'collection') {
          const mapped = mapItunesAlbum(r);
          if (mapped && !seenAlb.has(mapped.id)) {
            seenAlb.add(mapped.id);
            albums.push(mapped);
          }
        }
      }
      const dedupedAlbums = dedupeCatalogItems(albums).items;
      dedupedAlbums.sort((a, b) => b.year - a.year);

      const topSongs: CatalogItem[] = [];
      const seenSong = new Set<string>();
      for (const r of sngRows) {
        if (r.wrapperType === 'track') {
          const mapped = mapItunesSong(r);
          if (mapped && !seenSong.has(mapped.id)) {
            seenSong.add(mapped.id);
            topSongs.push(mapped);
          }
        }
      }
      const dedupedSongs = dedupeCatalogItems(topSongs).items;

      const name = artistHeader?.artistName || fallbackName || dedupedAlbums[0]?.artist || 'Artist';
      return {
        id: `itunes:artist:${rawId}`,
        name,
        genre: artistHeader?.primaryGenreName || dedupedAlbums[0]?.genre || 'Music',
        coverUrl: dedupedAlbums[0]?.coverUrl || dedupedSongs[0]?.coverUrl,
        coverSeed: deterministicSeed(name),
        provider: 'apple_music',
        albums: dedupedAlbums,
        topSongs: dedupedSongs,
      };
    } catch {
      return null;
    }
  }

  // Fallback by artist name search (for local/seed/Spotify items without an iTunes numeric ID)
  const effectiveName =
    fallbackName || (artistId.startsWith('name:') ? artistId.slice(5) : undefined);
  if (!effectiveName) return null;

  try {
    const foundArtists = await searchOpenArtists(effectiveName);
    if (foundArtists.length > 0 && foundArtists[0].id !== artistId) {
      return fetchArtistDetail(foundArtists[0].id, effectiveName);
    }

    const foundItems = await searchOpenMusicCatalog(effectiveName);
    const albums = foundItems.filter((i) => i.kind === 'album');
    const topSongs = foundItems.filter((i) => i.kind === 'song');
    return {
      id: artistId,
      name: effectiveName,
      genre: albums[0]?.genre || topSongs[0]?.genre || 'Music',
      coverUrl: albums[0]?.coverUrl || topSongs[0]?.coverUrl,
      coverSeed: deterministicSeed(effectiveName),
      provider: 'local',
      albums,
      topSongs,
    };
  } catch {
    return null;
  }
}

async function lookupItunesWithStorefrontFallback(pathWithQuery: string): Promise<ItunesResult[]> {
  // Try Brazil storefront first (covers Brazilian/underground releases + global catalog), then US default
  const sep = pathWithQuery.includes('?') ? '&' : '?';
  for (const country of ['BR', 'US']) {
    try {
      const res = await fetchWithTimeout(`${pathWithQuery}${sep}country=${country}`);
      if (!res.ok) continue;
      const data = (await res.json()) as { results?: ItunesResult[] };
      const rows = data.results ?? [];
      if (rows.length > 0) return rows;
    } catch {
      // Try next storefront
    }
  }
  return [];
}

function normalizeMatchText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function isMatchingAlbumCandidate(
  candidateTitle: string,
  candidateArtist: string,
  targetTitle: string,
  targetArtist: string
): boolean {
  const ct = normalizeMatchText(candidateTitle);
  const tt = normalizeMatchText(targetTitle);
  if (!ct || !tt) return false;
  const titleMatch = ct === tt || ct.includes(tt) || tt.includes(ct);
  if (!titleMatch) return false;
  const ca = normalizeMatchText(candidateArtist);
  const ta = normalizeMatchText(targetArtist);
  if (!ca || !ta) return true;
  return ca === ta || ca.includes(ta) || ta.includes(ca);
}

export function parseExpectedTrackCount(durationLabel?: string): number {
  if (!durationLabel) return 0;
  const m = durationLabel.match(/(\d+)\s*track/i);
  return m ? Number(m[1]) : 0;
}

async function fetchMusicBrainzAlbumTracks(
  title: string,
  artist: string,
  expectedTrackCount = 0
): Promise<{
  tracks: string[];
  trackPreviews: TrackPreviewItem[];
}> {
  const cleanTitle = title.replace(/[()"'\\[\]:]/g, ' ').trim();
  const cleanArtist = artist.replace(/[()"'\\[\]:]/g, ' ').trim();
  if (!cleanTitle || !cleanArtist) return { tracks: [], trackPreviews: [] };

  try {
    const query = encodeURIComponent(`release:(${cleanTitle}) AND artist:(${cleanArtist})`);
    const searchRes = await fetchWithTimeout(
      `https://musicbrainz.org/ws/2/release?query=${query}&fmt=json&limit=8`,
      7000
    );
    if (!searchRes.ok) return { tracks: [], trackPreviews: [] };
    const searchJson = (await searchRes.json()) as {
      releases?: {
        id: string;
        title?: string;
        'track-count'?: number;
        'artist-credit'?: { name?: string }[];
      }[];
    };
    const candidates = (searchJson.releases ?? []).filter((rel) => {
      const relArtist = (rel['artist-credit'] ?? []).map((c) => c.name || '').join(' ');
      return (
        Boolean(rel.id) &&
        isMatchingAlbumCandidate(rel.title || '', relArtist || artist, title, artist)
      );
    });
    if (candidates.length === 0) return { tracks: [], trackPreviews: [] };

    // Prefer exact expectedTrackCount match; otherwise pick the fullest album pressing
    candidates.sort((a, b) => {
      const ac = a['track-count'] ?? 0;
      const bc = b['track-count'] ?? 0;
      if (expectedTrackCount > 1) {
        const aExact = ac === expectedTrackCount ? 1 : 0;
        const bExact = bc === expectedTrackCount ? 1 : 0;
        if (aExact !== bExact) return bExact - aExact;
      }
      return bc - ac;
    });

    const chosen = candidates[0];
    const detailRes = await fetchWithTimeout(
      `https://musicbrainz.org/ws/2/release/${encodeURIComponent(chosen.id)}?inc=recordings&fmt=json`,
      7000
    );
    if (!detailRes.ok) return { tracks: [], trackPreviews: [] };
    const detailJson = (await detailRes.json()) as {
      media?: {
        tracks?: {
          id?: string;
          title?: string;
          length?: number | null;
        }[];
      }[];
    };
    const mbTracks = (detailJson.media ?? []).flatMap((m) => m.tracks ?? []).filter((tr) => Boolean(tr.title));
    if (mbTracks.length === 0) return { tracks: [], trackPreviews: [] };

    const tracks = mbTracks.map(
      (tr, idx) => `${String(idx + 1).padStart(2, '0')}. ${tr.title}`
    );
    const trackPreviews: TrackPreviewItem[] = mbTracks.map((tr, idx) => ({
      id: tr.id ? `mb:track:${tr.id}` : `mb-tr-${idx}`,
      title: `${String(idx + 1).padStart(2, '0')}. ${tr.title}`,
      durationLabel: formatMs(tr.length ?? undefined),
    }));
    return { tracks, trackPreviews };
  } catch {
    return { tracks: [], trackPreviews: [] };
  }
}

/**
 * Fetches tracklist AND 30-second audio `previewUrl`s for an album.
 * Queries both BR and US storefronts (picking the most complete tracklist),
 * falls back to exact-album song search, and finally falls back to MusicBrainz
 * so indie, underground, and Brazilian albums always list all their tracks.
 */
export async function fetchOpenAlbumDetails(
  collectionExternalId: string,
  fallbackMeta?: { title: string; artist: string; expectedTrackCount?: number }
): Promise<{
  tracks: string[];
  trackPreviews: TrackPreviewItem[];
  leadPreviewUrl?: string;
}> {
  const cleanNumericId = collectionExternalId.replace(/^itunes:album:/, '').trim();
  const expectedCount = fallbackMeta?.expectedTrackCount ?? 0;

  const mapTrackRows = (trackRows: ItunesResult[]) => {
    const seen = new Set<string>();
    const uniqueRows: ItunesResult[] = [];
    for (const r of trackRows) {
      const name = r.trackName?.trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      uniqueRows.push(r);
    }
    const tracks = uniqueRows.map(
      (r, idx) => `${String(idx + 1).padStart(2, '0')}. ${r.trackName}`
    );
    const trackPreviews: TrackPreviewItem[] = uniqueRows.map((r, idx) => ({
      id: r.trackId ? `itunes:track:${r.trackId}` : `tr-${idx}`,
      title: `${String(idx + 1).padStart(2, '0')}. ${r.trackName}`,
      durationLabel: formatMs(r.trackTimeMillis),
      previewUrl: r.previewUrl || undefined,
    }));
    const leadPreviewUrl = trackPreviews.find((t) => Boolean(t.previewUrl))?.previewUrl;
    return { tracks, trackPreviews, leadPreviewUrl };
  };

  let best: {
    tracks: string[];
    trackPreviews: TrackPreviewItem[];
    leadPreviewUrl?: string;
  } = { tracks: [], trackPreviews: [] };

  try {
    if (/^\d+$/.test(cleanNumericId)) {
      for (const country of ['BR', 'US']) {
        const res = await fetchWithTimeout(
          `https://itunes.apple.com/lookup?id=${encodeURIComponent(cleanNumericId)}&entity=song&limit=200&country=${country}`
        );
        if (!res.ok) continue;
        const data = (await res.json()) as { results?: ItunesResult[] };
        const trackRows = (data.results ?? []).filter(
          (r) => r.wrapperType === 'track' && Boolean(r.trackName)
        );
        if (trackRows.length > best.tracks.length) {
          best = mapTrackRows(trackRows);
        }
        // Stop early only when we already have the full expected tracklist
        if (best.tracks.length >= Math.max(2, expectedCount)) {
          return best;
        }
      }
    }

    // Fallback 1: iTunes song search strictly filtered to this exact album + artist
    if (
      fallbackMeta?.title &&
      fallbackMeta?.artist &&
      best.tracks.length < Math.max(2, expectedCount)
    ) {
      const q = encodeURIComponent(`${fallbackMeta.title} ${fallbackMeta.artist}`);
      const rows = await lookupItunesWithStorefrontFallback(
        `https://itunes.apple.com/search?term=${q}&media=music&entity=song&limit=50`
      );
      const matched = rows.filter(
        (r) =>
          r.wrapperType === 'track' &&
          Boolean(r.trackName) &&
          isMatchingAlbumCandidate(
            r.collectionName || '',
            r.artistName || '',
            fallbackMeta.title,
            fallbackMeta.artist
          )
      );
      if (matched.length > best.tracks.length) {
        best = mapTrackRows(matched);
      }
    }

    // Fallback 2: MusicBrainz open discography (covers indie/Matador/Brazilian albums missing on iTunes)
    if (
      fallbackMeta?.title &&
      fallbackMeta?.artist &&
      best.tracks.length < Math.max(2, expectedCount)
    ) {
      const mb = await fetchMusicBrainzAlbumTracks(
        fallbackMeta.title,
        fallbackMeta.artist,
        expectedCount
      );
      if (mb.tracks.length > best.tracks.length) {
        best = {
          tracks: mb.tracks,
          trackPreviews: mb.trackPreviews,
          leadPreviewUrl: best.leadPreviewUrl,
        };
      }
    }

    return best;
  } catch {
    return best;
  }
}

/**
 * Resolves a playable 30-second audio preview URL for ANY album or song
 * (uses cached previewUrl, album track lookup, or fallback iTunes track search).
 */
export async function resolvePreviewForItem(
  item: CatalogItem
): Promise<{ previewUrl?: string; trackTitle?: string }> {
  if (item.previewUrl) {
    return { previewUrl: item.previewUrl, trackTitle: item.title };
  }
  if (item.trackPreviews?.length) {
    const playable = item.trackPreviews.find((t) => Boolean(t.previewUrl));
    if (playable?.previewUrl) {
      return { previewUrl: playable.previewUrl, trackTitle: playable.title };
    }
  }
  if (item.kind === 'album' && item.provider === 'apple_music' && item.externalId) {
    const details = await fetchOpenAlbumDetails(item.externalId);
    if (details.leadPreviewUrl) {
      const firstTrack = details.trackPreviews.find((t) => Boolean(t.previewUrl));
      return {
        previewUrl: details.leadPreviewUrl,
        trackTitle: firstTrack?.title || item.title,
      };
    }
  }

  // Universal fallback: search iTunes song preview by title + artist
  try {
    const q = encodeURIComponent(`${item.title} ${item.artist}`);
    const res = await fetchWithTimeout(
      `https://itunes.apple.com/search?term=${q}&media=music&entity=song&limit=3`
    );
    if (!res.ok) return {};
    const json = (await res.json()) as { results?: ItunesResult[] };
    const hit = (json.results ?? []).find((r) => Boolean(r.previewUrl));
    if (hit?.previewUrl) {
      return { previewUrl: hit.previewUrl, trackTitle: hit.trackName || item.title };
    }
  } catch {
    // Ignore network lookup failure gracefully
  }
  return {};
}

/**
 * Fetches live popular & recent album/song launches for the Letterboxd-style Home & Discover shelves.
 */
export async function fetchPopularAndRecentReleases(): Promise<{
  albums: CatalogItem[];
  songs: CatalogItem[];
}> {
  try {
    const [albRes1, albRes2, sngRes] = await Promise.all([
      fetchWithTimeout(
        'https://itunes.apple.com/search?term=magdalena+bay+clairo+mk.gee+fontaines+dc&media=music&entity=album&limit=8'
      ),
      fetchWithTimeout(
        'https://itunes.apple.com/search?term=frank+ocean+radiohead+tame+impala+sza&media=music&entity=album&limit=8'
      ),
      fetchWithTimeout(
        'https://itunes.apple.com/search?term=clairo+blood+orange+men+i+trust+fka+twigs&media=music&entity=song&limit=10'
      ),
    ]);

    const albJson1 = albRes1.ok
      ? ((await albRes1.json()) as { results?: ItunesResult[] })
      : { results: [] };
    const albJson2 = albRes2.ok
      ? ((await albRes2.json()) as { results?: ItunesResult[] })
      : { results: [] };
    const sngJson = sngRes.ok
      ? ((await sngRes.json()) as { results?: ItunesResult[] })
      : { results: [] };

    const albums: CatalogItem[] = [];
    const seenA = new Set<string>();
    for (const r of [...(albJson1.results ?? []), ...(albJson2.results ?? [])]) {
      const mapped = mapItunesAlbum(r);
      if (mapped && isCleanRelease(mapped.title) && !seenA.has(mapped.id)) {
        seenA.add(mapped.id);
        albums.push(mapped);
      }
    }

    const songs: CatalogItem[] = [];
    const seenS = new Set<string>();
    for (const r of sngJson.results ?? []) {
      const mapped = mapItunesSong(r);
      if (mapped && isCleanRelease(mapped.title) && !seenS.has(mapped.id)) {
        seenS.add(mapped.id);
        songs.push(mapped);
      }
    }

    return {
      albums: dedupeCatalogItems(albums).items.slice(0, 10),
      songs: dedupeCatalogItems(songs).items.slice(0, 10),
    };
  } catch {
    return { albums: [], songs: [] };
  }
}

/**
 * Fetches Top Albums & Top Tracks for a curated genre (filtering noisy/off-genre matches).
 */
export async function fetchGenreHighlights(genre: GenreDefinition): Promise<{
  albums: CatalogItem[];
  songs: CatalogItem[];
}> {
  try {
    const terms =
      genre.queryTerm.split(' ').length > 3
        ? [
            genre.queryTerm.split(' ').slice(0, 2).join(' '),
            genre.queryTerm.split(' ').slice(2, 4).join(' '),
          ]
        : [genre.queryTerm];

    const albumFetches = terms.map((t) =>
      fetchWithTimeout(
        `https://itunes.apple.com/search?term=${encodeURIComponent(t)}&media=music&entity=album&limit=8`
      )
    );
    const songFetches = terms.map((t) =>
      fetchWithTimeout(
        `https://itunes.apple.com/search?term=${encodeURIComponent(t)}&media=music&entity=song&limit=8`
      )
    );

    const [albResponses, sngResponses] = await Promise.all([
      Promise.all(albumFetches),
      Promise.all(songFetches),
    ]);

    const albums: CatalogItem[] = [];
    const seenA = new Set<string>();
    for (const res of albResponses) {
      if (!res.ok) continue;
      const json = (await res.json()) as { results?: ItunesResult[] };
      for (const r of json.results ?? []) {
        const mapped = mapItunesAlbum(r);
        if (mapped && isCleanRelease(mapped.title) && !seenA.has(mapped.id)) {
          seenA.add(mapped.id);
          albums.push(mapped);
        }
      }
    }

    const songs: CatalogItem[] = [];
    const seenS = new Set<string>();
    for (const res of sngResponses) {
      if (!res.ok) continue;
      const json = (await res.json()) as { results?: ItunesResult[] };
      for (const r of json.results ?? []) {
        const mapped = mapItunesSong(r);
        if (mapped && isCleanRelease(mapped.title) && !seenS.has(mapped.id)) {
          seenS.add(mapped.id);
          songs.push(mapped);
        }
      }
    }

    return {
      albums: dedupeCatalogItems(albums).items.slice(0, 10),
      songs: dedupeCatalogItems(songs).items.slice(0, 10),
    };
  } catch {
    return { albums: [], songs: [] };
  }
}
