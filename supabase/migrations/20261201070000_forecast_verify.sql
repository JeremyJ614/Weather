-- Forecast engines report card (Fix list #43 spec §11): each day the next day's high, low, rain
-- and wind from every forecast engine for 25 towns with an airport weather station, then the
-- day after, how far off each was from what the station measured. Everyone reads; the job
-- writes with the service key.
-- Retention: rows over 120 days old are deleted by the verify job (lib/engines/forecast-verify.ts).
create table if not exists public.forecast_picks (
  day date not null,
  town text not null check (town ~ '^[A-Z]{3}$'),
  engine text not null check (engine in ('pirate', 'openmeteo', 'nws')),
  hi smallint,
  lo smallint,
  rain boolean,
  wind smallint,
  created_at timestamptz not null default now(),
  primary key (day, town, engine)
);
alter table public.forecast_picks enable row level security;
create policy "forecast picks are public" on public.forecast_picks
  for select to anon, authenticated using (true);

-- Retention: rows over 120 days old are deleted by the verify job (lib/engines/forecast-verify.ts).
create table if not exists public.forecast_scores (
  day date not null,
  town text not null check (town ~ '^[A-Z]{3}$'),
  engine text not null check (engine in ('pirate', 'openmeteo', 'nws')),
  hi_err smallint,
  lo_err smallint,
  rain_hit boolean,
  wind_err smallint,
  created_at timestamptz not null default now(),
  primary key (day, town, engine)
);
alter table public.forecast_scores enable row level security;
create policy "forecast scores are public" on public.forecast_scores
  for select to anon, authenticated using (true);
