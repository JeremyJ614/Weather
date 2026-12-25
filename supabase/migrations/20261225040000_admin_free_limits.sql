-- Upgrade 11.2: what takes the space, for Admin → Free limits. Read only when the page opens.
create or replace function public.admin_free_limits()
returns jsonb
language plpgsql stable security definer set search_path to ''
as $function$
begin
  if not public.can_admin('storage') then raise exception 'not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'tables', (select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'bytes', t.bytes) order by t.bytes desc), '[]'::jsonb)
      from (select n.nspname || '.' || c.relname as name, pg_catalog.pg_total_relation_size(c.oid) as bytes
              from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
             where c.relkind in ('r', 'm') and n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast')
             order by 2 desc limit 8) t),
    'files', (select coalesce(jsonb_agg(jsonb_build_object('name', f.bucket_id, 'bytes', f.bytes, 'n', f.n) order by f.bytes desc), '[]'::jsonb)
      from (select o.bucket_id, sum(coalesce((o.metadata ->> 'size')::bigint, 0))::bigint as bytes, count(*)::int as n
              from storage.objects o group by o.bucket_id order by 2 desc limit 8) f),
    'people', (select count(distinct v.user_id) from public.page_views v where v.day >= date_trunc('month', now())::date),
    'maps', (select coalesce((select m.mapbox_loads from public.map_load_months m where m.month = date_trunc('month', now())::date), 0)),
    'tidy', exists (select 1 from cron.job j where j.jobname = 'cron-history-prune')
  );
end;
$function$;
revoke all on function public.admin_free_limits() from public, anon;
grant execute on function public.admin_free_limits() to authenticated;
