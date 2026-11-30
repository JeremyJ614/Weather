-- Admin → Globes (Fix list #43): which globe shows in each slot. Public read; map admins edit.
insert into public.app_config (key, value) values ('globe_settings', '{"v":1,"slots":{}}'::jsonb)
on conflict (key) do nothing;
create policy "globe settings are public" on public.app_config
  for select to anon, authenticated using (key = 'globe_settings');
create policy "map admins edit globe settings" on public.app_config
  for update to authenticated
  using (key = 'globe_settings' and (select public.can_admin('maps')))
  with check (key = 'globe_settings' and (select public.can_admin('maps')));
