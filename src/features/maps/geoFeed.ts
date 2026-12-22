import type { GeoIn, GeoOut } from "./geoWork";

let worker: Worker | null = null;
let seq = 0;
const waiting = new Map<
  number,
  { ok: (o: GeoOut) => void; no: (e: Error) => void }
>();

function start() {
  if (worker || typeof Worker !== "function") return worker;
  try {
    const w = new Worker(new URL("./geo.worker.ts", import.meta.url), {
      type: "module",
    });
    // A worker that can't start fails what it holds; the next call builds on the page instead.
    w.onerror = () => {
      for (const [id, p] of waiting) {
        waiting.delete(id);
        p.no(new Error("worker failed to start"));
      }
      worker = null;
    };
    w.onmessage = (
      e: MessageEvent<{ id: number; out?: GeoOut; error?: string }>,
    ) => {
      const p = waiting.get(e.data.id);
      if (!p) return;
      waiting.delete(e.data.id);
      if (e.data.out) p.ok(e.data.out);
      else p.no(new Error(e.data.error ?? "geometry failed"));
    };
    worker = w;
  } catch {
    worker = null;
  }
  return worker;
}

/** Map geometry for a page's tracks and warnings, made off the main thread when it can be. */
export async function geoJson(geo: GeoIn): Promise<GeoOut> {
  const w = start();
  if (w) {
    try {
      return await new Promise<GeoOut>((ok, no) => {
        const id = ++seq;
        waiting.set(id, { ok, no });
        // A worker that never answers must not leave the map empty: the page builds it instead.
        setTimeout(() => {
          if (waiting.delete(id)) no(new Error("worker timed out"));
        }, 8000);
        w.postMessage({ id, geo });
      });
    } catch {
      /* fall through to the page */
    }
  }
  return (await import("./geoWork")).toGeoJson(geo);
}
