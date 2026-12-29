"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { GeoJSONSource, Map as MaplibreMap } from "maplibre-gl";
import { Route, X } from "lucide-react";
import { Wait } from "@/components/ui/Wait";
import { WeatherMap, type ReadyMap } from "@/features/map/WeatherMap";
import { supabaseBrowser } from "@/lib/supabase/browser";
import {
  decodeTrack,
  drawnOf,
  type StoredChase,
} from "@/features/replay/chaselog/codec";
import {
  movedBy,
  placeOnRoute,
  redrawn,
  remap,
  retimed,
  stillKept,
  timePoints,
  timeProblem,
  type TimePoint,
} from "@/features/replay/chaselog/edit";
import {
  dateRange,
  datesBetween,
  shiftDate,
} from "@/features/replay/import/drives";
import { summarise } from "@/features/replay/import/build";
import { clockAt, dateAt } from "@/features/replay/import/intercept";
import { localEpoch } from "@/features/replay/import/route";
import { discoverForRoute } from "@/features/replay/import/sources";
import type { Fix } from "@/features/replay/import/types";
import type { ChaseRow } from "./ChaseLogView";
import { CHASE_COLUMNS, chaseFields } from "./fields";
import s from "./ChaseLog.module.css";

const NAMES: Record<TimePoint["kind"], string> = {
  start: "Set off",
  end: "Finished",
  night: "Stopped for the night",
  morning: "Back on the road",
  stop: "Stop",
  added: "On the route",
};

type Loaded = { stored: StoredChase; fixes: Fix[] };

/**
 * Change a saved chase (owner, 2026-12-29): its name, the date it is filed under, and the times
 * along its route. The points that carry a time are listed; a tap on the route adds another.
 * When times move, the day's tornadoes are looked up again for the new ones.
 */
export function ChaseEdit({
  row,
  color,
  onSaved,
  onCancel,
  onRoute,
}: {
  row: ChaseRow;
  color: string;
  onSaved: (row: ChaseRow) => void;
  onCancel: () => void;
  /** Open the route itself, for a chase drawn by hand. */
  onRoute: (stored: StoredChase) => void;
}) {
  const [title, setTitle] = useState(row.title);
  const [day, setDay] = useState(row.day);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [points, setPoints] = useState<TimePoint[]>([]);
  const [together, setTogether] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const map = useRef<MaplibreMap | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      const { data } = await supabaseBrowser()
        .from("chases")
        .select("payload")
        .eq("id", row.id)
        .maybeSingle();
      if (!live) return;
      if (!data) {
        setError("That chase couldn't be opened. Check your connection.");
        return;
      }
      const stored = data.payload as StoredChase;
      const fixes = decodeTrack(stored.track).map(
        ([t, lat, lon]) => [stored.T0 + t, lat, lon] as Fix,
      );
      setLoaded({ stored, fixes });
      setPoints(timePoints(fixes, drawnOf(stored)));
    })();
    return () => {
      live = false;
    };
  }, [row.id]);

  const tz = loaded?.stored.tz ?? "America/Chicago";
  const moved = points.some((p) => p.t !== p.was);
  const problem = useMemo(
    () => (loaded && moved ? timeProblem(loaded.fixes, points) : null),
    [loaded, moved, points],
  );
  const first = points[0];
  const last = points[points.length - 1];
  const dates =
    first && last
      ? datesBetween(
          shiftDate(dateAt(Math.min(first.t, first.was), tz), -1),
          shiftDate(dateAt(Math.max(last.t, last.was), tz), 1),
        )
      : [];
  const filed = datesBetween(row.day_from ?? row.day, row.day_to ?? row.day);

  const setTime = (i: number, date: string, clock: string) => {
    const t = localEpoch(date, clock, tz);
    if (t === null) return;
    setPoints((q) => {
      const by = t - q[i]!.t;
      return q.map((p, j) =>
        j === i || (together && j > i) ? { ...p, t: p.t + by } : p,
      );
    });
  };

  const onReady = ({ map: any, provider }: ReadyMap) => {
    const m = any as unknown as MaplibreMap;
    const fixes = loaded!.fixes;
    m.addSource("ed-line", {
      type: "geojson",
      data: {
        type: "Feature",
        properties: {},
        geometry: {
          type: "LineString",
          coordinates: fixes.map((f) => [f[2], f[1]]),
        },
      },
    });
    m.addSource("ed-points", {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
    m.addLayer({
      id: "ed-line",
      type: "line",
      source: "ed-line",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": color, "line-width": 5, "line-opacity": 0.9 },
    });
    m.addLayer({
      id: "ed-points",
      type: "circle",
      source: "ed-points",
      paint: {
        "circle-radius": 13,
        "circle-color": "#0b0c14",
        "circle-stroke-color": color,
        "circle-stroke-width": ["case", ["==", ["get", "moved"], 1], 5, 2],
      },
    });
    m.addLayer({
      id: "ed-num",
      type: "symbol",
      source: "ed-points",
      layout: {
        "text-field": ["get", "n"],
        "text-font":
          provider === "mapbox"
            ? ["DIN Pro Medium", "Arial Unicode MS Regular"]
            : ["Noto Sans Regular"],
        "text-size": 12,
        "text-allow-overlap": true,
        "text-ignore-placement": true,
      },
      paint: { "text-color": color },
    });
    m.on("click", (e) => {
      const at = placeOnRoute(fixes, [e.lngLat.lat, e.lngLat.lng]);
      const px = m.project([at.lon, at.lat]);
      if (Math.hypot(px.x - e.point.x, px.y - e.point.y) > 36) return;
      setPoints((q) => {
        if (q.some((p) => Math.abs(p.was - at.t) < 60)) return q;
        const t = Math.round(remap(q)(at.t));
        return [
          ...q,
          {
            lat: at.lat,
            lon: at.lon,
            was: at.t,
            t,
            kind: "added" as const,
          },
        ].sort((a, b) => a.was - b.was);
      });
    });
    const xs = fixes.map((f) => f[2]);
    const ys = fixes.map((f) => f[1]);
    m.fitBounds(
      [
        [Math.min(...xs), Math.min(...ys)],
        [Math.max(...xs), Math.max(...ys)],
      ],
      { padding: 40, maxZoom: 12, duration: 0 },
    );
    map.current = m;
    setReady(true);
  };

  useEffect(() => {
    if (!ready) return;
    (map.current?.getSource("ed-points") as GeoJSONSource | undefined)?.setData(
      {
        type: "FeatureCollection",
        features: points.map((p, i) => ({
          type: "Feature",
          properties: { n: String(i + 1), moved: p.t !== p.was ? 1 : 0 },
          geometry: { type: "Point", coordinates: [p.lon, p.lat] },
        })),
      },
    );
  }, [ready, points]);

  const save = async () => {
    if (!loaded || problem) return;
    const { stored, fixes } = loaded;
    const name = (title.trim() || row.title).slice(0, 80);
    setError("");
    setBusy("Saving…");
    let fields: Record<string, unknown> = {
      title: name,
      day,
      payload: { ...stored, title: name },
    };
    if (moved) {
      setBusy("Looking up the storms for the new times…");
      const track = {
        fixes: retimed(fixes, points),
        format: "Saved chase",
        notes: [],
      };
      const start = track.fixes[0]![0];
      const end = track.fixes[track.fixes.length - 1]![0];
      const before = stored.torn.map((t) => movedBy(t, stored.T0));
      let torn = before;
      try {
        const found = (await discoverForRoute(track.fixes, tz)).tornadoes.map(
          (t) => movedBy(t, start),
        );
        const keep = stillKept(found, before, {
          from: fixes[0]![0],
          to: fixes[fixes.length - 1]![0],
        });
        const missing = before.filter(
          (b) =>
            b.start >= start - 7200 &&
            b.start <= end + 7200 &&
            // One the archive left out this time stays with the chase.
            stillKept([b], found, { from: 0, to: Infinity }).size === 0,
        );
        torn = [...found.filter((_, i) => keep.has(i)), ...missing];
      } catch {
        // The archive didn't answer: the chase keeps the tornadoes it had.
      }
      const to = remap(points);
      const drawn = drawnOf(stored);
      const sum = summarise(track, tz);
      if (day >= sum.firstDay && day <= sum.lastDay) sum.day = day;
      fields = chaseFields(
        name,
        sum,
        {
          ...track,
          ...(stored.intercept
            ? {
                intercept: {
                  ...stored.intercept,
                  t: to(stored.T0 + stored.intercept.t),
                },
              }
            : {}),
          ...(drawn ? { drawn: redrawn(drawn, points, tz) } : {}),
        },
        torn.map((t) => movedBy(t, -start)),
      );
    }
    const { data, error: e } = await supabaseBrowser()
      .from("chases")
      .update(fields)
      .eq("id", row.id)
      .select(CHASE_COLUMNS)
      .single();
    setBusy("");
    if (e || !data) {
      setError(
        "Your changes couldn't be saved. Check your connection and try again.",
      );
      return;
    }
    onSaved(data as ChaseRow);
  };

  const long = first && last && dates.length > 3;
  return (
    <section className={s.panel} aria-label="Edit chase">
      <div className={s.panelHead}>
        <h2>Edit chase</h2>
        <button type="button" className={s.quiet} onClick={onCancel}>
          Cancel
        </button>
      </div>
      {error && (
        <div className={s.error} role="alert">
          <strong>{error}</strong>
        </div>
      )}
      <label className={s.field}>
        <span>Name</span>
        <input
          value={title}
          maxLength={80}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      {filed.length > 1 && (
        <label className={s.field}>
          <span>File it under</span>
          <select value={day} onChange={(e) => setDay(e.target.value)}>
            {filed.map((d) => (
              <option key={d} value={d}>
                {dateRange(d)}
              </option>
            ))}
          </select>
        </label>
      )}
      {!loaded && !error && <Wait as="list" h={320} />}
      {loaded && first && last && (
        <>
          <h3 className={s.h3}>Times on your route</h3>
          <p className={s.small}>
            Change any time below. Tap your route to add a time anywhere else on
            it. The driving in between is timed again to fit.
          </p>
          <div className={s.mapBox}>
            <WeatherMap
              center={[first.lon, first.lat]}
              zoom={6}
              label="Tap your route to give that spot a time"
              className="h-[40dvh] min-h-72"
              onReady={onReady}
            />
          </div>
          <label className={s.check}>
            <input
              type="checkbox"
              checked={together}
              onChange={(e) => setTogether(e.target.checked)}
            />
            Move every later time by the same amount
          </label>
          <ol className={s.stops}>
            {points.map((p, i) => (
              <li
                key={`${p.was}-${p.kind}`}
                className={`${s.stop} ${problem?.at === i ? s.bad : ""}`}
              >
                <span className={s.stopNum} data-timed>
                  {i + 1}
                </span>
                <span className={s.stopText}>
                  <b>
                    {NAMES[p.kind]}
                    {p.kind === "stop" ? ` ${p.stop! + 1}` : ""}
                  </b>
                  <small className={p.t !== p.was ? s.was : undefined}>
                    {p.t !== p.was
                      ? `Was ${new Date(p.was * 1000).toLocaleString("en-US", {
                          ...(long ? { weekday: "short" } : {}),
                          hour: "numeric",
                          minute: "2-digit",
                          timeZone: tz,
                        })}`
                      : `${p.lat.toFixed(3)}, ${p.lon.toFixed(3)}`}
                  </small>
                </span>
                <input
                  type="time"
                  className={s.stopTime}
                  value={clockAt(p.t, tz)}
                  aria-label={`Time at point ${i + 1}`}
                  onChange={(e) => setTime(i, dateAt(p.t, tz), e.target.value)}
                />
                {p.kind === "added" ? (
                  <button
                    type="button"
                    className={s.stopDel}
                    aria-label={`Remove point ${i + 1}`}
                    onClick={() =>
                      setPoints((q) => q.filter((_, j) => j !== i))
                    }
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                ) : (
                  <span />
                )}
                <div className={s.stopMore}>
                  <select
                    className={s.stopDay}
                    value={dateAt(p.t, tz)}
                    aria-label={`Day at point ${i + 1}`}
                    onChange={(e) =>
                      setTime(i, e.target.value, clockAt(p.t, tz))
                    }
                  >
                    {[...new Set([...dates, dateAt(p.t, tz)])]
                      .sort()
                      .map((d) => (
                        <option key={d} value={d}>
                          {dateRange(d)}
                        </option>
                      ))}
                  </select>
                </div>
                {problem?.at === i && (
                  <p className={s.badText} role="alert">
                    {problem.text}
                  </p>
                )}
              </li>
            ))}
          </ol>
          <div className={s.editBar}>
            <button
              type="button"
              className={s.primary}
              disabled={!!busy || !!problem}
              onClick={() => void save()}
            >
              {busy || "Save changes"}
            </button>
            {loaded.stored.drawn && (
              <button
                type="button"
                className={s.quiet}
                disabled={!!busy}
                onClick={() => onRoute(loaded.stored)}
              >
                <Route className="mr-1 inline size-4" aria-hidden />
                Change the route
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
