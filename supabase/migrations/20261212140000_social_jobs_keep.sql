-- Social Corner: a finished file can be kept for later. Kept files have no two-hour clock (their
-- expires_at is null, which the worker's expiry query never matches) and stay until the owner
-- removes them. The admin action caps them at 400 MB in all, so Supabase Free's 1 GB of file
-- storage stays safe. The column adds no policy: the table still has no write policies.
alter table public.social_jobs add column if not exists kept boolean not null default false;
create index if not exists social_jobs_kept on public.social_jobs (created_at desc) where kept;
