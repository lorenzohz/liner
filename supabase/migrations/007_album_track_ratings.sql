-- =============================================================================
-- LINER — Migration 007: Individual Album Track Ratings on Reviews
-- =============================================================================

alter table public.reviews
  add column if not exists track_ratings jsonb not null default '{}'::jsonb;

alter table public.reviews
  drop constraint if exists reviews_track_ratings_object_check;
alter table public.reviews
  add constraint reviews_track_ratings_object_check
  check (jsonb_typeof(track_ratings) = 'object');
