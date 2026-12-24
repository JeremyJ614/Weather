import type { Flow } from "@/lib/targetfilm/flow";
import {
  TILE,
  between,
  closeUp,
  regionOf,
  scanTimes,
  type Region,
} from "@/lib/targetfilm/sky";
import type { TFilm } from "@/lib/targetfilm/story";
import type { DayAnswer, DayJob } from "./day";

/** One picture of the radar: palette indices (dBZ = -32 + index / 2), nothing where it is null. */
export type Sheet = { key: string; region: Region; data: Uint8Array | null };
/** The two pictures a moment lies between, how far along it is, and the storms' way across. */
export type Pair = { a: Sheet; b: Sheet; k: number; flow: Flow | null };

type Tier = "low" | "mid" | "high";
type Body = DayJob extends infer J
  ? J extends DayJob
    ? Omit<J, "id">
    : never
  : never;

/** Pictures on their way at once, and how far apart two may be for their storms to be followed. */
const LANES = 4;
const FOLLOW = 65 * 60_000;
/** The fastest a storm is taken to go, km an hour. */
const FAST = 130;
const WORLD = 40075.016686;

/**
 * The day's radar for one film: every picture it stops at, loaded before it plays. A change of
 * speed keeps what it already has.
 */
export class DayReel {
  have = 0;
  want = 0;
  /** Nothing left to wait for, and whether the archive let too much of it down. */
  full = true;
  trouble = false;
  region: Region | null = null;
  private times: number[] = [];
  private sheets = new Map<string, Sheet>();
  private flows = new Map<string, Flow | null>();
  private patches: (Sheet | null)[] = [];
  private asked = new Set<string>();
  private plan_ = 0;
  private w: Worker | null = null;
  private page = false;
  private seq = 0;
  private jobs = new Map<
    number,
    { body: Body; ok: (a: Omit<DayAnswer, "id">) => void }
  >();

  constructor(private say: () => void) {}

  get p() {
    return this.want ? this.have / this.want : 1;
  }

  async plan(f: TFilm, tier: Tier, on: boolean) {
    const turn = ++this.plan_;
    const region = regionOf(f, tier);
    const times = on ? scanTimes(f, tier) : [];
    const name = (r: Region, t: number) =>
      `${r.z}/${r.x}/${r.y}/${r.nx}x${r.ny}@${t}`;
    this.region = region;
    this.times = times;
    const close = on ? f.lanes.map((_, i) => closeUp(f, i)) : [];
    const list = [
      ...times.map((t) => ({ key: name(region, t), region, t })),
      ...close.flatMap((c) =>
        c ? [{ key: name(c.region, c.t), region: c.region, t: c.t }] : [],
      ),
    ];
    this.patches = close.map((c) =>
      c ? { key: name(c.region, c.t), region: c.region, data: null } : null,
    );
    const keys = new Set(list.map((x) => x.key));
    const old = [...this.sheets.keys()].filter((k) => !keys.has(k));
    for (const k of old) this.sheets.delete(k);
    if (old.length) void this.ask({ what: "drop", keys: old });
    this.asked = new Set(this.sheets.keys());
    this.want = keys.size;
    this.have = this.sheets.size;
    this.trouble = false;
    this.full = false;
    const mine = () => turn === this.plan_;
    let lost = 0;
    const next = list.filter((x) => !this.asked.has(x.key));
    const lane = async () => {
      for (let j = next.shift(); j && mine(); j = next.shift()) {
        if (this.asked.has(j.key)) continue;
        this.asked.add(j.key);
        const got = await this.ask({ what: "frame", ...j });
        if (!mine()) return;
        if (!got.data) lost++;
        this.sheets.set(j.key, {
          key: j.key,
          region: j.region,
          data: got.data ?? null,
        });
        this.have = this.sheets.size;
        // A few holes are bridged by their neighbours; more than that is said.
        this.trouble = lost > Math.max(2, keys.size * 0.2);
        this.say();
      }
    };
    await Promise.all(Array.from({ length: LANES }, lane));
    if (!mine()) return;
    this.patches = this.patches.map((x) => (x && this.sheets.get(x.key)) || x);
    this.times = times.filter((t) => this.sheets.get(name(region, t))?.data);
    await Promise.all(
      this.times.slice(1).map(async (t, i) => {
        const a = name(region, this.times[i]);
        const b = name(region, t);
        const id = `${a}>${b}`;
        const gap = t - this.times[i];
        if (gap > FOLLOW || this.flows.has(id)) return;
        const lat = midLat(region);
        const kmPx = (WORLD * Math.cos(lat)) / (TILE * 2 ** region.z);
        const most = ((gap / 3_600_000) * FAST) / kmPx;
        const got = await this.ask({ what: "flow", a, b, most });
        this.flows.set(id, got.flow ?? null);
      }),
    );
    if (!mine()) return;
    this.full = true;
    this.say();
  }

  /** The radar at a moment (ms). */
  at(t: number): Pair | null {
    const r = this.region;
    const q = between(this.times, t);
    if (!q || !r) return null;
    const key = (i: number) =>
      `${r.z}/${r.x}/${r.y}/${r.nx}x${r.ny}@${this.times[i]}`;
    const a = this.sheets.get(key(q.i));
    const b = this.sheets.get(key(q.j));
    if (!a || !b) return null;
    return { a, b, k: q.k, flow: this.flows.get(`${a.key}>${b.key}`) ?? null };
  }
  /** The time of the scan a moment shows (the nearer of the two). */
  scan(t: number): number | null {
    const q = between(this.times, t);
    return q ? this.times[q.k < 0.5 ? q.i : q.j] : null;
  }
  /** The sharp picture of the storm that came closest to a target. */
  patch(lane: number): Sheet | null {
    const s = this.patches[lane];
    return s?.data ? s : null;
  }

  close() {
    this.plan_++;
    this.w?.terminate();
    this.w = null;
    this.jobs.clear();
  }

  /* ---------- The worker, or the page in its place */

  private ask(body: Body): Promise<Omit<DayAnswer, "id">> {
    this.start();
    return new Promise((ok) => {
      const id = ++this.seq;
      if (this.w) {
        this.jobs.set(id, { body, ok });
        this.w.postMessage({ id, ...body } as DayJob);
      } else void this.here(body).then(ok);
    });
  }
  private async here(body: Body) {
    const { work } = await import("./day");
    return work({ id: 0, ...body } as DayJob).catch((e: unknown) => ({
      error: String(e),
    }));
  }
  private start() {
    if (this.w || this.page) return;
    if (
      typeof Worker === "undefined" ||
      typeof OffscreenCanvas === "undefined"
    ) {
      this.page = true;
      return;
    }
    let spoke = false;
    const over = () => {
      if (this.page) return;
      // From here on the page does the work, starting with everything the worker still owes.
      this.page = true;
      this.w?.terminate();
      this.w = null;
      const owed = [...this.jobs.values()];
      this.jobs.clear();
      for (const j of owed) void this.here(j.body).then(j.ok);
    };
    try {
      this.w = new Worker(new URL("./day.worker.ts", import.meta.url), {
        type: "module",
      });
    } catch {
      this.page = true;
      return;
    }
    this.w.onmessage = (e: MessageEvent<DayAnswer>) => {
      spoke = true;
      const { id, ...got } = e.data;
      const j = this.jobs.get(id);
      this.jobs.delete(id);
      j?.ok(got);
    };
    this.w.onerror = over;
    setTimeout(() => {
      if (!spoke && this.w) over();
    }, 6_000);
  }
}

const midLat = (r: Region) =>
  Math.atan(Math.sinh(Math.PI * (1 - (2 * (r.y + r.ny / 2)) / 2 ** r.z)));
