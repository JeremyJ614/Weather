"use client";

import { useMemo } from "react";
import { STATE_NAMES } from "@/lib/geo/stateNames";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../../core";
import { useLand, type Land } from "../video/kit";
import { alpha } from "../video/clip";
import {
  face,
  fit,
  glow,
  grain,
  heading,
  lay,
  line,
  mixHex,
  out,
  say,
  setIn,
  shade,
  soft,
  tagline,
  vignette,
  type G,
  type P,
} from "./kit";
import { Poster } from "./Poster";

type Outlook = {
  valid: string;
  polys: { c: string; d: string; l: number }[];
  legend: { label: string; color: string }[];
};
/** The Storm Prediction Center's own names and words for its five levels, under the ground. */
const STEPS = [
  {
    name: "No risk",
    say: "No severe storms expected",
    do: "Nothing to plan around today.",
  },
  {
    name: "Marginal",
    say: "Isolated severe storms",
    do: "Keep an eye on the sky and your alerts on.",
  },
  {
    name: "Slight",
    say: "Scattered severe storms",
    do: "Have two ways to get a warning.",
  },
  {
    name: "Enhanced",
    say: "Numerous severe storms",
    do: "Know where you will shelter before storms arrive.",
  },
  {
    name: "Moderate",
    say: "Widespread severe storms likely",
    do: "Be ready to act fast. Charge your phone now.",
  },
  {
    name: "High",
    say: "Widespread severe storms expected",
    do: "A dangerous day. Stay close to your shelter.",
  },
];
const DAY: Record<string, string> = {
  "1": "Today",
  "2": "Tomorrow",
  "3": "In two days",
};

let probe: G | null = null;
/** How much of a state each level covers, measured on a grid of points inside its outline. */
function cover(
  land: Land,
  polys: { l: number; path: Path2D }[],
  id: string,
  n: number,
) {
  const s = land.shapes.get(id);
  probe ??= document.createElement("canvas").getContext("2d")!;
  if (!s) return null;
  const [x0, y0, x1, y1] = s.box;
  const got = [0, 0, 0, 0, 0, 0, 0];
  let all = 0;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const x = x0 + ((i + 0.5) / n) * (x1 - x0);
      const y = y0 + ((j + 0.5) / n) * (y1 - y0);
      if (!probe.isPointInPath(s.path, x, y)) continue;
      all++;
      let l = -1;
      for (const p of polys)
        if (p.l > l && probe.isPointInPath(p.path, x, y)) l = p.l;
      got[l + 1]++;
    }
  if (!all) return null;
  let top = 0;
  got.forEach((v, i) => {
    if (v) top = i;
  });
  // 0 nothing, 1 plain thunder, 2 to 6 the five levels.
  return { top, share: got.slice(top).reduce((a, b) => a + b, 0) / all };
}

/**
 * Risk Ladder (upgrade 12.2, zzw9:8): the severe weather outlook as five glass steps with plain
 * words on each. The steps light up one by one until the state's own, and the state lands on it.
 */
export default function LadderPoster() {
  const ctx = useScene();
  const colors = useColors();
  const { land } = useLand();
  const day = DAY[String(ctx.opt.day)] ? String(ctx.opt.day) : "1";
  const { data, failed } = useFeed<Outlook>(
    `/api/spc/outlook?day=${day}`,
    600_000,
  );
  const want = String(ctx.opt.state ?? "auto");
  const pick = useMemo(() => {
    if (!land || !data) return null;
    const polys = data.polys.map((p) => ({ l: p.l, path: new Path2D(p.d) }));
    if (land.shapes.has(want))
      return { id: want, ...cover(land, polys, want, 34)! };
    let best = { id: "OK", top: 0, share: 0 };
    for (const id of land.shapes.keys()) {
      const c = cover(land, polys, id, 12);
      if (
        c &&
        (c.top > best.top || (c.top === best.top && c.share > best.share))
      )
        best = { id, ...c };
    }
    return { ...best, ...(cover(land, polys, best.id, 34) ?? {}) };
  }, [land, data, want]);
  const gold = tvc(colors, "tv:gold");
  const calm = tvc(colors, "tv:pst:calm");
  const level = pick ? Math.max(0, pick.top - 1) : 0;
  const thunder = pick?.top === 1;
  const state = pick ? (STATE_NAMES[pick.id] ?? pick.id) : "";
  const share = pick ? Math.max(1, Math.round(pick.share * 100)) : 0;
  const part =
    share >= 97
      ? `All of ${state}`
      : share < 4
        ? `A sliver of ${state}`
        : `${share}% of ${state}`;
  const fact = level
    ? `${part} is in the level ${level} area`
    : thunder
      ? `Regular thunderstorms are possible in ${share >= 97 ? "all" : "part"} of ${state}`
      : `${state} is outside every risk area`;
  const todo = thunder
    ? "Lightning still hurts people. When thunder roars, go indoors."
    : STEPS[level].do;
  const color = (i: number) => (i ? (data?.legend[i]?.color ?? gold) : calm);
  const kick = `Severe weather outlook · ${DAY[day]}`;
  const second = level
    ? `IS ON STEP ${level}`
    : thunder
      ? "JUST THUNDER"
      : "IS IN THE CLEAR";

  const draw = (p: P) => {
    if (!land || !pick || !data) return;
    const { g, W, H, t, wide, tall } = p;
    const M = 64;
    const story = H / W > 1.5;
    const DX = 30;
    const DY = 24;
    const area = wide ? { x: W * 0.4, w: W * 0.6 - 60 } : { x: 52, w: W - 104 };
    const sw = (area.w - DX) / 6;
    const base = H - (wide ? 150 : story ? 330 : tall ? 218 : 186);
    const h0 = wide ? 236 : story ? 290 : tall ? 214 : 186;
    const up = wide ? 96 : story ? 142 : tall ? 98 : 74;
    const box = (i: number) => {
      const h = i ? h0 + (i - 1) * up : 74;
      return { x: area.x + i * sw, y: base - h, w: sw, h };
    };
    const tint = color(level);

    lay(p, "bg", `${tint}`, (q) => {
      shade(q, { x: 0, y: 0, w: W, h: H }, [
        [0, "#0b0f1e"],
        [0.62, "#070a15"],
        [1, "#020308"],
      ]);
      const b = box(level);
      glow(q, b.x + b.w / 2, b.y, Math.max(W, H) * 0.7, tint, 0.4);
      // A wall of thin upright panels behind the steps catches the light.
      const n = Math.round(W / 46);
      for (let i = 0; i < n; i++) {
        const x = (i * W) / n;
        const s = q.createLinearGradient(x, 0, x + W / n, 0);
        s.addColorStop(0, "rgba(255,255,255,.045)");
        s.addColorStop(0.14, "rgba(255,255,255,0)");
        s.addColorStop(1, "rgba(0,0,0,.24)");
        q.fillStyle = s;
        q.fillRect(x, 0, W / n, base);
      }
      grain(q, { x: 0, y: 0, w: W, h: H }, 0.34, { sx: 1.6 });
      // A polished floor.
      const f = q.createLinearGradient(0, base, 0, H);
      f.addColorStop(0, alpha(mixHex(tint, "#0a0f1c", 0.72), 1));
      f.addColorStop(0.35, "#060913");
      f.addColorStop(1, "#020308");
      q.fillStyle = f;
      q.fillRect(0, base, W, H - base);
      vignette(q, W, H, 0.55);
    });

    const block = (q: G, i: number, lit: boolean) => {
      const b = box(i);
      const c = color(i);
      const deep = mixHex(c, "#03050c", lit ? 0.62 : 0.9);
      const face1 = q.createLinearGradient(0, b.y, 0, base);
      face1.addColorStop(
        0,
        lit ? mixHex(c, "#05070e", 0.12) : mixHex(c, "#0b1120", 0.86),
      );
      face1.addColorStop(1, deep);
      // Reflection on the floor.
      const r = q.createLinearGradient(0, base, 0, base + 90);
      r.addColorStop(0, alpha(c, lit ? 0.34 : 0.08));
      r.addColorStop(1, alpha(c, 0));
      q.fillStyle = r;
      q.fillRect(b.x + 3, base, b.w - 6, 90);
      if (i === 5) {
        // The last step shows its side.
        q.beginPath();
        q.moveTo(b.x + b.w, b.y);
        q.lineTo(b.x + b.w + DX, b.y - DY);
        q.lineTo(b.x + b.w + DX, base - DY);
        q.lineTo(b.x + b.w, base);
        q.fillStyle = mixHex(c, "#02040a", lit ? 0.7 : 0.94);
        q.fill();
      }
      q.fillStyle = face1;
      q.fillRect(b.x, b.y, b.w, b.h);
      // Glass: a slanted sheen and a bright rim.
      q.save();
      q.beginPath();
      q.rect(b.x, b.y, b.w, b.h);
      q.clip();
      q.fillStyle = `rgba(255,255,255,${lit ? 0.13 : 0.035})`;
      for (const [o, w] of [
        [0.1, 0.3],
        [0.5, 0.09],
      ]) {
        q.beginPath();
        q.moveTo(b.x + b.w * (o + 0.5), b.y);
        q.lineTo(b.x + b.w * (o + 0.5 + w), b.y);
        q.lineTo(b.x + b.w * (o + w) - b.w * 0.45, base);
        q.lineTo(b.x + b.w * o - b.w * 0.45, base);
        q.fill();
      }
      q.restore();
      q.beginPath();
      q.moveTo(b.x, b.y);
      q.lineTo(b.x + DX, b.y - DY);
      q.lineTo(b.x + b.w + DX, b.y - DY);
      q.lineTo(b.x + b.w, b.y);
      q.closePath();
      const top = q.createLinearGradient(b.x, b.y, b.x + b.w, b.y - DY);
      top.addColorStop(
        0,
        lit ? mixHex(c, "#ffffff", 0.55) : mixHex(c, "#1a2440", 0.7),
      );
      top.addColorStop(
        1,
        lit ? mixHex(c, "#ffffff", 0.18) : mixHex(c, "#101830", 0.84),
      );
      q.fillStyle = top;
      q.fill();
      q.fillStyle = lit ? "rgba(255,255,255,.95)" : alpha(c, 0.5);
      q.fillRect(b.x, b.y - 1.5, b.w, lit ? 4 : 2.5);
      q.fillStyle = lit ? "rgba(255,255,255,.3)" : alpha(c, 0.24);
      q.fillRect(b.x, b.y, 2, b.h);

      const s = STEPS[i];
      const ink = lit ? "#05070d" : alpha(p.ink, 0.86);
      const pad = 14;
      if (!i) {
        const n = thunder ? "THUNDER" : "NO RISK";
        say(
          p,
          n,
          b.x + b.w / 2,
          b.y + 48,
          {
            size: fit(q, n, face(p), b.w - pad * 2, 34),
            align: "center",
            color: ink,
          },
          q,
        );
        return;
      }
      const ns = Math.min(b.w * 0.72, h0 * 0.44);
      say(
        p,
        String(i),
        b.x + pad,
        b.y + ns * 0.82 + 8,
        { size: ns, color: lit ? ink : alpha(c, 0.95) },
        q,
      );
      const nm = s.name.toUpperCase();
      const nz = fit(q, nm, face(p), b.w - pad * 2, 36);
      const ny = b.y + ns * 0.82 + 8 + nz + 4;
      say(p, nm, b.x + pad, ny, { size: nz, color: ink }, q);
      const m = setIn(
        q,
        s.say,
        face(p, 600),
        { w: b.w - pad * 2, h: b.y + h0 - ny - 12 },
        { max: wide ? 26 : 25, min: 15, lead: 1.04 },
      );
      m.lines.forEach((l, k) =>
        say(
          p,
          l,
          b.x + pad,
          ny + 6 + (k + 1) * m.lead - m.size * 0.16,
          {
            size: m.size,
            weight: 600,
            color: lit ? "rgba(5,7,13,.84)" : alpha(p.ink, 0.62),
          },
          q,
        ),
      );
    };
    const T0 = 0.65;
    const each = 0.3;
    for (let i = 0; i < 6; i++) {
      const e = out(t, 0.15 + i * 0.07, 0.6);
      if (e <= 0) continue;
      const b = box(i);
      const bb = {
        x: b.x - 4,
        y: b.y - DY - 8,
        w: b.w + DX + 10,
        h: b.h + DY + 110,
      };
      const o = { box: bb, fade: e, dy: (1 - e) * 70 };
      lay(
        p,
        `off${i}`,
        `${thunder}${color(i)}${wide}${W}`,
        (q) => block(q, i, false),
        o,
      );
      const k = i <= level ? soft(t, T0 + i * each, 0.3) : 0;
      if (k > 0) {
        // Below the state's own step the light is softer: they are only the way up.
        const on = i === level ? 1 : 0.42;
        lay(
          p,
          `on${i}`,
          `${thunder}${color(i)}${wide}${W}`,
          (q) => block(q, i, true),
          { ...o, fade: k * on * e },
        );
        const f = line(t, T0 + i * each, 0.5);
        if (f < 1) {
          g.save();
          g.globalCompositeOperation = "lighter";
          glow(g, b.x + b.w / 2, b.y, b.w * 1.7, color(i), 0.7 * (1 - f));
          g.restore();
        }
      }
    }

    // The state itself comes down onto its step.
    const at = T0 + level * each + 0.3;
    const k = line(t, at, 0.62);
    if (k > 0) {
      const b = box(level);
      const s = land.shapes.get(pick.id)!;
      const [x0, y0, x1, y1] = s.box;
      // Its right edge stops at its own step, so it never covers the next one's number.
      const end = b.x + b.w + 6;
      const fw = Math.min(sw * (wide ? 1.25 : 1.4), 260, end - 18);
      const fh = wide ? 170 : story ? 230 : tall ? 176 : 136;
      const z = Math.min(fw / (x1 - x0), fh / (y1 - y0));
      const w = (x1 - x0) * z;
      const h = (y1 - y0) * z;
      const fall =
        k < 0.55
          ? (k / 0.55) ** 2
          : 1 - Math.sin(((k - 0.55) / 0.45) * Math.PI) * 0.1;
      const cx = Math.min(
        end - w / 2,
        Math.max(w / 2 + 18, b.x + b.w / 2 + DX / 2),
      );
      const bob = k >= 1 ? Math.sin((t - at) * 1.7) * 3 : 0;
      const y = b.y - DY / 2 - 16 - h - (1 - fall) * 520 + bob;
      g.save();
      g.beginPath();
      g.ellipse(cx, b.y - DY / 2, w * 0.42 * Math.max(0.2, fall), 8, 0, 0, 7);
      g.fillStyle = `rgba(0,0,0,${0.55 * fall})`;
      g.fill();
      // A shaft of light from above.
      g.globalCompositeOperation = "lighter";
      const beam = g.createLinearGradient(0, y - 420, 0, b.y);
      beam.addColorStop(0, alpha(tint, 0));
      beam.addColorStop(1, alpha(tint, 0.3 * fall));
      g.fillStyle = beam;
      g.beginPath();
      g.moveTo(cx - w * 0.2, y - 420);
      g.lineTo(cx + w * 0.2, y - 420);
      g.lineTo(cx + w * 0.62, b.y);
      g.lineTo(cx - w * 0.62, b.y);
      g.fill();
      g.restore();
      const pb = { x: cx - w / 2 - 50, y: 0, w: w + 100, h: h + 100 };
      lay(
        p,
        "state",
        `${pick.id}${tint}${w}`,
        (q) => {
          const put = (dy: number) => {
            q.save();
            q.translate(cx - w / 2, 50 + dy);
            q.scale(z, z);
            q.translate(-x0, -y0);
          };
          q.save();
          q.shadowColor = tint;
          q.shadowBlur = 40 * p.px;
          put(0);
          q.fillStyle = tint;
          q.fill(s.path);
          q.restore();
          q.restore();
          for (let i = 13; i > 0; i--) {
            put(i);
            q.fillStyle = mixHex(tint, "#03050c", 0.36 + i * 0.035);
            q.fill(s.path);
            q.restore();
          }
          put(0);
          const f = q.createLinearGradient(x0, y0, x1, y1);
          f.addColorStop(0, "#ffffff");
          f.addColorStop(0.5, mixHex(tint, "#ffffff", 0.62));
          f.addColorStop(1, tint);
          q.fillStyle = f;
          q.fill(s.path);
          q.lineWidth = 2.6 / z;
          q.strokeStyle = "#fff";
          q.stroke(s.path);
          q.restore();
        },
        { box: pb, dy: y - 50, fade: Math.min(1, k * 4) },
      );
    }

    heading(p, {
      kick,
      lines: [state.toUpperCase(), second],
      x: M,
      y: 92,
      w: wide ? W * 0.34 : level > 3 ? W * 0.62 : W - M * 2,
      max: wide ? 190 : story ? 230 : tall ? 176 : 132,
      accent: gold,
      last: [
        mixHex(tint, "#ffffff", 0.55),
        tint,
        mixHex(tint, "#000000", 0.34),
      ],
    });

    const a = out(t, at + 0.35, 0.55);
    if (a > 0) {
      g.save();
      g.globalAlpha = a;
      const fw = wide ? W * 0.32 : W - M * 2;
      const act = setIn(
        g,
        todo,
        face(p, 700),
        { w: fw, h: wide ? 230 : 96 },
        { max: wide ? 66 : 54, min: 30, lead: 1.04 },
      );
      const y = wide
        ? H - 190 - act.lines.length * act.lead
        : base + (story ? 84 : 64);
      tagline(p, fact, M, y, {
        size: fit(g, fact.toUpperCase(), face(p, 700, "mono"), fw * 0.86, 23),
        color: tint,
      });
      act.lines.forEach((l, i) =>
        say(p, l, M, y + 14 + (i + 1) * act.lead - act.size * 0.14, {
          size: act.size,
          weight: 700,
        }),
      );
      g.restore();
    }
  };

  return (
    <Poster
      ready={!!land && !!data && !!pick}
      draw={draw}
      settle={3.2}
      words={
        pick && {
          kick,
          title: `${state} ${level ? `is on step ${level} of 5` : thunder ? "just thunder" : "is in the clear"}`,
          sub: thunder
            ? `${fact}.`
            : level
              ? `${STEPS[level].name} risk: ${STEPS[level].say.toLowerCase()}.`
              : `${STEPS[0].say}.`,
          lines: thunder ? [todo] : [fact, todo],
        }
      }
      empty={
        failed && !data ? (
          <>
            <b>The outlook isn’t answering</b>
            <span>Try again in a minute.</span>
          </>
        ) : undefined
      }
    />
  );
}
