import "server-only";
import { deflateSync, gunzipSync, inflateSync } from "node:zlib";

/**
 * A minimal reader for NOAA MRMS GRIB2 files (one field, a regular lat/lon grid, PNG packing:
 * templates 3.0 and 5.41), with Node's zlib only. Rotation Tracks are 14,000 × 7,000 points at
 * 0.005°, stored as 8-bit integers in thousandths of a second (s⁻¹ × 1000).
 */
export type Grid = {
  nx: number;
  ny: number;
  /** North-west corner and steps, degrees (longitude −180..180). */
  north: number;
  west: number;
  dLat: number;
  dLon: number;
  /** One byte per point, rows north to south. */
  v: Uint8Array;
};

const u32 = (b: Buffer, o: number) => b.readUInt32BE(o);
const i32 = (b: Buffer, o: number) => {
  // GRIB signs are a top bit, not two's complement.
  const v = b.readUInt32BE(o);
  return v & 0x80000000 ? -(v & 0x7fffffff) : v;
};

/** Decodes an 8-bit greyscale PNG (no interlace) to its raw rows. */
function png8(p: Buffer): { w: number; h: number; px: Uint8Array } {
  let o = 8;
  let w = 0;
  let h = 0;
  const idat: Buffer[] = [];
  while (o < p.length) {
    const len = u32(p, o);
    const type = p.toString("latin1", o + 4, o + 8);
    if (type === "IHDR") {
      w = u32(p, o + 8);
      h = u32(p, o + 12);
      if (p[o + 16] !== 8 || p[o + 17] !== 0)
        throw new Error("not 8-bit greyscale");
    } else if (type === "IDAT") idat.push(p.subarray(o + 8, o + 8 + len));
    else if (type === "IEND") break;
    o += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const px = new Uint8Array(w * h);
  const stride = w + 1;
  // One loop per filter type (rows are mostly empty; this keeps 98 million bytes fast).
  for (let y = 0; y < h; y++) {
    const f = raw[y * stride];
    const s0 = y * stride + 1;
    const r = y * w;
    const u = r - w;
    if (f === 0) px.set(raw.subarray(s0, s0 + w), r);
    else if (f === 1) {
      let a = 0;
      for (let x = 0; x < w; x++) a = px[r + x] = (raw[s0 + x] + a) & 255;
    } else if (f === 2) {
      if (y === 0) px.set(raw.subarray(s0, s0 + w), r);
      else
        for (let x = 0; x < w; x++) px[r + x] = (raw[s0 + x] + px[u + x]) & 255;
    } else if (f === 3) {
      for (let x = 0; x < w; x++) {
        const a = x ? px[r + x - 1] : 0;
        const b = y ? px[u + x] : 0;
        px[r + x] = (raw[s0 + x] + ((a + b) >> 1)) & 255;
      }
    } else {
      for (let x = 0; x < w; x++) {
        const a = x ? px[r + x - 1] : 0;
        const b = y ? px[u + x] : 0;
        const c = x && y ? px[u + x - 1] : 0;
        const pp = a + b - c;
        const pa = Math.abs(pp - a);
        const pb = Math.abs(pp - b);
        const pc = Math.abs(pp - c);
        px[r + x] =
          (raw[s0 + x] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
    }
  }
  return { w, h, px };
}

/** Reads a gzipped MRMS GRIB2 file. */
export function readMrms(gz: Buffer): Grid {
  const b = gunzipSync(gz);
  if (b.toString("latin1", 0, 4) !== "GRIB") throw new Error("not GRIB");
  let o = 16;
  let grid: Omit<Grid, "v"> | null = null;
  let tmpl = -1;
  while (o < b.length - 4) {
    if (b.toString("latin1", o, o + 4) === "7777") break;
    const len = u32(b, o);
    const n = b[o + 4];
    if (n === 3) {
      if (b.readUInt16BE(o + 12) !== 0) throw new Error("not a lat/lon grid");
      const lo1 = u32(b, o + 50) / 1e6;
      grid = {
        nx: u32(b, o + 30),
        ny: u32(b, o + 34),
        north: i32(b, o + 46) / 1e6,
        west: lo1 > 180 ? lo1 - 360 : lo1,
        dLon: u32(b, o + 63) / 1e6,
        dLat: u32(b, o + 67) / 1e6,
      };
    } else if (n === 5) {
      tmpl = b.readUInt16BE(o + 9);
      // Reference value 0, no scaling, 8 bits: the bytes are the values.
      if (tmpl !== 41 || b[o + 19] !== 8) throw new Error("unexpected packing");
    } else if (n === 7) {
      if (!grid) throw new Error("no grid");
      const { w, h, px } = png8(b.subarray(o + 5, o + len));
      if (w !== grid.nx || h !== grid.ny) throw new Error("size mismatch");
      return { ...grid, v: px };
    }
    o += len;
  }
  throw new Error("no data");
}

/** An 8-bit greyscale PNG of `px` (w × h). */
export function encodePng8(px: Uint8Array, w: number, h: number): Buffer {
  const raw = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++)
    raw.set(px.subarray(y * w, (y + 1) * w), y * (w + 1) + 1);
  const crcT = new Uint32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const x of buf) c = crcT[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const t = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const out = Buffer.alloc(8 + data.length + 4);
    out.writeUInt32BE(data.length, 0);
    t.copy(out, 4);
    out.writeUInt32BE(crc(t), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 6 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
