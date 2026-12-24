-- Storm in Glass (upgrade 4.1): the real weather a badge was earned in, sealed once with the
-- award by the member's own device; and which globe a badge the owner makes lives in.
alter table public.member_badges add column if not exists storm jsonb;
alter table public.badges add column if not exists scene text;
update public.badges set scene = 'founders-gift' where name = 'Founders Gift' and auto_key is null and scene is null;

-- Only the member's own award, only while it is empty, only known fields inside sane limits.
create or replace function public.seal_badge(p_badge uuid, p_storm jsonb)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  me uuid := (select auth.uid());
  n numeric[];
begin
  if me is null or p_storm is null or jsonb_typeof(p_storm) <> 'object' or pg_column_size(p_storm) > 800 then
    return false;
  end if;
  n := array[
    (p_storm->>'sun')::numeric, (p_storm->'moon'->>0)::numeric, (p_storm->'moon'->>1)::numeric,
    (p_storm->'moon'->>2)::numeric, (p_storm->>'code')::numeric, (p_storm->>'temp')::numeric,
    (p_storm->>'cloud')::numeric, (p_storm->>'rain')::numeric, (p_storm->>'snow')::numeric,
    (p_storm->>'wind')::numeric, (p_storm->>'gust')::numeric, (p_storm->>'dir')::numeric];
  if array_position(n, null) is not null
     or n[1] not between -90 and 90 or n[2] not between -90 and 90 or n[3] not between 0 and 360
     or n[4] not between 0 and 1 or n[5] not between 0 and 99 or n[6] not between -100 and 150
     or n[7] not between 0 and 100 or n[8] not between 0 and 300 or n[9] not between 0 and 100
     or n[10] not between 0 and 300 or n[11] not between 0 and 350 or n[12] not between 0 and 360 then
    return false;
  end if;
  update public.member_badges mb set storm = jsonb_build_object(
    'v', 1,
    'at', to_char(mb.awarded_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'place', left(coalesce(p_storm->>'place', ''), 60),
    'sun', round(n[1], 1), 'moon', jsonb_build_array(round(n[2], 1), round(n[3]), round(n[4], 3)),
    'code', n[5]::int, 'temp', round(n[6]), 'cloud', round(n[7]), 'rain', round(n[8], 2),
    'snow', round(n[9], 2), 'wind', round(n[10]), 'gust', round(n[11]), 'dir', round(n[12]))
  where mb.user_id = me and mb.badge_id = p_badge and mb.storm is null;
  return found;
end;
$function$;
revoke all on function public.seal_badge(uuid, jsonb) from public, anon;
grant execute on function public.seal_badge(uuid, jsonb) to authenticated;
