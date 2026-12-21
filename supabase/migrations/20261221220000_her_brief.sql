-- Owner W1: a separate Daily Brief for the owner's wife, written in Admin -> Her Daily Brief.
-- Settings (name, place, sign-off) and the saved messages live in app_config; founder only.
insert into public.app_config (key, value) values
  ('her_brief', '{"name": "", "place": "", "lat": null, "lon": null, "signoff": ""}'::jsonb),
  ('her_brief_log', '[]'::jsonb)
on conflict (key) do nothing;
create policy "founder reads her brief" on public.app_config
  for select to authenticated
  using (key in ('her_brief', 'her_brief_log') and (select public.has_role('founder')));
create policy "founder edits her brief" on public.app_config
  for update to authenticated
  using (key in ('her_brief', 'her_brief_log') and (select public.has_role('founder')))
  with check (key in ('her_brief', 'her_brief_log') and (select public.has_role('founder')));
