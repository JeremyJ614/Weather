import { parseBox } from "@/lib/map/seas";
import { LIMITS, limited } from "@/lib/ratelimit";

export const maxDuration = 60;

/**
 * GET /api/maps/waves?box=w,s,e,n&hours=48&t0=<ms> (Jay's Social Corner wave video): the
 * significant wave height and the direction the waves come from, on the WaveWatch III global
 * model's half-degree grid (University of Hawaii / PacIOOS, driven by NOAA's GFS winds), for up
 * to 25 evenly spaced times starting at `t0` (an hour; the current hour by default). The model's
 * files are NetCDF-ish and big, so this reads the binary subset and sends it back small: heights
 * in tenths of a meter and directions in 360/254 degrees, one byte each (255 = land, no data).
 */
const BASE =
  "https://pae-paha.pacioos.hawaii.edu/erddap/griddap/ww3_global.dods";
const HOUR = 3_600_000;

/** One array with its length in front (twice, as XDR has it), then the next one starts. */
function xdr(buf: Buffer, off: number, bytes: 4 | 8) {
  const n = buf.readUInt32BE(off);
  const start = off + 8;
  return {
    n,
    next: start + n * bytes,
    at: (i: number) =>
      bytes === 8
        ? buf.readDoubleBE(start + i * 8)
        : buf.readFloatBE(start + i * 4),
  };
}

export async function GET(req: Request) {
  const slow = limited(req, "maps/waves", LIMITS.heavy);
  if (slow) return slow;
  const q = new URL(req.url).searchParams;
  const box = parseBox(q.get("box"));
  const hours = Math.min(120, Math.max(12, Number(q.get("hours")) || 48));
  if (!box) return Response.json({ error: "Pick an area." }, { status: 400 });
  const now = Date.now();
  let t0 = Math.floor(now / HOUR) * HOUR;
  const asked = Number(q.get("t0"));
  // Only an hour near now (the model has no past before its run); anything else is the current hour.
  if (Number.isFinite(asked) && asked >= t0 - 12 * HOUR && asked <= t0 + HOUR)
    t0 = Math.floor(asked / HOUR) * HOUR;
  const stride = Math.ceil(hours / 24);
  const t1 = t0 + stride * Math.floor(hours / stride) * HOUR;
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 19) + "Z";
  const east = (x: number) => (x < 0 ? x + 360 : x);
  const [w, s, e, n] = box;
  if (east(w) >= east(e))
    return Response.json({ error: "Pick an area." }, { status: 400 });
  const cut = `%5B(${iso(t0)}):${stride}:(${iso(t1)})%5D%5B(0.0)%5D%5B(${s}):(${n})%5D%5B(${east(w)}):(${east(e)})%5D`;
  try {
    let buf: Buffer | null = null;
    for (let tries = 0; tries < 2 && !buf; tries++) {
      const r = await fetch(`${BASE}?Thgt${cut},Tdir${cut}`, {
        headers: {
          "User-Agent": "StormSync Weather (https://weather.sswx.space)",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(28_000),
      }).catch(() => null);
      if (r?.ok) buf = Buffer.from(await r.arrayBuffer());
    }
    if (!buf) throw new Error("no answer");
    const at = buf.indexOf("\nData:\n");
    if (at < 0) throw new Error("not data");
    // Height, then its axes (time, depth, latitude, longitude), then direction.
    const h = xdr(buf, at + 7, 4);
    const tm = xdr(buf, h.next, 8);
    const dp = xdr(buf, tm.next, 4);
    const la = xdr(buf, dp.next, 4);
    const lo = xdr(buf, la.next, 4);
    const d = xdr(buf, lo.next, 4);
    const nt = tm.n;
    const ny = la.n;
    const nx = lo.n;
    if (!nt || !ny || !nx || h.n !== nt * ny * nx || d.n !== h.n)
      throw new Error("odd shape");
    const hh = new Uint8Array(h.n);
    const dd = new Uint8Array(h.n);
    for (let i = 0; i < h.n; i++) {
      const v = h.at(i);
      hh[i] =
        Number.isFinite(v) && v >= 0 ? Math.min(254, Math.round(v * 10)) : 255;
      const a = d.at(i);
      dd[i] =
        Number.isFinite(a) && a >= 0
          ? Math.round(((a % 360) * 254) / 360)
          : 255;
    }
    const lon = (i: number) => {
      const x = lo.at(i);
      return x > 180 ? x - 360 : x;
    };
    return Response.json(
      {
        t: Array.from({ length: nt }, (_, i) => Math.round(tm.at(i) * 1000)),
        nx,
        ny,
        lat0: la.at(0),
        lat1: la.at(ny - 1),
        lon0: lon(0),
        lon1: lon(nx - 1),
        h: Buffer.from(hh).toString("base64"),
        d: Buffer.from(dd).toString("base64"),
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=7200",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "The wave model isn't answering right now." },
      { status: 502 },
    );
  }
}
