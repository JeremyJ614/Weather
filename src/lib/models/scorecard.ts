import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { VERIFY_TOWNS } from "@/lib/engines/verify-towns";
import { FIGHTERS } from "./showdown-core";

/**
 * Model scorecard for the Model Showdown (W3-6). Once a day saves each model's next day high,
 * low and precipitation in the 25 report card towns (one Open-Meteo call a town for all five
 * models), then scores finished days against the airport station (IEM daily summaries).
 */
const UA = { "User-Agent": "StormSync Weather (https://weather.sswx.space)" };
const r0 = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null;
async function json(url: string) {
  const r = await fetch(url, {
    headers: UA,
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

async function pickTomorrow() {
  const db = supabaseAdmin();
  const since = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const { data: have } = await db
    .from("model_scores")
    .select("day, town")
    .gte("day", since);
  const done = new Set((have ?? []).map((x) => `${x.day}|${x.town}`));
  const tomorrow = (lon: number) =>
    new Date(Date.now() + (Math.round(lon / 15) + 24) * 3600_000)
      .toISOString()
      .slice(0, 10);
  let saved = 0;
  for (const { id, lat, lon } of VERIFY_TOWNS) {
    if (done.has(`${tomorrow(lon)}|${id}`)) continue;
    try {
      const d = await json(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&models=${FIGHTERS.map((f) => f.id).join(",")}&temperature_unit=fahrenheit&precipitation_unit=inch&timezone=auto&forecast_days=3`,
      );
      const day = d.daily.time[1] as string;
      const rows = FIGHTERS.map((f) => ({
        day,
        town: id,
        model: f.key,
        hi: r0(d.daily[`temperature_2m_max_${f.id}`]?.[1]),
        lo: r0(d.daily[`temperature_2m_min_${f.id}`]?.[1]),
        precip:
          typeof d.daily[`precipitation_sum_${f.id}`]?.[1] === "number"
            ? +d.daily[`precipitation_sum_${f.id}`][1].toFixed(2)
            : null,
      })).filter((r) => r.hi != null);
      if (!rows.length) continue;
      const { error } = await db
        .from("model_scores")
        .upsert(rows, { onConflict: "day,town,model", ignoreDuplicates: true });
      if (!error) saved += rows.length;
    } catch {
      /* this town another hour */
    }
  }
  return saved;
}

async function scoreFinished() {
  const db = supabaseAdmin();
  const today = new Date().toISOString().slice(0, 10);
  const { data } = await db
    .from("model_scores")
    .select("day, town, model, hi, lo, precip")
    .eq("scored", false)
    .lt("day", today)
    .gte("day", new Date(Date.now() - 10 * 864e5).toISOString().slice(0, 10));
  const by = new Map<string, NonNullable<typeof data>>();
  for (const r of data ?? [])
    by.set(`${r.day}|${r.town}`, [...(by.get(`${r.day}|${r.town}`) ?? []), r]);
  let scored = 0;
  for (const [k, rows] of by) {
    const [day, town] = k.split("|");
    const t = VERIFY_TOWNS.find((x) => x.id === town);
    if (!t) continue;
    try {
      const d = await json(
        `https://mesonet.agron.iastate.edu/api/1/daily.json?station=${t.id}&network=${t.st}_ASOS&date=${day}`,
      );
      const o = d.data?.[0];
      if (!o || o.max_tmpf == null || o.min_tmpf == null) continue;
      const p = typeof o.precip === "number" ? o.precip : null;
      const out = rows.map((r) => ({
        day,
        town,
        model: r.model,
        hi: r.hi,
        lo: r.lo,
        precip: r.precip,
        hi_err: r.hi == null ? null : Math.round(r.hi - o.max_tmpf),
        lo_err: r.lo == null ? null : Math.round(r.lo - o.min_tmpf),
        precip_err:
          r.precip == null || p == null ? null : +(r.precip - p).toFixed(2),
        scored: true,
      }));
      const { error } = await db
        .from("model_scores")
        .upsert(out, { onConflict: "day,town,model" });
      if (!error) scored += out.length;
    } catch {
      /* the station's day isn't in yet */
    }
  }
  return scored;
}

export async function modelScorecardTick() {
  const saved = await pickTomorrow();
  const scored = await scoreFinished();
  await supabaseAdmin()
    .from("model_scores")
    .delete()
    .lt("day", new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10));
  return { saved, scored };
}
