-- Admin overview layout (Fix it List #44, item 9): the owner's order for the admin pages and their
-- own sections. Admins read it; menu admins arrange it.
insert into public.app_config (key, value)
values ('admin_layout', '{}'::jsonb)
on conflict (key) do nothing;

create policy "admins read the admin layout" on public.app_config
  for select to authenticated using (key = 'admin_layout' and (select public.is_admin()));
create policy "menu admins arrange the admin layout" on public.app_config
  for update to authenticated
  using (key = 'admin_layout' and (select public.can_admin('menus')))
  with check (key = 'admin_layout' and (select public.can_admin('menus')));
