-- Upgrade 11.2: a notice can be written ahead. Its created_at is the time it goes out, and members
-- don't see it before then.
create or replace function public.my_notifications()
returns table (id uuid, level text, title text, body text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select n.id, n.level, n.title, n.body, n.created_at
  from public.notifications n
  join public.profiles p on p.id = (select auth.uid())
  where (n.user_id is null or n.user_id = p.id)
    and n.created_at >= p.created_at
    and n.created_at > now() - interval '30 days'
    and n.created_at <= now()
    and not exists (select 1 from public.notification_reads r
                    where r.notification_id = n.id and r.user_id = p.id)
  order by n.created_at desc
  limit 5;
$$;
alter policy "own and broadcast notifications, or notify admins" on public.notifications
  using (((user_id is null or user_id = (select auth.uid())) and created_at <= now())
         or (select can_admin('notify')));
