"use client";

import { useMemo } from "react";
import { STATE_NAMES } from "@/lib/geo/stateNames";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../../core";
import { alpha } from "../video/clip";
import {
  GOLD,
  face,
  fit,
  foil,
  glow,
  grain,
  heading,
  lay,
  line,
  mixHex,
  out,
  rnd,
  say,
  shade,
  soft,
  tagline,
  vignette,
  type Box,
  type G,
  type P,
} from "./kit";
import { Poster } from "./Poster";

type Rec = {
  type: "high" | "warmLow" | "low" | "coldHigh" | "rain" | "snow";
  place: string;
  st: string;
  value: string | number;
  unit: string;
  old: string | number | null;
  oldYear: string | number | null;
  tied: boolean;
  day: string;
  office: string;
};
const NAME: Record<Rec["type"], string> = {
  high: "Record high",
  warmLow: "Record warm low",
  low: "Record low",
  coldHigh: "Record cold high",
  rain: "Record daily rain",
  snow: "Record daily snow",
};
const COLOR: Record<Rec["type"], string> = {
  high: "tv:rec:high",
  warmLow: "tv:rec:warmLow",
  low: "tv:rec:low",
  coldHigh: "tv:rec:coldHigh",
  rain: "tv:rec:rain",
  snow: "tv:rec:snow",
};
const KINDS: Record<string, Rec["type"][]> = {
  heat: ["high", "warmLow"],
  cold: ["low", "coldHigh"],
  rain: ["rain"],
  snow: ["snow"],
};
const BRONZE = ["#f3cf94", "#a9762f", "#5d3d17"] as const;

const amount = (v: string | number, unit: string) => {
  const n = parseFloat(String(v));
  return unit === "in" ? `${n.toFixed(2)}″` : `${Math.round(n)}°`;
};
const proper = (r: Rec) => {
  const name = r.place.replace(/\s+/g, " ").trim();
  const st = STATE_NAMES[r.st] ?? r.st;
  const bare = name.replace(new RegExp(`,?\\s+${st}$`, "i"), "");
  const low = bare === bare.toUpperCase() ? bare.toLowerCase() : bare;
  return `${low.replace(/(^|[\s/-])\p{L}/gu, (c) => c.toUpperCase())}, ${st}`;
};

/** A jagged crack from the hit, forking on its way out. */
function crack(
  g: G,
  r: () => number,
  x: number,
  y: number,
  a: number,
  len: number,
  w: number,
) {
  g.beginPath();
  g.moveTo(x, y);
  const n = 7;
  for (let i = 1; i <= n; i++) {
    a += (r() - 0.5) * 0.7;
    x += Math.cos(a) * (len / n);
    y += Math.sin(a) * (len / n);
    g.lineTo(x, y);
    if (i > 1 && i < n - 1 && r() < 0.42) {
      const fx = x;
      const fy = y;
      const b = a + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.5);
      g.lineTo(x + Math.cos(b) * len * 0.16, y + Math.sin(b) * len * 0.16);
      g.moveTo(fx, fy);
    }
  }
  g.lineWidth = w;
  g.stroke();
}

/**
 * Record Smasher (upgrade 12.2, zzw9:2): the old record engraved on a bolted bronze plaque, crossed
 * out in red paint, and the new number slammed over it hard enough to crack the metal. The records
 * are the Weather Service's own record reports.
 */
export default function RecordPoster() {
  const ctx = useScene();
  const colors = useColors();
  const { data, failed } = useFeed<{ records: Rec[] }>(
    "/api/tv/extremes",
    600_000,
  );
  const kind = String(ctx.opt.kind ?? "any");
  const nth = Math.max(1, Number(ctx.opt.nth) || 1);
  const rec = useMemo(() => {
    const all = (data?.records ?? []).filter((r) => r.old != null && !r.tied);
    const some = KINDS[kind]
      ? all.filter((r) => KINDS[kind].includes(r.type))
      : all;
    return some[Math.min(nth, some.length) - 1] ?? null;
  }, [data, kind, nth]);

  const color = tvc(colors, rec ? COLOR[rec.type] : "tv:rec:high");
  const red = tvc(colors, "tv:vw:breaking");
  const gold = tvc(colors, "tv:gold");
  const said = useMemo(() => {
    if (!rec) return null;
    const v = parseFloat(String(rec.value));
    const o = parseFloat(String(rec.old));
    const gap = Math.abs(v - o);
    const year = +rec.day.slice(0, 4);
    const age = rec.oldYear ? year - Number(rec.oldYear) : 0;
    const date = new Date(`${rec.day}T12:00:00Z`);
    return {
      now: amount(rec.value, rec.unit),
      old: amount(rec.old!, rec.unit),
      by: rec.unit === "in" ? `${gap.toFixed(2)}″` : `${Math.round(gap)}°`,
      age,
      year,
      where: proper(rec),
      what: NAME[rec.type],
      day: date.toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        timeZone: "UTC",
      }),
      week: date.toLocaleDateString("en-US", {
        weekday: "long",
        timeZone: "UTC",
      }),
    };
  }, [rec]);

  const draw = (p: P) => {
    if (!rec || !said) return;
    const { g, W, H, t, wide, tall } = p;
    const HIT = 1.75;
    const since = t - HIT;
    // The whole wall jumps when the stamp lands.
    const jolt =
      since > 0 && since < 0.5 ? Math.pow(1 - since / 0.5, 2) * 17 : 0;
    const jx = Math.sin(since * 74) * jolt;
    const jy = Math.cos(since * 61) * jolt * 0.8;
    const M = 64;
    const pl: Box = wide
      ? { x: W * 0.47, y: H * 0.13, w: W * 0.49, h: H * 0.7 }
      : tall
        ? { x: 62, y: H * 0.5 - 235, w: W - 124, h: 590 }
        : { x: 90, y: 318, w: W - 180, h: 520 };
    const cx = pl.x + pl.w / 2;
    const hy = pl.y + pl.h * 0.83;

    g.save();
    g.translate(jx, jy);
    lay(p, "wall", color, (q) => {
      shade(q, { x: -30, y: -30, w: W + 60, h: H + 60 }, [
        [0, "#14161d"],
        [0.55, "#0a0b11"],
        [1, "#040509"],
      ]);
      grain(q, { x: 0, y: 0, w: W, h: H }, 0.5, { sx: 2.2 });
      grain(q, { x: 0, y: 0, w: W, h: H }, 0.35, { sx: 14, sy: 9 });
      glow(q, cx, pl.y + pl.h * 0.3, Math.max(W, H) * 0.62, color, 0.3);
      // Rays from the lamp over the plaque.
      q.save();
      q.globalCompositeOperation = "screen";
      for (let i = 0; i < 9; i++) {
        const a = Math.PI / 2 + (i - 4) * 0.2;
        const l = H * 1.2;
        const s = q.createLinearGradient(
          cx,
          -60,
          cx + Math.cos(a) * l,
          Math.sin(a) * l,
        );
        s.addColorStop(0, alpha(color, 0.16));
        s.addColorStop(0.8, alpha(color, 0));
        q.fillStyle = s;
        q.beginPath();
        q.moveTo(cx, -60);
        q.lineTo(cx + Math.cos(a - 0.045) * l, Math.sin(a - 0.045) * l);
        q.lineTo(cx + Math.cos(a + 0.045) * l, Math.sin(a + 0.045) * l);
        q.fill();
      }
      q.restore();
      vignette(q, W, H, 0.78);
    });

    // The plaque: cast bronze, brushed, bolted to the wall.
    const inn = out(t, 0.1, 0.7);
    lay(
      p,
      "plaque",
      `${said.old}${rec.oldYear}${said.what}`,
      (q) => {
        q.save();
        q.shadowColor = "rgba(0,0,0,.85)";
        q.shadowBlur = 60 * p.px;
        q.shadowOffsetY = 26 * p.px;
        q.beginPath();
        q.roundRect(pl.x, pl.y, pl.w, pl.h, 26);
        const m = q.createLinearGradient(
          pl.x,
          pl.y,
          pl.x + pl.w * 0.7,
          pl.y + pl.h,
        );
        // Cast metal: hard bands of light, not the soft run of wood.
        m.addColorStop(0, "#5f4322");
        m.addColorStop(0.2, "#a9824c");
        m.addColorStop(0.3, "#e3c48c");
        m.addColorStop(0.38, "#9a7340");
        m.addColorStop(0.6, "#6b4c27");
        m.addColorStop(0.76, "#b8915a");
        m.addColorStop(0.82, "#d9b77d");
        m.addColorStop(1, "#3f2a12");
        q.fillStyle = m;
        q.fill();
        q.restore();
        q.save();
        q.beginPath();
        q.roundRect(pl.x, pl.y, pl.w, pl.h, 26);
        q.clip();
        grain(q, pl, 0.16, { sx: 90, sy: 0.7 });
        grain(q, pl, 0.3, { sx: 1.1 });
        // Years of weather in the corners.
        for (const [ax, ay] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ])
          glow(q, pl.x + ax * pl.w, pl.y + ay * pl.h, 320, "#0f2a22", 0.62);
        q.restore();
        const edge = (inset: number, lw: number, a: string, b: string) => {
          const e = q.createLinearGradient(0, pl.y, 0, pl.y + pl.h);
          e.addColorStop(0, a);
          e.addColorStop(1, b);
          q.beginPath();
          q.roundRect(
            pl.x + inset,
            pl.y + inset,
            pl.w - inset * 2,
            pl.h - inset * 2,
            26 - inset * 0.4,
          );
          q.lineWidth = lw;
          q.strokeStyle = e;
          q.stroke();
        };
        edge(2, 4, "rgba(255,236,196,.85)", "rgba(0,0,0,.6)");
        edge(26, 3, "rgba(0,0,0,.55)", "rgba(255,230,180,.5)");
        edge(30, 1.5, "rgba(255,230,180,.4)", "rgba(0,0,0,.4)");
        for (const [bx, by] of [
          [pl.x + 58, pl.y + 58],
          [pl.x + pl.w - 58, pl.y + 58],
          [pl.x + 58, pl.y + pl.h - 58],
          [pl.x + pl.w - 58, pl.y + pl.h - 58],
        ]) {
          const b = q.createRadialGradient(bx - 6, by - 7, 1, bx, by, 18);
          b.addColorStop(0, "#fff0cf");
          b.addColorStop(0.35, "#b98846");
          b.addColorStop(1, "#38230c");
          q.save();
          q.shadowColor = "rgba(0,0,0,.8)";
          q.shadowBlur = 10 * p.px;
          q.shadowOffsetY = 5 * p.px;
          q.beginPath();
          q.arc(bx, by, 17, 0, 7);
          q.fillStyle = b;
          q.fill();
          q.restore();
          q.save();
          q.translate(bx, by);
          q.rotate(bx * 0.7 + by);
          q.fillStyle = "rgba(20,10,2,.75)";
          q.fillRect(-12, -2, 24, 4);
          q.restore();
        }
        // Letters cut into the metal: dark on the lit side, a bright lip below.
        const cut = (txt: string, y: number, size: number, track = 0) => {
          for (const [dy, c] of [
            [-2.5, "rgba(24,11,2,.95)"],
            [2.5, "rgba(255,232,188,.75)"],
            [0, "rgba(58,34,10,.96)"],
          ] as const)
            say(
              p,
              txt,
              cx,
              y + dy * Math.max(0.6, size / 150),
              {
                size,
                color: c,
                align: "center",
                track,
                kind: size > 100 ? "slab" : "display",
                weight: size > 100 ? 400 : 700,
              },
              q,
            );
        };
        const plate =
          `${said.what}${rec.oldYear ? ` · ${rec.oldYear}` : ""}`.toUpperCase();
        cut(
          plate,
          pl.y + 98,
          Math.min(44, fit(q, plate, face(p, 700), pl.w * 0.62, 44)),
          6,
        );
        cut(
          said.old,
          pl.y + pl.h * 0.52,
          fit(q, said.old, face(p, 400, "slab"), pl.w * 0.66, pl.h * 0.35),
        );
      },
      { fade: inn, dy: (1 - inn) * 50 },
    );

    // Red paint through the old number.
    const sy = pl.y + pl.h * 0.4;
    const strike = (n: number, at: number, turn: number) => {
      const k = out(t, at, 0.26);
      if (k <= 0) return;
      const b: Box = {
        x: pl.x + pl.w * 0.09,
        y: sy - 60,
        w: pl.w * 0.82,
        h: 120,
      };
      g.save();
      g.translate(cx, sy);
      g.rotate(turn);
      g.translate(-cx, -sy);
      g.beginPath();
      g.rect(b.x - 20, b.y - 40, (b.w + 40) * k, b.h + 260);
      g.clip();
      lay(
        p,
        `paint${n}`,
        red,
        (q) => {
          const r = rnd(9 + n);
          q.lineCap = "round";
          // Dozens of bristles make one stroke.
          for (let i = 0; i < 30; i++) {
            const o = (i / 29 - 0.5) * 30;
            q.beginPath();
            q.moveTo(b.x + r() * 26, sy + o + (r() - 0.5) * 5);
            q.bezierCurveTo(
              b.x + b.w * 0.3,
              sy + o - 9 + r() * 5,
              b.x + b.w * 0.65,
              sy + o + 8 + r() * 5,
              b.x + b.w - r() * 74,
              sy + o + (r() - 0.5) * 8,
            );
            q.lineWidth = 2 + r() * 3.4;
            q.strokeStyle = alpha(
              mixHex(red, r() < 0.5 ? "#3d0206" : "#ff8a80", r() * 0.4),
              0.66 + r() * 0.34,
            );
            q.stroke();
          }
          for (let i = 0; i < 5; i++) {
            const x = b.x + b.w * (0.12 + r() * 0.74);
            const l = 24 + r() * 92;
            q.beginPath();
            q.moveTo(x, sy + 8);
            q.lineTo(x, sy + 16 + l);
            q.lineWidth = 5 + r() * 3;
            q.strokeStyle = red;
            q.stroke();
            q.beginPath();
            q.arc(x, sy + 18 + l, 5.4, 0, 7);
            q.fillStyle = red;
            q.fill();
          }
        },
        { box: { x: b.x - 40, y: b.y - 40, w: b.w + 80, h: b.h + 260 } },
      );
      g.restore();
    };
    strike(1, 0.95, -0.12);
    strike(2, 1.24, 0.1);

    // The metal gives way.
    lay(
      p,
      "cracks",
      "",
      (q) => {
        q.save();
        q.beginPath();
        q.roundRect(pl.x + 3, pl.y + 3, pl.w - 6, pl.h - 6, 24);
        q.clip();
        for (const [off, c, w] of [
          [3, "rgba(255,226,170,.65)", 3],
          [0, "rgba(10,4,0,.96)", 5.5],
        ] as const) {
          const r = rnd(31);
          q.strokeStyle = c;
          q.lineJoin = "bevel";
          for (let i = 0; i < 13; i++)
            crack(
              q,
              r,
              cx + off,
              hy + off,
              (i / 13) * Math.PI * 2 + r() * 0.3,
              200 + r() * 360,
              w * (0.55 + r() * 0.7),
            );
        }
        q.restore();
      },
      { fade: since > 0 ? 1 : 0 },
    );

    // The new number: hot, cold or wet, by what kind of record it is.
    const k = line(t, HIT - 0.2, 0.2);
    if (k > 0) {
      const land =
        since > 0 ? 1 + 0.035 * Math.exp(-since * 9) * Math.sin(since * 40) : 1;
      const big = (1 + (1 - k) * 1.5) * land;
      const sb: Box = {
        x: cx - pl.w * 0.62,
        y: hy - 215,
        w: pl.w * 1.24,
        h: 430,
      };
      lay(
        p,
        "stamp",
        `${said.now}${color}`,
        (q) => {
          const size = fit(q, said.now, face(p), pl.w * 0.9, 340);
          const y = hy + size * 0.34;
          const f = face(p)(size);
          q.font = f;
          q.textAlign = "center";
          q.lineJoin = "round";
          q.shadowColor = color;
          q.shadowBlur = 74 * p.px;
          q.lineWidth = 44;
          q.strokeStyle = "#07080d";
          q.strokeText(said.now, cx, y);
          q.shadowBlur = 0;
          q.lineWidth = 17;
          q.strokeStyle = foil(q, y, size, [
            color,
            mixHex(color, "#ffffff", 0.6),
            color,
          ]);
          q.strokeText(said.now, cx, y);
          q.lineWidth = 6;
          q.strokeStyle = "#07080d";
          q.strokeText(said.now, cx, y);
          const fill = q.createLinearGradient(0, y - size * 0.74, 0, y);
          fill.addColorStop(0, "#ffffff");
          fill.addColorStop(0.34, mixHex(color, "#ffffff", 0.62));
          fill.addColorStop(0.7, color);
          fill.addColorStop(1, mixHex(color, "#16030a", 0.45));
          q.fillStyle = fill;
          q.fillText(said.now, cx, y);
          // Worn like a real stamp.
          q.globalCompositeOperation = "source-atop";
          grain(q, sb, 0.07, { sx: 1.6, mix: "source-atop" });
          q.globalCompositeOperation = "source-over";
        },
        { box: sb, scale: big, turn: -0.075, fade: Math.min(1, k * 1.6) },
      );
    }

    // Dust and sparks off the hit.
    if (since > 0 && since < 1.5) {
      const r = rnd(5);
      const k2 = since / 1.5;
      g.save();
      g.beginPath();
      g.arc(cx, hy, 120 + out(since, 0, 0.8) * W * 0.62, 0, 7);
      g.lineWidth = 34 * (1 - k2);
      g.strokeStyle = `rgba(255,240,220,${0.3 * (1 - k2) ** 2})`;
      g.stroke();
      g.globalCompositeOperation = "lighter";
      for (let i = 0; i < 74; i++) {
        const a = r() * Math.PI * 2;
        const v = 260 + r() * 880;
        const life = 0.45 + r();
        if (since > life) continue;
        const d = v * since * (1 - since * 0.28);
        const x = cx + Math.cos(a) * d;
        const y = hy + Math.sin(a) * d * 0.72 + 520 * since * since;
        g.globalAlpha = 1 - since / life;
        g.fillStyle = r() < 0.4 ? "#fff" : color;
        g.fillRect(x, y, 3 + r() * 6, 3 + r() * 6);
      }
      g.restore();
    }
    g.restore();

    // Slow drifting specks keep it alive at rest: embers for heat, flakes for cold.
    const falls =
      rec.type === "snow" ||
      rec.type === "low" ||
      rec.type === "coldHigh" ||
      rec.type === "rain";
    const q = rnd(12);
    g.save();
    g.globalCompositeOperation = "lighter";
    for (let i = 0; i < 26; i++) {
      const sp = 26 + q() * 60;
      const x0 = q() * W;
      const y0 = q() * H;
      const y = falls ? (y0 + t * sp) % H : H - ((y0 + t * sp) % H);
      const s = 1.6 + q() * 3.6;
      g.globalAlpha = 0.16 + 0.5 * q() * (0.6 + 0.4 * Math.sin(t * 2 + i));
      g.fillStyle = color;
      if (rec.type === "rain") g.fillRect(x0, y, 1.6, 22 + s * 5);
      else {
        g.beginPath();
        g.arc(x0 + Math.sin(t * 0.7 + i) * 16, y, s, 0, 7);
        g.fill();
      }
    }
    g.restore();

    const hw = wide ? W * 0.39 : W - M * 2;
    const y = heading(p, {
      kick: `${said.week}, ${said.day}`,
      lines:
        wide || !tall
          ? ["RECORD", "SMASHED"]
              .slice(wide ? 0 : 2)
              .concat(wide ? [] : ["RECORD SMASHED"])
          : ["RECORD SMASHED"],
      x: M,
      y: 92,
      w: hw,
      max: 230,
      accent: gold,
      last: GOLD,
    });
    const a = soft(t, 0.4, 0.6);
    const ws = fit(g, said.where, face(p, 700), hw, wide ? 62 : 58);
    say(p, said.where, M, y + ws * 0.98, {
      size: ws,
      weight: 700,
      a,
      color: p.ink,
    });

    // How far, how long, and who says so.
    const cells: [string, string][] = [
      ["Beat it by", said.by],
      [
        "The old mark stood",
        said.age
          ? `${said.age} ${said.age === 1 ? "year" : "years"}`
          : "a long time",
      ],
      ["Measured by", `NWS ${rec.office}`],
    ];
    const fy = wide ? y + ws + 52 : H - (tall ? 250 : 212);
    const cellW = wide ? hw : (W - M * 2 - 36) / 3;
    cells.forEach(([label, v], i) => {
      const e = out(t, 2.15 + i * 0.13, 0.5);
      if (e <= 0) return;
      const x = wide ? M : M + i * (cellW + 18);
      const yy = wide ? fy + i * 132 : fy;
      g.save();
      g.globalAlpha = e;
      g.translate(wide ? (1 - e) * -40 : 0, wide ? 0 : (1 - e) * 40);
      g.beginPath();
      g.roundRect(x, yy, cellW, 122, 18);
      g.fillStyle = "rgba(9,10,17,.88)";
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = alpha(i ? BRONZE[1] : color, 0.75);
      g.stroke();
      tagline(p, label, x + 22, yy + 40, {
        size: fit(
          g,
          label.toUpperCase(),
          face(p, 700, "mono"),
          (cellW - 44) * 0.82,
          19,
        ),
      });
      say(p, v, x + 22, yy + 98, {
        size: fit(g, v, face(p), cellW - 44, 56),
        color: i ? p.ink : color,
      });
      g.restore();
    });
  };

  return (
    <Poster
      ready={!!rec}
      draw={draw}
      settle={3}
      words={
        said && {
          kick: `${said.week}, ${said.day}`,
          title: "Record smashed",
          sub: `${said.where}: ${said.now}, a new ${said.what.toLowerCase()}. The old one was ${said.old}${rec?.oldYear ? ` in ${rec.oldYear}` : ""}.`,
          lines: [
            `Beat it by ${said.by}`,
            said.age ? `The old mark stood ${said.age} years` : "",
          ].filter(Boolean),
        }
      }
      empty={
        (data && !rec) || (failed && !data) ? (
          <>
            <b>
              {data
                ? "No records broken"
                : "The record reports aren’t answering"}
            </b>
            <span>
              {data
                ? "Nothing of this kind fell in the past week."
                : "Try again in a minute."}
            </span>
          </>
        ) : undefined
      }
    />
  );
}
