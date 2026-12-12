-- A5 (2026-12-12): Jay's Social Corner "make it on a server". A GIF or video queued from
-- Admin -> Social Corner is drawn on GitHub Actions (.github/workflows/social-render.yml),
-- so it finishes even when the app is closed, and waits in the private bucket social-renders for
-- two hours. Retention: the worker removes each file two hours after it is ready and marks the
-- row expired; rows older than seven days are dropped by the same job.
create table if not exists public.social_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  scene text not null check (scene ~ '^[a-z0-9-]{2,40}$'),
  label text not null default '' check (char_length(label) <= 120),
  -- The framed page exactly as the Social Corner shows it (/tv?scene=...&clean=1&fit=...).
  src text not null check (src like '/tv?%' and char_length(src) <= 700),
  fit text not null check (fit ~ '^[a-z0-9-]{2,20}$'),
  fit_w int not null check (fit_w between 200 and 4000),
  fit_h int not null check (fit_h between 200 and 4000),
  style text not null default '' check (style ~ '^[a-z0-9-]{0,30}$'),
  kind text not null check (kind in ('gif', 'video')),
  max_quality boolean not null default true,
  secs numeric not null check (secs between 2 and 120),
  brand boolean not null default true,
  status text not null default 'queued' check (status in ('queued', 'working', 'done', 'failed', 'expired')),
  progress real not null default 0 check (progress between 0 and 1),
  note text not null default '' check (char_length(note) <= 200),
  path text,
  ext text check (ext is null or ext in ('gif', 'mp4')),
  bytes bigint,
  w int,
  h int,
  error text check (error is null or char_length(error) <= 400),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  done_at timestamptz,
  expires_at timestamptz
);
create index if not exists social_jobs_queue on public.social_jobs (status, created_at);
create index if not exists social_jobs_user on public.social_jobs (user_id, created_at desc);
alter table public.social_jobs enable row level security;
-- Whoever may open the Social Corner reads the list; queuing and the worker go through the
-- server (service key) only.
drop policy if exists "admins read social jobs" on public.social_jobs;
create policy "admins read social jobs" on public.social_jobs
  for select to authenticated using ((select public.can_admin('tv')));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('social-renders', 'social-renders', false, 157286400, array['image/gif', 'video/mp4'])
on conflict (id) do nothing;

-- The map view the Social Corner had when it was queued: {center: [lon, lat], zoom, pitch, bearing}.
alter table public.social_jobs add column if not exists view jsonb check (view is null or octet_length(view::text) <= 400);
