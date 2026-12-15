-- W3-6 Model Showdown: each day the next day's high, low and precipitation from five global
-- models for the 25 report card towns, then how far off each was from the airport station.
-- Everyone reads; the hourly verify job writes with the service key. Rows over 120 days old
-- are deleted by that job (lib/models/scorecard.ts).
-- Retention: rows over 120 days old are deleted by the hourly verify job (lib/models/scorecard.ts).
create table if not exists public.model_scores (
  day date not null,
  town text not null check (town ~ '^[A-Z]{3}$'),
  model text not null check (model in ('gfs', 'ecmwf', 'aifs', 'icon', 'gem')),
  hi smallint,
  lo smallint,
  precip real,
  hi_err smallint,
  lo_err smallint,
  precip_err real,
  scored boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (day, town, model)
);
alter table public.model_scores enable row level security;
create policy "model scores are public" on public.model_scores
  for select to anon, authenticated using (true);
