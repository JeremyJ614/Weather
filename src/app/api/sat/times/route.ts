import { GIBS_LAYERS } from "@/lib/sat/bands";
import { STEP, expand } from "@/lib/sat/times";
import { LIMITS, limited } from "@/lib/ratelimit";

/**
 * GET /api/sat/times?l=<GIBS layer> → { times } the newest available GOES-East frames (10-minute
 * steps, oldest first, up to 12). NASA's frames run about 40 minutes behind and sometimes skip
 * one, so ask GIBS which exist instead of guessing (a guessed time 404s).
 */
export async function GET(req: Request) {
  const slow = limited(req, "sat/times", LIMITS.normal);
  if (slow) return slow;
  const id = new URL(req.url).searchParams.get("l") ?? "";
  const layer = GIBS_LAYERS.find((x) => x.id === id);
  if (!layer) return Response.json({ error: "Unknown layer" }, { status: 400 });
  const to = Math.floor(Date.now() / STEP) * STEP;
  const from = to - 6 * 3600_000;
  const iso = (t: number) => new Date(t).toISOString().replace(".000Z", "Z");
  try {
    const r = await fetch(
      `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/${layer.id}/default/GoogleMapsCompatible_Level${layer.level}/all/${iso(from)}--${iso(to)}.xml`,
      { next: { revalidate: 300 }, signal: AbortSignal.timeout(10000) },
    );
    if (!r.ok) throw new Error(String(r.status));
    const domain = /<Domain>([^<]*)<\/Domain>/.exec(await r.text())?.[1] ?? "";
    const times = expand(domain, from, to).slice(-12);
    if (!times.length) throw new Error("no frames");
    return Response.json(
      { times },
      {
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "Satellite frames are unavailable right now." },
      { status: 502 },
    );
  }
}
