-- =============================================================================
-- LINER — Initial Postgres Schema & Safety-First Row-Level Security (RLS)
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. PROFILES (Option 1 Curated Crate default + reserved Option 3 Premium cols)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  handle text unique not null check (char_length(handle) between 2 and 24),
  display_name text not null,
  bio text not null default '',
  vibe_tags text[] not null default '{}',
  library_view text not null default 'shelf' check (library_view in ('shelf', 'binder')),
  top_four_item_ids uuid[] not null default '{}',

  -- Deck Setup preferences (editable anytime)
  theme_preference text not null default 'acrylic' check (theme_preference in ('acrylic', 'midnight', 'system')),
  album_default_format text not null default 'vinyl' check (album_default_format in ('vinyl', 'cd')),
  song_default_format text not null default 'cd' check (song_default_format in ('vinyl', 'cd')),
  default_privacy text not null default 'public' check (default_privacy in ('public', 'friends', 'diary')),
  default_comment_policy text not null default 'friends' check (default_comment_policy in ('friends', 'everyone', 'off')),
  contribute_to_community_scores boolean not null default true,
  is_private_account boolean not null default false,
  onboarding_completed boolean not null default false,

  -- Reserved nullable fields for future Premium "Option 3: Sticker Deck"
  custom_accent text,
  banner_stickers_json jsonb,
  pinned_track_id uuid,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 2. CATALOG ITEMS (Albums & Individual Songs, multi-provider ready)
-- -----------------------------------------------------------------------------
create table if not exists public.catalog_items (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'spotify' check (provider in ('spotify', 'apple_music', 'lastfm', 'manual')),
  external_id text,
  kind text not null check (kind in ('album', 'song')),
  title text not null,
  artist text not null,
  release_year int,
  duration_label text,
  genre text,
  cover_url text,
  cover_seed text not null default 'amber',
  tracks jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (provider, external_id)
);

-- -----------------------------------------------------------------------------
-- 3. SOCIAL GRAPH & SAFETY (Follows, Blocks, Muted Keywords)
-- -----------------------------------------------------------------------------
create table if not exists public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  following_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'approved' check (status in ('approved', 'pending')),
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table if not exists public.muted_keywords (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  keyword text not null,
  created_at timestamptz not null default now(),
  unique (user_id, keyword)
);

-- -----------------------------------------------------------------------------
-- 4. REVIEWS (LINER NOTES) — Strictly Vinyl LP or CD Jewel Case, 0.5–5.0 stars
-- -----------------------------------------------------------------------------
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  item_id uuid not null references public.catalog_items (id) on delete cascade,
  rating numeric(2,1) check (rating is null or (rating >= 0.5 and rating <= 5.0 and mod(rating * 10, 5) = 0)),
  format text not null check (format in ('vinyl', 'cd')),
  is_format_override boolean not null default false,
  best_track text,
  body text not null default '',
  sticker_tag text,
  privacy text not null default 'public' check (privacy in ('public', 'friends', 'diary')),
  comment_policy text not null default 'friends' check (comment_policy in ('friends', 'everyone', 'off')),
  content_warning text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_reviews_item_id on public.reviews (item_id);
create index if not exists idx_reviews_user_id on public.reviews (user_id);

create table if not exists public.review_reactions (
  review_id uuid not null references public.reviews (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  reaction_key text not null check (reaction_key in ('spin', 'crate')),
  created_at timestamptz not null default now(),
  primary key (review_id, user_id, reaction_key)
);

create table if not exists public.review_comments (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 5. COLLECTIONS (CUSTOM LISTS / SHELVES) & PRIVATE CONNECTED MUSIC ACCOUNTS
-- -----------------------------------------------------------------------------
create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  description text not null default '',
  is_public boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.collection_items (
  collection_id uuid not null references public.collections (id) on delete cascade,
  item_id uuid not null references public.catalog_items (id) on delete cascade,
  position int not null default 0,
  added_at timestamptz not null default now(),
  primary key (collection_id, item_id)
);

-- Strictly private per user — powers consent-first listening suggestions & recaps
create table if not exists public.connected_music_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  provider text not null check (provider in ('spotify', 'apple_music', 'lastfm')),
  provider_user_id text,
  display_name text,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, provider)
);

-- -----------------------------------------------------------------------------
-- 6. COMMUNITY AVERAGE RATINGS VIEW (Public by default, respects user opt-out)
-- -----------------------------------------------------------------------------
create or replace view public.catalog_community_stats as
select
  r.item_id,
  round(avg(r.rating), 2) as community_avg,
  count(r.rating) as rating_count
from public.reviews r
join public.profiles p on p.id = r.user_id
where
  r.privacy = 'public'
  and r.rating is not null
  and p.contribute_to_community_scores = true
  and p.is_private_account = false
group by r.item_id;

-- -----------------------------------------------------------------------------
-- 7. ROW-LEVEL SECURITY (RLS) SAFETY HELPERS & POLICIES
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.catalog_items enable row level security;
alter table public.follows enable row level security;
alter table public.blocks enable row level security;
alter table public.muted_keywords enable row level security;
alter table public.reviews enable row level security;
alter table public.review_reactions enable row level security;
alter table public.review_comments enable row level security;
alter table public.collections enable row level security;
alter table public.collection_items enable row level security;
alter table public.connected_music_accounts enable row level security;

create or replace function public.is_blocked_between(a uuid, b uuid)
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from public.blocks
    where (blocker_id = a and blocked_id = b)
       or (blocker_id = b and blocked_id = a)
  );
$$;

create or replace function public.is_mutual_friend(a uuid, b uuid)
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from public.follows f1
    join public.follows f2
      on f1.follower_id = f2.following_id
     and f1.following_id = f2.follower_id
    where f1.follower_id = a
      and f1.following_id = b
      and f1.status = 'approved'
      and f2.status = 'approved'
  );
$$;

-- Profiles: visible unless blocked
create policy "profiles_select_safe" on public.profiles
  for select using (
    auth.uid() = id
    or not public.is_blocked_between(auth.uid(), id)
  );

create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id);

create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);

-- Catalog: readable by all authenticated users, insertable when logging new Spotify items
create policy "catalog_select_all" on public.catalog_items
  for select using (true);

create policy "catalog_insert_auth" on public.catalog_items
  for insert with check (auth.role() = 'authenticated');

-- Reviews: enforce Diary / Friends Circle / Public + Block isolation at DB level
create policy "reviews_select_safe" on public.reviews
  for select using (
    auth.uid() = user_id
    or (
      not public.is_blocked_between(auth.uid(), user_id)
      and (
        (privacy = 'public' and not exists (
          select 1 from public.profiles p where p.id = user_id and p.is_private_account = true
        ))
        or (privacy = 'friends' and public.is_mutual_friend(auth.uid(), user_id))
      )
    )
  );

create policy "reviews_write_own" on public.reviews
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Comments: enforce author's comment_policy ('off' | 'friends' | 'everyone') + block list
create policy "comments_insert_safe" on public.review_comments
  for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.reviews r
      where r.id = review_id
        and not public.is_blocked_between(auth.uid(), r.user_id)
        and (
          r.user_id = auth.uid()
          or r.comment_policy = 'everyone'
          or (r.comment_policy = 'friends' and public.is_mutual_friend(auth.uid(), r.user_id))
        )
    )
  );

create policy "comments_select_safe" on public.review_comments
  for select using (
    not public.is_blocked_between(auth.uid(), user_id)
  );

-- Private-only tables: Blocks, Muted Keywords & Connected Music Accounts
create policy "blocks_own" on public.blocks
  for all using (auth.uid() = blocker_id) with check (auth.uid() = blocker_id);

create policy "muted_keywords_own" on public.muted_keywords
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "connected_music_accounts_own" on public.connected_music_accounts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "follows_select_safe" on public.follows
  for select using (
    not public.is_blocked_between(auth.uid(), follower_id)
    and not public.is_blocked_between(auth.uid(), following_id)
  );

create policy "follows_insert_own" on public.follows
  for insert with check (auth.uid() = follower_id);

create policy "follows_update_target" on public.follows
  for update using (auth.uid() = following_id);

create policy "follows_delete_own" on public.follows
  for delete using (auth.uid() = follower_id or auth.uid() = following_id);

create policy "reactions_select_all" on public.review_reactions
  for select using (true);

create policy "reactions_write_own" on public.review_reactions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "collections_select_safe" on public.collections
  for select using (
    auth.uid() = user_id
    or (is_public = true and not public.is_blocked_between(auth.uid(), user_id))
  );

create policy "collections_write_own" on public.collections
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "collection_items_select_safe" on public.collection_items
  for select using (
    exists (
      select 1 from public.collections c
      where c.id = collection_id
        and (c.user_id = auth.uid() or c.is_public = true)
    )
  );

create policy "collection_items_write_own" on public.collection_items
  for all using (
    exists (select 1 from public.collections c where c.id = collection_id and c.user_id = auth.uid())
  );
