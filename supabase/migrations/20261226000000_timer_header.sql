-- Every timer that calls the site now names its database (free processor time, 2026-12-26).
-- next.config.ts turns away pg_net calls to /api/cron without this header, because the project from
-- before the November 2026 move still sends about 400 a day. A new timer must send it too.
select cron.alter_job(
  jobid,
  command := replace(
    command,
    'jsonb_build_object(''Authorization'',',
    'jsonb_build_object(''x-sswx-db'', ''current'', ''Authorization'','
  )
)
from cron.job
where command like '%weather.sswx.space/api/cron/%'
  and command not like '%x-sswx-db%';
