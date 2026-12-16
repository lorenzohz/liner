-- 010_pride_avatar_borders.sql
-- Extends profiles.avatar_border_id CHECK constraint with pure-SVG Pride borders.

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
    'promo-seal',
    'pride-rainbow',
    'pride-trans',
    'pride-bi',
    'pride-lesbian',
    'pride-nonbinary',
    'pride-pan'
  ));
