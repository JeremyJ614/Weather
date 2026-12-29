-- A chase can run over several days: the first and last dates it covers. `day` stays the date
-- the chaser filed it under; chases saved before this have neither and are that one day.
alter table public.chases
  add column if not exists day_from date,
  add column if not exists day_to date check (day_to is null or day_to >= day_from);
