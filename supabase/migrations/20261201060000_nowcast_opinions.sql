-- Nowcast → "Why the models disagree" (Fix list #43 spec §9.3): one AI explanation per 0.25°
-- cell and model hour, shared by everyone there. Everyone reads; only the server writes.
-- Retention: rows over two days old are deleted by the storage watchdog.
create table if not exists public.nowcast_opinions (
  cell text not null check (cell ~ '^-?\d+\.\d{2},-?\d+\.\d{2}$'),
  run timestamptz not null,
  body text not null check (char_length(body) <= 2000),
  model text not null check (char_length(model) <= 120),
  created_at timestamptz not null default now(),
  primary key (cell, run)
);
alter table public.nowcast_opinions enable row level security;
create policy "nowcast opinions are public" on public.nowcast_opinions
  for select to anon, authenticated using (true);
