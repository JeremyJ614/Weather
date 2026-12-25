"use client";

import { useEffect, useMemo, useState } from "react";
import { MODEL_CITIES } from "@/lib/models/cities";
import { latOf, lonOf, mosaicUrl, xOf, yOf } from "@/lib/radar/glide";
import {
  middle,
  nightOf,
  overCities,
  stepsOf,
  strong,
} from "@/lib/radar/night";
import type { Flow } from "@/lib/targetfilm/flow";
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
  rnd,
  say,
  setIn,
  shade,
  soft,
  tagline,
  type P,
} from "./poster/kit";
import { Poster } from "./poster/Poster";
import { look, makeStage, noiseTex, unit, type V3 } from "./space/gl";
import { bitmap } from "./space/globe";
import { makeOrbit, onGlobe, type Night } from "./space/orbit";
import { alpha } from "./video/clip";

const OPEN = 2.4;
const RUN = 19;
export const NIGHT_CLIP = 26.5;
/** The radar's tiles over the country: zoom 4, columns 2 to 5, rows 5 and 6. */
const Z = 4;
const [X0, Y0, NX, NY] = [2, 5, 4, 2];
const BOX = [X0 / 16, Y0 / 16, (X0 + NX) / 16, (Y0 + NY) / 16];
const US = [xOf(-126), yOf(50), xOf(-66), yOf(24)];
const into = (lon: number, lat: number) => ({
  x: (xOf(lon) - BOX[0]) / (BOX[2] - BOX[0]),
  y: (yOf(lat) - BOX[1]) / (BOX[3] - BOX[1]),
});
const from = (x: number, y: number) =>
  [
    lonOf(BOX[0] + x * (BOX[2] - BOX[0])),
    latOf(BOX[1] + y * (BOX[3] - BOX[1])),
  ] as const;
const SPOTS = MODEL_CITIES.filter((c) => c[3] === 1).map((c) => ({
  name: c[0],
  ...into(c[2], c[1]),
}));
type World = {
  orbit: ReturnType<typeof makeOrbit>;
  stage: NonNullable<ReturnType<typeof makeStage>>;
  times: number[];
  over: ReturnType<typeof overCities>;
  bolts: { p: V3; v: number }[][];
  /** Where the camera leans at each moment: longitude and latitude. */
  lean: [number, number][];
};

/**
 * Night Shift (upgrade 12.4, zzw10:16): last night over America as if filmed from orbit. Real
 * city lights, and the real radar of 10 PM to 7 AM standing up as cloud.
 */
export default function NightShift() {
  const ctx = useScene();
  const colors = useColors();
  const gold = tvc(colors, "tv:gold");
  const [now] = useState(() => Date.now());
  const back = Number(ctx.opt.back) || 0;
  const times = useMemo(() => nightOf(now, back), [now, back]);
  const [world, setWorld] = useState<World | null>(null);
  const [bad, setBad] = useState<"" | "3d" | "data">("");

  useEffect(() => {
    const stop = new AbortController();
    const stage = makeStage();
    let why: "3d" | "data" = "data";
    (async () => {
      const { putTogether, wayBetween, canGlide } =
        await import("@/features/radar/glide/helper");
      if (!stage || !canGlide()) {
        why = "3d";
        throw new Error("no 3D here");
      }
      const [w, us, ...got] = await Promise.all([
        bitmap("/data/films/night.webp", stop.signal),
        bitmap("/data/films/us-night.webp", stop.signal),
        ...times.map((t) =>
          putTogether({
            urls: Array.from({ length: NX * NY }, (_, i) =>
              mosaicUrl(t, Z, X0 + (i % NX), Y0 + Math.floor(i / NX)),
            ),
            nx: NX,
            ny: NY,
            kind: "ink",
          }).catch(() => null),
        ),
      ]);
      const ok = got.flatMap((f, i) => (f ? [{ f, t: times[i] }] : []));
      if (ok.length < 10) throw new Error("no radar");
      const flows: (Flow | null)[] = await Promise.all(
        ok.map((a, i) =>
          ok[i + 1]
            ? wayBetween(
                a.f.cells,
                ok[i + 1].f.cells,
                13 * ((ok[i + 1].t - a.t) / 1_800_000),
              ).catch(() => null)
            : null,
        ),
      );
      if (stop.signal.aborted) return;
      const frames: Night[] = ok.map((o) => stepsOf(o.f));
      why = "3d";
      const orbit = makeOrbit(
        stage.gl,
        { world: w, us },
        frames,
        flows,
        noiseTex(stage.gl),
        BOX,
        US,
      );
      w.close();
      us.close();
      const mids = frames.map(middle);
      setWorld({
        orbit,
        stage,
        times: ok.map((o) => o.t),
        over: overCities(frames, SPOTS),
        bolts: frames.map((f) =>
          strong(f).map((s) => ({
            p: onGlobe(...from(s.x, s.y), 1.009),
            v: s.v,
          })),
        ),
        lean: mids.map((_, i) => {
          const near = mids
            .slice(Math.max(0, i - 4), i + 5)
            .flatMap((m) => (m ? [from(m.x, m.y)] : []));
          if (!near.length) return [-96, 38];
          return [
            near.reduce((a, m) => a + m[0], 0) / near.length,
            near.reduce((a, m) => a + m[1], 0) / near.length,
          ];
        }),
      });
    })().catch(() => !stop.signal.aborted && setBad(why));
    return () => {
      stop.abort();
      setWorld(null);
      stage?.end();
    };
  }, [times]);

  const span = useMemo(() => {
    const d = (t: number) =>
      new Date(t).toLocaleDateString("en-US", {
        timeZone: "America/New_York",
        month: "short",
        day: "numeric",
      });
    return times.length
      ? `${d(times[0])} into ${d(times[times.length - 1])}`
      : "";
  }, [times]);

  const draw = (p: P) => {
    if (!world) return;
    const { g, W, H, wide } = p;
    const t = p.t % (NIGHT_CLIP + 0.001);
    const story = H / W > 1.5;
    const n = world.times.length;
    const at = Math.max(0, Math.min(1, (t - OPEN) / RUN)) * (n - 1);
    const i = Math.min(n - 1, Math.floor(at));
    const f = at - i;
    const a = world.lean[i];
    const b = world.lean[Math.min(n - 1, i + 1)];
    const lon = a[0] + (b[0] - a[0]) * f;
    const lat = a[1] + (b[1] - a[1]) * f;
    const close = soft(t, OPEN - 0.8, 4) * (1 - soft(t, OPEN + RUN - 3, 4));
    const pass = t / NIGHT_CLIP;
    const home: [number, number] = [-97 + 6 * pass, 39];
    const aimLon =
      home[0] + (Math.max(-116, Math.min(-78, lon)) - home[0]) * 0.72 * close;
    const aimLat =
      home[1] +
      (Math.max(33, Math.min(44, lat)) - home[1]) * 0.6 * close +
      (wide ? 1 : 2.5) * (1 - close);
    const eye = onGlobe(
      aimLon - 17 + 30 * pass,
      aimLat - (wide ? 24 : 26) + 4 * close,
      (wide ? 1.42 : 1.56) - (wide ? 0.12 : 0.2) * close,
    );
    const v = look(
      eye,
      onGlobe(aimLon, aimLat + (wide ? 5 : 3) * (1 - close * 0.4), 1),
      wide ? 44 : 46,
      W / H,
      { near: 0.01, far: 20 },
    );
    // Flashes come from the strongest echoes on screen, a few a second, as bright storms' do.
    const bolts = world.bolts[i];
    const flashes = Array.from({ length: 4 }, (_, j) => {
      const s = (t + j * 0.31) / (0.8 + j * 0.17);
      const r = rnd(Math.floor(s) * 13 + j * 101 + 7);
      const go = r();
      const which = bolts[Math.floor(r() * bolts.length)];
      const k = s % 1;
      const busy = Math.min(0.85, bolts.length / 14);
      return which && go < busy && k < 0.42
        ? { p: which.p, a: Math.exp(-k * 9) * (0.55 + 0.45 * Math.cos(k * 60)) }
        : null;
    }).flatMap((x) => (x ? [x] : []));
    const dawn = soft(t, OPEN + RUN - 2.5, 6);
    const high = ctx.tier === "high";
    const q = high ? 0.8 : 0.55;
    world.stage.size(W * p.px * q, H * p.px * q);
    world.orbit.draw(v, {
      at,
      t,
      dawn,
      cloud: soft(t, 0.4, 2),
      steps: high ? 38 : 20,
      moon: unit(onGlobe(-150, 34)),
      sun: unit(onGlobe(-40, 26)),
      flashes,
    });
    g.drawImage(world.stage.canvas, 0, 0, W, H);

    // ---- the words
    const M = wide ? 72 : 60;
    lay(p, "frame", `${W}${H}`, (c) => {
      shade(c, { x: 0, y: 0, w: W, h: H * 0.28 }, [
        [0, "rgba(1,3,9,.8)"],
        [0.6, "rgba(1,3,9,.3)"],
        [1, "rgba(1,3,9,0)"],
      ]);
      shade(c, { x: 0, y: H * 0.62, w: W, h: H * 0.38 }, [
        [0, "rgba(1,3,9,0)"],
        [0.5, "rgba(1,3,9,.68)"],
        [1, "rgba(1,3,9,.95)"],
      ]);
    });
    heading(p, {
      kick: span,
      lines: ["NIGHT", "SHIFT"],
      x: M,
      y: story ? 170 : 84,
      w: wide ? W * 0.3 : W * 0.5,
      max: wide ? 140 : 150,
      accent: gold,
      last: GOLD,
      at: 0.1,
    });
    const bottom = H - (story ? 230 : 62);
    const tw = wide ? W * 0.5 : W - M * 2;
    const when =
      world.times[i] +
      (i < n - 1 ? (world.times[i + 1] - world.times[i]) * f : 0);
    const end = soft(t, OPEN + RUN + 0.2, 0.7);
    const on = out(t, OPEN - 0.6, 0.5) * (1 - end);
    if (on > 0) {
      const mark = Math.floor(when / 600_000) * 600_000;
      const clock = new Date(mark).toLocaleTimeString("en-US", {
        timeZone: "America/New_York",
        hour: "numeric",
        minute: "2-digit",
      });
      say(p, clock, M, bottom - 62, {
        size: 132,
        a: on,
        glow: "rgba(0,0,0,.7)",
        blur: 18,
      });
      tagline(p, "Eastern", M + 4, bottom - 14, { size: 23, a: on });
      const now1 = world.over.each[i];
      const x = wide ? M + tw * 0.62 : M + tw;
      say(p, `${now1.length}`, x, bottom - 62, {
        size: 100,
        a: on,
        align: "right",
        color: gold,
      });
      tagline(
        p,
        now1.length === 1
          ? "big city under rain or snow"
          : "big cities under rain or snow",
        x,
        bottom - 14,
        { size: 21, a: on, align: "right" },
      );
      const names = now1.slice(0, 3).join(" · ");
      if (names)
        say(p, names, M, bottom - 188, {
          size: fit(g, names, face(p, 700), tw, 38),
          weight: 700,
          a: on * 0.92,
          glow: "rgba(0,0,0,.9)",
          blur: 12,
        });
    }
    if (t < OPEN + 0.2) {
      const k = out(t, 0.6, 0.5) * (1 - soft(t, OPEN - 0.6, 0.5));
      const l = setIn(
        g,
        "While you slept, this went over.",
        face(p, 700),
        { w: tw, h: 130 },
        { max: 58, min: 40, lead: 1.08 },
      );
      l.lines.forEach((s, j) =>
        say(p, s, M, bottom - 10 - (l.lines.length - 1 - j) * l.lead, {
          size: l.size,
          weight: 700,
          a: k,
        }),
      );
    }
    if (end > 0) {
      const k = world.over;
      const y = bottom - 96;
      say(p, "GOOD MORNING", M, y, {
        size: fit(g, "GOOD MORNING", face(p), tw, 150),
        a: end,
        color: foil(g, y, 140, GOLD),
        glow: "rgba(0,0,0,.8)",
        blur: 20,
      });
      const hours = k.longest ? Math.round(k.longest.share * 9) : 0;
      const line =
        k.longest && hours
          ? `${k.longest.name} had rain or snow overhead for ${hours === 1 ? "an hour" : `${hours} of 9 hours`}, the most of ${SPOTS.length} big cities.`
          : `None of ${SPOTS.length} big cities had rain or snow all night.`;
      const l = setIn(
        g,
        line,
        face(p, 600, "body"),
        { w: tw, h: 96 },
        { max: 34, min: 24, lead: 1.24 },
      );
      l.lines.forEach((s, j) =>
        say(p, s, M, y + 52 + j * l.lead, {
          size: l.size,
          weight: 600,
          kind: "body",
          a: out(t, OPEN + RUN + 0.8, 0.5),
          color: alpha(p.ink, 0.92),
        }),
      );
    }
  };

  return (
    <Poster
      ready={!!world}
      draw={draw}
      settle={9}
      words={
        world
          ? {
              kick: span,
              title: "Night Shift",
              sub: "Last night's radar, 10 PM to 7 AM Eastern, over the country's city lights as if seen from orbit. Lightning is drawn where the echoes were strongest.",
              lines: world.over.longest
                ? [`Longest under rain or snow: ${world.over.longest.name}`]
                : ["A quiet night for the big cities"],
            }
          : null
      }
      empty={
        bad ? (
          <>
            <b>
              {bad === "3d"
                ? "This device can’t draw the night"
                : "The radar archive isn’t answering"}
            </b>
            <span>
              {bad === "3d"
                ? "It needs 3D graphics. Try the Server option."
                : "Try again in a minute."}
            </span>
          </>
        ) : undefined
      }
    />
  );
}
