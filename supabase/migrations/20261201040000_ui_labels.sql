-- Admin → Subtab names (Fix it List #44, item 9): the owner's names for any page's subtabs.
-- Everyone reads them (every page shows them); menu admins edit.
insert into public.app_config (key, value)
values ('ui_labels', '{"tabs":{}}'::jsonb)
on conflict (key) do nothing;

create policy "subtab names are public" on public.app_config
  for select to anon, authenticated using (key = 'ui_labels');
create policy "menu admins edit subtab names" on public.app_config
  for update to authenticated
  using (key = 'ui_labels' and (select public.can_admin('menus')))
  with check (key = 'ui_labels' and (select public.can_admin('menus')));
