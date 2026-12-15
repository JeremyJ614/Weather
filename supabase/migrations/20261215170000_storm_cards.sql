-- W3-3: Storm of the Day cards a member has collected. The card itself is rebuilt from SPC's
-- reports on the server; a row only remembers the day, its name and rarity for the collection.
-- Retention: kept until the person removes the card or deletes their account (cascade).
create table if not exists public.storm_card_collection (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  name text not null check (char_length(name) <= 80),
  rarity text not null check (rarity in ('Common', 'Uncommon', 'Rare', 'Epic', 'Legendary')),
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.storm_card_collection enable row level security;

create policy "Members read their own cards" on public.storm_card_collection
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Members collect their own cards" on public.storm_card_collection
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Members remove their own cards" on public.storm_card_collection
  for delete to authenticated using ((select auth.uid()) = user_id);
