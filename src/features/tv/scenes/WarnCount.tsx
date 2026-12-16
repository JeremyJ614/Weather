"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { areaName, areaZone } from "@/lib/map/areas";
import { colorOf } from "@/lib/warnings/style";
import {
  asKinds,
  comboTitle,
  tally,
  type WarnKind,
} from "@/lib/warnings/combo";
import { pick } from "@/lib/colors/pick";
import { tvc } from "@/lib/tv/colors";
import { CONUS, feed, useColors, useMapScene, useScene } from "../core";
import {
  Hud,
  addDays,
  alpha,
  drawTimeChip,
  ease,
  lift,
  localDate,
  monthName,
  rr,
  spanTicks,
  stamp,
  zonedMidnight,
  type HudCtx,
} from "./video/clip";
import { WARN_HOLD, WARN_INTRO, WARN_MAX_DAYS, warnRun } from "./warnClip";
import { addSpotlight, useArea, useMask } from "./video/area";
import sc from "./Scenes.module.css";

/**
 * The warning counters (Jay's Social Corner; picks U7, N2): every tornado, severe thunderstorm or
 * flash flood warning the NWS issued over a stretch of days, played back as a time-lapse. Each
 * warning pulses where it was issued and the big number climbs; the bars show how many came each
 * day (or each three hours, for a one- or two-day window); a PDS, destructive or emergency warning
 * gets its own bigger pulse and a label. The warnings are the NWS's own (Iowa Environmental
 * Mesonet archive); nothing here is estimated. The combined counter (owner N5) plays any mix of
 * the three, each in its own color, with a counter per kind, stacked bars and a totals card.
 */
type Kind = WarnKind;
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

const SHORT: Record<Kind, string> = {
  TO: "TORNADO",
  SV: "SEVERE",
  FF: "FLASH FLOOD",
  WN: "WINTER",
  TP: "TROPICAL",
  HT: "HEAT",
  HW: "HIGH WIND",
  FW: "RED FLAG",
  FL: "FLOOD",
  DS: "DUST STORM",
};
/** The NWS warning whose color (admin → Map & data colors) stands for each kind. */
const NAME: Record<Kind, string> = {
  TO: "Tornado Warning",
  SV: "Severe Thunderstorm Warning",
  FF: "Flash Flood Warning",
  WN: "Winter Storm Warning",
  TP: "Hurricane Warning",
  HT: "Extreme Heat Warning",
  HW: "High Wind Warning",
  FW: "Red Flag Warning",
  FL: "Flood Warning",
  DS: "Dust Storm Warning",
};
type Words = {
  plural: string;
  mid: string;
  top: string;
  midTag: string;
  topTag: string;
};
const plain = (plural: string, mid = "Strongest"): Words => ({
  plural,
  mid,
  top: "Emergency",
  midTag: mid.toUpperCase(),
  topTag: "EMERGENCY",
});
const WORDS: Record<Kind, Words> = {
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
  WN: {
    ...plain("Winter warnings", "Blizzard or ice"),
    midTag: "BLIZZARD OR ICE STORM",
  },
  TP: {
    ...plain("Tropical warnings", "Hurricane"),
    midTag: "HURRICANE WARNING",
  },
  HT: plain("Extreme heat warnings"),
  HW: plain("High wind warnings"),
  FW: plain("Red flag warnings"),
  FL: plain("Flood warnings"),
  DS: plain("Dust storm warnings"),
};

const INTRO = WARN_INTRO;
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

/**
 * The bars' columns: three hours each when the window is a day or two, then a local day, a week
 * (past a month) or a calendar month (past five months), so there are never more than about 31.
 */
function makeBins(from: number, to: number, tz: string): Bin[] {
  if (to - from <= 2.2 * DAY) {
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
      return `${g("year")}-${g("month")}-${g("day")}-${Math.floor(g("hour") / 3)}`;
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
        label: `${h % 12 || 12}${h < 12 ? "A" : "P"}`,
        full: `${s.day} ${s.time}`,
      };
    });
  }
  const first = localDate(from, tz);
  const last = localDate(to - 1, tz);
  const day0 = Date.parse(`${first}T00:00:00Z`);
  const total = Math.round((Date.parse(`${last}T00:00:00Z`) - day0) / DAY) + 1;
  const unit = total <= 31 ? "day" : total <= 150 ? "week" : "month";
  const starts: { date: string; at: number }[] = [];
  let prev = "";
  for (let d = first; d <= last; d = addDays(d, 1)) {
    const i = Math.round((Date.parse(`${d}T00:00:00Z`) - day0) / DAY);
    const k =
      unit === "day"
        ? d
        : unit === "week"
          ? String(Math.floor(i / 7))
          : d.slice(0, 7);
    if (k === prev) continue;
    prev = k;
    starts.push({
      date: d,
      at: i === 0 ? from : (zonedMidnight(d, tz) ?? from + i * DAY),
    });
  }
  // Labels that fit: weekday letters for a few days, then day numbers, week dates (every other
  // one when there are many), month letters with the year at January.
  const n = starts.length;
  return starts.map(({ date, at }, q) => {
    const s = stamp(at, tz);
    const m = monthName(date);
    if (unit === "month")
      return {
        from: at,
        label:
          m === "JAN" ? `'${date.slice(2, 4)}` : n > 14 ? m.slice(0, 1) : m,
        full: `${m} ${date.slice(0, 4)}`,
      };
    if (unit === "week")
      return {
        from: at,
        label: n > 12 && q % 2 ? "" : `${+date.slice(5, 7)}/${+date.slice(8)}`,
        full: `WEEK OF ${s.date}`,
      };
    return {
      from: at,
      label:
        n <= 8 ? s.day : n <= 14 ? s.day.slice(0, 2) : String(+date.slice(8)),
      full: `${s.day} ${s.date}`,
    };
  });
}

/** A long window's clock: the date big, the year beside it, the weekday under. */
function dateStamp(ms: number, tz: string) {
  const s = stamp(ms, tz);
  const d = localDate(ms, tz);
  return {
    ...s,
    day: `${monthName(d)} ${+d.slice(8)}`,
    time: d.slice(0, 4),
    date: new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long" })
      .format(ms)
      .toUpperCase(),
  };
}

/** Counts that fit a narrow column: 1,240 as 1.2k. */
const compact = (n: number) =>
  n >= 10_000
    ? `${Math.round(n / 1000)}k`
    : n >= 1000
      ? `${(n / 1000).toFixed(1)}k`
      : String(n);

/** The URLs that bring in a window: one request for a few days, then a month at a time (a finished month is filed on the server) and the odd partial month as a window. */
function chunkUrls(kind: string, start: number, end: number, now: number) {
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 16) + "Z";
  const base = `/api/history/warnlog?kind=${kind}`;
  const window = (a: number, b: number) =>
    `${base}&start=${iso(a)}&end=${iso(b)}`;
  if (end - start <= 10 * DAY + 3_600_000) return [window(start, end)];
  const out: string[] = [];
  const s = new Date(start);
  for (
    let mStart = Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), 1);
    mStart < end;
  ) {
    const d = new Date(mStart);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    const mEnd = Date.UTC(y, m + 1, 1);
    const a = Math.max(start, mStart);
    const b = Math.min(end, mEnd);
    out.push(
      a === mStart && b === mEnd && mEnd + 2 * DAY < now
        ? `${base}&month=${y}-${String(m + 1).padStart(2, "0")}`
        : window(a, b),
    );
    mStart = mEnd;
  }
  return out;
}

export default function WarnCount() {
  const ctx = useScene();
  const colors = useColors();
  const kinds = useMemo(
    () => asKinds(ctx.opt.kinds, ctx.opt.kind),
    [ctx.opt.kinds, ctx.opt.kind],
  );
  const kind: Kind = kinds[0];
  const kindKey = kinds.join(",");
  const combo = kinds.length > 1;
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
    const days = Math.min(
      WARN_MAX_DAYS,
      Math.max(1, Number(ctx.opt.days) || 7),
    );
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
    // The archive starts in 2008; two years is the longest a video covers.
    const begin = Math.max(from, Date.UTC(2008, 0, 1));
    const end = Math.min(
      nowH,
      begin + WARN_MAX_DAYS * DAY,
      to != null ? to + DAY : begin + days * DAY,
    );
    return { start: begin, end: Math.max(begin + 3_600_000, end) };
  }, [ctx.opt.days, ctx.opt.from, ctx.opt.to, tz, nowH]);
  // How long the warnings play over: the owner's speed, however far back the window goes.
  const run = warnRun(ctx.opt, nowH);

  // The window's warnings: one request for a few days, a month at a time for longer ones.
  const urls = useMemo(
    () => (spot && !area ? null : chunkUrls(kindKey, win.start, win.end, nowH)),
    [spot, area, kindKey, win, nowH],
  );
  const urlKey = urls?.join(" ") ?? "";
  const [got, setGot] = useState<{ key: string; log: Log | null } | null>(null);
  const [note, setNote] = useState("Reading the warning archive");
  useEffect(() => {
    if (!urls) return;
    let live = true;
    (async () => {
      const parts: (Log | null)[] = urls.map(() => null);
      let next = 0;
      let done = 0;
      const lane = async () => {
        while (live && next < urls.length) {
          const i = next++;
          for (let t = 0; t < 2 && !parts[i]; t++)
            try {
              parts[i] = await feed<Log>(urls[i], 1_800_000);
            } catch {
              /* retried once; a month that never comes fails the video */
            }
          done++;
          if (live && urls.length > 1)
            setNote(`Reading the warning archive (${done} of ${urls.length})`);
        }
      };
      await Promise.all([lane(), lane(), lane()]);
      if (!live) return;
      if (parts.some((x) => !x)) return setGot({ key: urlKey, log: null });
      const events = parts
        .flatMap((x) => x!.events)
        .filter((e) => e.t >= win.start && e.t < win.end)
        .sort((a, b) => a.t - b.t);
      setGot({ key: urlKey, log: { start: win.start, end: win.end, events } });
    })().catch(() => live && setGot({ key: urlKey, log: null }));
    return () => {
      live = false;
    };
    // One load per set of requests.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlKey]);
  const log = got?.key === urlKey ? got.log : null;
  const noLog = got?.key === urlKey && !got.log;

  // The warnings inside the area, how they fall into columns, and the busiest column.
  const data = useMemo(() => {
    if (!log) return null;
    const codes = area?.codes ?? [];
    const events = log.events.filter(
      (e) => !spot || codes.includes(e.st ?? ""),
    );
    const bins = makeBins(log.start, log.end, tz);
    const ticks = spanTicks(log.start, log.end, tz);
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
    return { events, bins, ticks, binOf, final, top, mid, emerg };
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

  const place = spot && area ? areaName(area.codes) : "the United States";
  const range = (() => {
    // The year when the window is long or crosses New Year.
    const withYear =
      win.end - win.start > 60 * DAY ||
      localDate(win.start, tz).slice(0, 4) !==
        localDate(win.end - 1, tz).slice(0, 4);
    const f = (ms: number) =>
      withYear
        ? new Intl.DateTimeFormat("en-US", {
            timeZone: tz,
            month: "short",
            day: "numeric",
            year: "numeric",
          })
            .format(ms)
            .toUpperCase()
        : stamp(ms, tz).date;
    const s = f(win.start);
    const e = f(win.end - 1);
    return s === e ? s : `${s} to ${e}`;
  })();
  useEffect(() => {
    ctx.title({
      kick: "Warning counter",
      title: `${spot ? place.replace(/^the /, "The ") : "United States"}|${combo ? comboTitle(kinds) : WORDS[kind].plural.replace(/^./, (c) => c.toUpperCase())}`,
      sub: `${range} · every warning the NWS issued`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place, spot, kindKey, range]);
  useEffect(() => {
    if (noArea || noLog) ctx.done();
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noArea, noLog]);

  const bump = useRef(0);
  const draw = (h: HudCtx) => {
    if (!log || !data) return;
    const { g, w, u } = h;
    const sec = h.sec % (INTRO + run + WARN_HOLD);
    const { events, bins, ticks, binOf, final } = data;
    const m = ctx.map as unknown as {
      project: (l: [number, number]) => { x: number; y: number };
    } | null;
    const span = log.end - log.start;
    const p = Math.min(1, Math.max(0, (sec - INTRO) / run));
    const now = log.start + span * p;
    const clipT = (t: number) => INTRO + (run * (t - log.start)) / span;
    const n = lower(events, now + 1);
    const wide = w / h.h > 1.25;
    const baseOf = {} as Record<Kind, string>;
    for (const k of kinds)
      baseOf[k] = lift(pick(colors, `warn:${NAME[k]}`, colorOf(NAME[k])));
    const hot = tvc(colors, "tv:vid:pds");
    const accent = tvc(colors, "tv:vid:edge");
    const panel = tvc(colors, "tv:vid:panel");
    const total = tvc(colors, "tv:vid:total");
    const base = combo ? total : baseOf[kind];
    const words = WORDS[kind];

    // The chip: weekday, hour, how far through the window.
    const long = span > 14 * DAY;
    const chipW = 340;
    const chipX = wide ? w - (chipW + 40) * u : w - (chipW + 32) * u;
    const chipY = wide ? 40 * u : h.h * 0.205;
    drawTimeChip(h, {
      x: chipX,
      y: chipY,
      w: chipW,
      stamp: long ? dateStamp(now, tz) : stamp(now, tz),
      p,
      ticks,
      accent,
      panel,
      tag: "ARCHIVE",
    });

    const px = wide ? 40 * u : 28 * u;
    const pw = wide ? 700 * u : w - 56 * u;
    const ph = wide ? Math.min(h.h * 0.66, 700 * u) : 420 * u;
    const py = wide ? h.h * 0.27 : h.h - 40 * u - ph;
    // Where each warning was issued: dots (bright while it is in effect), pulses as they appear.
    if (m) {
      // Dots: bright for the warnings of the last couple of seconds, softer after.
      const recent = (span * 2.5) / run;
      // One path per kind, so a mix draws each kind in its own color in one pass.
      const dots = (live: boolean) => {
        const paths = new Map(kinds.map((k) => [k, new Path2D()]));
        const r = (live ? 6 : 4.2) * u;
        for (let i = 0; i < n; i++) {
          const e = events[i];
          if (e.r >= 2 || now - e.t < recent !== live) continue;
          const s = m.project([e.x, e.y]);
          const path = paths.get(e.k);
          if (!path) continue;
          path.moveTo(s.x + r, s.y);
          path.arc(s.x, s.y, r, 0, Math.PI * 2);
        }
        g.lineWidth = 1.4 * u;
        g.strokeStyle = "rgba(2,4,10,0.75)";
        for (const [k, path] of paths) {
          g.fillStyle = alpha(baseOf[k], live ? 0.95 : 0.7);
          g.fill(path);
          g.stroke(path);
        }
      };
      dots(false);
      dots(true);
      const lo = lower(events, now - (BIG * span) / run);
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
          g.strokeStyle = alpha(baseOf[e.k] ?? base, 0.9 * (1 - k));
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
            txt: e.r >= 3 ? WORDS[e.k].topTag : WORDS[e.k].midTag,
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
      // At most three labels. Each takes the free spot nearest its warning (clear of the dots,
      // the counter and the clock) and a thin line leads back to it, so a label never hides the
      // dots it is about. The spot depends only on the whole window's dots, so it stays put.
      const cell = 36 * u;
      const grid = new Map<number, number>();
      const key = (cx: number, cy: number) => cx * 4096 + cy;
      // Only when a label is showing, and from a sample of at most 3,000 warnings (each counts
      // for the ones it stands for), so a long window with every kind stays smooth.
      const stride = Math.max(1, Math.ceil(events.length / 3000));
      for (let i = 0; tags.length && i < events.length; i += stride) {
        const s = m.project([events[i].x, events[i].y]);
        const k = key(Math.floor(s.x / cell), Math.floor(s.y / cell));
        grid.set(k, (grid.get(k) ?? 0) + stride);
      }
      const dotsIn = (b: [number, number, number, number]) => {
        let c = 0;
        for (
          let cx = Math.floor(b[0] / cell);
          cx <= Math.floor(b[2] / cell);
          cx++
        )
          for (
            let cy = Math.floor(b[1] / cell);
            cy <= Math.floor(b[3] / cell);
            cy++
          )
            c += grid.get(key(cx, cy)) ?? 0;
        return c;
      };
      const hits = (
        a: [number, number, number, number],
        b: [number, number, number, number],
      ) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
      const keepOut: [number, number, number, number][] = [
        [
          chipX - 10 * u,
          chipY - 10 * u,
          chipX + chipW * u + 10 * u,
          chipY + 150 * u,
        ],
        [px - 10 * u, py - 10 * u, px + pw + 10 * u, py + ph + 10 * u],
      ];
      const placed: [number, number, number, number][] = [];
      for (const t of tags.slice(-6).reverse()) {
        if (placed.length >= 3) break;
        g.save();
        g.font = `800 ${26 * u}px ${h.font.display}`;
        const bw = g.measureText(t.txt).width + 36 * u;
        const bh = 48 * u;
        let best: {
          box: [number, number, number, number];
          cost: number;
        } | null = null;
        for (const [ri, r] of [78, 130, 190, 260].entries()) {
          for (let a = 0; a < 12; a++) {
            const ang = ((a * 30 - 90) * Math.PI) / 180;
            const cx = t.x + Math.cos(ang) * r * u;
            const cy = t.y + Math.sin(ang) * r * u;
            const bx = Math.min(Math.max(cx - bw / 2, 10 * u), w - bw - 10 * u);
            const by = Math.min(
              Math.max(cy - bh / 2, 10 * u),
              h.h - bh - 10 * u,
            );
            const box: [number, number, number, number] = [
              bx,
              by,
              bx + bw,
              by + bh,
            ];
            const cost =
              dotsIn(box) * 4 +
              (placed.some((q) => hits(box, q)) ? 5000 : 0) +
              (keepOut.some((q) => hits(box, q)) ? 5000 : 0) +
              ri * 6 +
              (a === 0 ? 0 : 1);
            if (!best || cost < best.cost) best = { box, cost };
          }
        }
        if (!best || best.cost >= 5000) {
          g.restore();
          continue;
        }
        const box = (best as { box: [number, number, number, number] }).box;
        placed.push(box);
        g.globalAlpha = t.a;
        // The leader: from the warning to the nearest point of the label.
        const lx = Math.min(Math.max(t.x, box[0] + 24 * u), box[2] - 24 * u);
        const ly = t.y < box[1] ? box[1] : t.y > box[3] ? box[3] : t.y;
        g.beginPath();
        g.moveTo(t.x, t.y);
        g.lineTo(lx, ly);
        g.lineWidth = 2.5 * u;
        g.strokeStyle = alpha(hot, 0.85);
        g.stroke();
        rr(g, box[0], box[1], bw, bh, 24 * u);
        g.fillStyle = alpha(panel, 0.92);
        g.fill();
        g.lineWidth = 2.5 * u;
        g.strokeStyle = hot;
        g.stroke();
        g.fillStyle = "#fff";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(t.txt, box[0] + bw / 2, box[1] + 25 * u);
        g.restore();
      }
    }

    // The counter panel: the running number, the strong ones, and the bars.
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
    const head = combo
      ? kinds.length === 3
        ? "EVERY WARNING"
        : "WARNINGS"
      : words.plural.toUpperCase();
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
    if (combo) {
      // A counter for each kind in its own color, then the strong ones when there is room.
      const so = tally(events, n, kinds);
      for (const k of kinds) chips.push([SHORT[k], so[k], baseOf[k]]);
    }
    const midWord = combo
      ? kinds.some((k) => !["TO", "SV", "FF"].includes(k))
        ? "MOST DANGEROUS"
        : kinds.includes("TO")
          ? kinds.length > 1
            ? "PDS OR DESTRUCTIVE"
            : "PDS"
          : "DESTRUCTIVE"
      : words.mid.toUpperCase();
    if (data.mid && (!combo || wide))
      chips.push([midWord, count(events, n, 2, 2), hot]);
    if (data.emerg && (!combo || wide))
      chips.push([words.top.toUpperCase(), count(events, n, 3, 9), hot]);
    const chipH = combo && !wide ? 40 : 48;
    const chipGap = combo && !wide ? 50 : 60;
    let cx = wide ? px + 26 * u : nx + numW * sc1 + 30 * u;
    let cy = wide ? py + 306 * u : py + (combo ? 70 : 90) * u;
    chips.forEach(([label, v, col], ci) => {
      const txt = `${label}  ${v.toLocaleString()}`;
      g.font = `800 ${(chipH === 48 ? 28 : 24) * u}px ${h.font.display}`;
      const cw = g.measureText(txt).width + 40 * u;
      // In a wide frame a mix puts its kinds on one row and the strong ones on the next.
      if (wide && combo && ci === kinds.length) {
        cx = px + 26 * u;
        cy += 60 * u;
      } else if (
        wide ? cx + cw > px + pw - 20 * u && ci > 0 : cx + cw > px + pw - 20 * u
      ) {
        cx = wide ? px + 26 * u : Math.max(px + 26 * u, px + pw - 20 * u - cw);
        cy += chipGap * u;
      }
      rr(g, cx, cy, cw, chipH * u, (chipH / 2) * u);
      g.fillStyle = alpha(col, v ? 0.22 : 0.08);
      g.fill();
      g.lineWidth = 2 * u;
      g.strokeStyle = alpha(col, v ? 1 : 0.4);
      g.stroke();
      g.fillStyle = v ? "#fff" : alpha("#fff", 0.55);
      g.textBaseline = "middle";
      g.fillText(txt, cx + 20 * u, cy + (chipH / 2 + 1) * u);
      g.textBaseline = "alphabetic";
      if (wide) cx += cw + 14 * u;
      else cy += chipGap * u;
    });

    // The bars: warnings so far in each column; the column the clock is in stands out.
    const so = bins.map(() => 0);
    for (let i = 0; i < n; i++) so[binOf[i]]++;
    // A mix stacks each column by kind (severe thunderstorm at the foot, tornado on top).
    const STACK: Kind[] = [
      "WN",
      "HW",
      "FW",
      "HT",
      "DS",
      "FL",
      "TP",
      "SV",
      "FF",
      "TO",
    ].filter((k) => kinds.includes(k as Kind)) as Kind[];
    const byKind = combo
      ? bins.map(() => tally([], 0, kinds) as Record<Kind, number>)
      : null;
    if (byKind) for (let i = 0; i < n; i++) byKind[binOf[i]][events[i].k]++;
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
      const lit = i === cur && p < 1 ? 1 : 0.78;
      if (byKind && so[i] > 0) {
        g.save();
        rr(g, x, by0 - hh, bw, hh, Math.min(8 * u, bw / 2));
        g.clip();
        let y = by0;
        for (const k of STACK) {
          const c = byKind[i][k];
          if (!c || !baseOf[k]) continue;
          const kh = (c / so[i]) * hh;
          g.fillStyle = alpha(baseOf[k], lit);
          g.fillRect(x, y - kh, bw, kh + 0.5);
          y -= kh;
        }
        g.restore();
      } else {
        rr(g, x, by0 - hh, bw, hh, Math.min(8 * u, bw / 2));
        g.fillStyle = alpha(base, lit);
        g.fill();
      }
      if (so[i] > 0) {
        g.fillStyle = alpha(h.ink, 0.85);
        g.fillText(compact(so[i]), x + bw / 2, by0 - hh - 8 * u);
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
    const fin = Math.min(1, Math.max(0, sec - (INTRO + run)) / 0.8);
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
      // A mix ends on a totals card: each kind and all of them together.
      if (combo && !none) {
        const t = tally(events, events.length, kinds);
        const rows: [string, number, string][] = [
          ...kinds.map((k): [string, number, string] => [
            SHORT[k],
            t[k],
            baseOf[k],
          ]),
          ["ALL TOGETHER", events.length, total],
        ];
        const cw = 420 * u;
        const ch = (40 + rows.length * 54) * u;
        const cx = wide ? w - 40 * u - cw : (w - cw) / 2;
        const cy = wide ? by + 84 * u : by - 20 * u - ch;
        const k = Math.min(1, Math.max(0, sec - (INTRO + run) - 0.3) / 0.6);
        g.save();
        g.globalAlpha = k;
        g.translate(0, (1 - ease(k)) * 24 * u);
        rr(g, cx, cy, cw, ch, 26 * u);
        g.fillStyle = alpha(panel, 0.94);
        g.fill();
        g.lineWidth = 2.5 * u;
        g.strokeStyle = total;
        g.stroke();
        rows.forEach(([label, v, col], i) => {
          const y = cy + (46 + i * 54) * u;
          const last = i === rows.length - 1;
          if (last) {
            g.fillStyle = alpha(h.ink, 0.18);
            g.fillRect(cx + 24 * u, y - 30 * u, cw - 48 * u, 1.5 * u);
          }
          g.fillStyle = col;
          g.beginPath();
          g.arc(cx + 34 * u, y - 8 * u, 8 * u, 0, Math.PI * 2);
          g.fill();
          g.font = `700 ${16 * u}px ${h.font.mono}`;
          g.letterSpacing = `${2 * u}px`;
          g.textAlign = "left";
          g.textBaseline = "alphabetic";
          g.fillStyle = alpha(h.ink, last ? 0.95 : 0.8);
          g.fillText(label, cx + 54 * u, y);
          g.letterSpacing = "0px";
          g.font = `800 ${(last ? 40 : 34) * u}px ${h.font.display}`;
          g.textAlign = "right";
          g.fillStyle = last ? total : "#fff";
          g.fillText(v.toLocaleString(), cx + cw - 28 * u, y + 4 * u);
        });
        g.restore();
      }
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
  if (!log || !data) return <p className={sc.note}>{note}</p>;
  return <Hud draw={draw} />;
}

/** How many of the first `n` warnings have a tier from `lo` to `hi`. */
function count(ev: Ev[], n: number, lo: number, hi: number) {
  let c = 0;
  for (let i = 0; i < n; i++) if (ev[i].r >= lo && ev[i].r <= hi) c++;
  return c;
}
