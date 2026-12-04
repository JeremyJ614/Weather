"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, Map as MaplibreMap } from "maplibre-gl";
import { pick, type Colors } from "@/lib/colors/pick";
import type { Ensemble } from "@/lib/tropical/spaghetti";
import { PROB_RAMP, SPAG_FAMS } from "@/lib/tropical/spaghetti-colors";
import type { ProbOut } from "./prob.worker";
import s from "../ModelBattle.module.css";

type Fam = (typeof SPAG_FAMS)[number]["fam"];
type Data = { gefs: Ensemble | null; ecens: Ensemble | null; cycles: string[] };

const cycleLabel = (dtg: string) =>
  new Date(
    Date.UTC(
      +dtg.slice(0, 4),
      +dtg.slice(4, 6) - 1,
      +dtg.slice(6, 8),
      +dtg.slice(8, 10),
    ),
  ).toLocaleString("en-US", {
    timeZone: "America/Chicago",
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
  }) + " CT";
const hex = (h: string) =>
  [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const EMPTY = { type: "FeatureCollection" as const, features: [] };

function drop(m: MaplibreMap, ...ids: string[]) {
  for (const id of ids) {
    if (m.getLayer(id)) m.removeLayer(id);
    if (m.getSource(id)) m.removeSource(id);
  }
}

/**
 * Model Spaghetti Lab (Fix list #43 spec §16): every ensemble member's track as a thin line, the
 * mean in bold, and how likely the center is to pass within 75 miles of each place (the share
 * of members that do, worked out on the phone in a worker). Any run on file can be picked.
 */
export function Spaghetti({
  map,
  ready,
  storm,
  colors,
  onShow,
}: {
  map: React.RefObject<MaplibreMap | null>;
  ready: boolean;
  storm: string;
  colors: Colors;
  /** Called when the lab is switched on (the race pauses at its end so every track shows). */
  onShow: () => void;
}) {
  const [on, setOn] = useState(false);
  const [cycle, setCycle] = useState<string | undefined>();
  const [off, setOff] = useState<Set<Fam>>(new Set());
  const [res, setRes] = useState<{ key: string; d: Data | "error" } | null>(
    null,
  );
  const [prob, setProb] = useState<{ key: string; p: ProbOut } | null>(null);
  const fitted = useRef("");

  const key = `${storm}|${cycle ?? ""}`;
  useEffect(() => {
    if (!on) return;
    let live = true;
    fetch(
      `/api/tropical/spaghetti?storm=${storm}${cycle ? `&cycle=${cycle}` : ""}`,
    )
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Data) => live && setRes({ key, d }))
      .catch(() => live && setRes({ key, d: "error" }));
    return () => {
      live = false;
    };
  }, [on, storm, cycle, key]);

  const d = on && res?.key === key && res.d !== "error" ? res.d : null;
  const shown = SPAG_FAMS.filter((f) => d?.[f.fam] && !off.has(f.fam));
  const showKey = `${key}|${shown.map((f) => f.fam).join()}`;

  // The share of members near each place, off the main thread.
  useEffect(() => {
    if (!d) return;
    const tracks = shown.flatMap((f) =>
      d[f.fam]!.members.map((m) =>
        m.pts.map((p) => [p[1], p[2]] as [number, number]),
      ),
    );
    let w: Worker | null = null;
    try {
      w = new Worker(new URL("./prob.worker.ts", import.meta.url), {
        type: "module",
      });
    } catch {
      return;
    }
    w.onmessage = (e: MessageEvent<ProbOut>) =>
      setProb({ key: showKey, p: e.data });
    w.postMessage({ tracks, levels: PROB_RAMP.map((r) => r.v) });
    return () => w?.terminate();
    // shown is derived from d and off, which showKey covers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, showKey]);

  // Lines: members thin and see-through, means bold.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    if (!d) {
      drop(m, "spag-prob", "spag");
      return;
    }
    const features = shown.flatMap((f) => {
      const e = d[f.fam]!;
      const color = pick(colors, f.key, f.def);
      return [
        ...e.members.map((t) => ({ t, mean: 0 })),
        ...(e.mean ? [{ t: e.mean, mean: 1 }] : []),
      ].map(({ t, mean }) => ({
        type: "Feature" as const,
        properties: { color, mean },
        geometry: {
          type: "LineString" as const,
          coordinates: t.pts.map((p) => [p[2], p[1]]),
        },
      }));
    });
    if (!m.getSource("spag")) {
      m.addSource("spag", { type: "geojson", data: EMPTY });
      m.addLayer(
        {
          id: "spag",
          type: "line",
          source: "spag",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": ["get", "color"],
            "line-width": ["case", ["==", ["get", "mean"], 1], 3.5, 1.2],
            "line-opacity": ["case", ["==", ["get", "mean"], 1], 1, 0.35],
          },
        },
        m.getLayer("best") ? "best" : undefined,
      );
    }
    (m.getSource("spag") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features,
    });
    // Fit the whole spread once per storm and run.
    const pts = features.flatMap((f) => f.geometry.coordinates);
    if (pts.length && fitted.current !== key) {
      fitted.current = key;
      const xs = pts.map((c) => c[0]);
      const ys = pts.map((c) => c[1]);
      m.fitBounds(
        [
          [Math.min(...xs), Math.min(...ys)],
          [Math.max(...xs), Math.max(...ys)],
        ],
        // Clear of the clock (top right) and the share buttons (bottom left).
        {
          padding: { top: 90, bottom: 70, left: 40, right: 40 },
          duration: 700,
          maxZoom: 6,
        },
      );
    }
    // colors never change on this page; showKey covers shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, showKey, ready, map]);

  // The probability shading, under every line. Bands stack, so each adds only enough opacity to
  // reach its own level's (5%: a quarter, 80%: three quarters).
  const p = d && prob?.key === showKey ? prob.p : null;
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    if (!p) {
      drop(m, "spag-prob");
      return;
    }
    if (!m.getSource("spag-prob")) {
      let under = 1;
      const layer = PROB_RAMP.map((r) => {
        const a = 1 - (1 - r.a) / under;
        under = 1 - r.a;
        return a;
      });
      m.addSource("spag-prob", { type: "geojson", data: EMPTY });
      m.addLayer(
        {
          id: "spag-prob",
          type: "fill",
          source: "spag-prob",
          paint: {
            "fill-color": [
              "match",
              ["get", "k"],
              ...PROB_RAMP.flatMap((r, i) => [i, pick(colors, r.key, r.def)]),
              "#000000",
            ],
            "fill-opacity": [
              "match",
              ["get", "k"],
              ...layer.flatMap((a, i) => [i, +a.toFixed(3)]),
              0,
            ],
            "fill-antialias": false,
          },
        } as unknown as Parameters<MaplibreMap["addLayer"]>[0],
        m.getLayer("spag") ? "spag" : m.getLayer("best") ? "best" : undefined,
      );
    }
    (m.getSource("spag-prob") as GeoJSONSource).setData(
      p as unknown as GeoJSON.FeatureCollection,
    );
    // colors never change on this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, ready, map]);

  // Off: nothing left on the map.
  useEffect(() => {
    const m = map.current;
    if (!on && m && ready) drop(m, "spag-prob", "spag");
  }, [on, ready, map]);

  const err = on && res?.key === key && res.d === "error";
  const busy = on && res?.key !== key;
  const g = d?.gefs;
  return (
    <section className={s.lab}>
      <div className={s.speed} role="group" aria-label="Model spaghetti">
        <button
          type="button"
          aria-pressed={on}
          onClick={() => {
            if (!on) onShow();
            setOn(!on);
          }}
        >
          Spaghetti
        </button>
        {d &&
          SPAG_FAMS.filter((f) => d[f.fam]).length > 1 &&
          SPAG_FAMS.map((f) => (
            <button
              key={f.fam}
              type="button"
              aria-pressed={!off.has(f.fam)}
              onClick={() => {
                const n = new Set(off);
                if (n.has(f.fam)) n.delete(f.fam);
                else n.add(f.fam);
                setOff(n);
              }}
            >
              {f.label}
            </button>
          ))}
      </div>
      {on && (
        <div className="grid gap-2">
          {busy && <p className={s.note}>Loading every ensemble member…</p>}
          {err && (
            <p className={s.note}>
              NHC&apos;s ensemble file isn&apos;t answering right now. Try again
              soon.
            </p>
          )}
          {d && !g && (
            <p className={s.note}>
              NHC&apos;s file for this storm has no ensemble members yet. They
              arrive with the next model run.
            </p>
          )}
          {d && g && (
            <>
              <label className={s.run}>
                <span>Run</span>
                <select
                  value={g.dtg}
                  onChange={(e) => setCycle(e.target.value)}
                  aria-label="Ensemble run"
                >
                  {d.cycles.map((c) => (
                    <option key={c} value={c}>
                      {cycleLabel(c)}
                    </option>
                  ))}
                </select>
              </label>
              <p className={s.note}>
                {shown
                  .map((f) => `${d[f.fam]!.members.length} ${f.long} members`)
                  .join(" and ") || "Every ensemble is hidden"}
                , each a slightly different start of the same model; the bold
                line is their average.
                {!d.ecens &&
                  " ECMWF's members aren't in NHC's public file for this storm, so the lab shows GEFS."}
              </p>
              <div className={s.probKey}>
                <small>Chance the center passes within 75 miles</small>
                <div>
                  {PROB_RAMP.map((r) => (
                    <span key={r.key}>
                      <i style={{ background: pick(colors, r.key, r.def) }} />
                      {r.v}%
                    </span>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
