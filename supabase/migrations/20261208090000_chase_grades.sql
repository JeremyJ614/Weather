-- A4 (2026-12-08): how the Storm Chasing Outlook did. One row per chase day, written by the
-- grading job (service role) once that day's Local Storm Reports are in. Read in Admin ->
-- Outlook accuracy by whoever may open that section.
-- Retention: one row per chase day (about 365 a year, 10 kB each); removed with its chase_days row.
create table if not exists public.chase_grades (
  day date primary key references public.chase_days (day) on delete cascade,
  graded_at timestamptz not null default now(),
  -- True once the reports have had a day and a half to settle; a provisional grade is redone.
  final boolean not null default false,
  grade smallint not null check (grade between 0 and 100),
  data jsonb not null check (octet_length(data::text) <= 40000)
);
alter table public.chase_grades enable row level security;
create policy "admins read chase grades" on public.chase_grades
  for select to authenticated using ((select public.can_admin('chase-grades')));
-- No insert/update policies: only the grading job (service role) writes.

-- Daily at 17:25 UTC, after the 16:40 scan: grades yesterday, settles the day before, and
-- fills any gap (a few days a call, so a long outage heals over a few mornings).
select cron.schedule('chase-grade', '25 17 * * *', $$
  select net.http_get(
    url := 'https://weather.sswx.space/api/cron/chase-grade',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'db_cron_secret')),
    timeout_milliseconds := 60000
  );
$$);
