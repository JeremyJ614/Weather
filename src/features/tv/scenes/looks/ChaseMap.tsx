"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CloudLightning,
  Cloudy,
  Flame,
  Gauge,
  MapPin,
  Navigation,
  Tornado,
  TriangleAlert,
  Wind,
} from "lucide-react";
import { loadCities } from "@/features/maps/RiskCities";
import {
  BANDS,
  BUST_STEPS,
  CAT_NAMES,
  bandIndex,
  bustStep,
  hailName,
} from "@/lib/chase/score";
import { pick } from "@/lib/colors/pick";
import { SPC_PALETTES } from "@/lib/colors/spc";
import { compassWord } from "@/lib/lightning/around";
import type { City } from "@/lib/map/cityLabels";
import { unproject } from "@/lib/map/usAlbers";
import { sunPosition } from "@/lib/sky/astro";
import type { Bulletin, FrontKind } from "@/lib/systems/core";
import { FRONT_KEY, sysDef } from "@/lib/systems/style";
import { HAZ, HAZARDS } from "@/lib/timing/calc";
import { tvc } from "@/lib/tv/colors";
import { sunDay } from "@/lib/weather/daylight";
import { CONUS, useColors, useFeed, useMapScene, useScene } from "../../core";
import { drawAreas } from "../Spc";
import { Empty, useDone } from "../PlaceKit";
import { alpha } from "../video/clip";
import { mix } from "../video/skyart";
import { type Win, clamp, skyAt } from "./art";
import {
  type At,
  type ChaseOut,
  HOUR,
  type Projected,
  type Target as Pick,
  US,
  away,
  bare,
  useMapPane,
} from "./chaseKit";
import {
  FRONT_NAME,
  beam,
  center,
  flag,
  front,
  leanOf,
  path,
  pathTimes,
  rings,
  smooth,
  spread,
  town,
} from "./chaseMarks";
import {
  Box,
  Stage,
  type Boxes,
  tone,
  useNow,
  useTitle,
  useZone,
} from "./Stage";
import s from "./Stage.module.css";
import d from "./ChaseMap.module.css";

type Areas = {
  data: { features: { properties: { i: number; pct?: number } }[] };
};
const INK = "#050812";
/** How far ahead the storms' path is drawn. */
const AHEAD = 3;
const MIX: Record<string, { name: string; Icon: typeof Flame }> = {
  cape: { name: "CAPE", Icon: Flame },
  shear: { name: "Shear", Icon: Wind },
  srh: { name: "Helicity", Icon: Tornado },
  lcl: { name: "Cloud base", Icon: Cloudy },
  ci: { name: "Storms", Icon: CloudLightning },
};

/** Towns a storm from this target would reach, soonest first: the biggest few, well apart. */
function ahead(t: Pick, cities: City[]) {
  if (!t.motion || t.motion.mph < 8) return [];
  const { mph, to } = t.motion;
  const a = (to * Math.PI) / 180;
  const kx = 69.1 * Math.cos((t.lat * Math.PI) / 180);
  const out: {
    name: string;
    at: [number, number];
    h: number;
    off: number;
  }[] = [];
  // Biggest places first, so the few kept are the ones people know.
  for (const [name, x, y] of cities) {
    const p = unproject(x, y);
    const dx = (p.lon - t.lon) * kx;
    const dy = (p.lat - t.lat) * 69.1;
    const along = dx * Math.sin(a) + dy * Math.cos(a);
    const off = dx * Math.cos(a) - dy * Math.sin(a);
    if (along < 8 || along > mph * AHEAD || Math.abs(off) > spread(along))
      continue;
    if (out.some((o) => Math.abs(o.h - along / mph) * mph < 24)) continue;
    out.push({ name, at: [p.lon, p.lat], h: along / mph, off });
    if (out.length === 3) break;
  }
  return out.sort((x, y) => x.h - y.h);
}

/** Today's deepest low and strongest high over the lower 48, each with a big city near it. */
function extremes(
  centers: Bulletin["centers"],
  cities: City[],
  colors: Record<string, string>,
) {
  const big = cities
    .slice(0, 300)
    .map(([name, x, y]) => ({ name, ...unproject(x, y) }));
  return (["L", "H"] as const).flatMap((kind) => {
    const [q] = centers
      .filter(
        (x) =>
          x.kind === kind &&
          x.lat > 25 &&
          x.lat < 49.5 &&
          x.lon > -125 &&
          x.lon < -67,
      )
      .sort((a, b) => (kind === "L" ? a.mb - b.mb : b.mb - a.mb));
    if (!q) return [];
    const far = (p: { lat: number; lon: number }) =>
      Math.hypot(
        p.lat - q.lat,
        (p.lon - q.lon) * Math.cos((q.lat * Math.PI) / 180),
      );
    const near = big.reduce<(typeof big)[0] | null>(
      (m, p) => (!m || far(p) < far(m) ? p : m),
      null,
    );
    const id = kind === "H" ? "systems:high" : "systems:low";
    return [{ ...q, near: near?.name, color: pick(colors, id, sysDef(id)) }];
  });
}

/** Where the live map sits: the whole width above the panels, or everything right of them. */
const paneOf = (box: Boxes, w: number, h: number): Win => {
  const m = box("map");
  const u = Math.min(w, h) / 1080;
  if (w > h * 1.3) {
    const x = Math.max(0, m.x - 170 * u);
    return { x, y: 0, w: w - x, h };
  }
  return { x: 0, y: 0, w, h: Math.min(h, m.y + m.h + 120 * u) };
};

/**
 * Storm Chasing Outlook, second design: the chase on one big live map. SPC's areas and tornado
 * odds, the surface fronts and drylines, both targets with their range rings, and the path storms
 * from the first one would take with the clock time at every hour and the towns in the way. The
 * numbers a chaser weighs sit around it: score, odds, ingredients, the day's timeline, bust risk.
 */
export default function ChaseMap() {
  const ctx = useScene();
  const colors = useColors();
  const room = useRef<{ pane: Win; free: Win; u: number }>(null);
  const { seat, onBoxes } = useMapPane((box, w, h) => {
    const free = box("map");
    if (!free.w) return null;
    const pane = paneOf(box, w, h);
    room.current = { pane, free, u: Math.min(w, h) / 1080 };
    return {
      ...pane,
      foot: w > h * 1.3 ? 0 : pane.y + pane.h - free.y - free.h,
      key: [free.x, free.y, free.w, free.h].map(Math.round).join(),
    };
  });
  const now = useNow(60_000);
  const { data, failed } = useFeed<ChaseOut>("/api/tv/chase", 900_000);
  const { data: spc, failed: spcFailed } = useFeed<Areas>(
    "/api/tv/spc?day=1&hazard=cat&intensity=0&prob=0",
    600_000,
  );
  const { data: torn } = useFeed<Areas>(
    "/api/tv/spc?day=1&hazard=torn&intensity=0&prob=0",
    600_000,
  );
  const { data: chart } = useFeed<Bulletin>("/api/storm-systems", 1_800_000);
  const [cities, setCities] = useState<City[]>([]);
  useEffect(() => {
    let live = true;
    void loadCities().then((c) => live && setCities(c));
    return () => {
      live = false;
    };
  }, []);

  const ts = useMemo(() => data?.targets ?? [], [data]);
  const t = ts[0] ?? null;
  const two = ts[1] ?? null;
  const at = t ?? US;
  const tz = useZone({ lat: at.lat, lon: at.lon, label: "" });
  const TC = [tvc(colors, "tv:chase:1"), tvc(colors, "tv:chase:2")];
  const towns = useMemo(() => (t ? ahead(t, cities) : []), [t, cities]);
  const lines = useMemo(
    () =>
      (chart?.fronts ?? [])
        // Only what the picture can show: the whole country on a quiet day.
        .filter(
          (f) =>
            !ts.length ||
            f.pts.some(([lon, lat]) =>
              ts.some(
                (x) => Math.abs(lon - x.lon) < 9 && Math.abs(lat - x.lat) < 7,
              ),
            ),
        )
        .map((f) => ({ ...f, pts: smooth(f.pts) })),
    [chart, ts],
  );
  useTitle(
    data && !t ? "No Chase Targets Today" : null,
    data
      ? t
        ? `SPC ${CAT_NAMES[t.spc.cat]?.toLowerCase() ?? ""} risk day: where to go and what to expect`
        : "Nothing worth the drive. The outlook is rebuilt every morning."
      : null,
  );

  const frontColor = (k: FrontKind) =>
    pick(colors, FRONT_KEY[k], sysDef(FRONT_KEY[k]));
  // The fronts are drawn over the map; their names are map labels, so they never cover another.
  useMapScene(
    (kit) => {
      if (!seat || !lines.length) return;
      const { u } = room.current!;
      kit.src("tvc-fronts", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: lines.map((f) => ({
            type: "Feature",
            properties: {
              name: FRONT_NAME[f.kind].toUpperCase(),
              color: mix(frontColor(f.kind), "#ffffff", 0.3),
            },
            geometry: { type: "LineString", coordinates: f.pts },
          })),
        },
      });
      kit.layer({
        id: "tvc-fronts-n",
        type: "symbol",
        source: "tvc-fronts",
        layout: {
          "symbol-placement": "line",
          "symbol-spacing": 420 * u,
          "text-field": ["get", "name"],
          "text-font": kit.bold(),
          "text-letter-spacing": 0.1,
          "text-size": Math.max(8, 18 * u),
          "text-offset": [0, 1.45],
        },
        paint: {
          "text-color": ["get", "color"],
          "text-halo-color": "rgba(3,5,12,0.92)",
          "text-halo-width": 2,
        },
      });
    },
    [lines, colors, seat],
  );

  // The towns' names are drawn over the map with their times; unseen twins on the map itself keep
  // its own labels out of their way.
  useMapScene(
    (kit) => {
      if (!seat || !towns.length || !t?.motion) return;
      const { u } = room.current!;
      const { to } = t.motion;
      kit.src("tvc-towns", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: towns.map((q) => {
            const [dx, dy] = leanOf(to, q.off);
            return {
              type: "Feature",
              properties: {
                name: `${q.name.toUpperCase()}\n00:00 PM`,
                a:
                  Math.abs(dx) > 0.42
                    ? dx > 0
                      ? "left"
                      : "right"
                    : dy > 0
                      ? "top"
                      : "bottom",
              },
              geometry: { type: "Point", coordinates: q.at },
            };
          }),
        },
      });
      kit.layer({
        id: "tvc-towns-n",
        type: "symbol",
        source: "tvc-towns",
        layout: {
          "text-field": ["get", "name"],
          "text-font": kit.bold(),
          "text-size": Math.max(8, 22 * u),
          "text-anchor": ["get", "a"],
          "text-allow-overlap": true,
        },
        paint: { "text-opacity": 0 },
      });
    },
    [towns, seat],
  );

  useMapScene(
    (kit) => {
      if (!seat || !chart?.centers.length) return;
      kit.src("tvc-centers", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: chart.centers.map((q) => ({
            type: "Feature",
            properties: {},
            geometry: { type: "Point", coordinates: [q.lon, q.lat] },
          })),
        },
      });
      kit.layer({
        id: "tvc-centers-n",
        type: "symbol",
        source: "tvc-centers",
        layout: {
          "text-field": "0000",
          "text-font": kit.bold(),
          "text-size": Math.max(8, 38 * room.current!.u),
          "text-allow-overlap": true,
        },
        paint: { "text-opacity": 0 },
      });
    },
    [chart, seat],
  );

  const ready = !!data && !!tz && !!seat && (!!spc || spcFailed);
  useDone(failed && !data);
  useMapScene(
    (kit) => {
      const r = room.current;
      if (!ready || !r) return;
      const { pane, free, u } = r;
      const ink = {
        "text-color": ["get", "fill"],
        "text-halo-color": "rgba(3,5,12,0.92)",
        "text-halo-width": 2,
      };
      const along = {
        "symbol-placement": "line",
        "symbol-spacing": 460 * u,
        "text-font": kit.bold(),
        "text-letter-spacing": 0.12,
        "text-size": Math.max(8, 20 * u),
      };
      if (spc) {
        drawAreas(
          kit,
          "tvc-spc",
          spc.data,
          "low",
          true,
          tvc(colors, "tv:spc:tstm"),
        );
        kit.layer({
          id: "tvc-spc-n",
          type: "symbol",
          source: "tvc-spc",
          layout: {
            ...along,
            "text-field": [
              "match",
              ["get", "i"],
              0,
              "THUNDERSTORMS",
              ...CAT_NAMES.slice(2).flatMap((n, i) => [
                i + 1,
                `${n.toUpperCase()} · LEVEL ${i + 1}`,
              ]),
              "",
            ],
            "text-offset": [0, -0.95],
          },
          paint: ink,
        });
      }
      // SPC's tornado odds, as dashed lines with their percent.
      const odds = torn?.data.features.filter(
        (f) => (f.properties.pct ?? 0) >= 2,
      );
      if (t && odds?.length) {
        const c = pick(colors, "timing:tornado", HAZ.tornado.color);
        kit.src("tvc-torn", {
          type: "geojson",
          data: { type: "FeatureCollection", features: odds },
        });
        for (const [id, col, w] of [
          ["a", "rgba(3,5,12,0.7)", 5.5],
          ["b", mix(c, "#ffffff", 0.35), 3],
        ] as [string, string, number][])
          kit.layer({
            id: `tvc-torn-${id}`,
            type: "line",
            source: "tvc-torn",
            paint: {
              "line-color": col,
              "line-width": Math.max(1.2, w * u * 1.5),
              "line-dasharray": id === "b" ? [2.4, 1.6] : [1, 0],
            },
          });
        kit.layer({
          id: "tvc-torn-n",
          type: "symbol",
          source: "tvc-torn",
          layout: {
            ...along,
            "text-field": [
              "concat",
              ["to-string", ["get", "pct"]],
              "% TORNADO",
            ],
            "text-offset": [0, 0.95],
          },
          paint: { ...ink, "text-color": mix(c, "#ffffff", 0.35) },
        });
      }
      const pad = {
        top: (free.y - pane.y) / pane.h,
        bottom: (pane.y + pane.h - free.y - free.h) / pane.h,
        left: (free.x - pane.x) / pane.w,
        right: (pane.x + pane.w - free.x - free.w) / pane.w,
      };
      if (t) {
        // A short map comes in closer, and leaves the outer ring to run past its edge.
        const near = free.h < 620 * u;
        const pts = ts
          .slice(0, 2)
          .flatMap((x, i) => [
            ...[0, 90, 180, 270].map((a) =>
              away(x, a, (i ? 34 : 56) * (near ? 0.62 : 1)),
            ),
            ...(i === 0 && x.motion
              ? [away(x, x.motion.to, x.motion.mph * (AHEAD - 0.4))]
              : []),
          ]);
        const lon = pts.map((p) => p[0]);
        const lat = pts.map((p) => p[1]);
        const cam = kit.fit(
          [
            Math.min(...lon),
            Math.min(...lat),
            Math.max(...lon),
            Math.max(...lat),
          ],
          {
            ...pad,
            top: pad.top + ((near ? 118 : 150) * u) / pane.h,
            bottom: pad.bottom + (24 * u) / pane.h,
          },
        );
        // The owner's tilt and turn for this screen; how close is set by the targets.
        const pitch = Math.min(ctx.view?.pitch ?? 42, 48);
        const bearing = ctx.view?.bearing ?? -6;
        kit.shot(
          { ...cam, zoom: cam.zoom - 0.24, pitch: pitch * 0.55, bearing: 5 },
          { ...cam, zoom: cam.zoom - pitch / 400, pitch, bearing },
          { fixed: true },
        );
      } else
        kit.shot(kit.fit(CONUS, { ...pad, top: pad.top + 0.02 }), undefined, {
          fixed: true,
        });
      ctx.done();
    },
    [ready, spc, torn, colors, seat, t?.place],
  );

  if (!data)
    return failed ? (
      <Empty
        title="No outlook yet"
        text="Today's chase outlook is not ready. It is rebuilt every morning."
      />
    ) : null;

  const bandColor = (i: number) =>
    pick(colors, `chase:band:${i}`, BANDS[i].color);
  const bi = Math.max(0, bandIndex(at.score));
  const c = bandColor(bi);
  const peak = t ? Date.parse(t.peak) : 0;
  const day = data.day ?? new Date(now ?? 0).toISOString().slice(0, 10);
  const down = sunDay(at.lat, at.lon, day).set?.getTime() ?? null;
  const clock = (ms: number, exact = false) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz ?? undefined,
      hour: "numeric",
      ...(exact && ms % HOUR ? { minute: "2-digit" } : {}),
    }).format(ms);
  /** When a storm that forms at the target's peak would be `h` hours down the path. */
  const reach = (h: number) =>
    clock(Math.round((peak + h * HOUR) / 600_000) * 600_000, true);
  const cat = (n: number) =>
    n > 0
      ? pick(colors, `spc:cat:${n - 1}`, SPC_PALETTES.cat[n - 1].color)
      : "#7d8597";

  const draw: Parameters<typeof Stage>[0]["draw"] = (h, box) => {
    const { g, w, h: H, u } = h;
    const m = box("map");
    if (!m.w) return;
    const P = paneOf(box, w, H);
    const wide = P.x > 0 || P.h >= H;
    const view: Win = {
      x: m.x + 6 * u,
      y: m.y + 6 * u,
      w: m.w - 12 * u,
      h: m.h - 12 * u,
    };
    const map = ctx.map as unknown as Projected | null;
    const here: At = (p) => {
      const q = map!.project!(p);
      return [P.x + q.x, P.y + q.y];
    };
    const key = box("key");
    const taken: Win[] = key.w ? [key] : [];
    g.save();
    g.beginPath();
    g.rect(P.x, P.y, P.w, P.h);
    g.clip();
    // A little shade at the edges, so the map sinks behind the title and the panels.
    const v = g.createLinearGradient(0, 0, 0, m.y + 60 * u);
    v.addColorStop(0, "rgba(4,7,15,0.72)");
    v.addColorStop(1, "rgba(4,7,15,0)");
    g.fillStyle = v;
    g.fillRect(P.x, 0, P.w, m.y + 60 * u);
    try {
      if (map?.project) {
        for (const f of lines) front(h, f, here, frontColor, view);
        if (t) path(h, t, here, c, AHEAD);
        ts.slice(0, 2).forEach((x, i) =>
          rings(h, x, here, TC[i], i ? [25] : [25, 50], i === 0, taken),
        );
        const spots = ts.slice(0, 2).map((x) => here([x.lon, x.lat]));
        spots.forEach((p, i) => {
          beam(h, i + 1, p, TC[i]);
          taken.push({
            x: p[0] - 30 * u,
            y: p[1] - 30 * u,
            w: 60 * u,
            h: 60 * u,
          });
        });
        // Close together, the two flags lean away from each other.
        const gap = spots[1] ? spots[1][0] - spots[0][0] : 1e9;
        const lean =
          (gap < 0 ? -1 : 1) *
          (1 - clamp((Math.abs(gap) - 260 * u) / (260 * u), 0, 1));
        ts.slice(0, 2).forEach((x, i) =>
          flag(h, i + 1, spots[i], {
            lean: i ? lean : -lean,
            name: bare(x.place),
            sub: `${Math.round(x.score)}/100 · PEAK ${clock(Date.parse(x.peak))}`,
            color: TC[i],
            keep: view,
            taken,
          }),
        );
        for (const q of towns)
          town(
            h,
            here(q.at),
            {
              name: q.name,
              time: reach(q.h),
              lean: leanOf(t!.motion!.to, q.off),
            },
            view,
            taken,
          );
        if (t)
          pathTimes(
            h,
            t,
            here,
            (k) => clock(peak + k * HOUR),
            AHEAD,
            view,
            taken,
          );
        // The deepest and strongest first, so they win a crowded spot.
        for (const x of [...(chart?.centers ?? [])].sort(
          (a, b) => Math.abs(b.mb - 1013) - Math.abs(a.mb - 1013),
        )) {
          const p = here([x.lon, x.lat]);
          const b = {
            x: p[0] - 40 * u,
            y: p[1] - 50 * u,
            w: 80 * u,
            h: 80 * u,
          };
          if (
            b.x < view.x ||
            b.x + b.w > view.x + view.w ||
            b.y < view.y ||
            b.y + b.h > view.y + view.h ||
            taken.some(
              (q) =>
                q.x < b.x + b.w &&
                b.x < q.x + q.w &&
                q.y < b.y + b.h &&
                b.y < q.y + q.h,
            )
          )
            continue;
          const id = x.kind === "H" ? "systems:high" : "systems:low";
          center(h, x, p, pick(colors, id, sysDef(id)));
          taken.push(b);
        }
      }
    } catch {
      /* the map is between styles */
    }
    g.restore();
    // The map fades into the panels' side of the picture.
    if (wide) {
      const e = g.createLinearGradient(P.x, 0, P.x + 210 * u, 0);
      e.addColorStop(0, INK);
      e.addColorStop(1, alpha(INK, 0));
      g.fillStyle = INK;
      g.fillRect(0, 0, P.x + 1, H);
      g.fillStyle = e;
      g.fillRect(P.x, 0, 210 * u, H);
      const f = g.createLinearGradient(0, m.y + m.h - 40 * u, 0, H);
      f.addColorStop(0, alpha(INK, 0));
      f.addColorStop(0.5, alpha(INK, 0.86));
      f.addColorStop(1, INK);
      g.fillStyle = f;
      g.fillRect(P.x, m.y + m.h - 40 * u, P.w, H);
    } else {
      const top = m.y + m.h - 46 * u;
      const e = g.createLinearGradient(0, top, 0, P.h);
      e.addColorStop(0, alpha(INK, 0));
      e.addColorStop(0.72, alpha(INK, 0.94));
      e.addColorStop(1, INK);
      g.fillStyle = e;
      g.fillRect(0, top, w, P.h - top + 1);
      g.fillStyle = INK;
      g.fillRect(0, P.h, w, H);
    }
    const lit = g.createRadialGradient(
      wide ? 0 : w / 2,
      H * 1.02,
      0,
      wide ? 0 : w / 2,
      H * 1.02,
      wide ? P.x + 190 * u : w * 0.8,
    );
    lit.addColorStop(0, alpha(c, 0.16));
    lit.addColorStop(1, alpha(c, 0));
    g.save();
    g.globalCompositeOperation = "lighter";
    g.fillStyle = lit;
    g.fillRect(0, wide ? 0 : m.y + m.h, wide ? P.x + 200 * u : w, H);
    g.restore();
  };

  const levels = [
    ...new Set((spc?.data.features ?? []).map((f) => f.properties.i)),
  ]
    .filter((i) => i > 0)
    .sort((a, b) => b - a);
  // The highest level anywhere today, from the map itself (it can change after the morning run).
  const top = !spc
    ? data.spcTop
    : levels.length
      ? levels[0] + 1
      : Math.min(1, spc.data.features.length);
  const peaks = t ? [] : extremes(chart?.centers ?? [], cities, colors);
  const stamp = /^(\d\d)(\d\d)(\d\d)Z$/.exec(chart?.valid ?? "");
  const drawn = stamp
    ? Date.UTC(
        Number(day.slice(0, 4)),
        Number(stamp[1]) - 1,
        Number(stamp[2]),
        Number(stamp[3]),
      )
    : null;
  const bust = bustStep(at.bust.pct);
  const mixes = [
    ...(t?.mix ?? []),
    ...(t?.ci != null
      ? [
          {
            id: "ci",
            v: Math.round(t.ci),
            unit: "%",
            k: t.ci / 100,
            word: "form nearby",
          },
        ]
      : []),
  ].filter((x) => MIX[x.id]);

  return (
    <Stage
      draw={draw}
      onBoxes={onBoxes}
      className={`${d.root} ${t ? "" : d.calm}`}
    >
      <Box name="map" className={d.map}>
        <div className={d.key} data-box="key" data-one-line>
          {levels.map((i) => (
            <span key={i}>
              <i style={{ background: cat(i + 1) }} />
              {CAT_NAMES[i + 1]}
            </span>
          ))}
          {drawn != null && lines.length > 0 && (
            <span>
              <i
                className={d.dash}
                style={{ background: frontColor("COLD") }}
              />
              Fronts at {clock(drawn)}
            </span>
          )}
          {t && <span>Rings: 25 and 50 miles</span>}
        </div>
      </Box>
      {t ? (
        <>
          <div className={`${s.glass} ${d.lead}`} style={tone(c)}>
            <div className={d.dial}>
              <svg viewBox="0 0 200 200" aria-hidden>
                {Array.from({ length: 50 }, (_, i) => (
                  <line
                    key={i}
                    x1="100"
                    y1={i % 5 ? 9 : 5}
                    x2="100"
                    y2="25"
                    stroke={
                      i * 2 < t.score
                        ? bandColor(Math.max(0, bandIndex(i * 2)))
                        : "rgb(255 255 255 / 0.16)"
                    }
                    transform={`rotate(${i * 5.4 - 132.3} 100 100)`}
                  />
                ))}
              </svg>
              <b>{Math.round(t.score)}</b>
              <small>Chase score</small>
            </div>
            <div className={d.who}>
              <small>
                <i style={{ background: TC[0] }}>1</i> {BANDS[bi].label}
              </small>
              <b data-long={bare(t.place).length > 12 || undefined}>
                {bare(t.place)}
              </b>
              <strong>{t.mode.mode}</strong>
              <em>
                {t.mode.flavor !== "n/a"
                  ? `${t.mode.flavor} type`
                  : "Not supercells"}
                {t.mode.hailIn > 0
                  ? `, hail to ${t.mode.hailIn}" (${hailName(t.mode.hailIn)})`
                  : ""}
              </em>
            </div>
            <div className={d.odds}>
              <small>SPC odds here</small>
              {HAZARDS.map((k) => {
                const v = k === "tornado" ? t.spc.torn : t.spc[k];
                return (
                  <div
                    key={k}
                    style={tone(pick(colors, `timing:${k}`, HAZ[k].color))}
                  >
                    <span>{HAZ[k].label}</span>
                    <i style={{ ["--v" as string]: Math.min(1, v / 60) }} />
                    <b>{v}%</b>
                  </div>
                );
              })}
            </div>
          </div>
          {mixes.length > 0 && (
            <div className={d.mix}>
              {mixes.map((x) => {
                const { name, Icon } = MIX[x.id];
                return (
                  <div key={x.id} className={s.glass} style={tone(TC[0])}>
                    <small>
                      <Icon aria-hidden /> {name}
                    </small>
                    <b>
                      {x.v.toLocaleString("en-US")}
                      <i>{x.unit}</i>
                    </b>
                    <u style={{ ["--v" as string]: x.k }} />
                    <em>{x.word}</em>
                  </div>
                );
              })}
            </div>
          )}
          <Day
            stops={ts
              .slice(0, 2)
              .map((x, i) => ({ n: i + 1, at: Date.parse(x.peak), c: TC[i] }))
              .filter((x) => Math.abs(x.at - peak) < 12 * HOUR)}
            down={down}
            now={now}
            spot={at}
            dusk={tvc(colors, "tv:sun:sunset")}
            clock={clock}
          />
          <div className={d.facts}>
            <div className={`${s.glass} ${s.cell}`} style={tone(TC[1])}>
              <small>
                <Navigation aria-hidden />{" "}
                {t.motion ? "Storm motion" : "Why here"}
              </small>
              {t.motion ? (
                <>
                  <b>
                    {Math.round(t.motion.mph)} <i>mph</i>
                    <Navigation
                      aria-hidden
                      className={d.arrow}
                      style={{ rotate: `${t.motion.to - 45}deg` }}
                    />
                  </b>
                  <em>
                    Moving {compassWord(t.motion.to)}
                    {t.motion.mph >= 45
                      ? ", hard to follow"
                      : t.motion.mph <= 25
                        ? ", easy to follow"
                        : ""}
                  </em>
                </>
              ) : (
                <em>{t.why[0]}</em>
              )}
            </div>
            <div
              className={`${s.glass} ${s.cell} ${d.towns}`}
              style={tone(mix(c, "#ffffff", 0.2))}
            >
              <small>
                <MapPin aria-hidden />{" "}
                {towns.length ? "In their path" : "Why here"}
              </small>
              {towns.length ? (
                towns.map((q) => (
                  <p key={q.name}>
                    <span>{q.name}</span>
                    <b>{reach(q.h)}</b>
                  </p>
                ))
              ) : (
                <em>{t.why[t.motion ? 0 : 1] ?? t.why[0]}</em>
              )}
            </div>
            <div className={`${s.glass} ${s.cell}`} style={tone(TC[0])}>
              <small>
                <TriangleAlert aria-hidden /> Bust risk
              </small>
              <b>
                {Math.round(t.bust.pct)}% <i>{BUST_STEPS[bust]}</i>
              </b>
              <em>{t.bust.reasons[0] ?? "No obvious way it fails."}</em>
            </div>
          </div>
          {two && (
            <div className={`${s.glass} ${d.two}`} style={tone(TC[1])}>
              <i>2</i>
              <div>
                <b>{bare(two.place)}</b>
                <em>{two.mode.mode}</em>
              </div>
              {HAZARDS.map((k) => (
                <span
                  key={k}
                  className={d.odd}
                  style={tone(pick(colors, `timing:${k}`, HAZ[k].color))}
                >
                  <b>{k === "tornado" ? two.spc.torn : two.spc[k]}%</b>{" "}
                  {HAZ[k].label.toLowerCase()}
                </span>
              ))}
              <span>
                <b>{Math.round(two.score)}</b> score
              </span>
              <span>
                <b>{clock(Date.parse(two.peak))}</b> peak
              </span>
              <span>
                <b>{Math.round(two.bust.pct)}%</b> bust
              </span>
            </div>
          )}
        </>
      ) : (
        <>
          <p className={`${s.glass} ${d.rest}`} style={tone(c)}>
            <b>Stay home today</b>
            No place in the country clears the bar for a chase. The map shows
            every area SPC is watching, with the fronts and pressure centers
            behind today&apos;s weather. The outlook looks again every morning.
          </p>
          <div className={d.calmFacts}>
            <div
              className={`${s.glass} ${s.cell}`}
              style={tone(top > 0 ? cat(top) : "#8fd0ff")}
            >
              <small>
                <TriangleAlert aria-hidden /> SPC&apos;s top level
              </small>
              <b>{CAT_NAMES[top] ?? "None"}</b>
              <em>{top > 1 ? `Level ${top - 1} of 5` : "No severe risk"}</em>
            </div>
            {peaks.map((q) => (
              <div
                key={q.kind}
                className={`${s.glass} ${s.cell}`}
                style={tone(q.color)}
              >
                <small>
                  <Gauge aria-hidden />{" "}
                  {q.kind === "L" ? "Deepest low" : "Strongest high"}
                </small>
                <b>
                  {q.mb} <i>mb</i>
                </b>
                <em>{q.near ? `Near ${q.near}` : ""}</em>
              </div>
            ))}
          </div>
        </>
      )}
    </Stage>
  );
}

/** The day as a strip of sky: when to be there, each target's peak, sunset, and where now is. */
function Day({
  stops,
  down,
  now,
  spot,
  dusk,
  clock,
}: {
  stops: { n: number; at: number; c: string }[];
  down: number | null;
  now: number | null;
  spot: Pick;
  dusk: string;
  clock: (ms: number, exact?: boolean) => string;
}) {
  const first = Math.min(...stops.map((x) => x.at));
  const lastOne = Math.max(...stops.map((x) => x.at), down ?? 0);
  const a = Math.floor((first - 4 * HOUR) / HOUR) * HOUR;
  const z = Math.ceil((lastOne + 1.6 * HOUR) / HOUR) * HOUR;
  const x = (ms: number) => ((ms - a) / (z - a)) * 100;
  const hours = Math.round((z - a) / HOUR);
  const sky = Array.from({ length: hours * 2 + 1 }, (_, i) => {
    const ms = a + (i * HOUR) / 2;
    const alt = sunPosition(new Date(ms), spot.lat, spot.lon).altitude;
    return `${skyAt(alt)[1]} ${x(ms).toFixed(1)}%`;
  });
  // In position an hour before the first storms.
  const there = first - HOUR;
  // Two peaks in the same hour share one mark.
  const peaks = stops.reduce<{ ns: number[]; at: number; c: string }[]>(
    (o, q) => {
      const same = o.find((p) => Math.abs(p.at - q.at) < 0.75 * HOUR);
      if (same) same.ns.push(q.n);
      else o.push({ ns: [q.n], at: q.at, c: q.c });
      return o;
    },
    [],
  );
  const near =
    peaks.length > 1 && Math.abs(peaks[0].at - peaks[1].at) < 2.2 * HOUR;
  return (
    <div className={`${s.glass} ${d.day}`} style={tone(stops[0].c)}>
      <div className={d.over}>
        {peaks.map((p) => (
          <span
            key={p.at}
            data-side={near ? (p.at === first ? "left" : "right") : undefined}
            style={tone(p.c, { left: `${x(p.at)}%` })}
          >
            <small>
              Target {p.ns.join(" and ")} peak{p.ns.length > 1 ? "s" : ""}
            </small>
            <b>{clock(p.at)}</b>
          </span>
        ))}
      </div>
      <div
        className={d.sky}
        style={{ background: `linear-gradient(90deg, ${sky.join(", ")})` }}
      >
        {Array.from({ length: hours - 1 }, (_, i) => a + (i + 1) * HOUR)
          .filter((ms) =>
            [...peaks.map((p) => p.at), now ?? 0].every(
              (q) => Math.abs(q - ms) > 0.45 * HOUR,
            ),
          )
          .map((ms) => (
            <em key={ms} style={{ left: `${x(ms)}%` }}>
              {clock(ms)
                .replace("12 PM", "Noon")
                .replace(/ [AP]M/, "")}
            </em>
          ))}
        {peaks.map((p) => (
          <i key={p.at} style={tone(p.c, { left: `${x(p.at)}%` })} />
        ))}
        {now != null && now > a && now < z && (
          <s style={{ left: `${x(now)}%` }} />
        )}
      </div>
      <div className={d.under}>
        <span
          data-side={down != null && down < there ? "right" : "left"}
          style={tone("#ffffff", { left: `${x(there)}%` })}
        >
          <small>Be there by</small>
          <b>{clock(there)}</b>
        </span>
        {down != null && (
          <span
            data-side={down < there ? "left" : "right"}
            style={tone(dusk, {
              left: `${x(down)}%`,
            })}
          >
            <small>Sunset</small>
            <b>{clock(Math.round(down / 60_000) * 60_000, true)}</b>
          </span>
        )}
      </div>
    </div>
  );
}
