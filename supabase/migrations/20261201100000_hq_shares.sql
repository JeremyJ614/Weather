-- High-quality shares (Fix list #43 spec §17): a print-grade picture, GIF or video of a map,
-- queued from the share sheet and made on GitHub Actions (.github/workflows/capture.yml, job hq).
-- Retention: rows and their files are removed after 24 hours by that job.
create table if not exists public.hq_shares (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  -- A guest's random id (from a signed cookie) when nobody is signed in.
  guest text check (guest is null or guest ~ '^[0-9a-f-]{36}$'),
  product text not null check (product ~ '^[a-z0-9-]{2,20}$'),
  params jsonb not null default '{}'::jsonb,
  kind text not null check (kind in ('png', 'gif', 'mp4')),
  status text not null default 'queued' check (status in ('queued', 'working', 'done', 'failed')),
  url text,
  error text,
  created_at timestamptz not null default now(),
  done_at timestamptz,
  check (user_id is not null or guest is not null)
);
create index if not exists hq_shares_queue on public.hq_shares (status, created_at);
create index if not exists hq_shares_owner on public.hq_shares (user_id, created_at);
create index if not exists hq_shares_guest on public.hq_shares (guest, created_at);
alter table public.hq_shares enable row level security;
-- Members read their own; queuing and guests go through the server (service key) only.
drop policy if exists "own hq shares" on public.hq_shares;
create policy "own hq shares" on public.hq_shares
  for select to authenticated
  using (user_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hq-shares', 'hq-shares', true, 52428800, array['image/png', 'image/gif', 'video/mp4'])
on conflict (id) do nothing;
