"use client";

import { useMemo, useRef } from "react";
import { Activity, Flag, Trophy, Waves } from "lucide-react";
import { pick } from "@/lib/colors/pick";
import type { Gauge, GaugeInfo, Hydro, Level } from "@/lib/rivers/data";
import {
  change,
  ft,
  ladder,
  levelAt,
  limits,
  rankOf,
  trendOf,
} from "@/lib/rivers/read";
import { GAUGE_LEVELS } from "@/lib/rivers/style";
import { moonPosition, sunPosition } from "@/lib/sky/astro";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../../core";
import { Empty, useDone, usePlace } from "../PlaceKit";
import { type HudCtx, alpha } from "../video/clip";
import { mix, rng } from "../video/skyart";
import {
  Layers,
  type Win,
  clamp,
  cloudTone,
  cumulus,
  darkness,
  glow,
  lay,
  moonOrb,
  pill,
  ridge,
  sky,
  skyAt,
  stars,
  sun,
  tag,
  town,
} from "./art";
import { Box, Stage, clockIn, tone, useNow, useTitle, useZone } from "./Stage";
import s from "./Stage.module.css";
import d from "./RiverCut.module.css";

type Near = Gauge & { miles: number };
type Hyd = {
  observed: Hydro;
  forecast: Hydro;
  units: string;
  info?: GaugeInfo | null;
};
type Pt = { t: number; v: number };
const HOUR = 3_600_000;
const share = (g: Gauge) =>
  g.stage != null && g.flood ? g.stage / g.flood : 0;

/** The stage at a moment on a line of readings. */
function at(seq: Pt[], t: number): number {
  if (!seq.length) return 0;
  if (t <= seq[0].t) return seq[0].v;
  const z = seq[seq.length - 1];
  if (t >= z.t) return z.v;
  let i = 1;
  while (seq[i].t < t) i++;
  const [a, b] = [seq[i - 1], seq[i]];
  return a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t || 1);
}

/** Round steps for the staff: 1, 2, 5, 10 ... so about nine numbers show. */
const stepFor = (span: number) =>
  [0.5, 1, 2, 5, 10, 20, 50, 100].find((k) => span / k <= 9) ?? 200;

/**
 * River & Flood Gauges, second design: the river itself, cut open. Its surface is the real
 * record: the last three days from the left, the official forecast to the right, a boat riding
 * the water where it is now. The staff on the left is in the gauge's own feet, and the bank the
 * town stands on is its flood stage, so how much room is left is something you can see.
 */
export default function RiverCut() {
  const ctx = useScene();
  const worst = String(ctx.opt.pick ?? "nearest") === "worst";
  const pl = usePlace();
  const colors = useColors();
  const tz = useZone(pl);
  const now = useNow(60_000);
  const layers = useRef<Layers>(null);
  const near = useFeed<{ gauges: Near[] }>(
    `/api/rivers/near?lat=${pl.lat}&lon=${pl.lon}`,
    600_000,
  );
  const list = useMemo(
    () => (near.data?.gauges ?? []).filter((g) => g.stage != null),
    [near.data],
  );
  const g = useMemo(
    () =>
      worst
        ? [...list].sort(
            (a, b) => rankOf(b.level) - rankOf(a.level) || share(b) - share(a),
          )[0]
        : list[0],
    [list, worst],
  );
  const hyd = useFeed<Hyd>(g ? `/api/rivers/gauge?id=${g.id}` : null, 900_000);
  const mine = hyd.data;
  const settled = !!near.data || near.failed;
  const ready = settled && (!g || !!mine || hyd.failed) && !!tz;
  useDone(ready);
  useTitle(
    null,
    g && ready ? `${g.river || g.name} at ${g.name}, ${g.state}` : null,
  );

  const m = useMemo(() => {
    if (!g || !ready) return null;
    const pts = (h?: Hydro) =>
      (h ?? []).map((x) => ({ t: Date.parse(x.t), v: x.v }));
    const obsAll = pts(mine?.observed);
    const last = obsAll.at(-1) ?? {
      t: Date.parse(g.observed ?? "") || 0,
      v: g.stage ?? 0,
    };
    const obs = obsAll.filter((x) => x.t >= last.t - 72 * HOUR);
    const fc = pts(mine?.forecast).filter(
      (x) => x.t > last.t && x.t < last.t + 120 * HOUR,
    );
    if (!obs.length) obs.push({ t: last.t - 24 * HOUR, v: last.v }, last);
    const lim = limits(g);
    const crest = fc.length ? fc.reduce((a, b) => (b.v > a.v ? b : a)) : null;
    const all = [...obs, ...fc];
    const low = Math.min(...all.map((x) => x.v));
    const high = Math.max(...all.map((x) => x.v));
    // The next level the river has not reached stays in view above it.
    const above = lim.find((x) => x.v > high)?.v ?? high;
    const top = Math.max(above, high, g.flood ?? 0);
    const room = Math.max(top - Math.min(low, top * 0.2), 2);
    const bank = g.flood ?? lim[0]?.v ?? high + room * 0.3;
    const lo = Math.min(low - room * 0.16, Math.max(0, low - room * 0.3));
    return {
      obs,
      fc,
      now: last,
      crest,
      lim,
      bank,
      lo,
      // Sky over the bank for the town to stand in, however high the river's levels go.
      hi: Math.max(top + room * 0.12, bank + (bank - lo) * 0.36),
      key: `${g.id}|${last.t}|${last.v}|${fc.length}`,
    };
  }, [g, mine, ready]);

  if (!g)
    return settled ? (
      <Empty
        title={near.failed ? "No gauges to show" : "No river gauge near here"}
        text={
          near.failed
            ? "The river gauge service is not answering for this place right now. River gauges cover U.S. places."
            : "The nearest National Weather Service river gauge with a reading is more than 75 miles away."
        }
      />
    ) : null;
  if (!m || !now || !tz) return null;

  const col = (l: Level | string) =>
    pick(
      colors,
      `gauge:${l}`,
      GAUGE_LEVELS.find((x) => x.key === l)?.color ?? "#22c55e",
    );
  const label = (l: Level | string) =>
    GAUGE_LEVELS.find((x) => x.key === l)?.label ?? String(l);
  const unit = mine?.units || g.units || "ft";
  const v = m.now.v;
  const lvl = levelAt(g, v) ?? g.level;
  const c = col(lvl);
  const moved = mine ? change(mine.observed, 6) : null;
  const trend = trendOf(moved);
  const gap = g.flood != null ? v - g.flood : null;
  const rises = m.crest && m.crest.v > v + 0.2 ? m.crest : null;
  const when = (t: number) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      weekday: "short",
      hour: "numeric",
    }).format(t);
  const steps = ladder(mine?.info, v);
  // What has happened at this height, then what the next heights bring.
  const rungs = [
    ...steps.reached.slice(0, 1),
    ...(mine?.info?.impacts ?? []).filter((i) => i.stage > v),
  ].slice(0, 3);
  const record = mine?.info?.records?.[0] ?? null;
  const others = list
    .filter((x) => x.id !== g.id && x.flood != null)
    .slice(0, 5);

  const draw: Parameters<typeof Stage>[0]["draw"] = (h, box) => {
    const L = (layers.current ??= new Layers());
    const { g: q, w, h: H, u, sec } = h;
    const S = box("river");
    if (!S.w) return;
    const staff = 64 * u;
    const bed = S.y + S.h;
    const Y = (val: number) =>
      bed - 26 * u - ((val - m.lo) / (m.hi - m.lo)) * (S.h - 40 * u);
    const bx = S.x + S.w - staff;
    const x0 = S.x;
    const x1 = S.x + S.w - staff - 18 * u;
    const span = m.fc.length ? 1 : 0.86;
    const t0 = m.obs[0].t;
    const t1 = m.fc.at(-1)?.t ?? m.now.t;
    const xOf = (t: number) =>
      x0 + ((t - t0) / (t1 - t0 || 1)) * (x1 - x0) * span;
    const tAt = (x: number) => t0 + ((x - x0) / ((x1 - x0) * span)) * (t1 - t0);
    const seq = [...m.obs, ...m.fc];
    const alt = sunPosition(new Date(now), pl.lat, pl.lon).altitude;
    const mAlt = moonPosition(new Date(now), pl.lat, pl.lon).altitude;
    const night = darkness(alt);
    const bank = clamp(Y(m.bank), S.y + 30 * u, bed - 40 * u);

    // Sky, hills and the town on the bank.
    lay(
      h,
      L.full(h, "back", `${m.key}|${Math.round(alt)}`, (p) => {
        sky(p, { x: 0, y: 0, w, h: bank + 2 }, alt);
        const [, mid, lowC] = skyAt(alt);
        ridge(
          p,
          { x: 0, y: bank - 120 * u, w, h: 120 * u },
          92 * u,
          mix(mix(lowC, mid, 0.5), "#0a1020", 0.45),
          3,
          bank + 2,
        );
        ridge(
          p,
          { x: 0, y: bank - 66 * u, w, h: 66 * u },
          52 * u,
          mix(mix(lowC, mid, 0.6), "#070c18", 0.72),
          9,
          bank + 2,
        );
      }),
    );
    stars(h, { x: 0, y: 0, w, h: bank }, night * 0.95, { n: 260, seed: 9 });
    if (alt > -1)
      sun(
        h,
        x0 + (x1 - x0) * 0.72,
        bank - (bank - S.y) * clamp(0.3 + alt / 80, 0.2, 0.85),
        30 * u,
        {
          color: tvc(colors, "tv:astro:sun"),
        },
      );
    else if (mAlt > 0)
      moonOrb(
        h,
        x0 + (x1 - x0) * 0.78,
        Math.max(
          S.y + 40 * u,
          bank - (bank - S.y) * clamp(0.35 + mAlt / 100, 0.3, 0.85),
        ),
        30 * u,
        now,
        tvc(colors, "tv:astro:moon"),
      );
    if (alt > -10) {
      const b: Win = { x: 0, y: 0, w: 300 * u, h: 124 * u };
      const pic = L.part(h, "cloud", String(Math.round(alt)), b, (p) =>
        cumulus(p, b.w, b.h, 5, cloudTone(alt)),
      );
      q.globalAlpha = 0.8;
      lay(h, pic, {
        ...b,
        x: ((x0 + sec * 5 * u) % (w + b.w)) - b.w * 0.2,
        y: S.y + (bank - S.y) * 0.16,
      });
      q.globalAlpha = 1;
    }
    lay(
      h,
      L.full(h, "bank", `${m.key}|${Math.round(alt)}`, (p) => {
        const dark = mix("#0b1322", skyAt(alt)[2], 0.14 * (1 - night));
        town(p, 0, w, bank + 2 * u, Math.min(42 * u, (bank - S.y) * 0.3), 17, {
          color: () => dark,
          lit: () => clamp(night * 1.2),
          dense: 0.5,
        });
        // The bank, cut open: grass, soil, clay and stone down to the bed.
        const e = p.createLinearGradient(0, bank, 0, bed);
        const day = 1 - night * 0.34;
        e.addColorStop(0, mix("#05070c", "#4a5a34", day));
        e.addColorStop(0.035, mix("#05070c", "#5b4a34", day));
        e.addColorStop(0.4, mix("#05070c", "#43342a", day));
        e.addColorStop(1, mix("#04060a", "#1d1a1e", day));
        p.fillStyle = e;
        p.fillRect(0, bank, w, H - bank);
        const r = rng(23);
        for (let i = 0; i < 90; i++) {
          const y = bank + (bed - bank) * (0.05 + 0.95 * r());
          const x = r() * w;
          p.fillStyle =
            r() > 0.5 ? "rgba(255,240,215,0.05)" : "rgba(0,0,0,0.16)";
          p.beginPath();
          p.ellipse(
            x,
            y,
            (6 + 34 * r()) * u,
            (2 + 7 * r()) * u,
            (r() - 0.5) * 0.3,
            0,
            7,
          );
          p.fill();
        }
        for (let i = 0; i < 4; i++) {
          const y = bank + (bed - bank) * (0.18 + i * 0.21);
          p.strokeStyle = "rgba(0,0,0,0.2)";
          p.lineWidth = 2 * u;
          p.beginPath();
          for (let x = 0; x <= w; x += 24 * u)
            p[x ? "lineTo" : "moveTo"](
              x,
              y + Math.sin(x * 0.004 + i * 2) * 9 * u,
            );
          p.stroke();
        }
        // Grass along its lip.
        for (let x = 0; x < w; x += 5 * u) {
          p.strokeStyle = mix(
            "#0a120c",
            mix("#4f6b34", "#86a04c", r()),
            day * 0.8,
          );
          p.lineWidth = 1.7 * u;
          p.beginPath();
          p.moveTo(x, bank + 5 * u);
          p.lineTo(x + (r() - 0.5) * 9 * u, bank - (4 + 9 * r()) * u);
          p.stroke();
        }
        // The bed.
        p.fillStyle = "#0a0d14";
        p.fillRect(0, bed, w, H - bed);
        for (let i = 0; i < 60; i++) {
          p.fillStyle = mix("#141a26", "#2a3140", r());
          p.beginPath();
          p.ellipse(
            r() * w,
            bed - 2 * u,
            (9 + 26 * r()) * u,
            (5 + 13 * r()) * u,
            0,
            Math.PI,
            0,
          );
          p.fill();
        }
        const f = p.createLinearGradient(0, bed, 0, bed + 70 * u);
        f.addColorStop(0, "rgba(4,6,13,0)");
        f.addColorStop(1, "rgba(4,6,13,1)");
        p.fillStyle = f;
        p.fillRect(0, bed, w, H - bed);
      }),
    );

    // The river's surface: the record, with a little weather on it.
    const wave = (x: number, k = 1) =>
      (Math.sin(x / (52 * u) + sec * 1.5) * 2.6 +
        Math.sin(x / (23 * u) - sec * 2.1) * 1.3) *
      u *
      k;
    const level = (x: number) => Y(at(seq, tAt(x)));
    const surf = (x: number) => level(x) + wave(x);
    const water = (from: number, to: number, off = 0) => {
      q.beginPath();
      q.moveTo(from, bed + 8 * u);
      for (let x = from; x < to; x += 7 * u) q.lineTo(x, surf(x) + off);
      q.lineTo(to, surf(to) + off);
      q.lineTo(to, bed + 8 * u);
      q.closePath();
    };
    const xNow = xOf(m.now.t);
    const yMin = Math.min(level(xNow), ...seq.map((p) => Y(p.v)));
    const body = (a: number) => {
      const gr = q.createLinearGradient(0, yMin, 0, bed);
      const hue = mix("#1f7fc4", c, rankOf(lvl) >= 1 ? 0.28 : 0.08);
      gr.addColorStop(0, alpha(mix(hue, "#7fd4ff", 0.42), 0.92 * a));
      gr.addColorStop(0.3, alpha(mix(hue, "#0b3a78", 0.35), 0.94 * a));
      gr.addColorStop(1, alpha("#06142e", 0.97 * a));
      return gr;
    };
    q.save();
    q.fillStyle = body(1);
    water(-10, xNow);
    q.fill();
    if (m.fc.length) {
      q.fillStyle = body(0.58);
      water(xNow, w + 10);
      q.fill();
    } else {
      q.fillStyle = body(0.9);
      water(xNow, w + 10);
      q.fill();
    }
    // Light in the water: slanting shafts, a bright skin under the surface, fish and bubbles.
    water(-10, w + 10);
    q.clip();
    q.globalCompositeOperation = "lighter";
    for (let i = 0; i < 7; i++) {
      const x = ((i * 0.173 + 0.03 * Math.sin(sec * 0.22 + i)) % 1) * w;
      const ww = (44 + 40 * Math.sin(i * 3.1)) * u;
      const gr = q.createLinearGradient(0, yMin, 0, bed);
      const a =
        (0.1 + 0.05 * Math.sin(sec * 0.8 + i * 1.9)) * (1 - night * 0.45);
      gr.addColorStop(0, alpha("#bfeaff", a));
      gr.addColorStop(1, alpha("#bfeaff", 0));
      q.fillStyle = gr;
      q.beginPath();
      q.moveTo(x, yMin - 10 * u);
      q.lineTo(x + ww, yMin - 10 * u);
      q.lineTo(x + ww - 130 * u, bed);
      q.lineTo(x - 210 * u, bed);
      q.fill();
    }
    q.globalCompositeOperation = "source-over";
    const r = rng(31);
    for (let i = 0; i < 6; i++) {
      const dir = r() > 0.5 ? 1 : -1;
      const sp = (16 + 26 * r()) * u;
      const size = (15 + 17 * r()) * u;
      const run = w + 200 * u;
      const px = ((((r() * run + dir * sec * sp) % run) + run) % run) - 100 * u;
      const deep = 0.3 + 0.58 * r();
      const top = level(px);
      if (bed - top < 70 * u) continue;
      fish(
        h,
        px,
        top + (bed - top) * deep + Math.sin(sec + i) * 5 * u,
        size,
        dir,
        sec + i,
        0.42,
      );
    }
    q.fillStyle = "rgba(210,240,255,0.5)";
    for (let i = 0; i < 26; i++) {
      const px = r() * w;
      const top = level(px);
      const k = (r() + sec * (0.05 + 0.06 * r())) % 1;
      q.globalAlpha = 0.5 * (1 - k);
      q.beginPath();
      q.arc(
        px + Math.sin(sec + i) * 5 * u,
        bed - (bed - top) * k,
        (1.2 + 2.4 * r()) * u,
        0,
        7,
      );
      q.fill();
    }
    q.restore();
    // The surface line: bright where it has been, dashed where it is forecast to go.
    const skin = (from: number, to: number, dash: boolean) => {
      q.save();
      if (dash) q.setLineDash([12 * u, 9 * u]);
      q.lineJoin = "round";
      q.beginPath();
      for (let x = from; x <= to; x += 6 * u)
        q[x === from ? "moveTo" : "lineTo"](x, surf(x));
      q.lineWidth = 11 * u;
      q.strokeStyle = alpha(c, dash ? 0 : 0.3);
      q.stroke();
      q.lineWidth = 3.4 * u;
      q.strokeStyle = dash ? "rgba(255,255,255,0.85)" : mix(c, "#ffffff", 0.55);
      q.stroke();
      q.restore();
    };
    skin(-10, xNow, false);
    if (m.fc.length) skin(xNow, x1, true);

    // The gauge's own levels, as light across the scene.
    let taken: number[] = [];
    [...m.lim].reverse().forEach((k) => {
      const y = Y(k.v);
      if (y < S.y - 4 * u || y > bed) return;
      const cc = col(k.k);
      const gr = q.createLinearGradient(x0, 0, x1, 0);
      gr.addColorStop(0, alpha(cc, 0.2));
      gr.addColorStop(1, alpha(cc, 0.95));
      glow(q, x1 - 80 * u, y, 260 * u, cc, 0.2, 0.12);
      q.fillStyle = gr;
      q.fillRect(x0, y - 1.3 * u, bx - x0, 2.6 * u);
      if (taken.some((z) => Math.abs(z - y) < 27 * u)) return;
      taken = [...taken, y];
      tag(
        h,
        `${label(k.k).toUpperCase()} ${ft(k.v)} ${unit.toUpperCase()}`,
        x1,
        y - 8 * u,
        {
          size: 18,
          align: "right",
          color: mix(cc, "#ffffff", 0.25),
        },
      );
    });

    // The staff: the gauge's feet, painted on a board that stands in the river.
    const board = L.full(h, "staff", m.key, (p) => {
      const k = stepFor(m.hi - m.lo);
      p.fillStyle = "#f2f0e6";
      p.beginPath();
      p.roundRect(bx, S.y, staff, bed - S.y, 6 * u);
      p.fill();
      const sh = p.createLinearGradient(bx, 0, bx + staff, 0);
      sh.addColorStop(0, "rgba(0,0,0,0.26)");
      sh.addColorStop(0.22, "rgba(0,0,0,0)");
      sh.addColorStop(1, "rgba(0,0,0,0.3)");
      p.fillStyle = sh;
      p.fill();
      p.textAlign = "right";
      p.textBaseline = "middle";
      p.font = `900 ${23 * u}px ${h.font.display}`;
      for (let j = Math.ceil(m.lo / (k / 5)); (j * k) / 5 <= m.hi; j++) {
        const val = (j * k) / 5;
        const y = Y(val);
        if (y < S.y + 4 * u || y > bed - 4 * u) continue;
        const big = j % 5 === 0;
        p.fillStyle = "#14181f";
        p.fillRect(
          bx,
          y - (big ? 2.6 : 1.3) * u,
          (big ? 22 : 13) * u,
          (big ? 5.2 : 2.6) * u,
        );
        if (big && y > S.y + 15 * u && y < bed - 14 * u)
          p.fillText(ft(val), bx + staff - 7 * u, y + 1 * u);
      }
    });
    const wy = level(bx + staff / 2);
    q.save();
    q.beginPath();
    q.rect(0, 0, w, wy + wave(bx));
    q.clip();
    q.drawImage(board, 0, 0, w, H);
    q.restore();
    q.save();
    q.beginPath();
    q.rect(0, wy + wave(bx), w, H);
    q.clip();
    q.globalAlpha = 0.44;
    q.drawImage(board, 0, 0, w, H);
    q.restore();
    const beat = 0.72 + 0.28 * Math.sin(sec * 2.4);
    glow(q, bx, wy, 60 * u, c, 0.8 * beat, 0.4);
    q.fillStyle = c;
    q.beginPath();
    q.moveTo(bx + 4 * u, wy);
    q.lineTo(bx - 15 * u, wy - 11 * u);
    q.lineTo(bx - 15 * u, wy + 11 * u);
    q.fill();

    // How much bank is left at this moment.
    if (gap != null && Math.abs(level(xNow) - bank) > 74 * u) {
      const y0 = level(xNow) - 78 * u;
      if (gap < 0 && y0 > bank + 26 * u) {
        q.save();
        q.setLineDash([3 * u, 8 * u]);
        q.lineWidth = 2.6 * u;
        q.strokeStyle = "rgba(255,255,255,0.75)";
        q.beginPath();
        q.moveTo(xNow, y0 - 24 * u);
        q.lineTo(xNow, bank + 6 * u);
        q.stroke();
        q.restore();
        q.fillStyle = "#fff";
        q.beginPath();
        q.moveTo(xNow, bank + 4 * u);
        q.lineTo(xNow - 9 * u, bank + 20 * u);
        q.lineTo(xNow + 9 * u, bank + 20 * u);
        q.fill();
        pill(
          h,
          `${ft(-gap)} ${unit} to flood`,
          xNow,
          (bank + y0) / 2,
          "#ffffff",
          {
            size: 23,
            keep: { ...S, x: x0, w: x1 - x0 },
          },
        );
      }
    }
    // The crest to come.
    if (rises) {
      const cx = clamp(xOf(rises.t), x0 + 40 * u, x1 - 20 * u);
      const cy = surf(cx);
      const cc = col(levelAt(g, rises.v) ?? "normal");
      buoy(h, cx, cy, cc, sec);
      pill(
        h,
        `Crest ${ft(rises.v)} ${unit}, ${when(rises.t)}`,
        cx,
        cy - 96 * u,
        cc,
        {
          size: 22,
          keep: { ...S, x: x0, w: x1 - x0 },
        },
      );
    }
    // The boat, riding the river where it is now.
    const slope = Math.atan2(
      wave(xNow + 30 * u, 2) - wave(xNow - 30 * u, 2),
      60 * u,
    );
    boat(h, xNow, surf(xNow), slope, c, night);
    // Its reading under the hull, or beside the cabin where the water is too shallow for that.
    const shallow = bed - surf(xNow) < 118 * u;
    pill(
      h,
      `Now ${ft(v)} ${unit}`,
      xNow + (shallow ? 86 * u : 0),
      surf(xNow) + (shallow ? -36 : 50) * u,
      mix(c, "#ffffff", 0.4),
      {
        size: 25,
        align: shallow ? "left" : "center",
        keep: { ...S, x: x0, w: x1 - x0 },
      },
    );

    // The days along the bed.
    const seen = new Set<string>();
    for (let t = t0 + HOUR; t < t1; t += HOUR) {
      const k = new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        weekday: "short",
      }).format(t);
      if (seen.has(k)) continue;
      const first = !seen.size;
      seen.add(k);
      const x = xOf(t);
      if (first && x < x0 + 10 * u) {
        tag(h, k.toUpperCase(), x0, bed - 13 * u, { size: 19, a: 0.92 });
        continue;
      }
      if (x > x1 - 56 * u) break;
      q.fillStyle = "rgba(255,255,255,0.4)";
      q.fillRect(x, bed - 32 * u, 1.6 * u, 24 * u);
      tag(h, k.toUpperCase(), x + 8 * u, bed - 13 * u, {
        size: 19,
        a: 0.92,
      });
    }
    if (m.fc.length && x1 - xNow > 210 * u)
      tag(h, "FORECAST", x1, bed - 46 * u, {
        size: 17,
        align: "right",
        a: 0.85,
      });
  };

  const facts = [
    {
      Icon: Activity,
      k: "Last 6 hours",
      v:
        moved == null
          ? "No reading"
          : trend === "steady"
            ? "Steady"
            : `${moved > 0 ? "+" : "−"}${ft(Math.abs(moved))} ${unit}`,
      sub:
        trend === "steady"
          ? "Holding its level"
          : trend
            ? trend === "rising"
              ? "On the rise"
              : "Falling back"
            : "Too few readings",
      c: trend === "rising" ? col("action") : col("normal"),
    },
    {
      Icon: Waves,
      k: "Forecast crest",
      v: m.crest ? `${ft(m.crest.v)} ${unit}` : "None issued",
      sub: m.crest
        ? rises
          ? when(m.crest.t)
          : "No rise ahead"
        : "Forecast on demand",
      c: m.crest ? col(levelAt(g, m.crest.v) ?? "normal") : col("normal"),
    },
    {
      Icon: Flag,
      k: "Flood stage",
      v: g.flood != null ? `${ft(g.flood)} ${unit}` : "Not set",
      sub:
        gap == null
          ? "No official level"
          : gap >= 0
            ? `Over by ${ft(gap)} ${unit}`
            : `${ft(-gap)} ${unit} to go`,
      c: col("minor"),
    },
    {
      Icon: Trophy,
      k: "Record crest",
      v: record ? `${ft(record.stage)} ${unit}` : "Not listed",
      sub: record
        ? new Date(record.date).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
            timeZone: "UTC",
          })
        : "No crests kept here",
      c: col("major"),
    },
  ];

  return (
    <Stage draw={draw} className={d.root}>
      <div className={d.hero} style={tone(c)}>
        <span className={s.big}>
          {ft(v)}
          <i>{unit}</i>
        </span>
        <div className={d.pills}>
          <span className={s.pill} style={tone(c)}>
            {lvl === "normal" ? "Below flood" : label(lvl)}
          </span>
          {trend && (
            <span
              className={s.pill}
              style={tone(trend === "rising" ? col("action") : col("normal"))}
            >
              {trend === "steady"
                ? "Steady"
                : trend === "rising"
                  ? "Rising"
                  : "Falling"}
            </span>
          )}
        </div>
        <p className={s.note}>
          {rises
            ? `Forecast to crest at ${ft(rises.v)} ${unit} ${when(rises.t)}.`
            : m.fc.length
              ? "The official forecast has no higher crest."
              : "No forecast is issued for this gauge right now."}{" "}
          Read {clockIn(m.now.t, tz)}.
        </p>
      </div>
      <Box name="river" className={d.river} />
      <div className={`${s.cells} ${d.facts}`}>
        {facts.map((f, i) => (
          <div
            key={f.k}
            className={`${s.glass} ${s.cell}`}
            style={tone(f.c, { animationDelay: `${0.2 + i * 0.08}s` })}
          >
            <small>
              <f.Icon aria-hidden /> {f.k}
            </small>
            <b>{f.v}</b>
            <em>{f.sub}</em>
          </div>
        ))}
      </div>
      {(others.length > 1 || rungs.length > 0) && (
        <div className={d.more}>
          {rungs.length > 0 && (
            <div
              className={`${s.glass} ${d.impact}`}
              style={tone(col(levelAt(g, rungs[0].stage) ?? "action"))}
            >
              <div className={s.head}>What each height means here</div>
              {rungs.map((k) => (
                <p
                  key={k.stage}
                  style={tone(col(levelAt(g, k.stage) ?? "action"))}
                >
                  <b>
                    {ft(k.stage)} {unit}
                  </b>
                  <span>{k.text}</span>
                </p>
              ))}
            </div>
          )}
          {others.length > 1 && (
            <div className={`${s.glass} ${d.near}`} style={tone(col("normal"))}>
              <div className={s.head}>
                Nearby <small>How full, to flood stage</small>
              </div>
              <div className={d.tubes}>
                {others.map((o) => (
                  <div key={o.id} style={tone(col(o.level))}>
                    <span className={d.tube}>
                      <i
                        style={{ height: `${clamp(share(o), 0.04, 1) * 100}%` }}
                      />
                      <b>{Math.max(0, Math.round(share(o) * 100))}%</b>
                    </span>
                    <small>{o.river.replace(/\s*\(.*\)$/, "") || o.name}</small>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Stage>
  );
}

function fish(
  h: HudCtx,
  x: number,
  y: number,
  s: number,
  dir: number,
  t: number,
  a: number,
) {
  const { g } = h;
  const wag = Math.sin(t * 5) * 0.28;
  g.save();
  g.translate(x, y);
  g.scale(dir, 1);
  g.globalAlpha = a;
  g.fillStyle = "#04122a";
  g.beginPath();
  g.ellipse(0, 0, s, s * 0.36, 0, 0, 7);
  g.fill();
  g.beginPath();
  g.moveTo(-s * 0.8, 0);
  g.lineTo(-s * 1.55, -s * (0.42 + wag));
  g.lineTo(-s * 1.3, 0);
  g.lineTo(-s * 1.55, s * (0.42 - wag));
  g.fill();
  g.beginPath();
  g.moveTo(-s * 0.2, -s * 0.3);
  g.lineTo(s * 0.12, -s * 0.62);
  g.lineTo(s * 0.32, -s * 0.28);
  g.fill();
  g.restore();
}

function buoy(h: HudCtx, x: number, y: number, c: string, t: number) {
  const { g, u } = h;
  g.save();
  g.translate(x, y);
  g.rotate(Math.sin(t * 1.4) * 0.09);
  g.strokeStyle = "#e8ecf5";
  g.lineWidth = 3 * u;
  g.beginPath();
  g.moveTo(0, -10 * u);
  g.lineTo(0, -66 * u);
  g.stroke();
  const f = Math.sin(t * 4) * 4 * u;
  g.fillStyle = c;
  g.beginPath();
  g.moveTo(0, -66 * u);
  g.quadraticCurveTo(20 * u, -62 * u + f, 36 * u, -56 * u);
  g.quadraticCurveTo(20 * u, -46 * u + f, 0, -44 * u);
  g.fill();
  g.beginPath();
  g.moveTo(-15 * u, 6 * u);
  g.lineTo(-9 * u, -20 * u);
  g.lineTo(9 * u, -20 * u);
  g.lineTo(15 * u, 6 * u);
  g.closePath();
  g.fillStyle = "#ff6a2b";
  g.fill();
  g.fillStyle = "#ffffff";
  g.fillRect(-12.4 * u, -8 * u, 24.8 * u, 6 * u);
  g.restore();
}

function boat(
  h: HudCtx,
  x: number,
  y: number,
  tilt: number,
  c: string,
  night: number,
) {
  const { g, u } = h;
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  const k = 1.25 * u;
  // Hull
  g.beginPath();
  g.moveTo(-52 * k, -13 * k);
  g.quadraticCurveTo(-46 * k, 12 * k, -30 * k, 12 * k);
  g.lineTo(32 * k, 12 * k);
  g.quadraticCurveTo(50 * k, 6 * k, 62 * k, -20 * k);
  g.lineTo(30 * k, -13 * k);
  g.closePath();
  const hull = g.createLinearGradient(0, -18 * k, 0, 12 * k);
  hull.addColorStop(0, "#f7f4ea");
  hull.addColorStop(0.46, "#e6e1d2");
  hull.addColorStop(0.5, "#b3322e");
  hull.addColorStop(1, "#7a1f22");
  g.fillStyle = hull;
  g.fill();
  // Cabin, window, mast
  g.fillStyle = "#e9e6dc";
  g.fillRect(-24 * k, -37 * k, 32 * k, 25 * k);
  g.fillStyle = "#2c3a55";
  g.fillRect(-29 * k, -41 * k, 43 * k, 5.4 * k);
  g.fillStyle = mix("#8fd0ff", "#ffcf7a", night);
  g.fillRect(-19 * k, -32 * k, 9.5 * k, 9.5 * k);
  g.fillRect(-5 * k, -32 * k, 9.5 * k, 9.5 * k);
  g.strokeStyle = "#cfd4de";
  g.lineWidth = 2 * k;
  g.beginPath();
  g.moveTo(-8 * k, -41 * k);
  g.lineTo(-8 * k, -64 * k);
  g.stroke();
  g.globalCompositeOperation = "lighter";
  glow(g, -8 * k, -64 * k, 30 * k, c, 0.95);
  if (night > 0.3) glow(g, 2 * k, -27 * k, 40 * k, "#ffc46b", 0.5 * night);
  g.restore();
}
