-- The Target log is for admins (owner, 2026-12-26). The public outlook reads this table on the
-- server and leaves the log out; members no longer read the rows themselves.
drop policy if exists "members read chase days" on public.chase_days;
create policy "admins read chase days" on public.chase_days
  for select to authenticated using ((select public.is_admin()));
