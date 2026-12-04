-- Weather Center TV (Fix it List #44): the TV's screens, tickers, sponsors and pinned widgets.
-- Everyone reads it (the TV is open to guests); TV admins edit. Sponsor logos live in the public
-- "tv" bucket, uploaded by TV admins straight from Admin → Weather Center TV.
insert into public.app_config (key, value)
values ('tv_settings', '{"v":1}'::jsonb)
on conflict (key) do nothing;

create policy "tv settings are public" on public.app_config
  for select to anon, authenticated using (key = 'tv_settings');
create policy "tv admins edit tv settings" on public.app_config
  for update to authenticated
  using (key = 'tv_settings' and (select public.can_admin('tv')))
  with check (key = 'tv_settings' and (select public.can_admin('tv')));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tv', 'tv', true, 2097152, array['image/png', 'image/webp', 'image/jpeg'])
on conflict (id) do nothing;

create policy "tv admins add tv files" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'tv' and (select public.can_admin('tv')));
create policy "tv admins change tv files" on storage.objects
  for update to authenticated
  using (bucket_id = 'tv' and (select public.can_admin('tv')))
  with check (bucket_id = 'tv' and (select public.can_admin('tv')));
create policy "tv admins remove tv files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'tv' and (select public.can_admin('tv')));
