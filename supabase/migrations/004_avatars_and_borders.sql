-- =============================================================================
-- LINER — Migration 004: Custom Avatars, Pure-SVG Borders & Preferred Language
-- =============================================================================

-- 1. Extend public.profiles with avatar URL, border ID, and preferred language
alter table public.profiles
  add column if not exists avatar_url text,
  add column if not exists avatar_border_id text not null default 'none',
  add column if not exists preferred_language text;

alter table public.profiles
  drop constraint if exists profiles_avatar_border_id_check;
alter table public.profiles
  add constraint profiles_avatar_border_id_check
  check (avatar_border_id in (
    'none',
    'chrome-holo',
    'vinyl-groove',
    'jewel-tab',
    'vfd-eq',
    'cassette-spool',
    'laser-orb',
    'promo-seal'
  ));

alter table public.profiles
  drop constraint if exists profiles_preferred_language_check;
alter table public.profiles
  add constraint profiles_preferred_language_check
  check (preferred_language is null or preferred_language in ('pt-BR', 'en'));

-- 2. Tighten profiles_update_own RLS policy (TO authenticated + USING + WITH CHECK)
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- 3. Public Storage Bucket 'avatars' (2 MB max, JPEG / PNG / WebP)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = true,
    file_size_limit = 2097152,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- 4. Storage Object RLS Policies (SELECT + INSERT + UPDATE + DELETE for upsert support)
drop policy if exists "avatars_select_public" on storage.objects;
create policy "avatars_select_public" on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'avatars');

drop policy if exists "avatars_insert_own" on storage.objects;
create policy "avatars_insert_own" on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "avatars_update_own" on storage.objects;
create policy "avatars_update_own" on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "avatars_delete_own" on storage.objects;
create policy "avatars_delete_own" on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
