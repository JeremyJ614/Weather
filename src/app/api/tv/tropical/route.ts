import { getColors } from "@/lib/colors/server";
import { pick } from "@/lib/colors/pick";
import { loadBest } from "@/lib/tropical/decks";
import { getOutlook } from "@/lib/tropical/nhc";
import { BASINS, INTENSITY, tierOf } from "@/lib/tropical/style";
import { WORLD_BASINS } from "@/lib/tropical/jtwc";
import { worldStorms } from "@/lib/tropical/world";
import { LIMITS, limited } from "@/lib/ratelimit";

export type TvStorm = {
  id: string;
  name: string;
  title: string;
  src: "NHC" | "JTWC";
  basin: string;
  kt: number;
  mph: number;
  tier: string;
  color: string;
  pressure: number | null;
  lat: number;
  lon: number;
  dir: number | null;
  speedMph: number | null;
  /** [lat, lon, kt], oldest first. */
  past: [number, number, number][];
  /** [lat, lon, kt, tau], nearest first. */
  fcst: [number, number, number, number][];
};
export type TvTropical = {
  storms: TvStorm[];
  /** NHC's seven-day formation areas. */
  areas: {
    basin: string;
    two: number | null;
    seven: number | null;
    risk: string;
  }[];
  scale: {
    key: string;
    label: string;
    short: string;
    min: number;
    color: string;
  }[];
  updated: string;
};

/**
 * GET /api/tv/tropical → every hurricane, typhoon and tropical storm on Earth right now, NHC's
 * and JTWC's together, each with where it has been and where it is forecast to go. The Weather
 * Center TV's tropical screens and Jay's Social Corner read it. Cached 10 minutes.
 */
export async function GET(req: Request) {
  const slow = limited(req, "tv/tropical", LIMITS.frames);
  if (slow) return slow;
  const colors = await getColors();
  const [nhc, world] = await Promise.all([
    getOutlook(colors).catch(() => null),
    worldStorms().catch(() => null),
  ]);
  const col = (kt: number) => {
    const t = tierOf(kt);
    return pick(colors, `trop:${t.key}`, t.color);
  };
  const basinLabel = (id: string) =>
    BASINS.find((b) => b.id === id)?.name ??
    WORLD_BASINS[id as keyof typeof WORLD_BASINS] ??
    id.toUpperCase();

  const storms: TvStorm[] = [];
  for (const s of nhc?.storms ?? []) {
    const best = await loadBest(s.id.toLowerCase()).catch(() => null);
    const past = best
      ? [...best.entries()]
          .sort((a, b) => (a[0] < b[0] ? -1 : 1))
          .map(([, b]) => [b.lat, b.lon, b.kt] as [number, number, number])
          .slice(-60)
      : [];
    storms.push({
      id: s.id.toLowerCase(),
      name: s.name,
      title: s.title,
      src: "NHC",
      basin: basinLabel(s.basin),
      kt: s.kt,
      mph: s.mph,
      tier: s.tier,
      color: s.color,
      pressure: s.pressure,
      lat: s.lat,
      lon: s.lon,
      dir: s.dir,
      speedMph: s.speedMph,
      past,
      fcst: s.points
        .filter((p) => p.tau > 0)
        .map(
          (p) =>
            [p.lat, p.lon, p.kt, p.tau] as [number, number, number, number],
        ),
    });
  }
  for (const w of world ?? []) {
    storms.push({
      id: w.code,
      name: w.name,
      title: w.title,
      src: "JTWC",
      basin: basinLabel(w.basin),
      kt: w.kt,
      mph: w.mph,
      tier: tierOf(w.kt).short,
      color: col(w.kt),
      pressure: w.pressure,
      lat: w.lat,
      lon: w.lon,
      dir: w.dir,
      speedMph: w.speedMph,
      past: w.past.map((p) => [p.lat, p.lon, p.kt] as [number, number, number]),
      fcst: w.forecast
        .filter((p) => p.tau > 0)
        .map(
          (p) =>
            [p.lat, p.lon, p.kt, p.tau] as [number, number, number, number],
        ),
    });
  }
  storms.sort((a, b) => b.kt - a.kt);
  const out: TvTropical = {
    storms,
    areas: nhc?.areas ?? [],
    scale: INTENSITY.map((t) => ({ ...t, color: col(t.min) })),
    updated: new Date().toISOString(),
  };
  return Response.json(out, {
    headers: {
      "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800",
    },
  });
}
