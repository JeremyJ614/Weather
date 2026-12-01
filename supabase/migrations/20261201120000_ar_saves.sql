-- Admin → AR (Fix list #44 Weather 8): 3D radar scans the founder saves from the camera AR.
-- Nothing is saved on its own. A site save keeps the scan until it is deleted; a timed save
-- also has expires_at and is deleted after it (the capture job's five-minute check and every
-- open of Admin → AR remove expired ones, files included). A phone save never reaches here.
-- Retention: timed saves until their set time; site saves until the founder deletes them (each
-- is one scan of a few MB, shown with its size in Admin → AR).
create table if not exists public.ar_saves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  radar text check (radar ~ '^[A-Z0-9]{4}$'),
  scan_at timestamptz,
  path text not null unique check (path ~ '^[0-9a-f-]{36}\.sswx3d$'),
  bytes int not null check (bytes between 1 and 52428800),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists ar_saves_expiry on public.ar_saves (expires_at) where expires_at is not null;
alter table public.ar_saves enable row level security;
create policy "founder reads ar saves" on public.ar_saves
  for select to authenticated using ((select public.has_role('founder')));
create policy "founder adds ar saves" on public.ar_saves
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.has_role('founder')));
create policy "founder removes ar saves" on public.ar_saves
  for delete to authenticated using ((select public.has_role('founder')));

-- The files: private, 50 MB each at most.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ar-scans', 'ar-scans', false, 52428800, array['application/octet-stream'])
on conflict (id) do update set public = false, file_size_limit = 52428800,
  allowed_mime_types = array['application/octet-stream'];
create policy "founder uploads ar scans" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'ar-scans' and (select public.has_role('founder')));
create policy "founder reads ar scans" on storage.objects
  for select to authenticated
  using (bucket_id = 'ar-scans' and (select public.has_role('founder')));
create policy "founder removes ar scans" on storage.objects
  for delete to authenticated
  using (bucket_id = 'ar-scans' and (select public.has_role('founder')));
