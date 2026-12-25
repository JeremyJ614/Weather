import { moonIllumination, moonPosition, sunPosition } from "@/lib/sky/astro";
import type { Kind } from "@/features/weather/kinds";
import { place, skyColors, smooth, sunlight, toned, type Air } from "./air";
import { form, type Clouds } from "./clouds";
import { LOOKS } from "./state";

/**
 * Draws the real sky into a box at the top of the page (upgrade 10.2): the air, the sun or moon
 * where they truly are, stars, clouds lit by that sun, rain, snow and lightning. Each part is
 * painted once and then only moved or faded, so it costs a phone almost nothing to keep alive.
 */
export type Now = {
  at: number;
  lat: number;
  lon: number;
  kind: Kind;
  /** Miles an hour; clouds drift with it. */
  wind: number;
};
export type Tier = "high" | "mid" | "low";

const css = (c: ArrayLike<number>, a = 1) =>
  `rgb(${Math.round(c[0])} ${Math.round(c[1])} ${Math.round(c[2])} / ${a})`;
const make = <K extends keyof HTMLElementTagNameMap>(
  to: HTMLElement,
  tag: K,
  style: Partial<CSSStyleDeclaration>,
) => {
  const el = document.createElement(tag);
  Object.assign(el.style, { position: "absolute", ...style });
  to.append(el);
  return el;
};
/** Whole days from a fixed date, so a day keeps its own clouds. */
const seedOf = (n: Now) =>
  Math.floor(n.at / 10_800_000) * 7 + Math.round(n.lat * 10 + n.lon);

const W = 26;
const H = 24;

export class Painter {
  private air: HTMLCanvasElement;
  private stars: HTMLCanvasElement;
  private body: HTMLDivElement;
  private moon: HTMLCanvasElement;
  private decks: {
    el: HTMLDivElement;
    c: HTMLCanvasElement;
    run?: Animation;
  }[] = [];
  private bolts: HTMLDivElement;
  private falls: HTMLCanvasElement;
  private moving: Animation[] = [];
  private clouds: { key: string; c: Clouds } | null = null;
  private job = 0;
  /** The color at the very top, for the header and the phone's own status bar. */
  top = "";

  constructor(
    private box: HTMLElement,
    private tier: Tier,
  ) {
    const all = { inset: "0", width: "100%", height: "100%" };
    this.air = make(box, "canvas", all);
    this.stars = make(box, "canvas", { ...all, opacity: "0" });
    this.body = make(box, "div", {
      left: "0",
      top: "0",
      width: "420px",
      height: "420px",
      margin: "-210px 0 0 -210px",
    });
    this.moon = make(box, "canvas", {
      left: "0",
      top: "0",
      width: "46px",
      height: "46px",
      margin: "-23px 0 0 -23px",
    });
    for (const n of [0, 1]) {
      const el = make(box, "div", {
        left: "0",
        top: n ? "0" : "-4%",
        width: n ? "240%" : "170%",
        height: n ? "78%" : "56%",
        opacity: n ? "1" : "0.55",
      });
      const c = make(el, "canvas", {
        inset: "0",
        width: "100%",
        height: "100%",
      });
      this.decks.push({ el, c });
    }
    this.bolts = make(box, "div", {
      inset: "0",
      opacity: "0",
      background:
        "radial-gradient(60% 42% at 68% 20%, rgb(214 224 255 / 0.55), rgb(150 170 255 / 0.16) 55%, transparent 78%)",
    });
    this.falls = make(box, "canvas", {
      left: "0",
      top: "-260px",
      width: "100%",
      height: "calc(100% + 260px)",
      display: "none",
    });
  }

  /** Shows a moment. `quick` is for a finger dragging time: the same clouds, only relit. */
  show(now: Now, quick = false) {
    const when = new Date(now.at);
    const sun = sunPosition(when, now.lat, now.lon);
    const look = LOOKS[now.kind];
    const a: Air = {
      alt: sun.altitude,
      az: sun.azimuth,
      cover: look.cover,
      heavy: look.heavy,
      haze: look.haze,
      tint: look.tint,
    };
    this.paintAir(a);
    this.paintBodies(now, a, when);
    if (!quick) {
      this.paintStars(a);
      this.fall(look.fall, look.hard ?? 0, now.wind);
      this.storm(!!look.storm);
    }
    void this.paintClouds(now, a, quick);
  }

  private paintAir(a: Air) {
    const px = skyColors(W, H, a);
    const [w, h] = [208, 232];
    const g = fit(this.air, w, h);
    const out = g.createImageData(w, h);
    const d = out.data;
    for (let y = 0; y < h; y++) {
      const fy = (y / (h - 1)) * (H - 1);
      const y0 = Math.min(H - 2, fy | 0);
      const v = fy - y0;
      for (let x = 0; x < w; x++) {
        const fx = (x / (w - 1)) * (W - 1);
        const x0 = Math.min(W - 2, fx | 0);
        const u = fx - x0;
        const [i, o] = [(y0 * W + x0) * 3, (y * w + x) * 4];
        // A grain too fine to see keeps dark colors from showing steps.
        const grain = Math.random() - 0.5;
        for (let c = 0; c < 3; c++)
          d[o + c] =
            (px[i + c] * (1 - u) + px[i + 3 + c] * u) * (1 - v) +
            (px[i + W * 3 + c] * (1 - u) + px[i + W * 3 + 3 + c] * u) * v +
            grain +
            0.5;
        d[o + 3] = 255;
      }
    }
    g.putImageData(out, 0, 0);
    const mid = ((W >> 1) + W) * 3;
    this.top = `#${[0, 1, 2]
      .map((c) =>
        Math.round(px[mid + c])
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`;
  }

  /** The sun's light on things, from its height: white when high, amber low, rose at the end. */
  private light(a: Air) {
    const l = sunlight(1.5, Math.sin((Math.max(-1.5, a.alt) * Math.PI) / 180));
    const top = Math.max(...l, 1e-4);
    const white = 0.92 * smooth(5, 20, a.alt);
    return l.map((v, c) => {
      const k = Math.max(v / top, [1, 0.44, 0.33][c]);
      return k + (1 - k) * white;
    }) as [number, number, number];
  }

  private paintBodies(now: Now, a: Air, when: Date) {
    const [bw, bh] = [this.box.clientWidth, this.box.clientHeight];
    const at = place(a.alt, a.az);
    // By day the sun rides high behind the header; only near the horizon does it come down.
    const ride = smooth(3, 15, a.alt);
    const y =
      Math.min(0.64, at.y) * (1 - ride) + (0.17 - (0.14 * a.alt) / 90) * ride;
    const p = { x: at.x, y };
    const veil = 1 - 0.93 * smooth(0.35, 0.95, a.cover);
    const up = smooth(-7, 0, a.alt);
    const l = this.light(a);
    const warm = l.map((v, c) => 255 * Math.pow(v, 0.55) * [1, 0.97, 0.9][c]);
    const high = smooth(4, 24, a.alt);
    const s = this.body.style;
    s.opacity = String(up * veil);
    s.transform = `translate3d(${p.x * bw}px, ${p.y * bh}px, 0) scale(${(1.15 - 0.35 * high).toFixed(3)})`;
    // Where words are, the disc itself stays faint.
    const bold = 1 - 0.72 * smooth(0.19, 0.24, y) * (1 - smooth(0.46, 0.56, y));
    const disc =
      a.alt > -0.8
        ? `radial-gradient(circle, ${css(warm, 0.95 * bold)} 0 9px, ${css(warm, 0.42 * bold)} 11px, transparent 30px), `
        : "";
    s.background = `${disc}radial-gradient(closest-side, ${css(warm, 0.34)}, ${css(warm, 0.13)} 34%, ${css(warm, 0.04)} 66%, transparent)`;

    const m = moonPosition(when, now.lat, now.lon);
    const mp = place(m.altitude, m.azimuth);
    const seen = smooth(-1, 5, m.altitude) * smooth(4, -6, a.alt) * veil;
    this.moon.style.opacity = String(seen);
    this.moon.style.transform = `translate3d(${mp.x * bw}px, ${mp.y * bh}px, 0)`;
    if (seen > 0.02) drawMoon(this.moon, moonIllumination(when));
  }

  private paintStars(a: Air) {
    const show = smooth(-5, -13, a.alt) * (1 - smooth(0.1, 0.8, a.cover));
    this.stars.style.opacity = String(show);
    if (show < 0.02) return;
    const [w, h] = [this.box.clientWidth, this.box.clientHeight];
    const g = fit(this.stars, w, h);
    g.clearRect(0, 0, w, h);
    let r = 91;
    const next = () => (r = (r * 16807) % 2147483647) / 2147483647;
    const n = Math.round((w * h) / 1500);
    for (let i = 0; i < n; i++) {
      const [x, y, k] = [next() * w, next() ** 1.35 * h * 0.74, next()];
      const size = 0.35 + 0.95 * k ** 7;
      g.globalAlpha = 0.18 + 0.72 * k ** 3;
      g.fillStyle = k > 0.93 ? "#ffe9cf" : k > 0.5 ? "#dfe8ff" : "#ffffff";
      g.beginPath();
      g.arc(x, y, size, 0, 7);
      g.fill();
    }
  }

  private async paintClouds(now: Now, a: Air, quick: boolean) {
    const job = ++this.job;
    const on = a.cover > 0.04;
    for (const d of this.decks) d.el.style.display = on ? "" : "none";
    if (!on) return;
    const key = `${a.cover}|${a.heavy}|${seedOf(now)}`;
    if (this.clouds?.key !== key && !(quick && this.clouds)) {
      const it = form(
        300,
        132,
        a.cover,
        a.heavy,
        Math.min(1, Math.max(0, place(a.alt, a.az).x)),
        seedOf(now) % 1000,
      );
      let t0 = performance.now();
      for (;;) {
        const step = it.next();
        if (step.done) {
          this.clouds = { key, c: step.value };
          break;
        }
        if (performance.now() - t0 > 5) {
          await new Promise((r) => setTimeout(r, 4));
          if (job !== this.job) return;
          t0 = performance.now();
        }
      }
    }
    const { c } = this.clouds!;
    // Two ends of light: what the sun reaches, and the shaded underside that only sees the sky.
    const l = this.light(a);
    const day = smooth(-8, 12, a.alt);
    const lit = smooth(-7, 3, a.alt);
    const even = 0.5 * a.cover ** 3 * (1 - a.heavy);
    const dim = 1 - 0.66 * a.heavy;
    const tint = (a.tint?.rgb ?? [1, 1, 1]).map(
      (v) => 1 + (v - 1) * (a.tint?.k ?? 0),
    );
    const lo = [0.115, 0.135, 0.18].map(
      (v, i) =>
        (v * (0.1 + 0.9 * day) * (1 - 0.42 * a.heavy) + 0.05 * l[i] * lit) *
        tint[i],
    );
    const hi = l.map((v, i) => {
      const k =
        (v * (0.2 + 0.8 * day) * lit * dim + [0.03, 0.038, 0.062][i]) * tint[i];
      return k + (lo[i] * 1.7 - k) * even;
    });
    // Up by the header clouds may be bright; lower down they stay behind the words.
    const ramps = [0.6, 0.335].map((top) => {
      const r = new Float32Array(256 * 3);
      for (let i = 0; i < 256; i++) {
        const k = i / 255;
        const c3 = [0, 1, 2].map((n) => lo[n] + (hi[n] - lo[n]) * k);
        r.set(toned(c3[0], c3[1], c3[2], 0, top, 0.1), i * 3);
      }
      return r;
    });
    for (const [n, d] of this.decks.entries()) {
      // Twice across, so the strip can slide by half and start over unseen.
      const g = fit(d.c, c.w * 2, c.h);
      const img = g.createImageData(c.w, c.h);
      const tall = n ? 0.78 : 0.56;
      for (let i = 0; i < c.w * c.h; i++) {
        const k = c.lit[i] * 3;
        const low = smooth(0.04, 0.24, (((i / c.w) | 0) / c.h) * tall);
        for (let q = 0; q < 3; q++)
          img.data[i * 4 + q] =
            ramps[0][k + q] * (1 - low) + ramps[1][k + q] * low;
        img.data[i * 4 + 3] = c.solid[i] * (0.96 - 0.1 * (1 - a.cover));
      }
      g.putImageData(img, 0, 0);
      g.putImageData(img, c.w, 0);
      if (this.tier === "low" || quick) continue;
      d.run?.cancel();
      const secs = (n ? 150 : 320) / (0.5 + Math.min(40, now.wind) / 14);
      d.run = d.el.animate(
        [
          { transform: "translate3d(0, 0, 0)" },
          { transform: "translate3d(-50%, 0, 0)" },
        ],
        { duration: secs * 1000, iterations: Infinity },
      );
    }
  }

  private storm(on: boolean) {
    this.bolts.getAnimations().forEach((x) => x.cancel());
    if (!on || this.tier === "low") return;
    const at = [0, 0.3, 0.305, 0.315, 0.325, 0.36, 0.72, 0.725, 0.75, 1];
    this.bolts.animate(
      [0, 0, 1, 0.15, 0.8, 0, 0, 0.6, 0, 0].map((opacity, i) => ({
        opacity,
        offset: at[i],
      })),
      { duration: 12_500, iterations: Infinity },
    );
  }

  private fall(what: "rain" | "snow" | undefined, hard: number, wind: number) {
    this.moving.forEach((m) => m.cancel());
    this.moving = [];
    const c = this.falls;
    const on = !!what && this.tier === "high";
    c.style.display = on ? "" : "none";
    if (!on) return;
    const w = Math.max(200, Math.min(900, this.box.clientWidth));
    const tile = 260;
    const h = this.box.clientHeight + tile;
    const g = fit(c, w, h);
    g.clearRect(0, 0, w, h);
    let r = 7;
    const next = () => (r = (r * 16807) % 2147483647) / 2147483647;
    const lean = Math.min(0.42, wind / 70);
    const n = Math.round(((w * tile) / 2600) * (0.35 + hard));
    for (let i = 0; i < n; i++) {
      const [x, y, k] = [next() * w, next() * tile, next()];
      for (let at = y - tile; at < h; at += tile) {
        g.globalAlpha = (0.1 + 0.26 * k) * (0.6 + 0.4 * hard);
        if (what === "rain") {
          const len = 9 + 15 * k;
          g.strokeStyle = "#a9cdf2";
          g.lineWidth = 0.6 + 0.5 * k;
          g.beginPath();
          g.moveTo(x + lean * len, at - len);
          g.lineTo(x, at);
          g.stroke();
        } else {
          g.globalAlpha *= 1.7;
          g.fillStyle = "#f2f8ff";
          g.beginPath();
          g.arc(x, at, 0.7 + 1.3 * k, 0, 7);
          g.fill();
        }
      }
    }
    const side = what === "rain" ? -lean * tile : -14;
    this.moving = [
      c.animate(
        [
          { transform: "translate3d(0, 0, 0)" },
          { transform: `translate3d(${side}px, ${tile}px, 0)` },
        ],
        {
          duration: what === "rain" ? 560 : 7800,
          iterations: Infinity,
        },
      ),
    ];
  }

  /** Nothing moves while the top of the page is out of sight. */
  rest(still: boolean) {
    for (const x of this.box.getAnimations({ subtree: true }))
      if (still) x.pause();
      else x.play();
  }
}

function fit(c: HTMLCanvasElement, w: number, h: number) {
  if (c.width !== w || c.height !== h) [c.width, c.height] = [w, h];
  return c.getContext("2d")!;
}

function drawMoon(
  c: HTMLCanvasElement,
  m: ReturnType<typeof moonIllumination>,
) {
  const g = fit(c, 138, 138);
  g.setTransform(3, 0, 0, 3, 0, 0);
  g.clearRect(0, 0, 46, 46);
  const halo = g.createRadialGradient(23, 23, 6, 23, 23, 23);
  halo.addColorStop(0, `rgb(205 214 255 / ${0.1 + 0.3 * m.fraction})`);
  halo.addColorStop(1, "rgb(205 214 255 / 0)");
  g.fillStyle = halo;
  g.fillRect(0, 0, 46, 46);
  g.save();
  g.translate(23, 23);
  if (!m.waxing) g.scale(-1, 1);
  const r = 8.4;
  const face = g.createRadialGradient(-2, -3, 1, 0, 0, r);
  face.addColorStop(0, "#fffdf4");
  face.addColorStop(1, "#cfd0cc");
  // The dark side, faintly lit by the Earth.
  g.fillStyle = "rgb(150 164 205 / 0.16)";
  g.beginPath();
  g.arc(0, 0, r, 0, 7);
  g.fill();
  g.fillStyle = face;
  g.beginPath();
  g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
  const k = 1 - 2 * m.fraction;
  g.ellipse(0, 0, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, k > 0);
  g.fill();
  g.globalCompositeOperation = "source-atop";
  g.fillStyle = "rgb(120 126 140 / 0.3)";
  for (const [x, y, s] of [
    [-2.4, -2.8, 2.3],
    [1.8, -0.6, 1.9],
    [-1, 2.4, 2],
    [4, 0.6, 1.3],
  ]) {
    g.beginPath();
    g.arc(x, y, s, 0, 7);
    g.fill();
  }
  g.restore();
}
