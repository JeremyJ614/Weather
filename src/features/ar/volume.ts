import type { WholeVolume } from "@/features/replay/radar/level2/scan";
import type { Sweep } from "@/features/replay/radar/level2/sweep";

/**
 * Admin → AR (Fix list #44 Weather 8): a radar volume made into the 3D grid StormScope's
 * engine draws, here in the browser. The same grid comes from a live NEXRAD volume (read
 * straight from NOAA's archive), a StormScope History storm, or a file saved earlier.
 */

/** Each field's range; stored as one byte, 0 = nothing, 1..255 across lo..hi. */
export const RANGE = {
  reflectivity: { lo: -10, hi: 75, units: "dBZ" },
  velocity: { lo: -64, hi: 64, units: "m/s" },
  srv: { lo: -45, hi: 45, units: "m/s" },
  azshear: { lo: -0.03, hi: 0.03, units: "s-1" },
  cross_correlation_ratio: { lo: 0.2, hi: 1.05, units: "ratio" },
} as const;
export type Field = keyof typeof RANGE;

export type Couplet = {
  lat: number;
  lon: number;
  dv?: number;
  top_km: number;
  debris?: boolean;
  column: [number, number, number][];
};
export type Man = {
  shape: [number, number, number];
  dx: number;
  dz: number;
  origin: [number, number];
  name: string;
  radar?: { id: string; lat: number; lon: number };
  storm_motion?: { u: number; v: number; source?: string };
  couplet?: Couplet;
  ground?: string;
  atlas?: { cols: number; rows: number };
  frames: {
    time?: string;
    fields: Record<
      string,
      { lo: number; hi: number; units?: string; file: string }
    >;
  }[];
};
export type Built = { man: Man; data: Record<string, Uint8Array> };

const code = (v: number, lo: number, hi: number) =>
  Math.max(1, Math.min(255, 1 + Math.round(((v - lo) / (hi - lo)) * 254)));
const decode = (c: number, lo: number, hi: number) =>
  lo + ((c - 1) / 254) * (hi - lo);
const RE = 8.5e6; // 4/3 earth radius: how a radar beam bends
const KM_LAT = 110950;
const kmLon = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180);
const idle = () => new Promise((r) => setTimeout(r, 0));

type Cut = { angle: number; sw: Sweep };

/** Each moment's cuts, lowest first, one per angle (SAILS repeats the lowest). */
function cutsOf(v: WholeVolume, m: "REF" | "VEL" | "RHO"): Cut[] {
  const out: Cut[] = [];
  for (const c of v.cuts) {
    const sw = c.sweeps[m];
    if (!sw) continue;
    const same = out.find((o) => Math.abs(o.angle - c.angle) < 0.25);
    // Keep the longer reach (the surveillance cut's reflectivity) at a shared angle.
    if (same) {
      if (sw.gates > same.sw.gates) same.sw = sw;
      continue;
    }
    out.push({ angle: c.angle, sw });
  }
  return out.sort((a, b) => a.angle - b.angle);
}

function at(sw: Sweep, row: number, r: number): number | null {
  const g = Math.round((r - sw.first) / sw.spacing);
  if (g < 0 || g >= sw.gates) return null;
  const rows = sw.rows;
  const c = sw.data[(((row % rows) + rows) % rows) * sw.gates + g];
  return c < 2 ? null : (c - sw.offset) / sw.scale;
}

/** Azimuthal shear (s⁻¹) at a gate: velocity across about 1.5 km of arc, unfolded. */
function shearAt(sw: Sweep, row: number, r: number): number | null {
  const step = ((2 * Math.PI) / sw.rows) * r;
  if (step <= 0) return null;
  const k = Math.max(1, Math.min(6, Math.round(750 / step)));
  const a = at(sw, row - k, r);
  const b = at(sw, row + k, r);
  if (a == null || b == null) return null;
  const nyq = sw.nyquist ?? 30;
  let d = b - a;
  if (d > nyq) d -= 2 * nyq;
  else if (d < -nyq) d += 2 * nyq;
  return (0.5 * d) / (2 * k * step);
}

/** A moment between the cuts above and below a point (beams are about a degree wide). */
function between(
  cuts: Cut[],
  e: number,
  az: number,
  r: number,
  get: (sw: Sweep, row: number, r: number) => number | null,
): number | null {
  const n = cuts.length;
  if (!n || e < cuts[0].angle - 0.5 || e > cuts[n - 1].angle + 0.5) return null;
  let i = 0;
  while (i < n - 1 && cuts[i + 1].angle <= e) i++;
  const lo = cuts[i];
  const hi = cuts[Math.min(i + 1, n - 1)];
  const va = get(lo.sw, Math.floor(az / (360 / lo.sw.rows)), r);
  if (hi === lo || e <= lo.angle)
    return Math.abs(e - lo.angle) <= 0.5 ? va : null;
  const vb = get(hi.sw, Math.floor(az / (360 / hi.sw.rows)), r);
  const w = (e - lo.angle) / (hi.angle - lo.angle);
  if (va != null && vb != null) return va + (vb - va) * w;
  if (va != null && e - lo.angle <= 0.5) return va;
  if (vb != null && hi.angle - e <= 0.5) return vb;
  return null;
}

/**
 * Grid a whole NEXRAD volume around a point: `km` across, `n` columns each way, `nz` levels
 * to `top` metres. `motion` (m/s toward east and north) makes storm-relative velocity.
 */
export async function gridVolume(
  v: WholeVolume,
  o: {
    lat: number;
    lon: number;
    km?: number;
    n?: number;
    nz?: number;
    top?: number;
    motion: { u: number; v: number };
    name: string;
  },
  progress?: (done: number) => void,
): Promise<Built> {
  const n = o.n ?? 240;
  const nz = o.nz ?? 48;
  const dx = ((o.km ?? 120) * 1000) / n;
  const dz = (o.top ?? 16000) / nz;
  const REF = cutsOf(v, "REF");
  const VEL = cutsOf(v, "VEL");
  const RHO = cutsOf(v, "RHO");
  const N = n * n * nz;
  const data = {
    reflectivity: new Uint8Array(N),
    velocity: new Uint8Array(N),
    srv: new Uint8Array(N),
    azshear: new Uint8Array(N),
    cross_correlation_ratio: new Uint8Array(N),
  };
  const cx = (o.lon - v.lon) * kmLon(v.lat);
  const cy = (o.lat - v.lat) * KM_LAT;
  // Per column: ground distance and bearing from the radar.
  const S = new Float32Array(n * n);
  const AZ = new Float32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const rx = cx + (x + 0.5 - n / 2) * dx;
      const ry = cy + (y + 0.5 - n / 2) * dx;
      S[y * n + x] = Math.hypot(rx, ry);
      AZ[y * n + x] = ((Math.atan2(rx, ry) * 180) / Math.PI + 360) % 360;
    }
  const R = RANGE;
  for (let z = 0; z < nz; z++) {
    const h = (z + 0.5) * dz;
    for (let j = 0; j < n * n; j++) {
      const s = S[j];
      const az = AZ[j];
      const up = h - (s * s) / (2 * RE);
      const e = (Math.atan2(up, s) * 180) / Math.PI;
      const r = Math.hypot(s, up);
      const k = z * n * n + j;
      const dbz = between(REF, e, az, r, at);
      if (dbz == null || dbz < -10) continue;
      data.reflectivity[k] = code(dbz, R.reflectivity.lo, R.reflectivity.hi);
      const cc = between(RHO, e, az, r, at);
      if (cc != null)
        data.cross_correlation_ratio[k] = code(
          cc,
          R.cross_correlation_ratio.lo,
          R.cross_correlation_ratio.hi,
        );
      // Velocity only inside echoes (clear air is noise in 3D).
      if (dbz < 5) continue;
      const vel = between(VEL, e, az, r, at);
      if (vel == null) continue;
      data.velocity[k] = code(vel, R.velocity.lo, R.velocity.hi);
      const a = (az * Math.PI) / 180;
      const toward =
        (o.motion.u * Math.sin(a) + o.motion.v * Math.cos(a)) *
        Math.cos((e * Math.PI) / 180);
      data.srv[k] = code(vel - toward, R.srv.lo, R.srv.hi);
      const sh = between(VEL, e, az, r, shearAt);
      if (sh != null) data.azshear[k] = code(sh, R.azshear.lo, R.azshear.hi);
    }
    progress?.((z + 1) / nz);
    await idle();
  }
  const man: Man = {
    shape: [nz, n, n],
    dx,
    dz,
    origin: [o.lat, o.lon],
    name: o.name,
    radar: { id: v.site, lat: v.lat, lon: v.lon },
    storm_motion: { ...o.motion, source: "storm tracks" },
    ground: "plain",
    frames: [
      {
        time: new Date(v.volume.time * 1000).toISOString(),
        fields: fieldsOf(Object.keys(data) as Field[]),
      },
    ],
  };
  const cp = couplet(man, data.azshear, data.reflectivity);
  if (cp) man.couplet = cp;
  return { man, data };
}

function fieldsOf(fs: Field[]) {
  return Object.fromEntries(
    fs.map((f) => [f, { ...RANGE[f], file: f }]),
  ) as Man["frames"][0]["fields"];
}

/** The strongest low-level rotation, and its column upward, for the tornado marker. */
export function couplet(
  man: Man,
  sh: Uint8Array,
  refl: Uint8Array,
): Couplet | undefined {
  const [nz, ny, nx] = man.shape;
  const { lo, hi } = RANGE.azshear;
  const val = (x: number, y: number, z: number) => {
    const c = sh[(z * ny + y) * nx + x];
    return c ? decode(c, lo, hi) : 0;
  };
  const low = Math.max(1, Math.floor(3000 / man.dz));
  // Only inside a real storm (30 dBZ or more), and not in the radar's own ground clutter.
  const storm = code(30, RANGE.reflectivity.lo, RANGE.reflectivity.hi);
  const site = man.radar;
  const clutter = (x: number, y: number) =>
    !!site &&
    Math.hypot(
      man.origin[1] -
        site.lon +
        ((x + 0.5 - nx / 2) * man.dx) / kmLon(man.origin[0]),
      (man.origin[0] - site.lat + ((y + 0.5 - ny / 2) * man.dx) / KM_LAT) * 1.2,
    ) < 0.06;
  let best = 0.008;
  let bx = -1;
  let by = -1;
  for (let z = 0; z < Math.min(nz, low); z++)
    for (let y = 2; y < ny - 2; y++)
      for (let x = 2; x < nx - 2; x++) {
        const v = val(x, y, z);
        if (
          v > best &&
          refl[(z * ny + y) * nx + x] >= storm &&
          !clutter(x, y)
        ) {
          best = v;
          bx = x;
          by = y;
        }
      }
  if (bx < 0) return;
  const ll = (x: number, y: number): [number, number] => [
    man.origin[0] + ((y + 0.5 - ny / 2) * man.dx) / KM_LAT,
    man.origin[1] + ((x + 0.5 - nx / 2) * man.dx) / kmLon(man.origin[0]),
  ];
  // Follow the rotation upward a little at a time: at most about 600 m sideways per level, and never
  // further from its base than its height (real columns tilt; noise wanders).
  const reach = Math.max(1, Math.round(1000 / man.dx));
  const column: [number, number, number][] = [];
  let x0 = bx;
  let y0 = by;
  for (let z = 0; z < nz; z++) {
    let m = 0;
    let mx = x0;
    let my = y0;
    for (
      let y = Math.max(0, y0 - reach);
      y <= Math.min(ny - 1, y0 + reach);
      y++
    )
      for (
        let x = Math.max(0, x0 - reach);
        x <= Math.min(nx - 1, x0 + reach);
        x++
      ) {
        const v = val(x, y, z);
        if (v > m) {
          m = v;
          mx = x;
          my = y;
        }
      }
    const h = (z + 0.5) * man.dz;
    if (
      m < 0.004 ||
      Math.hypot(mx - bx, my - by) * man.dx > Math.max(4000, h * 1.2)
    ) {
      if (column.length) break;
      continue;
    }
    x0 = mx;
    y0 = my;
    column.push([...ll(mx, my), h / 1000]);
  }
  // A light smoothing so the marker reads as one column.
  for (let i = 1; i < column.length - 1; i++)
    for (const k of [0, 1] as const)
      column[i][k] =
        (column[i - 1][k] + column[i][k] * 2 + column[i + 1][k]) / 4;
  if (!column.length) return;
  const [lat, lon] = ll(bx, by);
  return {
    lat,
    lon,
    top_km: column[column.length - 1][2],
    column,
  };
}

/** A StormScope History storm, read into memory, with ground-relative velocity worked back in. */
export async function loadEvent(base: string): Promise<Built> {
  const man = (await (await fetch(`${base}manifest.json`)).json()) as Man;
  const [nz, ny, nx] = man.shape;
  const cols = man.atlas?.cols ?? 8;
  const data: Record<string, Uint8Array> = {};
  const frame = man.frames[0];
  for (const [f, d] of Object.entries(frame.fields)) {
    const bm = await createImageBitmap(
      await (await fetch(base + d.file)).blob(),
      { colorSpaceConversion: "none", premultiplyAlpha: "none" },
    );
    const c = document.createElement("canvas");
    c.width = bm.width;
    c.height = bm.height;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(bm, 0, 0);
    bm.close();
    const px = g.getImageData(0, 0, c.width, c.height).data;
    const out = new Uint8Array(nx * ny * nz);
    for (let z = 0; z < nz; z++) {
      const ox = (z % cols) * nx;
      const oy = Math.floor(z / cols) * ny;
      for (let y = 0; y < ny; y++) {
        const row = ((oy + y) * c.width + ox) * 4;
        const o = (z * ny + y) * nx;
        for (let x = 0; x < nx; x++) out[o + x] = px[row + x * 4];
      }
    }
    data[f] = out;
  }
  // Velocity = storm-relative velocity + the storm's motion along each beam.
  const srv = data.srv;
  const refl = data.reflectivity;
  const sm = man.storm_motion;
  if (srv && refl && sm && man.radar) {
    const s = frame.fields.srv;
    const r = frame.fields.reflectivity;
    // Velocity only inside echoes: the builder fills empty space with 0 m/s storm-relative.
    const echo = code(10, r.lo, r.hi);
    const vel = new Uint8Array(srv.length);
    const cx = (man.origin[1] - man.radar.lon) * kmLon(man.radar.lat);
    const cy = (man.origin[0] - man.radar.lat) * KM_LAT;
    const { lo, hi } = RANGE.velocity;
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const a = Math.atan2(
          cx + (x + 0.5 - nx / 2) * man.dx,
          cy + (y + 0.5 - ny / 2) * man.dx,
        );
        const along = sm.u * Math.sin(a) + sm.v * Math.cos(a);
        for (let z = 0; z < nz; z++) {
          const k = (z * ny + y) * nx + x;
          const c = srv[k];
          if (c && refl[k] >= echo)
            vel[k] = code(decode(c, s.lo, s.hi) + along, lo, hi);
        }
      }
    data.velocity = vel;
  }
  const fields = Object.fromEntries(
    Object.entries(frame.fields).map(([f, d]) => [f, { ...d, file: f }]),
  );
  if (data.velocity) fields.velocity = { ...RANGE.velocity, file: "velocity" };
  return {
    man: { ...man, atlas: undefined, frames: [{ time: frame.time, fields }] },
    data,
  };
}

/* ---------- One file: the phone save, and what a site save uploads. */

const MAGIC = "SSWX3D1\n";

/** The volume as one gzipped file (.sswx3d). */
export async function pack(b: Built): Promise<Blob> {
  const names = Object.keys(b.data);
  const head = new TextEncoder().encode(
    JSON.stringify({
      man: b.man,
      fields: names.map((k) => [k, b.data[k].length]),
    }),
  );
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, head.length, true);
  const raw = new Blob([
    new TextEncoder().encode(MAGIC),
    len,
    head,
    ...names.map((k) => b.data[k] as BlobPart),
  ]);
  const gz = raw
    .stream()
    .pipeThrough(
      new CompressionStream("gzip") as unknown as ReadableWritablePair<
        Uint8Array,
        Uint8Array
      >,
    );
  return new Blob([await new Response(gz).arrayBuffer()], {
    type: "application/octet-stream",
  });
}

/** A .sswx3d file back into a volume. */
export async function unpack(file: Blob): Promise<Built> {
  const plain = file
    .stream()
    .pipeThrough(
      new DecompressionStream("gzip") as unknown as ReadableWritablePair<
        Uint8Array,
        Uint8Array
      >,
    );
  const buf = new Uint8Array(await new Response(plain).arrayBuffer());
  if (new TextDecoder().decode(buf.subarray(0, 8)) !== MAGIC)
    throw new Error("That isn't an SSWX 3D scan file.");
  const hl = new DataView(buf.buffer, buf.byteOffset + 8, 4).getUint32(0, true);
  const head = JSON.parse(
    new TextDecoder().decode(buf.subarray(12, 12 + hl)),
  ) as {
    man: Man;
    fields: [string, number][];
  };
  let o = 12 + hl;
  const data: Record<string, Uint8Array> = {};
  for (const [k, n] of head.fields) {
    data[k] = buf.slice(o, o + n);
    o += n;
  }
  return { man: head.man, data };
}
