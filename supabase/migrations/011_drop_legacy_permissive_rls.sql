-- =============================================================================
-- LINER — Migration 011: Drop Legacy Permissive RLS Policies & Scope Grants
-- =============================================================================
-- Audit finding: two legacy FOR ALL TO public policies ("follows_own_write" on
-- public.follows and "reactions_safe" on public.review_reactions) survived
-- migration 005. Because Postgres ORs permissive policies together, those
-- legacy policies could bypass private-account follow-approval, block checks,
-- and review visibility checks on insert/update.
-- =============================================================================

-- 1. Drop legacy overly-permissive ALL policies
drop policy if exists "follows_own_write" on public.follows;
drop policy if exists "reactions_safe" on public.review_reactions;

-- 2. Scope private-only table policies strictly to authenticated with initPlan
drop policy if exists "blocks_own" on public.blocks;
create policy "blocks_own" on public.blocks
  for all
  to authenticated
  using ((select auth.uid()) = blocker_id)
  with check ((select auth.uid()) = blocker_id);

drop policy if exists "muted_keywords_own" on public.muted_keywords;
create policy "muted_keywords_own" on public.muted_keywords
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "connected_music_accounts_own" on public.connected_music_accounts;
create policy "connected_music_accounts_own" on public.connected_music_accounts
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 3. Defense-in-depth: catalog_items is append-only (insert/select) from clients
revoke update, delete on public.catalog_items from authenticated;
