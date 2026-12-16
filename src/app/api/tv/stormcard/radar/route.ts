import { LIMITS, limited } from "@/lib/ratelimit";

/**
 * GET /api/tv/stormcard/radar?ts=YYYYMMDDHHMM&bbox=w,s,e,n → the archived national radar mosaic
 * (Iowa Environmental Mesonet) around a storm at a moment, for the card's portrait; with
 * site=XXX, that radar's storm-relative velocity instead. Same origin,
 * so the Social Corner's video capture can draw it.
 */
export async function GET(req: Request) {
  const slow = limited(req, "tv/stormcard/radar", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(req.url).searchParams;
  const ts = q.get("ts") ?? "";
  const box = (q.get("bbox") ?? "").split(",").map(Number);
  if (
    !/^\d{12}$/.test(ts) ||
    box.length !== 4 ||
    box.some((v) => !Number.isFinite(v)) ||
    box[2] - box[0] > 8 ||
    box[3] - box[1] > 8
  )
    return new Response("Bad request", { status: 400 });
  const w = Math.min(1400, Math.max(200, Number(q.get("w")) || 720));
  const h = Math.min(1000, Math.max(200, Number(q.get("h")) || 720));
  // One radar's storm-relative velocity (IEM's RIDGE archive) when a site is named (fix list 14).
  const site = (q.get("site") ?? "").toUpperCase();
  if (site && !/^[A-Z]{3}$/.test(site))
    return new Response("Bad request", { status: 400 });
  const layer = site
    ? `layers[]=ridge&ridge_radar=${site}&ridge_product=N0S`
    : "layers[]=nexrad";
  const url = `https://mesonet.agron.iastate.edu/GIS/radmap.php?${layer}&ts=${ts}&bbox=${box.join(",")}&width=${w}&height=${h}`;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) return new Response("Radar unavailable", { status: 502 });
    return new Response(await r.arrayBuffer(), {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=86400, s-maxage=2592000, immutable",
      },
    });
  } catch {
    return new Response("Radar unavailable", { status: 502 });
  }
}
