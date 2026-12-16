-- 009_favorite_artists.sql
-- Allows users to feature one or more favorite artists on their LINER profile.

alter table public.profiles
  add column if not exists favorite_artists jsonb not null default '[]'::jsonb;
