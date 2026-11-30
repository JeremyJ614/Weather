"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { ReadyMap } from "@/features/map/WeatherMap";
import { OUT_BANDS } from "@/lib/hazards/outages";
import { pick, type Colors } from "@/lib/colors/pick";

const WeatherMap = dynamic(
  () => import("@/features/map/WeatherMap").then((m) => m.WeatherMap),
  { ssr: false },
);

type Area = {
  name: string;
  out: number;
  utilities: { name: string; out: number; served: number | null }[];
  precision: string;
};
type Fc = {
  type: string;
  features: {
    properties: Record<string, string | number>;
    geometry: { type: string; coordinates: number[][][] | number[][][][] };
  }[];
};
type M = {
  addSource: (i: string, s: object) => void;
  addLayer: (l: object) => void;
  on: (
    t: string,
    l: string,
    f: (e: {
      features?: { properties: Record<string, string | number> }[];
    }) => void,
  ) => void;
  flyTo: (o: object) => void;
  getCanvas: () => HTMLCanvasElement;
};

/** Power Outages (docs/13 §6): ODIN counties outlined and glowing; tap one for its numbers. */
export function OutageMap({ colors }: { colors?: Colors }) {
  const [data, setData] = useState<
    { updated: string; areas: Fc } | "error" | null
  >(null);
  const [sel, setSel] = useState<Area | null>(null);
  const map = useRef<M | null>(null);
  useEffect(() => {
    fetch("/api/outages")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setData)
      .catch(() => setData("error"));
  }, []);
  const ok = data && data !== "error" ? data : null;
  const feats = ok?.areas.features ?? [];
  const total = feats.reduce((s, f) => s + Number(f.properties.out), 0);
  const top = [...feats]
    .sort((a, b) => Number(b.properties.out) - Number(a.properties.out))
    .slice(0, 5);
  const open = (p: Record<string, string | number>) =>
    setSel({
      name: String(p.name),
      out: Number(p.out),
      utilities: JSON.parse(String(p.utilities)),
      precision: String(p.precision),
    });

  const onReady = ({ map: any }: ReadyMap) => {
    const m = any as unknown as M;
    map.current = m;
    if (!ok) return;
    m.addSource("outages", { type: "geojson", data: ok.areas });
    m.addLayer({
      id: "out-fill",
      type: "fill",
      source: "outages",
      paint: { "fill-color": ["get", "fill"], "fill-opacity": 0.35 },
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
    m.on(
      "click",
      "out-fill",
      (e) => e.features?.[0] && open(e.features[0].properties),
    );
  };
  const centroid = (f: Fc["features"][number]) => {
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

  if (data === "error")
    return (
      <p className="text-sm text-muted">
        DOE&apos;s outage feed (ODIN) isn&apos;t answering right now. Try again
        in a few minutes.
      </p>
    );
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2">
        <div className="panel p-3">
          <p className="text-xs text-muted">Customers out</p>
          <p className="text-2xl font-bold text-accent">
            {ok ? total.toLocaleString() : "…"}
          </p>
        </div>
        <div className="panel p-3">
          <p className="text-xs text-muted">Counties with outages</p>
          <p className="text-2xl font-bold text-accent">
            {ok ? feats.length : "…"}
          </p>
        </div>
      </div>
      {ok && (
        <WeatherMap
          center={[-96.5, 38.5]}
          zoom={3.2}
          label="Power outages by county"
          className="h-[min(60vh,30rem)]"
          page="hazards-droughts:outages"
          onReady={onReady}
        />
      )}
      {sel && (
        <section className="panel grid gap-1 p-4" aria-live="polite">
          <h3 className="font-semibold text-accent">{sel.name}</h3>
          <p className="text-sm">
            {sel.out.toLocaleString()} customers without power
          </p>
          {sel.utilities.map((u) => (
            <p key={u.name} className="text-xs text-muted">
              {u.name}: {u.out.toLocaleString()} out
              {u.served
                ? ` of ${u.served.toLocaleString()} (${((u.out / u.served) * 100).toFixed(1)}%)`
                : ""}
            </p>
          ))}
          <p className="text-xs text-muted">{sel.precision} · DOE ODIN</p>
        </section>
      )}
      <div className="flex flex-wrap gap-2 text-xs">
        {OUT_BANDS.map((b) => (
          <span key={b.key} className="inline-flex items-center gap-1.5">
            <i
              className="size-3 rounded-sm"
              style={{ background: pick(colors, `outage:${b.key}`, b.def) }}
            />
            {b.label}
          </span>
        ))}
      </div>
      {top.length > 0 && (
        <ol className="grid gap-1 text-sm">
          {top.map((f) => (
            <li key={String(f.properties.id)}>
              <button
                type="button"
                className="w-full text-left underline-offset-2 hover:underline"
                onClick={() => {
                  open(f.properties);
                  map.current?.flyTo({ center: centroid(f), zoom: 7 });
                }}
              >
                {String(f.properties.name)}:{" "}
                <b>{Number(f.properties.out).toLocaleString()}</b>
              </button>
            </li>
          ))}
        </ol>
      )}
      <p className="text-xs text-muted">
        From the Department of Energy&apos;s ODIN feed (Oak Ridge National
        Laboratory), refreshed every 10 minutes. Only utilities that report to
        ODIN are shown; other areas show no data, not zero.
      </p>
    </div>
  );
}
