-- =============================================================================
-- LINER — Migration 008: Activity Notifications & Spin Later Queue
-- =============================================================================

-- 1. Private "Spin Later" Queue (Letterboxd Watchlist equivalent for Music)
create table if not exists public.spin_later (
  user_id uuid not null references public.profiles (id) on delete cascade,
  item_id uuid not null references public.catalog_items (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

alter table public.spin_later enable row level security;

revoke all on public.spin_later from anon;
grant select, insert, delete on public.spin_later to authenticated;

drop policy if exists "spin_later_own_all" on public.spin_later;
create policy "spin_later_own_all" on public.spin_later
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create index if not exists idx_spin_later_user_created
  on public.spin_later (user_id, created_at desc);

-- 2. In-App Activity Notifications (Server-Triggered, Read/Update-Own Only)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  actor_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('like', 'comment', 'follow', 'follow_request')),
  review_id uuid references public.reviews (id) on delete cascade,
  item_id uuid references public.catalog_items (id) on delete cascade,
  preview_text text not null default '' check (char_length(preview_text) <= 200),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.notifications enable row level security;

revoke all on public.notifications from anon;
grant select, update, delete on public.notifications to authenticated;

drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own" on public.notifications
  for select
  to authenticated
  using (
    (select auth.uid()) = recipient_id
    and not private.is_blocked_between((select auth.uid()), actor_id)
  );

drop policy if exists "notifications_update_own" on public.notifications;
create policy "notifications_update_own" on public.notifications
  for update
  to authenticated
  using ((select auth.uid()) = recipient_id)
  with check ((select auth.uid()) = recipient_id);

drop policy if exists "notifications_delete_own" on public.notifications;
create policy "notifications_delete_own" on public.notifications
  for delete
  to authenticated
  using ((select auth.uid()) = recipient_id);

create index if not exists idx_notifications_recipient_created
  on public.notifications (recipient_id, created_at desc);

create index if not exists idx_notifications_recipient_unread
  on public.notifications (recipient_id)
  where read_at is null;

-- 3. Server-Side Notification Triggers (in non-exposed private schema)
create or replace function private.notify_on_review_like()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
declare
  rev_owner uuid;
  rev_item uuid;
begin
  select r.user_id, r.item_id into rev_owner, rev_item
  from public.reviews r
  where r.id = new.review_id;

  if rev_owner is null or rev_owner = new.user_id then
    return new;
  end if;

  if exists (
    select 1 from public.blocks b
    where (b.blocker_id = rev_owner and b.blocked_id = new.user_id)
       or (b.blocker_id = new.user_id and b.blocked_id = rev_owner)
  ) then
    return new;
  end if;

  insert into public.notifications (recipient_id, actor_id, kind, review_id, item_id)
  values (rev_owner, new.user_id, 'like', new.review_id, rev_item);

  return new;
end;
$$;

drop trigger if exists trg_notify_review_like on public.review_reactions;
create trigger trg_notify_review_like
  after insert on public.review_reactions
  for each row execute function private.notify_on_review_like();

create or replace function private.notify_on_review_comment()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
declare
  rev_owner uuid;
  rev_item uuid;
begin
  select r.user_id, r.item_id into rev_owner, rev_item
  from public.reviews r
  where r.id = new.review_id;

  if rev_owner is null or rev_owner = new.user_id then
    return new;
  end if;

  if exists (
    select 1 from public.blocks b
    where (b.blocker_id = rev_owner and b.blocked_id = new.user_id)
       or (b.blocker_id = new.user_id and b.blocked_id = rev_owner)
  ) then
    return new;
  end if;

  insert into public.notifications (recipient_id, actor_id, kind, review_id, item_id, preview_text)
  values (rev_owner, new.user_id, 'comment', new.review_id, rev_item, left(coalesce(new.body, ''), 140));

  return new;
end;
$$;

drop trigger if exists trg_notify_review_comment on public.review_comments;
create trigger trg_notify_review_comment
  after insert on public.review_comments
  for each row execute function private.notify_on_review_comment();

create or replace function private.notify_on_follow()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if new.follower_id = new.following_id then
    return new;
  end if;

  if exists (
    select 1 from public.blocks b
    where (b.blocker_id = new.following_id and b.blocked_id = new.follower_id)
       or (b.blocker_id = new.follower_id and b.blocked_id = new.following_id)
  ) then
    return new;
  end if;

  insert into public.notifications (recipient_id, actor_id, kind)
  values (
    new.following_id,
    new.follower_id,
    case when new.status = 'pending' then 'follow_request' else 'follow' end
  );

  return new;
end;
$$;

drop trigger if exists trg_notify_follow on public.follows;
create trigger trg_notify_follow
  after insert on public.follows
  for each row execute function private.notify_on_follow();

revoke all on function private.notify_on_review_like() from public, anon, authenticated;
revoke all on function private.notify_on_review_comment() from public, anon, authenticated;
revoke all on function private.notify_on_follow() from public, anon, authenticated;
