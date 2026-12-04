-- Admin → Page capture (Fix it List #44): an admin queues any page as a picture, GIF or video;
-- the capture workflow on GitHub Actions records it in a real browser and stores the file in the
-- public "captures" bucket (deleted after two days). Admins see and add only their own requests.
-- Retention: rows and their files are deleted two days after they are made (scripts/capture/run.mjs).
create table if not exists public.page_captures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  path text not null check (path ~ '^/[A-Za-z0-9/_.?=&%#:,-]*$' and char_length(path) <= 300),
  kind text not null check (kind in ('png', 'gif', 'mp4')),
  w int not null check (w between 200 and 2160),
  h int not null check (h between 200 and 3840),
  secs int not null default 6 check (secs between 1 and 30),
  status text not null default 'queued' check (status in ('queued', 'working', 'done', 'failed')),
  url text,
  error text,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists page_captures_queue on public.page_captures (status, created_at);
alter table public.page_captures enable row level security;
create policy "capture admins read their captures" on public.page_captures
  for select to authenticated
  using (user_id = (select auth.uid()) and (select public.can_admin('capture')));
create policy "capture admins queue captures" on public.page_captures
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.can_admin('capture')));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('captures', 'captures', true, 52428800, array['image/png', 'image/gif', 'video/mp4'])
on conflict (id) do nothing;
