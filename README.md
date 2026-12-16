<div align="center">

<img src="assets/liner-logo.svg" alt="LINER Logo" width="84" height="84" />

# L I N E R

**A tactile, mobile-first social music review journal built around Vinyl LP sleeves, CD jewel cases, and Y2K hi-fi aesthetics.**

[![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-151412?style=flat-square&logo=expo&logoColor=F5F4F0)](https://expo.dev)
[![React Native](https://img.shields.io/badge/React%20Native-0.88-E83A1E?style=flat-square&logo=react&logoColor=FFFFFF)](https://reactnative.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?style=flat-square&logo=typescript&logoColor=FFFFFF)](https://www.typescriptlang.org)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20RLS-3ECF8E?style=flat-square&logo=supabase&logoColor=151412)](https://supabase.com)
[![Languages](https://img.shields.io/badge/i18n-EN%20%7C%20PT--BR-F59E0B?style=flat-square)](#internationalization)
[![Zero AI Art](https://img.shields.io/badge/Artwork-100%25%20Pure%20SVG%20%26%20Real%20Metadata-151412?style=flat-square)](#design-philosophy)

[**Live Web / Mobile PWA**](https://lorenzohzz-liner.expo.app) · [**Security Audit**](docs/SECURITY.md) · [**Quick Start**](#quick-start)

</div>

> [!IMPORTANT]
> **Private Personal Project Disclosure**
>
> **LINER** is a **private personal project** created and maintained for personal use, creative experimentation, and portfolio showcase. This repository is published publicly so others can explore the architecture, design system, and implementation — it is **not** a commercial product, public SaaS service, or actively supported open-source platform. Live demo links and backend infrastructure belong to the author's personal environment and may change or be reset at any time.

---

<div align="center">
  <img src="docs/media/liner-mobile-hero.png" alt="LINER Mobile Showcase — Acrylic Theme, Midnight Home, and 9:16 Recap Studio" width="100%" />
</div>

---

## Mobile Walkthrough Demo

*Captured directly from the live app in Demo Mode (zero mockups, zero AI-generated imagery).*

<div align="center">
  <img src="docs/media/liner-mobile-demo.gif" alt="LINER Animated Mobile App Walkthrough" width="380" />
</div>

---

## Mobile Screen Gallery

<table>
  <tr>
    <td align="center" width="25%">
      <img src="docs/media/mobile-home-midnight.png" alt="Home — Midnight Theme" width="220" /><br />
      <sub><strong>Home (Midnight)</strong><br />Ready to Review, Spin Later &amp; Vinyl/CD shelf</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/media/mobile-home-acrylic.png" alt="Home — Acrylic Theme" width="220" /><br />
      <sub><strong>Home (Acrylic)</strong><br />Warm light tactile hardware mode</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/media/mobile-discover.png" alt="Discover & Charts" width="220" /><br />
      <sub><strong>Discover &amp; Charts</strong><br />Genre pills, top albums, tracks &amp; artists</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/media/mobile-release.png" alt="Release Detail" width="220" /><br />
      <sub><strong>Release Detail</strong><br />Score curve, friends' ratings &amp; tracklist</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="25%">
      <img src="docs/media/mobile-log.png" alt="Log a Liner Note" width="220" /><br />
      <sub><strong>Log Review Composer</strong><br />Vinyl/CD format, 0.5–5★ &amp; custom stamp tags</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/media/mobile-profile.png" alt="Personal Profile" width="220" /><br />
      <sub><strong>Personal Profile</strong><br />Pure-SVG borders, Favorite Artists &amp; Top 4</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/media/mobile-recap.png" alt="Recap Story Studio" width="220" /><br />
      <sub><strong>9:16 Recap Studio</strong><br />Instagram-safe Jewel Case, Receipt &amp; Shelfie</sub>
    </td>
    <td align="center" width="25%">
      <img src="assets/liner-logo.svg" alt="LINER Mark" width="120" /><br />
      <sub><strong>Signal Vermilion Identity</strong><br /><code>#E83A1E</code> + Acrylic &amp; Midnight themes</sub>
    </td>
  </tr>
</table>

<details>
<summary><strong>Bonus: Responsive PC / Desktop Web Companion</strong> (click to expand)</summary>
<br />
<div align="center">
  <img src="docs/media/desktop-home-midnight.png" alt="LINER Desktop Web Layout" width="90%" />
  <br />
  <sub>At ≥ 900px on web, LINER automatically adapts into a 2-column desktop layout with a top navigation bar and sticky Ready to Review / Spin Later / Activity rail.</sub>
</div>
</details>

---

## Design Philosophy

LINER reimagines music logging (in the spirit of Letterboxd) through the tactile grammar of early-2000s physical music media and minimalist hi-fi hardware:

- **Two Physical Formats:** Albums appear as **Vinyl LP** sleeves with a grooved vinyl disc peeking out; singles/tracks appear as **CD Jewel Cases** with a ribbed spine and holographic iridescent disc.
- **Tap-to-Spin Audio Previews:** Tapping any disc plays a 30-second audio snippet while smoothly spinning the record with `react-native-reanimated` (works on Android, iOS, and iOS Safari PWA via gesture-primed `HTMLAudioElement`).
- **Dual Hardware Themes:** Switch effortlessly between **Acrylic** (warm matte paper `#F5F4F0`) and **Midnight** (deep hi-fi deck `#0C0C0E`), united by **Signal Vermilion** (`#E83A1E`) and VFD amber accents.
- **Zero AI-Generated Images:** Every graphic element — logo, discs, jewel cases, generative fallback sleeves, taste-match rings, and all 14 avatar borders — is drawn procedurally in pure SVG (`react-native-svg`). Real release covers come strictly from Spotify, iTunes, and MusicBrainz metadata.

---

## Features

### Listening, Discovery & Reviews
- **Letterboxd-Style Home Feed:** Combines *Ready to Review* (powered by your private Spotify recent listens with 1-tap reload), *Spin Later* queue, *Popular & New Releases*, and a social *Liner Notes* stream filtered by **Following / Friends / All** and **Albums / Songs**.
- **Rich Review Composer:** Half-star ratings (`0.5★` – `5.0★`), Vinyl or CD presentation, per-track individual scores on album reviews, preset + custom stamp tags (`NO SKIPS`, `AOTY`, `MUST HEAR`, `ESSENTIAL`, or your own), and per-review privacy (`Public`, `Friends Circle`, or `Private Diary`) & comment policy (`Off`, `Friends`, `Everyone`).
- **Complete Catalog & Artist Pages:** Multi-provider music search & tracklist hydration across **Spotify PKCE**, **iTunes** (with `BR` → `US` storefront fallback for Brazilian & indie releases), and **MusicBrainz** discography fallback.
- **Release Detail Breakdown:** Community average & 10-bucket score distribution histogram, *Friends Who Rated This* strip, full tracklist with tap-to-preview, and community notes.

### Social & Personal Profiles
- **Asymmetric Follow + Private Account Approval:** Public discovery & community aggregates by default, with opt-out private accounts, follow-request approvals, follower/following management, and mutual *Friends Circle* detection.
- **Pure-SVG Taste Match %:** Visit any user's profile to compare overlapping rated releases with a procedural circular Taste Match ring.
- **Customizable Shelf & Identity:** Curate a **Top 4 Favorites** shelf, pin **Favorite Artists**, upload custom cropped avatars (enforced 2 MB / MIME-validated), and equip **14 pure-SVG Avatar Borders** (Chrome, Holo, Vinyl Groove, Signal, Prism, VFD, Neon, Gold, plus 6 **Pride** borders: Rainbow, Trans, Bi, Lesbian, Non-Binary, and Pan).
- **Activity & Notifications Inbox:** Live unread badge and inbox powered by server-side Postgres triggers for likes, comments, follows, and follow requests.
- **Instant Cold-Start Cache & Skeletons:** Persisted Zustand snapshots hydrate immediately on app launch with tactile hardware skeleton placeholders while live data syncs in the background.

### Shareable Story Cards & Android Widgets
- **Recap Story Studio (`9:16` & `1:1`):** Generate monthly or all-time recaps across 3 presets (**Jewel Case**, **Receipt**, **Shelfie**), filter by **All / Albums / Songs**, pick your **Featured Cover**, and export high-res PNGs framed inside Instagram Stories safe zones (top ~250px / bottom ~300px clearance).
- **1-Tap Review Story Cards:** Share any individual liner note straight from the feed or release page.
- **Color-Customizable Android Home Screen Widgets:** Built with `react-native-android-widget`:
  - **LINER — Recent Spins:** Compact mode shows your last listened release for 1-tap review; expanded mode displays a horizontal grid of recent listens.
  - **LINER — Activity:** Live feed of likes, comments, and followers right on your Android home screen, with customizable theme colors & live preview in Settings.

### Safety, Privacy & Internationalization
- **Database-Enforced Safety:** Bidirectional blocking, keyword muting, content reporting (`content_reports`), and strict Postgres Row-Level Security across all 14 tables (see [`docs/SECURITY.md`](docs/SECURITY.md)).
- <a id="internationalization"></a>**Bilingual (`EN` & `PT-BR`):** Automatically detects the device locale via `expo-localization` on first launch, with instant in-app switching in Settings and localized Supabase Auth email templates (`supabase/templates/`).

---

## Architecture & Tech Stack

```mermaid
flowchart LR
    subgraph Client["Expo SDK 58 Universal App (Android · iOS · PWA · Desktop Web)"]
        UI["Expo Router (src/app/)<br/>Reanimated 4 · Pure SVG"]
        Store["Zustand Store + AsyncStorage<br/>Instant Cold-Start Cache"]
        Widgets["Android Home Widgets<br/>(react-native-android-widget)"]
        Audio["AudioPreviewProvider<br/>expo-audio / Web HTMLAudio"]
    end

    subgraph Music["Music Metadata & Listening"]
        Spotify["Spotify Web API<br/>(OAuth 2.0 PKCE)"]
        iTunes["iTunes Search API<br/>(BR / US + 30s Previews)"]
        MB["MusicBrainz API<br/>(Tracklist Fallback)"]
    end

    subgraph Backend["Supabase (PostgreSQL 17 + Auth + Storage)"]
        Auth["Supabase Auth<br/>(Email OTP + PKCE)"]
        DB["14 RLS-Protected Tables<br/>+ private Schema Triggers"]
        Storage["avatars Bucket<br/>(2 MB · Folder-Scoped RLS)"]
    end

    UI <--> Store
    Store --> Widgets
    UI --> Audio
    Store <--> Auth
    Store <--> DB
    Store <--> Storage
    Store <--> Spotify
    Store <--> iTunes
    Store <--> MB
```

| Layer | Technology |
| --- | --- |
| **Framework** | Expo SDK 58 (`~58.1.3`), React Native `0.88.2`, React `19.3`, TypeScript `6.0` |
| **Navigation** | Expo Router (`src/app/` file-based routing + responsive desktop/mobile chrome) |
| **Visuals & Motion** | `react-native-svg` (100% procedural graphics), `react-native-reanimated` 4, `expo-haptics` |
| **State & Persistence** | Zustand 5 + `@react-native-async-storage/async-storage` + `expo-secure-store` |
| **Audio** | `expo-audio` (native) + gesture-primed persistent `HTMLAudioElement` (web / iOS Safari) |
| **Android Widgets** | `react-native-android-widget` (`LinerRecentWidget`, `LinerActivityWidget`) |
| **Backend** | Supabase (PostgreSQL 17, Auth, Storage, 11 SQL migrations with full RLS) |
| **Music Integrations** | Spotify PKCE OAuth (`expo-auth-session`), iTunes Search API, MusicBrainz API |

---

## Repository Structure

```text
c:\music-review-app
├── index.ts                      # Entry point (registers Expo Router + Android Widget task handler)
├── app.json                      # Expo config, plugins, permissions & Android widget declarations
├── eas.json                      # EAS Build (Android preview/production) & Hosting profiles
├── assets/                       # App icons + pure SVG LINER brand mark
├── docs/
│   ├── SECURITY.md               # Full pre-publication security audit & RLS documentation
│   └── media/                    # Real mobile/desktop screenshots & animated walkthrough GIF
├── src/
│   ├── app/                      # Expo Router screens (tabs, item/[id], artist/[id], user/[handle], etc.)
│   ├── components/               # PhysicalMedia, AvatarBorders, ReviewCard, RecapCard, ShareReviewModal...
│   ├── hooks/                    # useResponsiveLayout, AudioPreviewProvider
│   ├── i18n/                     # English (en.ts) & Brazilian Portuguese (ptBR.ts) dictionaries
│   ├── services/                 # Supabase client, linerRepository, avatarService, Spotify/iTunes/MB providers
│   ├── store/                    # Zustand store (useLinerStore.ts) with instant cold-start persistence
│   ├── theme/                    # Acrylic & Midnight tokens + Signal Vermilion palette
│   ├── utils/                    # Taste Match %, catalog deduplication, safe formatting
│   └── widgets/                  # Color-customizable Android home screen widgets & storage bridge
├── supabase/
│   ├── migrations/               # Ordered SQL migrations 001 -> 011 (schema, triggers, RLS hardening)
│   └── templates/                # Bilingual EN / PT-BR Supabase Auth email templates
└── tests/                        # Node test suite (catalog dedupe, avatar security, taste match, probes)
```

---

## Quick Start

### Prerequisites
- **Node.js 20+** and `npm`
- **Expo Go** (for quick preview) or an **EAS Development / Preview Build** (required for Android home screen widgets and native SecureStore/OAuth testing)

### Option A — Instant Local Demo Mode (Zero Configuration)

LINER runs out of the box with zero backend keys using rich local seed data and persistent local state:

```bash
git clone https://github.com/lorenzohz/liner.git
cd liner
npm install
npx expo start
```

Press `w` to open on Web, `a` for Android emulator, or scan the QR code on your phone. Click **Continue in Demo Mode** on the welcome screen to explore immediately.

### Option B — Full Cloud Sync (Supabase + Optional Spotify PKCE)

1. **Create a `.env` file** from the template:
   ```bash
   cp .env.example .env
   ```
   Fill in your Supabase Project URL and **Publishable / Anon** key (never a `service_role` key), plus an optional Spotify Client ID:
   ```env
   EXPO_PUBLIC_SUPABASE_URL=https://<your-project>.supabase.co
   EXPO_PUBLIC_SUPABASE_KEY=<your-publishable-or-anon-key>
   EXPO_PUBLIC_SPOTIFY_CLIENT_ID=<optional-spotify-client-id>
   ```

2. **Apply Database Migrations** in order (`001` through `011`) from [`supabase/migrations/`](supabase/migrations/) using the Supabase CLI or SQL Editor:
   - `001`–`003`: Core tables, auth user trigger, heart likes, audio previews & CRUD grants
   - `004`: Custom `avatars` Storage bucket & SVG avatar borders
   - `005`–`006`: `private` schema helpers, full RLS hardening, `content_reports` & privilege revocations
   - `007`–`010`: Album per-track ratings, Activity notifications & Spin Later, Favorite Artists, 6 Pride borders
   - `011`: Legacy permissive RLS cleanup & least-privilege table scoping

3. **Optional — Spotify Listening Sync (PKCE OAuth):**
   In the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard), create an app and add these Redirect URIs (no client secret needed):
   - `liner://spotify-callback`
   - `http://127.0.0.1:8081/spotify-callback`
   - `https://<your-hosted-web-domain>/spotify-callback`

4. **Optional — Bilingual Auth Emails:**
   Copy the HTML templates in [`supabase/templates/`](supabase/templates/) into **Supabase Dashboard → Authentication → Emails**.

---

## Development Scripts & Builds

```bash
npm run typecheck   # TypeScript check (tsc --noEmit)
npm run lint        # Expo ESLint check
npm test            # Run automated unit & security probe tests (42 tests)
```

### Building with EAS
```bash
# Android preview APK (includes native Android Home Screen Widgets)
npx eas-cli@latest build --platform android --profile preview

# Export & deploy Web / Mobile PWA to EAS Hosting
npx expo export --platform web
npx eas-cli@latest deploy
```

---

## Security

Before publishing this repository, LINER underwent a comprehensive security audit covering secrets hygiene, Supabase Row-Level Security across all 14 tables, Storage bucket enforcement, Spotify PKCE OAuth state/redirect validation, and production npm dependencies.

See the full report and remediation log in **[`docs/SECURITY.md`](docs/SECURITY.md)**.

---

## License

Licensed under the [MIT License](LICENSE) — Copyright (c) 2026 Lorenzo (`lorenzohz`).  
*Reminder: This repository is shared publicly as a private personal project showcase and comes with no warranties or commercial support.*
