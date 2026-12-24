import { tileUrl } from "@/features/replay/radar/source";
import { decodeBlob } from "@/features/replay/radar/tileDecode";
import { cells, flowOf, type Flow } from "@/lib/targetfilm/flow";
import { TILE, type Region } from "@/lib/targetfilm/sky";

/**
 * Reads the archived national radar for the Map film (ZW5): one picture is a block of tiles laid
 * side by side and turned back into measurements, and between two of them, which way the storms
 * went. Runs in a worker; the page itself does the same work where there is none.
 */
export type DayJob =
  | { id: number; what: "frame"; key: string; t: number; region: Region }
  | { id: number; what: "flow"; a: string; b: string; most: number }
  | { id: number; what: "drop"; keys: string[] };
export type DayAnswer = {
  id: number;
  data?: Uint8Array;
  flow?: Flow;
  error?: string;
};

/** What the motion finder needs of each picture, kept until it is let go. */
const held = new Map<string, ReturnType<typeof cells>>();
const TRIES = 3;
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** One tile, or null where the archive holds none. Throws when it could not be reached. */
async function tile(t: number, z: number, x: number, y: number) {
  for (let i = 1; ; i++)
    try {
      const r = await fetch(tileUrl(t / 1000, z, x, y), {
        mode: "cors",
        signal: AbortSignal.timeout(20_000),
      });
      if (r.ok) return await decodeBlob(await r.blob());
      if (r.status < 500 && r.status !== 429) return null;
      throw new Error(`Radar archive ${r.status}`);
    } catch (e) {
      if (i >= TRIES) throw e;
      await pause(500 * i);
    }
}

async function frame(t: number, r: Region) {
  const W = r.nx * TILE;
  const out = new Uint8Array(W * r.ny * TILE);
  const jobs: Promise<void>[] = [];
  for (let j = 0; j < r.ny; j++)
    for (let i = 0; i < r.nx; i++)
      jobs.push(
        tile(t, r.z, r.x + i, r.y + j).then((d) => {
          if (!d?.withData || d.w !== TILE) return;
          for (let y = 0; y < TILE; y++)
            out.set(
              d.data.subarray(y * TILE, (y + 1) * TILE),
              (j * TILE + y) * W + i * TILE,
            );
        }),
      );
  await Promise.all(jobs);
  return out;
}

export async function work(j: DayJob): Promise<Omit<DayAnswer, "id">> {
  if (j.what === "drop") {
    for (const k of j.keys) held.delete(k);
    return {};
  }
  if (j.what === "flow") {
    const a = held.get(j.a);
    const b = held.get(j.b);
    return a && b ? { flow: flowOf(a, b, j.most) } : {};
  }
  const data = await frame(j.t, j.region);
  held.set(j.key, cells(data, j.region.nx * TILE, j.region.ny * TILE));
  return { data };
}
