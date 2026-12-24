import {
  after,
  before,
  cutOf,
  cutsFor,
  endOf,
  newestStart,
  piecesOf,
  readPlan,
  stormMode,
  thin,
  tiltNear,
  tiltsOf,
  waitFor,
  LIVE,
  type Cut,
  type Look,
  type Piece,
} from "@/lib/radar/live2";
import type { Moment, Radial } from "@/features/replay/radar/level2/format";
import { decodeRecord, unpack } from "@/features/replay/radar/level2/scan";
import type { Site } from "@/features/replay/radar/level2/sites";
import { buildSweep, type Sweep } from "@/features/replay/radar/level2/sweep";

/** One full turn of the antenna at one tilt. */
export type Turn = {
  id: string;
  /** When the antenna finished it (ms). */
  at: number;
  angle: number;
  sweeps: Partial<Record<Moment, Sweep>>;
};
/** A turn still coming in: drawn as far as its pieces reach. */
export type Part = {
  turn: Turn;
  /** Where the antenna began it, and how far round the pieces go (degrees). */
  from: number;
  deg: number;
  /** How fast the antenna turns (degrees a second). */
  rate: number;
  /** The antenna is making it right now. */
  now: boolean;
};
export type SiteState = {
  phase: "finding" | "live" | "off";
  site: Site | null;
  /** Nearer radars that aren't sending, and when they last did. */
  silent: { site: Site; since: number }[];
  tilts: number[];
  /** The tilt on screen, as this radar's plan has it. */
  tilt: number;
  storm: boolean;
  frames: Turn[];
  part: Part | null;
  /** The tilt the antenna is on, and whether it's the one on screen. */
  antenna: { angle: number; mine: boolean } | null;
  /** When the antenna is back at this tilt (ms). */
  next: number | null;
  /** Frames of the loop still to come. */
  left: number;
  bytes: number;
};
export const EMPTY: SiteState = {
  phase: "finding",
  site: null,
  silent: [],
  tilts: [],
  tilt: 0.5,
  storm: true,
  frames: [],
  part: null,
  antenna: null,
  next: null,
  left: 0,
  bytes: 0,
};

type Vol = {
  n: number;
  at: number;
  cuts: Cut[];
  vcp: number;
  keys: Map<number, string>;
  /** Its newest piece, and when that came. */
  have: number;
  put: number;
  done: boolean;
};
type Making = {
  id: string;
  vol: Vol;
  cut: Cut;
  rays: Map<number, Radial[]>;
  asked: Set<number>;
};

/** Quiet this long, a radar counts as off the air. */
const QUIET = 20 * 60_000;
const LOOP_MS = 40 * 60_000;
const LOOP_MAX = 10;

/** Follows one radar: its newest picture of a tilt, the one being made, and its last 40 minutes. */
export class SiteFeed {
  state: SiteState = EMPTY;
  private look: Look = { tilt: 0.5, want: "long" };
  private ctl = new AbortController();
  private live: Vol | null = null;
  private old = new Map<number, Promise<Vol | null>>();
  /** Turns already read, newest last. */
  private kept = new Map<string, Turn>();
  private making: Making | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Another radar or tilt makes a newer question: answers to an older one are dropped. */
  private quest = 0;
  private asleep = false;
  private heard = 0;

  constructor(private tell: (s: SiteState) => void) {}

  private put(p: Partial<SiteState>) {
    this.state = { ...this.state, ...p };
    this.tell(this.state);
  }
  close() {
    this.quest++;
    this.ctl.abort();
    if (this.timer) clearTimeout(this.timer);
  }

  /** Opens the first of these radars that is on the air, nearest first. */
  async open(near: Site[], look: Look) {
    const q = ++this.quest;
    this.ctl.abort();
    this.ctl = new AbortController();
    if (this.timer) clearTimeout(this.timer);
    this.live = null;
    this.making = null;
    this.old.clear();
    this.kept.clear();
    this.look = look;
    this.put({ ...EMPTY, site: near[0] ?? null, bytes: this.state.bytes });
    const silent: SiteState["silent"] = [];
    for (const site of near) {
      const got = await this.find(site.id).catch(() => null);
      if (q !== this.quest) return;
      if (got && "cuts" in got) {
        this.live = got;
        this.put({ site, silent, phase: "live" });
        this.mark();
        await this.newest(q);
        if (q === this.quest) this.plan();
        return;
      }
      silent.push({ site, since: got?.put ?? 0 });
    }
    this.put({ phase: "off", silent });
  }

  /** Another tilt or measurement of the same radar. */
  async setLook(look: Look) {
    if (look.tilt === this.look.tilt && look.want === this.look.want) return;
    this.look = look;
    if (!this.live) return;
    const q = ++this.quest;
    this.making = null;
    this.put({ frames: [], part: null, left: 0 });
    this.mark();
    await this.newest(q);
    if (q === this.quest) this.plan();
  }

  /** Out of sight it stops asking; back in sight it catches up. */
  sleep(on: boolean) {
    if (on === this.asleep) return;
    this.asleep = on;
    if (this.timer) clearTimeout(this.timer);
    if (!on && this.live) void this.poll();
  }

  /** The last 40 minutes of this tilt, newest first. */
  async loop() {
    const q = this.quest;
    const look = this.look;
    const all: { vol: Vol; cut: Cut; at: number }[] = [];
    const since = Date.now() - LOOP_MS;
    let vol: Vol | null = this.live;
    while (vol && q === this.quest) {
      const v: Vol = vol;
      for (const cut of cutsFor(v.cuts, look).reverse())
        if (cut.to <= v.have || v.done)
          all.push({ vol: v, cut, at: v.at + endOf(v.cuts, cut) * 1000 });
      if (v.at < since) break;
      vol = await this.earlier(v).catch(() => null);
    }
    if (q !== this.quest) return;
    const want = thin(
      all.filter((x) => x.at >= since).reverse(),
      LOOP_MAX,
      (x) => x.at,
    );
    const todo = want.filter((x) => !this.kept.has(this.id(x.vol, x.cut)));
    let left = todo.length;
    const mine = new Set(want.map((x) => this.id(x.vol, x.cut)));
    const show = () => {
      const have = [...this.kept.values()].filter(
        (t) => mine.has(t.id) || this.state.frames.some((f) => f.id === t.id),
      );
      this.put({ frames: have.sort((a, b) => a.at - b.at), left });
    };
    show();
    const lane = async () => {
      for (let x = todo.pop(); x && q === this.quest; x = todo.pop()) {
        await this.whole(x.vol, x.cut).catch(() => null);
        left--;
        if (q === this.quest) show();
      }
    };
    await Promise.all([lane(), lane()]);
  }

  // --- volumes ---------------------------------------------------------------

  private id = (vol: Vol, cut: Cut) =>
    `${this.state.site?.id}-${vol.n}-${cut.elev}`;

  /** A radar's newest volume, or only when it was last heard from if that's long ago. */
  private async find(site: string): Promise<Vol | { put: number } | null> {
    const first = await newestStart(site, this.ctl.signal);
    if (!first) return null;
    if (Date.now() - first.at > QUIET * 2) return { put: first.put };
    const vol = await this.volume(site, first);
    this.add(vol, await piecesOf(site, vol.n, { signal: this.ctl.signal }));
    return Date.now() - vol.put > QUIET ? { put: vol.put } : vol;
  }
  /** A volume from its first piece, which holds its plan. */
  private async volume(site: string, first: Piece): Promise<Vol> {
    if (first.n !== 1) throw new Error(`${site} has no plan for this volume.`);
    const b = await this.bytes(first.key);
    // 24 bytes of title, then a record: its length, then the packed bytes.
    const plan = readPlan(await unpack(b.subarray(28)));
    if (!plan) throw new Error(`${site}'s plan couldn't be read.`);
    return {
      n: first.vol,
      at: first.at,
      ...plan,
      keys: new Map([[1, first.key]]),
      have: 1,
      put: first.put,
      done: false,
    };
  }
  private add(vol: Vol, pieces: Piece[]) {
    for (const p of pieces) {
      if (p.at !== vol.at) continue;
      vol.keys.set(p.n, p.key);
      if (p.n >= vol.have) {
        vol.have = p.n;
        vol.put = p.put;
      }
      if (p.last) vol.done = true;
    }
  }
  /** The volume before this one, if the radar was on the air. */
  private earlier(vol: Vol): Promise<Vol | null> {
    const n = before(vol.n);
    let p = this.old.get(n);
    if (!p) {
      const site = this.state.site!.id;
      p = piecesOf(site, n, { max: 1, signal: this.ctl.signal }).then(
        async ([first]) => {
          if (!first || first.at >= vol.at || vol.at - first.at > QUIET)
            return null;
          const v = await this.volume(site, first);
          v.done = true;
          v.have = v.cuts.at(-1)?.to ?? 1;
          return v;
        },
      );
      this.old.set(n, p);
      p.catch(() => this.old.delete(n));
    }
    return p;
  }

  // --- pieces ----------------------------------------------------------------

  private async bytes(key: string) {
    const r = await fetch(`${LIVE}/${key}`, { signal: this.ctl.signal });
    if (!r.ok) throw new Error(`The live radar feed answered ${r.status}.`);
    const b = new Uint8Array(await r.arrayBuffer());
    this.heard += b.length;
    return b;
  }
  private piece = async (key: string) =>
    decodeRecord((await this.bytes(key)).subarray(4));

  /** An older volume's keys for one turn (their last letter can't be guessed). */
  private async keysOf(vol: Vol, cut: Cut) {
    if (vol.keys.has(cut.from) && vol.keys.has(cut.to)) return;
    const stem = vol.keys.get(1)!.slice(0, -5);
    this.add(
      vol,
      await piecesOf(this.state.site!.id, vol.n, {
        after: `${stem}${String(cut.from).padStart(3, "0")}`,
        max: cut.to - cut.from + 1,
        signal: this.ctl.signal,
      }),
    );
  }

  private made(id: string, rays: Radial[]): Turn {
    const sweeps: Turn["sweeps"] = {};
    for (const m of ["REF", "VEL", "RHO"] as Moment[]) {
      const s = rays.some((r) => r.moments[m]) ? buildSweep(rays, m) : null;
      if (s) sweeps[m] = s;
    }
    return {
      id,
      at: rays[rays.length - 1].time,
      angle: rays[rays.length >> 1].angle,
      sweeps,
    };
  }
  private keep(t: Turn) {
    this.kept.set(t.id, t);
    while (this.kept.size > LOOP_MAX + 4)
      this.kept.delete(this.kept.keys().next().value!);
    return t;
  }

  /** One finished turn, for the loop. */
  private async whole(vol: Vol, cut: Cut) {
    const id = this.id(vol, cut);
    const had = this.kept.get(id);
    if (had) return had;
    await this.keysOf(vol, cut);
    const keys = [];
    for (let n = cut.from; n <= cut.to; n++) keys.push(vol.keys.get(n));
    const rays = (
      await Promise.all(keys.map((k) => (k ? this.piece(k) : [])))
    ).flat();
    return rays.length > 200 ? this.keep(this.made(id, rays)) : null;
  }

  // --- the newest picture ------------------------------------------------------

  /** The newest finished turn of this look, drawn as its pieces come. */
  private async newest(q: number) {
    let vol: Vol | null = this.live;
    for (let i = 0; vol && i < 3; i++) {
      const v: Vol = vol;
      const cut = cutsFor(v.cuts, this.look)
        .filter((c) => c.to <= v.have)
        .at(-1);
      if (cut) {
        const had = this.kept.get(this.id(v, cut));
        if (had) this.put({ frames: [had] });
        else {
          await this.keysOf(v, cut);
          if (q === this.quest) this.make(v, cut);
        }
        return;
      }
      vol = await this.earlier(v).catch(() => null);
      if (q !== this.quest) return;
    }
    this.follow();
  }

  /** Reads what there is of a turn; called again as more arrives. */
  private make(vol: Vol, cut: Cut) {
    const id = this.id(vol, cut);
    if (this.making?.id !== id)
      this.making = { id, vol, cut, rays: new Map(), asked: new Set() };
    const mk = this.making;
    for (let n = cut.from; n <= Math.min(cut.to, vol.have); n++) {
      const key = vol.keys.get(n);
      if (!key || mk.asked.has(n)) continue;
      mk.asked.add(n);
      this.piece(key).then(
        (rays) => {
          mk.rays.set(n, rays);
          if (this.making === mk) this.grew(mk);
        },
        // Asked again when the feed is next read.
        () => mk.asked.delete(n),
      );
    }
  }
  private grew(mk: Making) {
    const { cut } = mk;
    const rays: Radial[] = [];
    let n = cut.from;
    for (let r = mk.rays.get(n); r; r = mk.rays.get(++n)) rays.push(...r);
    if (rays.length < 20) return;
    const turn = this.made(mk.id, rays);
    if (n > cut.to) {
      this.making = null;
      this.keep(turn);
      const frames = [
        ...this.state.frames.filter((f) => f.id !== turn.id),
        turn,
      ]
        .sort((a, b) => a.at - b.at)
        .slice(-LOOP_MAX - 2);
      this.put({ frames, part: null, bytes: this.heard });
      this.follow();
      return;
    }
    this.put({
      part: {
        turn,
        from: rays[0].az,
        deg: Math.min(360, rays.length * rays[0].width),
        rate: cut.rate,
        now: mk.vol === this.live && mk.vol.have < cut.to,
      },
      bytes: this.heard,
    });
  }
  /** Goes on with the turn being read, or starts on a newer one. */
  private follow() {
    const vol = this.live;
    if (!vol) return;
    if (this.making) return this.make(this.making.vol, this.making.cut);
    const cut = cutsFor(vol.cuts, this.look)
      .filter((c) => c.from <= vol.have)
      .at(-1);
    if (!cut) return;
    const id = this.id(vol, cut);
    if (!this.state.frames.some((f) => f.id === id)) this.make(vol, cut);
  }

  // --- keeping up --------------------------------------------------------------

  private plan() {
    if (this.timer) clearTimeout(this.timer);
    if (this.asleep) return;
    // Every few seconds while the antenna is on this tilt or nearly back to it.
    const soon =
      this.state.antenna?.mine ||
      (this.state.next ?? Infinity) - Date.now() < 12_000;
    this.timer = setTimeout(() => void this.poll(), soon ? 2500 : 5000);
  }
  private async poll() {
    const q = this.quest;
    const vol = this.live;
    const site = this.state.site?.id;
    if (!vol || !site) return;
    try {
      const away = Date.now() - vol.put;
      if (away > QUIET / 4) {
        // Back after a while: the newest volume is somewhere else.
        const got = await this.find(site);
        if (q !== this.quest) return;
        if (got && "cuts" in got) this.live = got;
        else if (away > QUIET) this.put({ phase: "off" });
      } else {
        const last = vol.keys.get(vol.have);
        const more = await piecesOf(site, vol.n, {
          after: last,
          signal: this.ctl.signal,
        });
        if (q !== this.quest) return;
        this.add(vol, more);
        if (vol.done || (!more.length && away > 15_000)) {
          const [first] = await piecesOf(site, after(vol.n), {
            max: 1,
            signal: this.ctl.signal,
          });
          if (first && first.at > vol.at && q === this.quest) {
            const next = await this.volume(site, first);
            this.add(
              next,
              await piecesOf(site, next.n, { signal: this.ctl.signal }),
            );
            if (q !== this.quest) return;
            // A turn cut short by the change of volume is let go.
            if (this.making && !vol.done) this.making = null;
            this.old.set(vol.n, Promise.resolve(vol));
            this.live = next;
          }
        }
      }
      if (q !== this.quest) return;
      this.mark();
      this.follow();
    } catch {
      /* asked again in a few seconds */
    }
    if (q === this.quest) this.plan();
  }
  /** Where the antenna is, and when it's back at this tilt. */
  private mark() {
    const vol = this.live;
    if (!vol) return;
    const now = cutOf(vol.cuts, vol.have + 1);
    const mine = !!now && cutsFor(vol.cuts, this.look).includes(now);
    this.put({
      tilts: tiltsOf(vol.cuts),
      tilt: tiltNear(vol.cuts, this.look.tilt),
      storm: stormMode(vol.vcp),
      antenna: now ? { angle: now.angle, mine } : null,
      next: mine
        ? null
        : vol.put + waitFor(vol.cuts, vol.have, this.look) * 1000,
      bytes: this.heard,
    });
  }
}
