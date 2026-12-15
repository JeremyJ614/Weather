-- Chase Log speed (Session 2, W4B-17/26): a summary saved with every chase, so the list, the season
-- stats and the season map never load a full route. Computed in the browser when a chase is saved
-- (src/app/chasing-log/summary.ts); a chase saved before this migration fills its summary the first
-- time it is opened and stores it back. Retention and the 30 chase cap are unchanged; the new columns
-- add about 1 KB a chase.
alter table public.chases
  add column if not exists duration_min integer check (duration_min is null or duration_min >= 0),
  -- [west, south, east, north] in degrees
  add column if not exists bbox real[] check (bbox is null or array_length(bbox, 1) = 4),
  -- the route redrawn with at most 48 points, as an encoded polyline (precision 1e-4 degrees)
  add column if not exists sketch text check (sketch is null or char_length(sketch) <= 2000),
  -- {seen, seenEf, storms, closest}: what chaseFacts() measured against the surveyed tornadoes
  add column if not exists facts jsonb check (facts is null or octet_length(facts::text) <= 2000);

-- The list reads (user_id, day desc): already indexed by chases_user_day (20261019020000).
comment on column public.chases.sketch is 'Encoded polyline of the route, at most 48 points, for the list and the season map.';
