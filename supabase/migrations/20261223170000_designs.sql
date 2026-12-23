-- Admin → Designs (upgrade list, 2026-12-23): which look each redesigned part of the app wears.
-- Everyone reads it; admins with the Menus & theme permission change it.
insert into public.app_config (key, value) values ('designs', '{}'::jsonb)
  on conflict (key) do nothing;
create policy "design choices are public" on public.app_config
  for select to anon, authenticated using (key = 'designs');
create policy "menu admins edit design choices" on public.app_config
  for update to authenticated
  using (key = 'designs' and (select public.can_admin('menus')))
  with check (key = 'designs' and (select public.can_admin('menus')));
