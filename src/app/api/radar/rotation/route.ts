import { encodePng8, readMrms } from "@/lib/radar/mrms";
import { LIMITS, limited } from "@/lib/ratelimit";

export const maxDuration = 30;

/**
 * GET /api/radar/rotation?w=60|240|1440 → { valid, bbox, png } NOAA MRMS Rotation Tracks (where
 * storms rotated in the last hour, 4 hours or day), from the newest file on AWS (every 2
 * minutes). The 0.005° grid is pooled to 0.02° by its strongest value, cropped to where there is
 * rotation, and its rows laid out for web maps (Mercator), as an 8-bit PNG in thousandths of a
 * second (0 = none). Cached 3 minutes at the edge, so it's decoded once per few minutes.
 */
const BUCKET = "https://noaa-mrms-pds.s3.amazonaws.com";
const POOL = 4;
const MIN = 4; // 0.004 s⁻¹: weaker is background shear

async function newest(
  product: string,
): Promise<{ key: string; valid: string } | null> {
  for (const back of [0, 1]) {
    const d = new Date(Date.now() - back * 864e5);
    const day = d.toISOString().slice(0, 10).replace(/-/g, "");
    const since = new Date(Date.now() - 40 * 60_000)
      .toISOString()
      .replace(/[-:]/g, "")
      .replace("T", "-")
      .slice(0, 15);
    const after = back
      ? ""
      : `&start-after=CONUS/${product}/${day}/MRMS_${product}_${since}`;
    const r = await fetch(
      `${BUCKET}/?list-type=2&prefix=CONUS/${product}/${day}/${after}`,
      {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!r.ok) continue;
    const keys = [
      ...(await r.text()).matchAll(/<Key>([^<]+\.grib2\.gz)<\/Key>/g),
    ].map((m) => m[1]);
    const key = keys[keys.length - 1];
    if (key) {
      const m = /_(\d{8})-(\d{2})(\d{2})(\d{2})\.grib2/.exec(key)!;
      const valid = `${m[1].slice(0, 4)}-${m[1].slice(4, 6)}-${m[1].slice(6, 8)}T${m[2]}:${m[3]}:${m[4]}Z`;
      return { key, valid };
    }
  }
  return null;
}

export async function GET(req: Request) {
  const slow = limited(req, "radar/rotation", LIMITS.normal);
  if (slow) return slow;
  const w = new URL(req.url).searchParams.get("w");
  const span = w === "240" || w === "1440" ? w : "60";
  const product = `RotationTrack${span}min_00.50`;
  const cache = {
    "Cache-Control": "public, s-maxage=180, stale-while-revalidate=600",
  };
  try {
    const f = await newest(product);
    if (!f) return Response.json({ empty: true, span }, { headers: cache });
    const r = await fetch(`${BUCKET}/${f.key}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw new Error(String(r.status));
    const g = readMrms(Buffer.from(await r.arrayBuffer()));
    // Pool to 0.02° by the strongest value, and find where there is rotation.
    const pw = Math.floor(g.nx / POOL);
    const ph = Math.floor(g.ny / POOL);
    const pool = new Uint8Array(pw * ph);
    let x0 = pw,
      x1 = -1,
      y0 = ph,
      y1 = -1;
    for (let y = 0; y < g.ny; y++) {
      const py = (y / POOL) | 0;
      if (py >= ph) break;
      const row = y * g.nx;
      for (let x = 0; x < g.nx; x++) {
        const v = g.v[row + x];
        if (v < MIN) continue;
        const px = (x / POOL) | 0;
        if (px >= pw) continue;
        const i = py * pw + px;
        if (v > pool[i]) pool[i] = v;
        if (px < x0) x0 = px;
        if (px > x1) x1 = px;
        if (py < y0) y0 = py;
        if (py > y1) y1 = py;
      }
    }
    if (x1 < 0)
      return Response.json(
        { empty: true, span, valid: f.valid },
        { headers: cache },
      );
    x0 = Math.max(0, x0 - 3);
    x1 = Math.min(pw - 1, x1 + 3);
    y0 = Math.max(0, y0 - 3);
    y1 = Math.min(ph - 1, y1 + 3);
    const step = g.dLat * POOL;
    const north = g.north - y0 * step;
    const south = g.north - (y1 + 1) * step;
    const west = g.west + x0 * g.dLon * POOL;
    const east = g.west + (x1 + 1) * g.dLon * POOL;
    // Rows spaced evenly in Mercator, so a map image source lines up at every latitude.
    const merc = (lat: number) =>
      Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
    const yn = merc(north);
    const ys = merc(south);
    const W = x1 - x0 + 1;
    const lonSpan = ((east - west) * Math.PI) / 180;
    const H = Math.max(1, Math.round((W * (yn - ys)) / lonSpan));
    const out = new Uint8Array(W * H);
    for (let r2 = 0; r2 < H; r2++) {
      const my = yn - ((r2 + 0.5) / H) * (yn - ys);
      const lat = (Math.atan(Math.sinh(my)) * 180) / Math.PI;
      const sy = Math.min(
        ph - 1,
        Math.max(0, Math.floor((g.north - lat) / step)),
      );
      out.set(pool.subarray(sy * pw + x0, sy * pw + x0 + W), r2 * W);
    }
    return Response.json(
      {
        span,
        valid: f.valid,
        bbox: [west, south, east, north].map((v) => Math.round(v * 1e4) / 1e4),
        png: encodePng8(out, W, H).toString("base64"),
      },
      { headers: cache },
    );
  } catch {
    return Response.json(
      { error: "MRMS isn't answering right now." },
      { status: 502 },
    );
  }
}
