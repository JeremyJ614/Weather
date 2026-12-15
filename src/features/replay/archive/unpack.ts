/**
 * Reads a packed archive event (public/archive/<id>.bin, written by scripts/pack-archive.mjs;
 * W4B-1): gzip, then "SSWX1", a JSON header and zigzag varint deltas for every long run of
 * numbers. Gives back exactly the object the JSON file holds (numbers with decimals to 1e-5).
 */
const MAGIC = "SSWX1";

type Ref = { $p: [number, number, number, number] };
const isRef = (v: unknown): v is Ref =>
  !!v &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  Array.isArray((v as Ref).$p) &&
  Object.keys(v).length === 1;

/** Decodes the unzipped bytes. */
export function unpackBytes(buf: Uint8Array): unknown {
  for (let i = 0; i < MAGIC.length; i++)
    if (buf[i] !== MAGIC.charCodeAt(i)) throw new Error("Not a packed event");
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const len = view.getUint32(MAGIC.length, true);
  const start = MAGIC.length + 4;
  const head = JSON.parse(
    new TextDecoder().decode(buf.subarray(start, start + len)),
  );
  const data = buf.subarray(start + len);
  const read = ([at, n, k, scaled]: Ref["$p"]) => {
    let p = at;
    const prev = new Array<number>(k).fill(0);
    const q = scaled ? 1e5 : 1;
    const flat = new Array<number>(n * k);
    for (let i = 0; i < n * k; i++) {
      let z = 0;
      let mul = 1;
      for (;;) {
        const b = data[p++];
        z += (b & 127) * mul;
        if (b < 128) break;
        mul *= 128;
      }
      const d = z % 2 ? -(z + 1) / 2 : z / 2;
      const v = prev[i % k] + d;
      prev[i % k] = v;
      flat[i] = scaled ? Math.round(v) / q : v;
    }
    if (k === 1) return flat;
    const out: number[][] = new Array(n);
    for (let i = 0; i < n; i++) out[i] = flat.slice(i * k, i * k + k);
    return out;
  };
  const walk = (v: unknown): unknown => {
    if (isRef(v)) return read(v.$p);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object")
      return Object.fromEntries(
        Object.entries(v).map(([a, b]) => [a, walk(b)]),
      );
    return v;
  };
  return walk(head);
}

/** Whether this browser can unzip a packed event (DecompressionStream). */
export const canUnpack = () => typeof DecompressionStream !== "undefined";

/** Fetches and decodes one packed event. */
export async function fetchPacked(
  url: string,
  signal?: AbortSignal,
): Promise<Response | unknown> {
  const r = await fetch(url, { signal });
  if (!r.ok || !r.body) return r;
  const plain = r.body.pipeThrough(new DecompressionStream("gzip"));
  return unpackBytes(new Uint8Array(await new Response(plain).arrayBuffer()));
}
