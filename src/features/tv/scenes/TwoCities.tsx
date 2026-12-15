"use client";

import { useEffect, useMemo } from "react";
import { HIGH_STEPS, highColor } from "@/lib/map/highs";
import { STATE_NAME } from "@/lib/map/areas";
import {
  asPace,
  asRounds,
  cityBeats,
  ROUNDS,
  type CityRound,
} from "@/lib/tv/beats";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import { Hud, alpha, rr, stamp, type HudCtx } from "./video/clip";
import {
  drawLand,
  fitFrame,
  into,
  onFrame,
  stage,
  tag,
  useLand,
  type Box,
} from "./video/kit";
import {
  flash,
  glass,
  mix,
  pop,
  riseText,
  seeded,
  smooth,
  sparks,
  sweep,
} from "./video/wow";

/**
 * Tale of Two Cities (Jay's Social Corner, redesigned 2026-12-15 at the owner's ask): the two
 * cities light up on the map with the miles between them, then a split screen face off (heat
 * shimmer on the warm side, snow on the cold), the gap counting up in a ring on the seam, five
 * rounds of the tale of the tape (now, today's high and low, dew point, gust) and a verdict.
 * Options: two cities, one city against the extreme furthest from it, or the country's hottest
 * and coldest big cities; the rounds on or off; pace. Readings are the nearest airport station.
 */

export type City = {
  name: string;
  st: string;
  f: number;
  pop: number;
  station?: string;
  miles?: number;
  at?: string;
  lat?: number;
  lon?: number;
  hi?: number | null;
  lo?: number | null;
  dew?: number | null;
  gust?: number | null;
};
type Pair = {
  hot: City;
  cold: City;
  gap: number;
  auto: boolean;
  one?: boolean;
  at: string;
};

export function lineFor(f: number): string {
  if (f >= 100) return "Stay hydrated and out of the afternoon sun.";
  if (f >= 85) return "Shorts, sunscreen and a cold drink weather.";
  if (f >= 70) return "A comfortable day to be outside.";
  if (f >= 55) return "A light jacket and you are set.";
  if (f >= 40) return "A coat day, but not a bad one.";
  if (f >= 25) return "Hats and gloves weather.";
  if (f >= 5) return "Bundle up. Skin freezes fast out there.";
  return "Dangerous cold. Keep outdoor time short.";
}

/** A round's two numbers, its unit and the word for the side that wins it. */
export function roundOf(id: CityRound, a: City, b: City) {
  const get = (c: City) =>
    id === "now"
      ? c.f
      : id === "high"
        ? (c.hi ?? null)
        : id === "low"
          ? (c.lo ?? null)
          : id === "dew"
            ? (c.dew ?? null)
            : (c.gust ?? null);
  const va = get(a);
  const vb = get(b);
  const word = id === "dew" ? "MUGGIER" : id === "gust" ? "WINDIER" : "WARMER";
  const unit = id === "gust" ? " MPH" : "°";
  const win = va == null || vb == null || va === vb ? 0 : va > vb ? 1 : 2;
  return { va, vb, word, unit, win };
}

/** Miles between two points on the earth. */
function milesApart(a: [number, number], b: [number, number]) {
  const r = Math.PI / 180;
  const dLat = (b[1] - a[1]) * r;
  const dLon = (b[0] - a[0]) * r;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

const fmtF = (v: number) => `${Math.round(v)}°`;

export default function TwoCities() {
  const ctx = useScene();
  const colors = useColors();
  const a = String(ctx.opt.cityA ?? "").trim();
  const b = String(ctx.opt.cityB ?? "").trim();
  const nRounds = asRounds(ctx.opt.rounds);
  const B = useMemo(
    () => cityBeats(nRounds, asPace(ctx.opt.speed)),
    [nRounds, ctx.opt.speed],
  );
  const q =
    a && b
      ? `?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`
      : a || b
        ? `?a=${encodeURIComponent(a || b)}`
        : "";
  const { data, failed } = useFeed<Pair>(`/api/tv/cities${q}`, 600_000);
  const { land, failed: noLand } = useLand();
  useDone((!!data && !!land) || failed || noLand);
  useEffect(() => {
    if (!data) return;
    ctx.title({
      kick: "Tale of two cities",
      title: "Tale of|Two Cities",
      sub: data.auto
        ? `The hottest and coldest big cities, ${data.gap}° apart`
        : `${data.hot.name} and ${data.cold.name}, ${data.gap}° apart`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  if (!data || !land)
    return failed || noLand ? (
      <Empty
        title="No pair of cities right now"
        text="The weather stations did not answer just now, or one of the cities has no recent reading."
      />
    ) : null;

  const ramp = HIGH_STEPS.map((_, i) => tvc(colors, `tv:highs:${i}`));
  const edge = tvc(colors, "tv:vid:edge");
  const hotC = highColor(data.hot.f, ramp);
  const coldC = highColor(data.cold.f, ramp);
  const pts =
    data.hot.lat != null && data.cold.lat != null
      ? ([
          [data.hot.lon!, data.hot.lat!],
          [data.cold.lon!, data.cold.lat!],
        ] as [number, number][])
      : null;
  const miles = pts ? milesApart(pts[0], pts[1]) : null;
  const when = stamp(Date.parse(data.hot.at ?? data.at), "America/Chicago");

  /** One city's half: color field, its weather moving inside, name and the big number. */
  const panel = (
    h: HudCtx,
    box: Box,
    c: City,
    hot: boolean,
    k: number,
    compact: number,
  ) => {
    const { g, u, sec } = h;
    const col = hot ? hotC : coldC;
    g.save();
    g.globalAlpha *= k;
    rr(g, box.x, box.y, box.w, box.h, 28 * u);
    g.save();
    g.clip();
    const grad = g.createLinearGradient(
      box.x,
      box.y,
      box.x + box.w * 0.4,
      box.y + box.h,
    );
    grad.addColorStop(0, alpha(col, 0.95));
    grad.addColorStop(0.55, alpha(col, 0.55));
    grad.addColorStop(1, alpha("#05070d", 0.9));
    g.fillStyle = grad;
    g.fillRect(box.x, box.y, box.w, box.h);
    // Shade under the type so white always reads, whatever the city's color.
    const sh = g.createLinearGradient(0, box.y, 0, box.y + box.h);
    sh.addColorStop(0, "rgba(2,4,12,0.0)");
    sh.addColorStop(1, "rgba(2,4,12,0.55)");
    g.fillStyle = sh;
    g.fillRect(box.x, box.y, box.w, box.h);
    const r = seeded(hot ? 3 : 4);
    g.globalCompositeOperation = "lighter";
    if (hot) {
      // The sun's glow and heat rising off the ground in waves.
      const sx = box.x + box.w * 0.82;
      const sy = box.y + box.h * 0.18;
      const sr = Math.min(box.w, box.h) * (0.5 + 0.04 * Math.sin(sec * 2));
      const sun = g.createRadialGradient(sx, sy, 0, sx, sy, sr);
      sun.addColorStop(0, "rgba(255,240,200,0.55)");
      sun.addColorStop(0.3, alpha(col, 0.35));
      sun.addColorStop(1, alpha(col, 0));
      g.fillStyle = sun;
      g.fillRect(box.x, box.y, box.w, box.h);
      g.lineWidth = 2 * u;
      for (let i = 0; i < 7; i++) {
        const base =
          box.y + box.h - ((sec * 60 * u + i * box.h * 0.16) % (box.h * 1.1));
        g.beginPath();
        for (let x = 0; x <= box.w; x += 12 * u) {
          const y = base + Math.sin(x / (46 * u) + sec * 3 + i) * 7 * u;
          if (x === 0) g.moveTo(box.x + x, y);
          else g.lineTo(box.x + x, y);
        }
        g.strokeStyle = `rgba(255,236,200,${0.05 + 0.04 * r()})`;
        g.stroke();
      }
    } else {
      // Snow drifting down and frost in the corners.
      for (let i = 0; i < 70; i++) {
        const x0 = r() * box.w;
        const sp = 30 + r() * 70;
        const y = box.y + ((r() * box.h + sec * sp * u) % box.h);
        const x =
          box.x + ((x0 + Math.sin(sec * 1.3 + i) * 14 * u + box.w) % box.w);
        g.globalAlpha = k * (0.35 + r() * 0.5);
        g.fillStyle = "#ffffff";
        g.beginPath();
        g.arc(x, y, (1.2 + r() * 2.8) * u, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = k;
      for (const [cx, cy] of [
        [box.x, box.y],
        [box.x + box.w, box.y + box.h],
      ]) {
        const fr = g.createRadialGradient(
          cx,
          cy,
          0,
          cx,
          cy,
          Math.min(box.w, box.h) * 0.6,
        );
        fr.addColorStop(0, "rgba(220,240,255,0.28)");
        fr.addColorStop(1, "rgba(220,240,255,0)");
        g.fillStyle = fr;
        g.fillRect(box.x, box.y, box.w, box.h);
      }
    }
    g.restore();
    // The rim.
    rr(g, box.x, box.y, box.w, box.h, 28 * u);
    g.lineWidth = 2.5 * u;
    g.strokeStyle = alpha("#ffffff", 0.35);
    g.stroke();
    // The words. In a tall frame the cold half is laid out mirrored (number up top, name at the
    // foot) so the gap ring on the seam never sits on a name.
    const pad = 34 * u;
    const flip = !hot && h.portrait;
    const big = mix(h.portrait ? 230 : 210, 120, compact);
    tag(
      h,
      hot ? "THE WARM SIDE" : "THE COLD SIDE",
      box.x + pad,
      box.y + pad + 16 * u,
      {
        size: 16,
        color: "rgba(255,255,255,0.85)",
      },
    );
    const nameK = into(sec, B.face - 0.2, 0.9);
    let ns = mix(h.portrait ? 74 : 66, 54, compact);
    g.font = `800 ${ns * u}px ${h.font.display}`;
    while (ns > 30 && g.measureText(c.name).width > box.w * 0.56) {
      ns -= 2;
      g.font = `800 ${ns * u}px ${h.font.display}`;
    }
    const nameY = flip
      ? box.y + box.h - pad - 34 * u
      : box.y + pad + (28 + ns) * u;
    riseText(h, c.name, box.x + pad, nameY, nameK, {
      size: ns,
      color: "#fff",
      glow: "rgba(0,0,0,0.6)",
    });
    tag(
      h,
      (STATE_NAME[c.st] ?? c.st).toUpperCase(),
      box.x + pad,
      nameY + 30 * u,
      {
        size: 17,
        color: "rgba(255,255,255,0.8)",
      },
    );
    // The temperature, counting out from the middle of the two.
    const mid = (data.hot.f + data.cold.f) / 2;
    const v = mix(mid, c.f, smooth((sec - B.face - 0.3) / 1.4));
    const numY = flip
      ? box.y + pad + (compact > 0.5 ? 20 : 0) * u + big * 0.74 * u
      : box.y + box.h - pad - (compact ? 0 : 40) * u;
    g.save();
    g.textAlign = "right";
    g.textBaseline = "alphabetic";
    g.font = `800 ${big * u}px ${h.font.display}`;
    g.shadowColor = "rgba(0,0,0,0.55)";
    g.shadowBlur = 30 * u;
    g.fillStyle = "#fff";
    g.fillText(fmtF(v), box.x + box.w - pad, numY);
    g.restore();
    const line = 1 - compact;
    if (line > 0.05) {
      g.save();
      g.globalAlpha *= line * into(sec, B.face + 1.4, 0.6);
      // Tall frames keep the warm side's line under its name, clear of the ring on the seam.
      const under = hot && h.portrait;
      tag(
        h,
        lineFor(c.f).toUpperCase(),
        under ? box.x + pad : box.x + box.w - pad,
        flip ? numY + 40 * u : under ? nameY + 62 * u : box.y + box.h - pad,
        {
          size: 15,
          align: under ? "left" : "right",
          color: "rgba(255,255,255,0.9)",
        },
      );
      g.restore();
    }
    sweep(h, box.x, box.y, box.w, box.h, (sec - B.face - 0.2) / 0.9, {
      r: 28,
      a: 0.3,
    });
    g.restore();
  };

  const draw = (h: HudCtx) => {
    const { g, w: W, h: H, u, sec } = h;
    const tall = h.portrait;
    stage(h, edge);
    const m = (tall ? 40 : 80) * u;
    const y0 = H * (tall ? 0.19 : 0.24);
    const y1 = H * 0.93;
    const main: Box = { x: m, y: y0, w: W - 2 * m, h: y1 - y0 };

    // The map: both cities light up and the line between them draws.
    const mapOut = into(sec, B.face - 0.4, 0.6);
    const mapIn = into(sec, B.intro, 0.8);
    if (mapOut < 1 && mapIn > 0) {
      const mb: Box = tall
        ? {
            x: main.x - 10 * u,
            y: main.y + 30 * u,
            w: main.w + 20 * u,
            h: main.h * 0.6,
          }
        : {
            x: main.x + main.w * 0.1,
            y: main.y,
            w: main.w * 0.8,
            h: main.h * 0.8,
          };
      const f = fitFrame(mb, land.box);
      g.save();
      g.globalAlpha = mapIn * (1 - mapOut);
      drawLand(h, f, land, {
        fill: alpha("#0d1526", 0.96),
        line: alpha("#7aa2ff", 0.35),
        glow: alpha(edge, 0.14),
      });
      if (pts) {
        const [ha, ca] = pts.map(([lon, lat]) => onFrame(f, lon, lat));
        const mx = (ha[0] + ca[0]) / 2;
        const my =
          Math.min(ha[1], ca[1]) -
          Math.hypot(ha[0] - ca[0], ha[1] - ca[1]) * 0.28;
        const at = (t: number): [number, number] => [
          (1 - t) ** 2 * ha[0] + 2 * (1 - t) * t * mx + t * t * ca[0],
          (1 - t) ** 2 * ha[1] + 2 * (1 - t) * t * my + t * t * ca[1],
        ];
        const dk = smooth((sec - B.map - 0.2) / 1.3);
        if (dk > 0) {
          const grd = g.createLinearGradient(ha[0], ha[1], ca[0], ca[1]);
          grd.addColorStop(0, hotC);
          grd.addColorStop(1, coldC);
          g.save();
          g.lineCap = "round";
          g.lineWidth = 5 * u;
          g.strokeStyle = grd;
          g.shadowColor = "#fff";
          g.shadowBlur = 14 * u;
          g.beginPath();
          g.moveTo(ha[0], ha[1]);
          for (let t = 0.02; t <= dk + 1e-6; t += 0.02) {
            const p = at(Math.min(t, dk));
            g.lineTo(p[0], p[1]);
          }
          g.stroke();
          g.restore();
          const tip = at(dk);
          sparks(
            h,
            tip[0],
            tip[1],
            dk < 1 ? ((sec - B.map) * 2.5) % 0.6 : sec - B.map - 1.5,
            {
              seed: 21,
              color: "#fff",
              n: 18,
              reach: 60,
            },
          );
        }
        // The pins: a burst and a glowing dot in each city's own temperature color.
        [
          { p: ha, c: data.hot, col: hotC, t: B.map },
          { p: ca, c: data.cold, col: coldC, t: B.map + 1.4 },
        ].forEach(({ p, c, col, t }) => {
          const age = sec - t;
          if (age < 0) return;
          for (let i = 0; i < 2; i++) {
            const kk = ((age + i * 0.6) % 1.2) / 1.2;
            g.save();
            g.globalAlpha = (1 - kk) * 0.8;
            g.beginPath();
            g.arc(p[0], p[1], (10 + kk * 60) * u, 0, Math.PI * 2);
            g.lineWidth = 3 * u;
            g.strokeStyle = col;
            g.stroke();
            g.restore();
          }
          g.save();
          g.shadowColor = col;
          g.shadowBlur = 24 * u;
          g.fillStyle = "#fff";
          g.beginPath();
          g.arc(
            p[0],
            p[1],
            9 * u * pop(Math.min(1, age / 0.4)),
            0,
            Math.PI * 2,
          );
          g.fill();
          g.restore();
          // The name chip with its temperature.
          const label = `${c.name} ${fmtF(c.f)}`;
          g.save();
          g.globalAlpha *= Math.min(1, age / 0.4);
          g.font = `800 ${28 * u}px ${h.font.display}`;
          const lw = g.measureText(label).width + 36 * u;
          const lx = Math.min(mb.x + mb.w - lw, Math.max(mb.x, p[0] - lw / 2));
          const ly = p[1] + 26 * u;
          rr(g, lx, ly, lw, 48 * u, 24 * u);
          g.fillStyle = alpha("#05080f", 0.88);
          g.fill();
          g.lineWidth = 2.5 * u;
          g.strokeStyle = col;
          g.stroke();
          g.fillStyle = "#fff";
          g.textBaseline = "middle";
          g.fillText(label, lx + 18 * u, ly + 25 * u);
          g.restore();
        });
      }
      g.restore();
      // The miles between them.
      if (miles != null) {
        const mk = into(sec, B.map + 1.2, 1.0);
        g.save();
        g.globalAlpha = mk * (1 - mapOut);
        const cy = tall ? mb.y + mb.h + 150 * u : mb.y + mb.h + 50 * u;
        g.textAlign = "center";
        g.textBaseline = "alphabetic";
        g.font = `800 ${(tall ? 150 : 84) * u}px ${h.font.display}`;
        g.shadowColor = edge;
        g.shadowBlur = 24 * u;
        g.fillStyle = "#fff";
        g.fillText(Math.round(miles * mk).toLocaleString("en-US"), W / 2, cy);
        g.shadowBlur = 0;
        tag(h, "MILES APART, SAME MOMENT", W / 2, cy + 48 * u, {
          align: "center",
          size: 20,
          color: alpha(h.ink, 0.8),
        });
        g.restore();
      }
    }

    // The face off: two halves, then they make room for the rounds.
    const fk = into(sec, B.face - 0.3, 0.7);
    if (fk > 0) {
      const shrink = B.rounds.length
        ? smooth((sec - B.rounds[0] + 0.5) / 0.7)
        : 0;
      const gap = 18 * u;
      const halfH = (main.h - gap) / 2;
      const halfW = (main.w - gap) / 2;
      const compactH = 260 * u;
      const compactW = main.w * 0.27;
      const hotB: Box = tall
        ? { x: main.x, y: main.y, w: main.w, h: mix(halfH, compactH, shrink) }
        : { x: main.x, y: main.y, w: mix(halfW, compactW, shrink), h: main.h };
      const coldB: Box = tall
        ? {
            x: main.x,
            y: main.y + main.h - mix(halfH, compactH, shrink),
            w: main.w,
            h: mix(halfH, compactH, shrink),
          }
        : {
            x: main.x + main.w - mix(halfW, compactW, shrink),
            y: main.y,
            w: mix(halfW, compactW, shrink),
            h: main.h,
          };
      const slide = 1 - pop(fk);
      g.save();
      g.translate(tall ? -slide * W * 0.6 : 0, tall ? 0 : -slide * H * 0.6);
      panel(h, hotB, data.hot, true, Math.min(1, fk * 1.4), shrink);
      g.restore();
      g.save();
      g.translate(tall ? slide * W * 0.6 : 0, tall ? 0 : slide * H * 0.6);
      panel(h, coldB, data.cold, false, Math.min(1, fk * 1.4), shrink);
      g.restore();

      // The gap ring on the seam, while the halves are full.
      const ringK =
        into(sec, B.face + 0.6, 0.6) *
        (1 - shrink) *
        (1 - into(sec, B.verdict, 0.4));
      if (ringK > 0) {
        const cx = tall ? W / 2 : main.x + main.w / 2;
        const cy = tall ? main.y + main.h / 2 : main.y + main.h / 2;
        const R = (tall ? 150 : 130) * u;
        const prog = smooth((sec - B.face - 0.8) / 1.4);
        g.save();
        g.globalAlpha = ringK;
        g.translate(cx, cy);
        g.scale(pop(ringK), pop(ringK));
        g.beginPath();
        g.arc(0, 0, R, 0, Math.PI * 2);
        g.fillStyle = "rgba(4,6,12,0.92)";
        g.shadowColor = "rgba(0,0,0,0.8)";
        g.shadowBlur = 40 * u;
        g.fill();
        g.shadowBlur = 0;
        g.lineWidth = 10 * u;
        g.strokeStyle = alpha(h.ink, 0.12);
        g.stroke();
        const arc = g.createLinearGradient(-R, -R, R, R);
        arc.addColorStop(0, hotC);
        arc.addColorStop(1, coldC);
        g.beginPath();
        g.arc(
          0,
          0,
          R,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * Math.min(1, data.gap / 100) * prog,
        );
        g.lineCap = "round";
        g.strokeStyle = arc;
        g.shadowColor = "#fff";
        g.shadowBlur = 16 * u;
        g.stroke();
        g.shadowBlur = 0;
        g.textAlign = "center";
        g.textBaseline = "alphabetic";
        g.font = `800 ${R * 0.78}px ${h.font.display}`;
        g.fillStyle = "#fff";
        g.fillText(`${Math.round(data.gap * prog)}°`, 8 * u, R * 0.2);
        tag(h, "APART", 0, R * 0.55, {
          align: "center",
          size: 18,
          color: edge,
        });
        g.restore();
      }

      // The tale of the tape, one round at a time.
      if (B.rounds.length) {
        const tb: Box = tall
          ? {
              x: main.x,
              y: main.y + compactH + 30 * u,
              w: main.w,
              h: main.h - 2 * compactH - 60 * u,
            }
          : {
              x: main.x + compactW + 30 * u,
              y: main.y,
              w: main.w - 2 * compactW - 60 * u,
              h: main.h,
            };
        const tIn =
          into(sec, B.rounds[0] - 0.2, 0.5) * (1 - into(sec, B.verdict, 0.5));
        if (tIn > 0) {
          g.save();
          g.globalAlpha = tIn;
          tag(h, "TALE OF THE TAPE", tb.x + tb.w / 2, tb.y + 20 * u, {
            align: "center",
            size: 18,
            color: edge,
          });
          const rowH = Math.min(150 * u, (tb.h - 50 * u) / ROUNDS.length);
          ROUNDS.forEach((rd, i) => {
            const at = B.rounds[i];
            const k = Math.min(1, (sec - at) / 0.45);
            if (k <= 0) return;
            const y = tb.y + 44 * u + i * rowH;
            const R = roundOf(rd.id, data.hot, data.cold);
            g.save();
            g.globalAlpha *= k;
            glass(h, tb.x, y, tb.w, rowH - 12 * u, {
              edge: R.win
                ? alpha(R.win === 1 ? hotC : coldC, 0.8)
                : alpha(h.ink, 0.3),
              a: 0.8,
              r: 18,
            });
            const cy = y + (rowH - 12 * u) / 2;
            tag(h, rd.label.toUpperCase(), tb.x + tb.w / 2, cy - 16 * u, {
              align: "center",
              size: 17,
              color: alpha(h.ink, 0.75),
            });
            // Bars from the middle out, each side's share of the larger number.
            const span = tb.w / 2 - 150 * u;
            const big = Math.max(Math.abs(R.va ?? 0), Math.abs(R.vb ?? 0), 1);
            const grow = smooth((sec - at - 0.1) / 0.6);
            [
              { v: R.va, side: -1, col: hotC, won: R.win === 1 },
              { v: R.vb, side: 1, col: coldC, won: R.win === 2 },
            ].forEach(({ v, side, col, won }) => {
              const x0 = tb.x + tb.w / 2 + side * 14 * u;
              const len = v == null ? 0 : span * (Math.abs(v) / big) * grow;
              rr(
                g,
                side < 0 ? x0 - len : x0,
                cy + 2 * u,
                Math.max(2 * u, len),
                16 * u,
                8 * u,
              );
              g.fillStyle = alpha(col, won ? 1 : 0.55);
              if (won) {
                g.shadowColor = col;
                g.shadowBlur = 14 * u;
              }
              g.fill();
              g.shadowBlur = 0;
              g.textAlign = side < 0 ? "left" : "right";
              g.textBaseline = "alphabetic";
              g.font = `800 ${(tall ? 62 : 50) * u}px ${h.font.display}`;
              g.fillStyle = won ? "#fff" : alpha(h.ink, 0.75);
              g.fillText(
                v == null ? "–" : `${v}${R.unit === "°" ? "°" : ""}`,
                side < 0 ? tb.x + 24 * u : tb.x + tb.w - 24 * u,
                cy + 22 * u,
              );
              if (won)
                tag(
                  h,
                  R.word,
                  side < 0 ? tb.x + 24 * u : tb.x + tb.w - 24 * u,
                  cy + 46 * u,
                  {
                    align: side < 0 ? "left" : "right",
                    size: 14,
                    color: col,
                  },
                );
            });
            if (R.unit !== "°")
              tag(h, "MPH", tb.x + tb.w / 2, cy + 46 * u, {
                align: "center",
                size: 13,
              });
            g.restore();
          });
          g.restore();
        }
      }
    }

    flash(h, B.face + 0.25, hotC, 0.5, 0.28);
    flash(h, B.verdict + 0.15, edge, 0.5, 0.3);

    // The verdict.
    const vk = into(sec, B.verdict + 0.1, 0.6);
    if (vk > 0) {
      const shrinkDone = B.rounds.length ? 1 : 0;
      const ch = (tall ? 420 : 360) * u;
      const cw = tall
        ? main.w
        : main.w - 2 * (B.rounds.length ? main.w * 0.27 + 30 * u : 0);
      const cx = tall ? main.x : main.x + (main.w - cw) / 2;
      const cy = shrinkDone
        ? main.y + main.h / 2 - ch / 2
        : tall
          ? main.y + main.h / 2 - ch / 2
          : main.y + main.h - ch;
      g.save();
      g.globalAlpha = vk;
      g.translate(0, (1 - vk) * 40 * u);
      glass(h, cx, cy, cw, ch, { edge, a: 0.92, glow: 34, r: 26 });
      const px = cx + cw / 2;
      tag(h, "SAME MOMENT", px, cy + 52 * u, {
        align: "center",
        size: 17,
        color: edge,
      });
      riseText(
        h,
        `${data.gap}° apart`,
        px,
        cy + 160 * u,
        into(sec, B.verdict + 0.2, 1),
        {
          size: tall ? 104 : 90,
          color: "#fff",
          glow: edge,
          align: "center",
        },
      );
      let fs = 34;
      const sentence = `${data.hot.name} is ${data.gap}° warmer than ${data.cold.name}`;
      g.font = `700 ${fs * u}px ${h.font.display}`;
      while (fs > 20 && g.measureText(sentence).width > cw - 60 * u) {
        fs -= 1;
        g.font = `700 ${fs * u}px ${h.font.display}`;
      }
      g.textAlign = "center";
      g.fillStyle = alpha(h.ink, 0.92);
      g.fillText(sentence, px, cy + 226 * u);
      const src = [data.hot, data.cold]
        .filter((c) => c.station)
        .map((c) => `${c.station} ${c.miles ?? 0} MI`)
        .join(" · ");
      const foot = [
        `READINGS AT ${when.time.toUpperCase()} CT, NEAREST AIRPORT STATIONS`,
        src,
        data.auto
          ? "HOTTEST AND COLDEST OF THE 200 BIGGEST LOWER 48 CITIES"
          : data.one
            ? "ONE CITY AGAINST THE EXTREME FURTHEST FROM IT"
            : "TWO CITIES OF OUR CHOOSING",
      ].filter(Boolean);
      foot.forEach((t, i) =>
        tag(h, t, px, cy + ch - (foot.length - i) * 28 * u - 14 * u, {
          align: "center",
          size: 14,
          color: alpha(h.ink, i === 1 ? 0.85 : 0.65),
        }),
      );
      sweep(h, cx, cy, cw, ch, (sec - B.verdict - 0.4) / 1, { r: 26 });
      g.restore();
    }
  };
  return <Hud draw={draw} />;
}
