-- Upgrade 11.1: what the phone-first admin reads. One member's story from every table that knows
-- them, the days they were here, when each member was last here, and what is waiting on the owner.
-- Each one checks who is asking; the phone calls them directly, so they cost no server time.

create or replace function public.admin_last_seen()
 RETURNS TABLE(user_id uuid, last_day date, days_30 integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.can_admin('members') then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
  select v.user_id, max(v.day), (count(distinct v.day) filter (where v.day > current_date - 30))::int
    from public.page_views v where v.user_id is not null group by v.user_id;
end;
$function$;
revoke all on function public.admin_last_seen() from public, anon;
grant execute on function public.admin_last_seen() to authenticated;

create or replace function public.admin_member_days(p_user uuid, p_days integer DEFAULT 120)
 RETURNS TABLE(day date, views integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.can_admin('members') then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
  select v.day, sum(v.views)::int from public.page_views v
   where v.user_id = p_user and v.day > current_date - least(greatest(p_days, 1), 400)
   group by v.day order by v.day;
end;
$function$;
revoke all on function public.admin_member_days(p_user uuid, p_days integer) from public, anon;
grant execute on function public.admin_member_days(p_user uuid, p_days integer) to authenticated;

create or replace function public.admin_member_timeline(p_user uuid, p_before timestamp with time zone DEFAULT now(), p_kind text DEFAULT NULL::text, p_limit integer DEFAULT 60)
 RETURNS TABLE(at timestamp with time zone, day_only boolean, kind text, what text, title text, detail text, n integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.can_admin('members') then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
  select t.* from (
    select p.created_at, false, 'account', 'joined', 'Joined', p.found_us, 1
      from public.profiles p where p.id = p_user
    union all
    select p.created_at, false, 'account', 'referred', 'Brought in ' || p.first_name || ' ' || left(p.last_name, 1) || '.', null, 1
      from public.profiles p where p.referred_by = p_user
    union all
    select (v.day + 1)::timestamp at time zone 'America/Chicago' - interval '1 second', true, 'visit', 'pages', null,
      string_agg(v.slug || ':' || v.views, ',' order by v.views desc, v.slug), sum(v.views)::int
      from public.page_views v where v.user_id = p_user group by v.day
    union all
    select m.awarded_at, false, 'badge', b.rarity, b.name, b.description, 1
      from public.member_badges m join public.badges b on b.id = m.badge_id where m.user_id = p_user
    union all
    select d.created_at, false, 'money', case when d.monthly then 'monthly' else 'gift' end, null, d.message, d.amount_cents
      from public.donations d where d.user_id = p_user
    union all
    select s.created_at, false, 'money', 'plan', s.tier, case when s.comped then 'comped' else s.status end, s.regular_cents
      from public.subscriptions s where s.user_id = p_user
    union all
    select m.created_at, false, 'message', 'in', m.subject, left(m.body, 400), case when m.read then 1 else 0 end
      from public.contact_messages m where m.user_id = p_user
    union all
    select x.created_at, false, 'message', 'notice', x.title, x.body, 1
      from public.notifications x where x.user_id = p_user
    union all
    select x.sent_at, false, 'message', 'alert', x.title, x.body, case when x.pushed then 1 else 0 end
      from public.notify_sent x where x.user_id = p_user
    union all
    select (g.earned_on + 1)::timestamp at time zone 'America/Chicago' - interval '2 seconds', true, 'game', g.source, null, null, sum(g.points)::int
      from public.game_points g where g.user_id = p_user group by g.earned_on, g.source
    union all
    select v.voted_at, false, 'game', 'poll', q.question, null, 1
      from public.poll_votes v join public.polls q on q.id = v.poll_id where v.user_id = p_user
    union all
    select c.created_at, false, 'storm', 'chase', c.title, null, round(c.miles)::int
      from public.chases c where c.user_id = p_user
    union all
    select c.created_at, false, 'storm', 'card', c.name, c.rarity, 1
      from public.storm_card_collection c where c.user_id = p_user
    union all
    select r.created_at, false, 'storm', 'scan', coalesce(r.name, r.radar), r.status, 1
      from public.scope_requests r where r.user_id = p_user
    union all
    select r.created_at, false, 'storm', 'report', r.kind, r.detail, r.rating::int
      from public.outdoor_reports r where r.user_id = p_user
    union all
    select a.at, false, 'admin', a.action, public.member_name(a.actor), a.target, 1
      from public.audit_log a
      where a.target = p_user::text or a.detail ->> 'member' = p_user::text or a.detail ->> 'to' = p_user::text
        or (jsonb_typeof(a.detail -> 'members') = 'array' and (a.detail -> 'members') ? p_user::text)
  ) as t (at, day_only, kind, what, title, detail, n)
  where t.at < p_before and (p_kind is null or t.kind = p_kind)
  order by t.at desc
  limit least(greatest(p_limit, 1), 200);
end;
$function$;
revoke all on function public.admin_member_timeline(p_user uuid, p_before timestamp with time zone, p_kind text, p_limit integer) from public, anon;
grant execute on function public.admin_member_timeline(p_user uuid, p_before timestamp with time zone, p_kind text, p_limit integer) to authenticated;

create or replace function public.admin_waiting()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.is_admin() then return '{}'::jsonb; end if;
  return jsonb_build_object(
    'inbox', case when public.can_admin('inbox') then (select count(*) from public.contact_messages where not read) else 0 end,
    'errors', case when public.can_admin('errors') then (select count(*) from public.client_errors where last_seen > now() - interval '24 hours') else 0 end,
    -- null: everything (the founder)
    'open', case when public.has_role('founder') then null
                 else (select coalesce(jsonb_agg(section), '[]'::jsonb) from public.admin_permissions where user_id = (select auth.uid())) end
  );
end;
$function$;
revoke all on function public.admin_waiting() from public, anon;
grant execute on function public.admin_waiting() to authenticated;
