-- F9 (Fix list #43 spec §10): search titles and descriptions written for each public page, and
-- the owner's Admin Copilot conversation.
-- Retention: one row per page, replaced when it's rewritten (every 30 days).
create table if not exists public.seo_copy (
  path text primary key check (path ~ '^/[a-z0-9/_-]{0,120}$'),
  title text not null check (char_length(title) between 5 and 70),
  description text not null check (char_length(description) between 30 and 170),
  faq jsonb not null default '[]'::jsonb,
  model text not null check (char_length(model) <= 120),
  updated_at timestamptz not null default now()
);
alter table public.seo_copy enable row level security;
create policy "seo copy is public" on public.seo_copy
  for select to anon, authenticated using (true);

-- Retention: messages over 30 days old are deleted by the storage watchdog.
create table if not exists public.copilot_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  body text not null check (char_length(body) <= 6000),
  created_at timestamptz not null default now()
);
create index if not exists copilot_messages_user on public.copilot_messages (user_id, created_at);
alter table public.copilot_messages enable row level security;
create policy "admins read their copilot messages" on public.copilot_messages
  for select to authenticated using (user_id = (select auth.uid()) and (select public.can_admin('ops')));
create policy "admins delete their copilot messages" on public.copilot_messages
  for delete to authenticated using (user_id = (select auth.uid()) and (select public.can_admin('ops')));
