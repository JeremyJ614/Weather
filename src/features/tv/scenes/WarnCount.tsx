"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { areaName, areaZone } from "@/lib/map/areas";
import { colorOf } from "@/lib/warnings/style";
import { pick } from "@/lib/colors/pick";
import { tvc } from "@/lib/tv/colors";
import { CONUS, useColors, useFeed, useMapScene, useScene } from "../core";
import {
  Hud,
  alpha,
  dayTicks,
  drawTimeChip,
  ease,
  lift,
  rr,
  stamp,
  zonedMidnight,
  type HudCtx,
} from "./video/clip";
import { addSpotlight, useArea, useMask } from "./video/area";
import sc from "./Scenes.module.css";

/**
 * The warning counters (Jay's Social Corner; picks U7, N2): every tornado, severe thunderstorm or
 * flash flood warning the NWS issued over a stretch of days, played back as a time-lapse. Each
 * warning pulses where it was issued and the big number climbs; the bars show how many came each
 * day (or each three hours, for a one- or two-day window); a PDS, destructive or emergency warning
 * gets its own bigger pulse and a label. The warnings are the NWS's own (Iowa Environmental
 * Mesonet archive); nothing here is estimated.
 */
type Kind = "TO" | "SV" | "FF";
type Ev = {
  t: number;
  e: number;
  x: number;
  y: number;
  k: Kind;
  r: number;
  st?: string;
};
type Log = { start: number; end: number; events: Ev[] };
type Bin = { from: number; label: string; full: string };

const NAME: Record<Kind, string> = {
  TO: "Tornado Warning",
  SV: "Severe Thunderstorm Warning",
  FF: "Flash Flood Warning",
};
const WORDS: Record<
  Kind,
  { plural: string; mid: string; top: string; midTag: string; topTag: string }
> = {
  TO: {
    plural: "Tornado warnings",
    mid: "PDS",
    top: "Emergency",
    midTag: "PDS TORNADO WARNING",
    topTag: "TORNADO EMERGENCY",
  },
  SV: {
    plural: "Severe thunderstorm warnings",
    mid: "Destructive",
    top: "Emergency",
    midTag: "DESTRUCTIVE STORM",
    topTag: "DESTRUCTIVE STORM",
  },
  FF: {
    plural: "Flash flood warnings",
    mid: "Destructive",
    top: "Emergency",
    midTag: "DESTRUCTIVE FLOODING",
    topTag: "FLASH FLOOD EMERGENCY",
  },
};

const INTRO = 1.2;
const RUN = 10.5;
const HOLD = 4.3;
export const WARN_CLIP = INTRO + RUN + HOLD;
const PULSE = 1.1;
const BIG = 2.6;
const DAY = 86_400_000;

/** First index whose `t` is at least `at` (events are oldest first). */
function lower(ev: Ev[], at: number) {
  let a = 0;
  let b = ev.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (ev[m].t < at) a = m + 1;
    else b = m;
  }
  return a;
}

/** The bars' columns: a column per local day, or per three hours when the window is a day or two. */
function makeBins(from: number, to: number, tz: string): Bin[] {
  const hours = to - from <= 2.2 * DAY;
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
  });
  const key = (ms: number) => {
    const p = f.formatToParts(ms);
    const g = (t: string) => +p.find((x) => x.type === t)!.value;
    return hours
      ? `${g("year")}-${g("month")}-${g("day")}-${Math.floor(g("hour") / 3)}`
      : `${g("year")}-${g("month")}-${g("day")}`;
  };
  const starts: number[] = [from];
  let last = key(from);
  for (let t = from + 3_600_000; t < to; t += 3_600_000) {
    const k = key(t);
    if (k !== last) {
      last = k;
      starts.push(t);
    }
  }
  return starts.map((t) => {
    const s = stamp(t, tz);
    const h = Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        hourCycle: "h23",
        hour: "numeric",
      }).format(t),
    );
    return {
      from: t,
      label: hours
        ? `${h % 12 || 12}${h < 12 ? "A" : "P"}`
        : starts.length > 8
          ? s.day.slice(0, 2)
          : s.day,
      full: hours ? `${s.day} ${s.time}` : `${s.day} ${s.date}`,
    };
  });
}

export default function WarnCount() {
  const ctx = useScene();
  const colors = useColors();
  const kind: Kind =
    ctx.opt.kind === "SV" ? "SV" : ctx.opt.kind === "FF" ? "FF" : "TO";
  const raw = [ctx.opt.area ?? "us", ctx.opt.more ?? ""]
    .map(String)
    .filter((x) => x && x !== "us")
    .join(",");
  const { data: area, failed: noArea } = useArea(raw);
  const spot = !!raw;
  const tz = area ? areaZone(area.codes) : "America/Chicago";
  const mask = useMask(area, ctx, colors);

  // The window: the last few days, or the local days the owner typed.
  const [nowH] = useState(() => Math.floor(Date.now() / 3_600_000) * 3_600_000);
  const win = useMemo(() => {
    const days = Math.min(10, Math.max(1, Number(ctx.opt.days) || 7));
    const from = zonedMidnight(String(ctx.opt.from ?? ""), tz);
    if (from == null) {
      // A day or two reads in three-hour columns that begin on a local three-hour mark; longer
      // windows begin at midnight, so every column is a whole day (the last is today so far).
      let start = nowH - days * DAY;
      if (days <= 2) {
        const hour = (ms: number) =>
          Number(
            new Intl.DateTimeFormat("en-US", {
              timeZone: tz,
              hourCycle: "h23",
              hour: "numeric",
            }).format(ms),
          );
        while (hour(start) % 3) start -= 3_600_000;
      } else {
        const day = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(
          nowH - (days - 1) * DAY,
        );
        start = zonedMidnight(day, tz) ?? start;
      }
      return { start, end: nowH };
    }
    const to = zonedMidnight(String(ctx.opt.to ?? ""), tz);
    const end = Math.min(nowH, to != null ? to + DAY : from + days * DAY);
    return { start: from, end: Math.max(from + 3_600_000, end) };
  }, [ctx.opt.days, ctx.opt.from, ctx.opt.to, tz, nowH]);
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 16) + "Z";
  const { data: log, failed: noLog } = useFeed<Log>(
    spot && !area
      ? null
      : `/api/history/warnlog?kind=${kind}&start=${iso(win.start)}&end=${iso(win.end)}`,
    1_800_000,
  );

  // The warnings inside the area, how they fall into columns, and the busiest column.
  const data = useMemo(() => {
    if (!log) return null;
    const codes = area?.codes ?? [];
    const events = log.events.filter(
      (e) => !spot || codes.includes(e.st ?? ""),
    );
    const bins = makeBins(log.start, log.end, tz);
    const binOf = events.map((e) => {
      let i = bins.length - 1;
      while (i > 0 && bins[i].from > e.t) i--;
      return i;
    });
    const final = bins.map(() => 0);
    binOf.forEach((b) => final[b]++);
    const top = final.reduce((m, n, i) => (n > final[m] ? i : m), 0);
    const mid = events.filter((e) => e.r === 2).length;
    const emerg = events.filter((e) => e.r >= 3).length;
    return { events, bins, binOf, final, top, mid, emerg };
  }, [log, area, spot, tz]);

  useMapScene(
    (kit) => {
      if (!log || (spot && !area)) return;
      const cv = ctx.map?.getCanvas();
      const wide = cv ? cv.clientWidth / cv.clientHeight > 1.25 : !ctx.portrait;
      const pad = wide
        ? { top: 0.2, bottom: 0.08, left: 0.4, right: 0.04 }
        : { top: 0.2, bottom: 0.4, left: 0.04, right: 0.04 };
      if (area) addSpotlight(kit, area, mask, colors);
      const cam = kit.fit(area ? area.bounds : CONUS, pad);
      kit.shot(cam, { ...cam, zoom: cam.zoom + 0.08 });
      ctx.done();
    },
    [area, log, mask],
  );

  const place = spot && area ? areaName(area.codes) : "the lower 48";
  const range = (() => {
    const s = stamp(win.start, tz);
    const e = stamp(win.end - 1, tz);
    return s.date === e.date ? s.date : `${s.date} to ${e.date}`;
  })();
  useEffect(() => {
    ctx.title({
      kick: "Warning counter",
      title: `${spot ? place.replace(/^the /, "The ") : "Lower 48"}|${WORDS[kind].plural.replace(/^./, (c) => c.toUpperCase())}`,
      sub: `${range} · every warning the NWS issued`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place, spot, kind, range]);
  useEffect(() => {
    if (noArea || noLog) ctx.done();
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noArea, noLog]);

  const bump = useRef(0);
  const draw = (h: HudCtx) => {
    if (!log || !data) return;
    const { g, w, u } = h;
    const sec = h.sec % WARN_CLIP;
    const { events, bins, binOf, final } = data;
    const m = ctx.map as unknown as {
      project: (l: [number, number]) => { x: number; y: number };
    } | null;
    const span = log.end - log.start;
    const p = Math.min(1, Math.max(0, (sec - INTRO) / RUN));
    const now = log.start + span * p;
    const clipT = (t: number) => INTRO + (RUN * (t - log.start)) / span;
    const n = lower(events, now + 1);
    const wide = w / h.h > 1.25;
    const base = lift(pick(colors, `warn:${NAME[kind]}`, colorOf(NAME[kind])));
    const hot = tvc(colors, "tv:vid:pds");
    const accent = tvc(colors, "tv:vid:edge");
    const panel = tvc(colors, "tv:vid:panel");
    const total = tvc(colors, "tv:vid:total");
    const words = WORDS[kind];

    // The chip: weekday, hour, how far through the window.
    const chipW = 340;
    const chipX = wide ? w - (chipW + 40) * u : w - (chipW + 32) * u;
    const chipY = wide ? 40 * u : h.h * 0.205;
    drawTimeChip(h, {
      x: chipX,
      y: chipY,
      w: chipW,
      stamp: stamp(now, tz),
      p,
      ticks: dayTicks(log.start, log.end, tz),
      accent,
      panel,
      tag: "ARCHIVE",
    });

    // Where each warning was issued: dots (bright while it is in effect), pulses as they appear.
    if (m) {
      // Dots: bright for the warnings of the last couple of seconds, softer after.
      const recent = (span * 2.5) / RUN;
      const dots = (live: boolean) => {
        g.beginPath();
        for (let i = 0; i < n; i++) {
          const e = events[i];
          if (e.r >= 2 || now - e.t < recent !== live) continue;
          const s = m.project([e.x, e.y]);
          const r = (live ? 6 : 4.2) * u;
          g.moveTo(s.x + r, s.y);
          g.arc(s.x, s.y, r, 0, Math.PI * 2);
        }
        g.fillStyle = alpha(base, live ? 0.95 : 0.7);
        g.fill();
        g.lineWidth = 1.4 * u;
        g.strokeStyle = "rgba(2,4,10,0.75)";
        g.stroke();
      };
      dots(false);
      dots(true);
      const lo = lower(events, now - (BIG * span) / RUN);
      let pulses = 0;
      const tags: { x: number; y: number; txt: string; a: number }[] = [];
      for (let i = lo; i < n && pulses < 260; i++) {
        const e = events[i];
        const a = sec - clipT(e.t);
        if (a < 0) continue;
        const s = m.project([e.x, e.y]);
        if (a < PULSE) {
          pulses++;
          const k = a / PULSE;
          g.beginPath();
          g.arc(s.x, s.y, (7 + 46 * ease(k)) * u, 0, Math.PI * 2);
          g.lineWidth = 3 * u;
          g.strokeStyle = alpha(base, 0.9 * (1 - k));
          g.stroke();
          if (a < 0.25 && e.r < 2) {
            g.beginPath();
            g.arc(s.x, s.y, 14 * u, 0, Math.PI * 2);
            g.fillStyle = alpha("#ffffff", 0.7 * (1 - a / 0.25));
            g.fill();
          }
        }
        if (e.r >= 2 && a < BIG) {
          const k = a / BIG;
          for (const d of [0, 0.22]) {
            const kk = Math.max(0, k - d) / (1 - d);
            g.beginPath();
            g.arc(s.x, s.y, (10 + 110 * ease(kk)) * u, 0, Math.PI * 2);
            g.lineWidth = 4 * u;
            g.strokeStyle = alpha(hot, 0.95 * (1 - kk));
            g.stroke();
          }
          tags.push({
            x: s.x,
            y: s.y,
            txt: e.r >= 3 ? words.topTag : words.midTag,
            a: Math.min(1, a / 0.2) * Math.min(1, (BIG - a) / 0.5),
          });
        }
      }
      // The strong ones keep a marker, and a label while their pulse plays.
      g.beginPath();
      for (let i = 0; i < n; i++) {
        const e = events[i];
        if (e.r < 2) continue;
        const s = m.project([e.x, e.y]);
        g.moveTo(s.x + 6.5 * u, s.y);
        g.arc(s.x, s.y, 6.5 * u, 0, Math.PI * 2);
      }
      g.fillStyle = hot;
      g.fill();
      g.lineWidth = 2 * u;
      g.strokeStyle = "#fff";
      g.stroke();
      // At most three labels, none on top of another.
      const placed: [number, number, number, number][] = [];
      for (const t of tags.slice(-6).reverse()) {
        if (placed.length >= 3) break;
        g.save();
        g.font = `800 ${26 * u}px ${h.font.display}`;
        const bw = g.measureText(t.txt).width + 36 * u;
        const bx = Math.min(Math.max(t.x - bw / 2, 10 * u), w - bw - 10 * u);
        const by = t.y > h.h * 0.3 ? t.y - 78 * u : t.y + 30 * u;
        const box: [number, number, number, number] = [
          bx,
          by,
          bx + bw,
          by + 48 * u,
        ];
        if (
          placed.some(
            (q) =>
              box[0] < q[2] && box[2] > q[0] && box[1] < q[3] && box[3] > q[1],
          )
        ) {
          g.restore();
          continue;
        }
        placed.push(box);
        g.globalAlpha = t.a;
        rr(g, bx, by, bw, 48 * u, 24 * u);
        g.fillStyle = alpha(panel, 0.92);
        g.fill();
        g.lineWidth = 2.5 * u;
        g.strokeStyle = hot;
        g.stroke();
        g.fillStyle = "#fff";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(t.txt, bx + bw / 2, by + 25 * u);
        g.restore();
      }
    }

    // The counter panel: the running number, the strong ones, and the bars.
    const px = wide ? 40 * u : 28 * u;
    const pw = wide ? 700 * u : w - 56 * u;
    const ph = wide ? Math.min(h.h * 0.66, 700 * u) : 420 * u;
    const py = wide ? h.h * 0.27 : h.h - 40 * u - ph;
    g.save();
    g.globalAlpha = ease(Math.min(1, sec / 0.7));
    rr(g, px, py, pw, ph, 28 * u);
    g.fillStyle = alpha(panel, 0.86);
    g.fill();
    g.lineWidth = 1.5 * u;
    g.strokeStyle = alpha(base, 0.6);
    g.stroke();
    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    g.font = `700 ${18 * u}px ${h.font.mono}`;
    g.letterSpacing = `${3 * u}px`;
    g.fillStyle = base;
    const where = spot ? place.toUpperCase() : "LOWER 48";
    g.textAlign = "right";
    g.fillStyle = alpha(h.ink, 0.7);
    g.fillText(where, px + pw - 26 * u, py + 42 * u);
    const room = pw - 52 * u - g.measureText(where).width - 24 * u;
    g.textAlign = "left";
    g.fillStyle = base;
    const head = words.plural.toUpperCase();
    g.fillText(
      g.measureText(`${head} SO FAR`).width < room ? `${head} SO FAR` : head,
      px + 26 * u,
      py + 42 * u,
    );
    g.textAlign = "left";
    g.letterSpacing = "0px";

    // The number, with a small bump each time it climbs.
    if (n > 0) {
      const since = sec - clipT(events[n - 1].t);
      bump.current = since >= 0 && since < 0.3 ? 1 - since / 0.3 : 0;
    } else bump.current = 0;
    const size = (wide ? 230 : 170) * u;
    const nx = px + 26 * u;
    const ny = py + (wide ? 280 : 196) * u;
    g.save();
    g.translate(nx, ny);
    const sc1 = 1 + 0.07 * bump.current;
    g.scale(sc1, sc1);
    g.font = `800 ${size}px ${h.font.display}`;
    g.lineJoin = "round";
    g.lineWidth = size * 0.05;
    g.strokeStyle = "rgba(2,4,10,0.85)";
    const txt = n.toLocaleString();
    g.strokeText(txt, 0, 0);
    g.fillStyle = base;
    g.fillText(txt, 0, 0);
    const numW = g.measureText(txt).width;
    g.restore();

    // The strong ones, as chips.
    const chips: [string, number, string][] = [];
    if (data.mid)
      chips.push([words.mid.toUpperCase(), count(events, n, 2, 2), hot]);
    if (data.emerg)
      chips.push([words.top.toUpperCase(), count(events, n, 3, 9), hot]);
    let cx = wide ? px + 26 * u : nx + numW * sc1 + 30 * u;
    let cy = wide ? py + 306 * u : py + 90 * u;
    for (const [label, v, col] of chips) {
      g.font = `800 ${28 * u}px ${h.font.display}`;
      const cw = g.measureText(`${label}  ${v}`).width + 40 * u;
      if (!wide && cx + cw > px + pw - 20 * u) {
        cx = nx + numW * sc1 + 30 * u;
        cy += 60 * u;
      }
      rr(g, cx, cy, cw, 48 * u, 24 * u);
      g.fillStyle = alpha(col, v ? 0.22 : 0.08);
      g.fill();
      g.lineWidth = 2 * u;
      g.strokeStyle = alpha(col, v ? 1 : 0.4);
      g.stroke();
      g.fillStyle = v ? "#fff" : alpha("#fff", 0.55);
      g.textBaseline = "middle";
      g.fillText(`${label}  ${v}`, cx + 20 * u, cy + 25 * u);
      g.textBaseline = "alphabetic";
      if (wide) cx += cw + 14 * u;
      else cy += 60 * u;
    }

    // The bars: warnings so far in each column; the column the clock is in stands out.
    const so = bins.map(() => 0);
    for (let i = 0; i < n; i++) so[binOf[i]]++;
    const peak = Math.max(1, ...final);
    const bx0 = px + 26 * u;
    const bw0 = pw - 52 * u;
    const bh = (wide ? 200 : 124) * u;
    const by0 = py + ph - (wide ? 76 : 70) * u;
    const col = bw0 / bins.length;
    const cur = bins.reduce((a, b, i) => (b.from <= now ? i : a), 0);
    g.font = `700 ${14 * u}px ${h.font.mono}`;
    g.textAlign = "center";
    bins.forEach((b, i) => {
      const x = bx0 + col * i + col * 0.14;
      const bw = col * 0.72;
      const hh = Math.max(3 * u, (so[i] / peak) * bh);
      rr(g, x, by0 - hh, bw, hh, Math.min(8 * u, bw / 2));
      g.fillStyle = alpha(base, i === cur && p < 1 ? 1 : 0.78);
      g.fill();
      if (so[i] > 0) {
        g.fillStyle = alpha(h.ink, 0.85);
        g.fillText(String(so[i]), x + bw / 2, by0 - hh - 8 * u);
      }
      g.fillStyle = alpha(h.ink, i === cur && p < 1 ? 0.95 : 0.55);
      g.fillText(b.label, x + bw / 2, by0 + 24 * u);
    });
    g.textAlign = "left";
    g.font = `600 ${12 * u}px ${h.font.mono}`;
    g.letterSpacing = `${1.4 * u}px`;
    g.fillStyle = alpha(h.ink, 0.5);
    g.fillText(
      "NWS WARNINGS · IOWA ENVIRONMENTAL MESONET ARCHIVE",
      px + 26 * u,
      py + ph - 16 * u,
    );
    g.letterSpacing = "0px";
    g.restore();

    // The last picture: the busiest column, or an honest "none".
    const fin = Math.min(1, Math.max(0, sec - (INTRO + RUN)) / 0.8);
    if (fin > 0) {
      const none = events.length === 0;
      const text = none
        ? `NONE ISSUED IN ${place.toUpperCase()}`
        : `BUSIEST  ${bins[data.top].full.toUpperCase()}  ${final[data.top]}`;
      g.save();
      g.globalAlpha = fin;
      g.font = `800 ${34 * u}px ${h.font.display}`;
      const bw = g.measureText(text).width + 44 * u;
      const bx = wide ? w - 40 * u - bw : (w - bw) / 2;
      const by = wide ? chipY + 160 * u : py - 80 * u;
      rr(g, Math.max(10 * u, bx), by, bw, 62 * u, 31 * u);
      g.fillStyle = alpha(panel, 0.92);
      g.fill();
      g.lineWidth = 2.5 * u;
      g.strokeStyle = total;
      g.stroke();
      g.textBaseline = "middle";
      g.textAlign = "left";
      g.fillStyle = total;
      g.fillText(text, Math.max(10 * u, bx) + 22 * u, by + 33 * u);
      g.restore();
    }
  };

  if (noArea || noLog)
    return (
      <p className={sc.note}>
        {noArea
          ? "The map boundaries aren't answering right now"
          : "The warning archive isn't answering right now"}
      </p>
    );
  if (!log || !data)
    return <p className={sc.note}>Reading the warning archive</p>;
  return <Hud draw={draw} />;
}

/** How many of the first `n` warnings have a tier from `lo` to `hi`. */
function count(ev: Ev[], n: number, lo: number, hi: number) {
  let c = 0;
  for (let i = 0; i < n; i++) if (ev[i].r >= lo && ev[i].r <= hi) c++;
  return c;
}
