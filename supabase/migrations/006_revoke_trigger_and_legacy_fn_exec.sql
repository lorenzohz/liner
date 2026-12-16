-- =============================================================================
-- LINER — Migration 006: Revoke Direct RPC Execute on Trigger & Legacy Helpers
-- Trigger functions and legacy public RLS helpers do not need API role execute.
-- =============================================================================

revoke all on function public.handle_new_liner_user() from public, anon, authenticated;
revoke all on function public.is_blocked_between(uuid, uuid) from public, anon, authenticated;
revoke all on function public.is_mutual_friend(uuid, uuid) from public, anon, authenticated;
