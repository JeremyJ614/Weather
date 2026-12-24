import type { Tier } from "@/features/tv/core";
import { alpha, type HudCtx } from "@/features/tv/scenes/video/clip";
import { layOf } from "@/features/chasefilm/hud";
import { clamp01, lerp } from "@/lib/chasefilm/story";
import { NEAR_MI } from "@/lib/chase/verify";
import {
  blipsOf,
  chance,
  countOf,
  dayLine,
  flaps,
  linesNear,
  reachOf,
  rivals,
  slicesOf,
  type Blip,
  type DayLine,
  type Slice,
} from "@/lib/targetfilm/board";
import {
  partAt,
  timeAt,
  type Part,
  type Spot,
  type Step,
  type TFilm,
} from "@/lib/targetfilm/story";
import { Backdrop, type Flash } from "./Backdrop";
import * as B from "./boards";
import * as H from "./hud";
import {
  TAU,
  back,
  easeIO,
  pop,
  ramp,
  rankBadge,
  rgb,
  type TLook,
} from "./ink";
import { Player } from "./Player";

/** What the Social Corner can change while it plays. */
export type DataOpts = {
  /** The storm behind the numbers, or a plain dark sky. */
  sky: "storm" | "plain";
  /** Whether each retarget says why. */
  why: boolean;
  /** How far out the scopes look, miles. 0: far enough for the closest storm. */
  reach: number;
};

type Pt = { x: number; y: number };
type LaneNow = {
  lane: number;
  /** The spot its board shows, and the one before while its numbers roll. */
  spot: Spot;
  from: Spot | null;
  step: Step | null;
  age: number;
  /** A move is told on the whole board: how far that has opened. */
  grow: number;
};

/** A spark leaves the timeline this long before it lands on a scope, in shares of the film. */
const FLY = 0.016;
const LINES = "/geo/us-lines.json";
let borders: Promise<[number, number][][]> | null = null;
/** State borders and the coast, once for the page. */
const readBorders = () =>
  (borders ??= fetch(LINES)
    .then(async (r) => {
      if (!r.ok) throw new Error(`Borders ${r.status}`);
      const j = (await r.json()) as {
        features: { geometry: { coordinates: [number, number][][] } }[];
      };
      return j.features.flatMap((f) => f.geometry.coordinates);
    })
    .catch((e) => {
      borders = null;
      throw e;
    }));

/* The lower 48 as most maps draw them: Albers, two standard parallels. */
const R = Math.PI / 180;
const [S1, S2, LA0, LO0] = [29.5 * R, 45.5 * R, 37.5 * R, -96 * R];
const N0 = (Math.sin(S1) + Math.sin(S2)) / 2;
const C0 = Math.cos(S1) ** 2 + 2 * N0 * Math.sin(S1);
const rho = (la: number) => Math.sqrt(C0 - 2 * N0 * Math.sin(la)) / N0;
const albers = (lo: number, la: number): Pt => {
  const t = N0 * (lo * R - LO0);
  const r = rho(la * R);
  return { x: r * Math.sin(t), y: -(rho(LA0) - r * Math.cos(t)) };
};
/** The country's box in that projection. */
const LAND = { x0: -0.372, x1: 0.362, y0: -0.226, y1: 0.243 };

/**
 * How Close Was It? as numbers (ZW5). Each target has a board; every look at the day rolls its
 * numbers over, every retarget opens it into a departure board that says where it went, what
 * changed and why; then the boards turn round into scopes and each storm report flies from the
 * day's timeline to where it fell. Last, what staying would have seen, and the grade in pieces.
 */
export class DataFilm extends Player<TFilm> {
  readonly noRadar = null;
  private sky: Backdrop;
  private borders: [number, number][][] | null = null;
  private tries = 0;
  private rooms: B.Rooms;
  private size = "";
  private line: DayLine | null = null;
  private ticks: number[] = [];
  private slices: Slice[] = [];
  private reach: number[] = [];
  /** For each target and look: the reports it met there and the borders around it. */
  private met: { blips: Blip[]; lines: [number, number][][] }[][] = [];
  private rows: B.Race[] = [];
  /** The runs worth turning the boards over for. */
  private stormy = new Set<Part>();
  private letter: Pt[] = [];
  private map: HTMLCanvasElement | null = null;
  private mapKey = "";
  private glows = new Map<string, HTMLCanvasElement>();

  constructor(
    private o: {
      canvas: HTMLCanvasElement;
      tier: Tier;
      look: TLook;
      opts: DataOpts;
      onState: () => void;
    },
  ) {
    super(o.canvas, o.tier, o.onState);
    this.sky = new Backdrop(o.tier);
    this.rooms = B.roomsOf(this.lay, 2);
    this.fetch();
  }

  private fetch() {
    readBorders().then(
      (l) => {
        this.borders = l;
        this.around();
      },
      () => {
        // The film is the numbers: without the borders the scopes are still true.
        if (++this.tries < 3) setTimeout(() => this.fetch(), 1500 * this.tries);
        else this.borders = [];
      },
    );
  }

  destroy() {
    super.destroy();
    this.sky.destroy();
  }

  setFilm(f: TFilm) {
    const same = this.film?.day.day === f.day.day;
    const at = same && this.film ? this.sec / this.film.secs : 0;
    this.film = f;
    this.rounds = 0;
    this.go(at * f.secs);
    this.resume = this.sec;
    this.line = dayLine(f);
    this.ticks = H.lineOf(f).ticks;
    this.slices = slicesOf(f.day.parts);
    this.stormy.clear();
    const runs = f.parts.filter((p) => p.id === "run");
    this.around();
    // Long enough to turn over and back, with something to see on the way.
    runs.forEach((p, i) => {
      const met = this.met.some((l) =>
        l.some((s) => s.blips.some((q) => q.t > p.from && q.t <= p.to)),
      );
      if (i === runs.length - 1 || (met && p.b - p.a > 0.045 * f.secs))
        this.stormy.add(p);
    });
    this.letter = [];
    this.size = "";
  }

  setOpts(o: DataOpts) {
    const was = this.o.opts;
    this.o.opts = o;
    if (was.reach !== o.reach) this.around();
  }

  /** What each target met wherever it stood, and the borders around each of its spots. */
  private around() {
    const f = this.film;
    if (!f) return;
    const { reach } = this.o.opts;
    this.reach = f.lanes.map((l) => reachOf(l.at, reach));
    const near = (s: Spot, r: number) => linesNear(this.borders ?? [], s, r);
    this.met = f.lanes.map((l, i) =>
      l.at.map((s) => ({
        blips: blipsOf(f, s, s.from, s.until, this.reach[i]),
        lines: near(s, this.reach[i]),
      })),
    );
    const { looks } = this.line!;
    this.rows = f.turns.map((turn) => {
      const { from, until } = turn.to;
      // Both sides of a race are measured on one scale.
      const ends = rivals(f, turn, Infinity, NEAR_MI);
      const far = Math.max(ends.was.near ?? 0, ends.now.near ?? 0);
      const r =
        reach || ([100, 150, 250, 400].find((q) => q >= far * 1.12) ?? 400);
      const side = (s: Spot): B.ScopeState => ({
        sec: 0,
        reach: r,
        lines: near(s, r),
        blips: blipsOf(f, s, from, until, r),
        lag: 0,
        got: { t: 0, w: 0, h: 0, near: null },
        still: false,
      });
      return {
        turn,
        at: looks[turn.look].t,
        was: side(turn.from),
        now: side(turn.to),
      };
    });
  }

  /* ---------- Loading: the borders, the letters and the sky's first picture */

  protected load() {
    return this.borders && this.film ? 1 : this.borders ? 0.7 : 0.35;
  }
  protected lacks() {
    return false;
  }
  protected show() {
    this.again();
  }
  protected again() {
    const h = this.begin();
    if (!h || !this.film) return;
    const { w, h: H0 } = h;
    if (this.size !== `${w}x${H0}`) {
      this.size = `${w}x${H0}`;
      this.lay = layOf(w, H0);
      this.rooms = B.roomsOf(this.lay, this.film.lanes.length);
    }
    this.paint(h);
    const k = this.veil();
    if (k > 0)
      H.loading(
        h,
        this.o.look,
        {
          p: this.open ? 1 : this.bar,
          have: 0,
          want: 0,
          map: 1,
          trouble: false,
          shot: null,
          t: (performance.now() - this.begun) / 1000,
          title: "HOW CLOSE WAS IT?",
          sub: H.longDay(this.film.day.day),
          rows: [],
        },
        easeIO(k),
      );
  }

  /* ---------- One frame */

  private paint(h: HudCtx) {
    const f = this.film!;
    const { look, opts } = this.o;
    const L = this.lay;
    const Q = this.rooms;
    const sec = Math.min(f.secs, this.sec);
    const p = partAt(f.parts, sec);
    const t = timeAt(f, sec);
    const first = f.parts[0].b;
    const last = f.parts[f.parts.length - 1];
    const paid = f.parts.find((x) => x.id === "paid");
    const grade = f.parts.find((x) => x.id === "grade");
    const sums = paid ?? grade ?? last;
    this.backdrop(h, sec, p);

    const out = 1 - ramp(sums.a - 0.04, sums.a + 0.28, sec);
    const boards = ramp(first - 0.05, first + 0.2, sec) * out;
    const bar = ramp(first * 0.72, first * 0.86, sec);
    const lane = f.lanes.map((_, i) => this.laneNow(i, sec, p));

    /* The opening: the country, and every report of the day where it fell. */
    if (p.id === "open") {
      this.country(h, sec, first);
      H.opening(
        h,
        L,
        look,
        f,
        sec,
        first,
        L.shape === "wide" || L.shape === "square",
      );
      H.rewind(
        h,
        { told: { ...Q.strip, h: 200 * h.u } } as H.Room,
        look,
        bar * (1 - ramp(first - 0.16, first, sec)),
      );
    }

    /* The day's line stays under everything until the sums. */
    B.timeline(
      h,
      Q.dock,
      look,
      this.line!,
      { t, full: 0, ticks: this.ticks },
      ramp(first * 0.66, first * 0.84, sec) *
        out *
        (1 - ramp(0.1, 0.8, Math.max(...lane.map((l) => l.grow)))),
    );
    if (p.id === "open") this.pour(h, sec, first);

    if (boards > 0 && p.id !== "open") {
      this.told(h, p, sec, t, boards);
      const open = lane.find((l) => l.grow > 0);
      h.g.save();
      h.g.globalAlpha = boards;
      for (const l of lane)
        if (l !== open)
          this.board(h, l, p, sec, open ? 1 - ramp(0.1, 0.9, open.grow) : 1);
      if (open?.step) {
        const move = f.lanes[open.lane].moves[open.spot.look]!;
        // It grows out of the board that was there, and folds into the new one.
        const shut = open.age > (open.step.b - open.step.a) / 2;
        const rest = 1 - ramp(0, shut ? 0.6 : 0.35, open.grow);
        h.g.save();
        h.g.globalAlpha *= ramp(0, shut ? 0.4 : 0.2, open.grow);
        B.retarget(
          h,
          B.mix(Q.lane[open.lane], Q.full, easeIO(open.grow)),
          look,
          L,
          {
            lane: open.lane,
            from: open.from!,
            to: open.spot,
            mi: move.mi,
            dir: move.dir,
            why: opts.why ? move.why : "",
            age: open.age,
            len: open.step.b - open.step.a,
            grow: open.grow,
          },
        );
        h.g.restore();
        if (rest > 0)
          this.board(
            h,
            {
              ...open,
              spot: shut ? open.spot : open.from!,
              from: null,
              step: null,
              age: 9,
            },
            p,
            sec,
            rest,
          );
      }
      h.g.restore();
      if (p.id === "run" && this.stormy.has(p)) this.sparks(h, sec, boards);
    }

    if (p.id === "paid") {
      for (const r of this.rows) {
        const got = rivals(f, r.turn, t + 1, NEAR_MI);
        r.was.got = got.was;
        r.now.got = got.now;
      }
      B.race(h, Q.all, look, this.racing(t, sec, p), {
        age: sec - p.a,
        len: p.b - p.a,
        title: "DID MOVING HELP?",
        kick: H.movedText(f),
      });
    }
    if (p.id === "grade") this.graded(h, sec - p.a, p.b - p.a);
    if (p.id === "end") {
      this.finale(h, sec - p.a);
      H.closing(h, L, look, f, sec - p.a, false);
    }
    H.topBar(
      h,
      L,
      look,
      {
        t,
        day: f.day.day,
        running: p.id === "run" ? 1 : p.id === "open" ? -1 : 0,
      },
      bar,
      1 - ramp((grade ?? last).a, (grade ?? last).a + 0.3, sec),
    );
  }

  /** The race's scopes at this moment: the day's clock turned into seconds since each report. */
  private racing(t: number, sec: number, p: Part): B.Race[] {
    const f = this.film!;
    // How many of the day's milliseconds go by in a second here.
    const back = timeAt(f, Math.max(p.a, sec - 0.1));
    const pace = Math.max(1, (t - back) / 0.1);
    const still = sec > p.a + (p.b - p.a) * 0.94;
    const at = (s: B.ScopeState): B.ScopeState => ({
      ...s,
      sec,
      still,
      blips: s.blips
        .filter((q) => q.t <= t)
        .map((q) => ({ ...q, at: sec - Math.min(9, (t - q.t) / pace) })),
    });
    return this.rows.map((r) => ({ ...r, was: at(r.was), now: at(r.now) }));
  }

  private backdrop(h: HudCtx, sec: number, p: Part) {
    const f = this.film!;
    const tint = rgb(this.o.look.sky ?? "#5b82c8");
    if (this.o.opts.sky === "plain") return this.sky.still(h, tint);
    const flashes: Flash[] = [];
    let heat = p.id === "run" && this.stormy.has(p) ? 0.55 : 0.15;
    for (const r of f.reports) {
      const age = sec - r.at;
      if (age < 0 || age > 1.6) continue;
      const near = r.near.length > 0;
      const k =
        (r.k === "t" ? 1 : 0.34) * (near ? 1 : 0.3) * Math.exp(-age * 3.4);
      // A stutter, as lightning has: the same one every time this moment is drawn.
      const beat = 0.55 + 0.45 * Math.cos(age * 46 + r.i);
      if (k * beat < 0.02) continue;
      const lane = r.near[0] ?? (chance(r.i) > 0.5 ? 1 : 0);
      flashes.push({
        x: clamp01(
          (f.lanes.length > 1 ? 0.25 + 0.5 * lane : 0.5) +
            (chance(r.i * 3) - 0.5) * 0.3,
        ),
        y: 0.35 + chance(r.i * 5) * 0.55,
        k: k * beat,
      });
      heat = Math.min(1, heat + k * 0.3);
    }
    if (p.id === "open") {
      const q = sec - 0.12;
      if (q > 0)
        flashes.push({
          x: 0.62,
          y: 0.76,
          k: 0.9 * Math.exp(-q * 4) * (0.6 + 0.4 * Math.cos(q * 40)),
        });
    }
    if (p.id === "end") {
      const q = sec - p.a - 0.55;
      if (q > 0)
        flashes.push({
          x: 0.5,
          y: 0.72,
          k: 0.8 * Math.exp(-q * 3) * (0.6 + 0.4 * Math.cos(q * 38)),
        });
    }
    this.sky.draw(h, { sec, tint, heat, flashes });
  }

  /* ---------- The boards */

  private laneNow(lane: number, sec: number, p: Part): LaneNow {
    const { lanes, parts } = this.film!;
    const { at } = lanes[lane];
    let look = 0;
    for (const x of parts) if (x.id === "look" && sec >= x.a) look = x.look;
    const step = p.id === "look" ? p.steps.find((s) => s.lane === lane)! : null;
    if (step && sec < step.a && look)
      // Its turn hasn't come: it still stands where the look before left it.
      return {
        lane,
        spot: at[look - 1],
        from: null,
        step: null,
        age: 9,
        grow: 0,
      };
    const age = step ? sec - step.a : 9;
    const len = step ? step.b - step.a : 1;
    return {
      lane,
      spot: at[look],
      from: look && step ? at[look - 1] : null,
      step,
      age,
      grow:
        step?.kind === "move" && lanes.length
          ? ramp(0, 0.12, age / len) * (1 - ramp(0.92, 1, age / len))
          : 0,
    };
  }

  private board(h: HudCtx, l: LaneNow, p: Part, sec: number, lit: number) {
    const f = this.film!;
    const { look } = this.o;
    const met = this.met[l.lane][l.spot.look];
    const firstLook = p.id === "look" && p.look === 0;
    if (firstLook && l.step && l.age < 0) return;
    const len = l.step ? l.step.b - l.step.a : 1;
    const q = l.age / len;
    const landing = l.step?.kind === "land";
    // The boards turn round as the storms begin, and back when the model looks again.
    const T = Math.min(0.55, 0.02 * f.secs);
    let face = 0;
    if (p.id === "run" && this.stormy.has(p)) face = ramp(p.a, p.a + T, sec);
    if (p.id === "look") {
      const i = f.parts.indexOf(p);
      if (i > 0 && this.stormy.has(f.parts[i - 1]))
        face = 1 - ramp(p.a, p.a + T, sec);
    } else if (p.id !== "run" && p.id !== "open") face = 1;
    const kind = l.step?.kind;
    const move = f.lanes[l.lane].moves[l.spot.look];
    const done = p.id !== "run" && p.id !== "look";
    const lag = FLY * f.secs;
    const until = done ? Infinity : timeAt(f, Math.max(0, sec - lag));
    B.board(h, this.rooms.lane[l.lane], look, {
      lane: l.lane,
      spot: l.spot,
      from: kind === "move" ? null : l.from,
      count: landing
        ? easeIO((q - 0.1) / 0.55)
        : kind === "move" || !l.step
          ? 1
          : easeIO((q - 0.12) / 0.5),
      name: landing
        ? flaps("", l.spot.name, l.age - 0.04 * len, 1.4)
            .map((x) => (x.k < 0.5 ? x.was : x.now))
            .join("")
        : l.spot.name,
      k: landing ? clamp01(l.age / Math.min(0.45, len * 0.3)) : 1,
      lit,
      face,
      note:
        kind === "hold"
          ? "HOLDS"
          : kind === "nudge" && move
            ? `SHIFTS ${move.mi} MI ${move.dir}`
            : "",
      noteColor: kind === "nudge" ? look.scan : look.gold,
      delta:
        l.from && kind !== "move" && kind !== "land" ? ramp(0.3, 0.5, q) : 0,
      scope: {
        sec,
        reach: this.reach[l.lane],
        lines: met.lines,
        blips: met.blips,
        lag,
        got: countOf(
          f.day.reports,
          l.spot,
          l.spot.from,
          Math.min(l.spot.until, until + 1),
          NEAR_MI,
        ),
        still: done,
      },
    });
  }

  /** The line of words over the boards. */
  private told(h: HudCtx, p: Part, sec: number, t: number, k: number) {
    const f = this.film!;
    const { look } = this.o;
    const n = f.lanes[0].at.length;
    if (p.id === "look") {
      const step = p.steps.reduce<Step | null>(
        (a, s) => (sec >= s.a ? s : a),
        null,
      );
      const moved = p.steps.filter((s) => s.kind === "move");
      const looks = [...new Set(f.turns.map((x) => x.look))];
      const nth = looks.indexOf(p.look) + 1;
      const at = `${H.timeCT(t)} CT`;
      const say = !p.look
        ? "THE MODEL PICKS ITS TARGETS"
        : !step
          ? "THE MODEL LOOKS AGAIN"
          : step.kind === "move"
            ? looks.length > 1
              ? `RETARGET ${nth} OF ${looks.length}`
              : "THE MODEL RETARGETS"
            : moved.length
              ? `TARGET ${step.lane + 1} ${step.kind === "nudge" ? "SHIFTS A LITTLE" : "STAYS PUT"}`
              : p.steps.some((s) => s.kind === "nudge")
                ? "SMALL SHIFTS, SAME TARGETS"
                : f.lanes.length > 1
                  ? "BOTH TARGETS HOLD"
                  : "THE TARGET HOLDS";
      B.strip(
        h,
        this.rooms.strip,
        look,
        {
          say,
          side: n > 1 ? `LOOK ${p.look + 1} OF ${n} AT ${at}` : `AT ${at}`,
          color: step?.kind === "move" ? look.scan : look.gold,
          age: sec - (step && p.look ? step.a : p.a),
        },
        k,
      );
      return;
    }
    if (p.id !== "run") return;
    const stormy = this.stormy.has(p);
    const got = f.reports.filter((r) => r.t <= t).length;
    B.strip(
      h,
      this.rooms.strip,
      look,
      {
        say: stormy
          ? f.reports.length
            ? "WHERE THE STORMS HIT"
            : "WAITING FOR STORMS"
          : f.reports.some((r) => r.t > p.from && r.t <= p.to)
            ? "STORMS FAR FROM THE TARGETS"
            : "HOURS GO BY",
        side: got ? `${got} ${got === 1 ? "REPORT" : "REPORTS"} SO FAR` : "",
        color: look.miss,
        age: sec - p.a,
      },
      k,
    );
  }

  /* ---------- Sparks: one for every report */

  private glow(c: string) {
    let q = this.glows.get(c);
    if (!q) {
      q = document.createElement("canvas");
      q.width = q.height = 64;
      const g = q.getContext("2d")!;
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, "#ffffff");
      r.addColorStop(0.16, c);
      r.addColorStop(0.45, alpha(c, 0.35));
      r.addColorStop(1, alpha(c, 0));
      g.fillStyle = r;
      g.fillRect(0, 0, 64, 64);
      this.glows.set(c, q);
    }
    return q;
  }
  private spark(
    h: HudCtx,
    c: string,
    x: number,
    y: number,
    size: number,
    a: number,
  ) {
    if (a <= 0.01) return;
    const { g, u } = h;
    g.globalAlpha = a;
    const s = size * u;
    g.drawImage(this.glow(c), x - s / 2, y - s / 2, s, s);
  }

  /** Where a report stands on the timeline: the middle of its bar, at the height it adds. */
  private onLine(h: HudCtx, t: number): Pt {
    const d = this.line!;
    const b = this.rooms.dock;
    const i = Math.max(0, Math.floor((t - d.from) / d.step));
    const q = d.bins[Math.min(d.bins.length - 1, i)];
    const n = q.n.t + q.n.w + q.n.h;
    return {
      x: B.lineX(b, d, h.u, q.t + d.step / 2),
      y: B.lineFoot(b, h.u) - B.lineUp(b, d, h.u, n * 0.6),
    };
  }

  /** Each report flies from its hour on the timeline to where it fell from the target. */
  private sparks(h: HudCtx, sec: number, k: number) {
    const f = this.film!;
    const { look } = this.o;
    const { g, u } = h;
    const fly = FLY * f.secs;
    g.save();
    g.globalCompositeOperation = "lighter";
    f.lanes.forEach((l, i) => {
      const b = this.rooms.lane[i];
      const to = B.scopeAt(b, u);
      const z = to.r / this.reach[i];
      l.at.forEach((_, j) => {
        for (const q of this.met[i][j].blips) {
          const p = (sec - q.at) / fly;
          if (p < 0 || p >= 1) continue;
          const a = this.onLine(h, q.t);
          const e = { x: to.x + q.x * z, y: to.y - q.y * z };
          const mid = {
            x: (a.x + e.x) / 2 + (chance(q.i) - 0.5) * 260 * u,
            y: Math.min(a.y, e.y) + Math.abs(a.y - e.y) * 0.2,
          };
          for (let m = 0; m < 9; m++) {
            const w = easeIO(p) - m * 0.035;
            if (w <= 0) break;
            const v = 1 - w;
            this.spark(
              h,
              look.kind[q.k],
              v * v * a.x + 2 * v * w * mid.x + w * w * e.x,
              v * v * a.y + 2 * v * w * mid.y + w * w * e.y,
              (m ? 26 : 46) * (1 - m * 0.07),
              k * (1 - m / 9),
            );
          }
        }
      });
    });
    g.restore();
    g.globalAlpha = 1;
  }

  /* ---------- The opening */

  private land(h: HudCtx, room?: B.Box) {
    const { w, u } = h;
    const L = this.lay;
    const flat = L.shape === "wide";
    const box = room
      ? room
      : flat
        ? {
            x: L.x0 + 760 * u,
            y: L.y0 + 20 * u,
            w: L.x1 - L.x0 - 760 * u,
            h: (L.y1 - L.y0) * 0.82,
          }
        : {
            x: L.x0,
            y: L.y0 + (L.shape === "tall" ? 90 : 6) * u,
            w: w - L.x0 * 2,
            h: L.y1 - L.y0 - (L.shape === "square" ? 470 : 690) * u,
          };
    const k = Math.min(
      box.w / (LAND.x1 - LAND.x0),
      box.h / (LAND.y1 - LAND.y0),
    );
    const cx = box.x + box.w / 2 - ((LAND.x0 + LAND.x1) / 2) * k;
    const cy = box.y + box.h / 2 - ((LAND.y0 + LAND.y1) / 2) * k;
    return (lo: number, la: number): Pt => {
      const p = albers(lo, la);
      return { x: cx + p.x * k, y: cy + p.y * k };
    };
  }

  private country(h: HudCtx, sec: number, len: number, room?: B.Box) {
    const f = this.film!;
    const { look } = this.o;
    const { g, u, w } = h;
    const k = ramp(0, 0.5, sec) * (1 - ramp(len * 0.66, len * 0.84, sec));
    if (k <= 0) return;
    const at = this.land(h, room);
    const dpr = g.getTransform().a;
    const key = `${w}x${h.h}@${dpr}|${this.borders?.length}|${room?.y ?? ""}`;
    if (this.mapKey !== key || !this.map) {
      const c = document.createElement("canvas");
      c.width = Math.round(w * dpr);
      c.height = Math.round(h.h * dpr);
      const q = c.getContext("2d")!;
      q.scale(dpr, dpr);
      q.lineJoin = "round";
      q.beginPath();
      for (const l of this.borders ?? [])
        l.forEach(([lo, la], i) => {
          const p = at(lo, la);
          if (i) q.lineTo(p.x, p.y);
          else q.moveTo(p.x, p.y);
        });
      q.lineWidth = 7 * u;
      q.strokeStyle = alpha(look.scan, 0.07);
      q.stroke();
      q.lineWidth = 1.8 * u;
      q.strokeStyle = alpha(look.scan, 0.46);
      q.stroke();
      this.map = c;
      this.mapKey = key;
    }
    g.save();
    g.globalAlpha = k;
    g.drawImage(this.map, 0, 0, w, h.h);
    f.lanes.forEach((l, i) => {
      const p = at(l.end.lon, l.end.lat);
      const q = back(clamp01((sec - 0.35 - i * 0.12) / 0.4));
      if (q <= 0) return;
      const c = look.lane[i];
      const wave = (h.sec * 0.9 + i * 0.4) % 1;
      g.beginPath();
      g.arc(p.x, p.y, (20 + 50 * wave) * u, 0, TAU);
      g.lineWidth = 3 * u;
      g.strokeStyle = alpha(c, 0.7 * (1 - wave));
      g.stroke();
      rankBadge(h, i + 1, p.x, p.y, 19 * u * q, c);
    });
    g.restore();
  }

  /** Every report comes up where it fell, then they pour into the timeline as bars. */
  private pour(h: HudCtx, sec: number, len: number) {
    const f = this.film!;
    const { look } = this.o;
    const { g, u } = h;
    const at = this.land(h);
    const n = f.reports.length;
    if (!n) return;
    const go = len * 0.62;
    const trip = len * 0.26;
    const size = n > 500 ? 22 : n > 150 ? 30 : 40;
    g.save();
    g.globalCompositeOperation = "lighter";
    f.reports.forEach((r, i) => {
      const born = 0.3 + (i / n) * len * 0.34;
      const k = clamp01((sec - born) / 0.22);
      if (k <= 0) return;
      const a = at(r.lo, r.la);
      const p = clamp01((sec - go - chance(i) * len * 0.1) / trip);
      const c = look.kind[r.k];
      if (p <= 0) {
        this.spark(h, c, a.x, a.y, size * (1 + 1.6 * (1 - pop(k))), k);
        return;
      }
      if (p >= 1) return;
      const line = this.line!;
      if (r.t < line.from || r.t >= line.to) {
        // Outside the film's hours: it goes out where it fell.
        this.spark(h, c, a.x, a.y, size, 1 - ramp(0, 0.4, p));
        return;
      }
      const e = this.onLine(h, r.t);
      const w = easeIO(p);
      const v = 1 - w;
      const mx = (a.x + e.x) / 2 + (chance(i * 3) - 0.5) * 340 * u;
      const my = lerp(a.y, e.y, 0.35);
      this.spark(
        h,
        c,
        v * v * a.x + 2 * v * w * mx + w * w * e.x,
        v * v * a.y + 2 * v * w * my + w * w * e.y,
        size * (1 - 0.35 * w),
        1 - ramp(0.86, 1, p),
      );
    });
    g.restore();
    g.globalAlpha = 1;
  }

  /* ---------- The grade and the end */

  /** Where the ring and its parts go: the ring takes what the words leave. */
  private ring(h: HudCtx) {
    const { u } = h;
    const L = this.lay;
    const Q = this.rooms;
    const { parts } = this.film!.day;
    const notes = parts.map((p) => p.note);
    const flat = L.shape === "wide";
    if (flat) {
      const r = Math.min(Q.all.h / 2 - 20 * u, 350 * u);
      const x = L.x0 + r + 40 * u;
      const rx = x + r + 90 * u;
      const rows = B.gradeNotes(h, notes, L.x1 - rx, 1.12);
      const spare = Q.all.h - rows.reduce((a, q) => a + q.h, 0);
      const gap = Math.min(26 * u, Math.max(0, spare / rows.length));
      for (const q of rows) q.h += gap;
      const all = rows.reduce((a, q) => a + q.h, 0);
      return {
        x,
        y: Q.all.y + Q.all.h / 2,
        r,
        z: 1.12,
        rows,
        at: { x: rx, y: Q.all.y + (Q.all.h - all) / 2, w: L.x1 - rx },
      };
    }
    // The largest letters that still leave the ring its room.
    const least = (L.shape === "square" ? 250 : 380) * u;
    for (let z = L.shape === "tall" ? 1.2 : 1; ; z -= 0.05) {
      const rows = B.gradeNotes(h, notes, L.x1 - L.x0, z);
      const all = rows.reduce((a, q) => a + q.h, 0);
      const room = Q.all.h - all - 24 * u;
      if (room < least && z > 0.72) continue;
      const r = Math.min(room / 2, 290 * u);
      return {
        x: h.w / 2,
        y: Q.all.y + room / 2,
        r,
        z,
        rows,
        at: { x: L.x0, y: L.y1 - all, w: L.x1 - L.x0 },
      };
    }
  }

  private graded(h: HudCtx, age: number, len: number) {
    const f = this.film!;
    const { look } = this.o;
    const v = f.day.verdict;
    if (v.grade == null) return;
    const q = this.ring(h);
    const parts = f.day.parts;
    const go = (i: number) =>
      (age - len * (0.08 + (0.5 * i) / parts.length)) / (len * 0.15);
    h.g.save();
    h.g.globalAlpha = 1 - ramp(len - 0.25, len, age);
    B.gradeRing(h, look, q.x, q.y, q.r, this.slices, {
      grade: v.grade,
      letter: v.letter ?? "",
      in: this.slices.map((s) =>
        clamp01(go(parts.findIndex((p) => p.id === s.id))),
      ),
      k: ramp(0, 0.3, age),
      done: clamp01((age - len * 0.72) / Math.min(0.6, len * 0.14)),
    });
    let y = q.at.y;
    parts.forEach((p, i) => {
      const row = q.rows[i];
      B.gradeRow(
        h,
        { x: q.at.x, y, w: q.at.w, h: row.h },
        look,
        {
          label: p.label,
          lines: row.lines,
          slice: this.slices.find((s) => s.id === p.id) ?? null,
        },
        clamp01(go(i)),
        q.z,
      );
      y += row.h;
    });
    h.g.restore();
  }

  /** The points of the closing letter, spread evenly over its shape. */
  private shapeOf(word: string, font: string) {
    const c = document.createElement("canvas");
    c.width = 360;
    c.height = 240;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.font = `800 250px ${font}`;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.fillStyle = "#fff";
    g.fillText(word, 180, 214, 340);
    const { data } = g.getImageData(0, 0, 360, 240);
    const all: Pt[] = [];
    for (let y = 0; y < 240; y += 2)
      for (let x = 0; x < 360; x += 2)
        if (data[(y * 360 + x) * 4 + 3] > 128)
          all.push({ x: (x - 180) / 240, y: (y - 120) / 240 });
    if (!all.length) return [];
    const n = { low: 380, mid: 760, high: 1300 }[this.tier];
    return Array.from({ length: n }, (_, i) => {
      const p = all[Math.floor(((i + chance(i)) / n) * all.length)];
      return p ?? all[all.length - 1];
    });
  }

  /** The grade's ring comes apart and its pieces settle into the letter. */
  private finale(h: HudCtx, age: number) {
    const f = this.film!;
    const v = f.day.verdict;
    const { look } = this.o;
    const { g, u } = h;
    const L = this.lay;
    const flat = L.shape === "wide";
    const word = v.letter ?? "";
    const top = this.rooms.strip.y;
    const foot = L.y1 - H.closingRoom(this.lay, f);
    const box = flat
      ? { x: L.x0 + 1060 * u, y: top, w: L.x1 - L.x0 - 1060 * u, h: L.y1 - top }
      : { x: L.x0, y: top, w: L.x1 - L.x0, h: foot - top };
    if (!word) {
      // Not graded yet: where the storms really were, around the last targets.
      this.country(h, age, 1e4, box);
      const at = this.land(h, box);
      g.save();
      g.globalCompositeOperation = "lighter";
      f.reports.forEach((r, i) => {
        const p = at(r.lo, r.la);
        const q = clamp01((age - 0.3 - chance(i) * 0.7) / 0.3);
        if (q <= 0) return;
        const tw = 0.75 + 0.25 * Math.sin(h.sec * 2.6 + i * 1.7);
        this.spark(h, look.kind[r.k], p.x, p.y, 30 * back(q), 0.9 * tw);
      });
      g.restore();
      return;
    }
    if (!this.letter.length) this.letter = this.shapeOf(word, h.font.display);
    const c = H.gradeColor(look, v.grade ?? 0);
    const from = this.ring(h);
    const size = Math.min(box.h * 0.98, box.w * (word.length > 1 ? 0.7 : 0.94));
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    g.save();
    const glow = g.createRadialGradient(cx, cy, 0, cx, cy, size * 0.75);
    const gk = ramp(0.4, 1.1, age);
    glow.addColorStop(0, alpha(c, 0.24 * gk));
    glow.addColorStop(1, alpha(c, 0));
    g.fillStyle = glow;
    g.fillRect(cx - size, cy - size, size * 2, size * 2);
    g.globalCompositeOperation = "lighter";
    const n = this.letter.length;
    // A smaller letter is made of finer sparks.
    const grain = Math.min(1, Math.max(0.42, size / (620 * u)));
    this.letter.forEach((q, i) => {
      const a0 = (i / n) * TAU * 3 - Math.PI / 2;
      const r0 = from.r * (0.84 + chance(i) * 0.12);
      const p = clamp01((age - chance(i * 7) * 0.45) / 0.95);
      const w = easeIO(p);
      // Out and round, then in.
      const ex = cx + q.x * size;
      const ey = cy + q.y * size;
      const sx =
        from.x +
        Math.cos(a0 + w * 2.4) * r0 * (1 + 0.5 * Math.sin(Math.PI * w));
      const sy =
        from.y +
        Math.sin(a0 + w * 2.4) * r0 * (1 + 0.5 * Math.sin(Math.PI * w));
      const tw = 0.72 + 0.28 * Math.sin(h.sec * 3.1 + i * 1.7);
      this.spark(
        h,
        i % 7 ? c : "#ffffff",
        lerp(sx, ex, w),
        lerp(sy, ey, w),
        lerp(20, 26 * grain, w) * (i % 5 ? 1 : 1.35),
        Math.min(1, age * 5) * lerp(0.75, tw, w),
      );
    });
    // Its edge comes up once they are in, so it reads at any size.
    g.globalCompositeOperation = "source-over";
    const edge = ramp(1.05, 1.5, age);
    if (edge > 0) {
      g.globalAlpha = edge;
      g.font = `800 ${(250 / 240) * size}px ${h.font.display}`;
      g.textAlign = "center";
      g.lineJoin = "round";
      g.lineWidth = 5 * u;
      g.strokeStyle = c;
      g.strokeText(word, cx, cy + (94 / 240) * size, (340 / 240) * size);
    }
    g.restore();
    g.globalAlpha = 1;
  }
}
