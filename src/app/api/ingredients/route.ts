import { shear06, srh, stormMotion, uv } from "@/lib/sswxcon/kinematics";
import { stp, swti } from "@/lib/ingredients/calc";
import { hazardProbs, threat } from "@/lib/timing/calc";
import { LIMITS, limited } from "@/lib/ratelimit";
import { meteoFetch } from "@/lib/meteo/fetch";

const LEVELS = ["10m", "925hPa", "850hPa", "700hPa", "500hPa"] as const;
const MODELS = [
  ["gfs_seamless", "GFS"],
  ["ecmwf_ifs025", "ECMWF"],
  ["icon_seamless", "ICON"],
  ["gem_seamless", "GEM"],
] as const;

type Hourly = Record<string, (number | null)[]> & { time: string[] };

/** Open-Meteo times out now and then under load; one retry rides that out. */
async function getJson(
  url: string,
  tries = 2,
): Promise<Record<string, unknown>> {
  for (let i = 0; ; i++) {
    try {
      const r = await meteoFetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) throw new Error(String(r.status));
      return await r.json();
    } catch (e) {
      if (i + 1 >= tries) throw e;
    }
  }
}

/**
 * GET /api/ingredients?lat=&lon= → the next 72 hours of storm ingredients at
 * one place (CAPE, shear, SRH, LI, dew point, STP, SWTI), plus each major
 * model's CAPE for this hour, hazard chances per hour (Storm Timing) and each day's
 * sunrise and sunset. Open-Meteo, cached 30 minutes.
 */
export async function GET(request: Request) {
  const slow = limited(request, "ingredients", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(request.url).searchParams;
  const lat = Number(q.get("lat"));
  const lon = Number(q.get("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90)
    return Response.json(
      { error: "lat and lon are required" },
      { status: 400 },
    );
  const at = `latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}`;
  const vars = [
    "cape",
    "lifted_index",
    "dew_point_2m",
    "precipitation_probability",
    "convective_inhibition",
    "temperature_2m",
    "freezing_level_height",
    "temperature_700hPa",
    "temperature_500hPa",
    "geopotential_height_700hPa",
    "geopotential_height_500hPa",
    ...LEVELS.flatMap((l) => [`wind_speed_${l}`, `wind_direction_${l}`]),
  ];
  try {
    const [main, models] = await Promise.all([
      getJson(
        `https://api.open-meteo.com/v1/forecast?${at}&hourly=${vars.join(",")}&wind_speed_unit=ms&daily=sunrise,sunset&forecast_days=4&forecast_hours=72&timezone=auto`,
      ),
      getJson(
        `https://api.open-meteo.com/v1/forecast?${at}&hourly=cape&models=${MODELS.map((m) => m[0]).join(",")}&forecast_hours=1&timezone=auto`,
        1,
      ).catch(() => null),
    ]);
    const h = main.hourly as Hourly;
    const v = (k: string, j: number) => Number(h[k]?.[j] ?? 0) || 0;
    const hours = h.time.map((time, j) => {
      const w = (l: string): [number, number] => [
        v(`wind_speed_${l}`, j),
        v(`wind_direction_${l}`, j),
      ];
      const p = {
        w10: w("10m"),
        w925: w("925hPa"),
        w850: w("850hPa"),
        w700: w("700hPa"),
        w500: w("500hPa"),
      };
      const cape = v("cape", j);
      const li = v("lifted_index", j);
      const dew = v("dew_point_2m", j);
      const s = srh(p);
      const sh = shear06(p);
      const t = swti({ cape, srh: s, shear: sh, li, dew });
      // The winds at each height and where a storm would travel (the hodograph on the page).
      const wind5 = [p.w10, p.w925, p.w850, p.w700, p.w500].map((x) =>
        uv(...x).map(Math.round),
      );
      const move = stormMotion([
        uv(...p.w500),
        uv(...p.w850),
        uv(...p.w925),
      ]).map(Math.round);
      const n = (k: string) => h[k]?.[j] ?? null;
      const [t7, t5, z7, z5] = [
        n("temperature_700hPa"),
        n("temperature_500hPa"),
        n("geopotential_height_700hPa"),
        n("geopotential_height_500hPa"),
      ];
      const lapse =
        t7 != null && t5 != null && z7 != null && z5 != null && z5 > z7
          ? Math.round(((t7 - t5) / ((z5 - z7) / 1000)) * 10) / 10
          : null;
      const t2 = n("temperature_2m");
      const frz = n("freezing_level_height");
      const cin = n("convective_inhibition");
      return {
        time,
        cape: Math.round(cape),
        li: Math.round(li * 10) / 10,
        dew: Math.round(dew * 10) / 10,
        srh: Math.round(s),
        shear: Math.round(sh),
        stp: stp(cape, s, sh, li),
        swti: t.score,
        pop: v("precipitation_probability", j),
        tornado: t.tornado,
        hail: t.hail,
        wind: t.wind,
        winds: wind5,
        move,
        lapse,
        // Cloud base from the temperature and dew point spread (125 m per °C).
        base:
          t2 != null
            ? Math.round(Math.max(0, (t2 - dew) * 125) / 10) * 10
            : null,
        frz: frz != null ? Math.round(frz) : null,
        cin: cin != null ? Math.round(Math.abs(cin)) : null,
        prob: hazardProbs(cape, s, sh, li),
        threat: threat(t.score, cape),
      };
    });
    const mh = (models?.hourly ?? {}) as Record<string, (number | null)[]>;
    const modelCape = MODELS.map(([k, name]) => ({
      name,
      cape: mh[`cape_${k}`]?.[0] ?? null,
    })).filter(
      (m): m is { name: (typeof MODELS)[number][1]; cape: number } =>
        m.cape !== null,
    );
    const d = (main.daily ?? {}) as Record<string, string[]>;
    const sun = (d.time ?? []).map((date, i) => ({
      date,
      rise: d.sunrise?.[i] ?? "",
      set: d.sunset?.[i] ?? "",
    }));
    return Response.json(
      { tz: String(main.timezone ?? ""), hours, models: modelCape, sun },
      { headers: { "Cache-Control": "public, s-maxage=1800" } },
    );
  } catch {
    return Response.json(
      { error: "The model feed isn't answering right now." },
      { status: 502 },
    );
  }
}
