import type { AppLocale } from '@/i18n/types';

export type { AppLocale } from '@/i18n/types';

export type MediaFormat = 'vinyl' | 'cd';
export type MusicKind = 'album' | 'song';
export type ReviewPrivacy = 'public' | 'friends' | 'diary';
export type CommentPolicy = 'friends' | 'everyone' | 'off';
export type ThemePreference = 'acrylic' | 'midnight' | 'system';
export type ResolvedThemeMode = 'acrylic' | 'midnight';
export type LibraryViewMode = 'shelf' | 'binder';
export type RecapPreset = 'jewel' | 'receipt' | 'shelfie';
export type RecapRatio = 'story' | 'square';
export type RecapFinish = 'acrylic' | 'midnight' | 'chrome';
export type AuthMode = 'demo' | 'authenticated';

export type AvatarBorderId =
  | 'none'
  | 'chrome-holo'
  | 'vinyl-groove'
  | 'jewel-tab'
  | 'vfd-eq'
  | 'cassette-spool'
  | 'laser-orb'
  | 'promo-seal'
  | 'pride-rainbow'
  | 'pride-trans'
  | 'pride-bi'
  | 'pride-lesbian'
  | 'pride-nonbinary'
  | 'pride-pan';

export type CoverSeed =
  | 'amber'
  | 'horizon'
  | 'chrome'
  | 'mint'
  | 'velvet'
  | 'vermilion'
  | 'cobalt'
  | 'noir';

export interface TrackPreviewItem {
  id?: string;
  title: string;
  durationLabel?: string;
  previewUrl?: string;
}

export interface CatalogItem {
  id: string;
  externalId?: string;
  provider?: 'spotify' | 'apple_music' | 'lastfm' | 'manual';
  kind: MusicKind;
  title: string;
  artist: string;
  artistId?: string;
  year: number;
  durationLabel: string;
  genre: string;
  coverUrl?: string; // Official album art from iTunes / Spotify
  coverSeed: CoverSeed; // Deterministic procedural SVG fallback (zero AI images)
  previewUrl?: string; // 30-second audio snippet URL (iTunes/Spotify)
  tracks?: string[];
  trackPreviews?: TrackPreviewItem[];
  communityAvg: number;
  communityCount: number;
  /** 10 buckets representing 0.5 through 5.0 */
  ratingHistogram: number[];
}

export interface ArtistSummary {
  id: string;
  name: string;
  genre: string;
  coverUrl?: string;
  coverSeed: CoverSeed;
  provider: 'apple_music' | 'spotify' | 'local';
}

export interface FavoriteArtist {
  id: string;
  name: string;
  genre?: string;
  coverUrl?: string;
  coverSeed: CoverSeed;
}

export interface ArtistDetail extends ArtistSummary {
  albums: CatalogItem[];
  topSongs: CatalogItem[];
}

export interface GenreDefinition {
  id: string;
  label: string;
  queryTerm: string;
  genreId?: number;
  isIndependent?: boolean;
}

export interface ReviewComment {
  id: string;
  reviewId: string;
  authorId: string;
  authorHandle: string;
  authorInitial: string;
  authorAvatarUrl?: string | null;
  authorAvatarBorderId?: AvatarBorderId;
  body: string;
  createdAtLabel: string;
  createdAtIso?: string;
}

export interface Review {
  id: string;
  itemId: string;
  authorId: string;
  authorHandle: string;
  authorInitial: string;
  authorAvatarUrl?: string | null;
  authorAvatarBorderId?: AvatarBorderId;
  createdAtLabel: string;
  createdAtIso: string;
  /** Null when the user logs a listen without assigning a numeric score */
  rating: number | null;
  /** Explicitly chosen or resolved from user's default format mapping */
  format: MediaFormat;
  isFormatOverride: boolean;
  bestTrack?: string;
  /** Optional individual track scores (0.5–5.0) for full album reviews, keyed by track title */
  trackRatings?: Record<string, number>;
  body: string;
  stickerTag?: string;
  privacy: ReviewPrivacy;
  commentPolicy: CommentPolicy;
  contentWarning?: string;
  likesCount: number;
  likedByMe: boolean;
  commentsCount: number;
  isOwn?: boolean;
}

export interface PendingFollowRequest {
  followerId: string;
  handle: string;
  displayName: string;
  createdAtLabel: string;
  createdAtIso?: string;
}

export type NotificationKind = 'like' | 'comment' | 'follow' | 'follow_request';

export interface ActivityNotification {
  id: string;
  kind: NotificationKind;
  actorId: string;
  actorHandle: string;
  actorDisplayName: string;
  actorAvatarUrl?: string | null;
  actorAvatarBorderId?: AvatarBorderId;
  reviewId?: string | null;
  itemId?: string | null;
  itemTitle?: string | null;
  previewText?: string | null;
  read: boolean;
  readAt?: string | null;
  createdAtIso: string;
  createdAtLabel: string;
}

export interface ListeningSuggestion {
  id: string;
  itemId: string;
  provider: 'spotify' | 'apple_music' | 'lastfm';
  reason: string;
  reasonKind?: 'spun' | 'replayed' | 'recent' | 'top';
  reasonTrackTitle?: string;
  playedAtLabel: string;
  playedAtIso?: string;
  dismissed?: boolean;
}

export interface CollectionList {
  id: string;
  title: string;
  description: string;
  itemIds: string[];
  isPublic: boolean;
}

export interface DeckSettings {
  language?: AppLocale;
  themePreference: ThemePreference;
  albumDefaultFormat: MediaFormat;
  songDefaultFormat: MediaFormat;
  defaultPrivacy: ReviewPrivacy;
  defaultCommentPolicy: CommentPolicy;
  contributeToCommunityScores: boolean;
  isPrivateAccount: boolean;
  spotifyConnected: boolean;
  spotifyDisplayName?: string;
  onboardingCompleted: boolean;
  mutedKeywords: string[];
  blockedUserIds: string[];
}

export interface UserProfile {
  id: string;
  handle: string;
  displayName: string;
  bio: string;
  vibeTags: string[];
  topFourItemIds: string[];
  favoriteArtists?: FavoriteArtist[];
  libraryView: LibraryViewMode;
  followersCount: number;
  followingCount: number;
  isPrivateAccount?: boolean;
  avatarUrl?: string | null;
  avatarBorderId?: AvatarBorderId;
  // Reserved nullable fields for future Premium "Option 3: Sticker Deck" & avatar tint
  customAccent?: string | null;
  bannerStickersJson?: string | null;
  pinnedTrackId?: string | null;
}

export interface UserProfileSummary {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl?: string | null;
  avatarBorderId?: AvatarBorderId;
  customAccent?: string | null;
  isPrivateAccount?: boolean;
}

export interface BlockedAccountSummary {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl?: string | null;
  avatarBorderId?: AvatarBorderId;
}

export type ContentReportTargetType = 'review' | 'comment' | 'profile';

export interface ContentReportInput {
  targetType: ContentReportTargetType;
  targetId: string;
  reason: string;
  details?: string;
}

export type ItemIdAliasMap = Record<string, string>;

export interface RecapConfig {
  preset: RecapPreset;
  ratio: RecapRatio;
  finish: RecapFinish;
  showQuote: boolean;
  showStats: boolean;
  showStickers: boolean;
  spotlightReviewId?: string;
  featuredItemId?: string;
  mediaFilter?: 'all' | 'album' | 'song';
  // Expandable "Advanced" Deep Editor controls
  customTitle: string;
  customAccent: string | null;
  showDotGrid: boolean;
  // R3 recap integrity & privacy controls
  periodKey?: string;
  includePrivateCollections?: boolean;
  allowPrivateSpotlight?: boolean;
}
