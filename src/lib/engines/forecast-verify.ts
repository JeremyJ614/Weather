import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { VERIFY_TOWNS, type EngineId, type Town } from "./verify-towns";

/**
 * Forecast engines report card (Fix list #43 spec §11). Runs with the hourly engine check and
 * does each part once a day: saves every engine's forecast for tomorrow in 25 towns
 * (forecast_picks), and once a day has ended scores it against the airport station's measured
 * high, low, rain and average wind (IEM daily summaries) in forecast_scores. Pirate Weather joins
 * when PIRATE_WEATHER_KEY is set; Open-Meteo and the National Weather Service need no key.
 */
type Pick = {
  hi: number | null;
  lo: number | null;
  rain: boolean | null;
  wind: number | null;
};
const UA = { "User-Agent": "StormSync Weather (https://weather.sswx.space)" };
const r0 = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null;

async function json(url: string, headers: Record<string, string> = {}) {
  const r = await fetch(url, {
    headers: { ...UA, ...headers },
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  if (!r.ok) throw new Error(`${r.status} ${url.slice(0, 60)}`);
  return r.json();
}

/** Open-Meteo for the town's tomorrow; also gives the town's local date for tomorrow. */
async function openmeteo(t: Town): Promise<{ day: string; pick: Pick }> {
  const d = await json(
    `https://api.open-meteo.com/v1/forecast?latitude=${t.lat}&longitude=${t.lon}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_mean&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto&forecast_days=3`,
  );
  const i = 1;
  return {
    day: d.daily.time[i],
    pick: {
      hi: r0(d.daily.temperature_2m_max[i]),
      lo: r0(d.daily.temperature_2m_min[i]),
      rain:
        d.daily.precipitation_probability_max[i] == null
          ? null
          : d.daily.precipitation_probability_max[i] >= 50,
      wind: r0(d.daily.wind_speed_10m_mean?.[i]),
    },
  };
}

/** The NWS forecast: tomorrow's daytime high, the night before it for the low (the morning low). */
async function nws(t: Town, day: string): Promise<Pick | null> {
  const p = await json(`https://api.weather.gov/points/${t.lat},${t.lon}`);
  const f = await json(p.properties.forecast);
  type Period = {
    startTime: string;
    isDaytime: boolean;
    temperature: number;
    probabilityOfPrecipitation?: { value: number | null };
    windSpeed?: string;
  };
  const periods = f.properties.periods as Period[];
  const dayP = periods.find(
    (x) => x.isDaytime && x.startTime.slice(0, 10) === day,
  );
  const prev = new Date(`${day}T12:00:00Z`);
  prev.setUTCDate(prev.getUTCDate() - 1);
  const nightP = periods.find(
    (x) =>
      !x.isDaytime &&
      x.startTime.slice(0, 10) === prev.toISOString().slice(0, 10),
  );
  if (!dayP) return null;
  const mph = (dayP.windSpeed ?? "").match(/\d+/g)?.map(Number) ?? [];
  return {
    hi: r0(dayP.temperature),
    lo: r0(nightP?.temperature),
    rain:
      dayP.probabilityOfPrecipitation?.value == null
        ? null
        : dayP.probabilityOfPrecipitation.value >= 50,
    wind: mph.length
      ? Math.round(mph.reduce((a, b) => a + b, 0) / mph.length)
      : null,
  };
}

/** Pirate Weather's daily for the same local day. */
async function pirate(t: Town, day: string, key: string): Promise<Pick | null> {
  const d = await json(
    `https://api.pirateweather.net/forecast/${key}/${t.lat},${t.lon}?units=us&exclude=minutely,hourly,alerts,currently`,
  );
  const tz = d.timezone as string;
  const row = (d.daily?.data ?? []).find(
    (x: { time: number }) =>
      new Date(x.time * 1000).toLocaleDateString("en-CA", { timeZone: tz }) ===
      day,
  );
  if (!row) return null;
  return {
    hi: r0(row.temperatureMax ?? row.temperatureHigh),
    lo: r0(row.temperatureMin ?? row.temperatureLow),
    rain:
      typeof row.precipProbability === "number"
        ? row.precipProbability >= 0.5
        : null,
    wind: r0(row.windSpeed),
  };
}

/** Saves tomorrow's picks for every town (once a day; a town already saved is skipped). */
async function pickTomorrow() {
  const db = supabaseAdmin();
  const key = process.env.PIRATE_WEATHER_KEY;
  let saved = 0;
  // Which towns already have tomorrow (their local tomorrow, from the longitude: close enough to
  // skip the hourly re-check; the exact date comes from Open-Meteo below).
  const { data: have } = await db
    .from("forecast_picks")
    .select("day, town")
    .gte("day", new Date(Date.now() - 864e5).toISOString().slice(0, 10));
  const done = new Set((have ?? []).map((x) => `${x.day}|${x.town}`));
  const localTomorrow = (t: Town) =>
    new Date(Date.now() + (Math.round(t.lon / 15) + 24) * 3600_000)
      .toISOString()
      .slice(0, 10);
  for (const t of VERIFY_TOWNS) {
    if (done.has(`${localTomorrow(t)}|${t.id}`)) continue;
    try {
      const om = await openmeteo(t);
      const { count } = await db
        .from("forecast_picks")
        .select("town", { count: "exact", head: true })
        .eq("day", om.day)
        .eq("town", t.id);
      if ((count ?? 0) > 0) continue;
      const rows: { engine: EngineId; pick: Pick | null }[] = [
        { engine: "openmeteo", pick: om.pick },
      ];
      rows.push({
        engine: "nws",
        pick: await nws(t, om.day).catch(() => null),
      });
      if (key)
        rows.push({
          engine: "pirate",
          pick: await pirate(t, om.day, key).catch(() => null),
        });
      const ok = rows.filter((r) => r.pick && r.pick.hi != null);
      if (!ok.length) continue;
      const { error } = await db.from("forecast_picks").upsert(
        ok.map((r) => ({
          day: om.day,
          town: t.id,
          engine: r.engine,
          ...r.pick!,
        })),
      );
      if (!error) saved += ok.length;
    } catch {
      /* this town another hour */
    }
  }
  return saved;
}

/** Scores every finished day's picks that have no score yet, against the station. */
async function scoreFinished() {
  const db = supabaseAdmin();
  const today = new Date().toISOString().slice(0, 10);
  const { data: picks } = await db
    .from("forecast_picks")
    .select("day, town, engine, hi, lo, rain, wind")
    .lt("day", today)
    .gte("day", new Date(Date.now() - 10 * 864e5).toISOString().slice(0, 10));
  const { data: done } = await db
    .from("forecast_scores")
    .select("day, town, engine")
    .gte("day", new Date(Date.now() - 10 * 864e5).toISOString().slice(0, 10));
  const have = new Set(
    (done ?? []).map((x) => `${x.day}|${x.town}|${x.engine}`),
  );
  const todo = (picks ?? []).filter(
    (p) => !have.has(`${p.day}|${p.town}|${p.engine}`),
  );
  const byStation = new Map<string, typeof todo>();
  for (const p of todo)
    byStation.set(`${p.day}|${p.town}`, [
      ...(byStation.get(`${p.day}|${p.town}`) ?? []),
      p,
    ]);
  let scored = 0;
  for (const [k, rows] of byStation) {
    const [day, town] = k.split("|");
    const t = VERIFY_TOWNS.find((x) => x.id === town);
    if (!t) continue;
    try {
      const d = await json(
        `https://mesonet.agron.iastate.edu/api/1/daily.json?station=${t.id}&network=${t.st}_ASOS&date=${day}`,
      );
      const obs = d.data?.[0];
      if (!obs || obs.max_tmpf == null || obs.min_tmpf == null) continue;
      const wind =
        typeof obs.avg_sknt === "number" ? obs.avg_sknt * 1.15078 : null;
      const wet = typeof obs.precip === "number" ? obs.precip >= 0.01 : null;
      const out = rows.map((p) => ({
        day,
        town,
        engine: p.engine,
        hi_err: p.hi == null ? null : Math.round(p.hi - obs.max_tmpf),
        lo_err: p.lo == null ? null : Math.round(p.lo - obs.min_tmpf),
        rain_hit: p.rain == null || wet == null ? null : p.rain === wet,
        wind_err:
          p.wind == null || wind == null ? null : Math.round(p.wind - wind),
      }));
      const { error } = await db.from("forecast_scores").upsert(out);
      if (!error) scored += out.length;
    } catch {
      /* the station's day isn't in yet */
    }
  }
  return scored;
}

/** The hourly entry point: tomorrow's picks, finished days' scores, and old rows out. */
export async function forecastVerify() {
  const picked = await pickTomorrow();
  const scored = await scoreFinished();
  const old = new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10);
  const db = supabaseAdmin();
  await Promise.all([
    db.from("forecast_picks").delete().lt("day", old),
    db.from("forecast_scores").delete().lt("day", old),
  ]);
  return { picked, scored };
}
