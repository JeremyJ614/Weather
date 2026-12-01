import { LIMITS, limited } from "@/lib/ratelimit";

/**
 * GET /api/ensemble?lat=&lon= → the GFS (control + 30) and ECMWF (control + 50) ensembles for a
 * point, 10 days, every 3 hours, from Open-Meteo's free ensemble API: temperature (°F × 10) and
 * 3-hour rain (inches × 100) as small integer arrays. Cached an hour.
 */
type Model = { ctl: number[]; mem: number[][] };
export type Ensemble = {
  tz: string;
  /** Epoch seconds of the first step; steps are `step` seconds apart. */
  start: number;
  step: number;
  temp: { gfs: Model; ecmwf: Model };
  rain: { gfs: Model; ecmwf: Model };
};

const MODELS = {
  gfs: "ncep_gefs025",
  ecmwf: "ecmwf_ifs025_ensemble",
} as const;

export async function GET(req: Request) {
  const slow = limited(req, "ensemble", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(req.url).searchParams;
  const lat = Math.round(Number(q.get("lat")) * 10) / 10;
  const lon = Math.round(Number(q.get("lon")) * 10) / 10;
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180))
    return Response.json({ error: "Pick a place" }, { status: 400 });
  try {
    const r = await fetch(
      `https://ensemble-api.open-meteo.com/v1/ensemble?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,precipitation&models=gfs025,ecmwf_ifs025&forecast_days=10&temperature_unit=fahrenheit&precipitation_unit=inch&timezone=auto`,
      { next: { revalidate: 3600 }, signal: AbortSignal.timeout(20000) },
    );
    if (!r.ok) throw new Error(String(r.status));
    const d = (await r.json()) as {
      timezone: string;
      hourly: Record<string, (number | null)[] | string[]>;
    };
    const time = d.hourly.time as string[];
    const off =
      (d as unknown as { utc_offset_seconds?: number }).utc_offset_seconds ?? 0;
    // From the current hour, every 3 hours.
    const t0 = Date.parse(`${time[0]}Z`) / 1000 - off;
    const now = Math.floor(Date.now() / 3_600_000) * 3600;
    const first = Math.max(0, Math.round((now - t0) / 3600));
    const idx: number[] = [];
    for (let i = first; i + 2 < time.length; i += 3) idx.push(i);
    const series = (key: string) =>
      d.hourly[key] as (number | null)[] | undefined;
    // Fill gaps (ECMWF steps are coarser further out) by carrying the last value.
    const fill = (a: (number | null)[]) => {
      let last: number | null = null;
      return a.map((v) => (v == null ? last : (last = v)));
    };
    const temp = (a: (number | null)[]) => {
      const f = fill(a);
      return idx.map((i) => Math.round((f[i] ?? f[first] ?? 0) * 10));
    };
    // Rain: the 3 hours ending at each step (0 where the model gives none).
    const rain = (a: (number | null)[]) =>
      idx.map((i) =>
        Math.round(((a[i] ?? 0) + (a[i + 1] ?? 0) + (a[i + 2] ?? 0)) * 100),
      );
    const model = (
      v: "temperature_2m" | "precipitation",
      m: (typeof MODELS)[keyof typeof MODELS],
      f: (a: (number | null)[]) => number[],
    ): Model => {
      const ctl = series(`${v}_${m}`);
      const mem: number[][] = [];
      for (let k = 1; k <= 50; k++) {
        const s = series(`${v}_member${String(k).padStart(2, "0")}_${m}`);
        if (s) mem.push(f(s));
      }
      return { ctl: ctl ? f(ctl) : [], mem };
    };
    const body: Ensemble = {
      tz: d.timezone,
      start: t0 + first * 3600,
      step: 10800,
      temp: {
        gfs: model("temperature_2m", MODELS.gfs, temp),
        ecmwf: model("temperature_2m", MODELS.ecmwf, temp),
      },
      rain: {
        gfs: model("precipitation", MODELS.gfs, rain),
        ecmwf: model("precipitation", MODELS.ecmwf, rain),
      },
    };
    return Response.json(body, {
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=7200",
      },
    });
  } catch {
    return Response.json(
      { error: "The ensemble forecast isn't answering right now." },
      { status: 502 },
    );
  }
}
