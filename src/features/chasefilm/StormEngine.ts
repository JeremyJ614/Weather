import {
  EF_ORDER,
  tornadoPositionAt,
  type PreparedTornado,
} from "@/features/replay/core/chase";
import { stormMotion } from "@/features/replay/radar/motion";
import type { HudCtx } from "@/features/tv/scenes/video/clip";
import {
  latOf,
  lonOf,
  pxPerKm,
  type Cam,
  type Path,
} from "@/lib/chasefilm/camera";
import { polar, tallest, topNear } from "@/lib/chasefilm/level3";
import { lightAt, type Light } from "@/lib/chasefilm/light";
import type { Motion } from "@/lib/chasefilm/picks";
import {
  heroCam,
  lowness,
  padFor,
  rewindCam,
  skyPath,
} from "@/lib/chasefilm/skycam";
import {
  HZ,
  beatAt,
  blur,
  clamp01,
  filmAt,
  lerp,
  mi,
  read,
  sampleOf,
  smooth,
  type Beat,
  type Film,
  type ViewId,
} from "@/lib/chasefilm/story";
import { FilmEngine, type FilmOpts, type Moment } from "./engine";
import type { Lay } from "./hud";
import * as T from "./hud3d";
import type { Pair, Show } from "./RadarFilm";
import { StormFilm } from "./StormFilm";

/**
 * The second Storm Chase Replay (W16): the chase in 3D. The storms stand on the map as tall as
 * the radar measured them, in the light of that minute, and the camera comes down behind the
 * car as they close in. It runs on the first film's clock, scans and switches; what is here is
 * what it does differently.
 */
export type StormOpts = FilmOpts & { cloud: "solid" | "glass" | "off" };

const ease = (k: number) => {
  const t = clamp01(k);
  return t * t * (3 - 2 * t);
};
/** Real light needs a sun: how it stands until the sky's own code is here. */
const NOON = { az: 220, alt: 30 };

type Now = Moment & {
  /** 0 to 1 of the opening's still moment, and of the rewind after it. */
  still: number;
  back: number;
  /** How far the wind circle has opened. */
  lens: number;
  /** How far the wind has run out over all of the ground (slow motion), and the tornado it runs from. */
  flood: number;
  eye: [number, number] | null;
};

export class StormEngine extends FilmEngine {
  protected storm: StormFilm | null = null;
  protected events: (T.Event & { beat?: Beat })[] = [];
  protected tops = new Map<string, ReturnType<typeof topNear>>();
  protected best: { n: number; tall: number | null; spin: number | null } = {
    n: -1,
    tall: null,
    spin: null,
  };
  protected heading: Motion | null = null;
  protected sky: {
    t: number;
    az: number;
    alt: number;
    light: Light;
  } | null = null;
  protected glow: { az: number; alt: number } | null = null;
  protected titled = "";

  protected override funnelPx = 190;

  protected get cloud() {
    return (this.opts as StormOpts).cloud ?? "solid";
  }

  protected override wantsTops() {
    return this.cloud !== "off";
  }

  protected override layout(w: number, h: number): Lay {
    return T.layTwo(w, h);
  }

  protected override path(v: ViewId): Path {
    return skyPath(this.film!, v, this.pic);
  }

  protected override pads(c: Cam) {
    return padFor(this.pic, c.pitch);
  }

  protected override layers() {
    return ["film-storm", ...super.layers()];
  }

  override setFilm(f: Film) {
    this.events = [];
    this.tops?.clear();
    this.best = { n: -1, tall: null, spin: null };
    this.heading = null;
    this.glow = null;
    this.titled = "";
    super.setFilm(f);
    this.events = this.plan(f);
  }

  override setOpts(o: FilmOpts) {
    const was = this.cloud;
    super.setOpts(o);
    if ((was === "off") !== (this.cloud === "off")) this.loadRadar();
  }

  /** What gets a line of its own, and when: a tornado coming down near the car, and the closest pass. */
  protected plan(f: Film): (T.Event & { beat?: Beat })[] {
    const list: (T.Event & { w: number; beat?: Beat })[] = [];
    // Slow motion has the line to itself.
    for (const beat of f.beats)
      list.push({
        at: beat.at - beat.secs / 2,
        until: beat.at + beat.secs / 2 + 0.3,
        kick: "",
        text: "",
        ef: "",
        w: 99,
        beat,
      });
    const wind = (w: PreparedTornado) =>
      w.maxwind > 0 ? `${Math.round(w.maxwind)} mph winds` : "";
    const wide = (w: PreparedTornado) =>
      w.widthYd > 0
        ? `${Math.round(w.widthYd).toLocaleString("en-US")} yards wide`
        : "";
    f.approaches.forEach((a) => {
      const w = f.torn[a.tornadoIndex];
      const ef = (EF_ORDER[w.ef] ?? -1) + 1;
      const near = a.metres / 1609.34;
      if (near > 30) return;
      const [pa, po] = tornadoPositionAt(w, w.start);
      const at = filmAt(f, w.start);
      const s = Math.round(sampleOf(f, at));
      const d = mi(f.lat[s], f.lon[s], pa, po);
      if (w.start > f.from && w.start < f.to && d < 45)
        list.push({
          at: at - 0.1,
          until: at + 2.5,
          kick: `Tornado touches down ${T.far(d)} miles away`,
          text: [w.name, wind(w)].filter(Boolean).join(", "),
          ef: w.ef,
          w: ef * 1.4 - d / 14,
        });
      if (near < 12 && a.at > f.from && a.at < f.to)
        list.push({
          at: filmAt(f, a.at) - 0.25,
          until: filmAt(f, a.at) + 2.4,
          kick:
            near < 0.15 ? "On top of it" : `Closest pass: ${T.far(near)} miles`,
          text: [w.ef, wind(w), wide(w)].filter(Boolean).join(", "),
          ef: w.ef,
          w: ef * 1.4 + 3 - near / 3,
        });
    });
    const out: typeof list = [];
    const end = f.secs - f.tail;
    for (const e of list.sort((a, b) => b.w - a.w)) {
      if (e.at < f.lead || e.until > end + 0.4) continue;
      if (out.some((o) => e.at < o.until + 0.25 && e.until > o.at - 0.25))
        continue;
      out.push(e);
    }
    return out.sort((a, b) => a.at - b.at);
  }

  /** The wind circle sits on the tornado itself. */
  protected override eyes(f: Film) {
    const lat = new Float64Array(f.n);
    const lon = new Float64Array(f.n);
    let k = -1;
    for (let i = 0; i < f.n; i++) {
      if (f.foe[i] >= 0) k = f.foe[i];
      if (k < 0) {
        lat[i] = f.lat[i];
        lon[i] = f.lon[i];
        continue;
      }
      const w = f.torn[k];
      const p = tornadoPositionAt(
        w,
        Math.min(w.end, Math.max(w.start, f.time[i])),
      );
      lat[i] = p[0];
      lon[i] = p[1];
    }
    this.eye = { lat: blur(lat, HZ * 0.2), lon: blur(lon, HZ * 0.2) };
  }

  /* ---------- One frame */

  protected override moment(sec: number): Now {
    const f = this.film!;
    const v = Math.min(f.secs, sec);
    let s = sampleOf(f, v);
    let t = read(f.time, s);
    const hold = f.lead * 0.62;
    const still = clamp01(v / hold);
    const back = clamp01((v - hold) / (f.lead - hold));
    const opening = v < f.lead;
    if (opening) {
      // The day's best moment, barely moving; then the whole day runs backwards.
      t =
        back > 0
          ? lerp(f.peak + 20, f.from, ease(back))
          : f.peak + lerp(-50, 20, still);
      t = Math.min(f.to, Math.max(f.from, t));
      s = filmAt(f, t) * HZ;
    }
    const on = this.switches(v, sampleOf(f, v));
    const endAt = f.secs - f.tail;
    const finale = ease((v - endAt - 0.75) / 0.5);
    let cam = on.cam;
    if (opening) {
      const hero = heroCam(f, still, this.pic);
      cam = back > 0 ? rewindCam(hero, cam, f, back, this.pic) : hero;
    } else cam = this.own(cam, v, s);
    const flood = on.mode === "beat" && !opening ? on.vel01 : 0;
    const beat = flood > 0 ? beatAt(f.beats, v)?.beat : null;
    const w = beat && f.torn[beat.i];
    return {
      sec: v,
      s,
      t,
      line: t,
      radar: { t, a: on.show * (1 - 0.7 * ease((v - endAt) / 1)) },
      p: this.driveP(f, v),
      hero: opening ? 1 - ease(back * 3) : 0,
      play:
        ease((v - f.lead + 0.35) / 0.45) * (1 - ease((v - endAt - 0.1) / 0.4)),
      finale,
      vel01:
        on.mode === "auto"
          ? 0
          : on.mode === "beat"
            ? +(flood > 0.999)
            : on.vel01,
      lens: on.mode === "auto" && !opening ? on.vel01 : 0,
      flood,
      eye: w
        ? tornadoPositionAt(w, Math.min(w.end, Math.max(w.start, t)))
        : null,
      mode: on.mode,
      view: on.view,
      cam,
      still,
      back,
    };
  }

  /** Where the sun was, and its light, at a moment and place. */
  protected lightNow(t: number, lat: number, lon: number) {
    if (this.sky && Math.abs(this.sky.t - t) < 15) return this.sky;
    const q = this.sun?.(new Date((this.film!.chase.T0 + t) * 1000), lat, lon);
    const p = q ? { az: q.azimuth, alt: q.altitude } : NOON;
    this.sky = { t, ...p, light: lightAt(p.alt) };
    return this.sky;
  }

  /**
   * Where the light comes from after dark: across the way the camera looks at the day's best
   * moment, so every storm has a bright side and a dark one.
   */
  protected night() {
    this.glow ??= {
      az: (heroCam(this.film!, 0.5, this.pic).bearing + 255) % 360,
      alt: 34,
    };
    return this.glow;
  }

  /** The storms' usual heading, for the billows (one direction all day, so they never jump). */
  protected usual(): Motion {
    if (this.heading) return this.heading;
    const f = this.film!;
    const q = stormMotion(f.torn, f.peak);
    if (q) return (this.heading = { e: q.east, n: q.north });
    const r = this.reel.motion;
    if (r.length)
      return (this.heading = {
        e: r.reduce((a, x) => a + x.e, 0) / r.length,
        n: r.reduce((a, x) => a + x.n, 0) / r.length,
      });
    return { e: 14, n: 7 };
  }

  protected override show(
    m: Moment,
    ref: Pair | null,
    motion: Motion | null,
  ): Show {
    const n = m as Now;
    const out = super.show(m, ref, motion);
    const low = lowness(m.cam.pitch);
    return {
      ...out,
      alpha: m.radar.a * lerp(0.86, 0.72, low),
      ring: !out.vel
        ? null
        : n.eye && n.flood < 0.999
          ? { at: n.eye, km: this.floodKm(n) }
          : n.lens > 0.01
            ? { at: this.eyeAt(m.s), km: this.ringKm(m) * ease(n.lens) }
            : null,
    };
  }

  /** How far the wind has run out from the tornado: slowly at first, then past the horizon. */
  protected floodKm(n: Now) {
    return 3 * 90 ** n.flood;
  }

  /**
   * How much of the storms is left where wind is what the ground shows. It is measured under the
   * rain, right where they stand: solid ones would hide nearly all of it.
   */
  protected thin(m: Moment) {
    const flood = (m as Now).flood;
    return lerp(1, 0.24, m.vel01) * (1 - smooth(0.15, 0.95, flood));
  }

  protected eyeAt(s: number): [number, number] {
    return [read(this.eye.lat, s), read(this.eye.lon, s)];
  }
  protected ringKm(m: Moment) {
    const d = this.film!.dist[Math.round(m.s)];
    return Math.min(13, Math.max(6.5, (Number.isFinite(d) ? d : 20) * 0.7 + 5));
  }

  /** Heights are drawn taller the farther off the camera is, so storms stay storms on the map. */
  protected tallAt(across: number) {
    return lerp(1, 2.5, smooth(28, 190, across));
  }

  /** Kilometers across the picture's short side at the car. */
  protected acrossKm(c: Cam) {
    return Math.min(this.pic.w, this.pic.h) / pxPerKm(c.zoom, latOf(c.y));
  }

  protected override quiet() {
    super.quiet();
    this.storm?.set(null);
  }

  protected override put() {
    super.put();
    const m = this.m;
    if (!m.getLayer("film-lines") || m.getLayer("film-storm")) return;
    if (!this.storm) {
      const tier = this.o.tier;
      this.storm = new StormFilm("film-storm", this.look.ref, {
        px: tier === "low" ? 130_000 : tier === "mid" ? 260_000 : 430_000,
        steps: tier === "low" ? 40 : tier === "mid" ? 60 : 84,
        side: tier === "low" ? 256 : 384,
      });
    }
    try {
      m.addLayer(this.storm as unknown as object);
      m.moveLayer?.("film-storm");
      // The tornadoes stand in front of the storms they hang from.
      if (m.getLayer("funnels")) m.moveLayer?.("funnels");
    } catch {
      /* the style is still changing: the next frame tries again */
    }
  }

  /** Kilometers a place is past the car, the way the camera looks. */
  protected ahead(m: Moment, at: [number, number]) {
    const f = this.film!;
    const lat = read(f.lat, m.s);
    const b = (m.cam.bearing * Math.PI) / 180;
    return (
      111.195 *
      ((at[0] - lat) * Math.cos(b) +
        (at[1] - read(f.lon, m.s)) *
          Math.cos((lat * Math.PI) / 180) *
          Math.sin(b))
    );
  }

  /** Where the storms begin to stand: from the tornado on, unless it is too far off to wait for. */
  protected front(m: Moment) {
    const W = this.acrossKm(m.cam);
    const ramp = Math.min(24, Math.max(5, W * 0.19));
    const along = this.ahead(m, this.eyeAt(m.s));
    return {
      az: m.cam.bearing,
      km: Math.min(W * 0.42, Math.max(-5, along - ramp * 0.55)),
      ramp,
      // Seen across the ground, a storm nearer than the car would hide it. From above, or with the
      // whole day on the picture, none is in the way.
      k: smooth(36, 54, m.cam.pitch) * (1 - smooth(190, 300, W)),
    };
  }

  /** A tornado well past the front of the storms has them standing before it. */
  protected override seen(m: Moment) {
    if (!this.film || this.cloud === "off") return undefined;
    const c = this.front(m);
    const k = c.k * (this.cloud === "glass" ? 0.45 : 1) * this.thin(m);
    return (lat: number, lon: number) =>
      1 -
      k *
        smooth(
          c.km + c.ramp * 0.8,
          c.km + c.ramp * 1.7,
          this.ahead(m, [lat, lon]),
        );
  }

  protected override set(m: Moment) {
    const n = m as Now;
    super.set(m);
    const f = this.film!;
    const c = m.cam;
    const lat = latOf(c.y);
    const lon = lonOf(c.x);
    const sun = this.lightNow(m.t, lat, lon);
    const W = this.acrossKm(c);
    const low = lowness(c.pitch);
    const px = pxPerKm(c.zoom, lat);
    const dist = (1.5 * this.pic.h) / px;
    // The color of a storm's underside, lighter when the sun is behind the camera.
    const facing = 0.5 - 0.5 * Math.cos(((sun.az - c.bearing) * Math.PI) / 180);
    this.funnels?.setCloud(
      [0, 1, 2].map((i) =>
        Math.min(
          1,
          sun.light.fill[i] * lerp(0.7, 1.05, facing) +
            sun.light.sun[i] * 0.2 * facing,
        ),
      ) as [number, number, number],
    );
    if (!this.storm) return;
    // The ground worked on reaches from the car on past the storms the camera looks at.
    const half = Math.min(330, Math.max(125, dist * 1.35 + 60));
    const on = (half * 0.52 * low) / 111.195;
    const b = (c.bearing * Math.PI) / 180;
    const at: [number, number] = [
      lat + Math.cos(b) * on,
      lon + (Math.sin(b) * on) / Math.cos((lat * Math.PI) / 180),
    ];
    const glass = this.cloud === "glass" ? 0.46 : 1;
    const motion = this.usual();
    const km = (m.t - f.peak) / 1000;
    const end = ease((m.sec - (f.secs - f.tail)) / 1.1);
    const car: [number, number] = [read(f.lat, m.s), read(f.lon, m.s)];
    const title = m.hero;
    const tall = this.tallAt(W);
    this.writeTitle();
    this.storm.set({
      top: this.cloud === "off" ? null : this.pair("top", m.radar.t),
      ref: this.pair("ref", m.radar.t),
      motion: this.motionNow(m.radar.t),
      at,
      half,
      light: sun.light,
      sun,
      moon: this.night(),
      solid:
        this.cloud === "off"
          ? 0
          : glass *
            this.thin(m) *
            lerp(0.4, 1, smooth(30, 56, c.pitch)) *
            lerp(1, 0.55, smooth(190, 300, W)) *
            (1 - end),
      // The rain's colors inside them would be taken for the wind's.
      core: (this.cloud === "glass" ? 0.95 : 0.62) * (1 - m.vel01),
      tall,
      drift: [motion.e * km, motion.n * km],
      boil: (m.t - f.peak) * 0.0045 + m.sec * 0.05,
      haze: smooth(52, 70, c.pitch),
      car: { at: car, km: W * 0.2, k: 0.94 * (1 - low) },
      cut: this.front(m),
      // The funnel hangs from the storm's underside, whatever size it is drawn.
      base: Math.min(
        lerp(3.3, 1.5, smooth(45, 120, W)),
        (0.8 * this.funnelPx * this.lay.u) / px / tall,
      ),
      lens: n.eye
        ? { at: n.eye, km: this.floodKm(n), k: 1 }
        : n.lens > 0
          ? { at: this.eyeAt(m.s), km: this.ringKm(m) * n.lens, k: n.lens }
          : null,
      alpha: 1,
      title,
    });
  }

  /** The title for the sky, drawn again only when the picture's shape or the chase changes. */
  protected writeTitle() {
    const f = this.film!;
    const key = `${f.chase.day}${f.chase.title}${this.pic.w}x${this.pic.h}${!!this.fonts}`;
    if (key === this.titled || !this.storm || !this.fonts) return;
    this.titled = key;
    this.storm.write(
      this.opts.info === "none"
        ? null
        : T.skyTitle(
            this.pic.w,
            this.pic.h,
            this.lay,
            f.chase.title,
            this.fonts.font,
            this.fonts.ink,
            this.look.gold,
          ),
    );
  }

  /* ---------- Over the picture */

  /** A place on the picture, `km` up in the air (null: behind the camera). */
  protected air(lat: number, lon: number, km = 0): T.Pt | null {
    const p = this.storm?.matrix
      ? this.storm.spot(lat, lon, km, this.pic.w, this.pic.h)
      : km
        ? null
        : this.spot(lat, lon);
    return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : null;
  }

  /** The storm the film is about now: where it is, from the tornado it makes (or is about to, or made). */
  protected stormAt(m: Moment): { i: number; at: [number, number] } | null {
    const f = this.film!;
    const s = Math.round(m.s);
    let i: number = f.dist[s] < 60 ? f.foe[s] : -1;
    if (i < 0) {
      let best = 2700;
      f.torn.forEach((w, q) => {
        const gap = m.t < w.start ? w.start - m.t : m.t - w.end;
        if (gap >= best) return;
        const p = tornadoPositionAt(w, w.start);
        if (mi(f.lat[s], f.lon[s], p[0], p[1]) > 60) return;
        best = gap;
        i = q;
      });
    }
    if (i < 0) return null;
    const w = f.torn[i];
    const t = Math.min(w.end, Math.max(w.start, m.t));
    const p = tornadoPositionAt(w, t);
    const q = this.motionNow(m.t);
    const km = (m.t - t) / 1000;
    return {
      i,
      at: q
        ? [
            p[0] + (q.n * km) / 111.195,
            p[1] + (q.e * km) / (111.195 * Math.cos((p[0] * Math.PI) / 180)),
          ]
        : [p[0], p[1]],
    };
  }

  /** How high that storm stands, and where its top is. */
  protected topOf(m: Moment) {
    const st = this.stormAt(m);
    const pair = st && this.pair("top", m.t);
    if (!st || !pair) return null;
    const T0 = this.film!.chase.T0;
    const q = this.motionNow(m.t);
    const one = (x: Pair["a"]) => {
      const key = `${st.i}|${x.site}|${x.time}`;
      const dt = (T0 + m.t - x.time) / 1000;
      const back = (a: [number, number], k: number): [number, number] =>
        q
          ? [
              a[0] + (q.n * dt * k) / 111.195,
              a[1] +
                (q.e * dt * k) / (111.195 * Math.cos((a[0] * Math.PI) / 180)),
            ]
          : a;
      if (!this.tops.has(key)) {
        const from = back(st.at, -1);
        this.tops.set(key, topNear(x, from[0], from[1], 15));
      }
      const got = this.tops.get(key)!;
      return got && { ft: got.ft, at: back([got.lat, got.lon], 1) };
    };
    const a = one(pair.a);
    const b = pair.k > 0 ? one(pair.b) : a;
    if (!a || !b) return a ?? b;
    return {
      ft: lerp(a.ft, b.ft, pair.k),
      at: [lerp(a.at[0], b.at[0], pair.k), lerp(a.at[1], b.at[1], pair.k)] as [
        number,
        number,
      ],
    };
  }

  /** The day's records take a moment to work out: behind the loading screen, not in mid flight. */
  protected override prepare() {
    if (this.reelState.full) this.records();
    return super.prepare();
  }

  /** The day's tallest storm near the car and fastest rotation, from every scan that is in. */
  protected records() {
    const n = this.reel.has("top") * 1000 + this.reel.has("vel");
    if (this.best.n === n) return this.best;
    const f = this.film!;
    const T0 = f.chase.T0;
    const tall = tallest(
      this.reel.all("top").flatMap((s) => {
        const i = Math.round(sampleOf(f, filmAt(f, s.time - T0)));
        const q = topNear(s, f.lat[i], f.lon[i], 80);
        const { site, time } = s;
        return q
          ? [{ site, time, ft: q.ft, range: polar(s, q.lat, q.lon).range }]
          : [];
      }),
    );
    let spin = 0;
    for (const s of this.reel.all("vel")) {
      const t = s.time - T0;
      f.torn.forEach((w) => {
        if (t < w.start || t > w.end) return;
        const i = Math.round(sampleOf(f, filmAt(f, t)));
        const p = tornadoPositionAt(w, t);
        if (mi(f.lat[i], f.lon[i], p[0], p[1]) > 60) return;
        spin = Math.max(spin, this.spinOf(w, t) ?? 0);
      });
    }
    this.best = {
      n,
      tall: tall && tall > 20 ? tall * 1000 : null,
      spin: spin > 60 ? spin : null,
    };
    return this.best;
  }

  /** The tornadoes in sight, where their ratings go, the one that matters most first. */
  protected onGround(h: HudCtx, m: Moment, full: boolean): T.Mark[] {
    const f = this.film!;
    const lat = read(f.lat, m.s);
    const lon = read(f.lon, m.s);
    const foe = f.foe[Math.round(m.s)];
    const see = this.seen(m);
    const lift =
      this.funnelPx *
      this.lay.u *
      0.5 *
      Math.sin((m.cam.pitch * Math.PI) / 180);
    const out: (T.Mark & { rank: number })[] = [];
    f.torn.forEach((w, q) => {
      if (m.t < w.start || m.t > w.end + 40) return;
      const p = tornadoPositionAt(w, Math.min(w.end, m.t));
      const d = mi(lat, lon, p[0], p[1]);
      const k =
        Math.max(m.play, m.hero) *
        (1 - smooth(45, 65, d)) *
        smooth(w.start, w.start + 25, m.t) *
        (1 - smooth(w.end, w.end + 40, m.t)) *
        (see?.(p[0], p[1]) ?? 1);
      if (k < 0.02) return;
      const at = this.air(p[0], p[1]);
      if (!at || at.x < 0 || at.x > h.w || at.y < 0 || at.y > h.h) return;
      const near = q === foe && d < 45 && m.play > 0.5 && full;
      out.push({
        x: at.x,
        y: at.y - lift,
        ef: w.ef,
        name: near ? w.name : null,
        k,
        rank: (near ? 10 : 0) + (EF_ORDER[w.ef] ?? -1) - d / 200,
      });
    });
    return out.sort((a, b) => b.rank - a.rank);
  }

  protected override draw(h: HudCtx, m: Moment) {
    const n = m as Now;
    const f = this.film!;
    const L = this.lay;
    const K = this.look;
    const u = L.u;
    const s = m.s;
    const i = Math.round(s);
    const full = this.opts.info === "full";
    const some = this.opts.info !== "none";
    const lat = read(f.lat, s);
    const lon = read(f.lon, s);
    const sun = this.lightNow(m.t, lat, lon);
    const night = 1 - smooth(-4, 9, sun.alt);

    if (some) T.shades(h, L, m.play, Math.max(m.play, m.hero * 0.8));

    /* The wind circle, its edge lying on the ground. */
    const foe = f.foe[i];
    if (n.lens > 0) {
      const c = this.eyeAt(s);
      const km = this.ringKm(m) * ease(n.lens);
      const ring = Array.from({ length: 72 }, (_, q) => {
        const a = (q / 72) * Math.PI * 2;
        return this.air(
          c[0] + (Math.cos(a) * km) / 111.195,
          c[1] +
            (Math.sin(a) * km) / (111.195 * Math.cos((c[0] * Math.PI) / 180)),
        );
      });
      T.lens(
        h,
        K,
        ring,
        n.lens,
        foe >= 0 ? this.spinOf(f.torn[foe], m.t) : null,
        full,
        this.air(lat, lon),
      );
    }

    /* Slow motion: the edge of the wind as it runs out over the ground. */
    if (n.eye && n.flood < 0.999) {
      const km = this.floodKm(n);
      const [la, lo] = n.eye;
      const wide = 111.195 * Math.cos((la * Math.PI) / 180);
      T.wave(
        h,
        K,
        Array.from({ length: 145 }, (_, q) => {
          const a = (q / 144) * Math.PI * 2;
          return this.air(
            la + (Math.cos(a) * km) / 111.195,
            lo + (Math.sin(a) * km) / wide,
          );
        }),
        1 - smooth(0.7, 1, n.flood),
      );
    }

    /* Every tornado on the ground. */
    const me = this.air(lat, lon);
    if (some && m.finale < 0.5) T.badges(h, K, this.onGround(h, m, full));

    /* The truck. */
    if (me && m.finale < 1) {
      const up = this.air(lat, lon, 1);
      const zoom = Math.sin((Math.max(20, m.cam.pitch) * Math.PI) / 180);
      const px = up ? Math.hypot(up.x - me.x, up.y - me.y) / zoom : 0;
      const km = px > 0 ? (56 * u) / px : 1;
      const e = this.air(
        lat,
        lon + km / (111.195 * Math.cos((lat * Math.PI) / 180)),
      );
      const o = this.air(lat + km / 111.195, lon);
      const z = this.air(lat, lon, km);
      const a = (sun.az * Math.PI) / 180;
      const alt = (Math.max(4, sun.alt) * Math.PI) / 180;
      if (e && o && z)
        T.truck(
          h,
          me,
          { x: e.x - me.x, y: e.y - me.y },
          { x: o.x - me.x, y: o.y - me.y },
          { x: z.x - me.x, y: z.y - me.y },
          read(f.head, s),
          K.route,
          [
            Math.sin(a) * Math.cos(alt),
            Math.cos(a) * Math.cos(alt),
            Math.sin(alt),
          ],
          night,
          (m.sec / 1.4) % 1,
        );
    }

    if (some) {
      T.header(h, L, f, K, m.play);
      const near = this.pair("ref", m.t) ?? this.pair("vel", m.t);
      const scan =
        near && m.mode !== "off" ? (near.k < 0.5 ? near.a : near.b) : null;
      if (scan)
        T.scale(
          h,
          L,
          f,
          K,
          n.lens > 0.5 || m.mode === "half"
            ? "both"
            : m.vel01 > 0.5 || n.flood > 0.5
              ? "vel"
              : "ref",
          full ? scan : null,
          m.play,
        );
      const d = f.dist[i];
      T.strip(
        h,
        L,
        f,
        K,
        {
          p: m.p,
          t: m.t,
          mph: read(f.mph, s),
          miles: read(f.gone, s) * f.chase.miles,
          near:
            foe >= 0 && d < 45
              ? { mi: d, dir: this.dirTo(foe, i), ef: f.torn[foe].ef }
              : null,
          marks: this.marks,
        },
        m.play,
      );
    }
    if (full) {
      /* How tall the storm stands. */
      const top = this.topOf(m);
      if (top && m.play > 0 && this.cloud !== "off") {
        const W = this.acrossKm(m.cam);
        const stand = this.storm?.stands(top.at[0], top.at[1]) ?? 1;
        const ft = Math.min(top.ft, (this.records().tall ?? 99_000) / 1000);
        const km = ft * 0.3048 * this.tallAt(W) * stand * 0.95;
        const p = this.air(top.at[0], top.at[1], km);
        if (p) {
          const x = Math.min(L.x1 - 20 * u, Math.max(L.x0 + 20 * u, p.x));
          const y = Math.max(L.y0 + 190 * u, p.y);
          const seen =
            smooth(-60 * u, 20 * u, p.x) *
            (1 - smooth(h.w - 20 * u, h.w + 60 * u, p.x)) *
            (1 - smooth(120, 190, W)) *
            smooth(0.55, 0.8, stand) *
            (1 - n.lens) *
            smooth(0.3, 0.9, this.thin(m));
          T.note(
            h,
            L,
            K,
            { x, y },
            `${(Math.round(ft) * 1000).toLocaleString("en-US")} ft`,
            "storm top",
            m.play * seen,
            p.x > h.w * 0.6 ? -1 : 1,
            y > p.y ? 0 : 52,
          );
        }
      }
      for (const e of this.events)
        T.event(
          h,
          L,
          K,
          e.beat ? this.beatLine(e.beat) : e,
          m.sec,
          e.beat && m.mode !== "beat" ? 0 : m.play,
        );
    }
    if (some) {
      T.opening(h, L, f, K, m.hero);
      if (n.back > 0 && n.back < 1)
        T.rewind(h, L, f, m.t, Math.min(1, n.back * 6, (1 - n.back) * 5));
      if (m.finale > 0)
        T.close(
          h,
          L,
          f,
          K,
          this.records(),
          m.finale,
          m.sec - (f.secs - f.tail) - 0.75,
        );
    }
    this.says(h);
  }
}
