import { serviceLayer } from "@/lib/map/geo";
import { getColors } from "@/lib/colors/server";
import { pick } from "@/lib/colors/pick";
import { colorOf } from "@/lib/warnings/style";
import { readJson, writeJson } from "@/lib/ops/store";
import { LIMITS, limited } from "@/lib/ratelimit";
import {
  KINDS,
  addSample,
  countPeople,
  hourAgo,
  kindOf,
  type Sample,
} from "@/lib/people/count";

const WWA =
  "https://mapservices.weather.noaa.gov/eventdriven/rest/services/WWA/watch_warn_adv/MapServer/1";
const HIST = "people/history.json";

/**
 * GET /api/tv/people → people inside tornado, severe thunderstorm and flash flood warnings right
 * now (W3-2), per warning, the five biggest cities inside, the change since an hour ago and the
 * polygons themselves for the map. One history sample is stored every 10 minutes at most.
 */
export async function GET(req: Request) {
  const slow = limited(req, "tv/people", LIMITS.normal);
  if (slow) return slow;
  try {
    const where = `prod_type IN (${KINDS.map((k) => `'${k.event}'`).join(",")})`;
    const feats = await serviceLayer<{
      prod_type?: string;
      warnid?: string;
      objectid?: number;
    }>(WWA, 90, false, where, 0.01);
    const list = feats
      .filter((f) => f.geometry && kindOf(String(f.properties.prod_type ?? "")))
      .map((f, i) => ({
        id: String(f.properties.warnid ?? f.properties.objectid ?? i),
        event: String(f.properties.prod_type),
        geometry: f.geometry,
      }));
    const count = countPeople(list);
    const colors = await getColors();
    const now = Date.now();
    const sample: Sample = {
      t: now,
      total: count.total,
      tor: count.kinds.tor.people,
      svr: count.kinds.svr.people,
      ffw: count.kinds.ffw.people,
    };
    const hist = await readJson<Sample[]>(HIST, []);
    const next = addSample(hist, sample);
    if (next !== hist && next.length !== hist.length)
      await writeJson(HIST, next).catch(() => undefined);
    const pop = new Map(count.warnings.map((w) => [w.id, w.people]));
    return Response.json(
      {
        ...count,
        at: new Date(now).toISOString(),
        hourAgo: hourAgo(hist, now),
        colors: Object.fromEntries(
          KINDS.map((k) => [
            k.id,
            pick(colors, `warn:${k.event}`, colorOf(k.event)),
          ]),
        ),
        geo: {
          type: "FeatureCollection",
          features: list
            .map((w) => ({ w, k: kindOf(w.event)! }))
            .sort(
              (a, b) =>
                ["ffw", "svr", "tor"].indexOf(a.k) -
                ["ffw", "svr", "tor"].indexOf(b.k),
            )
            .map(({ w, k }) => ({
              type: "Feature",
              properties: {
                kind: k,
                people: pop.get(w.id) ?? 0,
                fill: pick(colors, `warn:${w.event}`, colorOf(w.event)),
              },
              geometry: w.geometry,
            })),
        },
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "Warnings are unavailable right now." },
      { status: 502 },
    );
  }
}
