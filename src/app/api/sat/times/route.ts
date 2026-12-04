import { GIBS_LAYERS, gibsTiles } from "@/lib/sat/bands";
import { STEP, expand } from "@/lib/sat/times";
import { LIMITS, limited } from "@/lib/ratelimit";

/**
 * GET /api/sat/times?l=<GIBS layer> → { times } the newest available GOES-East frames (10-minute
 * steps, oldest first, up to 12). NASA's frames run about 40 minutes behind and sometimes skip
 * one, so ask GIBS which exist instead of guessing (a guessed time 404s).
 */
/** True when a frame's tiles exist at zoom 3 and zoom 5 over the middle of the country. */
async function whole(id: string, level: number, t: string) {
  const at = (zyx: string) =>
    fetch(`${gibsTiles(id, level, t).split("/{z}")[0]}/${zyx}.png`, {
      method: "HEAD",
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    }).then(
      (r) => r.ok,
      () => true, // a slow answer is not a missing frame
    );
  const [a, b] = await Promise.all([at("3/3/1"), at("5/12/7")]);
  return a && b;
}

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
    let times = expand(domain, from, to).slice(-12);
    // NASA lists a frame before every zoom level is drawn (low zooms come last): leave out any of
    // the three newest that doesn't answer at a wide and a close zoom, so no frame has holes.
    const tail = times.slice(-3);
    const ok = await Promise.all(
      tail.map((t) => whole(layer.id, layer.level, t)),
    );
    times = [...times.slice(0, -tail.length), ...tail.filter((_, i) => ok[i])];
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
