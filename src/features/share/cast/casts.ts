import type { AnyMap } from "@/features/map/WeatherMap";
import type { Product } from "@/lib/radar/products";
import { tileUrl } from "@/lib/radar/products";
import { mosaicUrl } from "@/lib/radar/glide";
import { dbzRamp } from "@/lib/radar/n0q";
import { keyAt as keyAtNoaa, noaaValue, type NoaaMap } from "@/lib/radar/noaa";
import { NOAA_BOX, corners, drawNoaa } from "@/features/radar/useNoaa";
import { MODEL_CITIES } from "@/lib/models/cities";
import type { Site } from "@/features/replay/radar/level2/sites";
import type { Turn } from "@/features/radar/site/feed";
import { peakOf } from "@/features/radar/site/read";
import { beamFeet } from "@/lib/radar/live2";
import {
  inkSteps,
  siteKeyAt,
  siteStops,
  siteValue,
  type SiteMap,
} from "@/lib/radar/site";
import type { Colors } from "@/lib/colors/pick";
import { modelReel, radarReel } from "../reels";
import { areaName, echoMark, liveWarnings, nameSpot, readEchoes } from "./read";
import type { Cast, CastKey, Stat } from "./types";
import { inView } from "./view";

type Layers = {
  getStyle: () => { layers: { id: string }[] };
  getLayer: (id: string) => unknown;
  addSource: (id: string, s: unknown) => void;
  addLayer: (l: unknown, before?: string) => void;
  removeLayer: (id: string) => void;
  removeSource: (id: string) => void;
  setPaintProperty: (id: string, k: string, v: unknown) => void;
  on: (e: string, f: (x: { sourceId?: string }) => void) => void;
  off: (e: string, f: (x: { sourceId?: string }) => void) => void;
};
type Bounds = {
  getBounds: () => {
    getWest: () => number;
    getSouth: () => number;
    getEast: () => number;
    getNorth: () => number;
  } | null;
  isSourceLoaded: (id: string) => boolean;
  getSource: (id: string) => unknown;
};
const boxNow = (map: unknown) => {
  const b = (map as Bounds).getBounds();
  return b
    ? [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]
    : [-125, 24, -66, 50];
};
/** Polls until `ok` says yes (at most `ms`). */
async function until(ok: () => boolean, ms: number) {
  const end = performance.now() + ms;
  while (!ok() && performance.now() < end)
    await new Promise((r) => setTimeout(r, 60));
}

const RADAR_KEY: CastKey = {
  unit: "dBZ",
  colors: dbzRamp(5, 75, 36),
  ticks: [5, 15, 25, 35, 45, 55, 65, 75],
  words: ["Drizzle", "Light", "Moderate", "Heavy", "Hail"],
};
const keyAt = (dbz: number) => Math.max(0, Math.min(1, (dbz - 5) / 70));

/**
 * The loop's frames for a share: layers of its own where the page's sit, asking for tiles twice
 * as fine as the screen's, so rain keeps its edges at 2160 pixels. Only the frame being filmed
 * and its neighbors are on the map at once.
 */
function fineFrames(
  map: unknown,
  o: {
    url: (k: number) => string;
    count: number;
    max: number;
    opacity: number;
  },
) {
  const m = map as Layers & Bounds;
  const id = (k: number) => `cast-radar-${k}`;
  const on = new Set<number>();
  // A tile the feed refuses leaves a hole in the rain: that frame is asked for again.
  const holes = new Set<number>();
  const missed = (e: { sourceId?: string }) => {
    const k = Number(/^cast-radar-(\d+)$/.exec(e.sourceId ?? "")?.[1] ?? -1);
    if (k >= 0) holes.add(k);
  };
  m.on("error", missed);
  const load = (k: number) => {
    if (k < 0 || k >= o.count || on.has(k)) return;
    const order = m.getStyle().layers.map((l) => l.id);
    const top = order.findLastIndex((x) => /^(cast-)?radar-\d+$/.test(x));
    m.addSource(id(k), {
      type: "raster",
      tiles: [o.url(k)],
      tileSize: 128,
      maxzoom: o.max,
    });
    m.addLayer(
      {
        id: id(k),
        type: "raster",
        source: id(k),
        paint: {
          "raster-opacity": 0,
          "raster-opacity-transition": { duration: 0, delay: 0 },
          "raster-fade-duration": 0,
        },
      },
      order[top + 1],
    );
    on.add(k);
  };
  const drop = (k: number) => {
    if (m.getLayer(id(k))) m.removeLayer(id(k));
    if (m.getSource(id(k))) m.removeSource(id(k));
    on.delete(k);
  };
  const show = (k: number) => {
    load(k);
    load(k + 1);
    for (const j of [...on]) {
      if (Math.abs(j - k) > 1) drop(j);
      else m.setPaintProperty(id(j), "raster-opacity", j === k ? o.opacity : 0);
    }
  };
  const whole = (k: number) => !on.has(k) || m.isSourceLoaded(id(k));
  return {
    show,
    ready: async (k: number) => {
      await until(() => whole(k), 9000);
      for (let i = 0; i < 2 && holes.has(k); i++) {
        holes.delete(k);
        await new Promise((ok) => setTimeout(ok, 500));
        drop(k);
        show(k);
        await until(() => whole(k), 6000);
      }
    },
    clear: () => {
      m.off("error", missed);
      [...on].forEach(drop);
    },
  };
}

const CONUS = [-125, 24.4, -66.8, 49.6];

/** Live radar, MRMS and satellite. */
export async function radarCast(
  d: Parameters<typeof radarReel>[0] & {
    bust: number;
    /** The mosaic's own moments (ms), from the archive, instead of the page's frames. */
    moments?: number[];
  },
): Promise<Cast> {
  const reel = radarReel(d);
  const p: Product = d.prod;
  const now = Date.now();
  const url = (k: number) =>
    d.moments
      ? mosaicUrl(d.moments[k], "{z}", "{x}", "{y}")
      : tileUrl(p, d.bust, d.frames[k]);
  const fine = fineFrames(d.map, {
    url,
    count: d.frames.length,
    max: p.source === "iem" && !d.moments ? 10 : 8,
    opacity: d.opacity,
  });
  const box = boxNow(d.map);
  const area = areaName(box);
  const near =
    box[2] - box[0] < 9
      ? await nameSpot((box[1] + box[3]) / 2, (box[0] + box[2]) / 2).catch(
          () => null,
        )
      : null;
  const place = near?.name ? `${near.name} area` : area;
  // The Iowa mosaic and NOAA's backup of it are the only feeds whose colors are an exact scale.
  const exact = p.source === "iem";
  return {
    map: d.map as AnyMap,
    flag:
      p.group === "Satellite"
        ? "Live satellite"
        : p.group === "MRMS"
          ? "Live MRMS"
          : "Live radar",
    live: true,
    title: p.label,
    sub: [
      place,
      p.group === "Satellite"
        ? "GOES-East"
        : p.group === "MRMS"
          ? "Every radar merged"
          : p.source === "realearth"
            ? "Every radar merged"
            : "National radar mosaic",
    ]
      .filter(Boolean)
      .join("  ·  "),
    about: p.desc,
    key: exact
      ? RADAR_KEY
      : p.legend.length
        ? {
            colors: p.legend.map((l) => l.color),
            words: p.legend.map((l) => l.label),
          }
        : null,
    source:
      p.source === "iem"
        ? "NEXRAD mosaic: Iowa Environmental Mesonet"
        : p.source === "wms"
          ? "NOAA/NWS radar mosaic"
          : "SSEC RealEarth, UW–Madison",
    count: reel.count,
    at: reel.at,
    dwell: 620,
    time: (k) => new Date(now - d.age(d.frames[k]) * 60_000),
    tag: (k) => reel.label(k)[1],
    show: async (k) => {
      // The page's own frames step aside for the finer ones.
      await reel.show(-1);
      fine.show(k);
      return true;
    },
    ready: fine.ready,
    restore: () => {
      fine.clear();
      reel.restore();
    },
    read: exact
      ? async (k, view) => {
          const e = await readEchoes(
            (z, x, y) =>
              url(k)
                .replace("{z}", String(z))
                .replace("{x}", String(x))
                .replace("{y}", String(y)),
            view,
          ).catch(() => null);
          if (!e) return { stats: [], marks: [] };
          const pct = e.cover * 100;
          const cover: Stat = {
            k: "Rain or snow over",
            v: pct > 0 && pct < 1 ? "<1%" : `${Math.round(pct)}%`,
            sub: "of this view",
          };
          if (!e.dbz)
            return {
              stats: [
                { k: "Strongest echo", v: "None", sub: "nothing on radar" },
                cover,
              ],
              marks: [],
            };
          const mark = echoMark(e);
          return {
            stats: [
              {
                // A wide view's tiles skip pixels between the ones they show.
                k: e.fine ? "Strongest echo" : "Strongest shown",
                v: mark.text,
                sub: (await nameSpot(e.lat, e.lon).catch(() => null))?.text,
                color: mark.color,
                at: keyAt(e.dbz),
              },
              cover,
            ],
            marks: [mark],
          };
        }
      : undefined,
    focus: CONUS,
    warnings: p.group === "Satellite" ? undefined : liveWarnings,
  };
}

/**
 * One radar's own picture (7.2). Its layer paints every pixel from the scan itself, so the map
 * only has to be drawn again for each frame.
 */
export async function siteCast(
  d: Parameters<typeof radarReel>[0] & {
    m: SiteMap;
    colors?: Colors;
    site: Site;
    tilt: number;
    turns: Turn[];
    motion: [number, number];
    hold: (t: Turn | null) => void;
  },
): Promise<Cast> {
  const reel = radarReel(d);
  const { m, site } = d;
  const mp = d.map as {
    once: (e: string, f: () => void) => void;
    triggerRepaint: () => void;
  };
  const ticks =
    m.moment === "VEL"
      ? [100, 50, 0, 50, 100]
      : m.moment === "RHO"
        ? ["0.2", "", "", "", "1"]
        : [0, 15, 30, 45, 60, 75];
  return {
    map: d.map as AnyMap,
    flag: "Live radar",
    live: true,
    title: m.label,
    sub: [
      `${site.name}, ${site.state}`,
      site.id,
      `${d.tilt.toFixed(1)}° tilt`,
    ].join("  ·  "),
    about: m.desc,
    key: {
      unit: m.unit || undefined,
      colors: inkSteps(m, siteStops(m, d.colors)),
      ticks,
      ...(m.moment === "VEL" && { words: ["Toward the radar", "Away"] }),
    },
    source: `NOAA NEXRAD ${site.id}, drawn by SSWX`,
    count: d.turns.length,
    at: Math.min(d.at, d.turns.length - 1),
    dwell: 620,
    time: (k) => new Date(d.turns[k].at),
    tag: (k) => reel.label(k)[1],
    show: async (k) => {
      d.hold(d.turns[k]);
      return true;
    },
    ready: () =>
      new Promise((done) => {
        mp.once("render", () => done());
        mp.triggerRepaint();
        setTimeout(done, 500);
      }),
    restore: () => {
      d.hold(null);
      reel.restore();
    },
    ...(m.moment !== "RHO" && {
      read: async (k) => {
        const best = [1, -1]
          .map((sign) =>
            sign < 0 && m.moment !== "VEL"
              ? null
              : peakOf(d.turns[k], m, site, sign as 1 | -1),
          )
          .filter((p) => !!p)
          .map((p) => {
            const az = Math.atan2(
              (p.lon - site.lon) * Math.cos((site.lat * Math.PI) / 180),
              p.lat - site.lat,
            );
            return {
              ...p,
              v: m.relative
                ? p.v - d.motion[0] * Math.sin(az) - d.motion[1] * Math.cos(az)
                : p.v,
            };
          })
          .sort((a, b) => Math.abs(b.v) - Math.abs(a.v))[0];
        if (!best) return { stats: [], marks: [] };
        const near = await nameSpot(best.lat, best.lon).catch(() => null);
        return {
          stats: [
            {
              k: m.moment === "VEL" ? "Strongest wind" : "Strongest echo",
              v: siteValue(m, best.v),
              sub: near?.text,
              at: siteKeyAt(m, best.v),
            },
            {
              k: "Beam height there",
              v: `${(Math.round(beamFeet(best.miles, d.tilt) / 100) * 100).toLocaleString("en-US")} ft`,
              sub: `${Math.round(best.miles)} miles from the radar`,
            },
          ],
          marks: [],
        };
      },
    }),
  };
}

/**
 * A map drawn from NOAA's own MRMS files (lib/radar/noaa.ts): each frame is drawn again for the
 * share's own view, down to NOAA's half mile, and the strongest value in it is named.
 */
export async function noaaCast(
  d: Parameters<typeof radarReel>[0] & {
    m: NoaaMap;
    colors: string[];
    files: string[];
  },
): Promise<Cast> {
  const reel = radarReel(d);
  const { m } = d;
  const mp = d.map as Layers & Bounds;
  const at = Date.now();
  const area = areaName(boxNow(d.map));
  const id = (k: number) => `cast-noaa-${k}`;
  type Drawn = Awaited<ReturnType<typeof drawNoaa>>;
  const made = new Map<string, Promise<Drawn>>();
  const urls: string[] = [];
  /** The view with a little to spare, in quarter degrees. */
  const boxOf = () => {
    const [w, s, e, n] = boxNow(d.map);
    const q = (v: number, up: boolean) =>
      (up ? Math.ceil(v * 4) : Math.floor(v * 4)) / 4;
    return [
      Math.max(NOAA_BOX[0], q(w, false)),
      Math.max(NOAA_BOX[1], q(s, false)),
      Math.min(NOAA_BOX[2], q(e, true)),
      Math.min(NOAA_BOX[3], q(n, true)),
    ];
  };
  const draw = (k: number, box: number[]) => {
    const key = `${k}|${box}`;
    const had = made.get(key);
    if (had) return had;
    const p = drawNoaa(m, d.files[k], d.colors, box, 2400);
    made.set(key, p);
    p.catch(() => made.delete(key));
    return p;
  };
  const on = new Set<number>();
  const drop = (k: number) => {
    if (mp.getLayer(id(k))) mp.removeLayer(id(k));
    if (mp.getSource(id(k))) mp.removeSource(id(k));
    on.delete(k);
  };
  let last = "";
  return {
    map: d.map as AnyMap,
    flag: "Live MRMS",
    live: true,
    title: m.label,
    sub: [area, "NOAA's own data"].filter(Boolean).join("  ·  "),
    about: m.desc,
    key: {
      unit: m.unit === "/s" ? "1/s ×1000" : m.unit || undefined,
      colors: d.colors,
      // Every level, or every other one on a long scale.
      ticks: m.levels.map((l, i) => (m.levels.length > 9 && i % 2 ? "" : l)),
    },
    source: "NOAA MRMS, drawn by SSWX",
    count: reel.count,
    at: reel.at,
    dwell: 620,
    time: (k) => new Date(at - d.age(d.frames[k]) * 60_000),
    tag: (k) => reel.label(k)[1],
    show: async (k) => {
      const box = boxOf();
      const r = await draw(k, box).catch(() => null);
      if (!r) return false;
      await reel.show(-1);
      if (last !== String(box)) [...on].forEach(drop);
      last = String(box);
      if (!on.has(k)) {
        const url = URL.createObjectURL(r.png);
        urls.push(url);
        mp.addSource(id(k), { type: "image", url, coordinates: corners(box) });
        mp.addLayer({
          id: id(k),
          type: "raster",
          source: id(k),
          paint: {
            "raster-opacity": 0,
            "raster-opacity-transition": { duration: 0, delay: 0 },
            "raster-fade-duration": 0,
          },
        });
        on.add(k);
      }
      for (const j of on)
        mp.setPaintProperty(id(j), "raster-opacity", j === k ? d.opacity : 0);
      return true;
    },
    ready: (k) => until(() => !on.has(k) || mp.isSourceLoaded(id(k)), 6000),
    restore: () => {
      [...on].forEach(drop);
      urls.forEach((u) => URL.revokeObjectURL(u));
      reel.restore();
    },
    focus: CONUS,
    read: async (k) => {
      const r = await draw(k, boxOf()).catch(() => null);
      if (!r?.at || r.top === null || r.top < m.levels[0])
        return {
          stats: [{ k: m.lead, v: "None", sub: "nothing in this view" }],
          marks: [],
        };
      const color =
        d.colors[
          Math.round(keyAtNoaa(m.levels, r.top) * (d.colors.length - 1))
        ];
      const text = noaaValue(m, r.top);
      return {
        stats: [
          {
            k: m.lead,
            v: text,
            sub: (await nameSpot(r.at[0], r.at[1]).catch(() => null))?.text,
            color,
            at: keyAtNoaa(m.levels, r.top),
          },
          { k: "What it means", v: m.says(r.top) },
        ],
        marks: [{ lat: r.at[0], lon: r.at[1], text, color }],
      };
    },
    warnings: liveWarnings,
  };
}

/** The key's color for a value. */
const keyHex = (p: { colors: string[]; levels: number[] }, v: number) =>
  p.colors[Math.round((levelAt(p.levels, v) ?? 1) * (p.colors.length - 1))] ??
  "#ffffff";

/** Where a value sits on a key whose levels are evenly spaced but not even in value. */
export function levelAt(levels: (number | string)[], v: number) {
  const n = levels.map(Number);
  if (n.some(Number.isNaN) || n.length < 2) return undefined;
  if (v <= n[0]) return 0;
  for (let i = 1; i < n.length; i++)
    if (v <= n[i])
      return (i - 1 + (v - n[i - 1]) / (n[i] - n[i - 1] || 1)) / (n.length - 1);
  return 1;
}

/** Maps where the low end means as much as the high end. */
const BOTH =
  /tmp|dpt|hgt|mslp|thetae|rh\d|lapse|blftx|cin|vis|cldbase|lcl|fzlvl|vvel|feels|wchill|thick|irsat|lfc/;
/** Maps where the low end is the one that matters. */
const LOW = /blftx|cin|vis|cldbase|lcl|lfc|irsat/;

/** HRRR, RRFS, GFS, the Euro and the RRFS Ensemble. */
export function modelCast(
  d: Parameters<typeof modelReel>[0] & {
    param: { key: string; levels: number[]; kinds?: string[] };
    valid: (k: number) => Date;
    /** Resolves when the zoomed redraw of the frame on screen is in, where there is one. */
    crisp?: () => Promise<void>;
  },
): Cast {
  const reel = modelReel(d);
  const p = d.param;
  const unit = p.unit ? (/^[°%]/.test(p.unit) ? p.unit : ` ${p.unit}`) : "";
  const text = (v: number) =>
    `${String(v).replace("-", "−")}${/^°/.test(p.unit) ? "°" : unit}`;
  return {
    map: d.map as AnyMap,
    flag: `${d.model} forecast`,
    live: false,
    title: p.label,
    sub: [d.region === "CONUS" ? "United States" : d.region, `${d.run} run`]
      .filter(Boolean)
      .join("  ·  "),
    about: `${d.model} model guidance from ${d.by ?? "NOAA"}, drawn by SSWX.${d.credit ? ` ${d.credit}` : ""}`,
    key: p.kinds
      ? {
          // A map of kinds: a few steps of each kind's own colors over its name.
          colors: p.kinds.flatMap((_, n) =>
            [0.25, 0.5, 0.75].map(
              (at) =>
                p.colors[
                  n * p.levels.length + Math.round(at * (p.levels.length - 1))
                ],
            ),
          ),
          words: p.kinds,
        }
      : {
          unit: p.unit || undefined,
          colors: p.colors,
          ticks: p.levels,
        },
    source:
      d.by === "ECMWF"
        ? "© ECMWF open data, CC BY 4.0, modified. A forecast, not an observation"
        : `NOAA ${d.model}. A forecast, not an observation`,
    count: d.count,
    at: d.at,
    dwell: Math.max(300, Math.min(620, 15_000 / d.count)),
    time: d.valid,
    tag: (k) => d.label(k)[1],
    show: reel.show,
    ready: async (k) => {
      if (k === d.at) await d.crisp?.();
    },
    restore: reel.restore,
    focus: d.view,
    read: async (k, view) => {
      const vals = d.values(k);
      const seen = MODEL_CITIES.map(([name, lat, lon], i) => ({
        name,
        lat,
        lon,
        v: vals?.[i] ?? null,
      })).filter(
        (c): c is typeof c & { v: number } =>
          c.v !== null && inView(view, c.lon, c.lat),
      );
      if (seen.length < 2) return { stats: [], marks: [] };
      const by = [...seen].sort((a, b) => b.v - a.v);
      const hi = by[0];
      const lo = by[by.length - 1];
      if (hi.v === lo.v)
        return {
          stats: [
            {
              k: hi.v === 0 ? "In every city shown" : "Every city shown",
              v: hi.v === 0 ? "None" : text(hi.v),
            },
          ],
          marks: [],
        };
      const cell = (k: string, c: typeof hi): Stat => ({
        k,
        v: text(c.v),
        sub: c.name,
        at: levelAt(p.levels, c.v),
      });
      const both = BOTH.test(p.key);
      const top = LOW.test(p.key) ? lo : hi;
      const next = by[1];
      const on = by.filter((c) => c.v >= p.levels[0]).length;
      return {
        stats: [
          cell("Highest", hi),
          both
            ? cell("Lowest", lo)
            : next.v >= p.levels[0]
              ? cell("Next highest", next)
              : { k: "Everywhere else", v: "None", sub: "at the cities shown" },
        ],
        marks:
          both || on
            ? [
                {
                  lon: top.lon,
                  lat: top.lat,
                  name: top.name,
                  text: text(top.v),
                  color: keyHex(p, top.v),
                },
              ]
            : [],
      };
    },
  };
}
