"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { GeoJSONSource, Map as MaplibreMap } from "maplibre-gl";
import { CalendarDays, Crosshair, Plus, Undo2, X } from "lucide-react";
import { WeatherMap, type ReadyMap } from "@/features/map/WeatherMap";
import { creatorZone, zoneAt } from "@/features/replay/core/timezone";
import {
  routeLeg,
  straightLeg,
  type RouteLeg,
} from "@/features/replay/import/routing";
import {
  drawnTrack,
  localEpoch,
  MAX_DAY_OFFSET,
  MAX_STOPS,
  timeRoute,
  withStopDay,
  type DrawnRoute,
  type RouteStop,
} from "@/features/replay/import/route";
import { shiftDate } from "@/features/replay/import/drives";
import {
  compass,
  nearestOnTrack,
  retimeFrom,
  sightArrow,
  timeAlong,
  type SurveyTrack,
} from "@/features/replay/import/intercept";
import type { ParsedTrack } from "@/features/replay/import/types";
import { dayStorms, type DayStorms } from "@/features/replay/import/sources";
import { readDraft, saveDraft } from "./draft";
import s from "./ChaseLog.module.css";

const keyOf = (a: RouteStop, b: RouteStop) =>
  `${a.lon.toFixed(5)},${a.lat.toFixed(5)};${b.lon.toFixed(5)},${b.lat.toFixed(5)}`;
const EMPTY: GeoJSON.FeatureCollection = {
  type: "FeatureCollection",
  features: [],
};
const today = () => new Date().toLocaleDateString("en-CA");
const EFS = ["EFU", "EF0", "EF1", "EF2", "EF3", "EF4", "EF5"];
const KINDS = ["wind", "hail", "funnel", "tornado"] as const;
const longDay = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
const shortDay = (d: string, weekday = true) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
    ...(weekday ? { weekday: "short" } : {}),
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
/** Stops listed at once; a trip can have hundreds, and a phone shouldn't draw them all. */
const ROWS = 30;
const EF_RANK = Object.fromEntries(EFS.map((k, i) => [k, i]));

/** The survey's times beside each path: one label for the whole path, and one at each end. */
function trackTimes(tracks: DayStorms["tracks"]): GeoJSON.Feature[] {
  const own = creatorZone();
  return tracks.flatMap((t) => {
    if (t.timed === false || t.coords.length < 2) return [];
    const mid = t.coords[Math.floor(t.coords.length / 2)]!;
    const timeZone = own || zoneAt(mid[1], mid[0]) || "America/Chicago";
    const at = (x: number) =>
      new Date(x * 1000).toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        timeZone,
      });
    const point = (
      part: string,
      text: string,
      c: [number, number],
    ): GeoJSON.Feature => ({
      type: "Feature",
      properties: { part, text, ef: t.ef, order: -(EF_RANK[t.ef] ?? 0) },
      geometry: { type: "Point", coordinates: c },
    });
    const [a, b] = [at(t.start), at(t.end)];
    return [
      point("all", a === b ? a : `${a} – ${b}`, mid),
      point("start", `Start ${a}`, t.coords[0]!),
      point("end", `End ${b}`, t.coords[t.coords.length - 1]!),
    ];
  });
}

/** How near the pin a tornado has to have been to be offered as the one seen. */
const SIGHT_M = 30 * 1609.344;

/** The tornado spot for a pin: the one picked, or the nearest surveyed path's nearest point. */
function sighting(tracks: DayStorms["tracks"], stop: RouteStop) {
  const from =
    stop.intercept?.seen ?? ([stop.lat, stop.lon] as [number, number]);
  let best: {
    track: SurveyTrack & { timed?: boolean };
    along: number;
    point: [number, number];
    meters: number;
  } | null = null;
  for (const track of tracks) {
    const n = nearestOnTrack(track.coords, from);
    if (!best || n.meters < best.meters) best = { track, ...n };
  }
  if (!best || best.meters > (stop.intercept?.seen ? 800 : SIGHT_M))
    return null;
  const pin: [number, number] = [stop.lat, stop.lon];
  return {
    seen: best.point,
    ef: best.track.ef,
    // A survey with no time of its own can't say when; the chaser can.
    t: best.track.timed === false ? null : timeAlong(best.track, best.along),
    miles:
      nearestOnTrack(
        [
          [pin[1], pin[0]],
          [pin[1], pin[0]],
        ],
        best.point,
      ).meters / 1609.344,
    way: compass(pin, best.point),
  };
}
const fromDate = (o: number) =>
  o === 0
    ? "chase date"
    : `${Math.abs(o) === 1 ? "day" : `${Math.abs(o)} days`} ${o < 0 ? "before" : "after"}`;

/**
 * Draw a chase by hand (owner #18): tap the route on the map stop by stop, give the first
 * and last stops the times the chase began and ended (and any stop between a time you
 * remember), and the drive is timed and laid on the roads. The finished route goes through
 * the same survey lookup as a recorded track. Whatever date is set, that day's surveyed
 * tornado tracks and storm reports are drawn under the route (Fix-It #16): with `dateFirst`
 * the day is picked before the map opens, so the route is drawn among that day's storms.
 * A chase over several days gives each stop its own day; the date picked stays the one the
 * chase is filed under. One stop can be the Intercept Point, where the tornado was first
 * seen: the survey times that sight, and the rest of the route is timed from it.
 */
export function RouteBuilder({
  color,
  ef,
  report,
  dateFirst = false,
  initial,
  onDone,
}: {
  /** The chaser's track color on the replay. */
  color: string;
  /** Tornado track colors by rating, and storm report colors by kind. */
  ef: (k: string) => string;
  report: (k: string) => string;
  dateFirst?: boolean;
  /** A saved route opened to be changed; without one, an unfinished route comes back. */
  initial?: DrawnRoute;
  onDone: (track: ParsedTrack) => void;
}) {
  const [draft] = useState(() => (initial ? null : readDraft()));
  const [restored, setRestored] = useState(!!draft);
  const [date, setDate] = useState(
    initial?.date ?? draft?.date ?? (dateFirst ? "" : today()),
  );
  // Each day's storms, once loaded; `view` is the day shown when the route has several.
  const [loaded, setLoaded] = useState<Record<string, DayStorms | "error">>({});
  const [view, setView] = useState("");
  // The Intercept Point: whether the next tap picks the tornado spot, and what was retimed.
  const [picking, setPicking] = useState(false);
  const [note, setNote] = useState("");
  const [stops, setStops] = useState<RouteStop[]>(
    initial?.stops ?? draft?.stops ?? [],
  );
  const [roads, setRoads] = useState(initial?.roads ?? draft?.roads ?? true);
  // New stops go to the end, or after this one; and how many of a long list are shown.
  const [after, setAfter] = useState<number | null>(null);
  const [rows, setRows] = useState(ROWS);
  useEffect(() => {
    if (initial) return;
    const id = setTimeout(() => saveDraft({ date, roads, stops }), 400);
    return () => clearTimeout(id);
  }, [initial, date, roads, stops]);
  const [roadLegs, setRoadLegs] = useState<Record<string, RouteLeg>>({});
  const asked = useRef(new Set<string>());
  const map = useRef<MaplibreMap | null>(null);
  const [ready, setReady] = useState(false);

  const pairs = useMemo(
    () => stops.slice(1).map((b, i) => [stops[i], b] as const),
    [stops],
  );
  // Each leg follows the roads once a router answers; until then it is drawn straight.
  useEffect(() => {
    if (!roads) return;
    for (const [a, b] of pairs) {
      const k = keyOf(a, b);
      if (asked.current.has(k)) continue;
      asked.current.add(k);
      void routeLeg(a, b).then((l) => setRoadLegs((r) => ({ ...r, [k]: l })));
    }
  }, [pairs, roads]);
  const legs = pairs.map(([a, b]) =>
    roads ? (roadLegs[keyOf(a, b)] ?? null) : straightLeg(a, b),
  );
  const pending = legs.some((l) => l === null);
  const drawn = legs.map((l, i) => l ?? straightLeg(pairs[i][0], pairs[i][1]));
  const zone =
    creatorZone() ||
    (stops[0] && zoneAt(stops[0].lat, stops[0].lon)) ||
    "America/Chicago";
  const route = useMemo(
    () => timeRoute(stops, drawn, date, zone),
    // `drawn` is rebuilt every render; the legs it comes from are what change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stops, roadLegs, roads, date, zone],
  );

  const dates = [
    ...new Set([date, ...stops.map((p) => shiftDate(date, p.day ?? 0))]),
  ].sort();
  const many = dates.length > 1;
  const shown = dates.includes(view) ? view : date;
  const dayOf = (p: RouteStop) => shiftDate(date, p.day ?? 0);

  // The shown day's storms, nationwide, once per date.
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(shown) && shown <= today();
  const have = loaded[shown];
  useEffect(() => {
    if (!valid || have) return;
    const ac = new AbortController();
    const keep = (v: DayStorms | "error") =>
      setLoaded((c) => ({ ...c, [shown]: v }));
    dayStorms(shown, { signal: ac.signal })
      .then(keep)
      .catch((e) => {
        if ((e as Error).name !== "AbortError") keep("error");
      });
    return () => ac.abort();
  }, [shown, valid, have]);
  const storms = have && have !== "error" ? have : null;

  const offsets = Array.from(
    { length: MAX_DAY_OFFSET * 2 + 1 },
    (_, i) => i - MAX_DAY_OFFSET,
  ).filter((o) => {
    const d = shiftDate(date, o);
    return d <= today() && d >= "2011-01-01";
  });
  const mark = stops.findIndex((p) => p.intercept);
  const marked = mark >= 0 ? stops[mark]! : null;
  const around = marked
    ? [dayOf(marked), shiftDate(dayOf(marked), -1)]
    : ([] as string[]);
  const sightTracks = around.flatMap((d) => {
    const v = loaded[d];
    return v && v !== "error" ? v.tracks : [];
  });
  const sight = marked ? sighting(sightTracks, marked) : null;
  // The map's tap handler is set up once, so it reads what a tap means from here.
  const tap = useRef<{ tracks: SurveyTrack[] | null; after: number | null }>({
    tracks: null,
    after: null,
  });
  useEffect(() => {
    tap.current = {
      tracks: picking && marked ? (storms?.tracks ?? []) : null,
      after,
    };
  });

  const toggleSight = (i: number) => {
    setNote("");
    setPicking(false);
    setStops((q) =>
      q.map((x, j) => {
        const { intercept, ...rest } = x;
        return j === i && !intercept
          ? { ...rest, intercept: { seen: null, ef: "" } }
          : rest;
      }),
    );
    if (!stops[i]?.intercept) setView(dayOf(stops[i]!));
  };
  const timeFromSight = () => {
    if (!marked) return;
    const typed = marked.clock
      ? localEpoch(dayOf(marked), marked.clock, zone)
      : null;
    const t = sight?.t ?? typed;
    if (t === null || t === undefined) return;
    const kept = stops.map((x, j) =>
      j === mark && sight
        ? { ...x, intercept: { seen: sight.seen, ef: sight.ef } }
        : x,
    );
    const r = retimeFrom(kept, drawn, mark, t, date, zone);
    setStops(r.stops);
    setPicking(false);
    const others = r.changed.filter((n) => n !== mark).map((n) => n + 1);
    setNote(
      `Stop ${mark + 1} is ${time(t)}, when you first saw it.` +
        (others.length
          ? ` Updated stop${others.length === 1 ? "" : "s"} ${others.join(", ")} to fit.`
          : " Your other times already fit."),
    );
  };

  const setStopDay = (i: number, o: number) => {
    setStops((q) => withStopDay(q, i, o));
    setView(shiftDate(date, o));
  };

  // Draw the day's storms under the route, and frame them while no route is drawn yet.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const tracks = storms?.tracks ?? [];
    const reports = storms?.reports ?? [];
    (m.getSource("day-tracks") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: tracks.map((t) => ({
        type: "Feature",
        properties: { ef: t.ef },
        geometry: { type: "LineString", coordinates: t.coords },
      })),
    });
    (m.getSource("day-times") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: trackTimes(tracks),
    });
    (m.getSource("day-reports") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: [...reports]
        .sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind))
        .map((r) => ({
          type: "Feature",
          properties: { kind: r.kind },
          geometry: { type: "Point", coordinates: [r.lon, r.lat] },
        })),
    });
    if (stops.length || !storms) return;
    // Tornadoes first: they're where the chase was. Reports otherwise.
    const pts = tracks.length
      ? tracks.flatMap((t) => t.coords)
      : reports.map((r) => [r.lon, r.lat] as [number, number]);
    if (!pts.length) return;
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    m.fitBounds(
      [
        [Math.min(...xs) - 0.3, Math.min(...ys) - 0.3],
        [Math.max(...xs) + 0.3, Math.max(...ys) + 0.3],
      ],
      { padding: 36, maxZoom: 8, duration: 900 },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reframe only when the day changes
  }, [ready, storms]);

  // The map draws the route and its numbered stops.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    (m.getSource("rt-line") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: drawn.map((l, i) => ({
        type: "Feature",
        properties: {
          pending: legs[i] === null ? 1 : 0,
          other: dayOf(stops[i + 1]) === shown ? 0 : 1,
        },
        geometry: { type: "LineString", coordinates: l.geometry },
      })),
    });
    (m.getSource("rt-stops") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: stops.map((p, i) => ({
        type: "Feature",
        properties: {
          n: String(i + 1),
          mark: p.intercept ? 1 : 0,
          timed: p.clock ? 1 : 0,
          other: dayOf(p) === shown ? 0 : 1,
        },
        geometry: { type: "Point", coordinates: [p.lon, p.lat] },
      })),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, stops, roadLegs, roads, date, shown]);

  // The shaded arrow from the Intercept Point to where the tornado was.
  const arrow =
    marked && sight ? sightArrow([marked.lat, marked.lon], sight.seen) : [];
  const arrowKey = arrow.length
    ? `${arrow[0]!.join()};${arrow[3]!.join()};${sight!.ef}`
    : "";
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    (m.getSource("rt-sight") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: arrow.length
        ? [
            {
              type: "Feature",
              properties: { color: ef(sight!.ef) },
              geometry: { type: "Polygon", coordinates: [arrow] },
            },
          ]
        : [],
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key says when it moved
  }, [ready, arrowKey]);

  const onReady = ({ map: any, provider }: ReadyMap) => {
    const m = any as unknown as MaplibreMap;
    m.addSource("day-tracks", { type: "geojson", data: EMPTY });
    m.addSource("day-reports", { type: "geojson", data: EMPTY });
    m.addLayer({
      id: "day-reports",
      type: "circle",
      source: "day-reports",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 2, 9, 5],
        "circle-color": [
          "match",
          ["get", "kind"],
          ...KINDS.flatMap((k) => [k, report(k)]),
          report("wind"),
        ] as never,
        "circle-opacity": 0.85,
        "circle-stroke-color": "#000000",
        "circle-stroke-width": 0.5,
      },
    });
    m.addLayer({
      id: "day-tracks",
      type: "line",
      source: "day-tracks",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": [
          "match",
          ["get", "ef"],
          ...EFS.flatMap((k) => [k, ef(k)]),
          ef("EFU"),
        ] as never,
        "line-width": ["interpolate", ["linear"], ["zoom"], 4, 2, 10, 5],
      },
    });
    // When each tornado touched down and lifted, beside its path (owner, 2026-12-29).
    const byRating = [
      "match",
      ["get", "ef"],
      ...EFS.flatMap((k) => [k, ef(k)]),
      ef("EFU"),
    ] as never;
    const font =
      provider === "mapbox"
        ? ["DIN Pro Medium", "Arial Unicode MS Regular"]
        : ["Noto Sans Regular"];
    m.addSource("day-times", { type: "geojson", data: EMPTY });
    m.addLayer({
      id: "day-ends",
      type: "circle",
      source: "day-times",
      minzoom: 7.5,
      filter: ["!=", ["get", "part"], "all"],
      paint: {
        "circle-radius": 4,
        "circle-color": [
          "case",
          ["==", ["get", "part"], "end"],
          byRating,
          "#0b0c14",
        ],
        "circle-stroke-color": byRating,
        "circle-stroke-width": 2,
      },
    });
    for (const part of ["all", "ends"] as const)
      m.addLayer({
        id: `day-times-${part}`,
        type: "symbol",
        source: "day-times",
        ...(part === "all" ? { minzoom: 5.5, maxzoom: 9 } : { minzoom: 9 }),
        filter: [part === "all" ? "==" : "!=", ["get", "part"], "all"],
        layout: {
          "text-field": ["get", "text"],
          "text-font": font,
          "text-size": 12,
          "text-variable-anchor": ["left", "right", "bottom", "top"],
          "text-radial-offset": 0.8,
          "text-justify": "auto",
          // The strongest tornado keeps its label where two would overlap.
          "symbol-sort-key": ["get", "order"],
        },
        paint: {
          "text-color": byRating,
          "text-halo-color": "#05060b",
          "text-halo-width": 1.8,
        },
      });
    m.addSource("rt-sight", { type: "geojson", data: EMPTY });
    m.addLayer({
      id: "rt-sight",
      type: "fill",
      source: "rt-sight",
      paint: { "fill-color": ["get", "color"], "fill-opacity": 0.3 },
    });
    m.addLayer({
      id: "rt-sight-edge",
      type: "line",
      source: "rt-sight",
      paint: { "line-color": ["get", "color"], "line-width": 1.5 },
    });
    m.addSource("rt-line", { type: "geojson", data: EMPTY });
    m.addSource("rt-stops", { type: "geojson", data: EMPTY });
    m.addLayer({
      id: "rt-line",
      type: "line",
      source: "rt-line",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": color,
        "line-width": 4,
        "line-opacity": [
          "case",
          ["==", ["get", "pending"], 1],
          0.45,
          ["==", ["get", "other"], 1],
          0.4,
          0.95,
        ],
      },
    });
    m.addLayer({
      id: "rt-stops",
      type: "circle",
      source: "rt-stops",
      paint: {
        "circle-radius": ["case", ["==", ["get", "mark"], 1], 15, 11],
        "circle-color": "#0b0c14",
        "circle-stroke-color": color,
        "circle-stroke-width": [
          "case",
          ["==", ["get", "mark"], 1],
          5,
          ["==", ["get", "timed"], 1],
          3,
          1.5,
        ],
        "circle-stroke-opacity": ["case", ["==", ["get", "other"], 1], 0.45, 1],
      },
    });
    m.addLayer({
      id: "rt-num",
      type: "symbol",
      source: "rt-stops",
      layout: {
        "text-field": ["get", "n"],
        "text-font": font,
        "text-size": 11,
        "text-allow-overlap": true,
        "text-ignore-placement": true,
      },
      paint: {
        "text-color": color,
        "text-opacity": ["case", ["==", ["get", "other"], 1], 0.55, 1],
      },
    });
    m.on("click", (e) => {
      // Picking the tornado spot: the tap goes to the nearest path, not to a new stop.
      const want = tap.current;
      if (want.tracks) {
        const here: [number, number] = [e.lngLat.lat, e.lngLat.lng];
        let hit: { seen: [number, number]; ef: string; px: number } | null =
          null;
        for (const t of want.tracks) {
          const n = nearestOnTrack(t.coords, here);
          const at = m.project([n.point[1], n.point[0]]);
          const px = Math.hypot(at.x - e.point.x, at.y - e.point.y);
          if (px <= 36 && (!hit || px < hit.px))
            hit = { seen: n.point, ef: t.ef, px };
        }
        if (!hit) return;
        const { seen, ef: k } = hit;
        setStops((p) =>
          p.map((x) =>
            x.intercept ? { ...x, intercept: { seen, ef: k } } : x,
          ),
        );
        setPicking(false);
        return;
      }
      const n = want.after;
      setStops((p) => {
        if (p.length >= MAX_STOPS) return p;
        const i = n === null ? p.length : Math.min(n + 1, p.length);
        return [
          ...p.slice(0, i),
          {
            lat: Math.round(e.lngLat.lat * 1e5) / 1e5,
            lon: Math.round(e.lngLat.lng * 1e5) / 1e5,
            clock: "",
            // The next stop starts on the same day as the one before.
            day: p[i - 1]?.day ?? 0,
          },
          ...p.slice(i),
        ];
      });
      // Several taps in a row keep going from the stop just added.
      if (n !== null) setAfter(n + 1);
    });
    // A route opened to be changed, or picked up again, fills the map.
    if (stops.length > 1) {
      const xs = stops.map((p) => p.lon);
      const ys = stops.map((p) => p.lat);
      m.fitBounds(
        [
          [Math.min(...xs), Math.min(...ys)],
          [Math.max(...xs), Math.max(...ys)],
        ],
        { padding: 48, maxZoom: 9, duration: 0 },
      );
    }
    map.current = m;
    setReady(true);
  };

  const removeStop = (i: number) => {
    setStops((q) => q.filter((_, j) => j !== i));
    setAfter((n) => (n === null || n < i ? n : n > 0 ? n - 1 : null));
  };
  const startOver = () => {
    setStops([]);
    setAfter(null);
    setRestored(false);
    setNote("");
  };
  const setClock = (i: number, clock: string) =>
    setStops((p) => p.map((x, j) => (j === i ? { ...x, clock } : x)));
  const time = (t: number | null) =>
    t === null
      ? ""
      : new Date(t * 1000).toLocaleString("en-US", {
          ...(many ? { weekday: "short" } : {}),
          hour: "numeric",
          minute: "2-digit",
          timeZone: zone,
        });
  const first = route.times[0];
  const last = route.times[route.times.length - 1];

  const status = !valid
    ? null
    : !have
      ? "Loading that day's storms…"
      : have === "error"
        ? "That day's storms couldn't be loaded; you can still draw the route."
        : `${longDay(shown)}: ${have.tracks.length} surveyed ${have.tracks.length === 1 ? "tornado" : "tornadoes"}, ${have.reports.length} storm ${have.reports.length === 1 ? "report" : "reports"}.`;

  if (dateFirst && !(/^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today()))
    return (
      <div className={s.builder}>
        <label className={s.dayPick}>
          <CalendarDays className="size-6" aria-hidden />
          <span>
            <b>Pick the day you chased</b>
            <small>
              That day&apos;s tornado tracks and storm reports load on the map,
              then you draw your route among them.
            </small>
          </span>
          <input
            type="date"
            value={date}
            max={today()}
            min="2011-01-01"
            onChange={(e) => setDate(e.target.value)}
            aria-label="Chase date"
          />
        </label>
      </div>
    );

  // The first stop, then the newest ones; "Show earlier stops" brings back the rest.
  const from = Math.max(1, stops.length - rows);
  const hidden = from - 1;
  const listed = stops.flatMap((p, i) =>
    i === 0 || i >= from ? [[p, i] as const] : [],
  );

  return (
    <div className={s.builder}>
      <p className={s.small}>
        Tap the map where you drove, in order. Give the first stop the time you
        set off and the last the time you finished; add a time at any other stop
        you remember one for. The rest are timed for you, and the route is kept
        on this phone until you save it. Chased over more than one day? Set each
        stop&apos;s day under it; the stops before or after follow along. The
        day&apos;s surveyed tornado tracks and storm reports are drawn
        underneath; zoom in to see when each tornado started and ended.
      </p>
      {restored && stops.length > 0 && (
        <p className={s.back} role="status">
          <span>
            Your unfinished route is back, with {stops.length}{" "}
            {stops.length === 1 ? "stop" : "stops"}.
          </span>
          <button type="button" onClick={startOver}>
            Start over
          </button>
          <button type="button" onClick={() => setRestored(false)}>
            Keep going
          </button>
        </p>
      )}
      <div className={s.builderRow}>
        <label className={s.field}>
          <span>Date</span>
          <input
            type="date"
            value={date}
            max={today()}
            onChange={(e) => {
              setDate(e.target.value);
              setView("");
            }}
          />
        </label>
        {status && (
          <p className={s.small} aria-live="polite">
            {status}
          </p>
        )}
        <label className={s.check}>
          <input
            type="checkbox"
            checked={roads}
            onChange={(e) => setRoads(e.target.checked)}
          />
          Follow the roads
        </label>
      </div>
      {many && (
        <div className={s.days} role="group" aria-label="Whose storms to show">
          {dates.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={d === shown}
              onClick={() => setView(d)}
            >
              {shortDay(d)}
              <small>{d === date ? "chase date" : "also driven"}</small>
            </button>
          ))}
        </div>
      )}
      <div className={s.mapBox}>
        <WeatherMap
          center={[-97.5, 37.5]}
          zoom={3.6}
          label="Tap to add the next stop on your route"
          className="h-[52dvh] min-h-80"
          onReady={onReady}
        />
        {stops.length > 0 && (
          <div className={s.mapTools}>
            {after !== null && (
              <button type="button" data-on onClick={() => setAfter(null)}>
                Adding after stop {after + 1} · Done
              </button>
            )}
            <button
              type="button"
              onClick={() => removeStop(after ?? stops.length - 1)}
              aria-label={
                after === null
                  ? "Remove the last stop"
                  : `Remove stop ${after + 1}`
              }
            >
              <Undo2 className="size-4" aria-hidden /> Undo
            </button>
          </div>
        )}
      </div>
      {stops.length >= MAX_STOPS && (
        <p className={s.small} role="status">
          That&apos;s {MAX_STOPS.toLocaleString("en-US")} stops, the most one
          route can have. Save this one and add the rest as another chase.
        </p>
      )}

      {marked && (
        <section className={s.sight} aria-label="Intercept point">
          <p className={s.sightHead}>
            <Crosshair className="size-4" aria-hidden />
            <b>Intercept point</b>
            <span>stop {mark + 1}</span>
          </p>
          <p className={s.small} aria-live="polite">
            {sight
              ? `${sight.ef} tornado, ${sight.miles.toFixed(1)} mi ${sight.way} of you. ${sight.t === null ? `The survey gives no time for it, so put the time you first saw it on stop ${mark + 1}.` : `It was there about ${time(sight.t)}.`}${marked.intercept!.seen ? "" : " Not that one? Move the spot."}`
              : around.some((d) => d <= today() && !loaded[d]) &&
                  !sightTracks.length
                ? "Loading that day's tornado paths…"
                : `No surveyed tornado near here that day. Put the time you first saw it on stop ${mark + 1}, then time your route.`}
          </p>
          {picking && (
            <p className={s.small}>
              Tap a tornado&apos;s path on the map, where it was when you first
              saw it.
            </p>
          )}
          <div className={s.sightActions}>
            <button
              type="button"
              className={s.primary}
              disabled={
                pending || ((sight?.t ?? null) === null && !marked.clock)
              }
              onClick={timeFromSight}
            >
              Time my route from this
            </button>
            {(storms?.tracks.length ?? 0) > 0 && (
              <button
                type="button"
                className={s.quiet}
                aria-pressed={picking}
                onClick={() => setPicking((v) => !v)}
              >
                {picking ? "Cancel the pick" : "Move the tornado spot"}
              </button>
            )}
          </div>
          {note && (
            <p className={s.small} role="status">
              {note}
            </p>
          )}
        </section>
      )}

      {hidden > 0 && (
        <button
          type="button"
          className={s.earlier}
          onClick={() => setRows((n) => n + ROWS)}
        >
          Show {Math.min(ROWS, hidden)} earlier stops
          <small>
            {hidden} of {stops.length} not shown
          </small>
        </button>
      )}
      {stops.length > 0 && (
        <ol className={s.stops}>
          {listed.map(([p, i]) => (
            <li
              key={`${i}-${p.lat}-${p.lon}`}
              className={s.stop}
              data-after={after === i || undefined}
            >
              <span
                className={s.stopNum}
                data-timed={p.clock ? true : undefined}
              >
                {i + 1}
              </span>
              <span className={s.stopText}>
                <b>
                  {i === 0
                    ? "Set off"
                    : i === stops.length - 1 && stops.length > 1
                      ? "Finished"
                      : `Stop ${i + 1}`}
                </b>
                <small>
                  {!p.clock && route.times[i] !== null
                    ? `About ${time(route.times[i])} · `
                    : ""}
                  {p.lat.toFixed(3)}, {p.lon.toFixed(3)}
                </small>
              </span>
              <input
                type="time"
                className={s.stopTime}
                value={p.clock}
                aria-label={`Time at stop ${i + 1}`}
                onChange={(e) => setClock(i, e.target.value)}
              />
              <button
                type="button"
                className={s.stopDel}
                aria-label={`Remove stop ${i + 1}`}
                onClick={() => removeStop(i)}
              >
                <X className="size-4" aria-hidden />
              </button>
              <div className={s.stopMore}>
                <select
                  className={s.stopDay}
                  data-other={p.day ? true : undefined}
                  value={p.day ?? 0}
                  aria-label={`Day of stop ${i + 1}`}
                  onChange={(e) => setStopDay(i, Number(e.target.value))}
                >
                  {offsets.map((o) => (
                    <option key={o} value={o}>
                      {shortDay(shiftDate(date, o))} · {fromDate(o)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={s.stopSight}
                  aria-pressed={!!p.intercept}
                  onClick={() => toggleSight(i)}
                >
                  <Crosshair className="size-4" aria-hidden /> Intercept point
                </button>
                {i < stops.length - 1 && (
                  <button
                    type="button"
                    className={s.stopSight}
                    aria-pressed={after === i}
                    aria-label={`Add a stop after stop ${i + 1}`}
                    onClick={() => setAfter(after === i ? null : i)}
                  >
                    <Plus className="size-4" aria-hidden />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}

      {stops.length > 1 && (
        <dl className={s.facts}>
          <div>
            <dt>{many ? "Days" : "Stops"}</dt>
            <dd>{many ? new Set(stops.map(dayOf)).size : stops.length}</dd>
          </div>
          <div>
            <dt>Drive</dt>
            <dd>{route.miles.toFixed(0)} mi</dd>
          </div>
          <div>
            <dt>From</dt>
            <dd>{time(first) || "–"}</dd>
          </div>
          <div>
            <dt>To</dt>
            <dd>{time(last) || "–"}</dd>
          </div>
        </dl>
      )}
      {stops.length > 0 && route.problems.length > 0 && (
        <ul className={s.warns}>
          {route.problems.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <div className={s.actions}>
        <button
          type="button"
          className={s.primary}
          disabled={pending || route.problems.length > 0 || !route.fixes.length}
          onClick={() =>
            onDone(
              drawnTrack(
                route,
                drawn,
                date,
                marked && route.times[mark] !== null
                  ? {
                      t: route.times[mark]!,
                      at: [marked.lat, marked.lon],
                      seen: marked.intercept!.seen,
                      ef: marked.intercept!.ef,
                    }
                  : undefined,
                { date, roads, stops, times: route.times.map((t) => t!) },
              ),
            )
          }
        >
          {pending ? "Finding the roads…" : "Find the storms on this route"}
        </button>
      </div>
    </div>
  );
}
