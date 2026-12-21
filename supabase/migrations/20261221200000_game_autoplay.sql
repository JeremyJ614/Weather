-- Owner W13: test accounts that play the Forecast Game and Daily Trivia daily (code only).
-- The member list is filled in directly in the database; admins with the Leaderboard
-- permission turn it on or off in Admin -> Leaderboard.
insert into public.app_config (key, value) values ('game_autoplay', '{"on": true, "users": []}'::jsonb)
on conflict (key) do nothing;
create policy "leaderboard admins read autoplay" on public.app_config
  for select to authenticated
  using (key = 'game_autoplay' and (select public.can_admin('leaderboard')));
create policy "leaderboard admins edit autoplay" on public.app_config
  for update to authenticated
  using (key = 'game_autoplay' and (select public.can_admin('leaderboard')))
  with check (key = 'game_autoplay' and (select public.can_admin('leaderboard')));
