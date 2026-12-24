-- Upgrade 3.1 (2026-12-24): the Storm Chasing Outlook's looks at the day run on time. GitHub's
-- timer started the afternoon rescan hours late (December 22: 6:35 PM CT, after the storms), and
-- Vercel's daily one runs somewhere inside its hour. The database's own timer is exact.
-- 14:10 after SPC's 13Z outlook, 17:10 after the 1630Z one, 20:10 after the 20Z one, 22:10 for the
-- long days. The route skips a look that would come too late or a second one on a quiet day.
-- Retention: nothing new is stored; each look adds about 1 kB to that day's chase_days row.
select cron.schedule('chase-scan', '10 14,17,20,22 * * *', $$
  select net.http_get(
    url := 'https://weather.sswx.space/api/cron/chase',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'db_cron_secret')),
    timeout_milliseconds := 60000
  );
$$);
