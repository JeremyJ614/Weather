// Packs each archive event (public/archive/<id>.json) into public/archive/<id>.bin for the
// browser (W4B-1): every long run of numbers (paths, damage points, polygons, widths, clocks)
// becomes zigzag varint deltas at 1e-5 precision, the rest stays a small JSON header, and the
// whole file is gzipped (the browser unzips it with DecompressionStream). The JSON files stay
// for the server (stories, previews). Decoder: src/features/replay/archive/unpack.ts.
// Usage: node scripts/pack-archive.mjs   (rerun after changing an event file)
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const SCALE = 1e5;
const MIN = 8;

class Out {
  bytes = [];
  varint(n) {
    let z = n >= 0 ? n * 2 : -n * 2 - 1; // zigzag (as a safe integer)
    while (z >= 128) {
      this.bytes.push((z % 128) | 128);
      z = Math.floor(z / 128);
    }
    this.bytes.push(z);
  }
}

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
/** A flat array of numbers, or of same length number tuples, long enough to pack. */
function shape(a) {
  if (!Array.isArray(a) || a.length < MIN) return 0;
  if (a.every(isNum)) return 1;
  const k = Array.isArray(a[0]) ? a[0].length : 0;
  if (k < 2 || k > 4) return 0;
  return a.every((t) => Array.isArray(t) && t.length === k && t.every(isNum))
    ? k
    : 0;
}

function pack(event) {
  const out = new Out();
  const walk = (v) => {
    const k = shape(v);
    if (k) {
      const flat = k === 1 ? v : v.flat();
      // Integers stay exact; anything with decimals is kept to 1e-5.
      const ints = flat.every(Number.isInteger);
      const q = ints ? 1 : SCALE;
      const at = out.bytes.length;
      const prev = new Array(k).fill(0);
      flat.forEach((x, i) => {
        const n = Math.round(x * q);
        out.varint(n - prev[i % k]);
        prev[i % k] = n;
      });
      return { $p: [at, v.length, k, ints ? 0 : 1] };
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object")
      return Object.fromEntries(
        Object.entries(v).map(([a, b]) => [a, walk(b)]),
      );
    return v;
  };
  const head = Buffer.from(JSON.stringify(walk(event)));
  const len = Buffer.alloc(4);
  len.writeUInt32LE(head.length);
  return gzipSync(
    Buffer.concat([Buffer.from("SSWX1"), len, head, Buffer.from(out.bytes)]),
    { level: 9 },
  );
}

let raw = 0;
let packed = 0;
for (const f of readdirSync("public/archive")) {
  if (!f.endsWith(".json") || f === "index.json") continue;
  const text = readFileSync(`public/archive/${f}`);
  const bin = pack(JSON.parse(text));
  writeFileSync(`public/archive/${f.replace(/\.json$/, ".bin")}`, bin);
  raw += text.length;
  packed += bin.length;
}
console.log(`${raw} bytes of JSON -> ${packed} bytes packed`);
