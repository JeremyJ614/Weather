-- Vercel paused the team (2026-12-03: Fluid Active CPU 142% of the free 4 h). pg_cron was waking
-- the site ~4,300 times a week; the heavy callers (HRRR engine maps, ProbSevere surge, backfills)
-- now run far less often. Alerts (notify), daily brief, SSWXCon and the daily jobs are unchanged.
select cron.alter_job((select jobid from cron.job where jobname = 'engine-maps'),       schedule := '27 * * * *');      -- was 3x/h; HRRR is hourly
select cron.alter_job((select jobid from cron.job where jobname = 'engine-surge'),      schedule := '8,38 * * * *');    -- was every 10 min
select cron.alter_job((select jobid from cron.job where jobname = 'chase-backfill'),    schedule := '15 9 * * *');      -- was every 30 min
select cron.alter_job((select jobid from cron.job where jobname = 'archive-backfill'),  schedule := '23 9 * * *');      -- was 2x/h
select cron.alter_job((select jobid from cron.job where jobname = 'weather-news-heal'), schedule := '35 */6 * * *');    -- was hourly
select cron.alter_job((select jobid from cron.job where jobname = 'engine-outdoor'),    schedule := '37 */3 * * *');    -- was hourly
select cron.alter_job((select jobid from cron.job where jobname = 'engine-verify'),     schedule := '41 */3 * * *');    -- was hourly
select cron.alter_job((select jobid from cron.job where jobname = 'seo-copy'),          schedule := '45 3 * * *');      -- was hourly
