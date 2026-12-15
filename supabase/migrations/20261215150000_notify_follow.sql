-- W5-19: "Follow me" warnings. A coarse current point (rounded to about 2 km) that the app
-- refreshes when it opens; the push worker matches it against warning polygons like a saved
-- place. Row level security on notify_prefs already limits a member to their own row.
alter table public.notify_prefs
  add column if not exists follow boolean not null default false,
  add column if not exists follow_lat double precision,
  add column if not exists follow_lon double precision,
  add column if not exists follow_at timestamptz;
