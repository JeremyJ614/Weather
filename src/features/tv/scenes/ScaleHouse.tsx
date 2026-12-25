"use client";

import { useEffect, useState } from "react";
import { STEPS, windAt, windsOf } from "@/lib/tornado/house";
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
  setIn,
  shade,
  soft,
  tagline,
  type P,
} from "./poster/kit";
import { Poster } from "./poster/Poster";
import type { makeHouse } from "./space/house";
import { alpha } from "./video/clip";

const OPEN = 2.8;
const STEP = 4.3;
export const HOUSE_CLIP = OPEN + STEP * 6 + 3.6;
/** The scale's colors, EF0 to EF5. */
const TONES = [
  "tv:vs:ef0",
  "tv:vs:ef1",
  "tv:vs:ef2",
  "tv:vs:ef3",
  "tv:vs:ef4",
  "tv:chain:ef5",
];

/**
 * EF Scale House (upgrade 12.4, zzw10:18): one house, six wind speeds. The damage at each step
 * is the scale's own for a one-family home; the house and the way it comes apart are drawn.
 */
export default function ScaleHouse() {
  const ctx = useScene();
  const colors = useColors();
  const gold = tvc(colors, "tv:gold");
  const high = ctx.tier === "high";
  const [house, setHouse] = useState<ReturnType<typeof makeHouse> | null>(null);
  const [bad, setBad] = useState(false);

  useEffect(() => {
    let off = false;
    let made: ReturnType<typeof makeHouse> | null = null;
    import("./space/house")
      .then((m) => {
        if (off) return;
        made = m.makeHouse(high, STEP, OPEN);
        setHouse(made);
      })
      .catch(() => !off && setBad(true));
    return () => {
      off = true;
      setHouse(null);
      made?.end();
    };
  }, [high]);

  const draw = (p: P) => {
    if (!house) return;
    const { g, W, H, wide } = p;
    const t = p.t % (HOUSE_CLIP + 0.001);
    const story = H / W > 1.5;
    const q = p.px * (high ? 0.86 : 0.6);
    house.draw(t, W * q, H * q, wide);
    g.drawImage(house.canvas, 0, 0, W, H);

    const M = wide ? 72 : 60;
    lay(p, "frame", `${W}${H}`, (c) => {
      shade(c, { x: 0, y: 0, w: W, h: H * 0.3 }, [
        [0, "rgba(6,9,11,.82)"],
        [0.6, "rgba(6,9,11,.34)"],
        [1, "rgba(6,9,11,0)"],
      ]);
      shade(c, { x: 0, y: H * 0.6, w: W, h: H * 0.4 }, [
        [0, "rgba(6,9,11,0)"],
        [0.45, "rgba(6,9,11,.7)"],
        [1, "rgba(6,9,11,.96)"],
      ]);
    });
    heading(p, {
      kick: "The EF scale",
      lines: ["ONE HOUSE", "SIX WINDS"],
      x: M,
      y: story ? 170 : 84,
      w: wide ? W * 0.32 : W * 0.6,
      max: wide ? 124 : 132,
      accent: gold,
      last: GOLD,
      at: 0.1,
    });
    const bottom = H - (story ? 230 : 62);
    const tw = wide ? W * 0.52 : W - M * 2;
    const k = (t - OPEN) / STEP;
    const i = Math.max(0, Math.min(5, Math.floor(k)));
    const s = STEPS[i];
    const end = soft(t, OPEN + STEP * 6 + 0.1, 0.6);
    const on = soft(t, OPEN - 0.2, 0.4) * (1 - end);
    if (on > 0) {
      const at = OPEN + i * STEP;
      const tone = tvc(colors, TONES[i]);
      const a = on * out(t, at, 0.35);
      say(p, `EF${s.ef}`, M, bottom - 150, {
        size: 168,
        color: tone,
        a,
        glow: "rgba(0,0,0,.8)",
        blur: 20,
      });
      const x = M + tw;
      say(p, `${windAt(k)}`, x, bottom - 178, {
        size: 118,
        a: on,
        align: "right",
        glow: "rgba(0,0,0,.8)",
        blur: 16,
      });
      tagline(
        p,
        `mph · ${windsOf(s).toLowerCase().replace(" mph", "")}`,
        x,
        bottom - 142,
        { size: 21, a: on, align: "right" },
      );
      say(p, s.title, M, bottom - 72, {
        size: fit(g, s.title, face(p, 800), tw, 62),
        a,
      });
      const l = setIn(
        g,
        s.line,
        face(p, 600, "body"),
        { w: tw, h: 60 },
        { max: 31, min: 22, lead: 1.2 },
      );
      l.lines.forEach((x1, j) =>
        say(p, x1, M, bottom - 30 + j * l.lead, {
          size: l.size,
          weight: 600,
          kind: "body",
          a,
          color: alpha(p.ink, 0.92),
        }),
      );
      // Six steps along the foot, each filling as its winds climb.
      const gap = 8;
      const w = (tw - gap * 5) / 6;
      STEPS.forEach((_, j) => {
        const f = Math.max(0, Math.min(1, k - j));
        g.globalAlpha = on;
        g.fillStyle = "rgba(255,255,255,.18)";
        g.fillRect(M + j * (w + gap), bottom + 26, w, 7);
        g.fillStyle = tvc(colors, TONES[j]);
        g.fillRect(M + j * (w + gap), bottom + 26, w * f, 7);
        g.globalAlpha = 1;
      });
    }
    if (t < OPEN) {
      const a = out(t, 0.7, 0.5) * (1 - soft(t, OPEN - 0.5, 0.4));
      const l = setIn(
        g,
        "A well-built home. Watch what each step of the scale takes.",
        face(p, 700),
        { w: tw, h: 130 },
        { max: 54, min: 36, lead: 1.1 },
      );
      l.lines.forEach((x, j) =>
        say(p, x, M, bottom - 10 - (l.lines.length - 1 - j) * l.lead, {
          size: l.size,
          weight: 700,
          a,
        }),
      );
    }
    if (end > 0) {
      const y = bottom - 104;
      const big = "GET LOW. GET INSIDE.";
      say(p, big, M, y, {
        size: fit(g, big, face(p), tw, 130),
        a: end,
        color: foil(g, y, 120, GOLD),
        glow: "rgba(0,0,0,.8)",
        blur: 20,
      });
      const l = setIn(
        g,
        "The small room in the middle stood the longest. Go there, or below ground, when a warning comes.",
        face(p, 600, "body"),
        { w: tw, h: 100 },
        { max: 33, min: 24, lead: 1.24 },
      );
      l.lines.forEach((x, j) =>
        say(p, x, M, y + 54 + j * l.lead, {
          size: l.size,
          weight: 600,
          kind: "body",
          a: out(t, OPEN + STEP * 6 + 0.6, 0.5),
          color: alpha(p.ink, 0.92),
        }),
      );
    }
  };

  return (
    <Poster
      ready={!!house}
      draw={draw}
      settle={OPEN + STEP * 2.7}
      words={{
        kick: "The EF scale",
        title: "One house, six winds",
        sub: "What each step of the Enhanced Fujita scale does to a well-built one-family home. The house and its damage are a drawing of the scale's own descriptions.",
        lines: STEPS.map((s) => `EF${s.ef}, ${windsOf(s)}: ${s.line}`),
      }}
      empty={
        bad ? (
          <>
            <b>This device can’t draw the house</b>
            <span>It needs 3D graphics. Try the Server option.</span>
          </>
        ) : undefined
      }
    />
  );
}
