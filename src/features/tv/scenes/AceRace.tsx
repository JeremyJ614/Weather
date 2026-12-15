"use client";

import { useEffect, useMemo } from "react";
import { asVs, at, DAYS } from "@/lib/tropical/aceRace";
import type { AceRace } from "@/lib/tropical/aceLive";
import { aceBeats, asPace } from "@/lib/tv/beats";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import { Hud, alpha, rr, type HudCtx } from "./video/clip";
import { into, stage, tag, type Box } from "./video/kit";
import {
  flash,
  glass,
  mix,
  pop,
  riseText,
  seeded,
  smooth,
  sparks,
  spiral,
  sweep,
} from "./video/wow";

/**
 * Hurricane Season ACE Race (Jay's Social Corner, redesigned 2026-12-15 at the owner's ask): a
 * hurricane turns behind a chart while this season's storm energy (ACE) races three rival
 * seasons and the average, day by day from June 1. Each storm pops onto the curve the day it
 * starts adding energy, a live leaderboard trades places beside it, then the season's place is
 * called and its biggest storms get their own board. Options: the season (this one or any
 * finished one since 2004), the rivals (biggest, most recent or closest in size), the storms
 * board on or off, and pace.
 */
const MONTHS = ["JUN", "JUL", "AUG", "SEP", "OCT", "NOV"];
const MONTH_AT = [0, 30, 61, 92, 122, 153];

/** June 1 plus `d` days, as "Aug 14". */
export function dateOf(d: number) {
  const t = new Date(Date.UTC(2001, 5, 1 + Math.round(d)));
  return t.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

/** This season's place, in words. */
export function placeLine(rank: number, seasons: number, since: number) {
  if (rank === 1) return `THE BIGGEST SEASON SINCE ${since}`;
  if (rank === seasons) return `THE QUIETEST SEASON SINCE ${since}`;
  return `THE ${ordinal(rank).toUpperCase()} BIGGEST OF ${seasons} SINCE ${since}`;
}

const VS_LINE = {
  biggest: "the three biggest seasons",
  recent: "the last three seasons",
  near: "the three seasons closest in size",
} as const;

type Row = {
  key: string;
  label: string;
  sub: string;
  daily: number[];
  c: string;
  me?: boolean;
  dash?: boolean;
};

const ace = (v: number) => v.toFixed(1);

export default function AceRaceScene() {
  const ctx = useScene();
  const colors = useColors();
  const vs = asVs(ctx.opt.vs);
  const season = String(ctx.opt.season ?? "now");
  const withStorms = ctx.opt.storms !== "off";
  const B = useMemo(
    () => aceBeats(asPace(ctx.opt.speed), withStorms),
    [ctx.opt.speed, withStorms],
  );
  const q = `?vs=${vs}${/^\d{4}$/.test(season) ? `&season=${season}` : ""}`;
  const { data, failed } = useFeed<AceRace>(`/api/tv/ace${q}`, 3 * 3_600_000);
  useDone(!!data || failed);
  useEffect(() => {
    if (!data) return;
    ctx.title({
      kick: "Atlantic hurricane season",
      title: `${data.now.year}|ACE Race`,
      sub: `Storm energy day by day against ${VS_LINE[data.vs ?? "biggest"]} since ${data.since} and the average`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  if (!data)
    return failed ? (
      <Empty
        title="The season race is unavailable"
        text="NHC's best tracks did not answer just now, or that season is not in the history."
      />
    ) : null;

  const cNow = tvc(colors, "tv:ace:now");
  const cPast = tvc(colors, "tv:ace:past");
  const cAvg = tvc(colors, "tv:ace:avg");
  const edge = tvc(colors, "tv:vid:edge");
  const live = data.live !== false;
  const lastPast = live
    ? data.now.year - 1
    : Math.max(...data.rivals.map((r) => r.year));
  const rows: Row[] = [
    {
      key: "now",
      label: String(data.now.year),
      sub: live
        ? data.final
          ? "THIS SEASON, FINAL"
          : "THIS SEASON, SO FAR"
        : "THE SEASON RACED",
      daily: data.now.daily,
      c: cNow,
      me: true,
    },
    ...data.rivals.map((r, i) => ({
      key: String(r.year),
      label: String(r.year),
      sub: `FINISHED AT ${ace(r.total)}`,
      daily: r.daily,
      c: alpha(cPast, 1 - i * 0.2),
    })),
    {
      key: "avg",
      label: "Average",
      sub: `${data.since} TO ${live ? lastPast : "2025"} SEASONS`,
      daily: data.average,
      c: cAvg,
      dash: true,
    },
  ];
  const top = Math.max(
    ...rows.map((r) => r.daily[r.daily.length - 1] ?? 0),
    10,
  );
  const axis = Math.ceil((top * 1.1) / 25) * 25;
  const nowEnd = data.now.daily.length - 1;
  const big = [...data.now.storms].sort((a, b) => b.ace - a.ace);
  const bigNames = new Set(big.slice(0, 3).map((s) => s.name));
  /** Busy seasons label only their eight biggest storms (the rest get a dot); each keeps a lane. */
  const lanes = new Map(
    data.now.storms
      .filter((s) => big.slice(0, 8).includes(s))
      .map((s, i) => [s.name, i % 3] as const),
  );
  const lead = Math.max(...data.rivals.map((r) => r.total), data.now.total);
  /** When the race clock reaches day `d`. */
  const tOf = (d: number) => B.race + (d / (DAYS - 1)) * (B.raceEnd - B.race);

  const draw = (h: HudCtx) => {
    const { g, w: W, h: H, u, sec } = h;
    const tall = h.portrait;
    stage(h, cNow);
    const m = (tall ? 40 : 70) * u;
    const C: Box = tall
      ? { x: m, y: H * 0.205, w: W - 2 * m, h: H * 0.36 }
      : { x: m, y: H * 0.24, w: W * 0.6 - m, h: H * 0.62 };
    const Bd: Box = tall
      ? { x: m, y: H * 0.6, w: W - 2 * m, h: H * 0.33 }
      : {
          x: C.x + C.w + 40 * u,
          y: C.y,
          w: W - (C.x + C.w + 40 * u) - m,
          h: C.h,
        };
    const day =
      Math.min(1, Math.max(0, (sec - B.race) / (B.raceEnd - B.race))) *
      (DAYS - 1);
    const vOf = (r: Row) => at(r.daily, r.me ? Math.min(day, nowEnd) : day);
    const nowV = vOf(rows[0]);
    const after = into(sec, B.podium, 0.6);

    // The storm itself, turning behind everything, brighter as the season's energy builds.
    const sk =
      into(sec, 0, 1.2) * (0.35 + 0.65 * Math.min(1, nowV / Math.max(lead, 1)));
    spiral(
      h,
      tall ? W * 0.7 : W * 0.32,
      tall ? H * 0.36 : H * 0.56,
      tall ? W * 0.58 : H * 0.55,
      -sec * 0.35,
      cNow,
      sk * 0.55,
    );

    // The chart.
    const ck = into(sec, 0.1, 0.9);
    const padL = 64 * u;
    const padB = 40 * u;
    const X = (d: number) =>
      C.x + padL + (d / (DAYS - 1)) * (C.w - padL - 10 * u);
    const Y = (v: number) =>
      C.y + C.h - padB - (v / axis) * (C.h - padB - 20 * u);
    g.save();
    g.globalAlpha = ck * (1 - 0.72 * after);
    glass(h, C.x, C.y, C.w, C.h, { edge: alpha(cNow, 0.5), a: 0.62, r: 24 });
    const stepV = axis / 5;
    for (let i = 0; i <= 5; i++) {
      const y = Y(i * stepV);
      g.fillStyle = alpha(h.ink, i ? 0.08 : 0.2);
      g.fillRect(X(0), y, (X(DAYS - 1) - X(0)) * ck, 1.5 * u);
      tag(h, String(Math.round(i * stepV)), C.x + padL - 12 * u, y + 5 * u, {
        size: 13,
        align: "right",
        color: alpha(h.ink, 0.55),
      });
    }
    MONTHS.forEach((mo, i) => {
      const x = X(MONTH_AT[i]);
      g.fillStyle = alpha(h.ink, 0.12);
      g.fillRect(x, C.y + 20 * u, 1.5 * u, C.h - padB - 20 * u);
      tag(h, mo, x + 8 * u, C.y + C.h - 14 * u, {
        size: 13,
        color: day >= MONTH_AT[i] ? alpha(h.ink, 0.85) : alpha(h.ink, 0.4),
      });
    });
    tag(h, "ACE", C.x + 18 * u, C.y + 34 * u, {
      size: 13,
      color: alpha(h.ink, 0.6),
    });

    const line = (r: Row, upTo: number) => {
      g.beginPath();
      const n = Math.floor(upTo);
      for (let d = 0; d <= n; d++) {
        const x = X(d);
        const y = Y(r.daily[Math.min(d, r.daily.length - 1)] ?? 0);
        if (d === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.lineTo(X(upTo), Y(at(r.daily, upTo)));
    };
    // The rivals and the average, under this season.
    const heads: { y: number; x: number; txt: string; c: string }[] = [];
    rows.slice(1).forEach((r) => {
      g.save();
      line(r, day);
      g.lineWidth = (r.dash ? 3 : 3.5) * u;
      g.setLineDash(r.dash ? [10 * u, 9 * u] : []);
      g.strokeStyle = r.c;
      g.lineJoin = "round";
      g.stroke();
      g.restore();
      if (day > 2)
        heads.push({
          x: X(day),
          y: Y(vOf(r)),
          txt: r.dash ? "AVG" : r.label,
          c: r.c,
        });
    });
    // This season: a filled, glowing curve with a comet head.
    const upTo = Math.min(day, nowEnd);
    if (day > 0) {
      g.save();
      line(rows[0], upTo);
      g.lineTo(X(upTo), Y(0));
      g.lineTo(X(0), Y(0));
      g.closePath();
      const fill = g.createLinearGradient(0, C.y, 0, C.y + C.h);
      fill.addColorStop(0, alpha(cNow, 0.45));
      fill.addColorStop(1, alpha(cNow, 0.02));
      g.fillStyle = fill;
      g.fill();
      line(rows[0], upTo);
      g.lineWidth = 6 * u;
      g.lineJoin = "round";
      g.strokeStyle = cNow;
      g.shadowColor = cNow;
      g.shadowBlur = 18 * u;
      g.stroke();
      g.restore();
      const hx = X(upTo);
      const hy = Y(nowV);
      const r = seeded(Math.floor(sec * 12));
      g.save();
      g.globalCompositeOperation = "lighter";
      for (let i = 1; i < 14; i++) {
        const d = upTo - i * 1.4;
        if (d < 0) break;
        g.globalAlpha = (1 - i / 14) * 0.7;
        g.fillStyle = cNow;
        g.beginPath();
        g.arc(
          X(d),
          Y(at(rows[0].daily, d)) + (r() - 0.5) * 14 * u,
          (4 - i * 0.2) * u,
          0,
          Math.PI * 2,
        );
        g.fill();
      }
      g.globalAlpha = 1;
      const glow = g.createRadialGradient(hx, hy, 0, hx, hy, 46 * u);
      glow.addColorStop(0, alpha("#ffffff", 0.9));
      glow.addColorStop(0.25, alpha(cNow, 0.7));
      glow.addColorStop(1, alpha(cNow, 0));
      g.fillStyle = glow;
      g.fillRect(hx - 46 * u, hy - 46 * u, 92 * u, 92 * u);
      g.restore();
      heads.push({ x: hx, y: hy, txt: rows[0].label, c: "#fff" });
    }
    // Labels at the line heads, pushed apart so none sits on another.
    heads.sort((a, b) => a.y - b.y);
    for (let i = 1; i < heads.length; i++)
      if (heads[i].y - heads[i - 1].y < 24 * u)
        heads[i].y = heads[i - 1].y + 24 * u;
    heads.forEach((hd) => {
      const right = hd.x > C.x + C.w - 110 * u;
      tag(h, hd.txt, right ? hd.x - 14 * u : hd.x + 14 * u, hd.y + 5 * u, {
        size: 14,
        align: right ? "right" : "left",
        color: hd.c,
      });
    });
    // Each storm pops onto the curve the day it starts adding energy.
    data.now.storms.forEach((s) => {
      const age = sec - tOf(s.day);
      if (age < 0 || s.day > nowEnd) return;
      const px = X(s.day);
      const py = Y(at(rows[0].daily, s.day));
      g.save();
      g.fillStyle = "#fff";
      g.beginPath();
      g.arc(px, py, 4.5 * u, 0, Math.PI * 2);
      g.fill();
      g.restore();
      const life = 1.4;
      const lane = lanes.get(s.name);
      if (age > life || lane == null) return;
      const isBig = bigNames.has(s.name);
      const k =
        pop(Math.min(1, age / 0.35)) *
        (age > life - 0.3 ? (life - age) / 0.3 : 1);
      const lift = (70 + lane * 58) * u;
      const below = py - lift < C.y + 40 * u;
      const cy = below ? py + lift * 0.8 : py - lift;
      const label = `${s.name.toUpperCase()}  ${ace(s.ace)}`;
      g.save();
      g.globalAlpha *= Math.max(0, k);
      g.strokeStyle = alpha("#fff", 0.6);
      g.lineWidth = 1.5 * u;
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(px, cy + (below ? -22 : 22) * u);
      g.stroke();
      g.font = `800 ${(isBig ? 26 : 20) * u}px ${h.font.display}`;
      const lw = g.measureText(label).width + 70 * u;
      const lx = Math.min(
        C.x + C.w - lw - 8 * u,
        Math.max(C.x + padL, px - lw / 2),
      );
      const lh = (isBig ? 50 : 42) * u;
      rr(g, lx, cy - lh / 2, lw, lh, lh / 2);
      g.fillStyle = alpha("#05080f", 0.92);
      g.fill();
      g.lineWidth = 2 * u;
      g.strokeStyle = isBig ? cNow : alpha(cNow, 0.6);
      g.stroke();
      spiral(h, lx + lh / 2 + 4 * u, cy, lh * 0.42, -sec * 3, cNow, 1);
      g.fillStyle = "#fff";
      g.textBaseline = "middle";
      g.fillText(label, lx + lh + 8 * u, cy + 1 * u);
      g.restore();
      if (isBig)
        sparks(h, px, py, age, {
          seed: s.day + 3,
          color: cNow,
          n: 20,
          reach: 90,
        });
    });
    // The clock.
    if (day > 0 && after < 1) {
      g.save();
      g.globalAlpha *= 1 - after;
      g.textAlign = "right";
      g.textBaseline = "alphabetic";
      g.font = `800 ${(tall ? 64 : 56) * u}px ${h.font.display}`;
      g.fillStyle = "#fff";
      g.shadowColor = alpha(cNow, 0.8);
      g.shadowBlur = 20 * u;
      g.fillText(dateOf(day).toUpperCase(), C.x + C.w - 24 * u, C.y + 70 * u);
      g.restore();
      tag(
        h,
        `DAY ${Math.round(day) + 1} OF ${DAYS}`,
        C.x + C.w - 24 * u,
        C.y + 98 * u,
        {
          size: 13,
          align: "right",
          color: alpha(h.ink, 0.65 * (1 - after)),
        },
      );
    }
    g.restore();

    // The leaderboard: rows trade places smoothly (a soft rank, the same on every frame).
    const bk = into(sec, 0.3, 0.8);
    // Each row's place averaged over the last few race days, so a pass slides instead of jumping
    // (ties keep the list order: this season first).
    const placeOn = (d: number) => {
      const vv = rows.map((r) => at(r.daily, r.me ? Math.min(d, nowEnd) : d));
      return vv.map((v, i) =>
        vv.reduce(
          (a, o, j) =>
            a + (o > v + 1e-9 || (Math.abs(o - v) <= 1e-9 && j < i) ? 1 : 0),
          0,
        ),
      );
    };
    const vals = rows.map(vOf);
    const pos = rows.map(() => 0);
    for (let k = 0; k < 10; k++) {
      const p = placeOn(Math.max(0, day - (8 * k) / 9));
      p.forEach((v, i) => (pos[i] += v / 10));
    }
    const headH = 44 * u;
    const rowH = (Bd.h - headH) / rows.length;
    g.save();
    g.globalAlpha = bk;
    tag(h, "THE STANDINGS", Bd.x + 4 * u, Bd.y + 22 * u, {
      size: 16,
      color: edge,
    });
    tag(h, "ACE", Bd.x + Bd.w - 4 * u, Bd.y + 22 * u, {
      size: 14,
      align: "right",
    });
    rows
      .map((r, i) => ({ r, i, p: pos[i] }))
      .sort((a, b) => (a.r.me ? 1 : 0) - (b.r.me ? 1 : 0) || b.p - a.p)
      .forEach(({ r, i, p }) => {
        const y = Bd.y + headH + p * rowH;
        const ht = rowH - 12 * u;
        glass(h, Bd.x, y, Bd.w, ht, {
          edge: r.me ? cNow : alpha(h.ink, 0.22),
          a: 0.95,
          glow: r.me ? 22 : 0,
          r: 18,
        });
        const place = Math.round(p) + 1;
        g.save();
        g.font = `800 ${Math.min(44, (ht / u) * 0.5) * u}px ${h.font.display}`;
        g.textBaseline = "middle";
        g.fillStyle = r.me ? cNow : alpha(h.ink, 0.5);
        g.fillText(String(place), Bd.x + 20 * u, y + ht / 2 + 2 * u);
        g.restore();
        const lx = Bd.x + 76 * u;
        g.fillStyle = r.c;
        rr(g, lx, y + 14 * u, 6 * u, ht - 28 * u, 3 * u);
        g.fill();
        g.save();
        g.font = `800 ${Math.min(36, (ht / u) * 0.36) * u}px ${h.font.display}`;
        g.fillStyle = "#fff";
        g.textBaseline = "alphabetic";
        g.fillText(r.label, lx + 20 * u, y + ht * 0.5);
        g.restore();
        tag(h, r.sub, lx + 20 * u, y + ht * 0.5 + 20 * u, {
          size: 12,
          color: alpha(h.ink, 0.6),
        });
        const v = vals[i];
        const bx = lx + 20 * u;
        const bw = Bd.w - (bx - Bd.x) - 130 * u;
        const by = y + ht - 16 * u;
        g.fillStyle = alpha(h.ink, 0.08);
        rr(g, bx, by, bw, 6 * u, 3 * u);
        g.fill();
        g.fillStyle = r.c;
        rr(g, bx, by, Math.max(4 * u, (bw * v) / axis), 6 * u, 3 * u);
        g.fill();
        g.save();
        g.textAlign = "right";
        g.textBaseline = "middle";
        g.font = `800 ${Math.min(44, (ht / u) * 0.42) * u}px ${h.font.display}`;
        g.fillStyle = r.me ? "#fff" : alpha(h.ink, 0.88);
        if (r.me) {
          g.shadowColor = cNow;
          g.shadowBlur = 16 * u;
        }
        g.fillText(ace(v), Bd.x + Bd.w - 20 * u, y + ht / 2);
        g.restore();
        if (r.me)
          sweep(h, Bd.x, y, Bd.w, ht, (sec - B.podium) / 0.9, { r: 18 });
      });
    g.restore();

    flash(h, B.podium + 0.15, cNow, 0.5, 0.32);

    // The verdict: the season's place.
    const pk = after * (withStorms ? 1 - into(sec, B.storms - 0.2, 0.5) : 1);
    if (pk > 0) {
      g.save();
      g.globalAlpha = pk;
      g.translate(0, (1 - pk) * 30 * u);
      const cx = C.x + C.w / 2;
      glass(h, C.x + 20 * u, C.y + 20 * u, C.w - 40 * u, C.h - 40 * u, {
        edge: cNow,
        a: 0.9,
        glow: 30,
        r: 26,
      });
      tag(
        h,
        live && !data.final
          ? "SO FAR THIS SEASON"
          : `THE ${data.now.year} SEASON`,
        cx,
        C.y + 74 * u,
        {
          size: 17,
          align: "center",
          color: cNow,
        },
      );
      const big = tall ? 210 : 170;
      g.save();
      g.textAlign = "center";
      g.textBaseline = "alphabetic";
      g.font = `800 ${big * u}px ${h.font.display}`;
      g.fillStyle = "#fff";
      g.shadowColor = cNow;
      g.shadowBlur = 40 * u;
      const s = pop(Math.min(1, (sec - B.podium - 0.1) / 0.5));
      g.translate(cx, C.y + 74 * u + big * 0.86 * u);
      g.scale(s, s);
      g.fillText(`#${data.rank}`, 0, 0);
      g.restore();
      const ly = C.y + 74 * u + big * 0.86 * u;
      tag(h, `OF ${data.seasons} SEASONS`, cx, ly + 40 * u, {
        size: 16,
        align: "center",
      });
      riseText(
        h,
        placeLine(data.rank, data.seasons, data.since),
        cx,
        ly + 96 * u,
        into(sec, B.podium + 0.4, 0.8),
        {
          size: tall ? 34 : 28,
          color: "#fff",
          align: "center",
          glow: cNow,
        },
      );
      const stats: [string, string][] = [
        ["THIS SEASON", ace(data.now.total)],
        ["THE AVERAGE", ace(data.average[DAYS - 1] ?? 0)],
        [
          `BIGGEST RIVAL ${data.rivals[0]?.year ?? ""}`,
          ace(data.rivals[0]?.total ?? 0),
        ],
      ];
      const sw = (C.w - 80 * u) / 3;
      stats.forEach(([k, v], i) => {
        const sx = C.x + 40 * u + sw * i + sw / 2;
        const sy = C.y + C.h - 70 * u;
        g.save();
        g.textAlign = "center";
        g.font = `800 ${(tall ? 46 : 40) * u}px ${h.font.display}`;
        g.fillStyle = i ? alpha(h.ink, 0.9) : "#fff";
        g.fillText(v, sx, sy);
        g.restore();
        tag(h, k, sx, sy + 28 * u, {
          size: 12,
          align: "center",
          color: alpha(h.ink, 0.6),
        });
      });
      g.restore();
    }

    // The season's biggest storms.
    if (withStorms) {
      const tk = into(sec, B.storms, 0.6);
      if (tk > 0) {
        g.save();
        g.globalAlpha = tk;
        g.translate(0, (1 - tk) * 30 * u);
        glass(h, C.x + 20 * u, C.y + 20 * u, C.w - 40 * u, C.h - 40 * u, {
          edge: cNow,
          a: 0.9,
          glow: 30,
          r: 26,
        });
        tag(h, "THE SEASON'S BIGGEST STORMS", C.x + 50 * u, C.y + 70 * u, {
          size: 17,
          color: cNow,
        });
        const list = big.slice(0, 5);
        if (!list.length) {
          tag(
            h,
            "NO STORM HAS ADDED ENERGY YET",
            C.x + C.w / 2,
            C.y + C.h / 2,
            {
              size: 20,
              align: "center",
            },
          );
        }
        const lh = (C.h - 150 * u) / Math.max(5, list.length);
        const most = list[0]?.ace || 1;
        list.forEach((s, i) => {
          const at0 = B.storms + 0.25 + i * 0.3;
          const k = Math.min(1, Math.max(0, (sec - at0) / 0.4));
          if (k <= 0) return;
          const y = C.y + 100 * u + i * lh;
          const cy = y + lh / 2;
          g.save();
          g.globalAlpha *= k;
          g.translate((1 - pop(k)) * 40 * u, 0);
          const ir = Math.max(
            12 * u,
            Math.min(lh * 0.42, (14 + 26 * Math.sqrt(s.ace / most)) * u),
          );
          spiral(h, C.x + 80 * u, cy, ir, -sec * (2 + i * 0.4), cNow, 1);
          g.font = `800 ${Math.min(40, (lh / u) * 0.42) * u}px ${h.font.display}`;
          g.fillStyle = "#fff";
          g.textBaseline = "alphabetic";
          g.fillText(s.name, C.x + 130 * u, cy + 4 * u);
          tag(
            h,
            `STARTED ADDING ENERGY ${dateOf(s.day).toUpperCase()}`,
            C.x + 130 * u,
            cy + 26 * u,
            {
              size: 11,
              color: alpha(h.ink, 0.6),
            },
          );
          const bx = C.x + C.w * (tall ? 0.52 : 0.5);
          const bw = C.x + C.w - 170 * u - bx;
          const grow = smooth((sec - at0) / 0.8);
          g.fillStyle = alpha(h.ink, 0.08);
          rr(g, bx, cy - 6 * u, bw, 12 * u, 6 * u);
          g.fill();
          g.fillStyle = cNow;
          g.shadowColor = cNow;
          g.shadowBlur = 12 * u;
          rr(
            g,
            bx,
            cy - 6 * u,
            Math.max(6 * u, (bw * s.ace * grow) / most),
            12 * u,
            6 * u,
          );
          g.fill();
          g.shadowBlur = 0;
          g.textAlign = "right";
          g.font = `800 ${Math.min(36, (lh / u) * 0.38) * u}px ${h.font.display}`;
          g.fillStyle = "#fff";
          g.fillText(ace(s.ace * grow), C.x + C.w - 60 * u, cy + 4 * u);
          const share = data.now.total
            ? Math.round((s.ace / data.now.total) * 100)
            : 0;
          tag(h, `${share}% OF THE SEASON`, C.x + C.w - 60 * u, cy + 26 * u, {
            size: 11,
            align: "right",
            color: alpha(h.ink, 0.6),
          });
          g.restore();
        });
        g.restore();
      }
    }

    // How the number is made, once the race is run.
    tag(
      h,
      "ACE: ACCUMULATED CYCLONE ENERGY FROM NHC BEST TRACKS, ATLANTIC BASIN",
      tall ? W / 2 : C.x + C.w / 2,
      tall ? Bd.y - 22 * u : C.y + C.h + 40 * u,
      {
        size: 12,
        align: "center",
        color: alpha(h.ink, 0.55 * mix(0.6, 1, after) * ck),
      },
    );
  };
  return <Hud draw={draw} />;
}
