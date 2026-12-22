import { getColors } from "@/lib/colors/server";
import { pick } from "@/lib/colors/pick";
import { productFor, spcFeatures } from "@/lib/colors/spc-server";
import {
  KIND_TITLE,
  PROB_STEPS,
  SPC_PALETTES,
  kindFor,
  labelPct,
  levelIndex,
  probStep,
  type Hazard,
} from "@/lib/colors/spc";
import type { Geometry } from "@/lib/map/geo";
import { LIMITS, limited } from "@/lib/ratelimit";

const HAZ = new Set(["cat", "torn", "hail", "wind"]);

function round(g: Geometry): Geometry {
  const r = (c: unknown): unknown =>
    Array.isArray(c) && typeof c[0] === "number"
      ? [Math.round(c[0] * 100) / 100, Math.round(c[1] * 100) / 100]
      : Array.isArray(c)
        ? c.map(r)
        : c;
  return g.coordinates === undefined
    ? g
    : { ...g, coordinates: r(g.coordinates) };
}

/**
 * GET /api/tv/spc?day=1..8&hazard=cat|torn|hail|wind&intensity=1&prob=1 → an SPC outlook as GeoJSON
 * for the TV's 3D map (fill colors from Map & data colors), with its legend and the top level.
 */
export async function GET(req: Request) {
  const slow = limited(req, "tv/spc", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(req.url).searchParams;
  const day = Number(q.get("day") ?? 1);
  const hazard = (q.get("hazard") ?? "cat") as Hazard;
  // Days 4–8 exist only as SPC's probability (15% / 30%) outlook.
  const prob = q.get("prob") === "1" || day >= 4;
  if (!Number.isInteger(day) || day < 1 || day > 8 || !HAZ.has(hazard))
    return Response.json({ error: "Unknown outlook" }, { status: 400 });
  const hz: Hazard = day <= 2 ? hazard : "cat";
  const intense = q.get("intensity") === "1" && day <= 2 && hz !== "cat";
  try {
    const colors = await getColors();
    const feats = await spcFeatures(productFor(day, prob ? "cat" : hz));
    const kind = prob ? null : kindFor(hz, intense);
    const pal = prob
      ? PROB_STEPS.map((s) => ({
          label: s.label,
          color: pick(colors, `prob:${s.level}`, s.color),
        }))
      : SPC_PALETTES[kind!].map((l, i) => ({
          ...l,
          color: pick(colors, `spc:${kind}:${i}`, l.color),
        }));
    let top = -1;
    const out: { i: number; f: object }[] = [];
    for (const f of feats) {
      const label = String(f.properties.LABEL ?? "");
      const idx = prob
        ? (probStep(label, day >= 4) ?? 0) - 1
        : levelIndex(hz, intense, label);
      if (idx === null || idx < 0 || !f.geometry) continue;
      top = Math.max(top, idx);
      out.push({
        i: idx,
        f: {
          type: "Feature",
          properties: {
            i: idx,
            label: pal[idx]?.label ?? label,
            fill: pal[idx]?.color ?? "#888888",
            // SPC's own odds on a hazard line (5 for its "0.05"), for screens that name them.
            ...(hz !== "cat" && !prob && !intense
              ? { pct: labelPct(label) }
              : {}),
          },
          geometry: round(f.geometry),
        },
      });
    }
    out.sort((a, b) => a.i - b.i);
    const p = feats[0]?.properties as
      { VALID?: string; EXPIRE?: string } | undefined;
    return Response.json(
      {
        title: prob
          ? `Severe Probability · Day ${day}`
          : `${KIND_TITLE[kind!]} · Day ${day}`,
        valid: p?.VALID ?? null,
        expire: p?.EXPIRE ?? null,
        legend: pal,
        top,
        data: { type: "FeatureCollection", features: out.map((o) => o.f) },
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=600, stale-while-revalidate=7200",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "SPC isn't answering right now." },
      { status: 502 },
    );
  }
}
