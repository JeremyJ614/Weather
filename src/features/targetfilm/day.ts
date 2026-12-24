import { mercBox, tileUrl, wholeUrl } from "@/features/replay/radar/source";
import { decodeBlob } from "@/features/replay/radar/tileDecode";
import { atOnce } from "@/lib/atOnce";
import { cells, flowOf, type Flow } from "@/lib/targetfilm/flow";
import { TILE, type Region } from "@/lib/targetfilm/sky";

/**
 * Reads the archived national radar for the Map film (ZW5) and turns each picture back into
 * measurements; between two of them, which way the storms went. A picture comes in one piece
 * from the archive's map service, or, when that lets it down, tile by tile. Runs in a worker;
 * the page itself does the same work where there is none.
 */
export type DayJob =
  | { id: number; what: "frame"; key: string; t: number; region: Region }
  | { id: number; what: "flow"; a: string; b: string; most: number }
  | { id: number; what: "drop"; keys: string[] }
  | { id: number; what: "stop" };
export type DayAnswer = {
  id: number;
  data?: Uint8Array;
  /** How many of its pixels hold any rain. */
  wet?: number;
  flow?: Flow;
  error?: string;
};
type Picture = { data: Uint8Array; wet: number };

/** What the motion finder needs of each picture, kept until it is let go. */
const held = new Map<string, ReturnType<typeof cells>>();
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** The archive hangs up on a visitor who asks for dozens of pictures at once (bug 542). */
const turn = atOnce(6);
/** A whole picture is 100 to 200 kB and a tile 10: what takes longer than this is not coming. */
const WHOLE_MS = 10_000;
const TILE_MS = 6_000;
const TRIES = 3;
/** Asks of one picture's tiles that may fail before it is given up on. */
const LET_DOWN = 4;

/** Cut when the film no longer wants what it asked for. */
let all = new AbortController();
/** It never answered, as against hanging up. */
class Silence extends Error {}

/** One ask of the archive: the file, or null where it holds none. */
async function get(url: string, t: number, ms: number, off: AbortSignal) {
  const c = new AbortController();
  const stop = () => c.abort();
  const late = setTimeout(stop, ms);
  off.addEventListener("abort", stop);
  try {
    if (off.aborted) throw new Error("Radar archive: let go");
    const r = await fetch(url, {
      mode: "cors",
      // A scan that is over never changes: what this device has already is as good as new, and
      // the service worker leaves the request alone.
      cache: Date.now() - t > 2 * 3_600_000 ? "force-cache" : "default",
      signal: c.signal,
    });
    if (r.ok) return await r.blob();
    if (r.status < 500 && r.status !== 429) return null;
    throw new Error(`Radar archive: ${r.status}`);
  } catch (e) {
    throw c.signal.aborted && !off.aborted
      ? new Silence(`Radar archive: no answer in ${ms / 1000} s`)
      : e;
  } finally {
    clearTimeout(late);
    off.removeEventListener("abort", stop);
  }
}

async function inOne(t: number, r: Region, off: AbortSignal): Promise<Picture> {
  const w = r.nx * TILE;
  const h = r.ny * TILE;
  for (let n = 1; ; n++)
    try {
      const b = await turn(() =>
        get(wholeUrl(t / 1000, mercBox(r), w, h), t, WHOLE_MS, off),
      );
      const d = b && (await decodeBlob(b));
      if (!d || d.w !== w || d.h !== h)
        throw new Error("Radar archive: no picture");
      return { data: d.data, wet: d.withData };
    } catch (e) {
      // Hung up on: once more. Never answered: its tiles are the quicker way.
      if (off.aborted || n >= 2 || e instanceof Silence) throw e;
      await pause(400);
    }
}

/** The same picture from its tiles. Throws once too many of them could not be reached. */
async function byTile(t: number, r: Region, off: AbortSignal) {
  const W = r.nx * TILE;
  const out: Picture = { data: new Uint8Array(W * r.ny * TILE), wet: 0 };
  const mine = new AbortController();
  const stop = () => mine.abort();
  off.addEventListener("abort", stop);
  if (off.aborted) stop();
  let bad = 0;
  const tile = async (i: number, j: number) => {
    const url = tileUrl(t / 1000, r.z, r.x + i, r.y + j);
    for (let n = 1; ; n++)
      try {
        const b = await turn(() => get(url, t, TILE_MS, mine.signal));
        const d = b && (await decodeBlob(b));
        if (!d?.withData || d.w !== TILE) return;
        out.wet += d.withData;
        for (let y = 0; y < TILE; y++)
          out.data.set(
            d.data.subarray(y * TILE, (y + 1) * TILE),
            (j * TILE + y) * W + i * TILE,
          );
        return;
      } catch (e) {
        if (mine.signal.aborted || ++bad > LET_DOWN || n >= TRIES) throw e;
        await pause(400 * n);
      }
  };
  try {
    await Promise.all(
      Array.from({ length: r.nx * r.ny }, (_, k) =>
        tile(k % r.nx, Math.floor(k / r.nx)),
      ),
    );
    return out;
  } finally {
    // When it is given up on, the tiles still on their way are for nothing.
    stop();
    off.removeEventListener("abort", stop);
  }
}

/** Pictures the map service let down. After two, the tiles are asked first. */
let poor = 0;
async function frame(t: number, r: Region): Promise<Picture> {
  const off = all.signal;
  const [first, then] = poor < 2 ? [inOne, byTile] : [byTile, inOne];
  try {
    return await first(t, r, off);
  } catch (e) {
    if (off.aborted) throw e;
    if (first === inOne) poor++;
    return then(t, r, off);
  }
}

export async function work(j: DayJob): Promise<Omit<DayAnswer, "id">> {
  if (j.what === "drop") {
    for (const k of j.keys) held.delete(k);
    return {};
  }
  if (j.what === "stop") {
    all.abort();
    all = new AbortController();
    return {};
  }
  if (j.what === "flow") {
    const a = held.get(j.a);
    const b = held.get(j.b);
    return a && b ? { flow: flowOf(a, b, j.most) } : {};
  }
  const got = await frame(j.t, j.region);
  held.set(j.key, cells(got.data, j.region.nx * TILE, j.region.ny * TILE));
  return got;
}
