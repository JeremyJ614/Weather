import type { Field } from "@/lib/models/grib2";

/**
 * NOAA MRMS, read on the visitor's own device (upgrade 5.1): the newest files of a map from
 * NOAA's public bucket (which allows it), and the part of one the map needs. A national grid is
 * 25 to 98 million points in 8, 16, 24 or 32 bits, so it is never held whole: the file is
 * unpacked a row at a time and each row is boiled down to the dots that will be drawn. Runs in a
 * worker, on a page or in Node; nothing here touches the DOM.
 */
export const MRMS = "https://noaa-mrms-pds.s3.amazonaws.com";

export type MrmsFile = {
  key: string;
  /** When it's for (ISO, UTC). */ valid: string;
};

/** A file's own time, from its name (…_20261224-181040.grib2.gz). */
export function validOf(key: string) {
  const m = /_(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)\.grib2/.exec(key);
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` : "";
}
const stamp = (t: number) =>
  new Date(t).toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");

/**
 * A map's files between two moments, oldest first. NOAA keeps a folder a day; a listing gives up
 * to 1,000 names, more than a day of any map has.
 */
export async function mrmsFiles(
  product: string,
  from: number,
  to = Date.now(),
): Promise<MrmsFile[]> {
  const out: MrmsFile[] = [];
  for (let d = Math.floor(from / 864e5); d <= Math.floor(to / 864e5); d++) {
    const day = stamp(d * 864e5).slice(0, 8);
    const dir = `CONUS/${product}/${day}/`;
    const after =
      from > d * 864e5
        ? `&start-after=${dir}MRMS_${product}_${stamp(from - 1000)}`
        : "";
    const r = await fetch(`${MRMS}/?list-type=2&prefix=${dir}${after}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) throw new Error(`MRMS list ${r.status}`);
    for (const m of (await r.text()).matchAll(
      /<Key>([^<]+\.grib2\.gz)<\/Key>/g,
    )) {
      const valid = validOf(m[1]);
      if (valid && Date.parse(valid) <= to) out.push({ key: m[1], valid });
    }
  }
  return out;
}

/** The newest file of a map, looking back `hours`. */
export async function newestMrms(product: string, hours = 3) {
  const files = await mrmsFiles(product, Date.now() - hours * 36e5);
  return files[files.length - 1] ?? null;
}

export type Want = {
  /** West, south, east, north. */
  box: number[];
  /** About how many columns the map will draw. */
  cols: number;
  /** Where several points share a dot: the strongest of them (hail, rotation) or the middle one. */
  pick?: "max" | "mid";
  /** Values at or under this mean "nothing here" (MRMS writes -999, -99, -3 and -1 for that). */
  none?: number;
  /** What "nothing here" becomes: 0 where a map fades out to nothing, left out where it's a gap. */
  fill?: number;
};

/** Can this browser unpack the files? (Safari 16.4, Chrome 80, Firefox 113 and later.) */
export const canUnpack = () => typeof DecompressionStream === "function";
/** Unpacks in small bites, so a 98 MB grid is never waiting in memory all at once. */
function unzip(parts: Uint8Array[], how: "gzip" | "deflate") {
  let i = 0;
  let o = 0;
  return new ReadableStream<BufferSource>({
    pull(c) {
      if (i === parts.length) return c.close();
      c.enqueue(parts[i].subarray(o, o + 32768) as BufferSource);
      o += 32768;
      if (o >= parts[i].length) {
        i++;
        o = 0;
      }
    },
  }).pipeThrough(new DecompressionStream(how));
}

const u32 = (b: Uint8Array, o: number) =>
  b[o] * 16777216 + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]);
/** GRIB signs are a top bit, not two's complement. */
const s32 = (b: Uint8Array, o: number) => {
  const v = u32(b, o);
  return v >= 0x80000000 ? 0x80000000 - v : v;
};
const s16 = (b: Uint8Array, o: number) => {
  const v = (b[o] << 8) | b[o + 1];
  return v & 0x8000 ? -(v & 0x7fff) : v;
};

/** Undoes a PNG row's filter: `row` in, the plain bytes in `cur`, given the row above. */
function plain(
  f: number,
  row: Uint8Array,
  cur: Uint8Array,
  up: Uint8Array,
  bpp: number,
) {
  const n = cur.length;
  if (f === 0) cur.set(row);
  else if (f === 1) {
    for (let i = 0; i < bpp; i++) cur[i] = row[i];
    for (let i = bpp; i < n; i++) cur[i] = row[i] + cur[i - bpp];
  } else if (f === 2) for (let i = 0; i < n; i++) cur[i] = row[i] + up[i];
  else if (f === 3) {
    for (let i = 0; i < bpp; i++) cur[i] = row[i] + (up[i] >> 1);
    for (let i = bpp; i < n; i++)
      cur[i] = row[i] + ((cur[i - bpp] + up[i]) >> 1);
  } else {
    for (let i = 0; i < bpp; i++) cur[i] = row[i] + up[i];
    for (let i = bpp; i < n; i++) {
      const a = cur[i - bpp];
      const b = up[i];
      const c = up[i - bpp];
      const pa = Math.abs(b - c);
      const pb = Math.abs(a - c);
      const pc = Math.abs(a + b - c - c);
      cur[i] = row[i] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
    }
  }
}

/** Reads the part of an MRMS file (`gz`, as NOAA serves it) a map needs. */
export async function readMrms(gz: Uint8Array, want: Want): Promise<Field> {
  const b = new Uint8Array(
    gz[0] === 0x1f && gz[1] === 0x8b
      ? await new Response(unzip([gz], "gzip")).arrayBuffer()
      : gz,
  );
  if (u32(b, 0) !== 0x47524942) throw new Error("not GRIB");
  let s3 = -1;
  let s5 = -1;
  let s7 = -1;
  for (let o = 16; o < b.length - 4 && u32(b, o) !== 0x37373737;) {
    if (b[o + 4] === 3) s3 = o;
    else if (b[o + 4] === 5) s5 = o;
    else if (b[o + 4] === 7) s7 = o;
    o += Math.max(5, u32(b, o));
  }
  if (s3 < 0 || s5 < 0 || s7 < 0) throw new Error("GRIB message incomplete");
  if (b[s3 + 12] || b[s3 + 13]) throw new Error("not a lat/lon grid");
  const nx = u32(b, s3 + 30);
  const ny = u32(b, s3 + 34);
  const north = s32(b, s3 + 46) / 1e6;
  const lo1 = u32(b, s3 + 50) / 1e6;
  const west = lo1 > 180 ? lo1 - 360 : lo1;
  const di = u32(b, s3 + 63) / 1e6;
  const dj = u32(b, s3 + 67) / 1e6;
  const packing = (b[s5 + 9] << 8) | b[s5 + 10];
  if (packing !== 41) throw new Error(`MRMS packing ${packing}`);
  const R = new DataView(b.buffer, b.byteOffset + s5 + 11, 4).getFloat32(0);
  const scale = 2 ** s16(b, s5 + 15) / 10 ** s16(b, s5 + 17);
  const base = R / 10 ** s16(b, s5 + 17);

  // The picture inside: its size, bytes a point, and the packed rows.
  const idat: Uint8Array[] = [];
  let bpp = 0;
  for (let o = s7 + 5 + 8; o < b.length;) {
    const len = u32(b, o);
    const type = u32(b, o + 4);
    if (type === 0x49484452) {
      if (u32(b, o + 8) !== nx || u32(b, o + 12) !== ny)
        throw new Error("size mismatch");
      const per = [1, 0, 3, 0, 0, 0, 4][b[o + 17]] ?? 0;
      bpp = (per * b[o + 16]) / 8;
      if (!bpp || bpp % 1 || b[o + 20]) throw new Error("unexpected picture");
    } else if (type === 0x49444154) idat.push(b.subarray(o + 8, o + 8 + len));
    else if (type === 0x49454e44) break;
    o += 12 + len;
  }
  if (!bpp) throw new Error("no picture");

  // The rows and columns the box covers, and how many share a dot.
  const [w, s, e, n] = want.box;
  const x0 = Math.max(0, Math.floor((w - west) / di) - 2);
  const x1 = Math.min(nx, Math.ceil((e - west) / di) + 3);
  const y0 = Math.max(0, Math.floor((north - n) / dj) - 2);
  const y1 = Math.min(ny, Math.ceil((north - s) / dj) + 3);
  if (x1 <= x0 || y1 <= y0) throw new Error("outside the map");
  const step = Math.max(1, Math.round((x1 - x0) / Math.max(16, want.cols)));
  const ow = Math.floor((x1 - x0) / step);
  const oh = Math.floor((y1 - y0) / step);
  const values = new Float32Array(ow * oh);
  const none = want.none ?? -90;
  const gap = want.fill ?? NaN;
  const mid = want.pick === "mid";
  const half = step >> 1;
  // The middle of the points that share a dot. (NOAA gives the first point's own place.)
  const off = mid ? half : (step - 1) / 2;
  const best = new Float64Array(ow);
  const width = nx * bpp;
  let cur = new Uint8Array(width);
  let up = new Uint8Array(width);

  const take = (y: number) => {
    if (y < y0 || y >= y0 + oh * step) return;
    const ry = (y - y0) % step;
    if (mid && ry !== half) return;
    if (mid || !ry) best.fill(-1);
    const from = mid ? half : 0;
    const by = mid ? step : 1;
    for (let x = x0 + from, k = 0, c = mid ? step - 1 : 0; k < ow; x += by) {
      const p = x * bpp;
      const v =
        bpp === 1
          ? cur[p]
          : bpp === 2
            ? (cur[p] << 8) | cur[p + 1]
            : bpp === 3
              ? (cur[p] << 16) | (cur[p + 1] << 8) | cur[p + 2]
              : u32(cur, p);
      if (v > best[k]) best[k] = v;
      if (++c === step) {
        c = 0;
        k++;
      }
    }
    if (mid || ry === step - 1) {
      const row = ((y - y0) / step) | 0;
      for (let k = 0; k < ow; k++) {
        const v = base + best[k] * scale;
        values[row * ow + k] = v <= none ? gap : v;
      }
    }
  };

  const rows = unzip(idat, "deflate").getReader();
  const row = new Uint8Array(width + 1);
  let have = 0;
  let y = 0;
  read: for (;;) {
    const { done, value } = await rows.read();
    if (done) break;
    for (let o = 0; o < value.length;) {
      const bit = Math.min(row.length - have, value.length - o);
      row.set(value.subarray(o, o + bit), have);
      have += bit;
      o += bit;
      if (have < row.length) continue;
      have = 0;
      plain(row[0], row.subarray(1), cur, up, bpp);
      take(y++);
      [cur, up] = [up, cur];
      if (y >= y0 + oh * step) break read;
    }
  }
  if (y < y0 + oh * step) throw new Error("MRMS file cut short");
  void rows.cancel().catch(() => undefined);

  return {
    grid: {
      kind: "latlon",
      ni: ow,
      nj: oh,
      lat1: north - (y0 + off) * dj,
      lon1: west + (x0 + off) * di,
      di: di * step,
      dj: dj * step,
      southward: true,
    },
    values,
  };
}
