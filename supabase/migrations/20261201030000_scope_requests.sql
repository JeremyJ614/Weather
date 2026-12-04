-- Admin → StormScope scans (Fix it List #44, item 7): an admin queues any radar's newest scan or
-- any historical scan (NEXRAD Level II on AWS, free); the StormScope workflow on GitHub Actions
-- builds the 3D volume, publishes it to the scope-live branch and, when asked, keeps it in
-- StormScope's History. "drop" takes a kept scan back out.
-- Retention: finished requests over 30 days old are deleted by the workflow (live.py).
create table if not exists public.scope_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  action text not null default 'build' check (action in ('build', 'drop')),
  radar text check (radar is null or radar ~ '^[A-Z]{4}$'),
  at text not null default 'latest' check (at = 'latest' or at ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$'),
  lat double precision check (lat is null or lat between 10 and 72),
  lon double precision check (lon is null or lon between -180 and -60),
  name text check (name is null or char_length(name) <= 80),
  keep boolean not null default false,
  volume text check (volume is null or volume ~ '^[A-Z0-9-]{4,40}$'),
  status text not null default 'queued' check (status in ('queued', 'working', 'done', 'failed')),
  error text check (error is null or char_length(error) <= 300),
  created_at timestamptz not null default now(),
  done_at timestamptz,
  check (action = 'drop' and volume is not null or action = 'build' and lat is not null and lon is not null)
);
create index if not exists scope_requests_queue on public.scope_requests (status, created_at);
alter table public.scope_requests enable row level security;
create policy "stormscope admins read scans" on public.scope_requests
  for select to authenticated using ((select public.can_admin('stormscope')));
create policy "stormscope admins queue scans" on public.scope_requests
  for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'queued' and (select public.can_admin('stormscope')));
