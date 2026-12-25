-- Upgrade 11.2 (zzw7b:5): the pages the owner builds from blocks. The site cleans every block
-- before it is saved and draws it as elements, never as HTML.
-- Retention: one row per page the owner made, until the owner deletes it.
create table if not exists public.site_pages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]([a-z0-9-]{0,46}[a-z0-9])?$'),
  title text not null check (char_length(title) between 1 and 80),
  blurb text not null default '' check (char_length(blurb) <= 160),
  blocks jsonb not null default '[]'::jsonb
    check (jsonb_typeof(blocks) = 'array' and pg_column_size(blocks) < 262144),
  live boolean not null default false,
  menu boolean not null default false,
  icon text not null default 'Sparkles' check (icon ~ '^[A-Za-z0-9]{1,40}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.site_pages enable row level security;
create policy "live pages are public" on public.site_pages
  for select to anon using (live);
create policy "live pages, news admins all" on public.site_pages
  for select to authenticated using (live or (select public.can_admin('news')));
create policy "news admins make pages" on public.site_pages
  for insert to authenticated with check ((select public.can_admin('news')));
create policy "news admins edit pages" on public.site_pages
  for update to authenticated using ((select public.can_admin('news')))
  with check ((select public.can_admin('news')));
create policy "news admins remove pages" on public.site_pages
  for delete to authenticated using ((select public.can_admin('news')));
grant select on public.site_pages to anon;
grant select, insert, update, delete on public.site_pages to authenticated;

-- Which of them the menu shows (written by the page builder).
create policy "own pages are public" on public.app_config
  for select to anon, authenticated using (key = 'own_pages');
