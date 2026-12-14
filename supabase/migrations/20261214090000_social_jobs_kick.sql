-- When the server was last asked to start a queued render (A15): a job still waiting after a
-- minute is asked again, at most every 90 seconds, so a lost start never leaves it for the
-- hourly schedule (which GitHub often runs only a few times a day).
alter table public.social_jobs add column if not exists kicked_at timestamptz;
