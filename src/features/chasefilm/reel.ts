import { nearestSites } from "@/features/replay/radar/level2/sites";
import {
  L3_BUCKET,
  L3_PRODUCTS,
  hourPrefix,
  keysOf,
  readLevel3,
  readMotion,
  type L3Kind,
  type L3Scan,
} from "@/lib/chasefilm/level3";
import {
  between,
  hoursOf,
  pickScans,
  spread,
  turns,
  type MotionFix,
  type Pick,
  type Turn,
} from "@/lib/chasefilm/picks";
import type { Film } from "@/lib/chasefilm/story";
import type { L3Answer, L3Job } from "./l3.worker";

/**
 * The radar of a chase film (W15): every scan it shows, read from NOAA's public Level III
 * archive straight into the browser (nothing passes through our servers) and kept in memory, so
 * the picture on the map is always the scan of that moment and never one still on its way.
 */
type Job = {
  ok: (a: L3Answer) => void;
  job: Omit<L3Job, "id">;
};

/** A few workers sharing one queue. */
class Crew {
  private workers: { w: Worker; busy: number }[] = [];
  private jobs = new Map<number, Job>();
  private queue: { id: number; job: Omit<L3Job, "id"> }[] = [];
  private seq = 0;
  private broken = false;
  private closed = false;
  private at = new Map<number, { w: Worker; busy: number }>();

  constructor() {
    if (typeof Worker === "undefined") {
      this.broken = true;
      return;
    }
    const n = Math.max(
      2,
      Math.min(4, (navigator.hardwareConcurrency || 4) - 1),
    );
    try {
      for (let i = 0; i < n; i++) {
        const w = new Worker(new URL("./l3.worker.ts", import.meta.url), {
          type: "module",
        });
        const slot = { w, busy: 0 };
        w.onmessage = (e: MessageEvent<L3Answer>) => this.answer(e.data);
        w.onerror = (e) => {
          e.preventDefault();
          this.fail();
        };
        this.workers.push(slot);
      }
    } catch {
      this.fail();
    }
  }

  private answer(a: L3Answer) {
    const j = this.jobs.get(a.id);
    this.jobs.delete(a.id);
    const slot = this.at.get(a.id);
    if (slot) slot.busy--;
    this.at.delete(a.id);
    this.pump();
    j?.ok(a);
  }

  /** A worker that would not start (often one from before the latest deploy): work here instead. */
  private fail() {
    if (this.broken) return;
    this.broken = true;
    for (const { w } of this.workers) w.terminate();
    this.workers = [];
    this.at.clear();
    const left = [...this.jobs.entries()];
    this.jobs.clear();
    this.queue = [];
    for (const [id, j] of left) void here(id, j.job).then(j.ok);
  }

  private pump() {
    while (this.queue.length) {
      // Two at a time each: one arriving while the other is unpacked.
      const slot = this.workers
        .filter((s) => s.busy < 2)
        .sort((a, b) => a.busy - b.busy)[0];
      if (!slot) return;
      const q = this.queue.shift()!;
      slot.busy++;
      this.at.set(q.id, slot);
      slot.w.postMessage({ id: q.id, ...q.job } satisfies L3Job);
    }
  }

  run(job: Omit<L3Job, "id">): Promise<L3Answer> {
    if (this.closed) return Promise.resolve({ id: 0, error: "closed" });
    const id = ++this.seq;
    if (this.broken) return here(id, job);
    return new Promise((ok) => {
      this.jobs.set(id, { ok, job });
      this.queue.push({ id, job });
      this.pump();
    });
  }

  close() {
    this.closed = true;
    for (const { w } of this.workers) w.terminate();
    this.workers = [];
    for (const [id, j] of this.jobs) j.ok({ id, error: "closed" });
    this.jobs.clear();
    this.queue = [];
  }
}

async function here(id: number, j: Omit<L3Job, "id">): Promise<L3Answer> {
  try {
    const r = await fetch(j.url);
    if (!r.ok) throw new Error(`Radar archive ${r.status}`);
    const file = new Uint8Array(await r.arrayBuffer());
    if (j.what === "motion")
      return { id, motion: readMotion(file), bytes: file.length };
    const mod = (await import("bz2")) as {
      decompress?: (b: Uint8Array, crc?: boolean) => Uint8Array;
    };
    // The package puts itself on `window` when there is one.
    const un =
      mod.decompress ??
      (
        globalThis as unknown as {
          bz2?: { decompress: (b: Uint8Array, crc?: boolean) => Uint8Array };
        }
      ).bz2!.decompress;
    return {
      id,
      scan: readLevel3(file, j.site, (b) => un(b, false), j),
      bytes: file.length,
    };
  } catch (e) {
    return { id, error: e instanceof Error ? e.message : String(e) };
  }
}

export type ReelState = {
  /** 0 to 1 of the scans the film wants now. */
  p: number;
  have: number;
  want: number;
  bytes: number;
  /** Everything wanted is in (or could not be had). */
  full: boolean;
};

const REACH: Record<L3Kind, number> = { ref: 300_000, vel: 200_000 };
/** Scans a second of film, and the most of them a film may hold. */
const RATE: Record<L3Kind, number> = { ref: 2.8, vel: 2.4 };
const MOST: Record<L3Kind, [number, number]> = {
  ref: [120, 60],
  vel: [80, 40],
};

export class Reel {
  private crew = new Crew();
  private film: Film | null = null;
  private lists = new Map<string, Promise<Pick[]>>();
  /** Every scan read so far (null: asked for and could not be had). */
  private scans = new Map<string, L3Scan | null>();
  private asked = new Set<string>();
  private wants: Record<L3Kind, Pick[]> = { ref: [], vel: [] };
  private ready: Record<L3Kind, L3Scan[]> = { ref: [], vel: [] };
  private stamp = 0;
  private bytes = 0;
  private gone = false;
  private waiting: (() => void)[] = [];
  private planning = 0;
  private moved = false;
  turns: Turn[] = [];
  motion: MotionFix[] = [];

  constructor(
    private low: boolean,
    private onChange: (s: ReelState) => void,
  ) {}

  /**
   * Work out what a film needs and fetch what is missing. Called again when its pace, its part
   * of the day or its radar changes: scans already here are used at once.
   */
  async plan(film: Film, vel: "storm" | "all" | "none", ref = true) {
    this.film = film;
    const mine = ++this.stamp;
    this.planning++;
    try {
      this.turns = turns(film, (la, lo) => nearestSites(la, lo, 4));
      const cap = (k: L3Kind) =>
        Math.min(RATE[k], MOST[k][this.low ? 1 : 0] / film.secs);
      const [r, v] = await Promise.all([
        ref ? this.list("ref", film) : Promise.resolve([]),
        vel === "none"
          ? Promise.resolve([])
          : this.list("vel", film, vel === "storm" ? film.storm : undefined),
      ]);
      if (this.gone || mine !== this.stamp) return;
      this.wants = {
        ref: pickScans(film, r, cap("ref")),
        vel: pickScans(
          film,
          v,
          cap("vel"),
          vel === "storm" ? film.storm : undefined,
        ),
      };
      this.sortReady();
      this.fetchAll();
      if (!this.moved) {
        this.moved = true;
        void this.motions(film);
      }
    } finally {
      this.planning--;
      this.tell();
    }
  }

  /** One radar's scans for one hour of one product. */
  private hour(site: string, product: string, h: number): Promise<Pick[]> {
    const p = hourPrefix(site, product, h);
    let got = this.lists.get(p);
    if (!got) {
      got = (async () => {
        for (let tries = 0; tries < 3; tries++)
          try {
            const r = await fetch(`${L3_BUCKET}/?list-type=2&prefix=${p}`);
            if (!r.ok) throw new Error(String(r.status));
            return keysOf(await r.text()).map((k) => ({ ...k, site }));
          } catch {
            if (this.gone) return [];
            await new Promise((ok) => setTimeout(ok, 400 * (tries + 1)));
          }
        return [];
      })();
      this.lists.set(p, got);
    }
    return got;
  }

  private async list(kind: L3Kind, film: Film, only?: [number, number]) {
    const T0 = film.chase.T0;
    const all = await Promise.all(
      this.turns.map(async (turn) => {
        const t = only
          ? {
              ...turn,
              from: Math.max(turn.from, only[0]),
              to: Math.min(turn.to, only[1]),
            }
          : turn;
        if (t.to <= t.from) return [];
        const hours = hoursOf(t, T0);
        // The nearest radar in its sharpest product; an older product, then the next radar, when it was off.
        for (const site of [turn.site, ...turn.alts])
          for (const product of L3_PRODUCTS[kind]) {
            const got = (
              await Promise.all(hours.map((h) => this.hour(site, product, h)))
            ).flat();
            const inside = got.filter(
              (x) => x.time >= T0 + t.from - 420 && x.time <= T0 + t.to + 420,
            );
            if (inside.length) return inside;
          }
        return [];
      }),
    );
    // Turns meet with a little overlap; each scan belongs to one of them.
    const seen = new Set<string>();
    return all
      .flat()
      .filter((x) => !seen.has(x.key) && seen.add(x.key))
      .sort((a, b) => a.time - b.time);
  }

  private fetchAll() {
    const next = [
      ...spread(this.wants.ref).map((p) => ["ref", p] as const),
      ...spread(this.wants.vel).map((p) => ["vel", p] as const),
    ];
    // Reflectivity and velocity arrive side by side, both evenly over the day.
    const half = this.wants.ref.length;
    const mixed: (readonly [L3Kind, Pick])[] = [];
    for (let i = 0; i < Math.max(half, next.length - half); i++) {
      if (i < half) mixed.push(next[i]);
      if (half + i < next.length) mixed.push(next[half + i]);
    }
    for (const [kind, p] of mixed) {
      if (this.asked.has(p.key)) continue;
      this.asked.add(p.key);
      void this.one(kind, p);
    }
  }

  private async one(kind: L3Kind, p: Pick) {
    let a: L3Answer = { id: 0 };
    for (let tries = 0; tries < 2 && !a.scan && !this.gone; tries++)
      a = await this.crew.run({
        url: `${L3_BUCKET}/${p.key}`,
        site: p.site,
        what: "scan",
        reach: REACH[kind],
        thin: this.low ? 2 : 1,
      });
    if (this.gone) return;
    this.bytes += a.bytes ?? 0;
    this.scans.set(p.key, a.scan ?? null);
    this.sortReady();
    this.tell();
  }

  private sortReady() {
    for (const k of ["ref", "vel"] as const)
      this.ready[k] = this.wants[k]
        .map((p) => this.scans.get(p.key))
        .filter((s): s is L3Scan => !!s);
  }

  /** The radar's own estimate of where the storms were heading, a few times through the storms. */
  private async motions(film: Film) {
    const T0 = film.chase.T0;
    const [a, b] = film.storm;
    const n = Math.min(8, Math.max(2, Math.round((b - a) / 2400)));
    const got = await Promise.all(
      Array.from({ length: n }, async (_, i) => {
        const t = a + ((i + 0.5) / n) * (b - a);
        const turn = this.turns.find((x) => t >= x.from && t <= x.to);
        if (!turn) return null;
        const list = await this.hour(
          turn.site,
          "N0S",
          Math.floor((T0 + t) / 3600) * 3600,
        );
        const best = list.reduce<Pick | null>(
          (p, c) =>
            !p || Math.abs(c.time - T0 - t) < Math.abs(p.time - T0 - t) ? c : p,
          null,
        );
        if (!best) return null;
        const r = await this.crew.run({
          url: `${L3_BUCKET}/${best.key}`,
          site: turn.site,
          what: "motion",
        });
        return r.motion ? { ...r.motion, t: best.time - T0 } : null;
      }),
    );
    if (this.gone) return;
    this.motion = got
      .filter((x): x is MotionFix => !!x)
      .sort((x, y) => x.t - y.t);
    this.tell();
  }

  private state(): ReelState {
    const all = [...this.wants.ref, ...this.wants.vel];
    const have = all.filter((p) => this.scans.has(p.key)).length;
    return {
      have,
      want: all.length,
      p: all.length ? have / all.length : this.planning ? 0 : 1,
      bytes: this.bytes,
      full: !this.planning && have === all.length,
    };
  }

  private tell() {
    if (this.gone) return;
    const s = this.state();
    if (s.full) for (const f of this.waiting.splice(0)) f();
    this.onChange(s);
  }

  /** The scans either side of a moment (epoch seconds) that are here now. */
  at(kind: L3Kind, t: number) {
    return between(this.ready[kind], t);
  }

  has(kind: L3Kind) {
    return this.ready[kind].length;
  }

  /** Resolves once everything the film wants is in (a file is never made with scans missing). */
  whole(ms: number): Promise<void> {
    if (this.state().full) return Promise.resolve();
    return new Promise((ok) => {
      const t = setTimeout(ok, ms);
      this.waiting.push(() => {
        clearTimeout(t);
        ok();
      });
    });
  }

  close() {
    this.gone = true;
    this.crew.close();
    for (const f of this.waiting.splice(0)) f();
    this.scans.clear();
    this.ready = { ref: [], vel: [] };
  }
}
