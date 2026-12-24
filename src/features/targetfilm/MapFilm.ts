import { growLabels, hideHills } from "@/features/chasefilm/basemap";
import { layOf } from "@/features/chasefilm/hud";
import type { GMap } from "@/features/chasefilm/engine";
import { Flight } from "@/features/chasefilm/flight";
import { LineFilm } from "@/features/chasefilm/LineFilm";
import type { Tier, TvMap } from "@/features/tv/core";
import type { HudCtx } from "@/features/tv/scenes/video/clip";
import { aimed, aimText, plainZoom, type Aim } from "@/lib/chasefilm/aim";
import {
  latOf,
  lonOf,
  mercX,
  mercY,
  nudge,
  type Cam,
  type Path,
} from "@/lib/chasefilm/camera";
import { NEAR_MI, type VKind } from "@/lib/chase/verify";
import { clamp01, lerp } from "@/lib/chasefilm/story";
import {
  RING_KM,
  buildPath,
  camAt,
  mercKm,
  overview,
  type ViewId,
} from "@/lib/targetfilm/camera";
import {
  HZ,
  partAt,
  spotAt,
  timeAt,
  warnEnd,
  type Part,
  type Spot,
  type Step,
  type TFilm,
} from "@/lib/targetfilm/story";
import { milesBetween } from "@/lib/warnings/reports";
import { DayRadar } from "./DayRadar";
import * as H from "./hud";
import { back, easeIO, pop, ramp, type TLook, rgb } from "./ink";
import { Player, seenAt } from "./Player";
import { DayReel } from "./reel";
import { Stage, type Arc, type Beam, type Disc, type Scene } from "./Stage";

/**
 * The Map film (ZW5): the camera, the day's real radar, the model's looks and everything that
 * landed, all read off one second.
 */
export type MapOpts = {
  view: ViewId;
  radar: boolean;
  warn: boolean;
  /** How much is written on the picture. */
  info: "full" | "light" | "none";
  /** The owner's own zoom and angle, over whatever the camera does. */
  aim: Aim;
};

const LAYERS = ["tf-radar", "tf-warn", "tf-ground", "tf-sky"];
/** The map's sharpness behind the loading screen: the same tiles, for a tenth of the drawing. */
const LOW = 0.4;

/** One target at one second: where it stands and what is happening to it. */
type LaneNow = {
  lane: number;
  /** The look whose spot it stands on (-1: none has picked it yet). */
  look: number;
  spot: Spot;
  x: number;
  y: number;
  /** How much of it is there. */
  k: number;
  lit: number;
  step: Step | null;
  /** Seconds into that step, and since the spot was struck. */
  age: number;
  since: number;
};
export type Moment = {
  sec: number;
  part: Part;
  /** The day's clock, ms. */
  t: number;
  cam: Cam;
  radar: { t: number; a: number; lane: number; near: number };
  scene: Scene;
  lanes: LaneNow[];
  ghosts: { lane: number; spot: Spot; a: number }[];
};

export class MapFilm extends Player<TFilm> {
  now: Moment | null = null;
  noRadar: string | null = null;
  /** The archive's silence has been put in the error inbox. */
  private told = false;
  private m: GMap;
  private room: H.Room;
  private reel: DayReel;
  private radar: DayRadar;
  private stage = new Stage("tf");
  private warnLine = new LineFilm("tf-warn");
  private flight: Flight;
  private path: Path | null = null;
  private pathKey = "";
  private line: H.Line | null = null;
  private colors: [number, number, number][];
  private scan: [number, number, number];
  private base: Cam | null = null;
  private size = "";
  /** The way whose map is in, the one on its way, and the look of the map it was for. */
  private flown = "";
  private flying = "";
  private skin: unknown = null;
  private homeWas = "";
  private restAt = 0;
  private wasRatio: number | null = null;
  private ratio = 1;
  private hills: string[] = [];

  constructor(
    private o: {
      map: TvMap;
      canvas: HTMLCanvasElement;
      tier: Tier;
      look: TLook;
      opts: MapOpts;
      onState: () => void;
    },
  ) {
    super(o.canvas, o.tier, o.onState);
    this.m = o.map as GMap;
    this.room = H.roomOf(this.lay, 1080, 1350, true, null);
    this.colors = o.look.lane.map(rgb);
    this.scan = rgb(o.look.scan);
    this.reel = new DayReel(() => {
      this.onState();
      this.m.triggerRepaint();
      const { short, full, have, want, why } = this.reel;
      if (!short || !full || this.told) return;
      this.told = true;
      reportError(
        new Error(`Target film: ${have} of ${want} radar pictures. ${why}`),
      );
    });
    this.radar = new DayRadar("tf-radar", o.look.ref, (why) => {
      this.noRadar = why;
      reportError(new Error(`Target film: ${why}`));
      this.onState();
    });
    this.flight = new Flight(this.m, o.tier);
    const cap = o.tier === "low" ? 1.15 : o.tier === "mid" ? 1.6 : 2;
    const r = this.m.getPixelRatio?.();
    if (r) {
      this.wasRatio = r;
      this.ratio = Math.min(r, cap, Math.max(1, seenAt() * 1.25));
    }
    this.m.stop();
    this.paint = this.paint.bind(this);
    this.m.on("render", this.paint);
  }

  destroy() {
    super.destroy();
    this.m.off("render", this.paint);
    this.reel.close();
    this.flight.release();
    for (const id of LAYERS)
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

  setFilm(f: TFilm) {
    const same = this.film?.day.day === f.day.day;
    // A new pace keeps its place in the story.
    const at = same && this.film ? this.sec / this.film.secs : 0;
    this.shut(same && this.open ? this.still() : null);
    this.film = f;
    this.rounds = 0;
    this.go(at * f.secs);
    this.resume = this.sec;
    if (!same) this.bar = 0;
    this.path = null;
    this.line = H.lineOf(f);
    this.warnings(f);
    this.measure(true);
    void this.reel.plan(f, this.tier, this.o.opts.radar);
  }

  setOpts(o: MapOpts) {
    const was = this.o.opts;
    this.o.opts = o;
    if (!this.film) return;
    if ((was.info === "none") !== (o.info === "none")) this.measure(true);
    if (was.view !== o.view) this.path = null;
    if (was.radar !== o.radar)
      void this.reel.plan(this.film, this.tier, o.radar);
  }

  private warnings(f: TFilm) {
    const T0 = f.lanes[0].at.length ? f.time[0] : 0;
    const w = this.o.look.warn;
    this.warnLine.load(
      f.warnings
        .slice()
        .sort((a, b) => Number(a.k === "TO") - Number(b.k === "TO"))
        .map((x) => ({
          pts: [...x.ring, x.ring[0]].map(
            ([lon, lat]) =>
              [mercX(lon), mercY(lat), -1e7] as [number, number, number],
          ),
          color: rgb(w[x.k]),
          width: x.k === "TO" ? 5.5 : x.k === "SV" ? 4 : 3,
          glow: x.k === "TO" ? 0.6 : 0.22,
          alpha: x.k === "FF" ? 0.6 : 1,
          life: [(x.t - T0) / 1000, (warnEnd(x) - T0) / 1000] as [
            number,
            number,
          ],
        })),
    );
  }

  /** How much of the day's radar is in, and what the archive still owes. */
  radarIs() {
    const { have, want, short, slow } = this.reel;
    return { have, want, short, slow };
  }

  /* ---------- Size and camera */

  private measure(force = false) {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const key = `${w}x${h}`;
    if (!w || !h || (!force && key === this.size)) return;
    this.size = key;
    this.lay = layOf(w, h);
    this.room = H.roomOf(
      this.lay,
      w,
      h,
      this.o.opts.info !== "none",
      this.film,
    );
    this.path = null;
    if (!this.film) return;
    this.base = overview(this.film, this.room.pic);
    window.__sswxHome = {
      center: [lonOf(this.base.x), latOf(this.base.y)],
      zoom: this.base.zoom,
      pitch: 0,
      bearing: 0,
    };
  }

  private way(): Path {
    const key = `${this.film!.day.day}|${this.film!.secs}|${this.size}|${this.o.opts.view}|${this.o.opts.info === "none"}`;
    if (!this.path || this.pathKey !== key) {
      this.path = buildPath(this.film!, this.room, this.o.opts.view);
      this.pathKey = key;
    }
    return this.path;
  }

  /** The camera's own zoom and angle at the moment on the picture, before the owner's. */
  bare() {
    if (!this.film || !this.now) return null;
    const c = camAt(this.way(), this.now.sec * HZ);
    return {
      zoom: plainZoom(c.zoom, Math.min(this.room.pic.w, this.room.pic.h)),
      tilt: Math.min(75, c.pitch),
      turn: ((c.bearing % 360) + 360) % 360,
    };
  }

  private camera(sec: number): Cam {
    const c = camAt(this.way(), sec * HZ);
    const f = this.film!;
    const open = f.parts[0].b;
    const end = f.parts[f.parts.length - 1].a;
    const k = ramp(open, open + 1, sec) * (1 - ramp(end, end + 1, sec));
    return aimed(
      c,
      this.o.opts.aim,
      k,
      { x: c.x, y: c.y },
      Math.min(this.room.pic.w, this.room.pic.h),
    );
  }

  /** With whatever the owner moved on the map itself laid over it. */
  private placed(c: Cam): Cam {
    const h = window.__sswxHome;
    const b = this.base;
    if (!h || !b) return c;
    const x = mercX(h.center[0]);
    const y = mercY(h.center[1]);
    const px = 512 * 2 ** h.zoom;
    // A place picked from the list, not a nudge: the camera stays there.
    if (Math.abs(x - b.x) * 360 > 8 || Math.abs(y - b.y) * 360 > 8)
      return { x, y, zoom: h.zoom, pitch: h.pitch, bearing: h.bearing };
    return nudge(
      c,
      {
        zoom: h.zoom - b.zoom,
        pitch: h.pitch,
        bearing: h.bearing,
        dx: ((x - b.x) * px) / this.room.pic.w,
        dy: ((y - b.y) * px) / this.room.pic.h,
      },
      this.room.pic,
    );
  }

  private point(c: Cam) {
    const { top, bottom, left, right } = this.room.pic;
    this.m.jumpTo({
      center: [lonOf(c.x), latOf(c.y)],
      zoom: c.zoom,
      pitch: c.pitch,
      bearing: c.bearing,
      padding: { top, bottom, left, right },
    });
  }

  private wayKey() {
    const h = window.__sswxHome;
    const home = h
      ? [...h.center, h.zoom, h.pitch, h.bearing]
          .map((x) => x.toFixed(3))
          .join()
      : "";
    this.way();
    return `${this.pathKey}#${home}@${aimText(this.o.opts.aim)}`;
  }

  /* ---------- Loading */

  protected lacks(): boolean {
    this.measure();
    if (!this.reel.full) return true;
    if (this.skin !== this.m.style) return true;
    const key = this.wayKey();
    if (key === this.flown) {
      this.restAt = 0;
      return false;
    }
    // The owner is still moving the map or turning a dial: the rest loads once it stands still.
    const now = performance.now();
    if (key !== this.homeWas) {
      this.homeWas = key;
      this.restAt = now;
    }
    this.go(this.sec);
    return now - this.restAt > (this.playing || this.fine ? 700 : Infinity);
  }

  protected load(): number {
    this.measure();
    if (this.m.style?._loaded === false) return 0;
    const f = this.film!;
    this.put();
    const key = this.wayKey();
    if (this.flying !== key || this.skin !== this.m.style) {
      this.flying = key;
      this.skin = this.m.style;
      const cams: Cam[] = [];
      for (let t = 0; t <= f.secs; t += 0.1)
        cams.push(this.placed(this.camera(t)));
      this.flight.plan(cams, this.placed(this.camera(this.resume)));
    }
    const map = this.flight.step((c) => this.point(c));
    this.dense(map ? this.ratio : LOW);
    if (map) this.flown = key;
    if (map && this.reel.full) return 1;
    this.radar.set(null);
    this.stage.set(null);
    this.warnLine.set(0, 1, 0);
    return Math.min(0.99, this.reel.p * 0.55 + this.flight.p * 0.44);
  }

  private dense(r: number) {
    const now = this.m.getPixelRatio?.();
    if (now && Math.abs(now - r) > 0.01) this.m.setPixelRatio?.(r);
  }

  /** Puts the film's layers on the map, and back again after a new basemap dropped them. */
  private put() {
    const m = this.m;
    if (m.getTerrain?.()) m.setTerrain?.(null);
    if (m.getLayer("tf-sky")) return;
    this.hills.push(...hideHills(m));
    const label = (
      m.getStyle?.() as { layers?: { id: string; type: string }[] } | undefined
    )?.layers?.find((l) => l.type === "symbol")?.id;
    try {
      growLabels(m, 1.5 * (this.lay.u || 1));
      for (const l of [this.radar, this.warnLine, this.stage.ground])
        if (!m.getLayer(l.id)) m.addLayer(l as unknown as object, label);
      m.addLayer(this.stage.sky as unknown as object);
      m.moveLayer?.("tf-sky");
    } catch {
      /* the style is still changing: the next frame tries again */
    }
  }

  protected again() {
    this.m.triggerRepaint();
  }

  /** The picture on the screen now, for the loading screen to stand on. */
  private still(): HTMLCanvasElement | null {
    const c = this.canvas;
    const w = Math.min(900, c.width);
    const out = document.createElement("canvas");
    out.width = w;
    out.height = Math.round((w * c.height) / Math.max(1, c.width));
    let ok = false;
    const once = () => {
      const g = out.getContext("2d");
      const map = this.m.getCanvas?.();
      if (!g || !map) return;
      g.drawImage(map, 0, 0, out.width, out.height);
      g.drawImage(c, 0, 0, out.width, out.height);
      ok = true;
    };
    // A map's picture can only be read while it draws.
    this.m.on("render", once);
    this.m.redraw?.();
    this.m.off("render", once);
    return ok ? out : null;
  }

  /* ---------- One second of it */

  private moment(sec: number): Moment {
    const f = this.film!;
    const part = partAt(f.parts, sec);
    const i = f.parts.indexOf(part);
    const was = f.parts[Math.max(0, i - 1)];
    /** Something that is one way in each part, eased from the part before. */
    const ease = (of: (p: Part) => number, over = 0.45) =>
      lerp(of(was), of(part), i ? ramp(part.a, part.a + over, sec) : 1);
    const t = timeAt(f, sec);
    const cam = this.camera(sec);
    const len = part.b - part.a;
    const out =
      part.id === "open"
        ? 1 - ramp(part.a + len * 0.6, part.a + len * 0.85, sec)
        : 1;

    const lanes: LaneNow[] = f.lanes.map((l, lane) => {
      const lit = ease((p) =>
        p.id === "close"
          ? p.lane === lane
            ? 1
            : 0.22
          : p.id === "paid"
            ? f.turns.some((x) => x.lane === lane)
              ? 1
              : 0.25
            : 1,
      );
      if (part.id === "close") {
        // A close-up is of the moment the storms came closest: it stands where it was then.
        const s = l.best;
        return {
          lane,
          look: s.look,
          spot: s,
          x: mercX(s.lon),
          y: mercY(s.lat),
          k: 1,
          lit,
          step: null,
          age: 0,
          since: 9,
        };
      }
      if (part.id === "open") {
        // The storms at their worst, over the targets as they stood then.
        const s = spotAt(l, f.peak) ?? l.end;
        const k = ramp(0.1 + lane * 0.15, 0.7 + lane * 0.15, sec) * out;
        return {
          lane,
          look: s.look,
          spot: s,
          x: mercX(s.lon),
          y: mercY(s.lat),
          k,
          lit,
          step: null,
          age: 0,
          since: 9,
        };
      }
      let step: Step | null = null;
      let look = -1;
      for (const p of f.parts)
        if (p.id === "look" && p.a <= sec)
          for (const x of p.steps)
            if (x.lane === lane && x.a <= sec) {
              step = x;
              look = p.look;
            }
      if (!step)
        return {
          lane,
          look: -1,
          spot: l.at[0],
          x: mercX(l.at[0].lon),
          y: mercY(l.at[0].lat),
          k: 0,
          lit,
          step: null,
          age: 0,
          since: 0,
        };
      const age = sec - step.a;
      const w = step.b - step.a;
      const spot = l.at[look];
      const from = look ? l.at[look - 1] : spot;
      const hit = strike(step.kind) * w;
      const slide =
        step.kind === "nudge" ? easeIO((age - w * 0.12) / (w * 0.55)) : 1;
      return {
        lane,
        look,
        spot,
        x: lerp(mercX(from.lon), mercX(spot.lon), slide),
        y: lerp(mercY(from.lat), mercY(spot.lat), slide),
        k:
          step.kind === "land" || step.kind === "move"
            ? clamp01((age - hit) / 0.05)
            : 1,
        lit,
        step,
        age,
        since: age - hit,
      };
    });

    /* Where the model had been, and the way it went from there. */
    const ghosts: Moment["ghosts"] = [];
    const arcs: Arc[] = [];
    const faint = ease((p) =>
      p.id === "open"
        ? 0
        : p.id === "paid"
          ? 1
          : p.id === "close"
            ? 0.1
            : p.id === "end"
              ? 0.6
              : 0.62,
    );
    for (const L of lanes) {
      const l = f.lanes[L.lane];
      const color = this.colors[L.lane];
      if (part.id === "open" || part.id === "close") continue;
      for (let j = 1; j <= L.look; j++) {
        const m = l.moves[j];
        if (!m || m.mi < 5) continue;
        const a = l.at[j - 1];
        const b = l.at[j];
        const here = j === L.look;
        const w = L.step ? L.step.b - L.step.a : 1;
        const on = here && L.step ? clamp01(L.age / (0.14 * w)) : 1;
        if (m.moved) ghosts.push({ lane: L.lane, spot: a, a: on * faint });
        arcs.push({
          a: [mercX(a.lon), mercY(a.lat)],
          b: [mercX(b.lon), mercY(b.lat)],
          h: 0,
          color,
          alpha: 0.85 * faint * L.lit,
          head: here ? easeIO((L.age - w * 0.3) / (w * 0.5)) : 1,
          tail: 0,
          trail: true,
        });
        if (here && m.moved && L.step && L.step.kind === "move") {
          const head = easeIO((L.age - w * 0.1) / (w * 0.42));
          const tail = easeIO((L.age - w * 0.36) / (w * 0.4));
          if (tail < 1 && head > 0)
            arcs.push({
              a: [mercX(a.lon), mercY(a.lat)],
              b: [mercX(b.lon), mercY(b.lat)],
              h: 0.34,
              color,
              alpha: 1 - ramp(0.86, 1, tail),
              head,
              tail,
            });
        }
      }
    }

    const discs: Disc[] = [];
    const beams: Beam[] = [];
    for (const q of ghosts)
      discs.push({
        x: mercX(q.spot.lon),
        y: mercY(q.spot.lat),
        r: mercKm(RING_KM, q.spot.lat),
        color: this.colors[q.lane],
        a: q.a * 0.75,
        draw: 1,
        fill: part.id === "paid" ? 0.5 : 0,
        ghost: 1,
        spin: 0,
        shock: 1,
      });
    for (const L of lanes) {
      const color = this.colors[L.lane];
      const s = L.step;
      const w = s ? s.b - s.a : 1;
      const lands = s && (s.kind === "land" || s.kind === "move");
      const x = L.x;
      const y = L.y;
      if (L.k > 0) {
        const pulse =
          s?.kind === "hold" || s?.kind === "nudge"
            ? clamp01((L.age - w * 0.15) / 0.9)
            : 1;
        discs.push({
          x,
          y,
          r: mercKm(RING_KM, L.spot.lat),
          color,
          a: L.k * L.lit,
          draw: lands
            ? Math.max(0.0001, pop(L.since / Math.max(0.35, w * 0.32)))
            : 1,
          // From close by the ring is most of the picture: the storms show through it.
          fill:
            part.id === "close" ? 0.25 : lands ? ramp(0.1, 0.7, L.since) : 1,
          ghost: 0,
          spin: sec * 0.16 + L.lane * 0.4,
          shock: lands ? clamp01(L.since / Math.min(1.15, w * 0.6)) : pulse,
        });
      }
      const falls = lands ? clamp01(1 - (L.since + 0.16) / 0.16) : 0;
      if (falls < 1 && (L.k > 0 || lands))
        beams.push({
          x,
          y,
          color,
          a: (L.k > 0 ? 1 : 0.9) * L.lit * (part.id === "open" ? L.k : 1),
          tall: 0.46,
          drop: falls,
          hot: lands ? Math.exp(-Math.max(0, L.since) * 3.2) : 0,
        });
      // A target that has just been left: its light goes back up.
      if (s?.kind === "move" && L.k <= 0 && L.look > 0) {
        const a = f.lanes[L.lane].at[L.look - 1];
        beams.push({
          x: mercX(a.lon),
          y: mercY(a.lat),
          color,
          a: 1 - clamp01(L.age / (0.16 * w)),
          tall: 0.46,
          drop: easeIO(L.age / (0.16 * w)),
          hot: 0,
        });
      }
    }

    let scan: Scene["scan"] = null;
    if (part.id === "look") {
      const [a, b] = part.scan;
      const over = b + (b - a) * 0.75;
      if (sec < over) {
        const all = f.lanes.flatMap((l) => l.at);
        const xs = all.map((s) => mercX(s.lon));
        const ys = all.map((s) => mercY(s.lat));
        const r = mercKm(620, all[0].lat);
        scan = {
          x0: Math.min(...xs) - r,
          x1: Math.max(...xs) + r,
          y0: Math.min(...ys) - r,
          y1: Math.max(...ys) + r,
          at: easeIO((sec - a) / ((b - a) * 1.12)) * 1.04,
          color: this.scan,
          a: ramp(a, a + 0.12, sec) * (1 - ramp(b, over, sec)),
        };
      }
    }

    // Where the clock jumps, the radar goes out and comes back.
    let cut = 1;
    for (const p of [was, part]) {
      const j = f.parts.indexOf(p);
      const next = f.parts[j + 1];
      if (!next) continue;
      const a = f.time[Math.max(0, Math.floor(p.b * HZ) - 1)];
      const b = f.time[Math.min(f.n - 1, Math.ceil(next.a * HZ) + 1)];
      if (Math.abs(a - b) < 40 * 60_000) continue;
      cut = Math.min(cut, clamp01(Math.abs(sec - p.b) / 0.28));
    }
    const near =
      part.id === "close"
        ? ramp(part.a + 0.12 * len, part.a + 0.3 * len, sec)
        : 0;
    const radar = {
      t,
      a:
        cut *
        ease((p) =>
          p.id === "look"
            ? 0.42
            : p.id === "paid"
              ? 0.3
              : p.id === "end"
                ? 0.34
                : 0.94,
        ),
      lane: part.id === "close" ? part.lane : -1,
      near,
    };
    const dim = ease((p) =>
      p.id === "look"
        ? 0.36
        : p.id === "paid"
          ? 0.42
          : p.id === "end"
            ? 0.4
            : p.id === "close"
              ? 0.16
              : p.id === "open"
                ? 0.14
                : 0.06,
    );
    return {
      sec,
      part,
      t,
      cam,
      radar,
      scene: { dim, t: sec, zoom: cam.zoom, discs, beams, arcs, scan },
      lanes,
      ghosts,
    };
  }

  protected show(sec: number) {
    const m = this.moment(sec);
    this.now = m;
    this.put();
    const c = this.placed(m.cam);
    m.scene.zoom = c.zoom;
    this.point(c);
    const { opts } = this.o;
    const pair = opts.radar ? this.reel.at(m.radar.t) : null;
    const sheet = m.radar.lane >= 0 ? this.reel.patch(m.radar.lane) : null;
    this.radar.set(
      pair && {
        pair,
        alpha: m.radar.a,
        patch: sheet && { sheet, alpha: m.radar.near },
      },
    );
    this.stage.set(m.scene);
    const T0 = this.film!.time[0];
    const told =
      m.part.id === "look"
        ? 0.45
        : m.part.id === "paid" || m.part.id === "end"
          ? 0
          : 1;
    this.warnLine.set((m.t - T0) / 1000, 1, opts.warn ? told : 0);
    this.m.triggerRepaint();
  }

  /* ---------- Everything written */

  private spot(lat: number, lon: number) {
    return this.m.project([lon, lat]);
  }

  private paint() {
    if (this.dead || !this.film) return;
    this.flight.drew();
    const h = this.begin();
    if (!h) return;
    if (this.open && this.now) this.write(h, this.now);
    const k = this.veil();
    if (k > 0) {
      const f = this.film;
      const { have, want } = this.reel;
      H.loading(
        h,
        this.o.look,
        {
          p: this.open ? 1 : this.bar,
          have,
          want,
          map: this.flight.p,
          trouble: this.reel.slow || !!this.reel.short,
          shot: this.shot,
          t: (performance.now() - this.begun) / 1000,
          title: "HOW CLOSE WAS IT?",
          sub: H.longDay(f.day.day),
          rows: [
            ...(want
              ? ([["The day's radar", `${have} of ${want}`, this.reel.p]] as [
                  string,
                  string,
                  number,
                ][])
              : []),
            [
              "The map along the way",
              `${Math.round(this.flight.p * 100)}%`,
              this.flight.p,
            ],
          ],
        },
        easeIO(k),
      );
    }
  }

  private write(h: HudCtx, m: Moment) {
    const f = this.film!;
    const { look, opts } = this.o;
    const L = this.lay;
    const R = this.room;
    const p = m.part;
    const done = p.id === "close" || p.id === "paid" || p.id === "end";
    this.marks(h, m, done);
    if (opts.info === "none") return;

    /* The bar, the boards and the day's line: there from the first look until the numbers close it. */
    const first = f.parts[0].b;
    const last = f.parts[f.parts.length - 1];
    const paid = f.parts.find((x) => x.id === "paid");
    const boards =
      ramp(first - 0.1, first + 0.4, m.sec) *
      (1 - ramp((paid ?? last).a - 0.05, (paid ?? last).a + 0.3, m.sec));
    // In time for the clock to be seen spinning back.
    const bar = ramp(first * 0.7, first * 0.84, m.sec);
    H.opening(h, L, look, f, m.sec, first);
    if (p.id === "open")
      H.rewind(h, R, look, bar * (1 - ramp(first - 0.16, first, m.sec)));
    if (p.id === "look") {
      const turn = f.turns.filter((x) => x.look === p.look);
      const looks = [...new Set(f.turns.map((x) => x.look))];
      if (opts.info === "full")
        H.tellLook(h, L, R, look, f, {
          part: p,
          sec: m.sec,
          t: m.t,
          nth: turn.length ? looks.indexOf(p.look) + 1 : 0,
          of: looks.length,
        });
      const move = p.steps.find((x) => x.kind === "move");
      if (move) {
        const n = looks.indexOf(p.look) + 1;
        const life = Math.min(1.05, (move.b - move.a) * 0.34);
        H.slam(
          h,
          R,
          look,
          "RETARGET",
          looks.length > 1
            ? `${n} OF ${looks.length} · ${H.timeCT(m.t)} CT`
            : `${H.timeCT(m.t)} CT`,
          m.sec - (move.a - life * 0.55),
          life,
        );
      }
    }
    if (p.id === "run" && opts.info === "full") this.news(h, m);
    if (p.id === "close") H.tellClose(h, R, look, f, p, m.sec);
    if (p.id === "paid") H.tellPaid(h, L, R, look, f, p, m.sec);
    if (p.id === "end") H.closing(h, L, look, f, m.sec - p.a);
    H.topBar(
      h,
      L,
      look,
      {
        t: m.t,
        day: f.day.day,
        running: p.id === "run" ? 1 : p.id === "open" ? -1 : 0,
      },
      bar,
      1 - ramp((paid ?? last).a, (paid ?? last).a + 0.3, m.sec),
    );
    if (boards > 0) {
      for (const l of m.lanes) this.board(h, m, l, boards);
      if (this.line) H.dayLine(h, R.dock, look, this.line, m.t, boards);
    }
    if (opts.radar && !window.__sswxClock?.running()) {
      if (this.noRadar) H.notice(h, R, "This device can't draw the radar");
      else if (this.reel.short === "all")
        H.notice(h, R, "The radar archive isn't answering");
    }
  }

  private board(h: HudCtx, m: Moment, l: LaneNow, k: number) {
    const f = this.film!;
    const p = m.part;
    if (l.look < 0) return;
    const done = p.id === "close";
    // A card counts what fell near the spot while it was the target, and nothing from before.
    const s =
      l.k > 0 || !l.step ? l.spot : f.lanes[l.lane].at[Math.max(0, l.look - 1)];
    const got: Record<VKind, number> = { t: 0, w: 0, h: 0 };
    const fresh: Record<VKind, number> = { t: 9, w: 9, h: 9 };
    let near: number | null = null;
    for (const r of f.reports) {
      if (r.t < s.from || r.t >= s.until || (!done && r.at > m.sec)) continue;
      const mi = away(s, r);
      if (near == null || mi < near) near = mi;
      if (mi > NEAR_MI) continue;
      got[r.k]++;
      fresh[r.k] = Math.min(fresh[r.k], done ? 9 : m.sec - r.at);
    }
    const looked = f.parts.find((x) => x.id === "look")!;
    const run =
      p.id === "look"
        ? 1 - ramp(p.a, p.a + 0.3, m.sec)
        : p.id === "run"
          ? ramp(p.a, p.a + 0.4, m.sec)
          : 1;
    const landed = l.step?.kind === "land";
    const from = l.look ? f.lanes[l.lane].at[l.look - 1].score : 0;
    const up = landed
      ? pop(l.since / 0.8)
      : l.step
        ? easeIO((l.age - (l.step.b - l.step.a) * 0.3) / 0.7)
        : 1;
    H.card(h, this.room.cards[l.lane], this.o.look, {
      lane: l.lane,
      spot: s,
      k: k * (landed && l.look === 0 ? clamp01(l.since / 0.4) : 1),
      lit: l.lit,
      score: lerp(from, l.spot.score, up),
      run: p === looked || (p.id === "look" && !l.step) ? 0 : run,
      got,
      fresh,
      near: near == null || near > 250 ? null : near,
      flip: l.step?.kind === "move" ? clamp01((l.since + 0.12) / 0.34) : 0,
    });
  }

  /** The report beside a target that has just come in. */
  private news(h: HudCtx, m: Moment) {
    const f = this.film!;
    const p = m.part;
    let best: {
      r: TFilm["reports"][number];
      lane: number;
      mi: number;
      w: number;
    } | null = null;
    const hold = Math.min(1.7, 0.05 * f.secs);
    for (const r of f.reports) {
      const age = m.sec - r.at;
      if (age < 0 || age > hold) continue;
      for (const lane of r.near) {
        const mi = away(spotAt(f.lanes[lane], r.t)!, r);
        const w = (r.k === "t" ? 3 : 1) * (1 - age / (hold * 1.6)) - mi / 400;
        if (!best || w > best.w) best = { r, lane, mi, w };
      }
    }
    if (!best) return;
    const { r, lane, mi } = best as {
      r: TFilm["reports"][number];
      lane: number;
      mi: number;
    };
    H.newsFlash(h, this.room, this.o.look, {
      kind: r.k,
      place: r.p,
      t: r.t,
      lane,
      mi,
      mag: r.m,
      age: m.sec - r.at,
      left: Math.min(hold - (m.sec - r.at), p.b - m.sec),
    });
  }

  /** Reports, names and the tape measure, where they are on the map. */
  private marks(h: HudCtx, m: Moment, done: boolean) {
    const f = this.film!;
    const { look, opts } = this.o;
    const { w } = h;
    const p = m.part;
    const quiet = p.id === "look" ? 0.4 : p.id === "paid" ? 0.85 : 1;
    const out = (x: number, y: number) =>
      x < -40 || y < -40 || x > w + 40 || y > h.h + 40;
    const list = f.reports.filter((r) =>
      done ? true : p.id === "open" ? r.t <= m.t : r.at <= m.sec,
    );
    /** Beside a target: while it stood there, and in "did moving help?" what came after. */
    const both =
      p.id === "paid"
        ? f.turns.flatMap((x) => [
            { s: x.from, from: x.to.from },
            { s: x.to, from: x.to.from },
          ])
        : null;
    const beside = (r: TFilm["reports"][number]) =>
      both
        ? both.some((q) => r.t >= q.from && away(q.s, r) <= NEAR_MI)
        : p.id === "close"
          ? r.near.includes(p.lane) &&
            spotAt(f.lanes[p.lane], r.t) === f.lanes[p.lane].best
          : r.near.length > 0;
    // Tornadoes last, so nothing covers them.
    for (const kind of ["h", "w", "t"] as const)
      for (const r of list) {
        if (r.k !== kind) continue;
        const q = this.spot(r.la, r.lo);
        if (out(q.x, q.y)) continue;
        const near = beside(r);
        const age = done || p.id === "open" ? 9 : m.sec - r.at;
        if (p.id === "run" && age < 1.4)
          for (const i of r.near) {
            const s = spotAt(f.lanes[i], r.t)!;
            H.ping(h, look.lane[i], this.spot(s.lat, s.lon), q, age);
          }
        H.report(h, look, r.k, q.x, q.y, near, age, quiet * (near ? 1 : 0.85));
      }
    if (p.id === "close") {
      const s = f.lanes[p.lane].best;
      if (s.to) {
        const len = p.b - p.a;
        const run = easeIO((m.sec - p.a - len * 0.12) / (len * 0.4));
        const [x0, y0] = [mercX(s.lon), mercY(s.lat)];
        const [x1, y1] = [mercX(s.to.r.lo), mercY(s.to.r.la)];
        H.tape(
          h,
          look,
          s,
          (k) => this.spot(latOf(lerp(y0, y1, k)), lonOf(lerp(x0, x1, k))),
          run,
          ramp(p.a + 0.1 * len, p.a + 0.16 * len, m.sec) *
            (1 - ramp(p.b - 0.25, p.b, m.sec)),
        );
      }
    }
    if (opts.info === "none") return;
    for (const l of m.lanes) {
      if (l.k <= 0 || !["look", "run", "paid"].includes(p.id)) continue;
      const q = this.spot(l.spot.lat - NEAR_MI / 69.05, l.spot.lon);
      H.ringMark(
        h,
        look.lane[l.lane],
        q.x,
        q.y,
        l.lit * ramp(0.5, 0.9, l.since),
      );
    }
    /* The names. */
    const taken: { x: number; y: number; w: number; h: number }[] = [];
    const hits = (b: { x: number; y: number; w: number; h: number }) =>
      taken.some(
        (t) =>
          b.x < t.x + t.w &&
          t.x < b.x + b.w &&
          b.y < t.y + t.h &&
          t.y < b.y + b.h,
      );
    const B = this.room.told;
    /** How far down the words come. */
    const words =
      p.id === "look" && opts.info === "full"
        ? B.y + (p.steps.some((x) => x.kind === "move") ? 296 : 150) * h.u
        : p.id === "close"
          ? B.y + B.h
          : p.id === "paid"
            ? B.y + 150 * h.u
            : 0;
    // The one being told gets the first pick of the room.
    const names = [
      ...[...m.lanes]
        .sort((a, b) => b.lit - a.lit)
        .filter((l) => l.k > 0 && l.lit > 0.4)
        .map((l) => ({
          lane: l.lane,
          name: l.spot.name,
          ghost: false,
          at: this.spot(latOf(l.y), lonOf(l.x)),
          k:
            (l.step && l.step.kind !== "hold" && l.step.kind !== "nudge"
              ? back(clamp01((l.since - 0.1) / 0.35))
              : 1) * (p.id === "open" ? l.k : 1),
          a: ramp(0.4, 0.8, l.lit),
        })),
      ...m.ghosts
        .filter(
          (q) => q.a > 0.3 && !m.lanes.some((l) => l.spot.name === q.spot.name),
        )
        .map((q) => ({
          lane: q.lane,
          name: q.spot.name,
          ghost: true,
          // On the far edge of its ring: what fell inside it stays clear to see.
          at: this.spot(q.spot.lat + NEAR_MI / 69.05, q.spot.lon),
          k: 1,
          a: q.a,
        })),
    ];
    for (const n of names) {
      if (out(n.at.x, n.at.y) || n.k <= 0.01) continue;
      const wide =
        (n.name.length * (n.ghost ? 12 : 16) + (n.ghost ? 30 : 84)) * h.u;
      const tall = (n.ghost ? 44 : 54) * h.u;
      const lift = (n.ghost ? 6 : 58) * h.u;
      const at = (y: number) => ({ x: n.at.x - wide / 2, y, w: wide, h: tall });
      const free = (b: ReturnType<typeof at>) => b.y >= words && !hits(b);
      const over = free(at(n.at.y - lift - tall));
      // With no room above it or under it, its color and its card say which one it is.
      if (!over && !free(at(n.at.y + lift))) continue;
      const side = over ? 1 : -1;
      h.g.globalAlpha = n.a;
      const b = H.flag(h, look, n, n.at.x, n.at.y, n.k, side);
      h.g.globalAlpha = 1;
      if (b) taken.push(b);
    }
  }
}

/** When in a step its spot is struck, as a share of it. */
const strike = (k: Step["kind"]) =>
  k === "move" ? 0.52 : k === "land" ? 0.24 : 0;

const away = (s: { lat: number; lon: number }, r: { la: number; lo: number }) =>
  milesBetween(s.lat, s.lon, r.la, r.lo);
