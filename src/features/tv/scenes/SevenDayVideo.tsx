"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { dataFetch, dataUrls, latest, type Latest } from "@/lib/data/branch";
import {
  inches,
  lut,
  markColors,
  stops,
  tickAt,
  TICKS,
  type CodeTable,
  type Kind,
} from "@/features/sevenday/codes";
import { unproject } from "@/lib/map/usAlbers";
import { warpAlbers, warpedUrl, type Corners } from "@/lib/map/albersWarp";
import { tvc } from "@/lib/tv/colors";
import {
  asPace,
  asWeek,
  weekBeats,
  weekPart,
  type WeekBeats,
} from "@/lib/tv/beats";
import {
  dayPicks,
  dayShown,
  leaderAt,
  reportDay,
  topPlaces,
  type CityRow,
  type Place,
} from "@/lib/sevenday/story";
import { CONUS, useColors, useFeed, useMapScene, useScene } from "../core";
import { Hud, alpha, ease, rr, useClipLoop, type HudCtx } from "./video/clip";
import { span } from "./video/kit";
import {
  flash,
  glass,
  pop,
  riseText,
  seeded,
  smooth,
  sparks,
  sweep,
} from "./video/wow";

/**
 * "Rain and Snow, the Last 7 Days" (Jay's Social Corner, owner's request N3): the week builds up
 * on the real map one day at a time from the daily build's own step files (MRMS rain, NOHRSC
 * snow), the colors deepening where totals stack up, the reports popping in as they came, the
 * wettest or snowiest spot ringed and called out, the week's top five places and an end card.
 * "Both" plays the rain, then the snow. The map is the owner's (saved view, any basemap), so the
 * week is resampled onto it like the TV's own 7 day screens.
 */

type Meta = {
  kind: Kind;
  start: string;
  end: string;
  steps: string[];
  scale: number;
  codes: CodeTable;
  max: { in: number; x: number; y: number; near: string };
  cities: CityRow[];
  reports: { x: number; y: number; t: number; m: number | null }[];
  source: string;
  total?: string;
};
type Frame = { url: string; coordinates: Corners };
type LL = { lon: number; lat: number };
type Week = {
  kind: Kind;
  meta: Meta;
  picks: number[];
  frames: Frame[];
  labels: string[];
  top: (Place & LL)[];
  max: (LL & { in: number; near: string }) | null;
  reports: (LL & { p: number })[];
};
type Cam = {
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
};
type Pt = { x: number; y: number };
type MapLike = {
  project: (l: [number, number]) => Pt;
  jumpTo: (o: object) => void;
  getLayer: (id: string) => unknown;
  setPaintProperty: (id: string, k: string, v: unknown) => void;
  getPaintProperty: (id: string, k: string) => unknown;
  getCenter: () => { lng: number; lat: number };
  getZoom: () => number;
  getPitch: () => number;
  getBearing: () => number;
};

const TZ = "America/Chicago";
const HOLD = 1.4;
const WORDS: Record<
  Kind,
  { title: string; most: string; reports: string; unit: string }
> = {
  rain: {
    title: "RAIN TOTALS",
    most: "WETTEST SPOT",
    reports: "flood reports",
    unit: "RAIN TOTAL, INCHES",
  },
  snow: {
    title: "SNOW TOTALS",
    most: "SNOWIEST SPOT",
    reports: "snow reports",
    unit: "SNOWFALL, INCHES",
  },
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const date = (ms: number, o: Intl.DateTimeFormatOptions) =>
  new Date(ms).toLocaleDateString("en-US", { ...o, timeZone: TZ });
/** A day ends at a step's time (12Z); its name is the day most of it fell on. */
const dayName = (iso: string) =>
  date(new Date(iso).getTime() - 12 * 3_600_000, {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).toUpperCase();
const range = (m: Meta) =>
  `${date(new Date(m.start).getTime(), { month: "short", day: "numeric" })} – ${date(new Date(m.end).getTime(), { month: "short", day: "numeric" })}`;

function colorFor(v: number, ramp: { at: number; color: string }[]) {
  let c = ramp[0].color;
  for (const r of ramp) if (v >= r.at) c = r.color;
  return c;
}

async function loadWeek(
  l: Latest | null,
  kind: Kind,
  ramp: { at: number; color: string }[],
  nation: string,
  low: boolean,
  made: string[],
): Promise<Week | null> {
  if (!l?.[kind]) return null;
  const meta = (await (await dataFetch(l, `${kind}/meta.json`)).json()) as Meta;
  const b = await import("@/features/sevenday/build");
  // Always over a real basemap: light amounts as a tint (bug 310).
  const table = lut(meta.codes, ramp, true);
  const w = 975 * meta.scale;
  const h = 610 * meta.scale;
  const clip = new Path2D(nation);
  const warp = async (png: Blob): Promise<Frame> => {
    const bmp = await createImageBitmap(png);
    const wp = warpAlbers(bmp, bmp.width, bmp.height, {
      clip,
      width: low ? 900 : 1400,
    });
    bmp.close();
    const url = await warpedUrl(wp);
    if (!url) throw new Error("warp");
    made.push(url);
    return { url, coordinates: wp.coordinates };
  };
  let picks = dayPicks(meta.steps.length);
  let frames: Frame[] = [];
  try {
    for await (const f of b.buildFrames({
      kind: "steps",
      urls: meta.steps.map((_, k) =>
        dataUrls(l, `${kind}/d${String(k).padStart(2, "0")}.webp`),
      ),
      lut: table,
      w,
      h,
      scale: 1,
      only: picks,
    }))
      frames[picks.indexOf(f.k)] = await warp(f.png);
  } catch {
    // No day by day files: the week's total, revealed smoothly.
    if (!meta.total) throw new Error("no week");
    const t = await b.buildTotal({
      kind: "total",
      urls: dataUrls(l, `${kind}/${meta.total}`),
      lut: table,
      w,
      h,
    });
    frames = [await warp(t.png)];
    picks = [meta.steps.length - 1];
  }
  const hours =
    (new Date(meta.end).getTime() - new Date(meta.start).getTime()) / 3_600_000;
  return {
    kind,
    meta,
    picks,
    frames,
    labels: picks.map((k) => dayName(meta.steps[k])),
    top: topPlaces(meta.cities, 5, kind === "rain" ? 0.1 : 0.5).map((p) => ({
      ...p,
      ...unproject(p.x, p.y),
    })),
    max:
      meta.max && meta.max.in > 0
        ? {
            ...unproject(meta.max.x, meta.max.y),
            in: meta.max.in,
            near: meta.max.near,
          }
        : null,
    reports: meta.reports.slice(0, 1500).map((r) => ({
      ...unproject(r.x, r.y),
      p: reportDay(r.t, hours, picks.length),
    })),
  };
}

/**
 * Where things sit: stacked on tall and square frames, side by side on wide ones. The TV's own
 * title block (`head`, measured) stays on top; the day tracker sits under it or beside it.
 */
function layout(h: HudCtx, head: { bottom: number; right: number } | null) {
  const { w, h: H, u, portrait } = h;
  const stack = portrait || w / H < 1.3;
  const m = (stack ? 44 : 52) * u;
  const below = (head?.bottom ?? m + 190 * u) + 22 * u;
  const trackW = stack ? w - 2 * m : 600 * u;
  const trackX = stack ? m : w - m - trackW;
  const trackY =
    stack || (head && head.right > trackX - 24 * u) ? below : m + 6 * u;
  const legH = 112 * u;
  const legW = stack ? w - 2 * m : Math.min(760 * u, w * 0.42);
  const legY = H - m - legH;
  const short = stack && H / w < 1.5;
  const rowH = (short ? 58 : 68) * u;
  const listW = stack ? w - 2 * m : Math.min(560 * u, w * 0.32);
  const listH = 92 * u + 5 * rowH;
  return {
    stack,
    short,
    m,
    head: head ? head.bottom : 0,
    trackX,
    trackY,
    trackW,
    legX: m,
    legY,
    legW,
    legH,
    listX: stack ? m : w - m - listW,
    listY: stack
      ? short
        ? H - m - listH
        : legY - 20 * u - listH
      : trackY + 150 * u,
    listW,
    listH,
    rowH,
    chipW: stack ? w - 2 * m : 560 * u,
    chipX: stack ? m : w - m - 560 * u,
    chipY: stack ? legY - 20 * u - 104 * u : H - m - 104 * u,
  };
}

function text(
  h: HudCtx,
  s: string,
  x: number,
  y: number,
  o: {
    size: number;
    color: string;
    face?: "display" | "mono" | "body";
    weight?: number;
    align?: CanvasTextAlign;
    track?: number;
    glow?: string;
    max?: number;
  },
) {
  const { g, u } = h;
  g.save();
  g.textAlign = o.align ?? "left";
  g.textBaseline = "alphabetic";
  const face = o.face ?? "display";
  g.font = `${o.weight ?? (face === "body" ? 500 : 800)} ${o.size * u}px ${h.font[face]}`;
  if (o.track) g.letterSpacing = `${o.track * u}px`;
  if (o.glow) {
    g.shadowColor = o.glow;
    g.shadowBlur = 18 * u;
  }
  let str = s;
  if (o.max && g.measureText(str).width > o.max) {
    while (str.length > 2 && g.measureText(`${str}…`).width > o.max)
      str = str.slice(0, -1);
    str = `${str.trimEnd()}…`;
  }
  g.fillStyle = o.color;
  g.fillText(str, x, y);
  const wd = g.measureText(str).width;
  g.restore();
  return wd;
}

export default function SevenDayVideo() {
  const ctx = useScene();
  const colors = useColors();
  const kinds = useMemo(() => asWeek(ctx.opt.kind), [ctx.opt.kind]);
  const B: WeekBeats = useMemo(
    () => weekBeats(kinds.length, asPace(ctx.opt.speed)),
    [kinds.length, ctx.opt.speed],
  );
  const push = ctx.opt.cam === "push";
  const ramps = useMemo(
    () => ({ rain: stops("rain", colors), snow: stops("snow", colors) }),
    [colors],
  );
  const mk = useMemo(() => markColors(colors), [colors]);
  // The weeks, tagged with what they were made for so a changed option never shows stale ones.
  const [got, setGot] = useState<{
    key: string;
    weeks: (Week | null)[];
  } | null>(null);
  const want = `${kinds.join(",")}:${ctx.tier}`;
  const weeks = got?.key === want ? got.weeks : null;
  const { data: base, failed: error } = useFeed<{ nation: string }>(
    "/api/maps/base",
    86_400_000,
  );

  useEffect(() => {
    if (!base) return;
    let on = true;
    const made: string[] = [];
    (async () => {
      const l = await latest();
      const out = await Promise.all(
        kinds.map((k) =>
          loadWeek(l, k, ramps[k], base.nation, ctx.tier === "low", made).catch(
            () => null,
          ),
        ),
      );
      if (on) setGot({ key: want, weeks: out });
    })().catch(() => on && setGot({ key: want, weeks: kinds.map(() => null) }));
    return () => {
      on = false;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
    // The owner's colors are read once per screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, want]);

  const none = !!weeks && weeks.every((w) => !w);
  useEffect(() => {
    if (none || error) ctx.done();
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [none, error]);
  // The TV's title block: one for the whole clip (a recording redraws it only every ten
  // seconds), so "Both" says both, and the part playing is named on the canvas.
  useEffect(() => {
    const first = weeks?.find(Boolean);
    const both = kinds.length > 1;
    ctx.title({
      kick: first ? `Last 7 Days · ${range(first.meta)}` : "Last 7 Days",
      title: both
        ? "Rain and Snow|This Week"
        : kinds[0] === "snow"
          ? "Snow|Totals"
          : "Rain|Totals",
      sub: both
        ? "Radar and gauge rain totals, then NOAA's snowfall analysis"
        : kinds[0] === "snow"
          ? "Snowfall from NOAA's national snowfall analysis"
          : "Radar and rain gauge totals (NOAA MRMS)",
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weeks, kinds]);

  // The week's pictures, one image layer a day, each faded in by the clock below.
  useMapScene(
    (kit) => {
      weeks?.forEach((wk) =>
        wk?.frames.forEach((f, d) => {
          const id = `w7-${wk.kind}-${d}`;
          kit.src(id, {
            type: "image",
            url: f.url,
            coordinates: f.coordinates,
          });
          kit.layer({
            id,
            type: "raster",
            source: id,
            paint: {
              "raster-opacity": 0,
              "raster-fade-duration": 0,
              "raster-resampling": "linear",
            },
          });
        }),
      );
      if (!weeks) return;
      const c = kit.m.getCanvas();
      const stack =
        c.clientHeight > c.clientWidth ||
        c.clientWidth / Math.max(1, c.clientHeight) < 1.3;
      const cam = kit.fit(
        CONUS,
        stack
          ? { top: 0.2, bottom: 0.2, left: 0.03, right: 0.03 }
          : { top: 0.2, bottom: 0.18, left: 0.02, right: 0.36 },
      );
      kit.shot({
        ...cam,
        zoom: cam.zoom + 0.05,
        pitch: ctx.tier === "low" ? 4 : 16,
        bearing: -2,
      });
      if (push) {
        const m = kit.m;
        const cc = m.getCenter();
        window.__sswxHome = {
          center: [cc.lng, cc.lat],
          zoom: m.getZoom(),
          pitch: m.getPitch(),
          bearing: m.getBearing(),
        };
      }
      ctx.done();
      return () => {
        if (push) delete window.__sswxHome;
      };
    },
    [weeks, push],
  );

  // Every frame: each day's layer, and the slow push in when the owner asks for it.
  const lastCam = useRef("");
  useClipLoop((sec) => {
    const m = ctx.map as unknown as MapLike | null;
    if (!m || !weeks) return;
    const t = sec % (B.total + HOLD);
    const { i, lt } = weekPart(t, B, kinds.length);
    const last = kinds.length - 1;
    weeks.forEach((wk, wi) => {
      if (!wk) return;
      const n = wk.frames.length;
      const fade =
        wi === i || (i === -1 && wi === last)
          ? 1
          : wi === i - 1
            ? 1 - smooth(clamp01(lt / (B.intro * 0.9)))
            : 0;
      const p =
        i === -1 || wi < i
          ? n
          : wi === i
            ? n * clamp01((lt - B.intro) / B.build)
            : 0;
      for (let d = 0; d < n; d++) {
        let o = smooth(dayShown(p, d));
        if (d < n - 1 && dayShown(p, d + 1) >= 1) o = 0;
        const v = Math.round(o * fade * 0.94 * 1000) / 1000;
        const id = `w7-${wk.kind}-${d}`;
        // A basemap swap re-adds the layers at their first opacity: ask the map, not a cache.
        if (!m.getLayer(id) || m.getPaintProperty(id, "raster-opacity") === v)
          continue;
        m.setPaintProperty(id, "raster-opacity", v);
      }
    });
    const home = window.__sswxHome;
    if (!push || !home) return;
    const wk = i === -1 ? weeks[last] : weeks[i];
    const peakAt = B.intro + B.build;
    let z = 0;
    let k = 0;
    if (i === -1) z = 0.3 * (1 - smooth(clamp01(lt / 1.2)));
    else {
      const grow = 0.3 * smooth(clamp01((lt - B.intro) / B.build));
      const back = i > 0 ? 0.3 * (1 - smooth(clamp01(lt / B.intro))) : 0;
      z = Math.max(grow, back);
      k =
        smooth(span(lt, peakAt, B.peak * 0.45)) *
        (1 - smooth(span(lt, peakAt + B.peak, 0.9)));
    }
    const to = wk?.max ? [wk.max.lon, wk.max.lat] : home.center;
    const cam: Cam = {
      center: [
        lerp(home.center[0], to[0], 0.65 * k),
        lerp(home.center[1], to[1], 0.65 * k),
      ],
      zoom: home.zoom + z + 0.55 * k,
      pitch: home.pitch,
      bearing: home.bearing,
    };
    const key = `${cam.center[0].toFixed(4)},${cam.center[1].toFixed(4)},${cam.zoom.toFixed(3)}`;
    if (key === lastCam.current) return;
    lastCam.current = key;
    m.jumpTo(cam);
  }, !!weeks);

  const draw = (h: HudCtx) => {
    const m = ctx.map as unknown as MapLike | null;
    const { g, w, h: H, u } = h;
    const hd = document
      .querySelector("[data-tv-title]")
      ?.getBoundingClientRect();
    const box = g.canvas.getBoundingClientRect();
    const L = layout(
      h,
      hd && hd.height > 0
        ? { bottom: hd.bottom - box.top, right: hd.right - box.left }
        : null,
    );
    const edge = tvc(colors, "tv:vid:edge");
    const ink = h.ink;
    if (!weeks) return;
    if (none || error) {
      glass(h, L.m, H / 2 - 70 * u, w - 2 * L.m, 140 * u, { edge });
      text(
        h,
        "This week's rain and snow maps aren't built yet.",
        w / 2,
        H / 2 + 12 * u,
        {
          size: 34,
          color: ink,
          face: "body",
          align: "center",
          max: w - 4 * L.m,
        },
      );
      return;
    }
    const t = h.sec % (B.total + HOLD);
    const { i, lt } = weekPart(t, B, kinds.length);
    const end = i === -1;
    const wi = end ? kinds.length - 1 : i;
    const wk = weeks[wi];
    const kind = kinds[wi];
    const ramp = ramps[kind];
    const acc = kind === "rain" ? mk.flood : mk.snow;
    const peakAt = B.intro + B.build;
    const listAt = peakAt + B.peak;
    const n = wk?.frames.length ?? 1;
    const p = end ? n : n * clamp01((lt - B.intro) / B.build);
    const P = (ll: LL) =>
      m ? m.project([ll.lon, ll.lat]) : { x: -1e4, y: -1e4 };
    const onScreen = (q: Pt) =>
      q.x > -40 && q.x < w + 40 && q.y > -40 && q.y < H + 40;

    // Depth: a soft vignette, deeper while the title speaks and at the end.
    const deep =
      0.3 +
      (i === 0 ? 0.25 * (1 - smooth(span(lt, 0.2, B.intro))) : 0) +
      (end ? 0.32 * smooth(span(lt, 0, 0.7)) : 0);
    const v = g.createRadialGradient(
      w / 2,
      H * 0.5,
      Math.min(w, H) * 0.28,
      w / 2,
      H * 0.5,
      Math.max(w, H) * 0.78,
    );
    v.addColorStop(0, "rgba(2,4,10,0)");
    v.addColorStop(1, `rgba(2,4,10,${deep.toFixed(3)})`);
    g.fillStyle = v;
    g.fillRect(0, 0, w, H);
    // The top spot's spotlight: everything else dims while it is called out.
    const maxQ = wk?.max && m && !end ? P(wk.max) : null;
    const spot = maxQ
      ? smooth(span(lt, peakAt, 0.5)) *
        (lt < listAt ? 1 : 1 - smooth(span(lt, listAt, 0.6)))
      : 0;
    if (maxQ && spot > 0) {
      const sg = g.createRadialGradient(
        maxQ.x,
        maxQ.y,
        70 * u,
        maxQ.x,
        maxQ.y,
        Math.max(w, H) * 0.7,
      );
      sg.addColorStop(0, "rgba(2,4,10,0)");
      sg.addColorStop(0.25, `rgba(2,4,10,${(0.4 * spot).toFixed(3)})`);
      sg.addColorStop(1, `rgba(2,4,10,${(0.55 * spot).toFixed(3)})`);
      g.fillStyle = sg;
      g.fillRect(0, 0, w, H);
    }
    // The title block (under this canvas) stays clear of the shade, fading back in below it.
    if (L.head > 0) {
      g.save();
      g.globalCompositeOperation = "destination-out";
      const clear = g.createLinearGradient(0, 0, 0, L.head + 60 * u);
      clear.addColorStop(0, "rgba(0,0,0,1)");
      clear.addColorStop(L.head / (L.head + 60 * u), "rgba(0,0,0,1)");
      clear.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = clear;
      g.fillRect(0, 0, w, L.head + 60 * u);
      g.restore();
    }

    // Falling rain or snow while the week builds, faint, thicker as the totals pile up.
    if (!end && wk && lt > B.intro && lt < listAt) {
      const k =
        smooth(span(lt, B.intro, 0.6)) *
        (1 - smooth(span(lt, peakAt - 0.4, 0.8)));
      const r = seeded(kind === "rain" ? 11 : 23);
      g.save();
      g.globalCompositeOperation = "lighter";
      const count = kind === "rain" ? 90 : 70;
      for (let j = 0; j < count; j++) {
        const x0 = r() * w;
        const sp = kind === "rain" ? 0.9 + r() * 0.5 : 0.12 + r() * 0.1;
        const y = ((r() * H + h.sec * sp * H) % (H + 60 * u)) - 30 * u;
        const a = (0.05 + r() * 0.1) * k;
        if (kind === "rain") {
          g.strokeStyle = alpha(acc, a);
          g.lineWidth = 1.4 * u;
          g.beginPath();
          g.moveTo(x0 + y * 0.12, y);
          g.lineTo(x0 + y * 0.12 + 5 * u, y + 34 * u);
          g.stroke();
        } else {
          const x = x0 + Math.sin(h.sec * 0.9 + j) * 18 * u;
          g.fillStyle = alpha(acc, a * 2);
          g.beginPath();
          g.arc(x, y, (1.4 + r() * 2.2) * u, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.restore();
    }

    // The reports, popping in as they came in.
    let reportsIn = 0;
    if (wk && m && !end && lt > B.intro) {
      g.save();
      for (const rp of wk.reports) {
        if (p < rp.p + 0.05) continue;
        reportsIn++;
        const q = P(rp);
        if (!onScreen(q)) continue;
        const age = ((p - rp.p - 0.05) / n) * B.build;
        const ring = clamp01(age / 0.7);
        if (ring < 1) {
          g.strokeStyle = alpha(acc, 0.8 * (1 - ring));
          g.lineWidth = 2 * u;
          g.beginPath();
          g.arc(q.x, q.y, (4 + 22 * ease(ring)) * u, 0, Math.PI * 2);
          g.stroke();
        }
        g.fillStyle = alpha(acc, 0.9);
        g.beginPath();
        g.arc(
          q.x,
          q.y,
          (wk.reports.length > 300 ? 2.2 : 3.6) * u,
          0,
          Math.PI * 2,
        );
        g.fill();
      }
      g.restore();
    } else if (wk && end) reportsIn = wk.reports.length;

    // The top spot: everything else dims, a ring draws around it and a card calls out its total.
    if (wk?.max && m && !end && lt >= peakAt - 0.1) {
      const q = P(wk.max);
      const inPeak = lt < listAt;
      const draw = clamp01(span(lt, peakAt + 0.1, 0.7));
      const fadeRing = inPeak ? 1 : 1 - 0.55 * smooth(span(lt, listAt, 0.6));
      g.save();
      g.strokeStyle = alpha(mk.max, 0.95 * fadeRing);
      g.lineWidth = 3.4 * u;
      g.shadowColor = mk.max;
      g.shadowBlur = 16 * u;
      g.beginPath();
      g.arc(
        q.x,
        q.y,
        26 * u,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * ease(draw),
      );
      g.stroke();
      for (let j = 0; j < 2; j++) {
        const pk = (h.sec * 0.8 + j * 0.5) % 1;
        g.strokeStyle = alpha(mk.max, 0.5 * (1 - pk) * draw * fadeRing);
        g.lineWidth = 2 * u;
        g.beginPath();
        g.arc(q.x, q.y, (26 + 60 * pk) * u, 0, Math.PI * 2);
        g.stroke();
      }
      g.fillStyle = alpha(mk.max, fadeRing);
      g.beginPath();
      g.arc(q.x, q.y, 5 * u, 0, Math.PI * 2);
      g.fill();
      g.restore();
      sparks(h, q.x, q.y, lt - (peakAt + 0.75), {
        seed: 5,
        color: mk.max,
        n: 30,
        reach: 150,
      });
      if (inPeak) {
        const ck = pop(clamp01(span(lt, peakAt + 0.55, 0.5)));
        if (ck > 0) {
          const cw = Math.min(520 * u, w - 2 * L.m);
          const chh = 176 * u;
          const right = q.x < w * 0.55;
          let cx = right ? q.x + 56 * u : q.x - 56 * u - cw;
          cx = Math.min(Math.max(cx, L.m), w - L.m - cw);
          let cy = q.y - chh / 2;
          cy = Math.min(
            Math.max(cy, L.stack ? L.trackY + 110 * u : 200 * u),
            H - L.m - chh - (L.stack ? L.legH + 20 * u : 0),
          );
          g.save();
          g.globalAlpha = clamp01(ck);
          g.translate(cx + cw / 2, cy + chh / 2);
          g.scale(0.9 + 0.1 * ck, 0.9 + 0.1 * ck);
          g.translate(-(cx + cw / 2), -(cy + chh / 2));
          // A thin leader from the ring to the card.
          g.strokeStyle = alpha(mk.max, 0.8);
          g.lineWidth = 2 * u;
          g.beginPath();
          g.moveTo(q.x + (right ? 28 : -28) * u, q.y);
          g.lineTo(right ? cx : cx + cw, cy + chh / 2);
          g.stroke();
          glass(h, cx, cy, cw, chh, { edge: mk.max, glow: 24 });
          text(h, WORDS[kind].most, cx + 28 * u, cy + 44 * u, {
            size: 22,
            color: mk.max,
            face: "mono",
            weight: 700,
            track: 3,
          });
          const val = wk.max.in * smooth(clamp01(span(lt, peakAt + 0.5, 1.1)));
          text(h, inches(val), cx + 26 * u, cy + 116 * u, {
            size: 74,
            color: ink,
            glow: alpha(mk.max, 0.6),
          });
          text(h, wk.max.near, cx + 28 * u, cy + 152 * u, {
            size: 26,
            color: alpha(ink, 0.82),
            face: "body",
            max: cw - 56 * u,
          });
          g.restore();
          sweep(h, cx, cy, cw, chh, span(lt, peakAt + 0.9, 0.8), {
            color: mk.max,
            a: 0.3,
            r: 22,
          });
        }
      }
      flash(h, h.sec - lt + peakAt + 0.7, mk.max, 0.5, 0.22);
    }

    // The top five places: pins on the map and a card that counts them up.
    if (wk && !end && lt >= listAt - 0.2 && wk.top.length) {
      const lk =
        smooth(span(lt, listAt, 0.5)) *
        (1 - smooth(span(lt, listAt + B.list - 0.45, 0.45)));
      const top = wk.top;
      const best = top[0].total || 1;
      if (m)
        top.forEach((pl, j) => {
          const at = listAt + 0.35 + j * 0.2;
          const pk = pop(clamp01(span(lt, at, 0.45)));
          if (pk <= 0) return;
          const q = P(pl);
          if (!onScreen(q)) return;
          g.save();
          g.globalAlpha = clamp01(pk) * lk;
          g.fillStyle = colorFor(pl.total, ramp);
          g.strokeStyle = "rgba(2,4,10,0.9)";
          g.lineWidth = 3 * u;
          g.beginPath();
          g.arc(q.x, q.y, 17 * u * pk, 0, Math.PI * 2);
          g.fill();
          g.stroke();
          g.restore();
          text(h, String(j + 1), q.x, q.y + 8 * u, {
            size: 22,
            color: "#05080f",
            align: "center",
            weight: 900,
          });
          sparks(h, q.x, q.y, lt - at, {
            seed: 31 + j,
            color: colorFor(pl.total, ramp),
            n: 12,
            reach: 60,
            life: 0.7,
          });
        });
      if (lk > 0) {
        const { listX: x, listY: y, listW: cw, listH: chh, rowH } = L;
        g.save();
        g.globalAlpha = lk;
        glass(h, x, y, cw, chh, { edge, glow: 18 });
        text(
          h,
          kind === "rain" ? "TOP 5 PLACES, RAIN" : "TOP 5 PLACES, SNOW",
          x + 28 * u,
          y + 54 * u,
          { size: 34, color: ink, track: 1 },
        );
        text(h, "INCHES", x + cw - 28 * u, y + 52 * u, {
          size: 20,
          color: alpha(ink, 0.6),
          face: "mono",
          align: "right",
          track: 2,
        });
        top.forEach((pl, j) => {
          const at = listAt + 0.35 + j * 0.2;
          const rk = smooth(clamp01(span(lt, at, 0.45)));
          if (rk <= 0) return;
          const ry = y + 92 * u + j * rowH;
          const ox = (1 - rk) * 60 * u;
          g.save();
          g.globalAlpha = lk * rk;
          const col = colorFor(pl.total, ramp);
          g.fillStyle = col;
          g.beginPath();
          g.arc(x + 46 * u + ox, ry + rowH / 2, 17 * u, 0, Math.PI * 2);
          g.fill();
          text(h, String(j + 1), x + 46 * u + ox, ry + rowH / 2 + 8 * u, {
            size: 22,
            color: "#05080f",
            align: "center",
            weight: 900,
          });
          const nameX = x + 78 * u + ox;
          const valW = 150 * u;
          text(h, `${pl.name}, ${pl.st}`, nameX, ry + rowH / 2 - 2 * u, {
            size: L.short ? 26 : 29,
            color: ink,
            face: "body",
            weight: 600,
            max: cw - (nameX - x) - valW - 24 * u,
          });
          const barW =
            (cw - (nameX - x) - valW - 28 * u) *
            (pl.total / best) *
            ease(clamp01(span(lt, at + 0.1, 0.7)));
          rr(
            g,
            nameX,
            ry + rowH / 2 + 10 * u,
            Math.max(2 * u, barW),
            8 * u,
            4 * u,
          );
          g.fillStyle = col;
          g.fill();
          const val = pl.total * smooth(clamp01(span(lt, at + 0.1, 0.8)));
          text(h, inches(val), x + cw - 28 * u, ry + rowH / 2 + 14 * u, {
            size: L.short ? 38 : 42,
            color: ink,
            align: "right",
          });
          g.restore();
        });
        g.restore();
      }
    }

    // The leader so far and the report count, while the week builds.
    if (wk && !end && lt > B.intro + 0.2 && lt < listAt) {
      const ck =
        smooth(span(lt, B.intro + 0.2, 0.5)) *
        (1 - smooth(span(lt, listAt - 0.5, 0.5)));
      const lead = leaderAt(wk.meta.cities, wk.picks, p);
      if (ck > 0 && lead) {
        const { chipX: x, chipY: y, chipW: cw } = L;
        const chh = 104 * u;
        g.save();
        g.globalAlpha = ck;
        glass(h, x, y, cw, chh, { edge: acc, r: 20 });
        text(h, "MOST SO FAR", x + 26 * u, y + 36 * u, {
          size: 20,
          color: acc,
          face: "mono",
          weight: 700,
          track: 3,
        });
        const valW = 170 * u;
        text(
          h,
          `${lead.place.name}, ${lead.place.st}`,
          x + 26 * u,
          y + 78 * u,
          {
            size: 32,
            color: ink,
            face: "body",
            weight: 600,
            max: cw - valW - 60 * u,
          },
        );
        text(h, inches(lead.v), x + cw - 26 * u, y + 76 * u, {
          size: 54,
          color: ink,
          align: "right",
          glow: alpha(colorFor(lead.v, ramp), 0.7),
        });
        if (reportsIn > 0)
          text(
            h,
            `${reportsIn} ${reportsIn === 1 ? WORDS[kind].reports.slice(0, -1) : WORDS[kind].reports}`,
            x + cw - 26 * u,
            y + 30 * u,
            { size: 20, color: alpha(ink, 0.66), face: "mono", align: "right" },
          );
        g.restore();
      }
    }

    // The legend: the ramp as a lit bar with its ticks.
    const legK = end
      ? 1 - smooth(span(lt, 0, 0.5))
      : smooth(span(lt, 0.25, 0.6)) *
        (L.short && lt >= listAt - 0.2
          ? 1 - smooth(span(lt, listAt - 0.2, 0.4))
          : 1);
    if (legK > 0) {
      const { legX: x, legY: y, legW: lw, legH: lh } = L;
      const ticks = TICKS[kind];
      const max = ticks[ticks.length - 1];
      g.save();
      g.globalAlpha = legK;
      glass(h, x, y, lw, lh, { edge, r: 18 });
      text(h, WORDS[kind].unit, x + 24 * u, y + 34 * u, {
        size: 19,
        color: alpha(ink, 0.75),
        face: "mono",
        weight: 700,
        track: 2,
      });
      const bx = x + 24 * u;
      const bw = lw - 48 * u;
      const by = y + 50 * u;
      const gr = g.createLinearGradient(bx, 0, bx + bw, 0);
      for (const s of ramp)
        if (s.at <= max) gr.addColorStop(clamp01(tickAt(s.at, max)), s.color);
      rr(g, bx, by, bw, 16 * u, 8 * u);
      g.fillStyle = gr;
      g.shadowColor = alpha(acc, 0.5);
      g.shadowBlur = 12 * u;
      g.fill();
      g.shadowBlur = 0;
      for (const tk of ticks) {
        const tx = bx + bw * tickAt(tk, max);
        text(
          h,
          `${tk}″`,
          Math.min(Math.max(tx, bx + 14 * u), bx + bw - 14 * u),
          by + 46 * u,
          { size: 20, color: alpha(ink, 0.8), face: "mono", align: "center" },
        );
      }
      g.restore();
    }

    // The day tracker: seven lit segments and the day's name.
    if (wk && !end) {
      const tk = smooth(span(lt, 0.15, 0.6));
      const { trackX: x, trackY: y, trackW: tw } = L;
      g.save();
      g.globalAlpha = tk;
      const segs = n;
      const gap = 8 * u;
      const sw = (tw - gap * (segs - 1)) / segs;
      const day = Math.min(segs - 1, Math.max(0, Math.ceil(p - 0.2) - 1));
      const building = lt > B.intro && p < segs;
      const part = kinds.length > 1 ? `${kind.toUpperCase()} · ` : "";
      const lbl =
        part +
        (segs === 1
          ? "THE WEEK"
          : lt <= B.intro
            ? `${segs} DAYS`
            : building
              ? `DAY ${day + 1} OF ${segs}`
              : `ALL ${segs} DAYS`);
      text(h, lbl, x, y + 34 * u, { size: 34, color: ink, track: 1 });
      text(
        h,
        building && segs > 1 ? wk.labels[day] : range(wk.meta).toUpperCase(),
        x + tw,
        y + 32 * u,
        {
          size: 22,
          color: alpha(ink, 0.75),
          face: "mono",
          align: "right",
          track: 1,
        },
      );
      for (let d = 0; d < segs; d++) {
        const sx = x + d * (sw + gap);
        const sy = y + 50 * u;
        rr(g, sx, sy, sw, 10 * u, 5 * u);
        g.fillStyle = "rgba(255,255,255,0.12)";
        g.fill();
        const f = segs === 1 ? clamp01(p) : dayShown(p, d);
        if (f > 0) {
          rr(g, sx, sy, sw * f, 10 * u, 5 * u);
          g.fillStyle = acc;
          g.shadowColor = acc;
          g.shadowBlur = 12 * u;
          g.fill();
          g.shadowBlur = 0;
        }
      }
      g.restore();
    }

    // "Both": the switch to the snow gets its own moment, a flash and a banner.
    if (!end) {
      if (i > 0) {
        flash(h, h.sec - lt + 0.05, acc, 0.5, 0.2);
        const bk = clamp01(span(lt, 0.05, 0.7));
        const out = 1 - smooth(span(lt, B.intro + 0.5, 0.5));
        if (bk > 0 && out > 0) {
          g.save();
          g.globalAlpha = out;
          const sh = g.createRadialGradient(
            w / 2,
            H * 0.45,
            0,
            w / 2,
            H * 0.45,
            w * 0.55,
          );
          sh.addColorStop(0, `rgba(2,4,10,${(0.6 * smooth(bk)).toFixed(3)})`);
          sh.addColorStop(1, "rgba(2,4,10,0)");
          g.fillStyle = sh;
          g.fillRect(0, H * 0.45 - w * 0.55, w, w * 1.1);
          riseText(h, "NOW, THE SNOW", w / 2, H * 0.47, bk, {
            size: L.stack ? 112 : 128,
            color: ink,
            align: "center",
            glow: alpha(acc, 0.8),
          });
          g.restore();
        }
      }
      if (!wk) {
        glass(h, L.m, H / 2 - 60 * u, w - 2 * L.m, 120 * u, { edge });
        text(
          h,
          `This week's ${kind} map isn't built yet.`,
          w / 2,
          H / 2 + 10 * u,
          { size: 32, color: ink, face: "body", align: "center" },
        );
      }
    }

    // The end card: the week in a few lines.
    if (end) {
      const ek = smooth(span(lt, 0.15, 0.6));
      const rows = weeks.filter((x): x is Week => !!x);
      const cw = Math.min(L.stack ? w - 2 * L.m : 980 * u, w - 2 * L.m);
      const block = 190 * u;
      const chh = 150 * u + rows.length * block + 70 * u;
      const cx = (w - cw) / 2;
      const cy = (H - chh) / 2;
      g.save();
      g.globalAlpha = ek;
      g.translate(0, (1 - ek) * 30 * u);
      glass(h, cx, cy, cw, chh, { edge, glow: 30 });
      text(h, "THE LAST 7 DAYS", cx + cw / 2, cy + 62 * u, {
        size: 26,
        color: edge,
        face: "mono",
        weight: 700,
        align: "center",
        track: 4,
      });
      const first = rows[0];
      if (first)
        text(h, range(first.meta), cx + cw / 2, cy + 116 * u, {
          size: 52,
          color: ink,
          align: "center",
        });
      rows.forEach((rw, j) => {
        const by = cy + 150 * u + j * block;
        const rk = smooth(clamp01(span(lt, 0.35 + j * 0.25, 0.6)));
        const a = rw.kind === "rain" ? mk.flood : mk.snow;
        g.save();
        g.globalAlpha = ek * rk;
        g.strokeStyle = alpha(edge, 0.3);
        g.lineWidth = 1.4 * u;
        g.beginPath();
        g.moveTo(cx + 36 * u, by + 10 * u);
        g.lineTo(cx + cw - 36 * u, by + 10 * u);
        g.stroke();
        text(
          h,
          rw.kind === "rain" ? "RAIN" : "SNOW",
          cx + 36 * u,
          by + 64 * u,
          { size: 40, color: a, glow: alpha(a, 0.5) },
        );
        const most = rw.max
          ? `${inches(rw.max.in * rk)} ${rw.kind === "rain" ? "wettest" : "snowiest"}`
          : "No total yet";
        text(h, most, cx + cw - 36 * u, by + 66 * u, {
          size: 44,
          color: ink,
          align: "right",
        });
        if (rw.max)
          text(h, rw.max.near, cx + cw - 36 * u, by + 102 * u, {
            size: 24,
            color: alpha(ink, 0.75),
            face: "body",
            align: "right",
            max: cw - 260 * u,
          });
        const tp = rw.top[0];
        const line = [
          tp ? `Top place ${tp.name}, ${tp.st} ${inches(tp.total)}` : null,
          rw.reports.length
            ? `${rw.reports.length} ${rw.reports.length === 1 ? WORDS[rw.kind].reports.slice(0, -1) : WORDS[rw.kind].reports}`
            : null,
        ]
          .filter(Boolean)
          .join(" · ");
        if (line)
          text(h, line, cx + 36 * u, by + 146 * u, {
            size: 25,
            color: alpha(ink, 0.85),
            face: "body",
            max: cw - 72 * u,
          });
        g.restore();
      });
      text(h, "WEATHER.SSWX.SPACE", cx + cw / 2, cy + chh - 34 * u, {
        size: 22,
        color: alpha(ink, 0.7),
        face: "mono",
        align: "center",
        track: 4,
      });
      g.restore();
      sweep(h, cx, cy + (1 - ek) * 30 * u, cw, chh, span(lt, 0.5, 0.9), {
        color: edge,
        a: 0.22,
        r: 22,
      });
    }
  };

  return <Hud draw={draw} />;
}
