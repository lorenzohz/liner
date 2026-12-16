-- =============================================================================
-- LINER — Migration 005: Security, Privacy & RLS Hardening
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. NON-EXPOSED PRIVATE SCHEMA & SECURITY DEFINER HELPERS
-- -----------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;
-- Usage granted for RLS policy evaluation; 'private' is NOT exposed via PostgREST.
grant usage on schema private to anon, authenticated;

create or replace function private.is_blocked_between(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public, private
as $$
  select
    a is not null
    and b is not null
    and (select auth.uid()) is not null
    and (select auth.uid()) in (a, b)
    and exists (
      select 1
      from public.blocks bl
      where (bl.blocker_id = a and bl.blocked_id = b)
         or (bl.blocker_id = b and bl.blocked_id = a)
    );
$$;

create or replace function private.is_mutual_friend(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public, private
as $$
  select
    a is not null
    and b is not null
    and a <> b
    and (select auth.uid()) is not null
    and (select auth.uid()) in (a, b)
    and not exists (
      select 1
      from public.blocks bl
      where (bl.blocker_id = a and bl.blocked_id = b)
         or (bl.blocker_id = b and bl.blocked_id = a)
    )
    and exists (
      select 1
      from public.follows f1
      join public.follows f2
        on f1.follower_id = f2.following_id
       and f1.following_id = f2.follower_id
      where f1.follower_id = a
        and f1.following_id = b
        and f1.status = 'approved'
        and f2.status = 'approved'
    );
$$;

create or replace function private.is_approved_follower(follower uuid, target uuid)
returns boolean
language sql
stable
security definer
set search_path = public, private
as $$
  select
    follower is not null
    and target is not null
    and (select auth.uid()) is not null
    and (select auth.uid()) = follower
    and not exists (
      select 1
      from public.blocks bl
      where (bl.blocker_id = follower and bl.blocked_id = target)
         or (bl.blocker_id = target and bl.blocked_id = follower)
    )
    and exists (
      select 1
      from public.follows f
      where f.follower_id = follower
        and f.following_id = target
        and f.status = 'approved'
    );
$$;

revoke all on function private.is_blocked_between(uuid, uuid) from public;
revoke all on function private.is_mutual_friend(uuid, uuid) from public;
revoke all on function private.is_approved_follower(uuid, uuid) from public;
grant execute on function private.is_blocked_between(uuid, uuid) to anon, authenticated;
grant execute on function private.is_mutual_friend(uuid, uuid) to anon, authenticated;
grant execute on function private.is_approved_follower(uuid, uuid) to anon, authenticated;

-- Harden legacy public helpers and revoke anon execution
create or replace function public.is_blocked_between(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public, private
as $$
  select private.is_blocked_between(a, b);
$$;

create or replace function public.is_mutual_friend(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public, private
as $$
  select private.is_mutual_friend(a, b);
$$;

revoke all on function public.is_blocked_between(uuid, uuid) from public, anon;
revoke all on function public.is_mutual_friend(uuid, uuid) from public, anon;
grant execute on function public.is_blocked_between(uuid, uuid) to authenticated;
grant execute on function public.is_mutual_friend(uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. PROFILES & CATALOG ITEMS RLS HARDENING
-- -----------------------------------------------------------------------------
drop policy if exists "profiles_select_safe" on public.profiles;
create policy "profiles_select_safe" on public.profiles
  for select
  to anon, authenticated
  using (
    (select auth.uid()) = id
    or (
      not private.is_blocked_between((select auth.uid()), id)
      and ((select auth.uid()) is not null or is_private_account = false)
    )
  );

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert
  to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "catalog_select_all" on public.catalog_items;
create policy "catalog_select_all" on public.catalog_items
  for select
  to anon, authenticated
  using (true);

drop policy if exists "catalog_insert_auth" on public.catalog_items;
create policy "catalog_insert_auth" on public.catalog_items
  for insert
  to authenticated
  with check (true);

-- -----------------------------------------------------------------------------
-- 3. REVIEWS, COMMENTS & REACTIONS RLS HARDENING
-- -----------------------------------------------------------------------------
drop policy if exists "reviews_select_safe" on public.reviews;
create policy "reviews_select_safe" on public.reviews
  for select
  to anon, authenticated
  using (
    (select auth.uid()) = user_id
    or (
      not private.is_blocked_between((select auth.uid()), user_id)
      and (
        (
          privacy = 'public'
          and exists (
            select 1
            from public.profiles p
            where p.id = user_id
              and p.is_private_account = false
          )
        )
        or (privacy = 'friends' and private.is_mutual_friend((select auth.uid()), user_id))
      )
    )
  );

drop policy if exists "reviews_write_own" on public.reviews;
create policy "reviews_write_own" on public.reviews
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "comments_select_safe" on public.review_comments;
create policy "comments_select_safe" on public.review_comments
  for select
  to anon, authenticated
  using (
    not private.is_blocked_between((select auth.uid()), user_id)
    and exists (
      select 1
      from public.reviews r
      join public.profiles author on author.id = r.user_id
      where r.id = review_id
        and (
          r.user_id = (select auth.uid())
          or (
            not private.is_blocked_between((select auth.uid()), r.user_id)
            and (
              (r.privacy = 'public' and author.is_private_account = false)
              or (r.privacy = 'friends' and private.is_mutual_friend((select auth.uid()), r.user_id))
            )
          )
        )
    )
  );

drop policy if exists "comments_insert_safe" on public.review_comments;
create policy "comments_insert_safe" on public.review_comments
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.reviews r
      join public.profiles author on author.id = r.user_id
      where r.id = review_id
        and (
          r.user_id = (select auth.uid())
          or (
            not private.is_blocked_between((select auth.uid()), r.user_id)
            and (
              (r.privacy = 'public' and author.is_private_account = false)
              or (r.privacy = 'friends' and private.is_mutual_friend((select auth.uid()), r.user_id))
            )
            and (
              r.comment_policy = 'everyone'
              or (r.comment_policy = 'friends' and private.is_mutual_friend((select auth.uid()), r.user_id))
            )
          )
        )
    )
  );

drop policy if exists "comments_delete_own" on public.review_comments;
create policy "comments_delete_own" on public.review_comments
  for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (
      select 1
      from public.reviews r
      where r.id = review_id
        and r.user_id = (select auth.uid())
    )
  );

drop policy if exists "reactions_select_all" on public.review_reactions;
drop policy if exists "reactions_select_safe" on public.review_reactions;
create policy "reactions_select_safe" on public.review_reactions
  for select
  to anon, authenticated
  using (
    not private.is_blocked_between((select auth.uid()), user_id)
    and exists (
      select 1
      from public.reviews r
      join public.profiles author on author.id = r.user_id
      where r.id = review_id
        and (
          r.user_id = (select auth.uid())
          or (
            not private.is_blocked_between((select auth.uid()), r.user_id)
            and (
              (r.privacy = 'public' and author.is_private_account = false)
              or (r.privacy = 'friends' and private.is_mutual_friend((select auth.uid()), r.user_id))
            )
          )
        )
    )
  );

drop policy if exists "reactions_write_own" on public.review_reactions;
drop policy if exists "reactions_insert_own" on public.review_reactions;
create policy "reactions_insert_own" on public.review_reactions
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.reviews r
      join public.profiles author on author.id = r.user_id
      where r.id = review_id
        and (
          r.user_id = (select auth.uid())
          or (
            not private.is_blocked_between((select auth.uid()), r.user_id)
            and (
              (r.privacy = 'public' and author.is_private_account = false)
              or (r.privacy = 'friends' and private.is_mutual_friend((select auth.uid()), r.user_id))
            )
          )
        )
    )
  );

drop policy if exists "reactions_update_own" on public.review_reactions;
create policy "reactions_update_own" on public.review_reactions
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "reactions_delete_own" on public.review_reactions;
create policy "reactions_delete_own" on public.review_reactions
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- 4. FOLLOWS RLS HARDENING & IMMUTABLE PARTICIPANTS TRIGGER
-- -----------------------------------------------------------------------------
drop policy if exists "follows_select_safe" on public.follows;
create policy "follows_select_safe" on public.follows
  for select
  to authenticated
  using (
    (select auth.uid()) = follower_id
    or (select auth.uid()) = following_id
    or (
      status = 'approved'
      and not private.is_blocked_between((select auth.uid()), follower_id)
      and not private.is_blocked_between((select auth.uid()), following_id)
      and exists (
        select 1
        from public.profiles p
        where p.id = following_id
          and (
            p.is_private_account = false
            or private.is_approved_follower((select auth.uid()), following_id)
          )
      )
    )
  );

drop policy if exists "follows_insert_own" on public.follows;
create policy "follows_insert_own" on public.follows
  for insert
  to authenticated
  with check (
    (select auth.uid()) = follower_id
    and not private.is_blocked_between((select auth.uid()), following_id)
    and (
      status = 'pending'
      or exists (
        select 1
        from public.profiles p
        where p.id = following_id
          and p.is_private_account = false
      )
    )
  );

drop policy if exists "follows_update_target" on public.follows;
create policy "follows_update_target" on public.follows
  for update
  to authenticated
  using ((select auth.uid()) = following_id)
  with check (
    (select auth.uid()) = following_id
    and status in ('approved', 'pending')
  );

drop policy if exists "follows_delete_own" on public.follows;
create policy "follows_delete_own" on public.follows
  for delete
  to authenticated
  using (
    (select auth.uid()) = follower_id
    or (select auth.uid()) = following_id
  );

create or replace function private.enforce_follows_immutable_participants()
returns trigger
language plpgsql
set search_path = public, private
as $$
begin
  if new.follower_id is distinct from old.follower_id
     or new.following_id is distinct from old.following_id then
    raise exception 'follower_id and following_id cannot be modified';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_follows_immutable_participants on public.follows;
create trigger trg_follows_immutable_participants
  before update on public.follows
  for each row execute function private.enforce_follows_immutable_participants();

-- -----------------------------------------------------------------------------
-- 5. COLLECTIONS & COLLECTION ITEMS RLS HARDENING
-- -----------------------------------------------------------------------------
drop policy if exists "collections_select_safe" on public.collections;
create policy "collections_select_safe" on public.collections
  for select
  to anon, authenticated
  using (
    (select auth.uid()) = user_id
    or (
      is_public = true
      and not private.is_blocked_between((select auth.uid()), user_id)
      and exists (
        select 1
        from public.profiles p
        where p.id = user_id
          and (
            p.is_private_account = false
            or private.is_approved_follower((select auth.uid()), user_id)
          )
      )
    )
  );

drop policy if exists "collections_write_own" on public.collections;
create policy "collections_write_own" on public.collections
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "collection_items_select_safe" on public.collection_items;
create policy "collection_items_select_safe" on public.collection_items
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.collections c
      join public.profiles p on p.id = c.user_id
      where c.id = collection_id
        and (
          c.user_id = (select auth.uid())
          or (
            c.is_public = true
            and not private.is_blocked_between((select auth.uid()), c.user_id)
            and (
              p.is_private_account = false
              or private.is_approved_follower((select auth.uid()), c.user_id)
            )
          )
        )
    )
  );

drop policy if exists "collection_items_write_own" on public.collection_items;
create policy "collection_items_write_own" on public.collection_items
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.collections c
      where c.id = collection_id
        and c.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.collections c
      where c.id = collection_id
        and c.user_id = (select auth.uid())
    )
  );

-- -----------------------------------------------------------------------------
-- 6. COMMUNITY STATS VIEW (SECURITY INVOKER) & HISTOGRAM RPC
-- -----------------------------------------------------------------------------
drop view if exists public.catalog_community_stats;
create view public.catalog_community_stats
  with (security_invoker = true) as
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

grant select on public.catalog_community_stats to anon, authenticated;

create or replace function public.get_catalog_rating_histogram(target_item_id uuid)
returns int[]
language sql
stable
security invoker
set search_path = public
as $$
  with counts as (
    select
      least(10, greatest(1, round(r.rating * 2)::int)) as bucket_idx,
      count(*)::int as cnt
    from public.reviews r
    join public.profiles p on p.id = r.user_id
    where r.item_id = target_item_id
      and r.privacy = 'public'
      and r.rating is not null
      and p.contribute_to_community_scores = true
      and p.is_private_account = false
    group by 1
  )
  select coalesce(
    array(
      select coalesce(c.cnt, 0)
      from generate_series(1, 10) as s(idx)
      left join counts c on c.bucket_idx = s.idx
      order by s.idx
    ),
    array[0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  );
$$;

revoke all on function public.get_catalog_rating_histogram(uuid) from public;
grant execute on function public.get_catalog_rating_histogram(uuid) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 7. CONTENT REPORTS TABLE & BLOCKED ACCOUNTS LOOKUP RPC
-- -----------------------------------------------------------------------------
create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  target_type text not null check (target_type in ('review', 'comment', 'profile')),
  target_id uuid not null,
  reason text not null check (char_length(trim(reason)) between 2 and 120),
  details text not null default '' check (char_length(details) <= 500),
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  created_at timestamptz not null default now()
);

alter table public.content_reports enable row level security;

revoke all on public.content_reports from anon;
grant insert on public.content_reports to authenticated;

drop policy if exists "content_reports_insert_own" on public.content_reports;
create policy "content_reports_insert_own" on public.content_reports
  for insert
  to authenticated
  with check (
    (select auth.uid()) = reporter_id
    and status = 'open'
  );

create or replace function public.get_my_blocked_accounts()
returns table (
  id uuid,
  handle text,
  display_name text,
  avatar_url text,
  avatar_border_id text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id,
    p.handle,
    p.display_name,
    p.avatar_url,
    p.avatar_border_id
  from public.blocks b
  join public.profiles p on p.id = b.blocked_id
  where (select auth.uid()) is not null
    and b.blocker_id = (select auth.uid())
  order by b.created_at desc;
$$;

revoke all on function public.get_my_blocked_accounts() from public, anon;
grant execute on function public.get_my_blocked_accounts() to authenticated;

-- -----------------------------------------------------------------------------
-- 8. PERFORMANCE INDEXES FOR RLS & FOREIGN KEYS
-- -----------------------------------------------------------------------------
create index if not exists idx_follows_following_status
  on public.follows (following_id, status);

create index if not exists idx_blocks_blocked_id
  on public.blocks (blocked_id);

create index if not exists idx_review_comments_review_id
  on public.review_comments (review_id, created_at);

create index if not exists idx_collections_user_id
  on public.collections (user_id);

create index if not exists idx_collection_items_item_id
  on public.collection_items (item_id);

create index if not exists idx_reviews_created_at
  on public.reviews (created_at desc);

create index if not exists idx_content_reports_reporter
  on public.content_reports (reporter_id, created_at desc);
