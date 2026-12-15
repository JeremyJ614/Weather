-- Supporter Wall (Social Corner, W3-13): a member shows their first name (or nickname) on the
-- wall only if they turn this on. Everyone else appears as initials. The profiles RLS policies
-- already limit a member to their own row, and `profiles_guard` does not lock this column.
alter table public.profiles
  add column if not exists show_on_wall boolean not null default false;
