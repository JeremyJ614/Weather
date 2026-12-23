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
  lifePicks,
  pickScans,
  spread,
  turns,
  type MotionFix,
  type Pick,
  type Turn,
} from "@/lib/chasefilm/picks";
import type { Film } from "@/lib/chasefilm/story";
import {
  failure,
  fetchFile,
  pause,
  type L3Answer,
  type L3Job,
} from "./archive";

/**
 * The radar of a chase film (W15): every scan it shows, read from NOAA's public Level III
 * archive straight into the browser (nothing passes through our servers) and kept in memory, so
 * the picture on the map is always the scan of that moment and never one still on its way.
 */
type Job = {
  ok: (a: L3Answer) => void;
  job: Omit<L3Job, "id">;
  /** When it was handed out (0: still in the queue). */
  sent: number;
};
type Hand = {
  busy: number;
  room: number;
  send: (j: L3Job) => void;
  stop: () => void;
};

/** A worker that has not spoken by now is not going to, and one job never takes this long. */
const SILENT = 8_000;
const STUCK = 60_000;

/**
 * A few workers sharing one queue. When they will not start, or stop answering, the page does the
 * same work itself: slower, but the radar always arrives.
 */
class Crew {
  private hands: Hand[] = [];
  private jobs = new Map<number, Job>();
  private queue: number[] = [];
  private at = new Map<number, Hand>();
  private seq = 0;
  private closed = false;
  private spoke = false;
  private own = false;
  private watch: ReturnType<typeof setInterval> | null = null;

  constructor() {
    const n = Math.max(
      2,
      Math.min(4, (navigator.hardwareConcurrency || 4) - 1),
    );
    const born = performance.now();
    try {
      for (let i = 0; i < n; i++) {
        const w = new Worker(new URL("./l3.worker.ts", import.meta.url), {
          type: "module",
        });
        w.onmessage = (e: MessageEvent<L3Answer>) => {
          this.spoke = true;
          if (e.data.id) this.answer(e.data);
        };
        // It would not start (often one from before the latest deploy).
        w.onerror = (e) => {
          e.preventDefault();
          this.page();
        };
        w.onmessageerror = () => this.page();
        this.hands.push({
          busy: 0,
          // Two at a time each: one arriving while the other is unpacked.
          room: 2,
          send: (j) => w.postMessage(j),
          stop: () => w.terminate(),
        });
      }
    } catch {
      this.page();
      return;
    }
    this.watch = setInterval(() => {
      const now = performance.now();
      const old = [...this.jobs.values()].some(
        (j) => j.sent && now - j.sent > STUCK,
      );
      if (old || (!this.spoke && now - born > SILENT)) this.page();
    }, 1500);
  }

  private stopWatch() {
    if (this.watch) clearInterval(this.watch);
    this.watch = null;
  }

  private answer(a: L3Answer) {
    const j = this.jobs.get(a.id);
    this.jobs.delete(a.id);
    const hand = this.at.get(a.id);
    if (hand) hand.busy--;
    this.at.delete(a.id);
    this.pump();
    j?.ok(a);
  }

  /** From here on the page does the work, starting with everything the workers still owe. */
  private page() {
    if (this.own || this.closed) return;
    this.own = true;
    this.stopWatch();
    for (const h of this.hands) h.stop();
    this.hands = [
      {
        busy: 0,
        room: 4,
        send: (j) => void here(j).then((a) => this.answer(a)),
        stop: () => {},
      },
    ];
    this.at.clear();
    this.queue = [...this.jobs.keys()].sort((a, b) => a - b);
    this.pump();
  }

  private pump() {
    while (this.queue.length) {
      const hand = this.hands
        .filter((h) => h.busy < h.room)
        .sort((a, b) => a.busy - b.busy)[0];
      if (!hand) return;
      const id = this.queue.shift()!;
      const j = this.jobs.get(id);
      if (!j) continue;
      hand.busy++;
      j.sent = performance.now();
      this.at.set(id, hand);
      hand.send({ id, ...j.job });
    }
  }

  run(job: Omit<L3Job, "id">): Promise<L3Answer> {
    if (this.closed) return Promise.resolve({ id: 0, error: "closed" });
    const id = ++this.seq;
    return new Promise((ok) => {
      this.jobs.set(id, { ok, job, sent: 0 });
      this.queue.push(id);
      this.pump();
    });
  }

  close() {
    this.closed = true;
    this.stopWatch();
    for (const h of this.hands) h.stop();
    this.hands = [];
    for (const [id, j] of this.jobs) j.ok({ id, error: "closed" });
    this.jobs.clear();
    this.queue = [];
  }
}

async function here(j: L3Job): Promise<L3Answer> {
  const { id } = j;
  try {
    const file = await fetchFile(j.url);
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
    return failure(id, e);
  }
}

export type ReelState = {
  /** 0 to 1 of the scans the film wants now. */
  p: number;
  have: number;
  want: number;
  bytes: number;
  /** Everything wanted is in (or is not in the archive). */
  full: boolean;
  /** The archive is not answering: it is being asked again until it does. */
  trouble: boolean;
};

const REACH: Record<L3Kind, number> = {
  ref: 300_000,
  vel: 200_000,
  top: 300_000,
};
/** Scans a second of film, and the most of them a film may hold. */
const RATE: Record<L3Kind, number> = { ref: 2.8, vel: 2.4, top: 2.2 };
const MOST: Record<L3Kind, [number, number]> = {
  ref: [120, 60],
  vel: [80, 40],
  top: [90, 50],
};
/** Inside this many km a radar can't see how high a storm goes (its dish only tilts so far). */
const BLIND = 55;

export class Reel {
  private crew = new Crew();
  private film: Film | null = null;
  private lists = new Map<string, Promise<Pick[]>>();
  /** Every scan read so far (null: the archive has it only as a broken file, or not at all). */
  private scans = new Map<string, L3Scan | null>();
  private asked = new Set<string>();
  /** Scans the network keeps failing on, and whether the list of them could not be read. */
  private failing = new Set<string>();
  private blind = false;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private wants: Record<L3Kind, Pick[]> = { ref: [], vel: [], top: [] };
  /** The scans through the lives of the tornadoes a film slows down for, until it is timed. */
  private lives = new Map<number, Pick[]>();
  private ready: Record<L3Kind, L3Scan[]> = { ref: [], vel: [], top: [] };
  private stamp = 0;
  private bytes = 0;
  private gone = false;
  private planning = 0;
  private moved = false;
  /** The storms' own motion is still being read (the picture slides along it, so the film waits). */
  private drifting = false;
  turns: Turn[] = [];
  /** The radars the storm heights come from: near, but not right on top of the storms. */
  private high: Turn[] = [];
  motion: MotionFix[] = [];

  constructor(
    private low: boolean,
    private onChange: (s: ReelState) => void,
  ) {}

  /**
   * Work out what a film needs and fetch what is missing. Called again when its pace, its part
   * of the day or its radar changes: scans already here are used at once.
   */
  async plan(
    film: Film,
    vel: "storm" | "all" | "none",
    ref = true,
    tops = false,
  ) {
    this.film = film;
    const mine = ++this.stamp;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.planning++;
    this.tell();
    try {
      this.turns = turns(film, (la, lo) => nearestSites(la, lo, 4));
      if (tops)
        this.high = turns(film, (la, lo) =>
          nearestSites(la, lo, 6)
            .map((x) => (x.km < BLIND ? { ...x, km: x.km + 260 } : x))
            .sort((a, b) => a.km - b.km),
        );
      const cap = (k: L3Kind) =>
        Math.min(RATE[k], MOST[k][this.low ? 1 : 0] / film.secs);
      // To find when a tornado was at its strongest, all of its life is read.
      const lives = film.timed ? [] : film.beats.map((b) => film.torn[b.i]);
      const span: [number, number] = [
        Math.min(film.storm[0], ...lives.map((w) => w.start)),
        Math.max(film.storm[1], ...lives.map((w) => w.end)),
      ];
      const [r, v, h] = await Promise.all([
        ref ? this.list("ref", film) : Promise.resolve([]),
        vel === "none"
          ? Promise.resolve([])
          : this.list("vel", film, vel === "storm" ? span : undefined),
        tops ? this.list("top", film) : Promise.resolve([]),
      ]);
      if (this.gone || mine !== this.stamp) return;
      this.blind = false;
      const was = this.lives;
      this.lives = film.timed ? new Map() : lifePicks(film, v);
      const show = pickScans(
        film,
        v,
        cap("vel"),
        vel === "storm" ? film.storm : undefined,
      );
      const more = [...this.lives.values()].flat();
      this.wants = {
        ref: pickScans(film, r, cap("ref")),
        vel: [
          ...show,
          ...more.filter((p) => !show.some((x) => x.key === p.key)),
        ].sort((a, b) => a.time - b.time),
        top: pickScans(film, h, cap("top")),
      };
      // Read for that only, and not shown: a phone has better uses for the room.
      for (const p of [...was.values()].flat())
        if (!this.wanted("vel", p.key)) {
          this.scans.delete(p.key);
          this.asked.delete(p.key);
        }
      this.sortReady();
      this.fetchAll(film);
      if (!this.moved) {
        this.moved = true;
        this.drifting = true;
        void this.motions(film).finally(() => {
          this.drifting = false;
          this.tell();
        });
      }
    } catch {
      // No list, no radar: the film waits, and the archive is asked again.
      if (this.gone || mine !== this.stamp) return;
      this.blind = true;
      this.retry = setTimeout(
        () => void this.plan(film, vel, ref, tops),
        5_000,
      );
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
        for (let i = 0; ; i++)
          try {
            const text = new TextDecoder().decode(
              await fetchFile(`${L3_BUCKET}/?list-type=2&prefix=${p}`, 15_000),
            );
            return keysOf(text).map((k) => ({ ...k, site }));
          } catch (e) {
            if (this.gone) return [];
            if (i >= 3) {
              this.lists.delete(p);
              throw e;
            }
            await pause(500 * 2 ** i);
          }
      })();
      this.lists.set(p, got);
    }
    return got;
  }

  private async list(kind: L3Kind, film: Film, only?: [number, number]) {
    const T0 = film.chase.T0;
    const all = await Promise.all(
      (kind === "top" ? this.high : this.turns).map(async (turn) => {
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

  private fetchAll(film: Film) {
    // Every kind arrives side by side, each evenly over the day.
    // The ones of the opening picture (the day's best moment) come first.
    const best = film.chase.T0 + film.peak;
    const lines = (["top", "ref", "vel"] as const).map((k) => {
      const first = this.wants[k]
        .slice()
        .sort((a, b) => Math.abs(a.time - best) - Math.abs(b.time - best))
        .slice(0, 2);
      return [
        ...first,
        ...spread(this.wants[k]).filter((p) => !first.includes(p)),
      ].map((p) => [k, p] as const);
    });
    const mixed: (readonly [L3Kind, Pick])[] = [];
    for (let i = 0; i < Math.max(...lines.map((l) => l.length)); i++)
      for (const l of lines) if (l[i]) mixed.push(l[i]);
    for (const [kind, p] of mixed) {
      if (this.asked.has(p.key)) continue;
      this.asked.add(p.key);
      void this.one(kind, p);
    }
  }

  private wanted(kind: L3Kind, key: string) {
    return this.wants[kind].some((p) => p.key === key);
  }

  private async one(kind: L3Kind, p: Pick) {
    let a: L3Answer = { id: 0 };
    for (let i = 0; !this.gone; i++) {
      a = await this.crew.run({
        url: `${L3_BUCKET}/${p.key}`,
        site: p.site,
        what: "scan",
        reach: REACH[kind],
        thin: this.low && kind !== "top" ? 2 : 1,
      });
      // A file that is not there, or broken, stays that way; a network that failed is asked again
      // for as long as the film wants the scan (it does not play without it).
      if (a.scan || !a.again || this.gone) break;
      if (!this.wanted(kind, p.key)) {
        this.asked.delete(p.key);
        this.failing.delete(p.key);
        return;
      }
      if (i > 1) {
        this.failing.add(p.key);
        this.tell();
      }
      await pause(Math.min(8_000, 600 * 2 ** i));
    }
    if (this.gone) return;
    this.failing.delete(p.key);
    this.bytes += a.bytes ?? 0;
    this.scans.set(p.key, a.scan ?? null);
    this.sortReady();
    this.tell();
  }

  private sortReady() {
    for (const k of ["ref", "vel", "top"] as const)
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
        ).catch(() => []);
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
  }

  private state(): ReelState {
    const all = [...this.wants.ref, ...this.wants.vel, ...this.wants.top];
    const have = all.filter((p) => this.scans.has(p.key)).length;
    const busy = this.planning > 0 || this.blind;
    return {
      have,
      want: all.length,
      p: all.length ? have / all.length : busy ? 0 : 1,
      bytes: this.bytes,
      full: !busy && !this.drifting && have === all.length,
      trouble: this.blind || this.failing.size > 0,
    };
  }

  private tell() {
    if (this.gone) return;
    const s = this.state();
    this.onChange(s);
  }

  /** The scans either side of a moment (epoch seconds) that are here now. */
  at(kind: L3Kind, t: number) {
    return between(this.ready[kind], t);
  }

  has(kind: L3Kind) {
    return this.ready[kind].length;
  }

  /** Every scan of a kind that is here, in order. */
  all(kind: L3Kind): readonly L3Scan[] {
    return this.ready[kind];
  }

  /** Every scan through one tornado's life, in order, while the film still has to be timed. */
  life(i: number): L3Scan[] {
    return (this.lives.get(i) ?? [])
      .map((p) => this.scans.get(p.key))
      .filter((s): s is L3Scan => !!s);
  }

  /** The scans about to be needed (the next two of each kind), so they are on the graphics card in time. */
  soon(kind: L3Kind, t: number): L3Scan[] {
    const list = this.ready[kind];
    const i = list.findIndex((s) => s.time > t);
    return i < 0 ? [] : list.slice(i + 1, i + 3);
  }

  close() {
    this.gone = true;
    if (this.retry) clearTimeout(this.retry);
    this.crew.close();
    this.scans.clear();
    this.ready = { ref: [], vel: [], top: [] };
  }
}
