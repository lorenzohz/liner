-- =============================================================================
-- LINER — Migration 003: Stylized Heart Likes, Audio Previews, Artist Links & CRUD
-- Run this in your Supabase SQL Editor.
-- =============================================================================

-- 1. Support 'like' reactions (retiring multi-reaction spin/crate chips)
alter table public.review_reactions
  drop constraint if exists review_reactions_reaction_key_check;

update public.review_reactions
  set reaction_key = 'like'
  where reaction_key in ('spin', 'crate')
    and not exists (
      select 1 from public.review_reactions r2
      where r2.review_id = review_reactions.review_id
        and r2.user_id = review_reactions.user_id
        and r2.reaction_key = 'like'
    );

delete from public.review_reactions
  where reaction_key not in ('like');

alter table public.review_reactions
  add constraint review_reactions_reaction_key_check
  check (reaction_key in ('like'));

-- 2. Persist 30s audio preview URLs and artist IDs on catalog_items
alter table public.catalog_items
  add column if not exists preview_url text,
  add column if not exists artist_external_id text;

-- 3. Allow users to delete their own comments (or comments on their own reviews)
drop policy if exists "comments_delete_own" on public.review_comments;
create policy "comments_delete_own" on public.review_comments
  for delete using (
    auth.uid() = user_id
    or exists (
      select 1 from public.reviews r
      where r.id = review_id and r.user_id = auth.uid()
    )
  );

-- 4. Ensure authenticated users have full CRUD grants within RLS policies
grant select, insert, update, delete on public.reviews to authenticated;
grant select, insert, update, delete on public.review_reactions to authenticated;
grant select, insert, update, delete on public.review_comments to authenticated;
grant select, insert, update, delete on public.follows to authenticated;
grant select, insert, update, delete on public.blocks to authenticated;
grant select, insert, update, delete on public.collections to authenticated;
grant select, insert, update, delete on public.collection_items to authenticated;
grant select, insert, update, delete on public.catalog_items to authenticated;
