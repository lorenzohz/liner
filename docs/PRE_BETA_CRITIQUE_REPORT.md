# LINER Pre-Launch Beta Critique & Remediation Report

**Target Release**: Friend-Group Pre-Launch Beta (Android + Web/PWA, `en` & `pt-BR`)
**App Stack**: Expo SDK 58 (`expo-router`, React Native `0.88.2`, Reanimated `4.7.1`, `react-native-svg`, `expo-audio`, `expo-localization`, `expo-image-picker`, `expo-image-manipulator`, Zustand, Supabase)
**Status**: All **P0 Critical Blockers** and **P1 High-Impact Improvements** implemented and verified in `c:\music-review-app`; **P2/P3** items documented for post-beta iteration.

---

## 1. Evaluation Methodology & Multi-Perspective Rubric

A 3-member specialist critique panel evaluated LINER independently across its five core user journeys before beta deployment:

| Panelist | Specialist Perspective | Primary Use Cases Audited |
|---|---|---|
| **Panelist 1** | Y2K Physical-Media UX, Motion, Collections, Recap & Cross-Platform (Android/Web-PWA) | **Use Case 1** (Physical-media identity & interaction fluidity) & **Use Case 5** (Personal profiles/collections & Monthly Recap sharing), plus `expo-audio` & layout |
| **Panelist 2** | Music Discovery, Onboarding, Spotify Sync & Review Craft | **Use Case 2** (Onboarding & Spotify listening tracking/suggestions) & **Use Case 3** (Writing, rating & browsing reviews) |
| **Panelist 3** | Social Trust, User Safety/Privacy & Supabase Backend Integrity | **Use Case 4** (Friend social feeds, follow graph, comments/likes, safety/privacy controls) & Postgres RLS/Auth |

### Rubric Dimensions (Applied to All 5 Use Cases)
1. **Usability**: Clarity, learnability, touch/pointer ergonomics, feedback, and `pt-BR` vs. `en` layout resilience.
2. **Functional Completeness**: End-to-end persistence, empty/loading flows, CRUD parity, and real-world data hydration.
3. **Edge Cases & Error States**: Offline/rate-limit handling, ID reconciliation, race conditions, stale caches, and optimistic rollback.
4. **User Safety & Privacy**: Audience isolation (`public` / `friends` / `diary`), mutual-friend gates, block/mute/report completeness, OAuth CSRF/`state` verification, and database RLS enforcement.
5. **Android vs. Web/PWA Behavior**: Edge-to-edge safe areas, software keyboard avoidance, OAuth redirects, audio autoplay policies, and PNG export/sharing parity.

### Severity Definitions
- **CRITICAL (`P0`) — Beta Blocker**: Data/privacy leak, security vulnerability, broken core flow, or platform crash/no-op requiring immediate remediation before inviting friends.
- **HIGH (`P1`) — High-Impact Pre-Deploy Improvement**: Significant UX friction, state desync, missing confirmation on destructive actions, or cross-platform layout/functional defect fixed prior to launch.
- **MEDIUM (`P2`) / LOW (`P3`) — Post-Beta Backlog**: Polish, optional hardening, or larger infrastructure additions deferred cleanly after beta launch.

---

## 2. Use-Case Rubric Matrix & Readiness Summary

| Core Use Case | Usability | Functional Completeness | Edge Cases & Error States | User Safety & Privacy | Android vs. Web/PWA | Pre-Fix → Post-Fix Status |
|---|---|---|---|---|---|---|
| **UC1: Y2K Physical-Media Identity & Fluidity** | Strong Y2K aesthetic; fixed CD jewel cropping (`size - spineW`) & disc slide overflow | Added `ProceduralCover` `onError` SVG fallback & locked format grammar | Eliminated `AudioPreviewProvider` tick re-render storm via split progress context | Verified 100% pure-SVG / zero AI-generated asset compliance | Fixed synchronous Web `<audio>` tap unlock & `MiniDeckBar` route-aware offset | **Needs P1 Fixes → Beta Ready** |
| **UC2: Onboarding & Spotify Tracking** | Hidden raw Redirect URI behind disclosure; added `pt-BR`/`en` onboarding step | Added `user-top-read` fallback & filtered already-reviewed suggestions | Fixed PKCE double-exchange race, HTTP `403` allowlist & `invalid_grant` handling | Added OAuth `state` + `returnTo` verification; gated Demo Spotify to Demo Mode | Fixed `maybeCompleteAuthSession()` scoping & `onboardingCompleted` sign-in routing | **Blocked (P0) → Beta Ready** |
| **UC3: Writing, Rating & Browsing Reviews** | Fixed `log.tsx` edit state leak, double-submit guard & existing-review banner | Added `fetchItemDetailRemote`, iTunes fallback & Spotify album tracklist fallback | Fixed `reconcileItemId` (`itemIdAliases`) & awaited `publishReview` with rollback | Added cross-platform Web/Android delete confirmation & `get_catalog_rating_histogram` opt-out | Fixed `KeyboardAvoidingView` (`height`) on Android & search `returnKeyType` | **Blocked (P0) → Beta Ready** |
| **UC4: Friend Feeds & Safety/Privacy Controls** | Added `People` search tab (`Discover`) & `Following`/`Friends`/`All` Home tabs | Fixed `mutualFriendIds` vs. `outgoingPendingFollowIds` (`"Requested"`) & comment deletion | Fixed 80-row catalog cutoff via `catalog_items(*)` joins & stopped demo seed fallback | Shipped `005_security_rls_hardening.sql` (closed comment/reaction/follow/collection RLS leaks + `content_reports` + `get_my_blocked_accounts`) | Fixed `detectSessionInUrl`, Forgot Password, & `CommentsModal` Android bottom safe-area | **Blocked (P0) → Beta Ready** |
| **UC5: Personal Profiles, Collections & Recap Sharing** | Added photo upload + 8 pure-SVG Discord-style borders + responsive `pt-BR` stats | Added month/year selector, All-Time toggle, public collections on friend profiles & item reordering | Fixed collection `tempId` write queue & Top 4 missing-item hydration / reorder-by-ID | Excluded `'diary'`/`'friends'` notes from auto-selected Recap quotes + Web delete confirmation | Implemented real Web/PWA Canvas PNG export (`navigator.share` / `<a download>`) + Android `tmpfile` | **Blocked (P0) → Beta Ready** |

---

## 3. Critical Blockers (`P0`) & High-Impact Improvements (`P1`) — Implemented Pre-Deploy

### 3.1 Use Case 1 — Y2K Physical-Media Identity & Audio Fluidity

- **`[P1]` Split Audio Progress Context & Synchronous Web Autoplay Unlock** — *Status: Implemented*
  - **Root Cause**: `AudioPreviewProvider` subscribed to `useAudioPlayerStatus` inside a single root context containing `progress`, causing every mounted `PhysicalMedia` disc across feeds to re-render on every playback tick. `toggleItemPreview` awaited network resolution before `player.play()`, violating Safari/Chrome Web PWA user-gesture autoplay rules, restarted paused tracks from `0`, and never cleaned up `noticeTimerRef`.
  - **Fix & Files**: Split `AudioPlaybackProgressContext` (`useAudioPlaybackProgress()`) from `AudioPreviewContext` (`useAudioPreview()`) in `src/services/audio/AudioPreviewProvider.tsx`, added synchronous `unlockWebAudioSync()` on tap, resumed paused active tracks, and cleared timers on unmount. Isolated live ring rendering in `DiscProgressRing` inside `src/components/media/PhysicalMedia.tsx` and `src/components/audio/MiniDeckBar.tsx`.

- **`[P1]` CD Jewel Case Artwork Cropping, Disc Overflow & SVG `pointerEvents`** — *Status: Implemented*
  - **Root Cause**: `PhysicalMedia` passed full `size` instead of `size - spineW` to `ProceduralCover` and the glare overlay inside `jewelArtArea` (~11% right-edge crop), allowed spinning discs (`slideX`) to overflow `totalWidth` onto adjacent review text, and attached `pointerEvents="none"` directly on `<Svg>` (causing React DOM warnings on Web).
  - **Fix & Files**: Computed `artW = size - spineW` and expanded `totalWidth` cleanly in `src/components/media/PhysicalMedia.tsx`; wrapped non-interactive `<Svg>` overlays in `<View pointerEvents="none">` across `PhysicalMedia.tsx`, `src/components/media/HoloAvatarDisc.tsx`, and `src/components/recap/RecapCardCanvas.tsx`.

- **`[P1]` Locked Format Grammar (`album → vinyl`, `song → cd`) & Remote Cover SVG Fallback** — *Status: Implemented*
  - **Root Cause**: Conflicting global format override toggles in Settings and Onboarding diluted the locked physical-media invariant, `RecapCardCanvas` Preset 1 hardcoded a CD Jewel Case even for albums, and `ProceduralCover` lacked an `onError` handler when album art URLs failed offline.
  - **Fix & Files**: Enforced `kind === 'album' ? 'vinyl' : 'cd'` in `resolveDefaultFormat` (`src/store/useLinerStore.ts`), replaced conflicting toggles with a format-grammar card in `src/app/settings.tsx` and `src/app/onboarding.tsx`, updated `RecapCardCanvas` Preset 1 hero (`src/components/recap/RecapCardCanvas.tsx`) and Profile Binder (`src/app/profile.tsx`) to render format-accurate vinyl/CD media, and added `onError` SVG fallback in `src/components/media/ProceduralCover.tsx`.

- **`[P1]` `MiniDeckBar` Route-Aware Offset & Sign-Out Cleanup** — *Status: Implemented*
  - **Root Cause**: `MiniDeckBar` floated 64px above the bottom on non-tab stack routes, covered CTAs on `recap.tsx`, and stayed visible on `/auth` and `/onboarding`; `signOutLocal` left `recapConfig` and audio playback active.
  - **Fix & Files**: Used `useSegments()` in `src/components/audio/MiniDeckBar.tsx` to adapt `bottomOffset` for `(tabs)` vs. stack routes and hide on `auth`/`onboarding`/`spotify-callback`; reset `recapConfig` in `signOutLocal` / `enterDemoMode` (`src/store/useLinerStore.ts`) and called `stopPreview()` + `signOut({ scope: 'local' })` on sign-out (`src/app/settings.tsx`).

---

### 3.2 Use Case 2 — Onboarding & Spotify Listening Tracking

- **`[P0]` Spotify OAuth `state` CSRF Verification & Single-Exchange PKCE Guard** — *Status: Implemented*
  - **Root Cause**: `PendingSpotifyPkce` omitted `state` and `returnTo`, `spotify-callback.tsx` never validated `params.state`, `useSpotifySync` and `spotify-callback.tsx` raced to exchange the same single-use authorization code, and `WebBrowser.maybeCompleteAuthSession()` ran unconditionally in both `_layout.tsx` and `spotify-callback.tsx`.
  - **Fix & Files**: Added `state`, `returnTo` (`'/onboarding' | '/settings'`), `authUserId`, and in-flight exchange coordination (`claimSpotifyCodeExchange`, `trackSpotifyCodeExchange`) in `src/services/music/spotifyTokenStore.ts`, `src/hooks/useSpotifySync.ts` (deriving `returnTo` via `usePathname()`), `src/app/spotify-callback.tsx`, and scoped popup completion in `src/app/_layout.tsx`.

- **`[P0]` Explicit Spotify HTTP `403` Allowlist & `401`/`invalid_grant` Token Handling** — *Status: Implemented*
  - **Root Cause**: Non-allowlisted beta testers hitting Spotify Dev Mode HTTP `403` (or revoked refresh tokens) had errors swallowed and saw `"CONNECTED ✓"` with empty suggestions; missing `EXPO_PUBLIC_SPOTIFY_CLIENT_ID` entered fake Demo Spotify Deck even for authenticated users.
  - **Fix & Files**: Added typed `SpotifyApiError` (`isSpotifyForbiddenError`, `isSpotifyUnauthorizedError`) in `src/services/music/spotifyProvider.ts`, cleared tokens and disconnected local Spotify state on revocation in `src/services/music/spotifyTokenStore.ts` and `src/hooks/useSpotifySync.ts`, surfaced localized actionable messages in `spotify-callback.tsx` and `useSpotifySync.ts`, and gated Demo Spotify simulation strictly to `authMode === 'demo'`.

- **`[P1]` Unused `user-top-read` Fallback, Reviewed-Item Filtering, Onboarding Gate & Redirect URI Disclosure** — *Status: Implemented*
  - **Root Cause**: `recently-played` empty responses returned zero suggestions despite `user-top-read` scope; already-reviewed albums reappeared in `Ready to Review`; email-confirmed sign-ins bypassed `/onboarding` when `onboardingCompleted === false`; raw `Redirect URI` strings confused consumer onboarding.
  - **Fix & Files**: Added `/v1/me/top/tracks` fallback in `src/services/music/spotifyProvider.ts`, filtered reviewed items out of `Ready to Review` and rendered localized suggestion reasons/timestamps in `src/app/(tabs)/index.tsx`, gated `_layout.tsx` startup sync behind `authMode === 'authenticated'` and routed `onboardingCompleted === false` sign-ins once to `/onboarding`, scoped Spotify tokens by `authUserId` on sign-in/switch (`src/store/useLinerStore.ts`), and tucked raw Redirect URI behind a collapsible disclosure in `src/app/onboarding.tsx` and `src/app/settings.tsx`.

---

### 3.3 Use Case 3 — Writing, Rating & Browsing Reviews

- **`[P0]` Catalog ID Reconciliation (`reconcileItemId`) Aliasing** — *Status: Implemented*
  - **Root Cause**: Persisting an `itunes:...` or `spotify:...` item replaced its ID in `store.catalog` with a Postgres UUID while mounted routes (`/item/[id]`, `/(tabs)/log?itemId=...`) and local shelves still held the external ID, causing `"Release not found."`.
  - **Fix & Files**: Added `itemIdAliases: Record<string, string>` and `resolveCatalogItem(catalog, itemIdAliases, id)` in `src/store/useLinerStore.ts`, and adopted `resolveCatalogItem` across `src/app/item/[id].tsx`, `src/app/(tabs)/log.tsx`, `src/app/(tabs)/index.tsx`, `src/app/(tabs)/discover.tsx`, `src/app/(tabs)/recap.tsx`, `src/app/profile.tsx`, `src/app/collection/[id].tsx`, and `src/app/user/[handle].tsx`.

- **`[P1]` Hydration Completeness, Optimistic Rollback, `ItemDetail` Remote Fetch & `LogScreen` Guards** — *Status: Implemented*
  - **Root Cause**: `fetchHydrationBundle` queried 80 `catalog_items` separately from 60 `reviews` (dropping older items), `publishReview` was unawaited and never rolled back on error, `upsertCatalogItemRemote` raced on concurrent friend inserts, `ItemDetailScreen` never loaded uncached DB/iTunes items or Spotify album tracklists, and `log.tsx` leaked edit-mode state and allowed double-submits.
  - **Fix & Files**:
    - `src/services/linerRepository.ts`: Joined `catalog_items(*)` directly on `reviews`, `collections`, and `top_four_item_ids`; switched `upsertCatalogItemRemote` to atomic `upsert(..., { onConflict: 'provider,external_id', ignoreDuplicates: true })`; added `fetchItemDetailRemote` and `fetchCatalogHistogramRemote` (calling `get_catalog_rating_histogram`).
    - `src/store/useLinerStore.ts`: Cleared demo seed arrays at start of `hydrateFromSupabase` with `hydrationError` retry state; awaited `publishReview` with rollback; added rollback on `updateReview`, `deleteReview`, `toggleLike`, `toggleFollowUser`, `blockUser`, `updateProfile`, and `updateSettings`; extracted `recomputeItemStats`.
    - `src/app/(tabs)/log.tsx`: Reset draft state cleanly when exiting edit mode, added `submitting` double-submit lock, added `"Already reviewed — Edit existing"` banner, prioritized `liveMatches` in search + empty state, and fixed Android `KeyboardAvoidingView` (`behavior="height"`).
    - `src/app/item/[id].tsx`, `src/app/artist/[id].tsx`, `src/services/music/openCatalogSearch.ts`, `src/app/(tabs)/discover.tsx`: Added `fetchOpenItemByExternalId` + Spotify tracklist iTunes fallback, `name:` artist prefix fallback, 8s `AbortController` timeouts, and retryable search error banners.

---

### 3.4 Use Case 4 — Friend Social Feeds, User Safety/Privacy & Supabase RLS

- **`[P0]` Friend Discovery (`People` Tab) & Scoped Home Feeds (`Following` / `Friends` / `All`)** — *Status: Implemented*
  - **Root Cause**: No user/handle search existed anywhere in LINER, and `HomeScreen` mixed global reviews with no friend/following filter.
  - **Fix & Files**: Added `People` search tab in `src/app/(tabs)/discover.tsx` powered by `searchProfilesRemote` (`src/services/linerRepository.ts`) with `avatar_url`/`avatar_border_id` and `004` fallback; added `Following` / `Friends` / `All` feed tabs in `src/app/(tabs)/index.tsx` backed by `fetchScopedReviewsRemote`.

- **`[P0]` Supabase RLS & Postgres Security Hardening (`005_security_rls_hardening.sql`)** — *Status: Implemented*
  - **Root Cause**: `comments_select_safe` and `comments_insert_safe` ignored parent review `privacy` and `is_private_account`; `reactions_select_all`/`reactions_write_own` exposed private/blocked likes; `follows_select_safe` leaked pending requests and private follow graphs; `follows_update_target` lacked `WITH CHECK` / participant immutability; `collection_items_select_safe` omitted block checks; `profiles_select_safe` exposed private profiles to `anon`; `public.is_blocked_between` / `is_mutual_friend` were callable by `anon` without `search_path`; `catalog_community_stats` bypassed RLS; and no `content_reports` table or blocked-handle lookup existed.
  - **Fix & Files**: Authored `supabase/migrations/005_security_rls_hardening.sql`:
    - Created non-exposed `private` schema with `GRANT USAGE` and `private.is_blocked_between`, `private.is_mutual_friend`, and `private.is_approved_follower` (`SECURITY DEFINER SET search_path = public, private`, explicit `NULL`/`anon` `false` guard and `(select auth.uid())` participant check); revoked `anon` execute on legacy `public` helpers.
    - Hardened RLS policies across `profiles`, `catalog_items` (replaced deprecated `auth.role()` with `TO authenticated`), `reviews`, `review_comments`, `review_reactions`, `follows` (avoided `42P17` recursion via `private.is_approved_follower` + added `trg_follows_immutable_participants` `BEFORE UPDATE` trigger), `collections`, and `collection_items` (`TO authenticated` + `WITH CHECK` on `collection_items_write_own`).
    - Recreated `catalog_community_stats` `WITH (security_invoker = true)` and added `get_catalog_rating_histogram(uuid)` (`SECURITY INVOKER`, granted to `anon, authenticated`).
    - Added `public.content_reports` table (RLS insert-own), `public.get_my_blocked_accounts()` (`SECURITY DEFINER`, `authenticated`-only), and 7 FK/RLS indexes.

- **`[P0]` Mutual-Friend vs. Pending-Follow Tracking & Owner Comment Deletion** — *Status: Implemented*
  - **Root Cause**: `CommentsModal` checked one-way `followingIds` instead of mutual friendship; private-account follow requests falsely showed `"Following"`; incoming follow requests lacked header/profile visibility; `deleteReviewCommentRemote` appended `.eq('user_id', userId)`, silently failing when review authors deleted others' comments on their reviews.
  - **Fix & Files**: Tracked `mutualFriendIds` and `outgoingPendingFollowIds` separately in `src/store/useLinerStore.ts` and `src/services/linerRepository.ts`; rendered cancelable `"Requested"` state on `src/app/user/[handle].tsx`; checked `mutualFriendIds` in `src/components/review/CommentsModal.tsx`; added incoming request badge/banner on `src/components/layout/LinerHeader.tsx` and `src/app/profile.tsx`; removed `.eq('user_id', userId)` from `deleteReviewCommentRemote`.

- **`[P1]` Cross-Platform Confirmations, Block/Report UX, Web Auth URL & Android Modal Insets** — *Status: Implemented*
  - **Root Cause**: Web skipped delete confirmation on `ReviewCard` and `CollectionDetailScreen`; blocking had no confirmation, couldn't toggle unblock on `UserProfileScreen`, and showed raw UUIDs in Settings; no Report flow existed; `supabase.ts` had `detectSessionInUrl: false`; `auth.tsx` lacked Forgot Password; `CommentsModal` hardcoded `paddingBottom: 12` on Android and didn't filter blocked/muted commenters.
  - **Fix & Files**: Added cross-platform confirmation dialogs (`Alert.alert` / `window.confirm`) on `ReviewCard.tsx`, `collection/[id].tsx`, and `user/[handle].tsx`; added `content_reports` UI on `ReviewCard.tsx`, `CommentsModal.tsx`, and `user/[handle].tsx`; resolved `@handle` + avatar via `getMyBlockedAccountsRemote()` in `settings.tsx`; set `detectSessionInUrl: Platform.OS === 'web'` in `src/services/supabase.ts`; added Forgot Password in `src/app/auth.tsx`; used `useSafeAreaInsets().bottom`, commenter profile navigation, and block/mute filtering in `src/components/review/CommentsModal.tsx`.

---

### 3.5 Use Case 5 — Customizable Profiles, Collections & Monthly Recap Sharing

- **`[P0]` Monthly Recap Period Filtering, Quote Privacy & Real Web/PWA PNG Export** — *Status: Implemented*
  - **Root Cause**: `RecapScreen` aggregated all-time pins/reviews, hardcoded `"DECEMBER 2026"` and `"Amber Static"`, leaked private `'diary'` and `'friends'` reviews onto auto-selected share quotes, and returned a placeholder stub on Web export.
  - **Fix & Files**: Added month/year selector + All-Time toggle filtering `ownReviews` by `createdAtIso` in `src/app/(tabs)/recap.tsx`, removed hardcoded `"DECEMBER 2026"` / `"Amber Static"` defaults in `src/data/seed.ts` and `src/components/recap/RecapCardCanvas.tsx`, excluded `'diary'` / `'friends'` reviews from auto-selected quotes (requiring explicit user selection with lock/friends indicator) and private collections from stats, and implemented Canvas2D PNG export (`navigator.share({ files })` with `<a download>` fallback) on Web alongside `captureRef(..., { result: 'tmpfile' })` + double-tap guard on Android.

- **`[P1]` Public Collections on Friend Profiles, Item Reordering, Top 4 Search & Responsive Recap/Profile Polish** — *Status: Implemented*
  - **Root Cause**: Public collections were missing from `UserProfileScreen` and badges were missing on `ProfileScreen`; `CollectionDetailScreen` lacked reordering and inline add; `moveTopFourLeft` indexed against filtered lists and Top 4 picker capped at 20 items; `RecapCardCanvas` overflowed narrow screens and failed contrast on Amber/Mint swatches; `profile.tsx` lacked input `maxLength` and `pt-BR` responsive stat wrapping.
  - **Fix & Files**: Fetched and rendered public collections on `src/app/user/[handle].tsx`, added `reorderCollectionItems` (`collection_items.position`) + inline search-and-add picker in `src/app/collection/[id].tsx`, added Globe/Lock badges on `src/app/profile.tsx`, updated `moveTopFourLeft(itemId)` + Top 4 search + `maxLength` caps (`40`/`200`/`100`) in `profile.tsx`, made `RecapCardCanvas` responsive (`Math.min(..., screenWidth - 28)`) with `numberOfLines={4}` and luminance-aware `getContrastTextForHex`, and made `LinerHeader` / `profile.tsx` stats wrap cleanly for `pt-BR`.

---

## 4. Locked Invariants, Localization (`R1`) & Avatar/Border (`R2`) Readiness Audit

- **Vinyl LP (Albums) & CD Jewel Case (Songs)**: Strictly enforced across `resolveDefaultFormat`, `PhysicalMedia`, `RecapCardCanvas` Preset 1 hero, `ProfileScreen` Binder, and `Settings`/`Onboarding` read-only format grammar displays.
- **Signal Vermilion & Chrome Palette**: Preserved across `ACRYLIC_THEME`, `MIDNIGHT_THEME`, and `system` auto-switching (`src/theme/tokens.ts`), with contrast-safe foregrounds on Amber/Mint custom accents.
- **Likes-Only & Privacy Defaults**: `review_reactions` remains locked to `'like'`; `DEFAULT_SETTINGS` preserves `defaultPrivacy: 'public'`, `contributeToCommunityScores: true`, and `defaultCommentPolicy: 'friends'`, backed by `005_security_rls_hardening.sql`.
- **Zero AI-Generated Images**: All icons, logo, avatar fallback CD discs, all 8 Discord-style avatar borders (`src/components/media/AvatarBorders.tsx`, zero unlock gates), procedural covers, and recap cards are 100% pure `react-native-svg` or Canvas2D/View primitives; custom profile pictures (`src/services/avatarService.ts`, `004_avatars_and_borders.sql`) are user-uploaded JPEG/PNG/WebP photos resized to 512×512.
- **Localization (`pt-BR` & `en`)**: `expo-localization` auto-detects Portuguese locales on first launch (`pt*` → `'pt-BR'`, else `'en'`), persists user selection across restarts (`settings.language` preserved across `signOutLocal` and `enterDemoMode`), formats numbers/dates/relative timestamps dynamically at render time via `Intl` + `formatRelativeTime`, and leaves user-written text and music metadata untranslated.

---

## 5. Lower-Priority / Post-Beta Backlog (`P2 / P3` — Deferred)

| ID | Priority | Item | Primary Files | Rationale for Deferral |
|---|---|---|---|---|
| **B1** | `P2` | **In-App Account Deletion Flow** (`auth.admin.deleteUser` via Supabase Edge Function + re-auth confirmation) | `src/app/settings.tsx`, `supabase/functions/` | Requires deploying a server-side Edge Function with `service_role` secrets; out of scope for client-only friend beta, needed before public App Store/Play Store submission. |
| **B2** | `P2` | **Encrypted / Chunked `SecureStore` Adapter for Supabase Auth on Android** | `src/services/supabase.ts` | Android `SecureStore` enforces a 2048-byte limit that Supabase session JSON can exceed; requires AES-wrapping or chunked storage adapter post-beta. |
| **B3** | `P2` | **Half-Star Picker 2×5 44dp Touch Grid & Web Mouse Hover Preview** | `src/components/review/HalfStarRating.tsx` | Current star-tap + 0.5 step bar works reliably on mobile and Web; expanding to a 2×5 grid + pointer hover preview is a visual ergonomics polish item. |
| **B4** | `P2` | **Live Signup Handle Availability Check & Postgres Text-Length Check Constraints** | `src/app/auth.tsx`, `supabase/migrations/002_permissions_and_triggers.sql` | Client `maxLength` bounds and duplicate-handle error mapping already protect beta users; server `char_length` check constraints + live availability RPC can be added cleanly in a future migration. |
| **B5** | `P2` | **Spotify Search Metadata Enrichment (Tracks, Previews, Artist IDs)** | `src/services/music/spotifyProvider.ts`, `src/app/(tabs)/discover.tsx`, `src/app/(tabs)/log.tsx` | Spotify deprecated `preview_url` on many endpoints; cross-enriching Spotify search results with iTunes tracklists/previews improves Best Track UX when Spotify is connected. |
| **B6** | `P2` | **Bounded LRU `catalog` & `commentsByReviewId` Persistence in `AsyncStorage`** | `src/store/useLinerStore.ts` | Prevents `localStorage` 5MB bloat over months of heavy browsing; low risk during short friend-group beta sessions. |
| **B7** | `P3` | **Optional `sessionStorage` Mode for Web Spotify Tokens & Desktop Keyboard/ARIA Polish** | `src/services/music/spotifyTokenStore.ts`, `src/app/(tabs)/discover.tsx`, `src/app/(tabs)/log.tsx` | Minor desktop convenience (Escape-to-clear search, keyboard star navigation) and shared-computer token scoping. |
