import type { Geometry } from "@/lib/map/geo";
import { getColors } from "@/lib/colors/server";
import { pick } from "@/lib/colors/pick";
import { PATIENT, quoted, zones } from "@/lib/warnings/layer";
import { COLOR, colorOf, isMarine, rankOf } from "@/lib/warnings/style";
import { readJson, writeJson } from "@/lib/ops/store";
import { LIMITS, limited } from "@/lib/ratelimit";
import { inFamily, isFamily, type Family } from "@/lib/people/families";
import {
  KINDS,
  countByEvent,
  addSample,
  countPeople,
  hourAgo,
  kindOf,
  type Sample,
} from "@/lib/people/count";

const HIST = "people/history.json";

/** Every zone under one of these warnings, with its outline to about a kilometer. */
async function warned(events: string[]) {
  const list = await zones(`prod_type IN (${quoted(events)})`, {
    shapes: 0.01,
    wait: PATIENT,
  });
  return list.flatMap((f, i) =>
    f.geometry
      ? [
          {
            id: String(i),
            event: String(f.properties.prod_type ?? ""),
            geometry: f.geometry as Geometry,
          },
        ]
      : [],
  );
}

/**
 * GET /api/tv/people → people inside tornado, severe thunderstorm and flash flood warnings right
 * now (W3-2), per warning, the five biggest cities inside, the change since an hour ago and the
 * polygons themselves for the map. One history sample is stored every 10 minutes at most.
 */
export async function GET(req: Request) {
  const slow = limited(req, "tv/people", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(req.url).searchParams;
  if (q.get("set") === "every") {
    const only = q.get("only");
    return every(isFamily(only) ? only : null);
  }
  try {
    const list = (await warned(KINDS.map((k) => k.event))).filter((w) =>
      kindOf(w.event),
    );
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
          "Cache-Control":
            "public, s-maxage=60, stale-while-revalidate=120, stale-if-error=900",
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

/**
 * `?set=every`: people inside any NWS warning on land (winter storm, blizzard, flood, high wind,
 * freeze and the rest, not marine ones), per warning type, for quiet severe days (owner fix
 * list, 2026-12-16).
 */
const LAND_WARNINGS = Object.keys(COLOR).filter(
  (e) => e.endsWith("Warning") && !isMarine(e),
);

async function every(only: Family | null) {
  try {
    const list = (await warned(LAND_WARNINGS)).filter(
      (w) =>
        w.event.endsWith("Warning") &&
        !isMarine(w.event) &&
        (!only || inFamily(w.event, only)),
    );
    const c = countByEvent(list, rankOf);
    const colors = await getColors();
    const col = (e: string) => pick(colors, `warn:${e}`, colorOf(e));
    return Response.json(
      {
        total: c.total,
        at: new Date().toISOString(),
        groups: c.groups.map((g) => ({ ...g, color: col(g.event) })),
        cities: c.cities.map((x) => ({ ...x, color: col(x.event) })),
        geo: {
          type: "FeatureCollection",
          features: list
            .sort((a, b) => rankOf(b.event) - rankOf(a.event))
            .map((w) => ({
              type: "Feature",
              properties: {
                event: w.event,
                people: c.people.get(w.id) ?? 0,
                fill: col(w.event),
              },
              geometry: w.geometry,
            })),
        },
      },
      {
        headers: {
          "Cache-Control":
            "public, s-maxage=120, stale-while-revalidate=300, stale-if-error=900",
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
