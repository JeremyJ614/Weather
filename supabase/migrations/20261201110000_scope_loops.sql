-- StormScope loops (Fix list #44 item 6): a time range, how many scans (1 to 24), and the area
-- drawn on the radar loop; the builder makes one 3D frame per scan inside that area.
alter table public.scope_requests
  add column if not exists until text check (until is null or until ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$'),
  add column if not exists scans int not null default 1 check (scans between 1 and 24),
  add column if not exists area jsonb,
  add column if not exists km double precision check (km is null or km between 10 and 160),
  add column if not exists frames int;
