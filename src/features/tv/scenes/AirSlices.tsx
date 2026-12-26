"use client";

import { useEffect, useMemo, useState } from "react";
import { fileFor, hoursFor, type RunFiles } from "@/features/models/runs";
import type { Recipe } from "@/lib/models/core";
import { MODEL_CITIES } from "@/lib/models/cities";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import {
  GOLD,
  face,
  fit,
  heading,
  lay,
  out,
  say,
  setIn,
  shade,
  soft,
  tagline,
  type P,
} from "./poster/kit";
import { Poster } from "./poster/Poster";
import { look, makeStage, rgb, type V3 } from "./space/gl";
import { makeSlabs } from "./space/slabs";
import { alpha } from "./video/clip";
import { useLand } from "./video/kit";

type Field = Recipe & {
  key: string;
  colors: string[];
  coarse?: boolean;
  hours?: number[];
  file?: string;
};
type Run = RunFiles & {
  cycles: string[];
  regions: { id: string; b: number[]; f?: number[] }[];
  params: Field[];
};
type Read = { png: Blob; values: (number | null)[] | null };

const CAKE = 3.2;
const STEP = 4.1;
const END = 5;
export const SLICES_CLIP = CAKE + STEP * 5 + END;
const SPOTS = MODEL_CITIES.filter((c) => c[3] === 1);
const PTS = SPOTS.map((c): [number, number] => [c[1], c[2]]);
const best = (v: (number | null)[], dir: 1 | -1) => {
  let k = -1;
  v.forEach((x, i) => {
    if (x != null && (k < 0 || (x - v[k]!) * dir > 0)) k = i;
  });
  return k < 0 ? null : { name: SPOTS[k][0], v: v[k]! };
};
const f = (c: number) => Math.round(c * 1.8 + 32);

/** Ground up: the level, its height, what it is for, and the one number worth saying. */
const LEVELS: {
  key: string;
  name: string;
  at: string;
  line: string;
  tint: string;
  say: (v: (number | null)[]) => [string, string] | null;
}[] = [
  {
    key: "refc",
    name: "THE GROUND",
    at: "Rain, snow and storms",
    line: "Everything above decides what falls here.",
    tint: "tv:air:ground",
    say: (v) => {
      const wet = v
        .map((x, i) => [x ?? 0, SPOTS[i][0]] as const)
        .filter((x) => x[0] >= 15)
        .sort((a, b) => b[0] - a[0]);
      return wet.length
        ? [
            `${wet.length} of ${v.length}`,
            `big cities under rain or snow, like ${wet[0][1]}`,
          ]
        : ["Dry", `at all ${v.length} big cities`];
    },
  },
  {
    key: "tmp850",
    name: "WARM AND COLD AIR",
    at: "About 5,000 feet up",
    line: "Where the colors crowd together, a front is moving.",
    tint: "tv:air:warm",
    say: (v) => {
      const a = best(v, 1);
      const b = best(v, -1);
      return a && b
        ? [`${f(a.v)}° to ${f(b.v)}°`, `${a.name} to ${b.name}, up there`]
        : null;
    },
  },
  {
    key: "rh700",
    name: "MOISTURE",
    at: "About 10,000 feet up",
    line: "Damp air here means clouds. Dry air clears the sky.",
    tint: "tv:air:damp",
    say: (v) => {
      const a = best(v, 1);
      return a
        ? [`${Math.round(a.v)}%`, `full of moisture over ${a.name}`]
        : null;
    },
  },
  {
    key: "absv500",
    name: "SPIN",
    at: "About 18,000 feet up",
    line: "These swirls lift the air ahead of them and steer the storms.",
    tint: "tv:air:spin",
    say: (v) => {
      const a = best(v, 1);
      return a ? [a.name, "has the strongest swirl of the big cities"] : null;
    },
  },
  {
    key: "wind250",
    name: "THE JET STREAM",
    at: "About 34,000 feet up",
    line: "The river of wind that drives it all.",
    tint: "tv:air:jet",
    say: (v) => {
      const a = best(v, 1);
      return a ? [`${Math.round(a.v * 1.15078)} mph`, `over ${a.name}`] : null;
    },
  },
];
type World = {
  slabs: ReturnType<typeof makeSlabs>;
  stage: NonNullable<ReturnType<typeof makeStage>>;
  tex: (WebGLTexture | null)[];
};

/**
 * The Atmosphere in Slices (upgrade 12.3, zzw10:3): one hour of the newest GFS forecast at five
 * heights, as slabs of glass cut in the shape of the country, from the ground to the jet stream.
 */
export default function AirSlices() {
  const ctx = useScene();
  const colors = useColors();
  const gold = tvc(colors, "tv:gold");
  const { land, failed: noLand } = useLand();
  const { data: run, failed } = useFeed<Run>(
    "/api/models/run?model=gfs",
    900_000,
  );
  const [read, setRead] = useState<{ run: string; got: Read[] } | null>(null);
  /** Goes up each time the forecast is asked for again. */
  const [turn, setTurn] = useState(0);
  const [world, setWorld] = useState<World | null>(null);
  const [bad, setBad] = useState<"" | "3d" | "data">("");
  const newest = run?.cycles[0] ?? "";
  // The run on the picture: the newest one, or the one before it when that is all there is yet.
  const cycle = read?.run ?? newest;
  const want = Math.max(6, Math.min(168, Number(ctx.opt.ahead) || 24));
  const reg = run?.regions.find((r) => r.id === "conus");
  const box = useMemo(() => reg?.f ?? reg?.b ?? null, [reg]);
  const wide0 =
    ctx.tier === "low"
      ? 900
      : matchMedia("(pointer: coarse)").matches
        ? 1200
        : 1500;
  const hour = useMemo(() => {
    const p = run?.params.find((x) => x.key === "wind250");
    if (!run || !p || !newest) return null;
    return hoursFor(run, newest, p).reduce(
      (a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a),
      0,
    );
  }, [run, newest, want]);

  useEffect(() => {
    if (!run?.tpl || !box || hour == null) return;
    let live = true;
    let again: ReturnType<typeof setTimeout> | undefined;
    // One height at a time (five at once was too much for a phone on a slow link), in the
    // background; a height that fails there twice is drawn on the page instead.
    const height = async (at: string, key: string) => {
      const p = run.params.find((x) => x.key === key);
      if (!p) throw new Error(key);
      const job = {
        ...fileFor(run, at, p, hour),
        fh: hour,
        recipe: p,
        colors: p.colors,
        box,
        width: wide0,
        cities: false,
        points: PTS,
      };
      const { drawFrame } = await import("@/features/models/frames");
      for (let k = 0; k < 2 && live; k++)
        try {
          return await drawFrame(job, true);
        } catch {
          await new Promise((ok) => setTimeout(ok, 800));
        }
      const { drawJob } = await import("@/features/models/draw");
      return drawJob(job);
    };
    const load = async () => {
      let why: unknown;
      for (const at of run.cycles.slice(0, 3))
        try {
          const got: Read[] = [];
          for (const l of LEVELS) {
            got.push((await height(at, l.key)) as Read);
            if (!live) return;
          }
          setRead({ run: at, got });
          return setBad("");
        } catch (e) {
          why = e;
          if (!live) return;
        }
      throw why;
    };
    load().catch(() => {
      if (!live) return;
      setBad("data");
      again = setTimeout(() => setTurn((n) => n + 1), 15_000);
    });
    return () => {
      live = false;
      clearTimeout(again);
    };
  }, [run, box, hour, wide0, turn]);

  useEffect(() => {
    if (!read || !land || !box) return;
    const stage = makeStage();
    let live = true;
    (async () => {
      if (!stage) throw new Error("no 3D here");
      const slabs = makeSlabs(stage.gl, land, box);
      const pics = await Promise.all(
        read.got.map((r) =>
          createImageBitmap(r.png, { premultiplyAlpha: "none" }),
        ),
      );
      if (!live) return;
      const tex = pics.map((b) => {
        const t = slabs.texture(b);
        b.close();
        return t;
      });
      setWorld({ slabs, stage, tex });
    })().catch(() => live && setBad("3d"));
    return () => {
      live = false;
      setWorld(null);
      stage?.end();
    };
  }, [read, land, box]);

  const facts = useMemo(
    () =>
      read?.got.map((r, i) => (r.values ? LEVELS[i].say(r.values) : null)) ??
      null,
    [read],
  );
  const valid = useMemo(() => {
    if (!cycle || hour == null) return "";
    const t =
      Date.UTC(
        +cycle.slice(0, 4),
        +cycle.slice(4, 6) - 1,
        +cycle.slice(6, 8),
        +cycle.slice(8),
      ) +
      hour * 3_600_000;
    return (
      new Date(t).toLocaleString("en-US", {
        timeZone: "America/New_York",
        weekday: "long",
        month: "short",
        day: "numeric",
        hour: "numeric",
      }) + " ET"
    );
  }, [cycle, hour]);

  const draw = (p: P) => {
    if (!world || !facts) return;
    const { g, W, H, wide } = p;
    const t = p.t % (SLICES_CLIP + 0.001);
    const story = H / W > 1.5;
    const s = Math.max(0, (t - CAKE) / STEP);
    const i = t < CAKE ? -1 : Math.min(4, Math.floor(s));
    const last = CAKE + STEP * 5;
    const end = soft(t, last - 0.2, 1.5);
    const gap = 92 + 26 * end;
    const slabs = LEVELS.map((l, j) => {
      const mine = CAKE + j * STEP;
      // Together as one cake, then lifted out of the picture, then set down one by one.
      const lift = j ? soft(t, CAKE - 0.5 + (4 - j) * 0.09, 1) : 0;
      const land1 = j ? soft(t, mine - 0.55, 1.05) : 1;
      const cake = j * 20;
      const rest = j * gap;
      const y = cake * (1 - lift) + (rest + (1 - land1) * 900) * lift;
      const a = 1 - lift * (1 - soft(t, mine - 0.55, 0.45));
      const lit = t < CAKE ? 1 : Math.max(end, i === j ? 1 : 0.42 + 0.2 * end);
      return {
        y,
        a: j ? a : 1,
        lit,
        tint: rgb(tvc(colors, l.tint)),
        field: world.tex[j],
      };
    });
    // The camera climbs with the story and turns a little all the way.
    const up = LEVELS.reduce(
      (a, _, j) => a + (j ? soft(t, CAKE + j * STEP - 0.5, 1.3) : 0),
      0,
    );
    const yy =
      (t < CAKE ? 40 : 0) +
      up * gap * (1 - end) +
      end * gap * 2 +
      (1 - soft(t, CAKE - 0.4, 1)) * 30;
    const turn = 0.5 - 0.95 * (t / SLICES_CLIP) + 0.05 * Math.sin(t * 0.5);
    const tilt = 0.86 + 0.24 * end - 0.12 * (1 - soft(t, 0, CAKE));
    const d =
      (wide ? 1180 : 1330) * (1 + 0.24 * end) * (1.1 - 0.1 * soft(t, 0, CAKE));
    const at: V3 = [wide ? -170 : 0, yy - (wide ? 0 : story ? 20 : 26), 10];
    const v = look(
      [
        at[0] + Math.sin(turn) * Math.sin(tilt) * d,
        at[1] + Math.cos(tilt) * d,
        at[2] + Math.cos(turn) * Math.sin(tilt) * d,
      ],
      at,
      wide ? 36 : 44,
      W / H,
      { near: 10, far: 6000 },
    );
    const q = ctx.tier === "high" ? 1 : 0.7;
    world.stage.size(W * p.px * q, H * p.px * q);
    world.slabs.draw(v, slabs, t, Math.max(end, up / 4), 15);
    g.drawImage(world.stage.canvas, 0, 0, W, H);

    const M = wide ? 72 : 60;
    lay(p, "frame", `${W}${H}`, (c) => {
      shade(c, { x: 0, y: 0, w: W, h: H * 0.32 }, [
        [0, "rgba(3,6,14,.8)"],
        [0.6, "rgba(3,6,14,.3)"],
        [1, "rgba(3,6,14,0)"],
      ]);
      shade(c, { x: 0, y: H * 0.62, w: W, h: H * 0.38 }, [
        [0, "rgba(3,6,14,0)"],
        [0.45, "rgba(3,6,14,.68)"],
        [1, "rgba(3,6,14,.95)"],
      ]);
    });
    heading(p, {
      kick: valid,
      lines: ["THE ATMOSPHERE", "IN SLICES"],
      x: M,
      y: story ? 170 : 84,
      w: wide ? W * 0.44 : W * 0.72,
      max: wide ? 112 : 120,
      accent: gold,
      last: GOLD,
      at: 0.1,
    });
    const bottom = H - (story ? 230 : 62);
    const tw = wide ? W * 0.44 : W - M * 2;
    // Which slab is which, once they stand apart.
    const on = Math.max(0, end - 0.3) / 0.7;
    slabs.forEach((l, j) => {
      const a = on * out(t, last + 0.5 + j * 0.12, 0.4);
      if (a <= 0) return;
      const z = v.at([-300, l.y, 205], W, H);
      const x = Math.max(M, z.x - 60);
      const c = tvc(colors, LEVELS[j].tint);
      g.globalAlpha = a;
      g.fillStyle = c;
      g.fillRect(x, z.y - 22, 6, 30);
      g.globalAlpha = 1;
      say(p, LEVELS[j].name, x + 18, z.y + 4, {
        size: 32,
        a,
        glow: "rgba(0,0,0,.95)",
        blur: 14,
      });
    });
    if (i >= 0 && t < last + 0.3) {
      const age = t - (CAKE + i * STEP);
      const l = LEVELS[i];
      const c = tvc(colors, l.tint);
      const a = out(age, 0.15, 0.4) * (1 - soft(age, STEP - 0.25, 0.3));
      const top = bottom - 262;
      const x = M + (1 - a) * -34;
      g.fillStyle = c;
      g.globalAlpha = a;
      g.fillRect(x, top - 8, 8, 100);
      g.globalAlpha = 1;
      tagline(p, l.at, x + 30, top + 14, { size: 23, a });
      say(p, l.name, x + 30, top + 88, {
        size: fit(g, l.name, face(p), tw - 30, 84),
        a,
        glow: "rgba(0,0,0,.8)",
        blur: 14,
      });
      const fact = facts[i];
      let y = top + 142;
      const line = setIn(
        g,
        l.line,
        face(p, 600, "body"),
        { w: tw, h: 44 },
        { max: 32, min: 22, lead: 1.2 },
      );
      line.lines.forEach((z, j) =>
        say(p, z, x, y + j * line.lead, {
          size: line.size,
          weight: 600,
          kind: "body",
          a,
          color: alpha(p.ink, 0.88),
        }),
      );
      y = bottom - 12;
      if (fact) {
        const a2 = out(age, 0.7, 0.4) * a;
        const n = fit(g, fact[0], face(p), tw * 0.5, 84);
        say(p, fact[0], x, y, { size: n, a: a2 });
        g.font = face(p)(n);
        const nw = g.measureText(fact[0]).width;
        const w2 = tw - nw - 24;
        const z = setIn(
          g,
          fact[1],
          face(p, 600, "body"),
          { w: w2, h: 74 },
          { max: 32, min: 20, lead: 1.16 },
        );
        z.lines.forEach((q2, j) =>
          say(p, q2, x + nw + 24, y - (z.lines.length - 1 - j) * z.lead - 4, {
            size: z.size,
            weight: 600,
            kind: "body",
            a: a2,
            color: alpha(p.ink, 0.9),
          }),
        );
      }
    }
    if (t < CAKE)
      say(p, "One forecast, five heights.", M, bottom - 6, {
        size: 44,
        weight: 700,
        a: out(t, 0.7, 0.5) * (1 - soft(t, CAKE - 0.5, 0.4)),
      });
    if (end > 0)
      tagline(p, "GFS forecast · NOAA", M, bottom, { size: 21, a: end });
  };

  const down =
    bad === "data" ||
    (failed && !run) ||
    (noLand && !land) ||
    (!!run && !run.tpl);
  return (
    <Poster
      ready={!!world && !!facts}
      draw={draw}
      settle={9}
      words={
        facts
          ? {
              kick: valid,
              title: "The Atmosphere in Slices",
              sub: "One hour of the newest GFS forecast at five heights, from the ground to the jet stream.",
              lines: LEVELS.map(
                (l, j) =>
                  `${l.at}: ${l.name.toLowerCase()}${facts[j] ? `, ${facts[j]![0]} ${facts[j]![1]}` : ""}`,
              ),
            }
          : null
      }
      empty={
        bad === "3d" || down ? (
          <>
            <b>
              {bad === "3d"
                ? "This device can’t draw the slices"
                : "The forecast isn’t answering"}
            </b>
            <span>
              {bad === "3d"
                ? "It needs 3D graphics. Try the Server option."
                : "It keeps asking and starts by itself as soon as it does."}
            </span>
          </>
        ) : undefined
      }
    />
  );
}
