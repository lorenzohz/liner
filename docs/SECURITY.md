# LINER — Security Architecture & Pre-Publication Audit

> **Personal Project Notice:** LINER is a private personal project shared publicly as a portfolio and learning showcase. While it follows production-grade security practices for its Supabase backend, OAuth flows, and client storage, it is maintained on a best-effort personal basis rather than as a commercial service.

---

## Pre-Publication Security Audit Summary

Before publishing this repository, a full security review was performed across the client codebase, repository history, npm dependency tree, and the live Supabase PostgreSQL + Storage configuration.

### 1. Secrets & Repository Hygiene — PASS
- **Zero credentials in source control:** Scanned all source files, SQL migrations, HTML templates, configuration files, and tests for API keys, JWTs, `service_role` keys, SMTP credentials, OAuth client secrets, private keys, and personal emails. None are present in tracked files.
- **Environment isolation:** `.env` and `.env*.local` are git-ignored; `.env.example` ships blank placeholders and explicitly warns against placing Supabase `service_role` keys in `EXPO_PUBLIC_*` variables.
- **Local tooling excluded:** `.claude/` was removed from the Git index and added to `.gitignore`.
- **Client-side keys only:** `src/services/supabase.ts` reads only `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` (publishable/anon key), and Spotify uses **OAuth 2.0 Authorization Code Flow with PKCE** (`EXPO_PUBLIC_SPOTIFY_CLIENT_ID`), requiring no client secret anywhere in the app bundle.

### 2. Supabase Row-Level Security (RLS) — HARDENED & VERIFIED
- **100% RLS coverage:** All 14 tables in `public` have Row-Level Security enabled:
  `blocks`, `catalog_items`, `collection_items`, `collections`, `connected_music_accounts`, `content_reports`, `follows`, `muted_keywords`, `notifications`, `profiles`, `review_comments`, `review_reactions`, `reviews`, and `spin_later`.
- **Remediation applied (`011_drop_legacy_permissive_rls.sql`):**
  - The pre-publication audit identified two leftover `FOR ALL TO public` permissive policies from initial schema bootstrapping (`follows_own_write` on `public.follows` and `reactions_safe` on `public.review_reactions`). Because PostgreSQL ORs permissive policies, they could bypass private-account follow-approval and block/visibility checks on writes.
  - Both legacy policies were dropped live and in migration `011`.
  - `blocks_own`, `muted_keywords_own`, and `connected_music_accounts_own` were tightened to `TO authenticated` with `(select auth.uid())` initPlan expressions.
  - `UPDATE` and `DELETE` privileges on `public.catalog_items` were revoked from `authenticated` (append-only catalog inserts).
- **Non-exposed `private` schema:** Helper functions (`private.is_blocked_between`, `private.is_mutual_friend`, `private.is_approved_follower`) and server-side notification triggers (`private.notify_on_*`) live in a non-PostgREST-exposed `private` schema with pinned `search_path`.
- **Intentional `SECURITY DEFINER` RPC:** `public.get_my_blocked_accounts()` is callable only by `authenticated`, pinned to `search_path = public`, and strictly filters `WHERE b.blocker_id = (select auth.uid())` so users can inspect and unblock accounts that are otherwise hidden by `profiles_select_safe`.
- **Moderation & Safety Enforcement at DB level:**
  - Bidirectional block isolation prevents blocked users from viewing profiles, reviews, comments, reactions, collections, follows, or triggering notifications.
  - `reviews` enforce `public`, `friends` (mutual approved followers), and `diary` (author-only) visibility in SQL.
  - `review_comments` enforce the review author's `comment_policy` (`off`, `friends`, `everyone`) in SQL.
  - `follows` enforce immutable `follower_id` / `following_id` via trigger (`trg_follows_immutable_participants`) and restrict status approval to `following_id`.

### 3. OAuth & Session Security — PASS
- **Spotify PKCE OAuth (`src/app/spotify-callback.tsx`, `src/services/music/spotifyTokenStore.ts`):**
  - Cryptographic PKCE code verifier + S256 challenge and random `state` validation on callback.
  - Single-use authorization code exchange guard prevents replay / double-exchange races.
  - Strict `returnTo` allowlist (`'/onboarding' | '/settings'`) eliminates open-redirect vectors.
  - Native builds store tokens in `expo-secure-store` (OS Keychain / Keystore), scoped by `userId`, and wipe tokens on sign-out or account switch.
- **Supabase Auth Callback (`src/app/auth-callback.tsx`):** Handles PKCE code exchange and email verification tokens safely with explicit session state checks.

### 4. Storage & Avatar Upload Security — PASS
- **Client validation (`src/services/avatarService.ts`):** Strict MIME allowlist (`image/jpeg`, `image/png`, `image/webp`), 2 MB size cap, image re-encoding/resizing via `expo-image-manipulator`, and path-traversal rejection in `buildAvatarStoragePath`.
- **Server enforcement (`storage.buckets` + `storage.objects` RLS):** The `avatars` bucket enforces `file_size_limit = 2097152` (2 MB) and `allowed_mime_types = ['image/jpeg', 'image/png', 'image/webp']`, and `INSERT`/`UPDATE`/`DELETE` policies restrict writes strictly to the user's own `{auth.uid()}/` folder prefix.

### 5. Client Code & Dependency Audit — PASS (with notes)
- **Zero unsafe DOM/code sinks:** No `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, or unsanitized HTML rendering in `src/`.
- **Production dependency scan (`npm audit --omit=dev`):**
  - **0 critical**, **0 high** vulnerabilities.
  - Two transitive moderate advisories remain upstream in Expo SDK 58 / `react-native-svg` (`css-what` via `react-native-svg`, and build-time `minimatch` via `@expo/fingerprint`). LINER does not pass untrusted CSS selectors or user globs into either library.
- **Supabase Advisor Note:**
  - `auth_leaked_password_protection` (HaveIBeenPwned password check) is a Supabase Pro plan feature and is unavailable on the free tier used for this personal project. Anyone self-hosting on a paid Supabase tier can toggle it on in **Authentication → Policies**.

---

## Reporting Issues

Because LINER is a personal showcase repository rather than a commercial product, there is no formal bug bounty program, but responsible reports via GitHub Issues (for non-sensitive bugs) or direct contact with the repository owner are always welcome.
