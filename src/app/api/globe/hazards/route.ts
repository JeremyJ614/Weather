import { shared } from "@/lib/net/shared";

/**
 * GET /api/globe/hazards → { hazards } for the Planet Pulse globe (docs/13 §5.2): USGS M4.5+
 * earthquakes (past week), NASA EONET wildfires and sea/lake ice (open, 30 days) and GDACS floods,
 * cyclones, volcanoes and droughts. Read every 30 minutes.
 */
type H = {
  k: string;
  n: string;
  lat: number;
  lon: number;
  t?: string | number;
  mag?: number;
  lvl?: string;
  src: string;
};
const UA = { "User-Agent": "StormSync Weather (https://weather.sswx.space)" };
const j = (u: string) =>
  fetch(u, {
    headers: UA,
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  }).then((r) => (r.ok ? r.json() : Promise.reject(r.status)));
const r2 = (x: number) => Math.round(x * 100) / 100;

async function read() {
  const out: H[] = [];
  const [usgs, eonet, ...gdacs] = await Promise.allSettled([
    j(
      "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson",
    ),
    j("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30"),
    ...["TC", "FL", "VO", "DR"].map((t) =>
      j(
        `https://www.gdacs.org/gdacsapi/api/events/geteventlist/MAP?eventtype=${t}`,
      ),
    ),
  ]);
  if (usgs.status === "fulfilled")
    for (const f of usgs.value.features ?? []) {
      const [lon, lat] = f.geometry.coordinates;
      out.push({
        k: "EQ",
        n: f.properties.place,
        mag: f.properties.mag,
        t: f.properties.time,
        lat: r2(lat),
        lon: r2(lon),
        src: "USGS",
      });
    }
  if (eonet.status === "fulfilled")
    for (const e of eonet.value.events ?? []) {
      const g = e.geometry?.[e.geometry.length - 1];
      if (!g || g.type !== "Point") continue;
      const cat = e.categories?.[0]?.id;
      if (cat !== "wildfires" && cat !== "seaLakeIce") continue;
      out.push({
        k: cat === "wildfires" ? "WF" : "ICE",
        n: e.title,
        t: g.date,
        lat: r2(g.coordinates[1]),
        lon: r2(g.coordinates[0]),
        src: "NASA EONET",
      });
    }
  for (const g of gdacs)
    if (g.status === "fulfilled")
      for (const f of g.value.features ?? []) {
        const p = f.properties;
        if (f.geometry?.type !== "Point") continue;
        out.push({
          k: p.eventtype,
          n: p.name || p.eventname || p.eventtype,
          lvl: p.alertlevel,
          t: p.fromdate,
          lat: r2(f.geometry.coordinates[1]),
          lon: r2(f.geometry.coordinates[0]),
          src: "GDACS",
        });
      }
  // All of them down at once is an outage, not a quiet planet: don't keep that.
  return out.length ? out : null;
}

export async function GET() {
  const hazards = await shared("globe:hazards", 29 * 60_000, read);
  return Response.json(
    { hazards: hazards ?? [] },
    {
      headers: {
        "Cache-Control": hazards
          ? "public, s-maxage=1800, stale-while-revalidate=1800"
          : "public, s-maxage=120",
      },
    },
  );
}
