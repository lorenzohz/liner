-- =============================================================================
-- LINER — Migration 002: Explicit Schema Grants & Auth Profile Auto-Creation
-- Run this in Supabase SQL Editor if you saw 42501 permission denied on tables.
-- =============================================================================

grant usage on schema public to anon, authenticated;

-- Authenticated users can read/write within RLS policies
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on public.catalog_community_stats to anon, authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Public read access (still gated by RLS policies) for browsing public catalog/profiles
grant select on public.profiles to anon;
grant select on public.catalog_items to anon;
grant select on public.reviews to anon;
grant select on public.review_reactions to anon;
grant select on public.collections to anon;
grant select on public.collection_items to anon;

-- Allow executing RLS helper functions safely
grant execute on function public.is_blocked_between(uuid, uuid) to anon, authenticated;
grant execute on function public.is_mutual_friend(uuid, uuid) to anon, authenticated;

-- Automatically create a profile row whenever a new user signs up via Supabase Auth
create or replace function public.handle_new_liner_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_handle text;
  final_handle text;
begin
  base_handle := lower(regexp_replace(
    coalesce(new.raw_user_meta_data ->> 'handle', split_part(new.email, '@', 1), 'liner'),
    '[^a-z0-9._-]',
    '',
    'g'
  ));
  if char_length(base_handle) < 2 then
    base_handle := 'liner';
  end if;
  final_handle := left(base_handle, 18);

  -- Append short suffix if handle already exists
  if exists (select 1 from public.profiles where handle = final_handle) then
    final_handle := left(base_handle, 14) || '_' || substr(new.id::text, 1, 4);
  end if;

  insert into public.profiles (id, handle, display_name)
  values (
    new.id,
    final_handle,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), final_handle)
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_liner on auth.users;
create trigger on_auth_user_created_liner
  after insert on auth.users
  for each row execute function public.handle_new_liner_user();
