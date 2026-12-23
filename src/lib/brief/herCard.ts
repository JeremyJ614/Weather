import "server-only";
import { labelPct } from "@/lib/colors/spc";
import { pointIn, type Geom } from "@/lib/verify/severe";
import { snap } from "@/lib/weather/geo";
import { getWeather } from "@/lib/weather/nws";
import { weekOf, type HerCard, type Sky } from "./her";

type Feat = { properties: { LABEL?: string }; geometry: Geom };
async function outlook(
  kind: "cat" | "torn" | "hail" | "wind",
): Promise<Feat[]> {
  const r = await fetch(
    `https://www.spc.noaa.gov/products/outlook/day1otlk_${kind}.nolyr.geojson`,
    {
      next: { revalidate: 900 },
      signal: AbortSignal.timeout(10000),
    },
  ).catch(() => null);
  if (!r?.ok) return [];
  return (
    ((await r.json().catch(() => null)) as { features?: Feat[] } | null)
      ?.features ?? []
  );
}

const CAT_ORDER = ["TSTM", "MRGL", "SLGT", "ENH", "MDT", "HIGH"];
export async function spcAt(lat: number, lon: number): Promise<HerCard["spc"]> {
  const [cat, torn, hail, wind] = await Promise.all([
    outlook("cat"),
    outlook("torn"),
    outlook("hail"),
    outlook("wind"),
  ]);
  const at = (fs: Feat[]) =>
    fs
      .filter((f) => pointIn(lon, lat, f.geometry))
      .map((f) => String(f.properties.LABEL ?? "").toUpperCase());
  const pct = (fs: Feat[]) =>
    Math.max(0, ...at(fs).map((l) => labelPct(l) ?? 0));
  const sig = (fs: Feat[]) =>
    at(fs).some((l) => l === "SIGN" || l.startsWith("CIG"));
  const cats = at(cat)
    .filter((l) => CAT_ORDER.includes(l))
    .sort((a, b) => CAT_ORDER.indexOf(b) - CAT_ORDER.indexOf(a));
  return {
    cat: cats[0] ?? null,
    torn: pct(torn),
    hail: pct(hail),
    wind: pct(wind),
    sigTorn: sig(torn),
    sigHail: sig(hail),
  };
}

export async function buildHerCard(cfg: {
  name: string;
  place: string;
  lat: number;
  lon: number;
}): Promise<HerCard> {
  const [sLat, sLon] = snap(cfg.lat, cfg.lon);
  const [w, spc] = await Promise.all([
    getWeather(sLat, sLon),
    spcAt(cfg.lat, cfg.lon),
  ]);
  const tz = w.place.timeZone;
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(
    new Date(),
  );
  const week = weekOf(w.daily);
  const hrs = w.hourly.slice(0, 18);
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
  });
  const today = week[0] ?? {
    name: "Today",
    hi: null,
    lo: null,
    rain: 0,
    storm: 0,
    sky: "cloud" as Sky,
    short: "",
  };
  // Today's rain chance also counts the next hours (the morning's daytime period may already be partly gone).
  const hourRain = Math.max(0, ...hrs.slice(0, 14).map((h) => h.pop ?? 0));
  const todayStorm = Math.max(
    today.storm,
    spc.cat && spc.cat !== "TSTM" ? Math.max(today.storm, 15) : 0,
  );
  return {
    name: cfg.name,
    place: cfg.place || w.place.label,
    date,
    timeZone: tz,
    today: {
      ...today,
      name: "Today",
      hi: today.hi ?? Math.max(...hrs.map((h) => h.temp)),
      lo: today.lo ?? Math.min(...hrs.map((h) => h.temp)),
      rain: Math.max(today.rain, hourRain),
      storm: todayStorm,
    },
    hours: hrs.map((h) => ({
      t: h.temp,
      pop: h.pop ?? 0,
      label: fmt.format(new Date(h.start)).replace(" ", "").toLowerCase(),
    })),
    week,
    spc,
  };
}
