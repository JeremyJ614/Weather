"use client";

import { useEffect, useMemo } from "react";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import {
  Hud,
  addDays,
  alpha,
  drawTimeChip,
  localDate,
  rr,
  stamp,
  zonedMidnight,
  type HudCtx,
} from "./video/clip";
import {
  countUp,
  drawLand,
  fitFrame,
  into,
  onFrame,
  ping,
  plate,
  span,
  stage,
  stageBox,
  stat,
  tag,
  useLand,
  type Box,
} from "./video/kit";

/**
 * Yesterday in 15 Seconds (Jay's Social Corner, upgrade list Z2 03): every storm report the
 * National Weather Service logged for the day, in order, popping onto the lower 48 as the
 * hours run by. A clock, a count for each kind and a bar for every hour build up beside the
 * map, and the last seconds name the day's biggest hail, strongest gust and tornado count.
 * Times are Central.
 */
export const YESTERDAY_CLIP = 15;
const INTRO = 0.9;
const RUN = 11.4;
const TZ = "America/Chicago";

type Rep = {
  kind: string;
  type: string;
  mag: number | null;
  unit: string;
  st: string;
  lat: number;
  lon: number;
  valid: string;
};
type Feed = { reports: Rep[] };
type Pt = Rep & { ms: number; k: string };

const KINDS = ["tornado", "hail", "wind", "flood", "snow", "other"] as const;
const WORD: Record<string, string> = {
  tornado: "TORNADO",
  hail: "HAIL",
  wind: "WIND",
  flood: "FLOOD",
  snow: "SNOW / ICE",
  other: "OTHER",
};

function window(opt: string) {
  const today = localDate(Date.now(), TZ);
  const day = opt === "today" ? today : addDays(today, -1);
  const t0 = zonedMidnight(day, TZ) ?? Date.now() - 24 * 3_600_000;
  const end = zonedMidnight(addDays(day, 1), TZ) ?? t0 + 24 * 3_600_000;
  return { day, t0, t1: Math.min(end, Date.now()) };
}

export default function YesterdayClip() {
  const ctx = useScene();
  const colors = useColors();
  const which = String(ctx.opt.day ?? "yesterday");
  const win = useMemo(() => window(which), [which]);
  const { land, failed: noLand } = useLand();
  const { data, failed } = useFeed<Feed>(
    `/api/reports?from=${new Date(win.t0).toISOString()}&to=${new Date(win.t1).toISOString()}`,
    600_000,
  );
  const pts = useMemo<Pt[]>(
    () =>
      (data?.reports ?? [])
        .map((r) => ({
          ...r,
          ms: Date.parse(r.valid),
          k: (KINDS as readonly string[]).includes(r.kind) ? r.kind : "other",
        }))
        .filter(
          (r) =>
            Number.isFinite(r.ms) &&
            r.ms >= win.t0 &&
            r.ms <= win.t1 &&
            Number.isFinite(r.lat) &&
            Number.isFinite(r.lon) &&
            r.lat > 23 &&
            r.lat < 50 &&
            r.lon > -126 &&
            r.lon < -66,
        )
        .sort((a, b) => a.ms - b.ms),
    [data, win],
  );
  const facts = useMemo(() => {
    const max = (k: string, test: (r: Pt) => boolean) =>
      pts
        .filter((r) => r.k === k && test(r) && r.mag != null)
        .reduce<Pt | null>((a, r) => (!a || r.mag! > a.mag! ? r : a), null);
    return {
      tornadoes: pts.filter((r) => r.k === "tornado").length,
      hail: max("hail", (r) => /hail/i.test(r.type)),
      gust: max("wind", () => true),
      snow: max("snow", (r) => /snow/i.test(r.type)),
      floods: pts.filter((r) => r.k === "flood").length,
    };
  }, [pts]);
  const hours = useMemo(() => {
    const n = Math.max(1, Math.round((win.t1 - win.t0) / 3_600_000));
    const bars = Array.from({ length: n }, () =>
      Object.fromEntries(KINDS.map((k) => [k, 0])),
    ) as Record<string, number>[];
    for (const r of pts) {
      const i = Math.min(
        n - 1,
        Math.floor(((r.ms - win.t0) / (win.t1 - win.t0)) * n),
      );
      bars[i][r.k] += 1;
    }
    return bars;
  }, [pts, win]);
  const ready = !!land && !!data;
  useDone(ready || failed || noLand);

  useEffect(() => {
    if (!data) return;
    const st = stamp(win.t0 + 3 * 3_600_000, TZ);
    ctx.title({
      kick: "Storm reports",
      title: which === "today" ? "Today|so Far" : "Yesterday|in 15 Seconds",
      sub: `${st.day} ${st.date} · ${pts.length.toLocaleString("en-US")} reports · Central time`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, pts.length, which]);

  if (!land || !data)
    return failed || noLand ? (
      <Empty
        title="Storm reports are unavailable"
        text="The report feed could not be read just now."
      />
    ) : null;
  if (pts.length === 0)
    return (
      <Empty
        title="A quiet day"
        text="No storm reports were logged for that day."
      />
    );

  const col = (k: string) => tvc(colors, `tv:vr:${k}`);
  const accent = tvc(colors, "tv:vid:edge");
  const panel = tvc(colors, "tv:vid:panel");
  const total = tvc(colors, "tv:vid:total");

  const draw = (h: HudCtx) => {
    const { g, u, sec } = h;
    const s = stageBox(h);
    // The layout, centered in the stage: the map and, below or beside it, the clock, the counts
    // and the hourly bars.
    const rowsH = 190 * u;
    const gap = 30 * u;
    let mapBox: Box;
    let chipBox: Box;
    let countBox: Box;
    let histBox: Box;
    if (h.portrait) {
      const mh = Math.min(s.w / 1.6, s.h * 0.46);
      const histH = Math.min(s.h * 0.26, 380 * u);
      const total = mh + gap + rowsH + gap + histH + 30 * u;
      const top = s.y + Math.max(0, (s.h - total) / 2);
      mapBox = { x: s.x + (s.w - mh * 1.6) / 2, y: top, w: mh * 1.6, h: mh };
      const cw = Math.min(430 * u, s.w * 0.45);
      chipBox = { x: s.x, y: top + mh + gap, w: cw, h: 142 * u };
      countBox = {
        x: s.x + cw + 34 * u,
        y: chipBox.y - 6 * u,
        w: s.w - cw - 34 * u,
        h: rowsH,
      };
      histBox = { x: s.x, y: top + mh + gap + rowsH + gap, w: s.w, h: histH };
    } else {
      const mw = Math.min(s.w * 0.6, s.h * 1.6);
      const mh = mw / 1.6;
      mapBox = { x: s.x, y: s.y + (s.h - mh) / 2, w: mw, h: mh };
      const x0 = mapBox.x + mw + 44 * u;
      const sw = s.x + s.w - x0;
      const histH = Math.min(250 * u, s.h - 142 * u - rowsH - 2 * gap - 30 * u);
      const total = 142 * u + gap + rowsH + gap + histH + 30 * u;
      const top = s.y + Math.max(0, (s.h - total) / 2);
      chipBox = { x: x0, y: top, w: Math.min(sw, 460 * u), h: 142 * u };
      countBox = { x: x0, y: top + 142 * u + gap, w: sw, h: rowsH };
      histBox = {
        x: x0,
        y: top + 142 * u + gap + rowsH + gap,
        w: sw,
        h: histH,
      };
    }
    const f = fitFrame(mapBox, land.box);
    const k = span(sec, INTRO, RUN);
    const headMs = win.t0 + k * (win.t1 - win.t0);
    const sOf = (ms: number) =>
      INTRO + (RUN * (ms - win.t0)) / (win.t1 - win.t0);
    const intro = into(sec, 0, INTRO);

    stage(h, accent);
    g.save();
    g.globalAlpha = intro;
    drawLand(h, f, land, {
      fill: "rgba(120,150,200,0.09)",
      line: "rgba(190,215,255,0.34)",
      glow: alpha(accent, 0.16),
    });
    g.restore();

    // Every report that has happened so far, newest on top.
    const counts: Record<string, number> = {};
    for (const r of pts) {
      if (r.ms > headMs) break;
      counts[r.k] = (counts[r.k] ?? 0) + 1;
      const [x, y] = onFrame(f, r.lon, r.lat);
      const big = r.k === "tornado";
      ping(h, x, y, sec - sOf(r.ms), col(r.k), {
        r: big ? 7.5 : 4.2,
        ring: big ? 1.5 : 0.9,
        keep: big ? 0.95 : 0.6,
      });
    }

    // The clock.
    drawTimeChip(h, {
      x: chipBox.x,
      y: chipBox.y,
      w: chipBox.w / u,
      stamp: stamp(headMs, TZ),
      p: k,
      ticks: [
        { p: 0.25, label: "6A" },
        { p: 0.5, label: "12P" },
        { p: 0.75, label: "6P" },
      ],
      accent,
      panel,
      tag: "REPORTS",
    });

    // Counts: one row for every kind that appears on the day.
    const kinds = KINDS.filter((q) => pts.some((r) => r.k === q));
    const cx0 = countBox.x;
    const cy0 = countBox.y;
    const cw = countBox.w;
    const rowH = Math.min(46 * u, rowsH / Math.max(1, kinds.length));
    kinds.forEach((q, i) => {
      const y = cy0 + i * rowH;
      const n = counts[q] ?? 0;
      const all = pts.filter((r) => r.k === q).length;
      g.save();
      g.globalAlpha = intro;
      g.beginPath();
      g.arc(cx0 + 10 * u, y + rowH / 2, 7 * u, 0, Math.PI * 2);
      g.fillStyle = col(q);
      g.shadowColor = col(q);
      g.shadowBlur = 12 * u;
      g.fill();
      g.shadowBlur = 0;
      tag(h, WORD[q], cx0 + 30 * u, y + rowH / 2 + 6 * u, {
        size: Math.min(17, (rowH / u) * 0.42),
      });
      // A thin bar of how far through its own total this kind is.
      const bx = cx0 + cw * 0.46;
      const bw = cw * 0.54 - 84 * u;
      rr(g, bx, y + rowH / 2 - 3 * u, bw, 6 * u, 3 * u);
      g.fillStyle = alpha(h.ink, 0.14);
      g.fill();
      rr(
        g,
        bx,
        y + rowH / 2 - 3 * u,
        Math.max(6 * u, (bw * n) / all),
        6 * u,
        3 * u,
      );
      g.fillStyle = col(q);
      g.fill();
      g.textAlign = "right";
      g.textBaseline = "alphabetic";
      g.font = `800 ${Math.min(34, (rowH / u) * 0.74) * u}px ${h.font.display}`;
      g.fillStyle = h.ink;
      g.fillText(String(n), cx0 + cw, y + rowH / 2 + 11 * u);
      g.restore();
    });

    // Hourly bars, stacked by kind, filling as the day runs.
    const hb: Box = histBox;
    const peak = Math.max(
      1,
      ...hours.map((b) => KINDS.reduce((a, q) => a + b[q], 0)),
    );
    const bw = hb.w / hours.length;
    const fin = into(sec, INTRO + RUN + 0.15, 0.8);
    g.save();
    g.globalAlpha = intro * (1 - 0.96 * fin);
    hours.forEach((b, i) => {
      const hourEnd = win.t0 + ((i + 1) / hours.length) * (win.t1 - win.t0);
      const hourStart = win.t0 + (i / hours.length) * (win.t1 - win.t0);
      const fill = Math.min(
        1,
        Math.max(0, (headMs - hourStart) / (hourEnd - hourStart)),
      );
      let y = hb.y + hb.h;
      for (const q of [
        "other",
        "snow",
        "flood",
        "wind",
        "hail",
        "tornado",
      ] as const) {
        const hh = ((b[q] * fill) / peak) * hb.h;
        if (hh <= 0) continue;
        g.fillStyle = alpha(col(q), 0.92);
        g.fillRect(hb.x + i * bw + bw * 0.12, y - hh, bw * 0.76, hh);
        y -= hh;
      }
    });
    g.fillStyle = alpha(h.ink, 0.3);
    g.fillRect(hb.x, hb.y + hb.h, hb.w, 2 * u);
    tag(h, "REPORTS EACH HOUR", hb.x, hb.y + hb.h + 28 * u, {
      size: 13,
      a: 0.55,
    });
    g.restore();

    // The last seconds: the day's biggest, laid over the hourly bars.
    if (fin > 0) {
      const rows: [string, string, string][] = [];
      if (facts.tornadoes > 0)
        rows.push([String(facts.tornadoes), "TORNADO REPORTS", col("tornado")]);
      if (facts.hail?.mag != null)
        rows.push([
          `${facts.hail.mag}"`,
          `LARGEST HAIL · ${facts.hail.st}`,
          col("hail"),
        ]);
      if (facts.gust?.mag != null)
        rows.push([
          `${Math.round(facts.gust.mag)}`,
          `STRONGEST GUST MPH · ${facts.gust.st}`,
          col("wind"),
        ]);
      if (rows.length < 3 && facts.snow?.mag != null)
        rows.push([
          `${facts.snow.mag}"`,
          `MOST SNOW · ${facts.snow.st}`,
          col("snow"),
        ]);
      if (rows.length < 3 && facts.floods > 0)
        rows.push([String(facts.floods), "FLOOD REPORTS", col("flood")]);
      if (rows.length === 0)
        rows.push([String(pts.length), "STORM REPORTS", total]);
      const shown = rows.slice(0, 3);
      const px = hb.x;
      const ph = h.portrait ? Math.min(hb.h, 250 * u) : hb.h;
      const py = hb.y + (hb.h - ph) / 2 + (1 - fin) * 24 * u;
      g.save();
      g.globalAlpha = fin;
      plate(h, px, py, hb.w, ph, { panel, edge: total, a: 0.93, glow: true });
      shown.forEach(([v, label, c], i) => {
        const num = /^\d+$/.test(v)
          ? String(countUp(+v, sec, INTRO + RUN + 0.3, 0.9))
          : v;
        if (h.portrait) {
          const cx = px + (hb.w / shown.length) * (i + 0.5);
          stat(h, cx, py + ph * 0.56, num, label, c, 74);
        } else {
          const rh = ph / shown.length;
          const cy = py + rh * (i + 0.5);
          g.save();
          g.textAlign = "left";
          g.textBaseline = "middle";
          g.font = `800 ${Math.min(58, (rh / u) * 0.62) * u}px ${h.font.display}`;
          g.fillStyle = c;
          g.shadowColor = c;
          g.shadowBlur = 18 * u;
          g.fillText(num, px + 26 * u, cy);
          g.shadowBlur = 0;
          g.restore();
          tag(h, label, px + hb.w - 22 * u, cy + 5 * u, {
            size: 13,
            align: "right",
            a: 0.78,
          });
        }
      });
      g.restore();
    }
  };

  return <Hud draw={draw} />;
}
