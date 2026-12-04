-- F9: the hourly search copy writer (four pages a call, on Vercel where the AI keys are).
select cron.schedule(
  'seo-copy',
  '41 * * * *',
  $$
  select net.http_get(
    url := 'https://weather.sswx.space/api/cron/seo-copy',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'db_cron_secret')),
    timeout_milliseconds := 60000
  );
  $$
);
