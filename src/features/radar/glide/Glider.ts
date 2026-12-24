import {
  coverFor,
  covers,
  nearest,
  slotOf,
  type Cover,
  type View,
  xOf,
  yOf,
} from "@/lib/radar/glide";
import type { Cells, Flow } from "@/lib/targetfilm/flow";
import { wayBetween } from "./helper";
import type { Painter } from "./GlideLayer";

/**
 * Plays radar pictures as one moving sky (upgrade 7.3). It loads what the next moments need, has
 * the way the storms went worked out between each two pictures, and moves a playhead through time.
 * A picture that wouldn't load is stepped over; when the network is behind, time waits.
 */
export type Reel<S> = {
  key: string;
  /** When each real picture was made (ms), oldest first. */
  times: number[];
  /** The deepest tiles there are; 0 when a picture fits every view. */
  top: number;
  load: (i: number, c: Cover) => Promise<S>;
  /** The furthest a storm goes between two pictures, in dots of a picture. */
  most: (gap: number, c: Cover) => number;
};
export type Told = {
  /** The first round is here and on the map. */
  up: boolean;
  /** Pictures ready, of the ones this needs. */
  have: number;
  need: number;
  /** Time stands still until the next picture is here. */
  wait: boolean;
  /** The last picture has been reached and there is nothing after it. */
  ended: boolean;
  /** Nothing could be read at all. */
  failed: boolean;
  /** This phone can't keep up: the page goes back to plain steps. */
  tired: boolean;
};
type Mp = {
  getBounds: () => {
    getWest: () => number;
    getSouth: () => number;
    getEast: () => number;
    getNorth: () => number;
  };
  getZoom: () => number;
  getContainer: () => HTMLElement;
  on: (e: "moveend", f: () => void) => void;
  off: (e: "moveend", f: () => void) => void;
};
/** The pictures for one view of the map. */
type Gen<S> = {
  cover: Cover;
  /** By the picture's own time, so a refreshed list keeps what is here; null: it wouldn't load. */
  sheets: Map<number, S | null>;
  busy: Set<number>;
  flows: Map<string, Flow | null>;
  /** Everything a loop needs is here. */
  whole: boolean;
  dead: boolean;
};

/** Pictures further apart than this aren't one motion: the first stays until the second. */
const APART = 26 * 60_000;
/** The newest picture stays this long before the loop starts over. */
const HOLD = 1300;
const FADE = 200;

export class Glider<S extends { cells: Cells }> {
  t = 0;
  playing = false;
  private reel: Reel<S> | null = null;
  private gen: Gen<S> | null = null;
  /** The pictures of a new view, until they can take over. */
  private next: Gen<S> | null = null;
  private raf = 0;
  private last = 0;
  private drew = 0;
  /** Storm milliseconds per real one. */
  private rate = 0;
  private held = 0;
  /** A loop's first round is here: until then the page's own picture stays on the map. */
  private begun = false;
  private away = { unseen: false, lent: false };
  private asleep = false;
  private told = "";
  private slow = { n: 0, ms: 0 };

  constructor(
    private map: Mp,
    private painter: Painter<S>,
    private o: {
      /** Least milliseconds between two frames. */
      gap: number;
      /** Glide between pictures, or step from one to the next. */
      smooth: boolean;
      /** Pictures kept ready ahead of the playhead; none: the whole reel, played round and round. */
      ahead?: number;
      tick: (t: number) => void;
      tell: (s: Told) => void;
    },
  ) {
    map.on("moveend", this.moved);
    painter.lost = () => {
      this.clear(this.gen);
      this.clear(this.next);
      this.next = null;
      this.gen = this.reel && this.fresh();
      setTimeout(() => this.pump(), 0);
    };
  }
  private get loop() {
    return this.o.ahead === undefined;
  }

  /** Another set of pictures, or a newer list of the same ones (a loop in motion plays on). */
  open(reel: Reel<S>, t?: number) {
    const same = this.reel?.key === reel.key;
    if (!same) {
      this.clear(this.next);
      this.clear(this.gen);
      this.next = this.gen = null;
      this.begun = !this.loop;
      this.held = 0;
    }
    this.reel = reel;
    const last = reel.times.at(-1) ?? 0;
    this.t = Math.max(
      reel.times[0] ?? 0,
      Math.min(last, t ?? (same && this.playing ? this.t : last)),
    );
    this.gen ??= this.fresh();
    this.gen.whole &&= this.all(this.gen);
    this.pump();
    this.paint();
  }
  /** `rate`: storm minutes a second. */
  play(rate: number) {
    this.rate = rate * 60;
    if (this.playing) return;
    this.playing = true;
    this.held = this.last = 0;
    if (this.loop && this.t >= (this.reel?.times.at(-1) ?? 0))
      this.held = HOLD * 0.6;
    this.pump();
    this.run();
  }
  /** Stops on the real picture nearest to now and says which. */
  pause() {
    this.playing = false;
    cancelAnimationFrame(this.raf);
    const { reel } = this;
    if (!reel?.times.length) return 0;
    this.t = reel.times[nearest(reel.times, this.t)];
    this.held = 0;
    this.pump();
    this.paint();
    this.o.tick(this.t);
    return this.t;
  }
  seek(t: number) {
    this.t = t;
    this.held = 0;
    this.pump();
    this.paint();
  }
  set(o: { gap?: number; smooth?: boolean }) {
    Object.assign(this.o, o);
    const g = this.gen;
    if (g && o.smooth) {
      g.whole = false;
      for (const t of g.sheets.keys()) this.link(g, t);
      this.arrived(g);
    }
    this.paint();
  }
  /** Out of sight: neither drawn nor loaded. */
  sleep(on: boolean) {
    this.away.unseen = on;
    this.rest();
  }
  /** A share has the map: this lets go of it, and takes it back where it was. */
  lend(on: boolean) {
    this.away.lent = on;
    if (on) this.painter.show(null, null, 0, null, 0);
    this.rest();
    if (!on) this.paint();
  }
  private rest() {
    const on = this.away.unseen || this.away.lent;
    if (this.asleep === on) return;
    this.asleep = on;
    if (on) return cancelAnimationFrame(this.raf);
    this.last = 0;
    this.moved();
    this.pump();
    if (this.playing) this.run();
  }
  close() {
    this.map.off("moveend", this.moved);
    cancelAnimationFrame(this.raf);
    this.playing = false;
    this.clear(this.gen);
    this.clear(this.next);
    this.gen = this.next = this.reel = null;
    this.painter.show(null, null, 0, null, 0);
  }

  private view(): View {
    const b = this.map.getBounds();
    const box = this.map.getContainer();
    return {
      box: [
        xOf(b.getWest()),
        yOf(Math.min(80, b.getNorth())),
        xOf(b.getEast()),
        yOf(Math.max(-80, b.getSouth())),
      ],
      zoom: this.map.getZoom(),
      w: box.clientWidth,
      h: box.clientHeight,
    };
  }
  private fresh(): Gen<S> {
    return {
      cover: coverFor(this.view(), this.reel?.top || 8),
      sheets: new Map(),
      busy: new Set(),
      flows: new Map(),
      whole: false,
      dead: false,
    };
  }
  private clear(g: Gen<S> | null) {
    if (!g) return;
    g.dead = true;
    for (const s of g.sheets.values()) if (s) this.painter.drop(s);
    g.sheets.clear();
  }
  private moved = () => {
    const { reel, gen } = this;
    if (!reel?.top || !gen || this.asleep) return;
    const v = this.view();
    if (covers((this.next ?? gen).cover, v, reel.top)) return;
    this.clear(this.next);
    this.next = covers(gen.cover, v, reel.top) ? null : this.fresh();
    this.pump();
  };

  /** The times of the two pictures around a moment, past any that wouldn't load (0: none). */
  private pair(g: Gen<S>, t: number): [number, number] {
    const { times } = this.reel!;
    let i = slotOf(times, t);
    while (i > 0 && g.sheets.get(times[i]) === null) i--;
    let j = i + 1;
    while (j < times.length && g.sheets.get(times[j]) === null) j++;
    return [times[i], times[j] ?? 0];
  }
  /**
   * The pictures on the map this moment, how far between them it is, and the square they cover:
   * what the inspector lens and the live key go by (7.4).
   */
  look() {
    const { gen, reel } = this;
    if (!gen || !reel?.times.length) return null;
    const [i, j] = this.pair(gen, this.t);
    const b = (j && gen.sheets.get(j)) || null;
    return {
      a: gen.sheets.get(i) ?? null,
      b,
      f: b ? Math.max(0, Math.min(1, (this.t - i) / (j - i))) : 0,
      cover: gen.cover,
      /** The scans that are in memory. */
      have: [...gen.sheets].flatMap(([t, x]) => (x ? [t] : [])),
    };
  }
  /** Every picture of a loop is here, and the way between each two of them. */
  private all(g: Gen<S>) {
    const { times } = this.reel!;
    return (
      times.some((t) => g.sheets.get(t)) &&
      times.every((t) => {
        if (!g.sheets.has(t)) return false;
        const [i, j] = this.pair(g, t);
        return (
          !this.o.smooth || !j || !g.sheets.get(i) || g.flows.has(`${i}-${j}`)
        );
      })
    );
  }
  private ready(g: Gen<S>, t: number) {
    const [i, j] = this.pair(g, t);
    if (!g.sheets.get(i)) return false;
    if (!this.playing || !j) return true;
    return !!g.sheets.get(j) && (!this.o.smooth || g.flows.has(`${i}-${j}`));
  }
  /** What to load, the most needed first. */
  private wanted(g: Gen<S>) {
    const { times } = this.reel!;
    const n = times.length;
    const { ahead } = this.o;
    if (!this.playing) {
      const at = nearest(times, this.t);
      // The neighbors too, so a step either way is there at once.
      return ahead === undefined
        ? [at]
        : [at, at + 1, at - 1].filter((i) => i >= 0 && i < n);
    }
    const i = times.indexOf(this.pair(g, this.t)[0]);
    if (ahead === undefined)
      return Array.from({ length: n }, (_, k) => (i + k) % n);
    return Array.from({ length: ahead + 1 }, (_, k) => i + k).filter(
      (k) => k < n,
    );
  }
  private pump() {
    const { reel } = this;
    const g = this.next ?? this.gen;
    if (!reel?.times.length || !g || this.asleep) return;
    const want = this.wanted(g).map((i) => [i, reel.times[i]]);
    for (const [i, t] of want) {
      if (g.busy.size >= 2) break;
      if (g.sheets.has(t) || g.busy.has(t)) continue;
      g.busy.add(t);
      reel
        .load(i, g.cover)
        .catch(() => null)
        .then((s) => {
          g.busy.delete(t);
          if (g.dead || !this.reel) return void (s && this.painter.drop(s));
          g.sheets.set(t, s);
          if (s) this.painter.prime?.(s);
          this.link(g, t);
          this.arrived(g);
        });
    }
    this.trim(g);
    const have = want.filter(([, t]) => g.sheets.has(t)).length;
    this.say({
      have,
      need: want.length,
      failed:
        have > 0 &&
        have === want.length &&
        !want.some(([, t]) => g.sheets.get(t)),
    });
  }
  /** The way between a new picture and the ones beside it. */
  private link(g: Gen<S>, at: number) {
    if (!this.o.smooth) return;
    const { most } = this.reel!;
    for (const [i, j] of [this.pair(g, at), this.pair(g, at - 1)]) {
      const [a, b] = [g.sheets.get(i), g.sheets.get(j)];
      const k = `${i}-${j}`;
      if (!a || !b || g.flows.has(k)) continue;
      if (j - i > APART) {
        g.flows.set(k, null);
        continue;
      }
      wayBetween(a.cells, b.cells, most(j - i, g.cover))
        .catch(() => null)
        .then((f) => {
          if (g.dead) return;
          g.flows.set(k, f);
          this.arrived(g);
        });
    }
  }
  private arrived(g: Gen<S>) {
    if (this.loop && !g.whole && this.all(g)) {
      g.whole = true;
      if (g === this.gen) this.begun = true;
    }
    // A new view takes over once it can go on from this very moment.
    if (
      g === this.next &&
      (this.loop && this.playing ? g.whole : this.ready(g, this.t))
    ) {
      this.clear(this.gen);
      this.gen = g;
      this.next = null;
    }
    this.pump();
    if (!this.playing) this.paint();
  }
  /** What the playhead has left behind goes. */
  private trim(g: Gen<S>) {
    const { ahead } = this.o;
    const { times } = this.reel!;
    if (ahead !== undefined && g.sheets.size < ahead + 8) return;
    const i = slotOf(times, this.t);
    const from = ahead === undefined ? times[0] : times[Math.max(0, i - 3)];
    const to =
      ahead === undefined
        ? Infinity
        : times[Math.min(times.length - 1, i + ahead + 3)];
    for (const [k, s] of g.sheets)
      if (k < from || k > to) {
        if (s) this.painter.drop(s);
        g.sheets.delete(k);
        for (const f of g.flows.keys())
          if (f.startsWith(`${k}-`) || f.endsWith(`-${k}`)) g.flows.delete(f);
      }
  }
  private say(s: Partial<Told>) {
    const full: Told = {
      up: this.begun,
      have: 0,
      need: 0,
      wait: false,
      ended: false,
      failed: false,
      tired: false,
      ...s,
    };
    const key = JSON.stringify(full);
    if (key === this.told) return;
    this.told = key;
    this.o.tell(full);
  }

  private run() {
    cancelAnimationFrame(this.raf);
    const tick = (now: number) => {
      if (!this.playing || this.asleep) return;
      this.raf = requestAnimationFrame(tick);
      if (now - this.drew < this.o.gap - 3) return;
      const dt = this.last ? Math.min(120, now - this.last) : 0;
      this.watch(now - this.drew);
      this.last = this.drew = now;
      this.step(dt);
      this.paint();
    };
    this.raf = requestAnimationFrame(tick);
  }
  private step(dt: number) {
    const { reel, gen } = this;
    if (!reel?.times.length || !gen) return;
    const end = reel.times[reel.times.length - 1];
    // A loop only moves once all of it is here.
    if (this.loop && !gen.whole) {
      this.last = 0;
      return this.pump();
    }
    if (this.held > 0) {
      this.held -= dt;
      if (this.held > 0) return;
      this.t = reel.times[0];
      this.held = 0;
      this.o.tick(this.t);
      return;
    }
    const to = Math.min(end, this.t + dt * this.rate);
    if (!this.ready(gen, to)) {
      this.last = 0;
      this.pump();
      return this.say({ wait: true });
    }
    const was = slotOf(reel.times, this.t);
    this.t = to;
    this.o.tick(to);
    if (!this.loop && slotOf(reel.times, to) !== was) this.pump();
    if (to < end) return;
    if (this.loop) this.held = HOLD;
    else {
      this.playing = false;
      this.say({ ended: true });
    }
  }
  private paint() {
    const { reel, gen } = this;
    if (!reel?.times.length || !gen || !this.begun || this.away.lent) return;
    const [i, j] = this.pair(gen, this.t);
    const a = gen.sheets.get(i) ?? null;
    // Until the picture asked for is here, the last one stays.
    if (!a) return;
    const flow = j ? gen.flows.get(`${i}-${j}`) : null;
    const b = j ? (gen.sheets.get(j) ?? null) : null;
    const gap = j ? j - i : 0;
    let k = gap ? Math.max(0, Math.min(1, (this.t - i) / gap)) : 0;
    let first = a;
    if (!this.o.smooth || !b || flow === undefined || gap > APART) {
      if (!this.playing && b && k > 0.5) first = b;
      k = 0;
    }
    this.painter.show(first, b, k, flow ?? null, this.breath(reel.times[0]));
  }
  /** Round the end of a loop: a quick breath out, then the oldest picture breathes in. */
  private breath(start: number) {
    if (!this.playing || !this.loop || !this.o.smooth || !this.rate) return 1;
    if (this.held > 0) return Math.min(1, this.held / FADE);
    return Math.min(1, 0.15 + (this.t - start) / this.rate / FADE);
  }
  /** Keeps an eye on how long frames take, and asks for fewer when the phone falls behind. */
  private watch(ms: number) {
    if (ms > 400) return;
    this.slow.n++;
    this.slow.ms += ms;
    if (this.slow.n < 50) return;
    const mean = this.slow.ms / this.slow.n;
    this.slow = { n: 0, ms: 0 };
    if (mean < Math.max(30, this.o.gap * 1.7)) return;
    if (this.o.gap < 48) this.o.gap = this.o.gap < 30 ? 33 : 50;
    else if (mean > 110) this.say({ tired: true });
  }
}
