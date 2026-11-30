-- Admin → Maps (Fix list #43, docs/13 §2.8): the app default basemap, a style per page and
-- which styles follow the theme accent. Everyone reads it (maps start from it); map admins edit.
insert into public.app_config (key, value)
values ('map_settings', '{"v":1,"default":"vip-gold","pages":{},"accent":{}}'::jsonb)
on conflict (key) do nothing;

create policy "map settings are public" on public.app_config
  for select to anon, authenticated using (key = 'map_settings');
create policy "map admins edit map settings" on public.app_config
  for update to authenticated
  using (key = 'map_settings' and (select public.can_admin('maps')))
  with check (key = 'map_settings' and (select public.can_admin('maps')));
