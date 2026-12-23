/**
 * NEXRAD Level III super-resolution scans, for the chase videos (W15).
 *
 * NOAA's radars publish their lowest scan as a small file of its own every minute or three:
 * reflectivity (product 153, about 150 KB) and dealiased velocity (154, about 100 KB) at a
 * quarter of a kilometer and half a degree. Unidata keeps every one in a public bucket that
 * answers any browser, so a whole chase day reads straight from the archive with nothing going
 * through our own servers. The older one degree products (94 and 99) share the same layout.
 */
export const L3_BUCKET = "https://unidata-nexrad-level3.s3.amazonaws.com";

export type L3Kind = "ref" | "vel" | "top";
/** Products tried in order: super resolution first, then the older one degree ones. */
export const L3_PRODUCTS: Record<L3Kind, string[]> = {
  ref: ["N0B", "N0Q"],
  vel: ["N0G", "N0U"],
  // Enhanced echo tops: how high the storms reach, once a volume (product 135, about 20 KB).
  top: ["EET"],
};

export type L3Scan = {
  /** Three letter site, without its K. */
  site: string;
  kind: L3Kind;
  lat: number;
  lon: number;
  /** Epoch seconds the scan was made. */
  time: number;
  /** Meters from the antenna to the first gate, and from gate to gate. */
  first: number;
  spacing: number;
  gates: number;
  rows: number;
  /** value = lo + (code - 2) * step (dBZ; m/s, negative is toward the radar; thousands of feet). */
  lo: number;
  step: number;
  /** One byte a gate, row after row from north clockwise. 0 nothing measured, 1 range folded. */
  data: Uint8Array;
};

const pad = (n: number) => String(n).padStart(2, "0");

/** The listing prefix of one site's product for one UTC hour. */
export function hourPrefix(site: string, product: string, epoch: number) {
  const d = new Date(epoch * 1000);
  return `${site}_${product}_${d.getUTCFullYear()}_${pad(d.getUTCMonth() + 1)}_${pad(d.getUTCDate())}_${pad(d.getUTCHours())}_`;
}

export type L3Ref = { key: string; time: number };

/** `LOT_N0B_2026_07_27_17_50_48` -> when it was made; anything else -> null. */
export function refOf(key: string): L3Ref | null {
  const m =
    /^[A-Z0-9]{3}_[A-Z0-9]{3}_(\d{4})_(\d\d)_(\d\d)_(\d\d)_(\d\d)_(\d\d)$/.exec(
      key,
    );
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m.map(Number);
  return { key, time: Date.UTC(y, mo - 1, d, h, mi, s) / 1000 };
}

export const keysOf = (xml: string): L3Ref[] =>
  [...xml.matchAll(/<Key>([^<]+)<\/Key>/g)]
    .map((m) => refOf(m[1]))
    .filter((x): x is L3Ref => !!x)
    .sort((a, b) => a.time - b.time);

/** Meters a gate for the products this reads (the files carry it nowhere). */
const SPACING: Record<number, number> = {
  153: 250,
  154: 250,
  94: 1000,
  99: 250,
  135: 1000,
};
const KIND: Record<number, L3Kind> = {
  153: "ref",
  94: "ref",
  154: "vel",
  99: "vel",
  135: "top",
};

/**
 * Reads one file. `unzip` undoes bzip2 (the worker's own, so this stays free of it). `reach`
 * (meters) drops the gates beyond it, and `thin` keeps the strongest of every so many gates,
 * for phones short of memory.
 */
export function readLevel3(
  file: Uint8Array,
  site: string,
  unzip: (b: Uint8Array) => Uint8Array,
  o: { reach?: number; thin?: number } = {},
): L3Scan {
  const at = headerAt(file);
  const v = new DataView(file.buffer, file.byteOffset + at, file.length - at);
  const code = v.getInt16(0);
  const kind = KIND[code];
  if (!kind) throw new Error(`Radar product ${code} is not one this reads.`);
  // Halfwords are counted from one at the message header, as NOAA's own document does.
  const hw = (n: number) => v.getInt16((n - 1) * 2);
  const lat = v.getInt32(20) / 1000;
  const lon = v.getInt32(24) / 1000;
  const day = v.getUint16(40);
  const sec = v.getUint32(42);
  // Heights carry a mask and an offset there instead: whole thousands of feet from code 2 up.
  const lo = kind === "top" ? 0 : hw(31) / 10;
  const step = kind === "top" ? 1 : hw(32) / 10;
  const sym = v.getUint32(108) * 2;
  let body = file.subarray(at + sym);
  if (body[0] === 0x42 && body[1] === 0x5a && body[2] === 0x68)
    body = unzip(body);
  const b = new DataView(body.buffer, body.byteOffset, body.length);
  if (b.getUint16(16) !== 16) throw new Error("Not a radial scan.");
  const bins = b.getUint16(20);
  const radials = b.getUint16(28);
  const spacing = SPACING[code];
  const thin = Math.max(1, Math.round(o.thin ?? 1));
  const keep = Math.min(bins, Math.ceil((o.reach ?? Infinity) / spacing));
  const gates = Math.floor(keep / thin);
  const rows = radials > 400 ? 720 : 360;
  const data = new Uint8Array(gates * rows);
  let p = 30;
  for (let r = 0; r < radials; r++) {
    const n = b.getUint16(p);
    const az = b.getInt16(p + 2) / 10 + b.getInt16(p + 4) / 20;
    p += 6;
    const row = Math.floor((((az % 360) + 360) % 360) / (360 / rows)) % rows;
    const m = Math.min(n, gates * thin);
    const out = row * gates;
    if (thin === 1) data.set(body.subarray(p, p + m), out);
    else
      for (let g = 0; g < m; g += thin) {
        // The strongest gate of the few, so a thinned hook or couplet keeps its edge.
        let best = 0;
        let far = -1;
        for (let k = 0; k < thin; k++) {
          const c = body[p + g + k];
          if (c < 2) continue;
          const s = kind === "ref" ? c : Math.abs(c - 129);
          if (s > far) {
            far = s;
            best = c;
          }
        }
        data[out + g / thin] = best;
      }
    p += n;
  }
  // The top bit says the echo went on above the highest scan: the height itself is under it.
  if (kind === "top") for (let i = 0; i < data.length; i++) data[i] &= 127;
  return {
    site,
    kind,
    lat,
    lon,
    time: (day - 1) * 86400 + sec,
    first: spacing / 2,
    spacing: spacing * thin,
    gates,
    rows,
    lo,
    step,
    data,
  };
}

/** Where the message starts: some files carry a text heading first, some do not. */
function headerAt(f: Uint8Array) {
  for (let i = 0; i < Math.min(120, f.length - 40); i++) {
    const code = (f[i] << 8) | f[i + 1];
    // Block divider right after the 18 byte header, and a product this reads.
    if (KIND[code] && f[i + 18] === 0xff && f[i + 19] === 0xff) return i;
  }
  throw new Error("Not a radar product file.");
}

/** The measured value at a bearing (degrees) and distance (meters), or null where nothing was. */
export function valueAt(s: L3Scan, az: number, range: number): number | null {
  const g = Math.floor((range - s.first) / s.spacing + 0.5);
  if (g < 0 || g >= s.gates) return null;
  const row = Math.floor((((az % 360) + 360) % 360) / (360 / s.rows)) % s.rows;
  const c = s.data[row * s.gates + g];
  return c < 2 ? null : s.lo + (c - 2) * s.step;
}

/** Bearing (degrees) and distance (meters) from the antenna to a place. */
export function polar(
  s: { lat: number; lon: number },
  lat: number,
  lon: number,
) {
  const R = Math.PI / 180;
  const p1 = s.lat * R;
  const p2 = lat * R;
  const dl = (lon - s.lon) * R;
  const az =
    Math.atan2(
      Math.sin(dl) * Math.cos(p2),
      Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl),
    ) / R;
  const h =
    Math.sin((p2 - p1) / 2) ** 2 +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return {
    az: (az + 360) % 360,
    range: 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h))),
  };
}

/**
 * The storm motion NOAA took out of its own storm-relative product (56): one small file a scan,
 * read only for its heading. East and north, m/s; null when the radar was tracking no storms.
 */
export function readMotion(f: Uint8Array): { e: number; n: number } | null {
  for (let i = 0; i < Math.min(120, f.length - 120); i++) {
    if (
      ((f[i] << 8) | f[i + 1]) !== 56 ||
      f[i + 18] !== 0xff ||
      f[i + 19] !== 0xff
    )
      continue;
    const v = new DataView(f.buffer, f.byteOffset + i, f.length - i);
    const kt = v.getInt16(100) / 10;
    const from = v.getInt16(102) / 10;
    if (!(kt > 1 && kt < 90) || !(from >= 0 && from <= 360)) return null;
    const a = ((from + 180) * Math.PI) / 180;
    return {
      e: Math.sin(a) * kt * 0.514444,
      n: Math.cos(a) * kt * 0.514444,
    };
  }
  return null;
}

/** How much of a circle has rain in it (0 to 1), from a reflectivity scan: is there anything to look at? */
export function wetShare(s: L3Scan, lat: number, lon: number, km: number) {
  let wet = 0;
  let all = 0;
  for (let i = -5; i <= 5; i++)
    for (let j = -5; j <= 5; j++) {
      if (i * i + j * j > 25) continue;
      const y = lat + ((i / 5) * km) / 111.2;
      const x =
        lon + ((j / 5) * km) / (111.2 * Math.cos((lat * Math.PI) / 180));
      const c = polar(s, y, x);
      const v = valueAt(s, c.az, c.range);
      all++;
      if (v != null && v >= 12) wet++;
    }
  return wet / all;
}

/** One stray reading is no storm: this many square kilometers have to stand as high. */
const TOWER = 4;

/**
 * The highest storm within `km` of a place: thousands of feet, and where it stands. Null when
 * nothing there reached 15,000 feet.
 */
export function topNear(s: L3Scan, lat: number, lon: number, km = 14) {
  const c = polar(s, lat, lon);
  const a0 = (c.az * Math.PI) / 180;
  const e0 = (Math.sin(a0) * c.range) / 1000;
  const n0 = (Math.cos(a0) * c.range) / 1000;
  const area = new Uint32Array(128);
  const pts: [number, number, number][] = [];
  for (let y = -km; y <= km; y++)
    for (let x = -km; x <= km; x++) {
      if (x * x + y * y > km * km) continue;
      const r = Math.hypot(e0 + x, n0 + y) * 1000;
      const v = valueAt(s, (Math.atan2(e0 + x, n0 + y) * 180) / Math.PI, r);
      if (v == null || v < 15) continue;
      const ft = Math.min(127, Math.round(v));
      area[ft]++;
      pts.push([ft, x, y]);
    }
  let ft = 127;
  let sum = 0;
  while (ft >= 15 && (sum += area[ft]) < TOWER) ft--;
  if (ft < 15) return null;
  // The tallest of them nearest the place, and the middle of what stands as high around it.
  const high = pts.filter((p) => p[0] >= ft);
  const far = (p: [number, number, number]) => p[1] * p[1] + p[2] * p[2];
  const one = high.reduce((a, b) => (far(b) < far(a) ? b : a));
  const all = high.filter((p) => Math.hypot(p[1] - one[1], p[2] - one[2]) < 6);
  const e = all.reduce((t, p) => t + p[1], 0) / all.length;
  const n = all.reduce((t, p) => t + p[2], 0) / all.length;
  return {
    ft,
    lat: lat + n / 111.195,
    lon: lon + e / (111.195 * Math.cos((lat * Math.PI) / 180)),
  };
}

/** Past this many meters a radar's beam is over two kilometers thick, and its heights are rough. */
const SHARP = 140_000;
/** Scans of one radar further apart than this do not follow each other, seconds. */
const NEXT = 20 * 60;

/**
 * The day's tallest storm, thousands of feet. One scan can jump, above all far from its radar, so a
 * storm counts at the height it held in two scans running, seen from close enough if any was.
 */
export function tallest(
  tops: { site: string; time: number; ft: number; range: number }[],
): number | null {
  const held: { ft: number; range: number }[] = [];
  const last = new Map<string, (typeof tops)[number]>();
  for (const t of [...tops].sort((a, b) => a.time - b.time)) {
    const was = last.get(t.site);
    if (was && t.time - was.time <= NEXT)
      held.push({
        ft: Math.min(was.ft, t.ft),
        range: Math.max(was.range, t.range),
      });
    last.set(t.site, t);
  }
  const all: { ft: number; range: number }[] = held.length ? held : tops;
  const near = all.filter((x) => x.range <= SHARP);
  const of = near.length ? near : all;
  return of.length ? Math.max(...of.map((x) => x.ft)) : null;
}

/**
 * How hard the air is turning around a place: the fastest wind away from the radar less the
 * fastest toward it within `r` meters (m/s), or null where the scan saw too little.
 */
export function spinAt(
  s: L3Scan,
  lat: number,
  lon: number,
  r = 2500,
): number | null {
  const c = polar(s, lat, lon);
  if (c.range > s.gates * s.spacing) return null;
  let lo = Infinity;
  let hi = -Infinity;
  let n = 0;
  const dg = Math.ceil(r / s.spacing);
  const g0 = Math.round((c.range - s.first) / s.spacing);
  const da = Math.min(45, ((r / Math.max(4000, c.range)) * 180) / Math.PI);
  const step = 360 / s.rows;
  for (let a = -da; a <= da; a += step) {
    const row = Math.floor(((((c.az + a) % 360) + 360) % 360) / step) % s.rows;
    for (
      let g = Math.max(0, g0 - dg);
      g <= Math.min(s.gates - 1, g0 + dg);
      g++
    ) {
      const code = s.data[row * s.gates + g];
      if (code < 2) continue;
      const v = s.lo + (code - 2) * s.step;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
      n++;
    }
  }
  return n < 12 ? null : hi - lo;
}
