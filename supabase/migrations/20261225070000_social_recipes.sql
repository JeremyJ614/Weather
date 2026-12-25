-- Upgrade 12.1 (2026-12-25): the Social Corner remembers what was made, so a post is one tap to repeat.
-- A recipe is one set of settings (page, size, options, basemap, view). Favorites are starred; the rest
-- is "recent". Each admin has their own, on every device.
-- Retention: favorites stay until removed; a recent nobody repeats for 60 days goes (jobs.ts tidy).
create table if not exists public.social_recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- A short fingerprint of the settings: making the same thing again moves its row up instead of adding one.
  hash text not null check (hash ~ '^[a-z0-9]{6,20}$'),
  name text not null default '' check (char_length(name) <= 80),
  spec jsonb not null check (octet_length(spec::text) <= 3000),
  star boolean not null default false,
  sort int not null default 0,
  uses int not null default 1,
  used_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, hash)
);
create index if not exists social_recipes_used on public.social_recipes (user_id, star, used_at desc);
alter table public.social_recipes enable row level security;
create policy "own social recipes" on public.social_recipes
  for all to authenticated
  using (user_id = (select auth.uid()) and (select public.can_admin('tv')))
  with check (user_id = (select auth.uid()) and (select public.can_admin('tv')));

-- The browser asks these itself with the admin's own token (no server time); row security decides.
create or replace function public.social_recipes_mine()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'hash', r.hash, 'name', r.name, 'spec', r.spec, 'star', r.star,
    'sort', r.sort, 'uses', r.uses, 'used_at', r.used_at
  ) order by r.star desc, case when r.star then r.sort else 0 end, r.used_at desc), '[]'::jsonb)
  from (
    select * from public.social_recipes order by star desc, used_at desc limit 48
  ) r;
$$;
create or replace function public.social_recipe_used(p_hash text, p_spec jsonb, p_name text)
returns uuid language sql security invoker set search_path = '' as $$
  insert into public.social_recipes (hash, spec, name)
  values (p_hash, p_spec, left(coalesce(p_name, ''), 80))
  on conflict (user_id, hash) do update
    set uses = public.social_recipes.uses + 1, used_at = now(), spec = excluded.spec
  returning id;
$$;
create or replace function public.social_recipe_set(p_id uuid, p_star boolean default null, p_name text default null, p_sort int default null)
returns void language sql security invoker set search_path = '' as $$
  update public.social_recipes
  set star = coalesce(p_star, star), name = coalesce(left(p_name, 80), name), sort = coalesce(p_sort, sort)
  where id = p_id;
$$;
revoke all on function public.social_recipes_mine() from public, anon;
revoke all on function public.social_recipe_used(text, jsonb, text) from public, anon;
revoke all on function public.social_recipe_set(uuid, boolean, text, int) from public, anon;
grant execute on function public.social_recipes_mine() to authenticated;
grant execute on function public.social_recipe_used(text, jsonb, text) to authenticated;
grant execute on function public.social_recipe_set(uuid, boolean, text, int) to authenticated;

-- A posting pack: the same post in several shapes, made together with its words. And how often the server
-- has had to start a clip again by itself (once is free; after that it says it failed).
alter table public.social_jobs add column if not exists pack uuid;
alter table public.social_jobs add column if not exists caption text not null default '' check (char_length(caption) <= 2400);
alter table public.social_jobs add column if not exists tries smallint not null default 0;
