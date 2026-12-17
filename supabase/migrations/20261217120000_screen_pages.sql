-- Screen pages (Admin → Screen pages): Weather Center TV screens and Social Corner videos made
-- into pages of the app. One public row; Weather Center TV admins edit it.
insert into public.app_config (key, value) values ('screen_pages', '[]'::jsonb)
on conflict (key) do nothing;

create policy "screen pages are public" on public.app_config
  for select using (key = 'screen_pages');

create policy "tv admins edit screen pages" on public.app_config
  for update using ((key = 'screen_pages') and (select can_admin('tv')))
  with check ((key = 'screen_pages') and (select can_admin('tv')));
