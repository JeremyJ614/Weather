import { decodeBlob, type Decoded } from "./tileDecode";

export type TileResult = Decoded | { empty: true } | { error: string };

async function inline(url: string): Promise<TileResult> {
  try {
    const res = await fetch(url, { mode: "cors" });
    if (!res.ok) return { empty: true };
    return (await decodeBlob(await res.blob())) ?? { error: "no 2D canvas" };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Tiles fetched and decoded off the main thread (review round, speed pick "workers"): a
 * frame of the replay is a dozen or more tiles of 65,536 pixels each, and reading them back
 * on the thread that draws the map stalled pans and the play button on mid-tier phones.
 * One worker, made on first use and let go after a minute of nothing; browsers without a
 * worker canvas (iOS before 16.4) decode here as before.
 */
let worker: Worker | null = null;
let unsupported = false;
let seq = 0;
let idle: ReturnType<typeof setTimeout> | null = null;
const jobs = new Map<number, { url: string; done: (r: TileResult) => void }>();

function stop() {
  worker?.terminate();
  worker = null;
  // Anything still waiting is decoded here instead (a worker that failed to load, for one, after a deploy).
  for (const [id, job] of jobs) {
    jobs.delete(id);
    void inline(job.url).then(job.done);
  }
}

function start(): Worker | null {
  if (worker || unsupported) return worker;
  if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") {
    unsupported = true;
    return null;
  }
  try {
    worker = new Worker(new URL("./tile.worker.ts", import.meta.url), {
      type: "module",
    });
  } catch {
    unsupported = true;
    return null;
  }
  worker.onmessage = (e: MessageEvent<TileResult & { id: number }>) => {
    const { id, ...r } = e.data;
    const job = jobs.get(id);
    if (!job) return;
    jobs.delete(id);
    job.done(r as TileResult);
    if (idle) clearTimeout(idle);
    idle = setTimeout(() => {
      if (jobs.size === 0) stop();
    }, 60_000);
  };
  worker.onerror = (e) => {
    e.preventDefault();
    unsupported = true;
    stop();
  };
  return worker;
}

/**
 * Decoded tiles, newest last (Z4 c04). A replay walks forward one scan at a time, so the
 * next scan is fetched while this one is on screen and swapping to it costs nothing. Archived
 * scans never change, so a hit is always good. 96 tiles of 64 KB is about 6 MB at most.
 */
const CACHE_MAX = 96;
const cache = new Map<string, Promise<TileResult>>();

function remember(url: string, p: Promise<TileResult>): Promise<TileResult> {
  cache.set(url, p);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  // A failure is not kept: the next ask tries again.
  void p.then((r) => {
    if ("error" in r && cache.get(url) === p) cache.delete(url);
  });
  return p;
}

export function loadTile(url: string): Promise<TileResult> {
  const hit = cache.get(url);
  if (hit) {
    cache.delete(url);
    cache.set(url, hit);
    return hit;
  }
  return remember(url, decode(url));
}

/** Fetch and decode ahead, quietly; `loadTile` for the same URL then answers at once. */
export function prefetchTile(url: string): void {
  if (!cache.has(url)) remember(url, decode(url));
}

function decode(url: string): Promise<TileResult> {
  const w = start();
  if (!w) return inline(url);
  const id = (seq += 1);
  return new Promise((resolve) => {
    jobs.set(id, { url, done: resolve });
    w.postMessage({ id, url });
  });
}
