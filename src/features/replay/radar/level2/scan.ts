import {
  nextRecord,
  readVolumeHeader,
  walkMessages,
  type Moment,
  type Radial,
  type VolumeHeader,
} from "./format";
import { siteById } from "./sites";
import { LowestScan, buildSweep, type Sweep } from "./sweep";
import {
  firstRangeFor,
  openRanged,
  rememberLowestScan,
  RangeRefused,
} from "./ranged";
import { pickVolume, volumesAround, type VolumeRef } from "./volumes";

/**
 * One radar's lowest scan at a moment: what the site layer draws.
 */
export interface SiteScan {
  site: string;
  lat: number;
  lon: number;
  /** The volume it came from. */
  volume: VolumeRef;
  sweeps: Partial<Record<Moment, Sweep>>;
  /** Bytes fetched to get it. */
  bytes: number;
}

export interface ScanProgress {
  stage: "listing" | "reading";
  /** Bytes received so far. */
  bytes: number;
  /** Radials of the lowest scan gathered so far. */
  radials: number;
}

/** A reason there is nothing to draw, in words for the panel. */
export class NoScan extends Error {}

// --- the decoding pool ------------------------------------------------------

/** A single-file build (the standalone Storm Look-Around app) brings its own decoder worker. */
let makeWorker: (() => Worker) | null = null;
export const setDecoderWorker = (f: () => Worker) => {
  makeWorker = f;
};

interface Job {
  resolve: (r: Radial[]) => void;
  reject: (e: Error) => void;
  /** The record, kept so it can be decoded here if the worker fails. */
  bytes: Uint8Array;
}

/**
 * A few workers undoing bzip2 in parallel. They are made on first use and let
 * go after a minute of nothing, so a map that never asks for radar never
 * starts one.
 */
class Pool {
  private workers: Worker[] = [];
  private turn = 0;
  private seq = 0;
  private readonly jobs = new Map<number, Job>();
  private idle: ReturnType<typeof setTimeout> | null = null;

  /** Set when a worker failed (often a decoder chunk from before the latest deploy): decode here from then on. */
  private broken = false;

  private start(): boolean {
    if (this.workers.length) return true;
    if (this.broken || typeof Worker === "undefined") return false;
    const n = Math.max(
      1,
      Math.min(4, (navigator.hardwareConcurrency || 2) - 1),
    );
    try {
      for (let i = 0; i < n; i += 1) {
        const w = makeWorker
          ? makeWorker()
          : new Worker(new URL("./decoder.worker.ts", import.meta.url), {
              type: "module",
            });
        w.onmessage = (
          e: MessageEvent<{ id: number; radials?: Radial[]; error?: string }>,
        ) => {
          const job = this.jobs.get(e.data.id);
          if (!job) return;
          this.jobs.delete(e.data.id);
          // A record the worker could not unpack gets a second try here before it counts
          // as lost (Fix It List #36, 10).
          if (Array.isArray(e.data.radials)) job.resolve(e.data.radials);
          else inline(job.bytes).then(job.resolve, job.reject);
          this.rest();
        };
        w.onerror = (e) => {
          e.preventDefault();
          this.broken = true;
          for (const [id, job] of this.jobs) {
            this.jobs.delete(id);
            inline(job.bytes).then(job.resolve, job.reject);
          }
          this.stop();
        };
        this.workers.push(w);
      }
      return true;
    } catch {
      this.stop();
      return false;
    }
  }

  private rest() {
    if (this.idle) clearTimeout(this.idle);
    this.idle = setTimeout(() => {
      if (this.jobs.size === 0) this.stop();
    }, 60_000);
  }

  stop() {
    for (const w of this.workers) w.terminate();
    this.workers = [];
  }

  get size(): number {
    return Math.max(1, this.workers.length);
  }

  async run(bytes: Uint8Array): Promise<Radial[]> {
    if (!this.start()) return inline(bytes);
    const id = (this.seq += 1);
    const w = this.workers[this.turn++ % this.workers.length]!;
    const copy = bytes.slice().buffer;
    return new Promise<Radial[]>((resolve, reject) => {
      this.jobs.set(id, { resolve, reject, bytes });
      w.postMessage({ id, bytes: copy }, [copy]);
    });
  }
}

/** One bzip2 record, unpacked on this thread: for the small ones, or where there are no workers. */
export async function unpack(bytes: Uint8Array): Promise<Uint8Array> {
  const mod = (await import("bz2")) as {
    decompress?: (b: Uint8Array, crc?: boolean) => Uint8Array;
  };
  // The package publishes itself onto `window` when there is one.
  const decompress =
    mod.decompress ??
    (
      globalThis as unknown as {
        bz2?: { decompress: (b: Uint8Array, crc?: boolean) => Uint8Array };
      }
    ).bz2?.decompress;
  if (!decompress) throw new Error("No bzip2 decoder.");
  return decompress(bytes, false);
}

/** Where there are no workers (tests, very old browsers): do it here. */
async function inline(bytes: Uint8Array): Promise<Radial[]> {
  const raw = await unpack(bytes);
  const out: Radial[] = [];
  walkMessages(raw, 0, (r) => out.push(r));
  return out;
}

const pool = new Pool();
/** One record's rays, unpacked by the same workers (the live radar reads its pieces with this). */
export const decodeRecord = (bytes: Uint8Array) => pool.run(bytes);

// --- reading a volume -------------------------------------------------------

/** Wakes one waiter. */
class Signal {
  private waiters: (() => void)[] = [];
  wait(): Promise<void> {
    return new Promise((r) => this.waiters.push(r));
  }
  fire() {
    const w = this.waiters;
    this.waiters = [];
    for (const f of w) f();
  }
}

const join = (a: Uint8Array, b: Uint8Array): Uint8Array => {
  if (a.length === 0) return b;
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
};

/** What collects a volume's radials as they arrive, and says when it has enough. */
interface Sink {
  add(r: Radial): void;
  readonly done: boolean;
  readonly radials: number;
  site: { lat: number; lon: number; height: number } | null;
}

/**
 * Stream a volume into `scan` until it says it is done (or the file ends). Records are
 * unpacked by the worker pool; a damaged record costs only its own radials.
 */
async function pump(
  volume: VolumeRef,
  scan: Sink,
  opts: { signal?: AbortSignal; onProgress?: (p: ScanProgress) => void },
  /** Read the front of the file in byte ranges, sized to what this radar needed last time. */
  ranged = false,
): Promise<{ bytes: number; lost: number; needed: number | null }> {
  const stop = new AbortController();
  const outer = opts.signal;
  const onOuterAbort = () => stop.abort();
  outer?.addEventListener("abort", onOuterAbort);

  try {
    let body: ReadableStream<Uint8Array>;
    if (ranged) {
      try {
        body = (
          await openRanged(volume.url, {
            ...firstRangeFor(volume.site),
            signal: stop.signal,
          })
        ).stream;
      } catch (err) {
        if (err instanceof RangeRefused)
          throw new NoScan(
            `The archive answered ${err.status} for ${volume.key}.`,
          );
        throw err;
      }
    } else {
      const res = await fetch(volume.url, { signal: stop.signal });
      if (!res.ok || !res.body)
        throw new NoScan(
          `The archive answered ${res.status} for ${volume.key}.`,
        );
      body = res.body;
    }

    let bytes = 0;
    const counted = body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, ctl) {
          bytes += chunk.length;
          ctl.enqueue(chunk);
        },
      }),
    );
    const stream = volume.gz
      ? counted.pipeThrough(
          new DecompressionStream("gzip") as unknown as ReadableWritablePair<
            Uint8Array,
            Uint8Array
          >,
        )
      : counted;
    const reader = stream.getReader();

    /** Records in file order, each with where in the file it ends. */
    const queue: { p: Promise<Radial[]>; end: number }[] = [];
    /** Where in the file the last record the scan needed ends: what a range request should reach. */
    let needed: number | null = null;
    // One bad record (a damaged or cut short block in the archive) costs its own radials,
    // not the whole scan: it is skipped and counted, and only a scan with nothing readable
    // fails. Each job settles here, so nothing is ever left as an unhandled rejection.
    let lost = 0;
    const decode = (rec: Uint8Array) =>
      pool.run(rec).catch(() => {
        lost += 1;
        return [] as Radial[];
      });
    const arrived = new Signal();
    const consumed = new Signal();
    let finished = false;
    let failure: unknown = null;
    const report = () =>
      opts.onProgress?.({ stage: "reading", bytes, radials: scan.radials });

    const produce = async () => {
      let pending: Uint8Array = new Uint8Array(0);
      let header: VolumeHeader | null = null;
      /** The file offset of the start of `pending`. */
      let base = 0;
      try {
        while (!scan.done) {
          const { value, done } = await reader.read();
          if (value) pending = join(pending, value);
          if (!header) {
            if (pending.length < 31 && !done) continue;
            header = readVolumeHeader(pending);
            if (!header) throw new NoScan("That file is not a radar volume.");
            pending = pending.subarray(24);
            base = 24;
          }
          if (header.bzipped) {
            let at = 0;
            for (
              let rec = nextRecord(pending, at);
              rec;
              rec = nextRecord(pending, at)
            ) {
              queue.push({
                p: decode(pending.subarray(rec.start, rec.end)),
                end: base + rec.end,
              });
              at = rec.end;
              arrived.fire();
            }
            pending = pending.subarray(at);
            base += at;
            // Keep the decoders busy, but do not run a volume's length ahead of them.
            while (
              queue.length > (ranged ? pool.size : pool.size * 2) &&
              !scan.done
            )
              await consumed.wait();
          } else {
            const at = walkMessages(pending, 0, (r) => scan.add(r));
            pending = pending.subarray(at);
            report();
          }
          if (done) break;
        }
      } catch (err) {
        if (!scan.done) failure = err;
      } finally {
        finished = true;
        arrived.fire();
      }
    };

    const producing = produce();
    try {
      while (!scan.done) {
        const head = queue.shift();
        if (head) {
          const radials = await head.p;
          for (const r of radials) scan.add(r);
          if (scan.done && needed === null) needed = head.end;
          consumed.fire();
          report();
          continue;
        }
        if (finished) break;
        await arrived.wait();
      }
    } finally {
      // Enough, or a failure: stop the download and let go of anything still decoding.
      stop.abort();
      consumed.fire();
      await producing;
      for (const q of queue) q.p.catch(() => undefined);
    }
    // A scan that was already complete when the caller left is kept, not thrown away.
    if (outer?.aborted && !scan.done)
      throw new DOMException("Aborted", "AbortError");
    if (failure && !scan.radials) throw failure;
    if (!scan.radials && lost)
      throw new NoScan(
        `${volume.site}'s scan from this moment is damaged in the archive. Try a minute earlier or later, or another radar.`,
      );
    return { bytes, lost, needed };
  } finally {
    outer?.removeEventListener("abort", onOuterAbort);
  }
}

/**
 * Read a volume's lowest scan and stop.
 *
 * The file streams in; the moment the antenna is seen to leave the lowest
 * angle, the download is cancelled. That is three or four megabytes of a
 * twenty-megabyte volume, and for the older gzipped ones two or three.
 */
export async function readLowestScan(
  volume: VolumeRef,
  opts: { signal?: AbortSignal; onProgress?: (p: ScanProgress) => void } = {},
): Promise<SiteScan> {
  const scan = new LowestScan();
  const { bytes, needed } = await pump(volume, scan, opts, true);
  // What the scan needed, not what was fetched: asking for 15% over what was fetched would only ratchet up.
  if (needed !== null && !volume.gz) rememberLowestScan(volume.site, needed);
  const sweeps = scan.sweeps();
  if (!sweeps.REF && !sweeps.VEL)
    throw new NoScan(
      `${volume.site}'s volume held no scan that could be read.`,
    );
  const known = siteById(volume.site);
  const at =
    scan.site ?? (known ? { lat: known.lat, lon: known.lon, height: 0 } : null);
  if (!at) throw new NoScan(`Where ${volume.site} stands is not known.`);
  return {
    site: volume.site,
    lat: at.lat,
    lon: at.lon,
    volume,
    sweeps,
    bytes,
  };
}

/** Every radial of a volume, kept by cut: for 3D (Admin → AR builds its own volumes from these). */
class AllCuts implements Sink {
  readonly cuts = new Map<number, Radial[]>();
  site: { lat: number; lon: number; height: number } | null = null;
  private n = 0;
  private end = false;
  add(r: Radial) {
    if (this.end) return;
    if (r.site && !this.site) this.site = r.site;
    if (!Object.keys(r.moments).length) return;
    let l = this.cuts.get(r.elev);
    if (!l) this.cuts.set(r.elev, (l = []));
    l.push(r);
    this.n += 1;
    // 4: the end of the volume.
    if (r.status === 4) this.end = true;
  }
  get done() {
    return this.end;
  }
  get radials() {
    return this.n;
  }
}

export interface WholeVolume {
  site: string;
  lat: number;
  lon: number;
  /** Metres above sea level. */
  height: number;
  volume: VolumeRef;
  /** Every cut's sweeps, lowest first; a moment appears in the cuts that carry it. */
  cuts: {
    elev: number;
    angle: number;
    sweeps: Partial<Record<Moment, Sweep>>;
  }[];
  bytes: number;
}

/** Read a whole volume, every cut: about 10 to 20 MB from the archive. */
export async function readWholeVolume(
  volume: VolumeRef,
  opts: { signal?: AbortSignal; onProgress?: (p: ScanProgress) => void } = {},
): Promise<WholeVolume> {
  const sink = new AllCuts();
  const { bytes } = await pump(volume, sink, opts);
  const known = siteById(volume.site);
  const at =
    sink.site ?? (known ? { lat: known.lat, lon: known.lon, height: 0 } : null);
  if (!at) throw new NoScan(`Where ${volume.site} stands is not known.`);
  const cuts = [...sink.cuts.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([elev, rs]) => {
      const sweeps: Partial<Record<Moment, Sweep>> = {};
      for (const m of ["REF", "VEL", "RHO"] as Moment[]) {
        if (!rs.some((r) => r.moments[m])) continue;
        const sw = buildSweep(rs, m);
        if (sw) sweeps[m] = sw;
      }
      return { elev, angle: sweepAngle(rs), sweeps };
    })
    .filter((c) => Object.keys(c.sweeps).length);
  if (!cuts.length)
    throw new NoScan(
      `${volume.site}'s volume held no scan that could be read.`,
    );
  return { site: volume.site, ...at, volume, cuts, bytes };
}

/** A cut's angle: the middle of its radials' angles (the antenna wobbles a little). */
function sweepAngle(rs: readonly Radial[]) {
  const a = rs.map((r) => r.angle).sort((x, y) => x - y);
  return a[a.length >> 1] ?? 0;
}

// --- the whole errand -------------------------------------------------------

const recent = new Map<string, SiteScan>();
const KEEP = 6;

/** Volumes being read right now, so a second ask for the same one joins the read instead of starting another. */
interface Reading {
  promise: Promise<SiteScan>;
  ctl: AbortController;
  users: number;
  listeners: Set<(p: ScanProgress) => void>;
  /** Set while nobody waits: the download stops only if nobody asks for this volume again soon. */
  idle: ReturnType<typeof setTimeout> | null;
}
/** The clock moves on every half minute of a fast replay; a read nobody waits for survives this long. */
const ORPHAN_MS = 2500;
const reading = new Map<string, Reading>();

/** Volumes found to hold nothing readable, remembered for a minute so a playing replay does not download them again each half minute. */
const broken = new Map<string, { err: NoScan; until: number }>();
const BROKEN_MS = 60_000;

function readShared(
  volume: VolumeRef,
  opts: { signal?: AbortSignal; onProgress?: (p: ScanProgress) => void },
): Promise<SiteScan> {
  let entry = reading.get(volume.key);
  if (!entry || entry.ctl.signal.aborted) {
    const ctl = new AbortController();
    const made: Reading = {
      ctl,
      users: 0,
      listeners: new Set(),
      idle: null,
      promise: Promise.resolve(null as unknown as SiteScan),
    };
    made.promise = readLowestScan(volume, {
      signal: ctl.signal,
      onProgress: (p) => made.listeners.forEach((f) => f(p)),
    })
      .then((scan) => {
        recent.set(volume.key, scan);
        while (recent.size > KEEP) recent.delete(recent.keys().next().value!);
        return scan;
      })
      .catch((err) => {
        if (err instanceof NoScan) {
          broken.set(volume.key, { err, until: Date.now() + BROKEN_MS });
          while (broken.size > 24) broken.delete(broken.keys().next().value!);
        }
        throw err;
      })
      .finally(() => {
        if (reading.get(volume.key) === made) reading.delete(volume.key);
      });
    reading.set(volume.key, made);
    entry = made;
  }
  const mine = entry;
  mine.users += 1;
  if (mine.idle) {
    clearTimeout(mine.idle);
    mine.idle = null;
  }
  if (opts.onProgress) mine.listeners.add(opts.onProgress);
  return new Promise<SiteScan>((resolve, reject) => {
    let left = false;
    const leave = () => {
      if (left) return;
      left = true;
      mine.users -= 1;
      if (opts.onProgress) mine.listeners.delete(opts.onProgress);
    };
    const onAbort = () => {
      leave();
      // The last one out stops the download; anyone still waiting keeps it going.
      if (mine.users === 0 && !mine.idle) {
        mine.idle = setTimeout(() => {
          mine.idle = null;
          if (mine.users > 0) return;
          if (reading.get(volume.key) === mine) reading.delete(volume.key);
          mine.ctl.abort();
        }, ORPHAN_MS);
      }
      reject(new DOMException("Aborted", "AbortError"));
    };
    if (opts.signal?.aborted) return onAbort();
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    mine.promise.then(
      (scan) => {
        opts.signal?.removeEventListener("abort", onAbort);
        leave();
        resolve(scan);
      },
      (err) => {
        opts.signal?.removeEventListener("abort", onAbort);
        leave();
        reject(err);
      },
    );
  });
}

/**
 * The lowest scan from `site` nearest `epochSeconds`: list the day, choose the
 * volume, read it. The last few are kept, so scrubbing back and forth over the
 * same minutes does not fetch them again, and two asks for one volume share a
 * single download.
 */
export async function scanFor(
  site: string,
  epochSeconds: number,
  opts: { signal?: AbortSignal; onProgress?: (p: ScanProgress) => void } = {},
): Promise<SiteScan> {
  opts.onProgress?.({ stage: "listing", bytes: 0, radials: 0 });
  const list = await volumesAround(site, epochSeconds, opts.signal);
  if (list.length === 0)
    throw new NoScan(`${site} has nothing in the archive for this day.`);
  const volume = pickVolume(list, epochSeconds);
  if (!volume)
    throw new NoScan(
      `${site} recorded nothing within twelve minutes of this moment.`,
    );
  const hit = recent.get(volume.key);
  if (hit) {
    recent.delete(volume.key);
    recent.set(volume.key, hit);
    return hit;
  }
  const bad = broken.get(volume.key);
  if (bad && bad.until > Date.now()) throw bad.err;
  return readShared(volume, opts);
}

/** Test hook: forget every kept scan, running read and remembered failure. */
export function forgetScans() {
  recent.clear();
  reading.clear();
  broken.clear();
}

/** Which volume `scanFor` would read, without reading it — for deciding whether the clock has moved on. */
export async function volumeFor(
  site: string,
  epochSeconds: number,
  signal?: AbortSignal,
): Promise<VolumeRef | null> {
  const list = await volumesAround(site, epochSeconds, signal);
  return pickVolume(list, epochSeconds);
}
