-- Severe Weather History campaigns (Fix list #44, 3rd, item 2): the founder's own collections of
-- tornado tracks and warnings picked across any years, dates, states and filters, kept on the map
-- and shared with or without details. Founder only.
-- Retention: kept until the founder deletes them; at most 100 (each a few hundred KB at most).
create table if not exists public.history_campaigns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  tracks jsonb not null default '[]'::jsonb,
  warnings jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (jsonb_array_length(tracks) <= 2000 and jsonb_array_length(warnings) <= 2000),
  check (pg_column_size(tracks) + pg_column_size(warnings) < 4000000)
);
create index if not exists history_campaigns_updated on public.history_campaigns (updated_at desc);
alter table public.history_campaigns enable row level security;
create policy "founder reads campaigns" on public.history_campaigns
  for select to authenticated using ((select public.has_role('founder')));
create policy "founder adds campaigns" on public.history_campaigns
  for insert to authenticated with check (user_id = (select auth.uid()) and (select public.has_role('founder')));
create policy "founder edits campaigns" on public.history_campaigns
  for update to authenticated using ((select public.has_role('founder'))) with check ((select public.has_role('founder')));
create policy "founder removes campaigns" on public.history_campaigns
  for delete to authenticated using ((select public.has_role('founder')));
