"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { X } from "lucide-react";
import type { ReadyMap } from "@/features/map/WeatherMap";
import { OUT_BANDS, type OutUtility } from "@/lib/hazards/outages";
import { pick, type Colors } from "@/lib/colors/pick";
import { inColors } from "@/lib/colors/cv";

const WeatherMap = dynamic(
  () => import("@/features/map/WeatherMap").then((m) => m.WeatherMap),
  { ssr: false },
);

type Props = Record<string, string | number>;
type Feat = {
  properties: Props;
  geometry: { type: string; coordinates: number[][][] | number[][][][] };
};
type Fc = { type: string; features: Feat[] };
type Data = {
  updated: string;
  stale?: boolean;
  note?: string;
  reporting: number;
  total: number;
  source?: "utilities" | "odin";
  covers?: {
    utilities: string[];
    counties: number;
    served: number;
    missing: string[];
  };
  areas: Fc;
};
type Area = {
  name: string;
  out: number;
  served: number;
  utilities: Partial<OutUtility>[];
  precision: string;
};
type M = {
  addSource: (i: string, s: object) => void;
  getSource: (i: string) => { setData: (d: object) => void } | undefined;
  addLayer: (l: object) => void;
  on: (
    t: string,
    l: string | ((e: unknown) => void),
    f?: (e: { features?: { properties: Props }[] }) => void,
  ) => void;
  flyTo: (o: object) => void;
  getZoom: () => number;
  getCanvas: () => HTMLCanvasElement;
};

const n = (v: number) => v.toLocaleString();
const share = (out: number, served: number) => {
  const p = (out / served) * 100;
  return p < 0.1 ? "under 0.1%" : `${p.toFixed(p < 10 ? 1 : 0)}%`;
};
const areaOf = (p: Props): Area => ({
  name: String(p.name),
  out: Number(p.out),
  served: Number(p.served) || 0,
  utilities: JSON.parse(String(p.utilities)),
  precision: String(p.precision),
});
// Read once per load (in the fetch handler, never during a render).
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const ago = (iso: string) =>
  Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));

/**
 * Power Outages (Fix list #43 spec §6): counties filled by customers out, outlined and
 * glowing; tap one for its numbers. Says plainly when the feed has gone quiet (bug 308).
 */
export function OutageMap({ colors }: { colors?: Colors }) {
  const [res, setRes] = useState<{ d: Data; age: number } | "error" | null>(
    null,
  );
  const [sel, setSel] = useState<Area | null>(null);
  const map = useRef<M | null>(null);

  useEffect(() => {
    let live = true;
    fetch(inColors("/api/outages"))
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Data) => {
        if (!live) return;
        setRes({ d, age: ago(d.updated) });
        map.current?.getSource("outages")?.setData(d.areas);
      })
      .catch(() => live && setRes("error"));
    return () => {
      live = false;
    };
  }, []);

  const ok = res && res !== "error" ? res : null;
  const nat = ok?.d ?? null;
  const top = [...(nat?.areas.features ?? [])]
    .sort((a, b) => Number(b.properties.out) - Number(a.properties.out))
    .slice(0, 5);

  const onReady = ({ map: any }: ReadyMap) => {
    const m = any as unknown as M;
    map.current = m;
    m.addSource("outages", {
      type: "geojson",
      data: ok?.d.areas ?? { type: "FeatureCollection", features: [] },
    });
    m.addLayer({
      id: "out-fill",
      type: "fill",
      source: "outages",
      paint: { "fill-color": ["get", "fill"], "fill-opacity": ["get", "a"] },
    });
    m.addLayer({
      id: "out-glow",
      type: "line",
      source: "outages",
      paint: {
        "line-color": ["get", "fill"],
        "line-width": 8,
        "line-blur": 6,
        "line-opacity": 0.6,
      },
    });
    m.addLayer({
      id: "out-line",
      type: "line",
      source: "outages",
      paint: { "line-color": ["get", "fill"], "line-width": 1.6 },
    });
    m.on("click", "out-fill", (e) => {
      const f = e.features?.[0];
      if (f) setSel(areaOf(f.properties));
    });
  };
  const centroid = (f: Feat) => {
    const ring = (
      f.geometry.type === "Polygon"
        ? f.geometry.coordinates[0]
        : (f.geometry.coordinates as number[][][][])[0][0]
    ) as number[][];
    return [
      ring.reduce((s, p) => s + p[0], 0) / ring.length,
      ring.reduce((s, p) => s + p[1], 0) / ring.length,
    ];
  };

  if (res === "error")
    return (
      <p className="text-sm text-muted">
        The outage sources aren&apos;t answering right now. Try again in a few
        minutes.
      </p>
    );
  const swatch = (key: string, def: string) =>
    pick(colors, `outage:${key}`, def);
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-3 gap-2">
        <div className="panel p-3">
          <p className="text-xs text-muted">Customers out</p>
          <p className="text-xl font-bold text-accent sm:text-2xl">
            {nat ? n(nat.total) : "…"}
          </p>
        </div>
        <div className="panel p-3">
          <p className="text-xs text-muted">Counties</p>
          <p className="text-xl font-bold text-accent sm:text-2xl">
            {nat ? n(nat.areas.features.length) : "…"}
          </p>
        </div>
        <div className="panel p-3">
          <p className="text-xs text-muted">Utilities with outages</p>
          <p className="text-xl font-bold text-accent sm:text-2xl">
            {ok ? n(ok.d.reporting) : "…"}
          </p>
        </div>
      </div>
      {ok?.d.stale && (
        <p
          role="status"
          className="panel flex items-start gap-2 p-3 text-sm"
          style={{
            borderColor: `color-mix(in srgb, ${swatch("100", "#d9a43a")} 55%, transparent)`,
          }}
        >
          <span
            aria-hidden
            className="mt-1.5 size-2 shrink-0 rounded-full"
            style={{
              background: swatch("100", "#d9a43a"),
              boxShadow: `0 0 10px ${swatch("100", "#d9a43a")}`,
            }}
          />
          <span>
            <b>Numbers as of {when(ok.d.updated)}.</b>{" "}
            {ok.d.note ??
              "New numbers haven't come in since then, so these may be out of date."}
          </span>
        </p>
      )}
      {ok && (
        <div className="relative">
          <WeatherMap
            center={[-96.5, 38.5]}
            zoom={3.2}
            label="Customers without power"
            when={`As of ${when(ok.d.updated)}`}
            legend={{
              items: OUT_BANDS.map((b) => [b.label, swatch(b.key, b.def)]),
            }}
            className="h-[min(60vh,30rem)]"
            page="hazards-droughts:outages"
            onReady={onReady}
          />
          {sel && (
            <section
              className="panel !absolute inset-x-2 bottom-2 z-20 backdrop-blur-md grid max-h-[70%] gap-1 overflow-y-auto p-4 shadow-2xl sm:left-auto sm:right-2 sm:w-80"
              aria-live="polite"
              aria-label={`${sel.name} outages`}
              style={{
                background: "color-mix(in srgb, var(--bg) 92%, transparent)",
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-semibold text-accent">{sel.name}</h3>
                <button
                  type="button"
                  aria-label="Close"
                  className="-m-1 grid size-8 shrink-0 place-items-center rounded-full"
                  onClick={() => setSel(null)}
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
              <p className="text-sm">
                <b>{n(sel.out)}</b> customers without power
                {sel.served > 0 && ` (${share(sel.out, sel.served)})`}
              </p>
              {sel.utilities.map((u) => (
                <div key={u.name} className="grid text-xs text-muted">
                  <span>
                    <b className="text-text">{u.name}</b>: {n(u.out ?? 0)} out
                    {u.served
                      ? ` (${share(u.out ?? 0, u.served)} of its ${n(u.served)} customers here)`
                      : ""}
                  </span>
                  {(u.since || u.ert || u.cause) && (
                    <span>
                      {[
                        u.since && `Out since ${when(u.since)}`,
                        u.ert && `back by ${when(u.ert)} (utility's estimate)`,
                        u.cause && `cause: ${u.cause.toLowerCase()}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  )}
                </div>
              ))}
              <p className="text-xs text-muted">
                {sel.precision ? `${sel.precision} · ` : ""}
                {ok.d.stale
                  ? `As of ${when(ok.d.updated)}`
                  : `Updated ${ok.age < 1 ? "just now" : `${ok.age} min ago`}`}{" "}
                · {ok.d.source === "odin" ? "DOE ODIN" : "Utility outage maps"}
              </p>
            </section>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs">
        <span className="w-full text-muted">Customers without power</span>
        {OUT_BANDS.map((b) => (
          <span key={b.key} className="inline-flex items-center gap-1.5">
            <i
              className="size-3 rounded-sm"
              style={{ background: swatch(b.key, b.def) }}
            />
            {b.label}
          </span>
        ))}
      </div>
      <p className="text-xs text-muted">
        {ok?.d.covers
          ? `Covers ${n(ok.d.covers.utilities.length)} utilities and state feeds in ${n(ok.d.covers.counties)} counties. A place outside them shows no data, not zero.`
          : "Only utilities that share their numbers are shown. Others show no data, not zero."}
      </p>
      {ok?.d.covers && (
        <details className="panel p-3 text-xs">
          <summary className="min-h-6 cursor-pointer font-semibold text-accent">
            Which utilities are on this map?
          </summary>
          <p className="mt-2 leading-relaxed text-muted">
            {ok.d.covers.utilities.join(" · ")}
          </p>
          {ok.d.covers.missing.length > 0 && (
            <p className="mt-2 leading-relaxed text-muted">
              Not answering this time: {ok.d.covers.missing.join(" · ")}
            </p>
          )}
        </details>
      )}
      {top.length > 0 && (
        <section className="grid gap-1">
          <h3 className="text-sm font-semibold">Most customers out</h3>
          <ol className="grid gap-1 text-sm">
            {top.map((f) => (
              <li key={String(f.properties.id)}>
                <button
                  type="button"
                  className="flex min-h-9 w-full items-center justify-between gap-2 text-left underline-offset-2 hover:underline"
                  onClick={() => {
                    setSel(areaOf(f.properties));
                    map.current?.flyTo({ center: centroid(f), zoom: 6.5 });
                  }}
                >
                  <span className="min-w-0 truncate">
                    {String(f.properties.name)}
                  </span>
                  <b className="shrink-0 tabular-nums">
                    {n(Number(f.properties.out))}
                  </b>
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}
      <p className="text-xs text-muted">
        {ok?.d.source === "odin"
          ? "From the Department of Energy's ODIN feed (Oak Ridge National Laboratory open data)"
          : "Read from the utilities' own public outage maps about every half hour, and from Cal OES for California"}
        {ok ? `; last read ${when(ok.d.updated)}` : ""}.
      </p>
    </div>
  );
}
