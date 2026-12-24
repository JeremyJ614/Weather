-- New badges tell their member (upgrade 4.2): what was earned and not shown yet. Everything
-- given before this release counts as shown.
alter table public.member_badges add column if not exists seen_at timestamptz;
update public.member_badges set seen_at = now() where seen_at is null;

-- Gives the caller anything they have just earned, then returns what they have not been shown.
create or replace function public.badge_news()
returns table(
  id uuid, name text, description text, icon text, rarity text, auto_key text, scene text,
  awarded_at timestamptz, storm jsonb, held bigint, members bigint)
language plpgsql
volatile security definer
set search_path to ''
as $function$
declare
  me uuid := (select auth.uid());
begin
  if me is null then return; end if;
  perform public.award_badges(me);
  return query
    select b.id, b.name, b.description, b.icon, b.rarity, b.auto_key, b.scene,
           mb.awarded_at, mb.storm,
           (select count(*) from public.member_badges x where x.badge_id = b.id),
           (select count(*) from public.profiles)
    from public.member_badges mb
    join public.badges b on b.id = mb.badge_id
    where mb.user_id = me and mb.seen_at is null
    order by mb.awarded_at desc
    limit 6;
end;
$function$;
revoke all on function public.badge_news() from public, anon;
grant execute on function public.badge_news() to authenticated;

create or replace function public.see_badges(p_ids uuid[])
returns void
language sql
volatile security definer
set search_path to ''
as $function$
  update public.member_badges set seen_at = now()
  where user_id = (select auth.uid()) and badge_id = any(p_ids[1:40]) and seen_at is null;
$function$;
revoke all on function public.see_badges(uuid[]) from public, anon;
grant execute on function public.see_badges(uuid[]) to authenticated;
