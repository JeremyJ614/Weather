"use client";

import { useEffect, useState } from "react";
import { usePlaces } from "@/features/location/usePlaces";
import { pick, type Colors } from "@/lib/colors/pick";
import { GLOFAS } from "@/lib/flood/glofas";

/**
 * GloFAS River Outlook (docs/13 §7): the European flood model's river flow for the cell nearest
 * the saved place, past 60 days and next 30, with the forecast range and the normal for the date.
 */
type Q = (number | null)[];
type D = {
  time: string[];
  river_discharge: Q;
  river_discharge_median: Q;
  river_discharge_min: Q;
  river_discharge_max: Q;
  river_discharge_p25: Q;
  river_discharge_p75: Q;
  river_discharge_mean: Q;
};

export function RiverOutlook({ colors }: { colors?: Colors }) {
  const { active } = usePlaces();
  const [d, setD] = useState<{ k: string; v: D | "error" } | null>(null);
  const [cfs, setCfs] = useState(false);
  const k = active ? `${active.lat.toFixed(2)},${active.lon.toFixed(2)}` : "";
  useEffect(() => {
    if (!active) return;
    let on = true;
    fetch(
      `https://flood-api.open-meteo.com/v1/flood?latitude=${active.lat}&longitude=${active.lon}&daily=river_discharge,river_discharge_mean,river_discharge_median,river_discharge_max,river_discharge_min,river_discharge_p25,river_discharge_p75&past_days=60&forecast_days=30`,
    )
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: { daily: D }) => on && setD({ k, v: j.daily }))
      .catch(() => on && setD({ k, v: "error" }));
    return () => {
      on = false;
    };
  }, [active, k]);
  const c = (i: number) => pick(colors, GLOFAS[i].key, GLOFAS[i].def);
  if (!active)
    return (
      <p className="text-sm text-muted">
        Set your location on the Homepage to see the river outlook near you.
      </p>
    );
  const v = d?.k === k ? d.v : null;
  if (!v)
    return <p className="text-sm text-muted">Loading the river forecast…</p>;
  if (v === "error")
    return (
      <p className="text-sm text-muted">
        The GloFAS river forecast isn&apos;t answering right now.
      </p>
    );
  const f = cfs ? 35.3147 : 1;
  const today = v.time.indexOf(new Date().toISOString().slice(0, 10));
  const t0 = today < 0 ? 60 : today;
  const all = [...v.river_discharge, ...v.river_discharge_max].filter(
    (x): x is number => x != null,
  );
  const max = Math.max(...all, 1) * 1.08;
  const W = 600,
    H = 240,
    n = v.time.length;
  const x = (i: number) => (i / (n - 1)) * W;
  const y = (q: number) => H - (q / max) * H;
  const line = (a: Q, from = 0, to = n) =>
    a
      .slice(from, to)
      .map((q, i) =>
        q == null
          ? ""
          : `${i ? "L" : "M"}${x(from + i).toFixed(1)},${y(q).toFixed(1)}`,
      )
      .join("");
  const band = (lo: Q, hi: Q) => {
    const idx = [...Array(n).keys()].filter(
      (i) => i >= t0 && lo[i] != null && hi[i] != null,
    );
    if (!idx.length) return "";
    return `M${idx.map((i) => `${x(i)},${y(hi[i]!)}`).join("L")}L${[...idx]
      .reverse()
      .map((i) => `${x(i)},${y(lo[i]!)}`)
      .join("L")}Z`;
  };
  const peak = Math.max(
    ...v.river_discharge_median.slice(t0, t0 + 7).map((q) => q ?? 0),
  );
  const norm = Math.max(
    ...v.river_discharge_mean.slice(t0, t0 + 7).map((q) => q ?? 0),
    0.001,
  );
  const ratio = peak / norm;
  const head =
    ratio > 1.5
      ? "Heading above normal this week"
      : ratio < 0.67
        ? "Running below normal"
        : "Near normal for the date";
  return (
    <div className="grid gap-3">
      <h3 className="text-lg font-semibold text-accent">{head}</h3>
      <p className="text-xs text-muted">
        Peak in the next 7 days:{" "}
        {(peak * f).toLocaleString(undefined, { maximumFractionDigits: 0 })}{" "}
        {cfs ? "ft³/s" : "m³/s"} ({ratio.toFixed(1)}× normal)
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        role="img"
        aria-label="River flow, past 60 days and next 30"
      >
        <path
          d={band(v.river_discharge_min, v.river_discharge_max)}
          fill={c(2)}
          opacity={0.12}
        />
        <path
          d={band(v.river_discharge_p25, v.river_discharge_p75)}
          fill={c(2)}
          opacity={0.28}
        />
        <path
          d={line(v.river_discharge_mean)}
          stroke={c(3)}
          strokeDasharray="5 5"
          fill="none"
          strokeWidth={1.4}
        />
        <path
          d={line(v.river_discharge, 0, t0 + 1)}
          stroke={c(0)}
          fill="none"
          strokeWidth={2}
        />
        <path
          d={line(v.river_discharge_median, t0)}
          stroke={c(1)}
          fill="none"
          strokeWidth={2.4}
        />
        <line
          x1={x(t0)}
          x2={x(t0)}
          y1={0}
          y2={H}
          stroke="currentColor"
          opacity={0.35}
        />
      </svg>
      <div className="flex flex-wrap gap-3 text-xs">
        {GLOFAS.map((g, i) => (
          <span key={g.key} className="inline-flex items-center gap-1.5">
            <i className="h-1 w-4 rounded" style={{ background: c(i) }} />
            {g.label}
          </span>
        ))}
        <button
          type="button"
          className="ml-auto underline"
          onClick={() => setCfs(!cfs)}
        >
          {cfs ? "Show m³/s" : "Show ft³/s"}
        </button>
      </div>
      <p className="text-xs text-muted">
        GloFAS is the European flood model&apos;s river forecast (via
        Open-Meteo), for the river cell nearest your place. It&apos;s a model
        estimate, not an NWS river forecast.
      </p>
    </div>
  );
}
