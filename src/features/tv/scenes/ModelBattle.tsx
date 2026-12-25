"use client";

import { useMemo, useState } from "react";
import { publicEnv } from "@/lib/env";
import { VERIFY_TOWNS } from "@/lib/engines/verify-towns";
import { project } from "@/lib/map/usAlbers";
import { standings, type Miss } from "@/lib/models/battle";
import { FIGHTERS, type FighterKey } from "@/lib/models/showdown-core";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import {
  GOLD,
  face,
  fit,
  foil,
  glow,
  grain,
  heading,
  lay,
  mixHex,
  out,
  pop,
  say,
  shade,
  soft,
  tagline,
  vignette,
  type P,
} from "./poster/kit";
import { Poster } from "./poster/Poster";
import { look, type V3 } from "./space/gl";
import { alpha } from "./video/clip";
import { useLand } from "./video/kit";

/** Seconds: the drop, the towns, one knock-out, the winner. */
const DROP = 2.6;
const TOWNS = 8.2;
const OUT = 1.9;
const WIN = 5.2;
export const BATTLE_CLIP = DROP + TOWNS + OUT * 4 + WIN;
const NAMES: Record<FighterKey, [string, string]> = {
  gfs: ["GFS", "United States"],
  ecmwf: ["EURO", "Europe"],
  aifs: ["EURO AI", "Europe, artificial intelligence"],
  icon: ["ICON", "Germany"],
  gem: ["GEM", "Canada"],
};
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Model Battle Royale (upgrade 12.3, zzw10:13): the five models' high temperature forecasts, made
 * the day before for 25 cities, against what each airport measured. The biggest misses go out first.
 */
export default function ModelBattle() {
  const ctx = useScene();
  const colors = useColors();
  const { land, failed: noLand } = useLand();
  const span = Math.max(1, Math.min(7, Number(ctx.opt.span) || 1));
  const [now] = useState(() => Date.now());
  const url = useMemo(() => {
    const { supabaseUrl, supabaseAnonKey } = publicEnv();
    // The browser reads the finished scores itself; the newest day may still be missing.
    return `${supabaseUrl}/rest/v1/model_scores?select=day,model,town,hi,hi_err&scored=eq.true&day=gte.${iso(now - (span + 2) * 864e5)}&order=day.desc,town,model&limit=1000&apikey=${supabaseAnonKey}`;
  }, [span, now]);
  const { data, failed } = useFeed<Miss[]>(url, 3_600_000);
  const res = useMemo(
    () => (data ? standings(data, span) : null),
    [data, span],
  );
  const col = useMemo(
    () =>
      Object.fromEntries(
        FIGHTERS.map((f) => [f.key, tvc(colors, `tv:mbr:${f.key}`)]),
      ) as Record<FighterKey, string>,
    [colors],
  );
  const gold = tvc(colors, "tv:gold");
  const shapes = useMemo(
    () =>
      land?.rings.map((r) => {
        const pts: V3[] = [];
        for (const p of r.pts) {
          const q = pts[pts.length - 1];
          if (!q || Math.hypot(p.x - 487 - q[0], p.y - 305 - q[2]) > 2.6)
            pts.push([p.x - 487, 0, p.y - 305]);
        }
        return pts;
      }),
    [land],
  );
  // West to east, the way a day arrives on screen.
  const towns = useMemo(() => {
    if (!res) return [];
    return VERIFY_TOWNS.filter((t) => res.towns.has(t.id))
      .map((t) => {
        const q = project(t.lon, t.lat);
        return { ...t, x: q.x - 487, z: q.y - 305, ...res.towns.get(t.id)! };
      })
      .sort((a, b) => a.x - b.x);
  }, [res]);

  const day = res
    ? new Date(`${res.days[0]}T12:00:00Z`).toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        timeZone: "UTC",
      })
    : "";
  const when = res
    ? res.days.length > 1
      ? `${res.days.length} days to ${day.replace(/^\w+, /, "")}`
      : day
    : "";

  const draw = (p: P) => {
    if (!res || !shapes || !towns.length) return;
    const { g, W, H, wide } = p;
    const t = p.t % (BATTLE_CLIP + 0.001);
    const story = H / W > 1.5;
    const M = wide ? 72 : 60;
    const lose = [...res.order].reverse().slice(0, 4);
    const winner = res.order[0];
    const kStart = DROP + TOWNS;
    const wStart = kStart + OUT * 4;
    const gone = (k: FighterKey) => {
      const i = lose.indexOf(k);
      return i < 0 ? -1 : t - (kStart + i * OUT + 0.25);
    };
    lay(p, "bg", `${W}${H}${col[winner]}`, (c) => {
      const b = c.createLinearGradient(0, 0, 0, H);
      b.addColorStop(0, "#060a16");
      b.addColorStop(0.5, "#0a1226");
      b.addColorStop(1, "#04060d");
      c.fillStyle = b;
      c.fillRect(0, 0, W, H);
      grain(c, { x: 0, y: 0, w: W, h: H }, 0.05);
      vignette(c, W, H, 0.7);
    });
    // ---- the arena
    const box = wide
      ? { x: 0, y: H * 0.2, w: W * 0.6, h: H * 0.76 }
      : { x: 0, y: story ? 430 : 288, w: W, h: story ? 760 : H * 0.385 };
    const win = soft(t, wStart, 1.4);
    const best =
      towns
        .filter((q) => q.won.includes(winner))
        .sort(
          (a, b) => Math.abs(a.miss[winner]) - Math.abs(b.miss[winner]),
        )[0] ?? towns[0];
    const turn = Math.sin(t * 0.17 - 0.9) * 0.36;
    const zoom = 1 - 0.13 * soft(t, 0.4, DROP) - 0.1 * win;
    const d = (wide ? 1060 : 1120) * zoom;
    const tilt = 0.96 - 0.1 * soft(t, 0, DROP);
    const at: V3 = [0, 16, 26];
    const v = look(
      [
        Math.sin(turn) * Math.sin(tilt) * d,
        Math.cos(tilt) * d,
        Math.cos(turn) * Math.sin(tilt) * d + 26,
      ],
      at,
      wide ? 38 : 48 / Math.min(1.35, box.w / box.h / 1.35),
      box.w / box.h,
      { near: 5, far: 5000 },
    );
    const px = (q: V3) => {
      const a = v.at(q, box.w, box.h);
      return [box.x + a.x, box.y + a.y, a.d] as const;
    };
    const path = (y: number) => {
      g.beginPath();
      for (const s of shapes) {
        s.forEach((q, i) => {
          const [x, yy] = px([q[0], y, q[2]]);
          if (i) g.lineTo(x, yy);
          else g.moveTo(x, yy);
        });
        g.closePath();
      }
    };
    const on = out(t, 0, 0.9);
    g.save();
    g.globalAlpha = on;
    // The country as a slab with a lit edge.
    path(-20);
    g.fillStyle = "#02040a";
    g.fill();
    g.lineWidth = 2.5;
    g.strokeStyle = alpha(gold, 0.34);
    g.stroke();
    path(0);
    const [, y0] = px([0, 0, -300]);
    const [, y1] = px([0, 0, 300]);
    const f = g.createLinearGradient(0, y0, 0, y1);
    f.addColorStop(0, "#14244a");
    f.addColorStop(1, "#1d3468");
    g.fillStyle = f;
    g.fill();
    g.lineJoin = "round";
    g.lineWidth = 1.3;
    g.strokeStyle = "rgba(176,205,255,.36)";
    g.stroke();
    // The zone: it closes in as models go out.
    const steps = [0, 1, 2, 3].reduce(
      (a, i) => a + soft(t, kStart + i * OUT + 0.3, 1),
      0,
    );
    const zr = 560 - steps * 112 - win * 60;
    const zx = best.x * (steps / 4);
    const zz = best.z * (steps / 4);
    if (t > DROP) {
      g.save();
      g.beginPath();
      g.rect(box.x, 0, box.w, box.y + box.h);
      g.clip();
      g.beginPath();
      for (let i = 0; i <= 90; i++) {
        const a = (i / 90) * Math.PI * 2;
        const [x, y] = px([zx + Math.cos(a) * zr, 1, zz + Math.sin(a) * zr]);
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.setLineDash([18, 12]);
      g.lineDashOffset = -t * 40;
      g.lineWidth = 3;
      g.strokeStyle = alpha(gold, 0.75 * out(t, DROP, 0.6));
      g.stroke();
      g.restore();
    }
    // Where each model hovers.
    const orb = (k: FighterKey): V3 => {
      const i = res.order.indexOf(k);
      const seat = FIGHTERS.findIndex((q) => q.key === k);
      const a = (seat / 5) * Math.PI * 2 + 0.5 + t * 0.14;
      const land1 = pop(t, 0.25 + seat * 0.26, 0.95);
      const down = Math.max(0, gone(k));
      const y =
        150 +
        (1 - Math.min(1, land1)) * 900 +
        Math.sin(t * 1.8 + seat) * 6 -
        down * down * 420;
      const cx = i === 0 ? win : 0;
      return [
        Math.cos(a) * 250 * (1 - cx),
        y + cx * 30,
        Math.sin(a) * 120 * (1 - cx) - 10,
      ];
    };
    // ---- the towns, back to front, each a column in the colors of whoever came closest
    const each = (TOWNS - 0.5) / towns.length;
    const seen = towns
      .map((q, i) => ({ q, s: t - (DROP + i * each) }))
      .filter((q) => q.s > 0);
    for (const { q, s } of [...seen].sort((a, b) => a.q.z - b.q.z)) {
      const up = pop(s, 0, 0.5);
      const alive = q.won.filter((k) => gone(k) < 0);
      const h = 62 * up * (alive.length ? 1 : 0.45);
      const [x, y, dd] = px([q.x, 0, q.z]);
      const [, yt] = px([q.x, h, q.z]);
      const wd = (9500 / dd) * (wide ? 0.95 : 1.15);
      glow(
        g,
        x,
        y,
        wd * 3.2,
        alive.length ? col[alive[0]] : "#7f8aa5",
        0.4 * Math.min(1, up),
      );
      const each1 = (y - yt) / q.won.length;
      q.won.forEach((k, i) => {
        const c = gone(k) >= 0 ? "#4a5468" : col[k];
        const b = g.createLinearGradient(x - wd / 2, 0, x + wd / 2, 0);
        b.addColorStop(0, mixHex(c, "#000000", 0.4));
        b.addColorStop(0.35, mixHex(c, "#ffffff", 0.35));
        b.addColorStop(1, mixHex(c, "#000000", 0.25));
        g.fillStyle = b;
        g.beginPath();
        g.roundRect(
          x - wd / 2,
          y - each1 * (i + 1) + (i ? 0 : 0),
          wd,
          each1 - (i < q.won.length - 1 ? 2 : 0),
          i === q.won.length - 1 ? [4, 4, 0, 0] : 0,
        );
        g.fill();
      });
      // A shot from each model that landed it.
      if (s < 0.5)
        for (const k of q.won) {
          const [ox, oy] = px(orb(k));
          const e = s / 0.5;
          g.save();
          g.globalCompositeOperation = "lighter";
          g.globalAlpha = on * (1 - e);
          g.strokeStyle = col[k];
          g.lineWidth = 7 * (1 - e) + 1;
          g.beginPath();
          g.moveTo(ox, oy);
          g.lineTo(x, yt);
          g.stroke();
          g.restore();
        }
      const talk = out(s, 0.05, 0.2) * (1 - soft(s, each * 1.9, 0.12));
      if (talk > 0)
        say(p, `${q.name} ${q.real}°`, x, yt - 16, {
          size: wide ? 26 : 30,
          weight: 700,
          align:
            x < W * 0.14
              ? "left"
              : x > box.x + box.w - W * 0.14
                ? "right"
                : "center",
          a: talk * on,
          glow: "rgba(0,0,0,.95)",
          blur: 12,
        });
    }
    // ---- the models themselves
    for (const { key: k } of FIGHTERS) {
      const seat = FIGHTERS.findIndex((q) => q.key === k);
      const q = orb(k);
      const [x, y] = px(q);
      const down = gone(k);
      const a = on * (down > 0 ? Math.max(0, 1 - down * 1.4) : 1);
      const fall = 1 - Math.min(1, pop(t, 0.25 + seat * 0.26, 0.95));
      if (a <= 0) continue;
      const r = (wide ? 24 : 30) * (k === winner ? 1 + win * 0.7 : 1);
      g.save();
      g.globalAlpha = a;
      if (fall > 0.01) {
        const tr = g.createLinearGradient(0, y - 420, 0, y);
        tr.addColorStop(0, alpha(col[k], 0));
        tr.addColorStop(1, col[k]);
        g.fillStyle = tr;
        g.fillRect(x - r * 0.35, y - 420, r * 0.7, 420);
      }
      const [gx, gy] = px([q[0], 0, q[2]]);
      g.strokeStyle = alpha(col[k], 0.4);
      g.lineWidth = 1.5;
      g.beginPath();
      g.ellipse(gx, gy, r * 1.2, r * 0.5, 0, 0, Math.PI * 2);
      g.stroke();
      glow(g, x, y, r * 3.4, col[k], 0.75);
      const b = g.createRadialGradient(
        x - r * 0.35,
        y - r * 0.4,
        r * 0.1,
        x,
        y,
        r,
      );
      b.addColorStop(0, "#ffffff");
      b.addColorStop(0.4, mixHex(col[k], "#ffffff", 0.25));
      b.addColorStop(1, mixHex(col[k], "#000000", 0.35));
      g.fillStyle = b;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      say(p, NAMES[k][0], x, y - r - 12, {
        size: wide ? 24 : 28,
        align: "center",
        glow: "rgba(0,0,0,.95)",
        blur: 12,
      });
      g.restore();
    }
    g.restore();

    // ---- the knock-outs, across the arena
    lose.forEach((k, i) => {
      const s = t - (kStart + i * OUT);
      const a = out(s, 0, 0.22) * (1 - soft(s, OUT - 0.3, 0.3));
      if (a <= 0) return;
      const r = res.models[k];
      const y = box.y + box.h * 0.36;
      const bh = wide ? 190 : 214;
      g.save();
      g.globalAlpha = a;
      shade(g, { x: box.x, y, w: box.w, h: bh }, [
        [0, "rgba(3,5,12,0)"],
        [0.18, "rgba(3,5,12,.9)"],
        [0.82, "rgba(3,5,12,.9)"],
        [1, "rgba(3,5,12,0)"],
      ]);
      const x = box.x + M + (1 - out(s, 0, 0.35)) * -200;
      tagline(
        p,
        `Out in ${["fifth", "fourth", "third", "second"][i]}`,
        x,
        y + 56,
        { color: mixHex(col[k], "#ffffff", 0.35), size: 26 },
      );
      const nm = NAMES[k][0];
      const sz = wide ? 104 : 124;
      say(p, nm, x, y + 56 + sz * 0.88, {
        size: sz,
        color: foil(g, y + 56 + sz * 0.88, sz, [
          mixHex(col[k], "#ffffff", 0.7),
          col[k],
          mixHex(col[k], "#000000", 0.3),
        ]),
      });
      const b = r.bust;
      const tx = box.x + box.w - M;
      say(p, `${b.miss > 0 ? "+" : "−"}${Math.abs(b.miss)}°`, tx, y + 118, {
        size: wide ? 76 : 88,
        align: "right",
        a,
      });
      tagline(p, `worst miss, ${b.name}`, tx, y + 160, {
        size: 21,
        align: "right",
      });
      g.restore();
    });

    // ---- the words
    const y2 = heading(p, {
      kick: when,
      lines: ["MODEL", "BATTLE ROYALE"],
      x: M,
      y: story ? 170 : 84,
      w: wide ? W * 0.46 : W - M * 2,
      max: wide ? 104 : 118,
      accent: gold,
      last: GOLD,
      at: 0.1,
    });
    if (wide || story)
      say(p, "Whose high temperatures came closest?", M, y2 + 44, {
        size: 32,
        weight: 700,
        color: alpha(p.ink, 0.8),
        a: out(t, 0.6, 0.5),
      });

    // ---- the board
    const bx = wide ? W * 0.62 : M;
    const bw = wide ? W - bx - M : W - M * 2;
    const top = box.y + box.h + 34;
    const rh = wide ? 128 : Math.min(104, (H - (story ? 230 : 66) - top) / 5);
    const by = wide ? (H - rh * 5) / 2 + 10 : top;
    const known = Math.min(1, Math.max(0, (t - DROP) / (TOWNS - 0.4)));
    const nT = Math.round(known * towns.length);
    const run = (k: FighterKey) => {
      let a = 0;
      for (let i = 0; i < nT; i++) a += towns[i].size[k];
      return nT ? a / nT : 0;
    };
    const most = Math.max(1, ...res.order.map((k) => res.models[k].avg)) * 1.35;
    const sort = soft(t, kStart - 0.7, 0.7);
    tagline(p, "Average miss", bx + bw, by - 14, {
      size: 20,
      align: "right",
      a: out(t, DROP - 0.4, 0.5),
    });
    FIGHTERS.forEach(({ key: k }, seat) => {
      const a = out(t, 0.7 + seat * 0.12, 0.5);
      if (a <= 0) return;
      const place = res.order.indexOf(k);
      const y = by + (seat + (place - seat) * sort) * rh;
      const down = gone(k) > 0;
      const crown = k === winner && win > 0;
      g.save();
      g.globalAlpha = a * (down ? 0.42 : 1);
      g.beginPath();
      g.roundRect(bx, y + 6, bw, rh - 12, 16);
      g.fillStyle = crown ? alpha(col[k], 0.2) : "rgba(10,17,36,.86)";
      g.fill();
      g.lineWidth = crown ? 3 : 1.5;
      g.strokeStyle = crown ? gold : alpha(col[k], down ? 0.25 : 0.55);
      g.stroke();
      const cy = y + rh / 2;
      g.fillStyle = down ? "#5a6478" : col[k];
      g.beginPath();
      g.arc(bx + 34, cy, 12, 0, Math.PI * 2);
      g.fill();
      const ns = rh * 0.42;
      say(p, NAMES[k][0], bx + 62, cy + ns * 0.36, { size: ns });
      const x0 = bx + (wide ? 230 : 262);
      const x1 = bx + bw - 138;
      const val = known >= 1 ? res.models[k].avg : run(k);
      g.fillStyle = "rgba(255,255,255,.09)";
      g.beginPath();
      g.roundRect(x0, cy - 5, x1 - x0, 10, 4);
      g.fill();
      g.fillStyle = down ? "#5a6478" : col[k];
      g.beginPath();
      g.roundRect(
        x0,
        cy - 5,
        Math.max(8, Math.min(1, val / most) * (x1 - x0)),
        10,
        4,
      );
      g.fill();
      if (known > 0)
        say(p, `${val.toFixed(1)}°`, bx + bw - 24, cy + ns * 0.38, {
          size: ns * 1.08,
          align: "right",
        });
      g.restore();
    });

    // ---- the winner
    if (win > 0) {
      const s = t - wStart;
      const r = res.models[winner];
      const y = box.y + box.h * (wide ? 0.62 : 0.6);
      g.save();
      g.globalAlpha = out(s, 0.2, 0.5);
      shade(g, { x: box.x, y: y - 60, w: box.w, h: 300 }, [
        [0, "rgba(3,5,12,0)"],
        [0.3, "rgba(3,5,12,.82)"],
        [0.8, "rgba(3,5,12,.82)"],
        [1, "rgba(3,5,12,0)"],
      ]);
      g.restore();
      const nm = `${NAMES[winner][0]} WINS`;
      const size =
        fit(g, nm, face(p), box.w - M * 2, wide ? 150 : 170) *
        (0.8 + 0.2 * pop(s, 0.2, 0.6));
      const mid = box.x + box.w / 2;
      say(p, nm, mid, y + 104, {
        size,
        align: "center",
        a: out(s, 0.2, 0.3),
        color: foil(g, y + 104, size, GOLD),
        glow: "rgba(0,0,0,.9)",
        blur: 24,
      });
      say(
        p,
        `Off by ${r.avg.toFixed(1)}° a city. Closest in ${r.wins} of ${towns.length}.`,
        mid,
        y + 160,
        {
          size: 36,
          weight: 700,
          align: "center",
          a: out(s, 0.7, 0.5),
          glow: "rgba(0,0,0,.9)",
          blur: 14,
        },
      );
    }
    tagline(
      p,
      `Forecast highs from the day before, ${towns.length} airports`,
      M,
      H - (story ? 190 : wide ? 44 : 36),
      { size: 19, a: 0.8 * out(t, 0.8, 0.5) },
    );
  };

  const none = !!data && !res;
  return (
    <Poster
      ready={!!res && !!shapes}
      draw={draw}
      settle={9}
      words={
        res
          ? {
              kick: when,
              title: `Model Battle Royale: ${NAMES[res.order[0]][0]} wins`,
              sub: `Five models' forecast highs, made the day before for ${towns.length} cities, against what the airports measured.`,
              lines: res.order.map(
                (k, i) =>
                  `${i + 1}. ${NAMES[k][0]}: off by ${res.models[k].avg.toFixed(1)}° on average, closest in ${res.models[k].wins} cities`,
              ),
            }
          : null
      }
      empty={
        none || (failed && !data) || (noLand && !land) ? (
          <>
            <b>
              {none
                ? "No finished day to score yet"
                : "The scores aren’t answering"}
            </b>
            <span>
              {none ? "Scores come in each morning." : "Try again in a minute."}
            </span>
          </>
        ) : undefined
      }
    />
  );
}
