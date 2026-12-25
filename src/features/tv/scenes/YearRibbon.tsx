"use client";

import { useEffect, useMemo, useState } from "react";
import { readYear, type Year } from "@/lib/climate/year";
import { tvc } from "@/lib/tv/colors";
import { useColors, useScene } from "../core";
import {
  GOLD,
  face,
  fit,
  foil,
  heading,
  lay,
  out,
  say,
  shade,
  soft,
  tagline,
  type P,
} from "./poster/kit";
import { Poster } from "./poster/Poster";
import { makeBand } from "./space/band";
import { look, makeSpill, makeStage, rgb, type V3 } from "./space/gl";
import { usePlace } from "./PlaceKit";
import { alpha } from "./video/clip";

const OPEN = 2;
const RUN = 22.5;
export const YEAR_CLIP = 30;
const STOPS = ["t0", "t1", "t2", "t3", "t4", "t5", "t6"].map(
  (k) => `tv:year:${k}`,
);
const DEG = [0, 20, 40, 55, 70, 85, 100];
type World = {
  band: ReturnType<typeof makeBand>;
  stage: NonNullable<ReturnType<typeof makeStage>>;
  spill: ReturnType<typeof makeSpill>;
};

/** A station's shouted name in plain letters: "ASHEVILLE REGIONAL AP" is "Asheville Regional". */
const calm = (s: string) =>
  s
    .replace(/\b(AP|INTL AP|MUNI AP|RGNL AP|WSO|WSFO)\b/g, "")
    .toLowerCase()
    .replace(/(^|[\s/-])([a-z])/g, (_, a, b) => a + b.toUpperCase())
    .replace(/\s+/g, " ")
    .trim();

/**
 * One Year of Weather in 30 Seconds (upgrade 12.4, zzw10:14): the last 365 days at the nearest
 * station as a ring of ribbon. Each day is as tall as its low to its high and colored by
 * temperature; its rain and snow fall from it.
 */
export default function YearRibbon() {
  const ctx = useScene();
  const colors = useColors();
  const place = usePlace();
  const gold = tvc(colors, "tv:gold");
  const [today] = useState(() => new Date());
  const [year, setYear] = useState<Year | null>(null);
  const [world, setWorld] = useState<World | null>(null);
  const [bad, setBad] = useState<"" | "3d" | "data">("");
  const ramp = useMemo(() => STOPS.map((k) => tvc(colors, k)), [colors]);
  const rain = tvc(colors, "tv:year:rain");
  const snow = tvc(colors, "tv:year:snow");

  useEffect(() => {
    const stop = new AbortController();
    readYear(place.lat, place.lon, today, stop.signal)
      .then((y) => {
        if (stop.signal.aborted) return;
        setBad(y ? "" : "data");
        setYear(y);
      })
      .catch(() => !stop.signal.aborted && setBad("data"));
    return () => stop.abort();
  }, [place, today]);

  useEffect(() => {
    if (!year) return;
    let live = true;
    const stage = makeStage();
    queueMicrotask(() => {
      if (!live) return;
      try {
        if (!stage) throw new Error("no 3D here");
        const band = makeBand(stage.gl, year.days, {
          ramp: ramp.map(rgb),
          rain: rgb(rain),
          snow: rgb(snow),
        });
        setWorld({ band, stage, spill: makeSpill() });
      } catch {
        setBad("3d");
      }
    });
    return () => {
      live = false;
      setWorld(null);
      stage?.end();
    };
  }, [year, ramp, rain, snow]);

  // Where each month begins, for its name around the ring. A month that is nearly over is left out.
  const months = useMemo(
    () =>
      (year?.days ?? [])
        .map((x, i) => ({ i, d: +x.ymd.slice(8), ymd: x.ymd }))
        .filter((x) => x.d === 1 || (x.i === 0 && x.d <= 12))
        .map((x) => ({
          i: x.i,
          label: new Date(`${x.ymd}T12:00:00Z`)
            .toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })
            .toUpperCase(),
        })),
    [year],
  );

  const tone = (t: number) => {
    const i = DEG.findLastIndex((d) => d <= t);
    if (i < 0) return ramp[0];
    if (i >= DEG.length - 1) return ramp[DEG.length - 1];
    return t - DEG[i] < DEG[i + 1] - t ? ramp[i] : ramp[i + 1];
  };

  const draw = (p: P) => {
    if (!world || !year) return;
    const { g, W, H, wide } = p;
    const { band, stage, spill } = world;
    const { ring } = band;
    const t = p.t % (YEAR_CLIP + 0.001);
    const story = H / W > 1.5;
    const n = year.days.length;
    const go = Math.max(0, Math.min(1, (t - OPEN) / RUN));
    const day = go * (n - 1);
    const all = soft(t, OPEN + RUN - 0.4, 2.4);
    const d0 = year.days[Math.min(n - 1, Math.round(day))];
    // The camera rides outside the ring, a little ahead, looking back along the ribbon; then it rises.
    const a = ring.turn(day);
    const near = 1 - all;
    const start = 1 - soft(t, 0, 3.4);
    const mid = ring.at(day, (d0.hi + d0.lo) / 2);
    const my = 11;
    const ca = a + 0.36 - 0.1 * Math.sin(go * 9);
    const cr = ring.radius + 25 + 7 * start;
    const ride: V3 = [
      Math.sin(ca) * cr,
      9.5 + 2.4 * Math.sin(go * 7) + 9 * start,
      -Math.cos(ca) * cr,
    ];
    const ga = a - 0.21;
    const gr = ring.radius + 3;
    const goal: V3 = [
      Math.sin(ga) * gr * 0.75 + mid[0] * 0.25,
      my,
      -Math.cos(ga) * gr * 0.75 + mid[2] * 0.25,
    ];
    const spin = a + 0.36 + (t - OPEN - RUN) * 0.13;
    const far = wide ? 104 : 138;
    const high: V3 = [
      Math.sin(spin) * far * 0.72,
      far * 0.68,
      -Math.cos(spin) * far * 0.72,
    ];
    const mix = (x: V3, y: V3, k: number): V3 => [
      x[0] + (y[0] - x[0]) * k,
      x[1] + (y[1] - x[1]) * k,
      x[2] + (y[2] - x[2]) * k,
    ];
    const sit: V3 = wide ? [0, 4, 0] : [0, story ? 0 : -3, 0];
    const v = look(
      mix(ride, high, all),
      mix(goal, sit, all),
      wide ? 40 : 47,
      W / H,
      { near: 0.5, far: 900 },
    );
    const q = ctx.tier === "high" ? 1 : 0.7;
    stage.size(W * p.px * q, H * p.px * q);
    band.draw(v, day, t, all, rgb(tone((d0.hi + d0.lo) / 2)));
    g.drawImage(stage.canvas, 0, 0, W, H);
    spill(g, stage.canvas, W, H, p.px, 0.36);

    // ---- the words
    const M = wide ? 72 : 60;
    lay(p, "frame", `${W}${H}`, (c) => {
      shade(c, { x: 0, y: 0, w: W, h: H * 0.3 }, [
        [0, "rgba(3,5,13,.85)"],
        [0.6, "rgba(3,5,13,.35)"],
        [1, "rgba(3,5,13,0)"],
      ]);
      shade(c, { x: 0, y: H * 0.66, w: W, h: H * 0.34 }, [
        [0, "rgba(3,5,13,0)"],
        [0.5, "rgba(3,5,13,.7)"],
        [1, "rgba(3,5,13,.96)"],
      ]);
    });
    const city = place.label.replace(/,.*$/, "").toUpperCase();
    heading(p, {
      kick: "One year of weather",
      lines: [city, "IN 30 SECONDS"],
      x: M,
      y: story ? 170 : 84,
      w: wide ? W * 0.44 : W * 0.74,
      max: wide ? 112 : 116,
      accent: gold,
      last: GOLD,
      at: 0.1,
    });

    // The days worth pointing at, standing on the ribbon.
    year.moments.forEach((m) => {
      const s = (OPEN + (m.i / (n - 1)) * RUN - t) * -1;
      const k =
        Math.min(1, Math.max(0, (s + 0.12) / 0.4)) * (1 - soft(s, 2.1, 0.5));
      if (k <= 0 || all > 0.4) return;
      const x = year.days[m.i];
      const low = m.kind === "cold" || m.kind === "freeze" || m.kind === "snow";
      const b = v.at(ring.at(m.i, x.hi), W, H);
      if (b.d < 1) return;
      // The words keep one place, under the ribbon, with a line up to their day.
      const ty = H * (story ? 0.67 : wide ? 0.62 : 0.72);
      const bx = Math.max(M + 10, Math.min(W - 30, b.x));
      const c =
        m.kind === "wet"
          ? rain
          : m.kind === "snow"
            ? snow
            : tone(low ? x.lo : x.hi);
      g.strokeStyle = alpha(p.ink, 0.6 * k);
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(bx, b.y);
      g.lineTo(bx, b.y + (ty + 26 - b.y) * k);
      g.stroke();
      g.fillStyle = alpha("#ffffff", k);
      g.beginPath();
      g.arc(bx, b.y, 7, 0, Math.PI * 2);
      g.fill();
      g.font = face(p)(88);
      const nw = Math.max(g.measureText(m.title).width, 220);
      const right = bx - M > nw + 60;
      const tx = right ? bx - 24 : bx + 24;
      const side = right ? "right" : "left";
      say(p, m.title, tx, ty, {
        size: 88,
        a: k,
        align: side,
        color: c,
        glow: "rgba(0,0,0,.9)",
        blur: 18,
      });
      say(p, m.note, tx, ty + 40, {
        size: 31,
        weight: 700,
        kind: "body",
        a: k,
        align: side,
        glow: "rgba(0,0,0,.95)",
        blur: 12,
      });
    });

    const bottom = H - (story ? 230 : 62);
    const tw = wide ? W * 0.5 : W - M * 2;
    const on = out(t, 0.8, 0.5) * near;
    if (on > 0) {
      const dt = new Date(`${d0.ymd}T12:00:00Z`);
      const name = dt
        .toLocaleDateString("en-US", { month: "long", timeZone: "UTC" })
        .toUpperCase();
      say(p, name, M, bottom - 40, {
        size: 104,
        a: on,
        glow: "rgba(0,0,0,.7)",
        blur: 16,
      });
      say(
        p,
        dt.toLocaleDateString("en-US", { year: "numeric", timeZone: "UTC" }),
        M,
        bottom + 4,
        { size: 32, weight: 600, a: on * 0.75 },
      );
      const hi = `${Math.round(d0.hi)}°`;
      const lo = `${Math.round(d0.lo)}°`;
      say(p, hi, M + tw - 150, bottom - 40, {
        size: 104,
        a: on,
        align: "right",
        color: tone(d0.hi),
      });
      say(p, lo, M + tw, bottom - 40, {
        size: 74,
        a: on,
        align: "right",
        color: tone(d0.lo),
      });
      tagline(p, "high", M + tw - 160, bottom, {
        size: 21,
        a: on,
        align: "right",
      });
      tagline(p, "low", M + tw - 6, bottom, {
        size: 21,
        a: on,
        align: "right",
      });
    }
    if (all > 0) {
      // Month names around the ring, then the year in three numbers.
      months.forEach(({ i, label }) => {
        const [cx, , cz] = ring.at(Math.min(n - 1, i + 14), 0);
        const r = (ring.radius + 15) / Math.hypot(cx, cz);
        const s = v.at([cx * r, 0, cz * r], W, H);
        say(p, label, s.x, s.y + 10, {
          size: 30,
          align: "center",
          a: Math.max(0, all - 0.4) / 0.6,
          color: alpha(p.ink, 0.85),
          glow: "rgba(0,0,0,.9)",
          blur: 10,
        });
      });
      const e = t - (OPEN + RUN + 1);
      const cells: [string, string, string][] = [
        [`${Math.round(year.hot)}°`, "hottest", tone(year.hot)],
        [`${Math.round(year.cold)}°`, "coldest", tone(year.cold)],
        [`${year.wet}`, "days with rain or snow", rain],
        year.snow >= 1
          ? [`${year.snow.toFixed(year.snow < 10 ? 1 : 0)}″`, "of snow", snow]
          : [`${year.rain.toFixed(0)}″`, "of rain", rain],
      ];
      const cw = tw / cells.length;
      cells.forEach(([big, l, c], i) => {
        const k = out(e, i * 0.13, 0.45);
        const x = M + i * cw;
        say(p, big, x, bottom - 70, {
          size: fit(g, big, face(p), cw - 20, 92),
          a: k,
          color: i ? c : foil(g, bottom - 70, 92, [c, c, c]),
        });
        const [w1, ...rest] = l.split(" ");
        tagline(
          p,
          rest.length > 2
            ? l.split(" ").slice(0, 2).join(" ")
            : [w1, ...rest].join(" "),
          x,
          bottom - 28,
          { size: 20, a: k },
        );
        if (rest.length > 2)
          tagline(p, l.split(" ").slice(2).join(" "), x, bottom, {
            size: 20,
            a: k,
          });
      });
      tagline(p, calm(year.station), M + tw, bottom, {
        size: 18,
        a: all * 0.6,
        align: "right",
      });
    }
  };

  return (
    <Poster
      ready={!!world}
      draw={draw}
      settle={9}
      words={
        year
          ? {
              kick: "One year of weather",
              title: `${place.label} in 30 Seconds`,
              sub: `The last 365 days at ${calm(year.station)}, day by day: ${year.wet} days with rain or snow, from ${Math.round(year.cold)}° to ${Math.round(year.hot)}°.`,
              lines: year.moments.map((m) => `${m.note}: ${m.title}`),
            }
          : null
      }
      empty={
        bad ? (
          <>
            <b>
              {bad === "3d"
                ? "This device can’t draw the ribbon"
                : "No full year of records near here"}
            </b>
            <span>
              {bad === "3d"
                ? "It needs 3D graphics. Try the Server option."
                : "Try a bigger town close by, or try again in a minute."}
            </span>
          </>
        ) : undefined
      }
    />
  );
}
