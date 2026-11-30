"use client";

import { useEffect, useState } from "react";
import { usePlaces } from "@/features/location/usePlaces";
import { pick, type Colors } from "@/lib/colors/pick";
import { GLOFAS } from "@/lib/flood/glofas";
import type { Gauge } from "@/lib/flood/gauges";
import { RiverSearch } from "./RiverSearch";

/**
 * GloFAS River Outlook (docs/13 §7): the European flood model's river flow at a river gauge (the
 * one searched for, else the saved place's nearest), past 60 days and next 30, with the forecast
 * range and the normal for the date, beside the NWS gauge's own reading.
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

/** Flow is in m³/s (the API converts the gauge's kcfs or cfs). */
type Reading = {
  stage: number;
  unit: string;
  flow: number | null;
  cat: string;
  at: string;
};

const FLOOD = "https://flood-api.open-meteo.com/v1/flood";

/**
 * The GloFAS cell (0.05°) for a gauge: of the 25 cells around it, the one whose flow today is
 * closest to the gauge's measured flow, or without one, the biggest river in the 9 closest.
 */
async function snap(
  lat: number,
  lon: number,
  flow: number | null,
): Promise<[number, number]> {
  const off = [-0.1, -0.05, 0, 0.05, 0.1];
  const pts = off.flatMap((a) => off.map((b) => [lat + a, lon + b] as const));
  try {
    const r = await fetch(
      `${FLOOD}?latitude=${pts.map((p) => p[0].toFixed(3)).join(",")}&longitude=${pts.map((p) => p[1].toFixed(3)).join(",")}&daily=river_discharge&past_days=1&forecast_days=1`,
    );
    if (!r.ok) throw new Error();
    const j = (await r.json()) as { daily: { river_discharge: Q } }[];
    const q = j.map((c) => c.daily.river_discharge.find((x) => x != null) ?? 0);
    let best = 12;
    if (flow && flow > 0) {
      let err = Infinity;
      q.forEach((x, i) => {
        const e = x > 0 ? Math.abs(Math.log(x / flow)) : Infinity;
        if (e < err) [err, best] = [e, i];
      });
    } else
      q.forEach((x, i) => {
        const inner =
          Math.abs((i % 5) - 2) < 2 && Math.abs(((i / 5) | 0) - 2) < 2;
        if (inner && x > q[best]) best = i;
      });
    return [pts[best][0], pts[best][1]];
  } catch {
    return [lat, lon];
  }
}
type Status = {
  name: string;
  now: Reading | null;
  next: Reading | null;
  flood: Record<"action" | "minor" | "moderate" | "major", number | null>;
  url: string;
};
const CAT: Record<string, string> = {
  no_flooding: "No flooding",
  action: "Near flood stage",
  minor: "Minor flooding",
  moderate: "Moderate flooding",
  major: "Major flooding",
};

export function RiverOutlook({ colors }: { colors?: Colors }) {
  const { active } = usePlaces();
  /** A river or place the viewer searched for; otherwise the saved place's nearest gauge. */
  const [picked, setPicked] = useState<{ g: Gauge; near?: string } | null>(
    null,
  );
  const [auto, setAuto] = useState<{ k: string; g: Gauge | null } | null>(null);
  const [d, setD] = useState<{ k: string; v: D | "error" } | null>(null);
  const [st, setSt] = useState<{ lid: string; v: Status | null } | null>(null);
  const [cfs, setCfs] = useState(false);
  const home = active
    ? `${active.lat.toFixed(2)},${active.lon.toFixed(2)}`
    : "";

  // The saved place's nearest river gauge.
  useEffect(() => {
    if (!active || picked) return;
    let on = true;
    fetch(`/api/flood/rivers?lat=${active.lat}&lon=${active.lon}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(
        (b: { gauges: Gauge[] }) =>
          on && setAuto({ k: home, g: b.gauges[0] ?? null }),
      )
      .catch(() => on && setAuto({ k: home, g: null }));
    return () => {
      on = false;
    };
  }, [active, home, picked]);

  const g = picked?.g ?? (auto?.k === home ? auto.g : null);
  // Without a gauge (none answered), the river cell at the saved place itself.
  const at = g ?? (auto?.k === home && active ? active : null);
  const k = at ? `${at.lat.toFixed(3)},${at.lon.toFixed(3)}` : "";

  // The NWS gauge's own reading and flood stages.
  const gid = g?.lid ?? "";
  useEffect(() => {
    if (!gid) return;
    let on = true;
    fetch(`/api/flood/gauge?lid=${gid}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((v: Status) => on && setSt({ lid: gid, v }))
      .catch(() => on && setSt({ lid: gid, v: null }));
    return () => {
      on = false;
    };
  }, [gid]);

  // GloFAS for the river cell that matches the gauge: its measured flow when it has one, else
  // the biggest river right at the point (a gauge's own spot often falls beside the river cell).
  const lid = g?.lid ?? "";
  const status = st?.lid === lid ? st.v : null;
  const flowKnown = !g || st?.lid === lid;
  const flow = status?.now?.flow ?? null;
  useEffect(() => {
    if (!at || !flowKnown) return;
    let on = true;
    snap(at.lat, at.lon, flow)
      .then(([lat, lon]) =>
        fetch(
          `${FLOOD}?latitude=${lat}&longitude=${lon}&daily=river_discharge,river_discharge_mean,river_discharge_median,river_discharge_max,river_discharge_min,river_discharge_p25,river_discharge_p75&past_days=60&forecast_days=30`,
        ),
      )
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: { daily: D }) => on && setD({ k, v: j.daily }))
      .catch(() => on && setD({ k, v: "error" }));
    return () => {
      on = false;
    };
    // `k` is the point; the object itself changes identity every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k, flowKnown, flow]);

  const c = (i: number) => pick(colors, GLOFAS[i].key, GLOFAS[i].def);
  const search = (
    <RiverSearch onPick={(gauge, near) => setPicked({ g: gauge, near })} />
  );
  const v = d?.k === k ? d.v : null;
  const where = g ? (
    <div className="grid gap-1">
      <p className="text-sm">
        <b className="text-text">{g.name}</b>
        <span className="text-muted"> · {g.st}</span>
      </p>
      <p className="text-xs text-muted">
        {picked?.near
          ? `The nearest river gauge to ${picked.near}`
          : picked
            ? "The river gauge you picked"
            : `The nearest river gauge to your place${g.mi !== undefined ? ` (${g.mi} mi)` : ""}`}
        {picked && (
          <>
            {" · "}
            <button
              type="button"
              className="underline"
              onClick={() => setPicked(null)}
            >
              Back to my place
            </button>
          </>
        )}
      </p>
      {status?.now && (
        <p className="text-xs">
          NWS gauge now: <b>{status.now.stage.toFixed(1)}</b> {status.now.unit},{" "}
          {CAT[status.now.cat] ?? "no flood stage set"}
          {status.flood.minor !== null &&
            ` · flood stage ${status.flood.minor} ${status.now.unit}`}
          {status.next &&
            ` · forecast ${status.next.stage.toFixed(1)} ${status.next.unit}`}{" "}
          ·{" "}
          <a
            href={status.url}
            target="_blank"
            rel="noreferrer"
            className="text-accent underline"
          >
            NWS hydrograph
          </a>
        </p>
      )}
    </div>
  ) : null;

  if (!at)
    return (
      <div className="grid gap-3">
        {search}
        <p className="text-sm text-muted">
          {active
            ? "Finding the nearest river…"
            : "Search a river or a place, or set your location on the Homepage to see the river nearest you."}
        </p>
      </div>
    );
  if (!v)
    return (
      <div className="grid gap-3">
        {search}
        {where}
        <p className="text-sm text-muted">Loading the river forecast…</p>
      </div>
    );
  if (v === "error")
    return (
      <div className="grid gap-3">
        {search}
        {where}
        <p className="text-sm text-muted">
          The GloFAS river forecast isn&apos;t answering right now.
        </p>
      </div>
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
      {search}
      {where}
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
        The chart is GloFAS, the European flood model&apos;s river forecast (via
        Open-Meteo), for the river cell at this gauge. It&apos;s a model
        estimate; the NWS gauge line above is the official reading.
      </p>
    </div>
  );
}
