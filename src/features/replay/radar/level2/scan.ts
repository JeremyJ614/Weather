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

/** Where there are no workers (tests, very old browsers): do it here. */
async function inline(bytes: Uint8Array): Promise<Radial[]> {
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
  const raw = decompress(bytes, false);
  const out: Radial[] = [];
  walkMessages(raw, 0, (r) => out.push(r));
  return out;
}

const pool = new Pool();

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
): Promise<{ bytes: number; lost: number }> {
  const stop = new AbortController();
  const outer = opts.signal;
  const onOuterAbort = () => stop.abort();
  outer?.addEventListener("abort", onOuterAbort);

  try {
    const res = await fetch(volume.url, { signal: stop.signal });
    if (!res.ok || !res.body)
      throw new NoScan(`The archive answered ${res.status} for ${volume.key}.`);

    let bytes = 0;
    const counted = res.body.pipeThrough(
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

    const queue: Promise<Radial[]>[] = [];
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
      try {
        while (!scan.done) {
          const { value, done } = await reader.read();
          if (value) pending = join(pending, value);
          if (!header) {
            if (pending.length < 31 && !done) continue;
            header = readVolumeHeader(pending);
            if (!header) throw new NoScan("That file is not a radar volume.");
            pending = pending.subarray(24);
          }
          if (header.bzipped) {
            let at = 0;
            for (
              let rec = nextRecord(pending, at);
              rec;
              rec = nextRecord(pending, at)
            ) {
              queue.push(decode(pending.subarray(rec.start, rec.end)));
              at = rec.end;
              arrived.fire();
            }
            pending = pending.subarray(at);
            // Keep the decoders busy, but do not run a volume's length ahead of them.
            while (queue.length > pool.size * 2 && !scan.done)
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
          const radials = await head;
          for (const r of radials) scan.add(r);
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
      for (const q of queue) q.catch(() => undefined);
    }
    if (outer?.aborted) throw new DOMException("Aborted", "AbortError");
    if (failure && !scan.radials) throw failure;
    if (!scan.radials && lost)
      throw new NoScan(
        `${volume.site}'s scan from this moment is damaged in the archive. Try a minute earlier or later, or another radar.`,
      );
    return { bytes, lost };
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
  const { bytes } = await pump(volume, scan, opts);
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

/**
 * The lowest scan from `site` nearest `epochSeconds`: list the day, choose the
 * volume, read it. The last few are kept, so scrubbing back and forth over the
 * same minutes does not fetch them again.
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
  const scan = await readLowestScan(volume, opts);
  recent.set(volume.key, scan);
  while (recent.size > KEEP) recent.delete(recent.keys().next().value!);
  return scan;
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
