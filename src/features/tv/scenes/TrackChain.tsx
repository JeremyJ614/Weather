"use client";

import { useEffect, useMemo, useState } from "react";
import { MAP_H, MAP_W, projectIn } from "@/lib/map/usAlbers";
import { between, chain, COASTS } from "@/lib/tornado/longest";
import { tvc } from "@/lib/tv/colors";
import { useColors, useScene } from "../core";
import {
  GOLD,
  face,
  fit,
  foil,
  glow,
  heading,
  lay,
  mixHex,
  out,
  say,
  shade,
  soft,
  tagline,
  type G,
  type P,
} from "./poster/kit";
import { Poster } from "./poster/Poster";
import { look, makeStage, rgb, type V3, type View } from "./space/gl";
import { bitmap } from "./space/globe";
import { makeSlabs } from "./space/slabs";
import { alpha } from "./video/clip";
import { useLand } from "./video/kit";

const OPEN = 3;
const RUN = 19.5;
const CLOSE = 5.5;
export const CHAIN_CLIP = OPEN + RUN + CLOSE;
/** What `us-night.webp` covers: west, south, east, north. */
export const US_NIGHT = [-126, 24, -66, 50];
type World = {
  slabs: ReturnType<typeof makeSlabs>;
  stage: NonNullable<ReturnType<typeof makeStage>>;
  lights: WebGLTexture | null;
};

const LINE = between(COASTS.from, COASTS.to);
const TRACKS = chain(LINE.miles);
const TOTAL = TRACKS[TRACKS.length - 1].b;
/** Where a mile of the line stands on the map, in the slab's own units. */
const spot = (mile: number, y = 0): V3 => {
  const [lon, lat] = LINE.at(Math.min(1.02, mile / LINE.miles));
  const q = projectIn(0, lon, lat);
  return [q.x - MAP_W / 2, y, q.y - MAP_H / 2];
};
const STEPS = Array.from({ length: Math.ceil(TOTAL / 12) + 1 }, (_, i) =>
  Math.min(TOTAL, i * 12),
);
const LOW = STEPS.map((m) => spot(m, 0.6));

/** A small glowing tornado, as rings that lean and wobble as it runs. */
function funnel(
  g: G,
  v: View,
  W: number,
  H: number,
  at: V3,
  tall: number,
  t: number,
  col: string,
  a: number,
) {
  const N = 34;
  for (let i = N; i >= 0; i--) {
    const k = i / N;
    const w = (0.09 + 0.72 * k ** 2.1) * tall * 0.42;
    const sway =
      Math.sin(t * 3.1 - k * 4.2) * tall * 0.07 * k +
      Math.sin(t * 1.3 - k * 2) * tall * 0.05 * k;
    const p = v.at(
      [at[0] + sway - k * tall * 0.16, at[1] + k * tall, at[2] + sway * 0.4],
      W,
      H,
    );
    const r = v.at(
      [
        at[0] + sway - k * tall * 0.16 + w,
        at[1] + k * tall,
        at[2] + sway * 0.4,
      ],
      W,
      H,
    );
    if (p.d <= 0) return;
    const rx = Math.hypot(r.x - p.x, r.y - p.y);
    g.beginPath();
    g.ellipse(p.x, p.y, rx, rx * 0.34, 0, 0, Math.PI * 2);
    g.fillStyle = `rgba(${Math.round(58 + 40 * k)},${Math.round(66 + 44 * k)},${Math.round(88 + 48 * k)},${0.34 * a})`;
    g.fill();
    const s = t * 9 - k * 16;
    g.beginPath();
    g.ellipse(p.x, p.y, rx, rx * 0.34, 0, s, s + 1.7);
    g.strokeStyle = alpha(
      mixHex(col, "#ffffff", 0.55 - 0.3 * k),
      (0.85 - 0.45 * k) * a,
    );
    g.lineWidth = Math.max(1, rx * 0.075);
    g.stroke();
  }
}

/**
 * The Longest Track (upgrade 12.4, zzw10:21): the longest tornado paths on record laid end to end
 * from the Pacific to the Atlantic, over the city lights of a sleeping country.
 */
export default function TrackChain() {
  const ctx = useScene();
  const colors = useColors();
  const gold = tvc(colors, "tv:gold");
  const { land, failed } = useLand();
  const [world, setWorld] = useState<World | null>(null);
  const [flat, setFlat] = useState(false);
  const ef = useMemo(
    () =>
      [0, 1, 2, 3, 4, 5].map((n) =>
        tvc(colors, n === 5 ? "tv:chain:ef5" : `tv:vs:ef${n}`),
      ),
    [colors],
  );

  useEffect(() => {
    if (!land) return;
    const stop = new AbortController();
    const stage = makeStage();
    (async () => {
      if (!stage) throw new Error("no 3D here");
      const pic = await bitmap("/data/films/us-night.webp", stop.signal);
      const slabs = makeSlabs(stage.gl, land, US_NIGHT);
      const lights = slabs.texture(pic);
      pic.close();
      if (!stop.signal.aborted) setWorld({ slabs, stage, lights });
    })().catch(() => !stop.signal.aborted && setFlat(true));
    return () => {
      stop.abort();
      setWorld(null);
      stage?.end();
    };
  }, [land]);

  const draw = (p: P) => {
    if (!world) return;
    const { g, W, H, wide } = p;
    const t = p.t % (CHAIN_CLIP + 0.001);
    const story = H / W > 1.5;
    const go = Math.max(0, Math.min(1, (t - OPEN) / RUN));
    // Quick off the mark, a hold on the first one, then an even run to the ocean.
    const mile =
      TOTAL *
      (go < 0.14 ? go * 0.72 : 0.1008 + (go - 0.14) * ((1 - 0.1008) / 0.86));
    const here = spot(mile);
    const ahead = spot(Math.min(TOTAL, mile + 170));
    const down = soft(t, 1.1, 2.2);
    const up = soft(t, OPEN + RUN - 0.5, 2.6);
    const close = down * (1 - up);
    const cx = here[0] * 0.55 + ahead[0] * 0.45;
    const cz = here[2] * 0.55 + ahead[2] * 0.45;
    const at: V3 = [
      cx * close + (wide ? -120 : 0) * (1 - close),
      34 * close,
      (cz + 6) * close + (story ? 20 : 0) * (1 - close),
    ];
    const turn =
      -0.3 -
      0.28 * Math.sin(go * 3.2) * close +
      0.16 * up * soft(t, OPEN + RUN, CLOSE);
    const tilt = 0.62 + 0.52 * close;
    const d = (wide ? 1240 : 1500) * (1 - close) + (wide ? 330 : 395) * close;
    const v = look(
      [
        at[0] + Math.sin(turn) * Math.sin(tilt) * d,
        at[1] + Math.cos(tilt) * d,
        at[2] + Math.cos(turn) * Math.sin(tilt) * d,
      ],
      at,
      wide ? 36 : 42,
      W / H,
      { near: 4, far: 6000 },
    );
    const q = ctx.tier === "high" ? 1 : 0.7;
    world.stage.size(W * p.px * q, H * p.px * q);
    world.slabs.draw(
      v,
      [{ y: 0, a: 1, lit: 0.9, tint: rgb("#3a6fc4"), field: world.lights }],
      t,
      1,
      11,
    );
    g.drawImage(world.stage.canvas, 0, 0, W, H);

    // ---- the line, each tornado a lit wall as tall as its rating
    const to = (x: V3) => v.at(x, W, H);
    g.save();
    g.lineJoin = "round";
    TRACKS.forEach((k, i) => {
      if (mile <= k.a) return;
      const end = Math.min(k.b, mile);
      const col = ef[k.ef];
      const tall = 9 + k.ef * 7;
      const pts: { x: number; y: number; w: number; X: number; Y: number }[] =
        [];
      const put = (m: number, base: V3) => {
        const a = to(base);
        const rise =
          Math.min(1, (m - k.a) / 26 + 0.12) *
          Math.min(1, (k.b - m) / 14 + 0.12);
        const b = to([base[0], tall * rise, base[2]]);
        if (a.d > 1 && b.d > 1)
          pts.push({ x: a.x, y: a.y, w: a.d, X: b.x, Y: b.y });
      };
      put(k.a, spot(k.a, 0.6));
      STEPS.forEach((m, j) => m > k.a && m < end && put(m, LOW[j]));
      put(end, spot(end, 0.6));
      if (pts.length < 2) return;
      const now = mile < k.b;
      const fresh = now ? 1 : Math.max(0.5, 1 - (mile - k.b) / 420);
      g.beginPath();
      pts.forEach((o, j) => (j ? g.lineTo(o.x, o.y) : g.moveTo(o.x, o.y)));
      for (let j = pts.length - 1; j >= 0; j--) g.lineTo(pts[j].X, pts[j].Y);
      g.closePath();
      const mid = pts[pts.length >> 1];
      const wall = g.createLinearGradient(0, mid.Y, 0, mid.y);
      wall.addColorStop(0, alpha(col, 0.66 * fresh));
      wall.addColorStop(1, alpha(col, 0.14 * fresh));
      g.fillStyle = wall;
      g.fill();
      g.globalCompositeOperation = "lighter";
      const w = Math.max(1.6, 900 / mid.w);
      const trace = (key: "low" | "top", lw: number, c: string) => {
        g.beginPath();
        pts.forEach((o, j) =>
          key === "low"
            ? j
              ? g.lineTo(o.x, o.y)
              : g.moveTo(o.x, o.y)
            : j
              ? g.lineTo(o.X, o.Y)
              : g.moveTo(o.X, o.Y),
        );
        g.lineWidth = lw;
        g.strokeStyle = c;
        g.stroke();
      };
      trace("low", w * 7, alpha(col, 0.1 * fresh));
      trace("low", w * 2.6, alpha(col, 0.3 * fresh));
      trace("low", w, alpha(mixHex(col, "#ffffff", 0.6), 0.9 * fresh));
      trace("top", w * 0.8, alpha(mixHex(col, "#ffffff", 0.35), 0.8 * fresh));
      g.globalCompositeOperation = "source-over";
      // Its place in the line and its year stand over it.
      const m = Math.min(end, (k.a + k.b) / 2);
      const s = to(spot(m, tall + 5));
      const a = Math.min(1, (mile - k.a) / 40) * (close > 0.5 ? 1 : 0.95);
      if (s.d > 1 && s.x > -80 && s.x < W + 80) {
        const size = Math.max(19, Math.min(52, 15500 / s.d));
        if (up > 0.5 ? i % 2 === 0 : !now)
          say(p, k.day.slice(0, 4), s.x, s.y - 4, {
            size: up > 0.5 ? 27 : size,
            align: "center",
            a: a * (0.4 + 0.55 * Math.max(up, fresh - 0.4)),
            glow: "rgba(0,0,0,.95)",
            blur: 12,
          });
      }
    });
    g.restore();
    const ends = [
      [spot(0), "LOS ANGELES", out(t, 0.8, 0.5)],
      [spot(LINE.miles), "NEW YORK", out(t, OPEN + RUN - 1.1, 0.5)],
    ] as const;
    ends.forEach(([x, name, a], i) => {
      const s = to(x as V3);
      if (s.d < 1) return;
      const a1 = a * (i ? 1 : Math.max(1 - soft(t, 6, 1), up));
      glow(g, s.x, s.y, 46, gold, 0.55 * a1);
      say(p, name, s.x, s.y + 48, {
        size: 28,
        a: a1,
        align: i ? "right" : wide || up < 0.5 ? "center" : "left",
        glow: "rgba(0,0,0,.95)",
        blur: 14,
      });
    });
    if (t > OPEN - 1 && up < 0.98) {
      const now = TRACKS.find((k) => mile < k.b) ?? TRACKS[TRACKS.length - 1];
      const base = to(here);
      glow(g, base.x, base.y, 120 * close + 20, ef[now.ef], 0.5 * (1 - up));
      funnel(
        g,
        v,
        W,
        H,
        here,
        74 * soft(t, OPEN - 1, 1),
        t,
        ef[now.ef],
        1 - up,
      );
    }

    // ---- the words
    const M = wide ? 72 : 60;
    lay(p, "frame", `${W}${H}`, (c) => {
      shade(c, { x: 0, y: 0, w: W, h: H * 0.34 }, [
        [0, "rgba(2,4,11,.86)"],
        [0.6, "rgba(2,4,11,.4)"],
        [1, "rgba(2,4,11,0)"],
      ]);
      shade(c, { x: 0, y: H * 0.58, w: W, h: H * 0.42 }, [
        [0, "rgba(2,4,11,0)"],
        [0.5, "rgba(2,4,11,.7)"],
        [1, "rgba(2,4,11,.96)"],
      ]);
    });
    heading(p, {
      kick: "NOAA records since 1950",
      lines: ["THE LONGEST", "TRACK"],
      x: M,
      y: story ? 170 : 84,
      w: wide ? W * 0.4 : W * 0.66,
      max: wide ? 128 : 136,
      accent: gold,
      last: GOLD,
      at: 0.1,
    });
    const bottom = H - (story ? 230 : 62);
    const tw = wide ? W * 0.46 : W - M * 2;
    const intro = out(t, 0.7, 0.5) * (1 - soft(t, OPEN - 0.5, 0.5));
    if (intro > 0) {
      say(p, "Lay the longest tornado paths", M, bottom - 70, {
        size: 52,
        weight: 700,
        a: intro,
      });
      say(p, "end to end. How far do they go?", M, bottom - 12, {
        size: 52,
        weight: 700,
        a: intro,
      });
    }
    const on = out(t, OPEN - 0.2, 0.5);
    if (on > 0 && up < 1) {
      const a = on * (1 - soft(t, OPEN + RUN - 0.4, 0.5));
      const i = Math.max(
        0,
        TRACKS.findIndex((k) => mile < k.b),
      );
      const k = mile >= TOTAL ? TRACKS[TRACKS.length - 1] : TRACKS[i];
      const col = ef[k.ef];
      const y = bottom - 118;
      const n = `${k.miles}`;
      say(p, n, M, y, {
        size: 128,
        a,
        color: foil(g, y, 128, [
          mixHex(col, "#ffffff", 0.75),
          mixHex(col, "#ffffff", 0.2),
          col,
        ]),
        glow: "rgba(0,0,0,.8)",
        blur: 18,
      });
      g.font = face(p)(128);
      const nw = g.measureText(n).width + 22;
      tagline(
        p,
        `miles · ${k.day < "2007-02-01" ? "F" : "EF"}${k.ef}`,
        M + nw,
        y - 70,
        { size: 24, a },
      );
      const where = k.from === k.to ? k.from : `${k.from} to ${k.to}`;
      const day = new Date(`${k.day}T12:00:00Z`).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      });
      say(p, where, M + nw, y - 26, {
        size: fit(g, where, face(p), tw - nw, 48),
        a,
      });
      say(p, day, M + nw, y + 10, {
        size: 28,
        weight: 600,
        kind: "body",
        a,
        color: alpha(p.ink, 0.82),
      });
      // How far along the country.
      const by = bottom - 52;
      g.fillStyle = alpha(p.ink, 0.16 * a);
      g.fillRect(M, by, tw, 10);
      TRACKS.forEach((q2) => {
        const x0 = M + (Math.min(q2.a, mile) / TOTAL) * tw;
        const x1 = M + (Math.min(q2.b, mile) / TOTAL) * tw;
        g.fillStyle = alpha(ef[q2.ef], a);
        if (x1 - x0 > 2) g.fillRect(x0, by, x1 - x0 - 2, 10);
      });
      tagline(
        p,
        `${Math.round(mile).toLocaleString("en-US")} miles so far`,
        M,
        bottom,
        { size: 23, a },
      );
      tagline(p, `tornado ${i + 1}`, M + tw, bottom, {
        size: 23,
        a,
        align: "right",
      });
    }
    const e = t - (OPEN + RUN + 0.5);
    if (e > 0) {
      const y = bottom - 178;
      say(p, `${TRACKS.length} TORNADOES`, M, y, {
        size: fit(g, `${TRACKS.length} TORNADOES`, face(p), tw, 150),
        a: out(e, 0, 0.45),
        color: foil(g, y, 140, GOLD),
        glow: "rgba(0,0,0,.8)",
        blur: 20,
      });
      say(p, "Coast to coast.", M, y + 66, { size: 60, a: out(e, 0.35, 0.45) });
      say(
        p,
        `${Math.round(TOTAL).toLocaleString("en-US")} miles of damage, laid in one line.`,
        M,
        y + 120,
        {
          size: 32,
          weight: 600,
          kind: "body",
          a: out(e, 0.6, 0.45),
          color: alpha(p.ink, 0.9),
        },
      );
      tagline(p, "Older paths can hold several tornadoes", M, bottom, {
        size: 20,
        a: out(e, 0.9, 0.45) * 0.8,
      });
    }
  };

  return (
    <Poster
      ready={!!world}
      draw={draw}
      settle={9}
      words={{
        kick: "NOAA records since 1950",
        title: "The Longest Track",
        sub: `The ${TRACKS.length} longest tornado paths on record, laid end to end, reach from Los Angeles to New York: ${Math.round(TOTAL).toLocaleString("en-US")} miles.`,
        lines: TRACKS.map(
          (k) =>
            `${k.day.slice(0, 4)}: ${k.miles} miles, ${k.from}${k.from === k.to ? "" : ` to ${k.to}`}`,
        ),
      }}
      empty={
        flat || (failed && !land) ? (
          <>
            <b>This device can’t draw the map</b>
            <span>It needs 3D graphics. Try the Server option.</span>
          </>
        ) : undefined
      }
    />
  );
}
