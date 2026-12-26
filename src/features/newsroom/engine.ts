import type { Colors } from "@/lib/colors/pick";
import { brandLogo } from "@/features/share/logo";
import { onScreen } from "@/lib/motion/screen";
import { lookOf, type Look } from "@/lib/newsroom/looks";
import {
  SHAPES,
  type Layout,
  type Mark,
  type Shape,
} from "@/lib/newsroom/show";
import { boardOf, type Ctx, type Opts } from "./boards";
import { pop, ramp, when } from "./boards/kit";
import { refresh, type Spot } from "./data/feeds";
import {
  alpha,
  clear,
  Frost,
  glass,
  ground,
  plain,
  rr,
  SAFE,
  title,
  txt,
  wide,
  type Frame,
} from "./kit/pen";
import { drawMarks } from "./kit/marks";
import { sweep, taken, WIPE } from "./kit/wipe";
import { dismiss } from "./map/hire";
import type { Cam } from "./map/camera";
import { NATION, Relief } from "./map/relief";

/**
 * The control room (Newsroom 9.1): one map, one set of answers, and every monitor drawn from them.
 * React only says what to show and when; nothing here depends on it.
 */
export type Made = {
  state: "idle" | "loading" | "ready" | "down";
  data?: unknown;
  why?: string;
  /** How far along a loop's pictures are, 0 to 1. */
  part?: number;
  /** The words written from the data. */
  words: string;
  fact?: string;
};
export type Scene = {
  key: string;
  board: string;
  opt: Opts;
  secs: number;
  /** Drawn on it, and where the presenter is (9.2b). */
  marks?: Mark[];
  cam?: Layout;
};
const IDLE: Made = { state: "idle", words: "" };
export type Want = { board: string; opt: Opts };
/** A small monitor: a board held at its finished moment, repainted when something new arrives. */
type Still = Want & {
  t: number;
  secs: number;
  on: boolean;
  seen: number;
  at: number;
};

export class Engine {
  readonly relief: Relief;
  look: Look;
  private made = new Map<string, Made>();
  private ears = new Set<() => void>();
  private logo: HTMLImageElement | null = null;
  private fonts: Frame["font"] = {
    display: "sans-serif",
    mono: "monospace",
    body: "system-ui, sans-serif",
  };
  private rev = 0;
  private told = 0;
  /** Counts up whenever something new can be seen. */
  version = 0;
  /** Counts up only when a board is made, or can't be. */
  facts = 0;
  /** The program without titles; small monitors always keep theirs. */
  bare = false;
  private stills = new Map<HTMLCanvasElement, Still>();
  private brush = 0;
  private line: Want[] = [];
  /** Boards that didn't load try again by themselves: how often each has, and the next time. */
  private tries = new Map<string, number>();
  private later = 0;
  private closed = false;
  /** The program is playing: small monitors wait so it stays smooth. */
  private busy = false;
  setBare(on: boolean) {
    this.bare = on;
    this.version++;
  }
  setBusy(on: boolean) {
    this.busy = on;
  }

  constructor(
    public place: Spot,
    public tz: string,
    public shape: Shape,
    look: string,
    private colors: Colors | undefined,
    public crew: { who: string; role: string; show: string; site: string },
    detail = 2048,
  ) {
    this.look = lookOf(look, colors);
    this.relief = new Relief(this.look, detail);
    this.relief.onChange = () => this.tell();
    window.addEventListener("online", this.retry);
  }
  /** The show's own typefaces and logo, before the first picture. */
  async ready(el: Element) {
    const cs = getComputedStyle(el);
    const fam = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
    this.fonts = {
      display: fam("--ff-barlowc", "sans-serif"),
      mono: fam("--ff-jetbrains", "monospace"),
      body: fam("--ff-dmsans", "system-ui, sans-serif"),
    };
    const [logo] = await Promise.all([
      brandLogo(),
      ...[
        `600 40px ${this.fonts.display}`,
        `700 40px ${this.fonts.display}`,
        `800 40px ${this.fonts.display}`,
        `500 40px ${this.fonts.body}`,
        `600 40px ${this.fonts.body}`,
      ].map((f) => document.fonts.load(f).catch(() => [])),
    ]);
    this.logo = logo;
    this.tell();
  }

  /* ---------- telling the page */

  listen = (fn: () => void) => {
    this.ears.add(fn);
    return () => void this.ears.delete(fn);
  };
  private tell() {
    if (this.closed) return;
    this.version++;
    this.dab();
    // Pictures arrive in bursts: the page hears about them once.
    if (this.told) return;
    this.told = window.setTimeout(() => {
      this.told = 0;
      this.ears.forEach((f) => f());
    }, 60);
  }

  /* ---------- what changes everything */

  setLook(id: string) {
    this.look = lookOf(id, this.colors);
    this.relief.setLook(this.look);
    this.tell();
  }
  /** The owner's colors, when they arrive after the first pictures. */
  setColors(colors: Colors) {
    if (!Object.keys(colors).length || this.colors === colors) return;
    this.colors = colors;
    this.made.clear();
    this.facts++;
    this.setLook(this.look.id);
    this.pump();
  }
  setCrew(crew: Engine["crew"]) {
    this.crew = crew;
    for (const k of [...this.made.keys()])
      if (/^(open|close|headline|talk)\|/.test(k)) this.made.delete(k);
    this.facts++;
    this.tell();
    this.pump();
  }
  setShape(s: Shape) {
    this.shape = s;
    this.facts++;
    this.tell();
    this.pump();
  }
  setPlace(place: Spot, tz: string) {
    this.place = place;
    this.tz = tz;
    this.facts++;
    this.tell();
    this.pump();
  }
  /** Puts the boards that didn't load back in line. */
  retry = () => {
    clearTimeout(this.later);
    this.later = 0;
    if (this.closed) return;
    // Nobody is looking: wait, and spend nothing.
    if (document.hidden) {
      this.later = window.setTimeout(this.retry, 60_000);
      return;
    }
    let some = false;
    for (const [k, m] of [...this.made])
      if (m.state === "down") {
        this.made.delete(k);
        some = true;
      }
    if (!some) return;
    this.facts++;
    this.tell();
    this.pump();
  };
  /** Books the next try for a board that didn't load: soon, then less and less often. */
  private soon(name: string) {
    const n = (this.tries.get(name) ?? 0) + 1;
    this.tries.set(name, n);
    if (this.later || this.closed) return;
    this.later = window.setTimeout(
      this.retry,
      [4, 12, 30, 60][Math.min(n, 4) - 1] * 1000,
    );
  }
  /** Throws every answer away; the next look at a board fetches the newest. */
  renew() {
    refresh();
    this.made.clear();
    this.tries.clear();
    this.rev++;
    this.facts++;
    this.tell();
    this.pump();
  }

  /* ---------- the waiting line */

  /** The boards to make, in order: two at a time, and only one big download at once. */
  want(list: Want[]) {
    this.line = list;
    this.pump();
  }
  private pump() {
    if (this.closed) return;
    let [busy, big] = [0, 0];
    for (const w of this.line)
      if (this.get(w.board, w.opt).state === "loading") {
        busy++;
        if (boardOf(w.board)?.heavy) big++;
      }
    for (const w of this.line) {
      if (busy >= 2) return;
      if (this.get(w.board, w.opt).state !== "idle") continue;
      const heavy = !!boardOf(w.board)?.heavy;
      if (heavy && big) continue;
      busy++;
      if (heavy) big++;
      void this.make(w.board, w.opt).then(() => this.pump());
    }
  }

  /* ---------- small monitors */

  still(c: HTMLCanvasElement, w: Want & { t: number; secs: number }) {
    const s: Still = { ...w, on: false, seen: -1, at: 0 };
    this.stills.set(c, s);
    const leave = onScreen(c, (on) => {
      s.on = on;
      if (on) this.dab();
    });
    return () => {
      leave();
      this.stills.delete(c);
    };
  }
  /** Paints one small monitor at a time, so a wall of them never holds up a scroll. */
  private dab() {
    if (this.brush || this.closed) return;
    this.brush = window.setTimeout(
      () => {
        this.brush = 0;
        const now = performance.now();
        let later = false;
        for (const [c, s] of this.stills) {
          if (!s.on || s.seen === this.version || !this.logo) continue;
          if (now - s.at < 600) {
            later = true;
            continue;
          }
          s.seen = this.version;
          s.at = now;
          this.board(c, s.board, s.opt, s.t, s.secs);
          later = true;
          break;
        }
        if (later) this.dab();
      },
      this.busy ? 500 : 45,
    );
  }

  /* ---------- making boards */

  private name(board: string, opt: Opts) {
    const p = this.place;
    return [
      board,
      JSON.stringify(opt),
      p.lat.toFixed(3),
      p.lon.toFixed(3),
      this.shape === "wide" ? "w" : this.shape,
      this.rev,
    ].join("|");
  }
  get(board: string, opt: Opts): Made {
    return this.made.get(this.name(board, opt)) ?? IDLE;
  }
  private ctx(): Ctx {
    const { w, h } = SHAPES[this.shape];
    return {
      place: this.place,
      tz: this.tz,
      colors: this.colors,
      now: Date.now(),
      w,
      h,
      tall: h > w,
      relief: this.relief,
      look: this.look,
      ...this.crew,
    };
  }
  async make(id: string, opt: Opts, again = false): Promise<Made> {
    const b = boardOf(id);
    const name = this.name(id, opt);
    const have = this.made.get(name);
    if (!b) return { state: "down", words: "", why: "This board is gone." };
    if (have && (have.state === "ready" || have.state === "loading") && !again)
      return have;
    const put = (m: Made) => {
      if (this.closed) return m;
      if (this.made.get(name)?.state !== m.state) this.facts++;
      this.made.set(name, m);
      this.tell();
      return m;
    };
    put({ state: "loading", words: "" });
    const c = this.ctx();
    const full = {
      ...Object.fromEntries((b.opts ?? []).map((o) => [o.id, o.start])),
      ...opt,
    };
    try {
      const data = await b.load(c, full, (done, of) => {
        const m = this.made.get(name);
        if (m?.state === "loading") put({ ...m, part: done / of });
      });
      return put({
        state: "ready",
        data,
        words: b.words(data, c, full),
        fact: b.fact?.(data),
      });
    } catch (e) {
      const why = e instanceof Error ? e.message : "";
      this.soon(name);
      return put({
        state: "down",
        words: "",
        // Only sentences are for people; anything else is a code.
        why: /^[A-Z].*\.$/.test(why)
          ? why
          : `The ${b.name.toLowerCase()} feed isn't answering right now.`,
      });
    }
  }

  /* ---------- pictures */

  get size() {
    return SHAPES[this.shape];
  }
  /** To draw more over a finished picture. */
  pen = (c: HTMLCanvasElement) => this.frame(c);
  private frame(c: HTMLCanvasElement | OffscreenCanvas): Frame {
    const { w, h } = this.size;
    const g = c.getContext("2d") as CanvasRenderingContext2D;
    const dots = c.width / w;
    g.setTransform(dots, 0, 0, dots, 0, 0);
    g.globalAlpha = 1;
    return {
      g,
      w,
      h,
      u: 1,
      portrait: h > w,
      tall: h > w,
      sec: 0,
      font: this.fonts,
      ink: this.look.ink,
      look: this.look,
      relief: this.relief,
      logo: this.logo,
      frost: this.frostOf(c),
      dots,
      bare: this.bare && !this.stills.has(c as HTMLCanvasElement),
    };
  }
  private frosts = new WeakMap<object, Frost>();
  private frostOf(c: HTMLCanvasElement | OffscreenCanvas) {
    let f = this.frosts.get(c);
    if (!f) this.frosts.set(c, (f = new Frost(() => c as HTMLCanvasElement)));
    f.fresh();
    return f;
  }
  private scene(f: Frame, s: Omit<Scene, "key">, t: number, secs = s.secs) {
    const m = this.get(s.board, s.opt);
    const b = boardOf(s.board);
    f.sec = t;
    f.cam = undefined;
    f.g.save();
    if (m.state === "ready" && b) {
      b.draw(f, m.data, t, secs, s.opt);
      if (s.marks?.length) drawMarks(f, s.marks, t);
    } else this.slate(f, b?.name ?? "", m, t);
    f.g.restore();
    return f.cam as Cam | undefined;
  }
  /** What a monitor shows until its board is made. */
  private slate(f: Frame, name: string, m: Made, t: number) {
    const { g, look } = f;
    ground(f, {
      cam: {
        x: (NATION[0] + NATION[2]) / 2,
        y: (NATION[1] + NATION[3]) / 2,
        span: (NATION[2] - NATION[0]) * (f.tall ? 0.55 : 0.92),
        tilt: 0,
        turn: 0,
      },
      night: 0.8,
      dim: 0.45,
    });
    title(f, 3, {
      over:
        m.state === "down"
          ? "Not on air"
          : m.state === "loading"
            ? "Getting it ready"
            : "Standing by",
      name,
      when: m.state === "down" ? m.why : undefined,
    });
    if (m.state !== "loading") return;
    const [x, y, w] = [
      f.tall ? 60 : SAFE.x,
      f.h - 150,
      f.tall ? f.w - 120 : 760,
    ];
    g.fillStyle = alpha(look.ink, 0.18);
    rr(g, x, y, w, 12, 6);
    g.fill();
    g.fillStyle = look.accent;
    const run = m.part ?? 0;
    if (run) {
      rr(g, x, y, Math.max(12, w * run), 12, 6);
      g.fill();
    } else {
      const q = (t * 0.6) % 1.3;
      rr(
        g,
        x + w * Math.max(0, q - 0.3),
        y,
        w * Math.min(0.3, 1.3 - q, q),
        12,
        6,
      );
      g.fill();
    }
  }
  /** One board, as if it had been on for `t` seconds. */
  board(
    c: HTMLCanvasElement,
    id: string,
    opt: Opts,
    t: number,
    secs: number,
    marks?: Mark[],
  ) {
    const f = this.frame(c);
    const cam = this.scene(f, { board: id, opt, secs, marks }, t);
    this.bug(f, id, 9);
    return cam;
  }
  /** Which scene is on at a moment of the show, and how far into it. */
  static at(list: Scene[], T: number) {
    let from = 0;
    for (let i = 0; i < list.length; i++) {
      if (T < from + list[i].secs || i === list.length - 1)
        return { i, t: Math.min(T - from, list[i].secs), from };
      from += list[i].secs;
    }
    return { i: 0, t: 0, from: 0 };
  }
  /** The show at a moment: the scene that is on, and the front pushing the last one off. */
  show(c: HTMLCanvasElement | OffscreenCanvas, list: Scene[], T: number) {
    if (!list.length) return;
    const f = this.frame(c);
    const { i, t } = Engine.at(list, T);
    const s = list[i];
    const b = list[i - 1];
    if (b && t < WIPE) {
      const k = t / WIPE;
      this.scene(f, b, b.secs + t, b.secs + WIPE);
      f.g.save();
      taken(f, k);
      f.g.clip();
      f.frost.fresh();
      this.scene(f, s, t);
      f.g.restore();
      sweep(f, k, this.warming());
    } else this.scene(f, s, t);
    this.bug(
      f,
      s.board,
      s.board === "open" ? 0 : i === 1 && b?.board === "open" ? t : 9,
    );
  }
  /** Warm fronts when it is getting warmer, cold ones when it isn't. */
  private warming() {
    const m = this.made.get(this.name("week", {}))?.data as
      { days?: { hi: number | null }[] } | undefined;
    const h = m?.days?.flatMap((d) => (d.hi !== null ? [d.hi] : [])) ?? [];
    return h.length > 2 && h[2] > h[0] + 3;
  }
  /** The corner that never leaves: the logo, the place and the day. */
  private bug(f: Frame, board: string, t: number) {
    if (f.bare || board === "open" || board === "close") return;
    const k = ramp(0.5, 1.1, t);
    if (k <= 0) return;
    const { g, look } = f;
    const name = this.place.label.split(",")[0];
    const day = when(Date.now(), this.tz, {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
    const lh = f.tall ? 84 : 92;
    const lw = this.logo
      ? (lh * this.logo.naturalWidth) / this.logo.naturalHeight
      : 0;
    const tw = f.tall
      ? 0
      : Math.min(
          300,
          Math.max(
            wide(f, name, 38, { weight: 700 }),
            wide(f, day, 27, { weight: 700 }) + 10,
          ),
        );
    const w = lw + (tw ? tw + 62 : 28);
    const x = f.w - (f.tall ? 50 : SAFE.x) - w;
    const y = f.tall ? 60 : 54;
    g.save();
    g.globalAlpha *= k;
    g.translate((1 - pop(k)) * 60, 0);
    glass(f, x, y, w, lh + 24, { r: 26, a: 0.6 });
    if (this.logo) {
      g.imageSmoothingQuality = "high";
      g.drawImage(this.logo, x + 14, y + 12, lw, lh);
    }
    if (tw) {
      clear(f, 6, 0.5);
      txt(f, name, x + lw + 38, y + 56, 38, look.ink, {
        weight: 700,
        max: 300,
      });
      txt(f, day.toUpperCase(), x + lw + 38, y + 92, 27, look.accent, {
        weight: 700,
        space: 1.6,
      });
      plain(f);
    }
    g.restore();
  }
  /** A moment of the show at full size, for a file. */
  async picture(list: Scene[], T: number) {
    const { w, h } = SHAPES[this.shape];
    const c = document.createElement("canvas");
    [c.width, c.height] = [w, h];
    this.show(c, list, T);
    return new Promise<Blob>((ok, no) =>
      c.toBlob((b) => (b ? ok(b) : no(new Error("no picture"))), "image/png"),
    );
  }
  close() {
    this.closed = true;
    window.removeEventListener("online", this.retry);
    clearTimeout(this.later);
    clearTimeout(this.told);
    clearTimeout(this.brush);
    this.stills.clear();
    this.ears.clear();
    this.made.clear();
    this.relief.close();
    dismiss();
    refresh();
  }
}
