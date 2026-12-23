import type { MapProvider } from "@/features/map/provider";
import {
  EF_ORDER,
  tornadoPositionAt,
  type PreparedTornado,
} from "@/features/replay/core/chase";
import { FunnelLayer } from "@/features/replay/map/funnels/FunnelLayer";
import { PAL } from "@/features/replay/palette";
import { stormMotion } from "@/features/replay/radar/motion";
import type { Tier, TvMap } from "@/features/tv/core";
import type { HudCtx } from "@/features/tv/scenes/video/clip";
import {
  buildPath,
  camAt,
  latOf,
  lonOf,
  mercX,
  mercY,
  mix,
  nudge,
  overview,
  pxPerKm,
  type Cam,
  type Path,
  type Pic,
} from "@/lib/chasefilm/camera";
import { aimed, aimText, plainZoom, type Aim } from "@/lib/chasefilm/aim";
import {
  spinAt,
  wetShare,
  type L3Kind,
  type L3Scan,
} from "@/lib/chasefilm/level3";
import { motionAt, type Motion } from "@/lib/chasefilm/picks";
import {
  CUE,
  HZ,
  beatAt,
  blur,
  clamp01,
  cueAt,
  filmAt,
  lerp,
  mi,
  read,
  sampleOf,
  smooth,
  type Beat,
  type Peaks,
  type Cue,
  type Film,
  type RadarMode,
  type ViewId,
} from "@/lib/chasefilm/story";
import { stamp } from "@/features/tv/scenes/video/clip";
import * as H from "./hud";
import { event, type Event } from "./hud3d";
import { Flight } from "./flight";
import { LineFilm, type Stroke } from "./LineFilm";
import { loader } from "./loader";
import { RadarFilm, type Pair, type Show } from "./RadarFilm";
import { Reel, type ReelState } from "./reel";

/** Where the sun stands, from a place at a moment (degrees). */
type SkyAt = (
  d: Date,
  lat: number,
  lon: number,
) => { azimuth: number; altitude: number };

/**
 * Plays a chase film on the map (W15): one clock drives the camera, the radar, the lines, the
 * 3D tornadoes and everything drawn over them, so nothing on the picture is ever a beat behind
 * anything else. Every frame is worked out from the clock alone, so scrubbing, changing the
 * speed and recording a file all give the same pictures.
 */
export type FilmOpts = {
  view: ViewId;
  radar: RadarMode;
  scope: boolean;
  warn: boolean;
  /** How much is written on the picture. */
  info: "full" | "light" | "none";
  cues: Cue[];
  /** The owner's own zoom and angle, over whatever the camera does. */
  aim: Aim;
};

const cueKey = (c: Cue[]) =>
  c
    .filter((x) => x.key in CUE.view)
    .map((x) => `${x.p}${x.key}`)
    .join();

/** Screen pixels one pixel of the page gets, where the page is framed and scaled down too. */
function seenAt() {
  let k = 1;
  try {
    const f = window.frameElement as HTMLElement | null;
    if (f?.offsetWidth) k = f.getBoundingClientRect().width / f.offsetWidth;
  } catch {
    /* framed by another site: as it is */
  }
  return (window.devicePixelRatio || 1) * (k || 1);
}

export type WarnPoly = {
  kind: "tornado" | "severe" | "emergency";
  from: number;
  to: number;
  ring: [number, number][];
};

export type EngineState = ReelState & {
  playing: boolean;
  sec: number;
  /** Not everything is in yet: the loading screen is up. */
  loading: boolean;
  /** 0 to 1 of the radar and the map together. */
  all: number;
};

export type GMap = TvMap & {
  getPixelRatio?: () => number;
  setPixelRatio?: (n: number) => void;
  getTerrain?: () => unknown;
  setTerrain?: (t: null) => void;
  triggerRepaint: () => void;
  redraw?: () => void;
  project: (l: [number, number]) => { x: number; y: number };
  setPadding?: (p: object) => void;
  moveLayer?: (id: string) => void;
  style?: { _loaded?: boolean };
};

const WARN_KEY = {
  tornado: "tornado",
  severe: "severe",
  emergency: "emergency",
} as const;
/** The warnings are drawn when they are in; their archive never holds the film longer than this. */
const WARN_WAIT = 20_000;
/** The map's sharpness behind the loading screen: the same tiles, for a tenth of the drawing. */
const LOW = 0.4;
/** How long the loading screen takes to lift, ms. */
const LIFT = 480;
/** How tall a tornado stands on the picture, at least (1080 across). */
const FUNNEL = 250;
const POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const ease = (k: number) => {
  const t = clamp01(k);
  return t * t * (3 - 2 * t);
};

/** Everything about one frame. */
export type Moment = {
  sec: number;
  /** Sample of the film. */
  s: number;
  /** Chase seconds the clock shows, and the ones the lines are drawn up to. */
  t: number;
  line: number;
  radar: { t: number; a: number };
  /** 0 to 1 of the drive (the dock's line). */
  p: number;
  hero: number;
  play: number;
  finale: number;
  /** Share of the picture in velocity, and the radar and camera in force. */
  vel01: number;
  mode: RadarMode;
  view: ViewId;
  cam: Cam;
};

export class FilmEngine {
  film: Film | null = null;
  protected look: H.Look;
  protected opts: FilmOpts;
  protected lay: H.Lay;
  protected pic: Pic;
  protected reel: Reel;
  /** The frame on the picture. */
  now: Moment | null = null;
  protected reelState: ReelState = {
    p: 0,
    have: 0,
    want: 0,
    bytes: 0,
    full: false,
    trouble: false,
  };
  /* Nothing plays until all of it is in: every scan, and the map along the camera's whole way. */
  protected open = false;
  protected flight: Flight;
  /** The way (and the owner's own framing of it) whose map is in, and the one being loaded. */
  protected flown = "";
  protected flownHome = "";
  protected flying = "";
  protected skin: unknown = null;
  /** The second it goes on from, and the picture it stopped on. */
  protected resume = 0;
  protected shot: HTMLCanvasElement | null = null;
  protected wantShot = false;
  protected lackAt = 0;
  protected homeWas = "";
  protected begun = performance.now();
  protected lifted = -1e9;
  protected bar = 0;
  protected warm = 0;
  protected rounds = 0;
  /** The chase whose warnings are in (its start), and whether the lettering is. */
  protected warned = NaN;
  protected lettered = false;
  /** Why this device can't draw the radar, when it can't. */
  noRadar: string | null = null;
  /** A picture or a file is being made: the writing is drawn at its full sharpness. */
  protected fine = 0;
  protected m: GMap;
  protected paths = new Map<ViewId, Path>();
  protected sec = 0;
  protected from = 0;
  protected playing = true;
  protected raf = 0;
  protected radar: RadarFilm;
  protected lines = new LineFilm("film-lines");
  protected ghost = new LineFilm("film-ghost");
  protected warnLine = new LineFilm("film-warn");
  protected funnels: FunnelLayer | null = null;
  protected wasRatio: number | null = null;
  /** The map's sharpness while the film plays (while it loads nobody sees it: see `prepare`). */
  protected ratio = 1;
  protected home: { base: Cam } | null = null;
  protected dead = false;
  protected swap: { cam: Cam; at: number } | null = null;
  protected lastCam: Cam | null = null;
  /** The clip's time at the last step (`tick`), while a file is made. */
  protected steppedAt = -1;
  protected windows: [number, number][] = [];
  protected eye = { lat: new Float64Array(0), lon: new Float64Array(0) };
  protected cards: { i: number; a: number; b: number }[] = [];
  protected ticks: H.Tick[] = [];
  protected marks: H.DockState["marks"] = [];
  protected spins = new Map<string, number | null>();
  /** The film whose peaks have been read off the radar. */
  protected peaked: Film | null = null;
  protected sunAt = -1;
  protected sun: SkyAt | null = null;
  protected fonts: { font: HudCtx["font"]; ink: string } | null = null;

  constructor(
    protected o: {
      map: TvMap;
      provider: MapProvider;
      canvas: HTMLCanvasElement;
      tier: Tier;
      look: H.Look;
      opts: FilmOpts;
      /** The page makes files too: its shape and picks must match them exactly. */
      onState: (s: EngineState) => void;
      /** When the radar measured each tornado at its strongest (chase seconds): the film is built on it. */
      onPeaks: (f: Film, peaks: Peaks) => void;
    },
  ) {
    this.m = o.map as GMap;
    this.look = o.look;
    this.opts = o.opts;
    this.lay = this.layout(1080, 1350);
    this.pic = this.picOf();
    this.flight = new Flight(this.m, o.tier);
    this.radar = new RadarFilm("film-radar", o.look.ref, o.look.vel, (why) => {
      this.noRadar = why;
      // To the admin's error inbox: nobody can see from here what a phone does not draw.
      reportError(new Error(`Chase film: ${why}`));
      this.say();
    });
    this.reel = new Reel(o.tier === "low", (s) => {
      this.reelState = s;
      this.say();
      this.m.triggerRepaint();
    });
    if (o.provider === "maplibre") this.funnels = new FunnelLayer();
    void import("@/lib/sky/astro").then((x) => {
      this.sun = x.sunPosition;
      this.sunAt = -1;
    });
    // A tilted map with a radar on it is a lot of pixels: past what the screen shows (the Social
    // Corner's preview is a full-size page scaled down) they only cost smoothness.
    const cap = o.tier === "low" ? 1.15 : o.tier === "mid" ? 1.6 : 2;
    const most = Math.min(cap, Math.max(1, seenAt() * 1.25));
    const r = this.m.getPixelRatio?.();
    if (r) {
      this.wasRatio = r;
      this.ratio = Math.min(r, most);
    }
    this.m.stop();
    this.restart = this.restart.bind(this);
    this.paint = this.paint.bind(this);
    window.addEventListener("sswx:clip", this.restart);
    window.addEventListener("resize", this.paint);
    this.m.on("render", this.paint);
    void (document.fonts?.ready ?? Promise.resolve()).then(() => {
      this.fonts = null;
      this.lettered = true;
    });
    const loop = () => {
      if (this.dead) return;
      this.raf = requestAnimationFrame(loop);
      this.tick();
    };
    this.raf = requestAnimationFrame(loop);
  }

  protected layers() {
    return [
      "film-scope",
      "funnels",
      "film-lines",
      "film-ghost",
      "film-warn",
      "film-radar",
    ];
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("sswx:clip", this.restart);
    window.removeEventListener("resize", this.paint);
    this.m.off("render", this.paint);
    this.reel.close();
    this.flight.release();
    for (const id of this.layers())
      try {
        if (this.m.getLayer(id)) this.m.removeLayer(id);
      } catch {
        /* the style went first */
      }
    for (const id of this.hills)
      try {
        this.m.setLayoutProperty(id, "visibility", "visible");
      } catch {
        /* the style went first */
      }
    if (this.wasRatio) this.m.setPixelRatio?.(this.wasRatio);
    try {
      this.m.setPadding?.({ top: 0, bottom: 0, left: 0, right: 0 });
    } catch {
      /* the map went first */
    }
    delete window.__sswxHome;
  }

  /* ---------- What to play */

  setFilm(f: Film) {
    // A new pace keeps its place in the chase, and the picture it was on while it loads.
    const at = this.film && this.now ? this.now.t : null;
    const same = this.film?.chase.T0 === f.chase.T0;
    this.shut(same);
    const keep = at != null && same && this.sec > this.film!.lead;
    this.film = f;
    this.rounds = 0;
    this.sunAt = -1;
    this.paths.clear();
    this.spins.clear();
    this.go(keep ? filmAt(f, at) : 0);
    this.resume = this.sec;
    if (!same) this.bar = 0;
    this.windows = this.velWindows(f);
    this.cards = this.cardPlan(f);
    this.eyes(f);
    this.timeline(f);
    this.strokes(f);
    this.measure(true);
    if (this.now) this.now = this.moment(this.sec);
    this.loadRadar();
  }

  setOpts(o: FilmOpts) {
    const was = this.opts;
    if (
      this.film &&
      (was.view !== o.view || cueKey(was.cues) !== cueKey(o.cues))
    ) {
      // A camera it has not flown yet: its map comes in first.
      if (this.flown !== this.wayKey(o)) this.shut(true);
      else if (this.lastCam)
        this.swap = { cam: this.lastCam, at: performance.now() };
    }
    this.opts = o;
    if (
      was.radar !== o.radar ||
      was.scope !== o.scope ||
      was.cues.map((c) => c.key).join() !== o.cues.map((c) => c.key).join()
    )
      this.loadRadar();
  }

  setWarnings(w: WarnPoly[]) {
    this.warned = this.film?.chase.T0 ?? NaN;
    this.warnLine.load(
      w.map((p) => ({
        pts: [...p.ring, p.ring[0]].map(([lon, lat]) => [
          mercX(lon),
          mercY(lat),
          -1e7,
        ]),
        color: rgb(PAL.warn[WARN_KEY[p.kind]]),
        width: p.kind === "severe" ? 5 : 7,
        glow: p.kind === "severe" ? 0.25 : 0.6,
        life: [p.from, p.to],
      })),
    );
  }

  protected loadRadar() {
    const f = this.film;
    if (!f) return;
    const { radar, scope, cues } = this.opts;
    const uses = new Set<RadarMode>([
      radar,
      ...cues
        .map((c) => (CUE.radar as Record<string, RadarMode>)[c.key])
        .filter(Boolean),
    ]);
    const vel =
      uses.has("vel") || uses.has("half")
        ? "all"
        : uses.has("auto") || uses.has("beat") || scope
          ? "storm"
          : "none";
    void this.reel.plan(
      f,
      vel,
      !(uses.size === 1 && uses.has("off")),
      this.wantsTops(),
    );
  }

  /** Whether the film shows how high the storms stand. */
  protected wantsTops() {
    return false;
  }

  /* ---------- The clock */

  protected restart() {
    this.playing = true;
    this.swap = null;
    this.resume = 0;
    this.go(0);
  }
  protected go(sec: number) {
    this.sec = sec;
    this.from = performance.now() - sec * 1000;
  }
  play() {
    if (this.film && this.sec >= this.film.secs) this.sec = 0;
    this.playing = true;
    if (!this.open) this.resume = this.sec;
    this.go(this.sec);
    this.say();
  }
  pause() {
    this.playing = false;
    this.say();
  }
  seek(p: number) {
    if (!this.film) return;
    this.swap = null;
    this.go(clamp01(p) * this.film.secs);
    if (!this.open) {
      this.resume = this.sec;
      if (this.now) this.now = this.moment(this.sec);
    }
  }
  state(): EngineState {
    return {
      ...this.reelState,
      playing: this.playing,
      sec: this.sec,
      loading: !this.open,
      all: this.open ? 1 : this.bar,
    };
  }
  protected say() {
    this.o.onState(this.state());
  }
  /** Milliseconds until it has been seen once through (the TV's turn waits for that). */
  left() {
    if (!this.film || this.rounds > 0) return 0;
    if (!this.open) return performance.now() - this.begun < 90_000 ? 3_000 : 0;
    return Math.max(0, (this.film.secs + 1.2 - this.sec) * 1000);
  }

  /* ---------- Loading: all of it, then the film */

  /** The camera's way, as a name: the same one is never loaded twice. */
  protected wayKey(o: FilmOpts) {
    const f = this.film!;
    return [
      f.chase.T0,
      f.from,
      f.to,
      f.secs,
      f.lead,
      this.pic.w,
      this.pic.h,
      o.view,
      cueKey(o.cues),
    ].join("|");
  }
  protected homeKey() {
    const h = window.__sswxHome;
    const home = h
      ? [...h.center, h.zoom, h.pitch, h.bearing]
          .map((x) => x.toFixed(3))
          .join()
      : "";
    return `${home}@${aimText(this.opts.aim)}`;
  }

  /** What the film still needs. */
  protected lack(): "" | "radar" | "way" | "home" {
    if (!this.film!.timed) return "radar";
    if (this.flown !== this.wayKey(this.opts) || this.skin !== this.m.style)
      return "way";
    if (
      !this.reelState.full ||
      !this.lettered ||
      (this.opts.warn &&
        this.warned !== this.film!.chase.T0 &&
        performance.now() - this.begun < WARN_WAIT)
    )
      return "radar";
    return this.flownHome !== this.homeKey() ? "home" : "";
  }

  /** Stops the film where it is and brings the loading screen up over the picture it was on. */
  protected shut(shot: boolean) {
    if (this.open && shot && this.now) {
      // A map's picture can only be read while it draws (see `paint`).
      this.wantShot = true;
      this.m.redraw?.();
      this.wantShot = false;
    } else if (!shot) this.shot = null;
    if (this.open) {
      this.begun = performance.now();
      this.bar = 0;
      this.resume = Math.min(this.sec, this.film?.secs ?? 0);
    }
    this.open = false;
    this.flying = "";
    this.warm = 0;
    this.lackAt = 0;
    this.swap = null;
    this.say();
  }

  /** One frame of loading. True when all of it is in and the film goes on. */
  protected prepare(): boolean {
    const f = this.film!;
    // The day slows down at a tornado's strongest: when that was is read off the scans first.
    if (!f.timed && this.reelState.full && this.peaked !== f) {
      this.peaked = f;
      this.o.onPeaks(f, this.peaks(f));
    }
    const way = `${this.wayKey(this.opts)}#${this.homeKey()}`;
    if (this.flying !== way || this.skin !== this.m.style) {
      this.flying = way;
      this.skin = this.m.style;
      const cams: Cam[] = [];
      for (let t = 0; t <= f.secs; t += 0.1)
        cams.push(this.placed(this.moment(t).cam));
      this.flight.plan(cams, this.placed(this.moment(this.resume).cam));
    }
    this.now ??= this.moment(this.resume);
    this.put();
    const map = this.flight.step((c) => this.point(c));
    this.dense(map ? this.ratio : LOW);
    if (map) {
      this.flown = this.wayKey(this.opts);
      this.flownHome = this.homeKey();
    }
    const lack = !map || this.lack();
    // The bar only ever goes forward, whatever is added to the list on the way.
    this.bar = Math.max(
      this.bar,
      (this.reelState.full ? 1 : this.reelState.p) * 0.6 +
        this.flight.p * 0.38 +
        (lack ? 0 : 0.02),
    );
    this.m.triggerRepaint();
    if (lack) {
      this.quiet();
      return false;
    }
    // Everything is here: the first picture is drawn behind the screen until the graphics card has
    // all of it, so not even the first frame stutters.
    const m = this.moment(this.resume);
    this.now = m;
    this.aim(m.cam);
    this.set(m);
    if (++this.warm < 14) return false;
    this.open = true;
    this.lifted = performance.now();
    this.go(this.resume);
    this.say();
    return true;
  }

  /** Nothing of the storms is drawn while the film loads. */
  protected quiet() {
    this.radar.set(null);
    this.funnels?.setFrame([], 0, {
      enabled: false,
      maxFunnels: 0,
      heightScale: 1,
      steps: 1,
    });
  }

  protected dense(r: number) {
    const now = this.m.getPixelRatio?.();
    if (now && Math.abs(now - r) > 0.01) this.m.setPixelRatio?.(r);
  }

  /** Resolves once the film has everything it shows (true), or `ms` later (false). */
  whole(ms: number): Promise<boolean> {
    const t0 = performance.now();
    return new Promise((ok) => {
      const look = () => {
        if (this.dead) return ok(false);
        if (this.film && this.open && !this.lack()) return ok(true);
        if (performance.now() - t0 > ms) return ok(false);
        setTimeout(look, 120);
      };
      look();
    });
  }
  /** Drawn at full sharpness from here on (a file reads the writing off the screen). */
  sharp(on: boolean) {
    this.fine = on ? performance.now() : 0;
    this.m.triggerRepaint();
  }

  /* ---------- Worked out once for a film */

  /** When "automatic" turns the map to velocity: the closest approaches (or the strongest tornado). */
  protected velWindows(f: Film): [number, number][] {
    const s = f.approaches
      .filter((a) => a.metres < 19_500 && a.at >= f.from && a.at <= f.to)
      .map((a) => ({
        c: filmAt(f, a.at),
        w: a.metres / 1609 - (EF_ORDER[f.torn[a.tornadoIndex].ef] ?? -1) * 2.5,
      }))
      .sort((a, b) => a.w - b.w);
    if (!s.length) {
      const best = f.torn
        .filter((w) => w.start >= f.from && w.start <= f.to)
        .sort((a, b) => (EF_ORDER[b.ef] ?? -1) - (EF_ORDER[a.ef] ?? -1))[0];
      if (!best) return [];
      s.push({ c: filmAt(f, (best.start + best.end) / 2), w: 0 });
    }
    const len = Math.min(3, Math.max(1.6, f.secs * 0.085));
    const budget = (f.secs - f.lead - f.tail) * 0.42;
    const out: [number, number][] = [];
    let used = 0;
    for (const { c } of s) {
      if (used >= budget) break;
      const a = Math.max(f.lead + 0.3, c - len * 0.55);
      const b = Math.min(f.secs - f.tail, c + len * 0.45);
      if (out.some(([x, y]) => a < y + 1.3 && b > x - 1.3)) continue;
      out.push([a, b]);
      used += b - a;
    }
    return out.sort((a, b) => a[0] - b[0]);
  }

  /** When each tornado the day slows down for turned hardest, by the scans that saw it on the ground. */
  protected peaks(f: Film): Peaks {
    const out: Peaks = {};
    for (const i of new Set(f.beats.map((b) => b.i))) {
      const all = this.reel.life(i).map((s) => ({
        t: s.time - f.chase.T0,
        v: this.spinIn(s, f.torn[i]) ?? 0,
      }));
      let top = 0;
      out[i] = null;
      all.forEach(({ t, v }, j) => {
        // One scan can be fooled: what the ones beside it saw counts too.
        const by = [all[j - 1], all[j + 1]].map((x) => x?.v ?? v * 0.9);
        const score = (v * 2 + by[0] + by[1]) / 4;
        if (v < 45 || score <= top) return;
        top = score;
        out[i] = t;
      });
    }
    return out;
  }

  /** How hard the air turns around a tornado in one scan, mph (null: too little to tell by). */
  protected spinIn(s: L3Scan, w: PreparedTornado): number | null {
    const key = `${w.index}|${s.site}|${s.time}`;
    if (!this.spins.has(key)) {
      const at = s.time - this.film!.chase.T0;
      const q = tornadoPositionAt(w, Math.min(w.end, Math.max(w.start, at)));
      const v = spinAt(s, q[0], q[1], 2400);
      this.spins.set(key, v == null ? null : v * 2.236936);
    }
    return this.spins.get(key)!;
  }

  /** Which tornado's card is up when: the nearest one, each for long enough to read. */
  protected cardPlan(f: Film) {
    const runs: { i: number; a: number; b: number }[] = [];
    let cur: { i: number; a: number; b: number } | null = null;
    for (let s = Math.round(f.lead * HZ); s < f.n; s++) {
      const i = f.dist[s] <= 40 ? f.foe[s] : -1;
      if (cur && cur.i === i) cur.b = s / HZ;
      else {
        if (cur) runs.push(cur);
        cur = i >= 0 ? { i, a: s / HZ, b: s / HZ } : null;
      }
    }
    if (cur) runs.push(cur);
    const out: typeof runs = [];
    const end = f.secs - f.tail + 0.2;
    for (const r of runs) {
      const last = out[out.length - 1];
      let a = r.a;
      if (last) {
        if (last.i === r.i && a - last.b < 0.5) {
          last.b = r.b;
          continue;
        }
        // The one before stays up at least a second and a half.
        const keep = Math.max(last.b, last.a + 1.5);
        if (a < keep) {
          if (r.b - keep < 0.7) continue;
          last.b = keep;
          a = keep;
        }
      }
      if (a >= end - 0.6) break;
      out.push({ i: r.i, a, b: Math.max(r.b, a + 0.4) });
    }
    out.forEach((r, i) => {
      const next = out[i + 1]?.a ?? end;
      r.b = Math.min(Math.max(r.b, r.a + 1.5), next, end);
    });
    return out;
  }

  /** The middle of the velocity scope: the tornado while there is one near, the car otherwise. */
  protected eyes(f: Film) {
    const lat = new Float64Array(f.n);
    const lon = new Float64Array(f.n);
    for (let i = 0; i < f.n; i++) {
      let a = f.lat[i];
      let b = f.lon[i];
      const q = f.foe[i];
      if (q >= 0 && f.dist[i] < 70) {
        const w = f.torn[q];
        const p = tornadoPositionAt(
          w,
          Math.min(w.end, Math.max(w.start, f.time[i])),
        );
        const k = smooth(70, 30, f.dist[i]) * 0.8;
        a = lerp(a, p[0], k);
        b = lerp(b, p[1], k);
      }
      lat[i] = a;
      lon[i] = b;
    }
    this.eye = { lat: blur(lat, HZ * 0.3), lon: blur(lon, HZ * 0.3) };
  }

  protected driveP(f: Film, sec: number) {
    return clamp01((sec - f.lead) / (f.secs - f.lead - f.tail));
  }

  protected timeline(f: Film) {
    this.ticks = [];
    const T0 = f.chase.T0;
    for (
      let h = Math.ceil((T0 + f.from) / 3600) * 3600;
      h < T0 + f.to;
      h += 3600
    )
      this.ticks.push({
        p: this.driveP(f, filmAt(f, h - T0)),
        label: stamp(h * 1000, f.chase.tz).time,
      });
    this.marks = f.torn
      .map((w, i) => ({ w, a: f.approaches.find((x) => x.tornadoIndex === i) }))
      .filter(
        ({ w, a }) =>
          w.start >= f.from && w.start <= f.to && (a?.metres ?? 1e9) < 160_000,
      )
      .map(({ w, a }) => ({
        p: this.driveP(f, filmAt(f, w.start)),
        ef: w.ef,
        near: (a?.metres ?? 1e9) < 40_000,
      }));
  }

  protected strokes(f: Film) {
    const route: [number, number, number][] = f.chase.track.map((q) => [
      mercX(q[2]),
      mercY(q[1]),
      q[0],
    ]);
    const c = rgb(this.look.route);
    this.ghost.load([
      { pts: route, color: [1, 1, 1], width: 3, glow: 0, alpha: 0.34 },
    ]);
    const torn: Stroke[] = f.torn
      .filter((w, i) => {
        const a = f.approaches.find((x) => x.tornadoIndex === i);
        return !a || a.metres < 320_000;
      })
      .map((w) => ({
        pts: w.coords.map((q, i): [number, number, number] => [
          mercX(q[0]),
          mercY(q[1]),
          w.times && w.times.length === w.coords.length
            ? w.times[i]
            : w.start + (w.cum[i] / (w.lengthM || 1)) * (w.end - w.start),
        ]),
        color: rgb(this.look.ef[w.ef] ?? "#ffffff"),
        width: 13,
        edge: 3.4,
        km: ((w.widthYd ?? 0) * 0.9144) / 1000,
        glow: 0.55,
      }));
    this.lines.load([{ pts: route, color: c, width: 8, glow: 0.8 }, ...torn]);
  }

  /** Where the words sit for the picture's shape. */
  protected layout(w: number, h: number): H.Lay {
    return H.layOf(w, h);
  }

  protected picOf(): Pic {
    const L = this.lay;
    const c = this.o?.canvas;
    const w = c?.clientWidth || 1080;
    const h = c?.clientHeight || 1350;
    const full = this.opts?.info !== "none";
    return {
      w,
      h,
      top: full ? L.y0 + 100 * L.u : 30 * L.u,
      bottom: full ? h - L.dock.y + 24 * L.u : 60 * L.u,
      left: 26 * L.u,
      right: 26 * L.u,
    };
  }

  /** The picture's size, and with it every camera path, when it changes. */
  protected measure(force = false) {
    const c = this.o.canvas;
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (!w || !h) return false;
    if (force || w !== this.pic.w || h !== this.pic.h) {
      this.lay = this.layout(w, h);
      this.pic = this.picOf();
      this.paths.clear();
      if (this.film) {
        const base = overview(this.film, this.pic);
        this.home = { base };
        window.__sswxHome = {
          center: [lonOf(base.x), latOf(base.y)],
          zoom: base.zoom,
          pitch: 0,
          bearing: 0,
        };
      }
    }
    return true;
  }

  /** The camera's way through the film for one view. */
  protected path(v: ViewId): Path {
    return buildPath(this.film!, v, this.pic);
  }
  protected pathOf(v: ViewId): Path {
    let p = this.paths.get(v);
    if (!p) {
      p = this.path(v);
      this.paths.set(v, p);
    }
    return p;
  }

  /* ---------- One frame */

  /** The clock of the opening: the day's best moment, then a rewind to where the drive begins. */
  protected moment(sec: number): Moment {
    const f = this.film!;
    const v = Math.min(f.secs, sec);
    const s = sampleOf(f, v);
    let t = read(f.time, s);
    let line = t;
    let rt = t;
    let ra = 1;
    const hold = f.lead * 0.48;
    if (v < f.lead) {
      const k = ease((v - hold) / (f.lead - hold));
      t = line = lerp(f.to + 1, f.from, k);
      if (v <= hold) line = 1e8;
      rt = k < 0.5 ? f.peak : f.from;
      ra = Math.abs(1 - 2 * k);
    }
    const endAt = f.secs - f.tail;
    const finale = ease((v - endAt - 0.55) / 0.5);
    ra *= 1 - 0.85 * ease((v - endAt) / 0.8);
    const play =
      ease((v - f.lead + 0.45) / 0.45) * (1 - ease((v - endAt - 0.1) / 0.4));
    const hero = 1 - ease((v - f.lead + 1.0) / 0.55);

    const on = this.switches(v, s);
    ra *= on.show;
    return {
      sec: v,
      s,
      t,
      line,
      radar: { t: rt, a: ra },
      p: this.driveP(f, v),
      hero,
      play,
      finale,
      vel01: on.vel01,
      mode: on.mode,
      view: on.view,
      cam: this.own(on.cam, v, s),
    };
  }

  /**
   * The camera with the owner's own zoom and angle over it. The opening and the closing picture
   * show the whole day: they stay as they are.
   */
  protected own(c: Cam, v: number, s: number): Cam {
    const f = this.film!;
    const k =
      ease((v - f.lead) / 1.1) * (1 - ease((v - (f.secs - f.tail)) / 1.1));
    return aimed(
      c,
      this.opts.aim,
      k,
      { x: mercX(read(f.lon, s)), y: mercY(read(f.lat, s)) },
      Math.min(this.pic.w, this.pic.h),
    );
  }

  /** The camera's own zoom and angle at the moment on the picture, before the owner's. */
  bare(): { zoom: number; tilt: number; turn: number } | null {
    if (!this.film || !this.now) return null;
    const v = this.now.sec;
    const c = this.switches(v, sampleOf(this.film, v)).cam;
    return {
      zoom: plainZoom(c.zoom, Math.min(this.pic.w, this.pic.h)),
      tilt: Math.min(75, c.pitch),
      turn: ((c.bearing % 360) + 360) % 360,
    };
  }

  /** The radar and the camera in force at a second of film, with the switches recorded for it. */
  protected switches(v: number, s: number) {
    const f = this.film!;
    let show = 1;
    const p = v / f.secs;
    const cue = cueAt(
      this.opts.cues,
      CUE.radar as unknown as Record<string, RadarMode>,
      this.opts.radar,
      p,
    );
    const share = (m: RadarMode) => {
      if (m === "vel") return 1;
      if (m === "half") return 0.5;
      if (m === "beat")
        return this.reel.has("vel") ? ease(beatAt(f.beats, v)?.k ?? 0) : 0;
      if (m !== "auto") return 0;
      let k = 0;
      for (const [a, b] of this.windows)
        k = Math.max(
          k,
          Math.min(ease((v - a) / 0.5), 1 - ease((v - b + 0.5) / 0.5)),
        );
      return k;
    };
    const ck = ease((cue.since * f.secs) / 0.6);
    const vel01 = lerp(share(cue.was), share(cue.now), ck);
    if (cue.now === "off") show *= 1 - (cue.was === "off" ? 1 : ck);
    else if (cue.was === "off") show *= ck;

    const vc = cueAt(
      this.opts.cues,
      CUE.view as unknown as Record<string, ViewId>,
      this.opts.view,
      p,
    );
    let cam = camAt(this.pathOf(vc.now), s);
    const vk = ease((vc.since * f.secs) / 1.1);
    if (vk < 1 && vc.was !== vc.now)
      cam = mix(camAt(this.pathOf(vc.was), s), cam, vk);
    return { vel01, show, mode: cue.now, view: vc.now, cam };
  }

  protected tick() {
    const f = this.film;
    if (!f || !this.measure()) return;
    if (this.m.style?._loaded === false) return;
    const filming = !!window.__sswxClock?.running();
    // The clip's clock stands still while a frame of a file waits for its tiles. That moment is
    // set already: setting it again drew the whole map again, twice for every frame on average.
    const at = performance.now();
    if (filming && this.open && at === this.steppedAt) return;
    if (this.open && !filming) {
      const lack = this.lack();
      const now = performance.now();
      if (!lack) this.lackAt = 0;
      else {
        // The owner is still dragging the map: loaded once it rests.
        const home = this.homeKey();
        if (lack === "home" && home !== this.homeWas) {
          this.homeWas = home;
          this.lackAt = now;
        }
        this.lackAt ||= now;
        // The clock stands while the picture is framed anew, and while it is paused that is all:
        // the owner sees each change on the map, and the rest of the way loads when it plays.
        if (lack === "home") this.go(this.sec);
        const rest =
          lack !== "home" ? 120 : this.playing || this.fine ? 700 : Infinity;
        if (now - this.lackAt > rest) this.shut(true);
      }
    }
    if (!this.open && !this.prepare()) return;
    if (this.playing) {
      this.sec = (performance.now() - this.from) / 1000;
      // The last picture holds a moment, then around again.
      if (this.sec > f.secs + 1.4) {
        this.rounds++;
        this.go(0);
      }
    }
    const m = this.moment(this.sec);
    this.now = m;
    this.aim(m.cam);
    this.put();
    this.set(m);
    this.m.triggerRepaint();
    this.steppedAt = filming ? at : -1;
  }

  /** The film's camera with whatever the owner changed laid over it. */
  protected aim(c: Cam) {
    if (this.swap) {
      const k = (performance.now() - this.swap.at) / 900;
      if (k >= 1) this.swap = null;
      else c = mix(this.swap.cam, c, ease(k));
    }
    this.lastCam = c;
    this.point(this.placed(c));
  }

  protected placed(c: Cam): Cam {
    const h = window.__sswxHome;
    const base = this.home?.base;
    if (!h || !base) return c;
    const x = mercX(h.center[0]);
    const y = mercY(h.center[1]);
    const px = 512 * 2 ** h.zoom;
    // A place picked from the list, not a nudge: the camera stays there.
    if (Math.abs(x - base.x) * 360 > 3 || Math.abs(y - base.y) * 360 > 3)
      return { x, y, zoom: h.zoom, pitch: h.pitch, bearing: h.bearing };
    return nudge(
      c,
      {
        zoom: h.zoom - base.zoom,
        pitch: h.pitch,
        bearing: h.bearing,
        dx: ((x - base.x) * px) / this.pic.w,
        dy: ((y - base.y) * px) / this.pic.h,
      },
      this.pic,
    );
  }

  protected point(cam: Cam) {
    const { top, bottom, left, right } = this.pads(cam);
    this.m.jumpTo({
      center: [lonOf(cam.x), latOf(cam.y)],
      zoom: cam.zoom,
      pitch: cam.pitch,
      bearing: cam.bearing,
      padding: { top, bottom, left, right },
    });
  }

  /** The room round the picture's middle for a camera. */
  protected pads(_c: Cam): Pick<Pic, "top" | "bottom" | "left" | "right"> {
    return this.pic;
  }

  /** Puts the film's layers on the map, and back again after a new basemap dropped them. */
  protected put() {
    const m = this.m;
    if (m.getTerrain?.()) m.setTerrain?.(null);
    if (m.getLayer("film-lines")) return;
    this.flat();
    const label = (
      m.getStyle?.() as { layers?: { id: string; type: string }[] } | undefined
    )?.layers?.find((l) => l.type === "symbol")?.id;
    try {
      this.bigLabels();
      for (const l of [this.radar, this.warnLine, this.ghost, this.lines])
        if (!m.getLayer(l.id)) m.addLayer(l as unknown as object, label);
      if (this.funnels && !m.getLayer("funnels")) {
        m.addLayer(this.funnels as unknown as object);
        // The basemap slots new layers under its place names; these stand in front of them.
        m.moveLayer?.("funnels");
      }
      if (!m.getLayer("film-scope")) {
        m.addLayer(this.radar.scope as unknown as object);
        m.moveLayer?.("film-scope");
      }
    } catch {
      /* the style is still changing: the next frame tries again */
    }
  }

  /**
   * No hills on a chase film (the owner's pick): their elevation was over a thousand of the
   * thirteen hundred files a film had to load, and half a gigabyte of a phone's memory.
   */
  protected flat() {
    const style = this.m.getStyle?.() as
      | {
          layers?: {
            id: string;
            source?: string;
            layout?: { visibility?: string };
          }[];
          sources?: Record<string, { type: string }>;
        }
      | undefined;
    for (const l of style?.layers ?? [])
      if (
        style?.sources?.[l.source ?? ""]?.type === "raster-dem" &&
        l.layout?.visibility !== "none"
      ) {
        this.m.setLayoutProperty(l.id, "visibility", "none");
        this.hills.push(l.id);
      }
  }
  protected hills: string[] = [];

  /** Place names sized for a post on a phone (the page is drawn at the post's full size). */
  protected bigLabels() {
    const k = 1.55 * (this.lay.u || 1);
    const grow = (v: unknown): unknown => {
      if (typeof v === "number") return v * k;
      if (Array.isArray(v)) {
        // Only the sizes of a zoom ramp grow, never its zooms.
        const from = v[0] === "interpolate" ? 4 : v[0] === "step" ? 2 : 0;
        if (from)
          return v.map((x, i) =>
            i >= from && (i - from) % 2 === 0 ? grow(x) : x,
          );
        if (v[0] === "case" || v[0] === "match")
          return v.map((x, i) =>
            i === v.length - 1 ||
            (v[0] === "case" ? i > 0 && i % 2 === 0 : i > 2 && i % 2 === 1)
              ? grow(x)
              : x,
          );
        return ["*", k, v];
      }
      if (v && typeof v === "object" && "stops" in v) {
        const s = v as { stops: [number, unknown][] };
        return { ...s, stops: s.stops.map(([z, x]) => [z, grow(x)]) };
      }
      return v;
    };
    const style = this.m.getStyle?.() as
      | {
          layers?: {
            id: string;
            type: string;
            layout?: Record<string, unknown>;
          }[];
        }
      | undefined;
    for (const l of style?.layers ?? []) {
      if (l.type !== "symbol" || !l.layout?.["text-field"]) continue;
      try {
        this.m.setLayoutProperty(
          l.id,
          "text-size",
          grow(l.layout["text-size"] ?? 16),
        );
      } catch {
        /* a size written some other way keeps its own */
      }
    }
  }

  /** The storms' motion now, for the radar's slide between scans and for storm-relative wind. */
  protected motionNow(t: number): Motion | null {
    const f = this.film!;
    return motionAt(
      t,
      (at) => {
        let gapS = Infinity;
        for (const w of f.torn)
          if (w.end - w.start >= 60)
            gapS = Math.min(
              gapS,
              at < w.start ? w.start - at : at > w.end ? at - w.end : 0,
            );
        const q = stormMotion(f.torn, at);
        return q ? { motion: { e: q.east, n: q.north }, gap: gapS } : null;
      },
      this.reel.motion,
    );
  }

  protected pair(kind: L3Kind, t: number): Pair | null {
    return this.reel.at(kind, this.film!.chase.T0 + t);
  }

  /** The scope: which radar it shows, round what, and how far it has opened. */
  protected scopeNow(m: Moment) {
    const f = this.film!;
    if (
      !this.opts.scope ||
      this.opts.info !== "full" ||
      m.mode === "half" ||
      m.play <= 0 ||
      !this.reel.has("vel")
    )
      return null;
    const k =
      m.play *
      smooth(f.storm[0] - 60, f.storm[0] + 240, m.t) *
      (1 - smooth(f.storm[1] - 60, f.storm[1] + 240, m.t));
    // Whatever the map is not showing.
    const kind: L3Kind = m.vel01 > 0.5 ? "ref" : "vel";
    const pair = this.pair(kind, m.radar.t);
    if (k <= 0 || !pair) return null;
    const foe = f.foe[Math.round(m.s)];
    const w = foe >= 0 ? f.torn[foe] : null;
    // Nothing falling anywhere near: a dark circle would only be in the way.
    const rain = this.pair("ref", m.radar.t);
    const wet = rain
      ? lerp(
          this.wet(rain.a, m.s),
          rain.b === rain.a ? this.wet(rain.a, m.s) : this.wet(rain.b, m.s),
          rain.k,
        )
      : 1;
    const open = k * smooth(0.015, 0.05, wet);
    if (open <= 0) return null;
    return {
      k: open,
      kind,
      pair,
      at: [read(this.eye.lat, m.s), read(this.eye.lon, m.s)] as [
        number,
        number,
      ],
      km: lerp(32, 19, smooth(0.2, 0.75, read(f.near, m.s))),
      on: w && m.t >= w.start - 30 && m.t <= w.end + 30 ? w : null,
    };
  }

  protected wet(s: L3Scan, at: number) {
    return wetShare(s, read(this.eye.lat, at), read(this.eye.lon, at), 28);
  }

  /** What the radar on the ground shows. */
  protected show(m: Moment, ref: Pair | null, motion: Motion | null): Show {
    return {
      ref,
      vel: this.pair("vel", m.radar.t),
      motion,
      alpha: 0.88 * m.radar.a,
      velAlpha: 0.97 * m.radar.a,
      vel01: this.reel.has("vel") ? m.vel01 : 0,
      slant: 0.16,
    };
  }

  /** The smallest a tornado stands on the picture (1080 across). */
  protected funnelPx = FUNNEL;

  /** How much of a place on the ground is in sight (something drawn in the air can stand in front of it). */
  protected seen(
    _: Moment,
  ): ((lat: number, lon: number) => number) | undefined {
    return undefined;
  }

  protected set(m: Moment) {
    const f = this.film!;
    const s = Math.round(m.s);
    const ref = this.pair("ref", m.radar.t);
    const motion = this.motionNow(m.radar.t);
    const sc = this.scopeNow(m);
    const { scope } = this.lay;
    this.radar.set(
      this.show(m, ref, motion),
      sc && {
        pair: sc.pair,
        kind: sc.kind,
        mask: ref,
        motion,
        at: sc.at,
        km: sc.km,
        x: scope.x / this.pic.w,
        y: scope.y / this.pic.h,
        r: (scope.r * H.scopeSize(sc.k)) / this.pic.w,
        alpha: H.scopeAlpha(sc.k),
      },
      [
        ...this.reel.soon("ref", f.chase.T0 + m.radar.t),
        ...this.reel.soon("vel", f.chase.T0 + m.radar.t),
      ],
    );
    const rate =
      (f.time[Math.min(f.n - 1, s + 3)] - f.time[Math.max(0, s - 3)]) *
      (HZ / 6);
    this.lines.set(
      m.line,
      Math.max(30, rate * 0.7),
      1,
      pxPerKm(m.cam.zoom, latOf(m.cam.y)) / Math.min(this.pic.w, this.pic.h),
    );
    this.ghost.set(1e8, 1, 1);
    this.warnLine.set(
      Math.min(m.line, 9e7),
      1,
      this.opts.warn && m.line < 1e7 ? 1 : 0,
    );
    if (this.funnels) {
      this.funnels.setFrame(f.torn, Math.min(m.line, f.to), {
        enabled: m.line < 1e7,
        maxFunnels: 8,
        heightScale: 1.25,
        steps: this.o.tier === "low" ? 26 : 46,
        minHeightPx: this.funnelPx * this.lay.u,
        minRadiusPx: 7 * this.lay.u,
        pxPerYd: 0.016 * this.lay.u,
        steady: !!window.__sswxClock?.running(),
        seen: this.seen(m),
      });
      if (this.sun && Math.abs(m.t - this.sunAt) > 240) {
        this.sunAt = m.t;
        const q = this.sun(
          new Date((f.chase.T0 + m.t) * 1000),
          f.lat[s],
          f.lon[s],
        );
        this.funnels.setSun(q.azimuth, q.altitude);
      }
    }
  }

  /* ---------- Drawn over the map, in the same instant it is */

  protected paint() {
    if (this.dead || !this.film) return;
    this.flight.drew();
    const c = this.o.canvas;
    const W = c.clientWidth;
    const Ht = c.clientHeight;
    if (!W || !Ht) return;
    const filming = !!window.__sswxClock?.running();
    // A file that was being made is long done, and nobody said so.
    if (this.fine && !filming && performance.now() - this.fine > 60_000)
      this.fine = 0;
    const dpr = Math.min(
      this.fine || filming
        ? window.devicePixelRatio || 1
        : Math.max(1, seenAt() * 1.25),
      this.o.tier === "low" ? 1.25 : 2,
    );
    const pw = Math.round(W * dpr);
    const ph = Math.round(Ht * dpr);
    if (c.width !== pw || c.height !== ph) {
      c.width = pw;
      c.height = ph;
      this.fonts = null;
    }
    const g = c.getContext("2d");
    if (!g) return;
    if (!this.fonts) {
      const cs = getComputedStyle(c);
      const fam = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
      this.fonts = {
        font: {
          display: fam("--ff-barlowc", "sans-serif"),
          mono: fam("--ff-jetbrains", "monospace"),
          body: fam("--ff-dmsans", "system-ui, sans-serif"),
        },
        ink: fam("--tv-text", "#f4efe2"),
      };
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, Ht);
    g.textBaseline = "alphabetic";
    const h: HudCtx = {
      g,
      w: W,
      h: Ht,
      u: this.lay.u,
      portrait: Ht > W,
      sec: this.now?.sec ?? 0,
      font: this.fonts.font,
      ink: this.fonts.ink,
    };
    if (this.open && this.now) this.draw(h, this.now);
    if (this.wantShot) this.freeze(c);
    // The loading screen, and its going. Never in a file: that is only made once all is in.
    const now = performance.now();
    const k = this.open ? 1 - (now - this.lifted) / LIFT : 1;
    if (k <= 0) this.shot = this.wantShot ? this.shot : null;
    else if (!filming && !this.wantShot)
      loader(
        h,
        this.lay,
        this.film,
        this.look,
        {
          p: this.open ? 1 : this.bar,
          have: this.reelState.have,
          want: this.reelState.want,
          map: this.open ? 1 : this.flight.p,
          trouble: this.reelState.trouble,
          shot: this.shot,
          t: (now - this.begun) / 1000,
        },
        ease(k),
      );
  }

  /** Keeps the picture on the screen now, for the loading screen to stand on. */
  protected freeze(words: HTMLCanvasElement) {
    const map = this.m.getCanvas?.();
    const w = Math.min(900, words.width);
    const h = Math.round((w * words.height) / words.width);
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    if (!g || !map) return;
    g.drawImage(map, 0, 0, w, h);
    g.drawImage(words, 0, 0, w, h);
    this.shot = c;
  }

  protected spot(lat: number, lon: number): H.Spot {
    return this.m.project([lon, lat]);
  }

  /** The turn the radar measured beside a tornado (mph) at the scan nearest a moment. */
  protected spinOf(w: PreparedTornado, t: number): number | null {
    const p = this.pair("vel", t);
    const f = this.film!;
    if (!p) return null;
    const s = p.k < 0.5 ? p.a : p.b;
    const at = s.time - f.chase.T0;
    if (at < w.start - 200 || at > w.end + 120) return null;
    return this.spinIn(s, w);
  }

  /** A moment the day slows down for, in words. */
  protected beatLine(b: Beat): Event {
    const w = this.film!.torn[b.i];
    const spin = b.kind === "peak" ? this.spinOf(w, b.t) : null;
    return {
      at: b.at - b.secs / 2,
      until: b.at + b.secs / 2,
      kick: "Storm-relative velocity",
      text:
        b.kind === "down"
          ? `${/^EF\d/.test(w.ef) ? w.ef : "Tornado"} touches down: ${w.name}`
          : spin != null && spin > 60
            ? `Peak strength: ${Math.round(spin)} mph of rotation`
            : w.maxwind > 0
              ? `Peak strength: ${Math.round(w.maxwind)} mph winds`
              : `Peak strength: ${w.name}`,
      ef: w.ef,
    };
  }

  protected draw(h: HudCtx, m: Moment) {
    const f = this.film!;
    const L = this.lay;
    const K = this.look;
    const s = m.s;
    const full = this.opts.info === "full";
    const some = this.opts.info !== "none";
    const u = L.u;
    const i = Math.round(s);

    H.divide(
      h,
      L,
      K,
      this.reel.has("vel") ? m.vel01 * (m.radar.a > 0.05 ? 1 : 0) : 0,
      0.16,
      m.mode === "half" && m.play > 0.5,
    );

    /* On the ground: tornadoes, how far, the car. */
    const lat = read(f.lat, s);
    const lon = read(f.lon, s);
    const me = this.spot(lat, lon);
    const live = m.line < 1e7;
    this.ground(h, m, me);
    if (live) {
      const hd = (read(f.head, s) * Math.PI) / 180;
      // About 20 picture units on the ground, whatever the zoom and tilt.
      const km =
        (21 * u) /
        ((512 * 2 ** m.cam.zoom) / (40075 * Math.cos((lat * Math.PI) / 180)));
      const step = (e: number, n: number) =>
        this.spot(
          lat + n / 111.195,
          lon + e / (111.195 * Math.cos((lat * Math.PI) / 180)),
        );
      const a = step(Math.sin(hd) * km, Math.cos(hd) * km);
      const b = step(Math.cos(hd) * km, -Math.sin(hd) * km);
      H.car(h, me, a, b, K.route, (m.sec / 1.3) % 1, 1);
    }

    if (some) {
      H.hero(h, L, f, K, m.hero);
      H.header(h, L, f, K, full ? m.play : 0);
      const near = this.pair("ref", m.radar.t) ?? this.pair("vel", m.radar.t);
      const scan =
        near && m.mode !== "off" ? (near.k < 0.5 ? near.a : near.b) : null;
      H.clock(h, L, f, K, m.t, scan, m.play);
      const d = f.dist[i];
      const foe = f.foe[i];
      H.dock(
        h,
        L,
        K,
        {
          p: m.p,
          mph: read(f.mph, s),
          miles: read(f.gone, s) * f.chase.miles,
          count: f.torn.filter((w) => w.start <= m.t).length,
          near:
            foe >= 0 && d < 100
              ? { mi: d, dir: this.dirTo(foe, i), ef: f.torn[foe].ef }
              : null,
          ticks: this.ticks,
          marks: this.marks,
          storm: [
            this.driveP(f, filmAt(f, f.storm[0])),
            this.driveP(f, filmAt(f, f.storm[1])),
          ],
        },
        m.play,
      );
    }
    if (full) this.extras(h, m, i);
    H.finale(h, L, f, K, some ? m.finale : 0, m.sec - (f.secs - f.tail) - 0.55);
    this.says(h);
  }

  /** What the viewer has to know when there is no radar to see. */
  protected says(h: HudCtx) {
    if (this.opts.radar === "off" || window.__sswxClock?.running()) return;
    const text = this.noRadar
      ? "This device can't draw the radar"
      : !this.reelState.want && this.sec < this.film!.lead + 3
        ? "The archive has no radar for this day"
        : "";
    if (text) H.notice(h, this.lay, text);
  }

  protected dirTo(foe: number, i: number) {
    const f = this.film!;
    const w = f.torn[foe];
    const p = tornadoPositionAt(
      w,
      Math.min(w.end, Math.max(w.start, f.time[i])),
    );
    const e = (p[1] - f.lon[i]) * Math.cos((f.lat[i] * Math.PI) / 180);
    const a = (Math.atan2(e, p[0] - f.lat[i]) * 180) / Math.PI;
    return POINTS[Math.round(((a + 360) % 360) / 45) % 8];
  }

  /** Tornado marks and tags on the map, nearest first, never two on the same spot. */
  protected ground(h: HudCtx, m: Moment, me: H.Spot) {
    const f = this.film!;
    const K = this.look;
    const u = this.lay.u;
    const live = m.line < 1e7;
    const t = m.line;
    const flat = 1 - smooth(16, 32, m.cam.pitch);
    const i = Math.round(m.s);
    const foe = f.foe[i];
    if (live && foe >= 0 && f.dist[i] < 18 && m.play > 0) {
      const w = f.torn[foe];
      const p = tornadoPositionAt(w, Math.min(w.end, Math.max(w.start, t)));
      H.gap(
        h,
        me,
        this.spot(p[0], p[1]),
        f.dist[i],
        K.torn,
        m.play * smooth(18, 13, f.dist[i]),
      );
    }
    const took: [number, number, number, number][] = [];
    const list = f.torn
      .map((w, q) => ({
        w,
        q,
        a: f.approaches.find((x) => x.tornadoIndex === q)?.metres ?? 1e9,
      }))
      .filter((x) => x.a < 130_000)
      .sort(
        (x, y) =>
          x.a / 1e5 -
          (EF_ORDER[x.w.ef] ?? -1) * 0.12 -
          (y.a / 1e5 - (EF_ORDER[y.w.ef] ?? -1) * 0.12),
      );
    for (const { w, q } of list) {
      if (t < w.start - 90) continue;
      const on = live && t <= w.end + 60;
      const at = on
        ? tornadoPositionAt(w, Math.max(w.start, Math.min(w.end, t)))
        : tornadoPositionAt(w, (w.start + w.end) / 2);
      const p = this.spot(at[0], at[1]);
      if (p.x < -80 || p.x > h.w + 80 || p.y < 0 || p.y > h.h) continue;
      if (on) H.spinner(h, p, K.ef[w.ef] ?? "#fff", m.sec, flat);
      const lift =
        (on
          ? lerp(FUNNEL * Math.sin((m.cam.pitch * Math.PI) / 180) + 8, 30, flat)
          : 20) * u;
      const name = on && q === foe ? w.name : undefined;
      const half = (name ? 40 + name.length * 6.4 : 34) * u;
      const box: [number, number, number, number] = [
        p.x - half,
        p.y - lift - 40 * u,
        p.x + half,
        p.y - lift,
      ];
      if (
        took.some(
          (b) =>
            box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1],
        )
      )
        continue;
      if (took.length >= 9) break;
      took.push(box);
      H.tag(h, K, p, { ef: w.ef, name, live: on, lift }, on ? 1 : 0.92);
    }
    /* The moment it was closest: rings go out from the tornado. */
    if (live)
      for (const a of f.approaches) {
        if (a.metres > 16_100) continue;
        const k = (m.sec - filmAt(f, a.at)) / 0.9;
        if (k < 0 || k > 1 || a.at < f.from || a.at > f.to) continue;
        const w = f.torn[a.tornadoIndex];
        const p = tornadoPositionAt(
          w,
          Math.min(w.end, Math.max(w.start, a.at)),
        );
        const z = this.spot(p[0], p[1]);
        const { g } = h;
        g.save();
        g.globalAlpha = (1 - k) * 0.9;
        g.strokeStyle = K.meet;
        for (const j of [0, 0.35]) {
          const r = (20 + 150 * clamp01(k - j)) * u;
          g.lineWidth = 5 * (1 - k) * u;
          g.beginPath();
          g.ellipse(
            z.x,
            z.y,
            r,
            r * Math.cos((m.cam.pitch * Math.PI) / 180),
            0,
            0,
            Math.PI * 2,
          );
          g.stroke();
        }
        g.restore();
      }
  }

  /** The scale, the nearest tornado's card and the scope. */
  protected extras(h: HudCtx, m: Moment, i: number) {
    const f = this.film!;
    const L = this.lay;
    const K = this.look;
    const u = L.u;
    const half = m.mode === "half";
    const sc = this.scopeNow(m);
    const wide = L.shape === "wide";
    const lx = L.x0;
    const ly = L.dock.y - 74 * u;
    if (m.mode !== "off")
      H.legend(h, L, K, m.vel01 > 0.5 && !half ? "vel" : "ref", m.play, lx, ly);
    if (half) H.legend(h, L, K, "vel", m.play, lx + 342 * u, ly);
    const room = (this.opts.scope ? L.scope.x - L.scope.r : L.x1) - lx - 24 * u;
    // What the day has slowed down for. The nearest tornado's card makes room for it.
    let hush = 0;
    if (m.mode === "beat")
      for (const b of f.beats) {
        event(
          h,
          { ...L, x1: lx + room, dock: { ...L.dock, y: ly - 6 * u } },
          K,
          this.beatLine(b),
          m.sec,
          m.play,
        );
        const off = Math.abs(m.sec - b.at) - b.secs / 2;
        hush = Math.max(hush, 1 - clamp01(off / 0.3));
      }
    const cw = Math.min(room, (wide ? 560 : 640) * u);
    for (const c of this.cards) {
      const k =
        clamp01(Math.min((m.sec - c.a) / 0.4, (c.b - m.sec) / 0.25)) *
        (1 - hush);
      if (k <= 0) continue;
      const w = f.torn[c.i];
      const p = tornadoPositionAt(w, Math.min(w.end, Math.max(w.start, m.t)));
      const d = mi(f.lat[i], f.lon[i], p[0], p[1]);
      const e = (p[1] - f.lon[i]) * Math.cos((f.lat[i] * Math.PI) / 180);
      const az = (Math.atan2(e, p[0] - f.lat[i]) * 180) / Math.PI;
      H.card(
        h,
        K,
        {
          t: w,
          mi: d,
          dir: POINTS[Math.round(((az + 360) % 360) / 45) % 8],
          age: m.t - w.start,
          over: m.t > w.end + 20,
          spin: this.spinOf(w, m.t),
        },
        clamp01(k) * m.play,
        lx,
        ly - 138 * u,
        cw,
      );
      break;
    }
    if (sc)
      H.scope(
        h,
        L,
        K,
        {
          at: sc.at,
          car: [read(f.lat, m.s), read(f.lon, m.s)],
          foe: sc.on
            ? {
                at: tornadoPositionAt(
                  sc.on,
                  Math.min(sc.on.end, Math.max(sc.on.start, m.t)),
                ),
                ef: sc.on.ef,
              }
            : null,
          kind: sc.kind,
          km: sc.km,
          spin: sc.on ? this.spinOf(sc.on, m.t) : null,
        },
        sc.k,
      );
  }
}
