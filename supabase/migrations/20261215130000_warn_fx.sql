-- Warning polygons that breathe (W6-4): the owner's site wide switches and pace, editable in
-- Admin, Map & data colors. Public to read (the map needs it), editable by color admins only.
insert into public.app_config (key, value) values
  ('warn_fx', '{"on":true,"off_pages":[],"speed":4,"strength":70,"fronts":true}'::jsonb)
on conflict (key) do nothing;

create policy "warning effects are public" on public.app_config
  for select to anon, authenticated using (key = 'warn_fx');
create policy "color admins edit warning effects" on public.app_config
  for update to authenticated
  using (key = 'warn_fx' and (select public.can_admin('colors')))
  with check (key = 'warn_fx' and (select public.can_admin('colors')));
