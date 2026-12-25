"use client";

import { useEffect, useMemo, useState } from "react";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import {
  GOLD,
  face,
  foil,
  heading,
  lay,
  out,
  say,
  setIn,
  shade,
  soft,
  tagline,
  vignette,
  type P,
} from "./poster/kit";
import { Poster } from "./poster/Poster";
import { makeCell, pixels, type Cube } from "./space/cell";
import { look, makeStage, noiseTex, unit, type V3 } from "./space/gl";
import { framing } from "./space/frame";
import { makeRelief, type Relief } from "./space/relief";
import { alpha } from "./video/clip";

export const CELL_CLIP = 32;
const SUN: V3 = unit([-0.78, 0.42, 0.46]);
const BASE = 1.45;
/** The updraft and the first clouds, in the box that follows the storm. */
const UP: V3 = [-9.5, 0, 9];
const PUFF: V3 = [-17, 0, 9];

/** Film second, when it was that day (UTC), and what is happening. */
const STEPS: [number, string, string, string][] = [
  [
    0,
    "21:24",
    "First clouds",
    "Warm, moist air rises until it cools enough to form a cloud.",
  ],
  [
    4.2,
    "21:34",
    "First echo",
    "Raindrops grow big enough for radar to see, still high above the ground.",
  ],
  [
    8.4,
    "21:52",
    "Going up",
    "Heat from the forming drops keeps pushing the tower higher.",
  ],
  [
    12.6,
    "22:10",
    "The updraft spins",
    "Wind that changes with height turns the rising air. Now it is a supercell.",
  ],
  [
    17,
    "22:24",
    "The anvil",
    "At the top of the weather, the cloud can only spread sideways.",
  ],
  [
    21.2,
    "22:40",
    "Rain and hail",
    "The core falls beside the updraft, so the storm keeps breathing.",
  ],
  [
    25,
    "22:50",
    "Wall cloud",
    "The base lowers under the updraft. This is where to watch.",
  ],
];
const ms = (hm: string) => Date.parse(`2016-05-24T${hm}:00Z`);

type World = {
  relief: Relief;
  cell: ReturnType<typeof makeCell>;
  stage: NonNullable<ReturnType<typeof makeStage>>;
  to: (o: number, a: number) => [number, number];
};

/**
 * Birth of a Supercell (upgrade 12.3, zzw10:0): the storm that hit south of Dodge City on May 24,
 * 2016, from its first cloud to its wall cloud. Its shape, size and timing are the radar's own
 * volume scans; the billows, the first small clouds and the wall cloud are drawn, since radar
 * cannot see them.
 */
export default function Supercell() {
  const ctx = useScene();
  const colors = useColors();
  const gold = tvc(colors, "tv:gold");
  const { data, failed } = useFeed<Cube>(
    "/data/films/dodge-2016.json",
    86_400_000,
  );
  const [world, setWorld] = useState<World | null>(null);
  const [flat, setFlat] = useState(false);
  const high = ctx.tier === "high";

  useEffect(() => {
    if (!data) return;
    const stop = new AbortController();
    const stage = makeStage();
    let relief: Relief | null = null;
    (async () => {
      if (!stage) throw new Error("no 3D here");
      const lon = -100.05;
      const lat = 37.55;
      const f = framing(lon, lat);
      const near: { x: number; z: number; max: number }[] = [];
      for (let x = -30; x <= 30; x += 6)
        for (let z = -26; z <= 40; z += 6)
          near.push({ x, z, max: high ? 11 : 10 });
      for (let i = 0; i < 6; i++)
        near.push({ x: -10 + i * 2.4, z: 2 + i * 1.6, max: high ? 13 : 12 });
      const [sheet, r] = await Promise.all([
        pixels("/data/films/dodge-2016.webp", stop.signal),
        makeRelief(
          stage.gl,
          { lon, lat, reach: 170, near, min: 7, photo: true, stretch: 1 },
          stop.signal,
        ),
      ]);
      relief = r;
      const cell = makeCell(
        stage.gl,
        data,
        sheet,
        noiseTex(stage.gl),
        SUN,
        high ? 84 : 52,
      );
      if (!stop.signal.aborted) setWorld({ relief: r, cell, stage, to: f.to });
    })().catch(() => !stop.signal.aborted && setFlat(true));
    return () => {
      stop.abort();
      setWorld(null);
      relief?.end();
      stage?.end();
    };
  }, [data, high]);

  const scans = useMemo(
    () => data?.steps.map((s) => Date.parse(s.t)) ?? [],
    [data],
  );

  const draw = (p: P) => {
    if (!world || !data) return;
    const { g, W, H, wide } = p;
    const t = p.t % (CELL_CLIP + 0.001);
    const story = H / W > 1.5;
    // The clock: evenly through each step, from one step's time to the next.
    let i = STEPS.findIndex(
      (s, j) => t >= s[0] && (j === STEPS.length - 1 || t < STEPS[j + 1][0]),
    );
    if (i < 0) i = 0;
    const next = STEPS[i + 1] ?? [28.6, "22:54"];
    const now =
      ms(STEPS[i][1]) +
      (ms(next[1]) - ms(STEPS[i][1])) *
        Math.min(1, (t - STEPS[i][0]) / (next[0] - STEPS[i][0]));
    let scan = 0;
    if (now >= scans[scans.length - 1]) scan = scans.length - 1;
    else if (now > scans[0]) {
      const j = scans.findIndex((s) => s > now) - 1;
      scan = j + (now - scans[j]) / (scans[j + 1] - scans[j]);
    }
    // Before the first scan with an echo there is only the drawn cloud.
    const at0 = data.steps[Math.floor(scan)];
    const at1 =
      data.steps[Math.min(data.steps.length - 1, Math.floor(scan) + 1)];
    const k = scan % 1;
    const [ox, oz] = world.to(
      at0.lon + (at1.lon - at0.lon) * k,
      at0.lat + (at1.lat - at0.lat) * k,
    );
    const gy = world.relief.heightAt(ox + UP[0], oz + UP[2]);
    const O: V3 = [ox, gy, oz];
    const puff = (soft(t, 0.2, 5) + 1.5 * soft(t, 4, 4)) * (1 - soft(t, 10, 4));
    const tower = soft(t, 7.6, 8);
    const wall = soft(t, 23.4, 4.6);
    // The camera: low and close on the first cloud, back and around as it grows, then under the base.
    const a = 2.45 - 0.62 * soft(t, 3, 20);
    const dist = 25 + 33 * soft(t, 4, 12);
    const rise = 1.6 + 4.6 * soft(t, 6, 13);
    const focus: V3 = [
      PUFF[0] + (-3 - PUFF[0]) * soft(t, 5, 9),
      3.4 + 4.6 * soft(t, 4, 11),
      PUFF[2] + (1 - PUFF[2]) * soft(t, 5, 9),
    ];
    const out0: V3 = [
      O[0] + focus[0] + Math.sin(a) * dist,
      gy + rise,
      O[2] + focus[2] - Math.cos(a) * dist,
    ];
    const under: V3 = [
      O[0] + UP[0] + 6.6 - 1.6 * soft(t, 26, 6),
      0,
      O[2] + UP[2] + 8,
    ];
    under[1] = world.relief.heightAt(under[0], under[2]) + 0.3;
    const dive = soft(t, 21.6, 4.6);
    const eye: V3 = [
      out0[0] + (under[0] - out0[0]) * dive,
      out0[1] * Math.pow(under[1] / out0[1], dive),
      out0[2] + (under[2] - out0[2]) * dive,
    ];
    const aim: V3 = [
      O[0] + focus[0] + (UP[0] - focus[0]) * dive,
      gy + focus[1] + (1.75 - focus[1]) * dive,
      O[2] + focus[2] + (UP[2] - focus[2]) * dive,
    ];
    // The storm sits in the middle of what the words leave free.
    if (!wide) aim[1] += (1 - dive) * dist * 0.03;
    const v = look(eye, aim, wide ? 46 : 52 + 12 * dive, W / H, {
      near: 0.05,
      far: 420,
    });
    const beat = (t * 0.7 + 0.1) % 1.45;
    const flash =
      t > 10 && beat < 0.3
        ? Math.max(0, Math.sin(beat * 50)) * (1 - beat / 0.3)
        : 0;
    const which = Math.floor((t * 0.7) / 1.45);
    const bolt: V3 = [
      -3 + Math.sin(which * 2.7) * 7,
      5.5 + Math.sin(which * 1.9) * 2.5,
      -1 + Math.cos(which * 3.1) * 6,
    ];
    const q = high ? 0.85 : 0.62;
    const { stage, relief, cell } = world;
    stage.size(W * p.px * q, H * p.px * q);
    const dim = 1 - 0.34 * dive;
    cell.sky(v, dim);
    relief.draw(v, {
      sun: SUN,
      sunC: [
        1.12 * dim * (1 - 0.45 * dive),
        0.98 * dim * (1 - 0.45 * dive),
        0.78 * dim * (1 - 0.42 * dive),
      ],
      sky: [0.5 * dim, 0.58 * dim, 0.68 * dim],
      fog: [0.62 * dim, 0.68 * dim, 0.74 * dim],
      fogHot: [1 * dim, 0.82 * dim, 0.56 * dim],
      fogKm: 74,
      relief: 0.8,
      sat: 0.95,
      gain: 1.12,
      flash: flash * 0.12 * dive,
    });
    cell.storm(
      v,
      {
        scan,
        at: O,
        sun: SUN,
        t,
        base: BASE,
        puff,
        tower,
        wall,
        puffAt: PUFF,
        up: UP,
        echo: soft(t, 3.9, 2.6),
        flash,
        bolt,
        fogKm: 150,
      },
      high ? 0.62 : 0.5,
    );
    g.drawImage(stage.canvas, 0, 0, W, H);

    // ---- the words
    const M = wide ? 72 : 60;
    lay(p, "frame", `${W}${H}`, (c) => {
      vignette(c, W, H, 0.5);
      shade(c, { x: 0, y: 0, w: W, h: H * 0.36 }, [
        [0, "rgba(5,10,20,.78)"],
        [0.55, "rgba(5,10,20,.34)"],
        [1, "rgba(5,10,20,0)"],
      ]);
      shade(c, { x: 0, y: H * 0.56, w: W, h: H * 0.44 }, [
        [0, "rgba(5,10,20,0)"],
        [0.5, "rgba(5,10,20,.62)"],
        [1, "rgba(5,10,20,.94)"],
      ]);
    });
    heading(p, {
      kick: "May 24, 2016 · Dodge City, Kansas",
      lines: ["BIRTH OF A", "SUPERCELL"],
      x: M,
      y: story ? 170 : 84,
      w: wide ? W * 0.42 : W * 0.66,
      max: wide ? 118 : 124,
      accent: gold,
      last: GOLD,
      at: 0.1,
    });

    const bottom = H - (story ? 230 : 58);
    const best = data.steps.slice(0, Math.floor(scan) + 1);
    const seen = now >= scans[0];
    // Live numbers from the scans: the clock, the highest top so far, the strongest echo now.
    const cells: [string, string][] = [
      [
        seen
          ? new Date(now).toLocaleTimeString("en-US", {
              timeZone: "America/Chicago",
              hour: "numeric",
              minute: "2-digit",
            })
          : "Before 4:34",
        "local time",
      ],
      [
        seen
          ? `${Math.max(...best.map((s) => s.top)).toLocaleString("en-US")} ft`
          : "none yet",
        "radar top so far",
      ],
      [
        seen
          ? `${Math.max(...best.slice(-2).map((s) => s.max))} dBZ`
          : "none yet",
        "strongest echo",
      ],
    ];
    const cw = (wide ? W * 0.5 : W - M * 2) / 3;
    const on = out(t, 0.6, 0.6);
    cells.forEach(([n, l], j) => {
      const x = M + j * cw;
      say(p, n, x, bottom - 30, {
        size: 46,
        a: on * (n === "none yet" ? 0.5 : 1),
      });
      tagline(p, l, x, bottom, { size: 19, a: on });
    });
    g.fillStyle = alpha(p.ink, 0.22 * on);
    g.fillRect(M, bottom - 92, wide ? W * 0.5 : W - M * 2, 2);
    // The step, with a row of marks for how far along it is.
    const s = STEPS[i];
    const age = t - s[0];
    const end = t > 29.2;
    const a1 =
      out(age, 0.05, 0.4) *
      (1 - soft(age, next[0] - s[0] - 0.3, 0.3)) *
      (end ? 0 : 1);
    const tw = wide ? W * 0.5 : W - M * 2;
    const ty = bottom - 92 - (story ? 250 : 216);
    STEPS.forEach((_, j) => {
      const w = 40;
      g.fillStyle = j < i ? alpha(gold, 0.8) : alpha(p.ink, 0.25);
      g.fillRect(M + j * (w + 8), ty, w, 5);
      if (j === i) {
        g.fillStyle = gold;
        g.fillRect(
          M + j * (w + 8),
          ty,
          w * Math.min(1, age / (next[0] - s[0])),
          5,
        );
      }
    });
    if (a1 > 0) {
      const x = M + (1 - a1) * -30;
      say(p, s[2].toUpperCase(), x, ty + 88, {
        size: 82,
        a: a1,
        glow: "rgba(0,0,0,.6)",
        blur: 14,
      });
      const l = setIn(
        g,
        s[3],
        face(p, 600, "body"),
        { w: tw, h: 90 },
        { max: 34, min: 24, lead: 1.24 },
      );
      l.lines.forEach((q2, j) =>
        say(p, q2, x, ty + 136 + j * l.lead, {
          size: l.size,
          weight: 600,
          kind: "body",
          color: alpha(p.ink, 0.92),
          a: a1,
          glow: "rgba(0,0,0,.7)",
          blur: 10,
        }),
      );
    }
    const e = out(t, 29.2, 0.5);
    if (e > 0) {
      say(p, "75 MINUTES", M, ty + 88, {
        size: 92,
        a: e,
        color: foil(g, ty + 88, 92, GOLD),
        glow: "rgba(0,0,0,.6)",
        blur: 14,
      });
      say(p, "from the first echo to a funnel at 5:49 PM.", M, ty + 136, {
        size: 34,
        weight: 600,
        kind: "body",
        a: e,
      });
      say(p, "A tornado was on the ground at 5:54.", M, ty + 178, {
        size: 34,
        weight: 600,
        kind: "body",
        a: e,
      });
    }
  };

  return (
    <Poster
      ready={!!world}
      draw={draw}
      settle={9}
      words={
        data
          ? {
              kick: "May 24, 2016 · Dodge City, Kansas",
              title: "Birth of a Supercell",
              sub: "A real storm from its first cloud to its wall cloud, shaped by the radar scans of that afternoon. Fine cloud detail is drawn.",
              lines: STEPS.map((s) => `${s[2]}: ${s[3]}`),
            }
          : null
      }
      empty={
        flat || (failed && !data) ? (
          <>
            <b>This device can’t draw the storm</b>
            <span>It needs 3D graphics. Try the Server option.</span>
          </>
        ) : undefined
      }
    />
  );
}
