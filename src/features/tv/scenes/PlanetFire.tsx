"use client";

import { useEffect, useMemo, useState } from "react";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import {
  GOLD,
  face,
  fit,
  foil,
  heading,
  lay,
  mixHex,
  out,
  say,
  shade,
  soft,
  tagline,
  type P,
} from "./poster/kit";
import { Poster } from "./poster/Poster";
import { bitmap, makeGlobe } from "./space/globe";
import { look, makeStage, rgb, type V3 } from "./space/gl";
import { alpha } from "./video/clip";

/** Seconds before the year starts, a week's length, and the whole year at the end. */
const OPEN = 2;
const WEEK = 0.44;
const LAST = 5.6;
export const FIRE_CLIP = OPEN + WEEK * 52 + LAST;
type Year = {
  from: string;
  weeks: number;
  regions: Record<string, number[]>;
  total: number[];
};
/** What the camera flies to: first and last week, the region's name in the file, how it reads, lon, lat. */
const STOPS: [number, number, string, string, number, number][] = [
  [0, 9, "West and Central Africa", "West and Central Africa", 14, 9],
  [11, 17, "Southeast Asia", "Southeast Asia", 101, 17],
  [19, 22, "Mexico and Central America", "Mexico and Central America", 262, 19],
  [25, 35, "Southern Africa", "Southern Africa", 383, -11],
  [37, 43, "South America", "South America", 304, -13],
  [45, 47, "Australia", "Australia", 135, -18],
  [49, 52, "West and Central Africa", "West and Central Africa", 14, 8],
];
const DAY = 86_400_000;
type World = {
  globe: ReturnType<typeof makeGlobe>;
  stage: NonNullable<ReturnType<typeof makeStage>>;
};

/**
 * Planet of Fire (upgrade 12.3, zzw10:10): every fire NASA's satellites saw in a year, week by
 * week, on the dark side of Earth, flying to whichever part of the world is burning most.
 */
export default function PlanetFire() {
  const ctx = useScene();
  const colors = useColors();
  const gold = tvc(colors, "tv:gold");
  const ember = tvc(colors, "tv:pst:ember");
  const { data, failed } = useFeed<Year>("/data/films/fires.json", 86_400_000);
  const [world, setWorld] = useState<World | null>(null);
  const [flat, setFlat] = useState(false);
  useEffect(() => {
    const stop = new AbortController();
    const stage = makeStage();
    (async () => {
      if (!stage) throw new Error("no 3D here");
      const [night, fire] = await Promise.all([
        bitmap("/data/films/night.webp", stop.signal),
        bitmap("/data/films/fires.webp", stop.signal),
      ]);
      const globe = makeGlobe(
        stage.gl,
        { night, fire },
        {
          hot: rgb(mixHex(ember, "#fff6c8", 0.78)),
          mid: rgb(ember),
          cool: rgb(mixHex(ember, "#c00808", 0.45)),
        },
      );
      night.close();
      fire.close();
      if (!stop.signal.aborted) setWorld({ globe, stage });
    })().catch(() => !stop.signal.aborted && setFlat(true));
    return () => {
      stop.abort();
      setWorld(null);
      stage?.end();
    };
  }, [ember]);

  const facts = useMemo(() => {
    if (!data) return null;
    const sum = (l: number[], a: number, b: number) =>
      l.slice(a, b).reduce((x, y) => x + y, 0);
    const all = sum(data.total, 0, 52);
    return {
      share: STOPS.map(([a, b, k]) =>
        Math.round(
          (sum(data.regions[k] ?? [], a, b) /
            Math.max(1, sum(data.total, a, b))) *
            100,
        ),
      ),
      most: Math.max(...data.total),
      worst: data.total.indexOf(Math.max(...data.total)),
      top: Object.entries(data.regions)
        .map(([k, l]) => [k, Math.round((sum(l, 0, 52) / all) * 100)] as const)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4),
      start: Date.parse(data.from),
    };
  }, [data]);

  const draw = (p: P) => {
    if (!world || !data || !facts) return;
    const { g, W, H, wide } = p;
    const t = p.t % (FIRE_CLIP + 0.001);
    const story = H / W > 1.5;
    const week = Math.max(0, Math.min(51.999, (t - OPEN) / WEEK));
    const end = soft(t, OPEN + WEEK * 52 - 0.2, 1.6);
    // Where the camera is over the ground: held at each stop, eased between them.
    const where = (w: number): [number, number] => {
      let i = STOPS.length - 1;
      while (i > 0 && w < STOPS[i][0]) i--;
      const s = STOPS[i];
      const n = STOPS[i + 1];
      if (!n || w <= s[1]) return [s[4], s[5]];
      const k = Math.min(1, (w - s[1]) / (n[0] - s[1]));
      return [s[4] + (n[4] - s[4]) * k, s[5] + (n[5] - s[5]) * k];
    };
    let lon = 0;
    let lat = 0;
    for (let i = -6; i <= 6; i++) {
      const [a, b] = where(week + i * 0.55);
      lon += a / 13;
      lat += b / 13;
    }
    lon +=
      (t - OPEN) * 0.9 -
      (1 - soft(t, 0, 3.2)) * 70 +
      Math.max(0, t - (OPEN + WEEK * 52 - 0.6)) ** 1.25 * 42;
    lat = lat * (1 - 0.6 * end) + 5 * end;
    const a = (lon * Math.PI) / 180;
    const b = (lat * Math.PI) / 180;
    const dist = (wide ? 3.35 : 3.55) - 0.35 * soft(t, 0.5, 4) + 0.15 * end;
    const eye: V3 = [
      Math.sin(a) * Math.cos(b) * dist,
      Math.sin(b) * dist,
      Math.cos(a) * Math.cos(b) * dist,
    ];
    // The planet's middle, moved so the words have their own room.
    const v0 = look(eye, [0, 0, 0], 44, W / H, { near: 0.1, far: 20 });
    const shift = wide ? [-0.62, 0] : [0, story ? 0.02 : 0.05];
    const to: V3 = [
      v0.r[0] * shift[0] - v0.u[0] * shift[1],
      v0.r[1] * shift[0] - v0.u[1] * shift[1],
      v0.r[2] * shift[0] - v0.u[2] * shift[1],
    ];
    const v = look(eye, to, 44, W / H, { near: 0.1, far: 20 });
    const q = ctx.tier === "high" ? 0.9 : 0.62;
    world.stage.size(W * p.px * q, H * p.px * q);
    world.globe.draw(v, { week, year: end, t, glow: soft(t, 0.6, 1.8) });
    g.drawImage(world.stage.canvas, 0, 0, W, H);

    // ---- the words
    const M = wide ? 72 : 60;
    lay(p, "frame", `${W}${H}`, (c) => {
      shade(c, { x: 0, y: 0, w: W, h: H * 0.32 }, [
        [0, "rgba(2,4,10,.82)"],
        [0.6, "rgba(2,4,10,.3)"],
        [1, "rgba(2,4,10,0)"],
      ]);
      shade(c, { x: 0, y: H * 0.6, w: W, h: H * 0.4 }, [
        [0, "rgba(2,4,10,0)"],
        [0.5, "rgba(2,4,10,.6)"],
        [1, "rgba(2,4,10,.95)"],
      ]);
    });
    const start = new Date(facts.start);
    const stop = new Date(facts.start + 364 * DAY);
    const mon = (d: Date) =>
      d.toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      });
    heading(p, {
      kick: `${mon(start)} to ${mon(stop)}`,
      lines: ["PLANET", "OF FIRE"],
      x: M,
      y: story ? 170 : 84,
      w: wide ? W * 0.36 : W * 0.55,
      max: wide ? 150 : 150,
      accent: gold,
      last: [
        mixHex(ember, "#fff3cf", 0.75),
        ember,
        mixHex(ember, "#5a0a00", 0.45),
      ],
      at: 0.1,
    });

    const bottom = H - (story ? 230 : 62);
    const x0 = M;
    const x1 = wide ? W * 0.52 : W - M;
    const on = out(t, 0.8, 0.6);
    // The world's fires by week, filling as the year goes by.
    const cw = (x1 - x0) / 52;
    data.total.forEach((n, i) => {
      const h = 6 + 66 * (n / facts.most);
      g.fillStyle =
        i <= week && t > OPEN
          ? mixHex(ember, "#ffd27a", 0.35 * (n / facts.most))
          : alpha(p.ink, 0.16);
      g.globalAlpha = on;
      g.fillRect(x0 + i * cw, bottom - 44 - h, Math.max(2, cw - 3), h);
    });
    g.globalAlpha = 1;
    // Months along the bottom.
    for (let m = 0; m < 12; m++) {
      const d = new Date(
        Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1 + m, 1),
      );
      const x = x0 + ((d.getTime() - facts.start) / (364 * DAY)) * (x1 - x0);
      if (x < x1 - 16)
        tagline(
          p,
          d.toLocaleDateString("en-US", { month: "narrow", timeZone: "UTC" }),
          x,
          bottom,
          { size: 21, a: on * 0.8 },
        );
    }
    const now = new Date(facts.start + week * 7 * DAY);
    const cy = bottom - 44 - 72 - 44;
    if (end < 1) {
      const k = (1 - end) * out(t, OPEN - 0.4, 0.5);
      say(
        p,
        now
          .toLocaleDateString("en-US", { month: "long", timeZone: "UTC" })
          .toUpperCase(),
        x1,
        cy + 8,
        { size: 44, align: "right", a: k, color: alpha(p.ink, 0.75) },
      );
    }
    STOPS.forEach(([f, l, , name], i) => {
      const s = t - (OPEN + f * WEEK);
      const len = (l - f) * WEEK;
      const k = out(s, 0.1, 0.4) * (1 - soft(s, len - 0.15, 0.35)) * (1 - end);
      if (k <= 0 || i === STOPS.length - 1) return;
      const x = M + (1 - k) * -40;
      const n = `${facts.share[i]}%`;
      say(p, n, x, cy - 66, {
        size: 150,
        a: k,
        color: foil(g, cy - 66, 150, [
          mixHex(ember, "#fff3cf", 0.8),
          mixHex(ember, "#ffc04d", 0.45),
          ember,
        ]),
        glow: "rgba(0,0,0,.7)",
        blur: 20,
      });
      g.font = face(p)(150);
      const nw = g.measureText(n).width;
      tagline(p, "of the world's fires now", x + nw + 26, cy - 146, {
        size: 21,
        a: k,
      });
      const s1 = fit(g, name, face(p), x1 - x - nw - 26, 62);
      say(p, name, x + nw + 26, cy - 146 + 20 + s1 * 0.82, {
        size: s1,
        a: k,
        glow: "rgba(0,0,0,.7)",
        blur: 14,
      });
    });
    // The whole year at once.
    const e = t - (OPEN + WEEK * 52 + 0.4);
    if (e > 0) {
      const y = cy - 330 + 30;
      say(p, "ONE YEAR, EVERY FIRE", M, y, {
        size: fit(g, "ONE YEAR, EVERY FIRE", face(p), x1 - x0, 104),
        a: out(e, 0, 0.5),
        color: foil(g, y, 100, GOLD),
        glow: "rgba(0,0,0,.8)",
        blur: 18,
      });
      facts.top.forEach(([k, n], i) => {
        const a1 = out(e, 0.35 + i * 0.13, 0.45);
        const yy = y + 62 + i * 58;
        say(p, `${n}%`, M + 108, yy, { size: 46, a: a1, align: "right" });
        say(p, k, M + 134, yy, {
          size: 38,
          weight: 700,
          a: a1,
          color: alpha(p.ink, 0.88),
        });
      });
    }
  };

  return (
    <Poster
      ready={!!world && !!facts}
      draw={draw}
      settle={9}
      words={
        data && facts
          ? {
              kick: "NASA satellites, one year",
              title: "Planet of Fire",
              sub: "Every fire NASA's Terra and Aqua satellites saw in a year, week by week, on the dark side of Earth.",
              lines: facts.top.map(
                ([k, n]) => `${k}: ${n}% of the year's fires`,
              ),
            }
          : null
      }
      empty={
        flat || (failed && !data) ? (
          <>
            <b>This device can’t draw the globe</b>
            <span>It needs 3D graphics. Try the Server option.</span>
          </>
        ) : undefined
      }
    />
  );
}
