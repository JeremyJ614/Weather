"use client";

import { DrawIn, InfoScrub, gridInV } from "@/components/charts/InfoScrub";
import { useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { BarChart3, Clapperboard, Radar, Wind } from "lucide-react";
import { HomeTabs } from "@/features/news/HomeTabs";

import { usePlaces } from "@/features/location/usePlaces";
import { pick, type Colors } from "@/lib/colors/pick";
import { COMPARE } from "@/lib/radar/compare";
import { Wait } from "@/components/ui/Wait";
import s from "./RadarView.module.css";

/** Radar & Model Runs: the Jet Stream Globe, live radar, model map loops and the model comparison. */
export function RadarView({
  colors,
  jet,
}: {
  colors: Colors;
  /** The Jet Stream Globe (Admin → Maps & Globes picks its look). */
  jet: ReactNode;
}) {
  // A time machine link opens its tab; the radar reads the rest of the address itself.
  const [open, setOpen] = useState<string>();
  useEffect(() => {
    const t = setTimeout(() => {
      if (new URLSearchParams(location.search).has("when")) setOpen("r-radar");
    }, 0);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="grid gap-4">
      <HomeTabs
        label="Radar"
        active={open}
        tabs={[
          {
            id: "r-jet",
            label: "Jet Stream Globe",
            icon: <Wind aria-hidden />,
            panel: jet,
          },
          {
            id: "r-radar",
            label: "Radar",
            icon: <Radar aria-hidden />,
            panel: <RadarMap />,
          },
          {
            id: "r-runs",
            label: "Model Runs",
            icon: <Clapperboard aria-hidden />,
            panel: <ModelRuns />,
          },
          {
            id: "r-compare",
            label: "Model Compare",
            icon: <BarChart3 aria-hidden />,
            panel: <Compare colors={colors} />,
          },
        ]}
      />
      <p className={s.foot}>
        Sources: NEXRAD mosaic tiles (Iowa Environmental Mesonet), MRMS maps
        drawn from NOAA&apos;s own files (AWS Open Data) or from SSEC RealEarth,
        GOES (SSEC RealEarth), model maps drawn from NOAA&apos;s HRRR, RRFS, GFS
        and RRFS Ensemble (REFS) files (AWS Open Data and NOMADS) and from
        ECMWF&apos;s open data (the Euro, © ECMWF, CC BY 4.0, modified), and
        model forecasts from Open-Meteo.
      </p>
    </div>
  );
}

// Each tab's code loads with the tab, not with the page (the globe opens first).
const RadarMap = dynamic(
  () => import("@/features/radar/RadarMap").then((m) => m.RadarMap),
  { ssr: false, loading: () => <Wait h={620} label="Loading the radar" /> },
);
const Nowcast = dynamic(
  () => import("@/features/models/Nowcast").then((m) => m.Nowcast),
  { ssr: false, loading: () => <Wait h={460} /> },
);
const ModelViewer = dynamic(
  () => import("@/features/models/ModelViewer").then((m) => m.ModelViewer),
  {
    ssr: false,
    loading: () => <Wait h={620} label="Loading the model viewer" />,
  },
);

/** Every model there is a viewer for, with what it's best at. */
const RUNS = [
  [
    "hrrr",
    "HRRR · 3 km",
    "The storm-scale model forecasters lean on for today: a new run every hour. Drawn from NOAA's own files, smooth between grid points, never beyond a value the model produced.",
  ],
  [
    "rrfs",
    "RRFS · 3 km",
    "NOAA's newest storm-scale model, built to take over from the HRRR: every hour out to 84 on the main runs, and every 15 minutes for the first 18 hours.",
  ],
  [
    "gfs",
    "GFS · 25 km",
    "NOAA's global model: four runs a day, five days ahead here. Drawn from NOAA's own files, smooth between grid points, never beyond a value the model produced.",
  ],
  [
    "ecmwf",
    "Euro · 25 km",
    "The European model (ECMWF), the most accurate global model over the years: out to 15 days on the 00Z and 12Z runs, 6 days on the two between.",
  ],
  [
    "refs",
    "RRFS Ensemble",
    "RRFS Ensemble (REFS, the RRFS Ensemble Forecast System): NOAA's 14-member, 3 km ensemble, the successor to HREF. Chance maps show how likely, out of 100, the threshold is met near a point; mean and PMM maps show the ensemble's best single picture.",
  ],
  ["now", "Nowcast · 15 min", ""],
] as const;

function ModelRuns() {
  const [tab, setTab] = useState<(typeof RUNS)[number][0]>("hrrr");
  return (
    <div className="grid gap-3">
      <div className={s.modelTabs} role="group" aria-label="Model">
        {RUNS.map(([k, l]) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === tab}
            onClick={() => setTab(k)}
          >
            {l}
          </button>
        ))}
      </div>
      {tab === "now" ? <Nowcast /> : <ModelViewer key={tab} model={tab} />}
      <p className={s.muted}>{RUNS.find(([k]) => k === tab)?.[2]}</p>
    </div>
  );
}

type Cmp = {
  time: string[];
  models: {
    key: string;
    label: string;
    temp: (number | null)[];
    rain: number;
  }[];
};

export function Compare({ colors }: { colors: Colors }) {
  const { active } = usePlaces();
  const key = active ? `${active.lat},${active.lon}` : "";
  const [res, setRes] = useState<{ key: string; d: Cmp | "error" } | null>(
    null,
  );
  useEffect(() => {
    if (!active) return;
    let live = true;
    fetch(`/api/models/compare?lat=${active.lat}&lon=${active.lon}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Cmp) => live && setRes({ key, d }))
      .catch(() => live && setRes({ key, d: "error" }));
    return () => {
      live = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- key is the place
  if (!active)
    return (
      <p className={s.muted}>
        Set your location on the Homepage to compare every model for your spot.
      </p>
    );
  const d = res?.key === key ? res.d : null;
  if (!d)
    return <p className={s.muted}>Asking every model about {active.label}…</p>;
  if (d === "error" || !d.models.length)
    return (
      <p className={s.muted}>The model feed isn&apos;t answering right now.</p>
    );
  const c = (k: string) =>
    pick(
      colors,
      `runs:${k}`,
      COMPARE.find((m) => m.key === k)?.color ?? "#888888",
    );
  const all = d.models.flatMap((m) =>
    m.temp.filter((x): x is number => x != null),
  );
  const lo = Math.min(...all) - 2;
  const hi = Math.max(...all) + 2;
  const n = d.time.length;
  const x = (i: number) => 24 + (i * 330) / Math.max(1, n - 1);
  const y = (t: number) => 10 + ((hi - t) / (hi - lo)) * 110;
  const maxRain = Math.max(0.05, ...d.models.map((m) => m.rain));
  const highs = d.models.map((m) =>
    Math.max(...m.temp.slice(0, 24).filter((v): v is number => v != null)),
  );
  const spread = Math.max(...highs) - Math.min(...highs);
  return (
    <div className="grid gap-3">
      <p className={s.lead}>
        {active.label}: the models{" "}
        {spread <= 3 ? "agree" : spread <= 7 ? "mostly agree" : "disagree"} on
        the next 24 hours — highs range {Math.min(...highs)}° to{" "}
        {Math.max(...highs)}°.
      </p>
      <svg
        viewBox="0 0 360 140"
        className="w-full"
        role="img"
        aria-label="Temperature by model, next 48 hours"
      >
        <g className={gridInV}>
          {[0, 12, 24, 36].map((h) => (
            <line
              key={h}
              x1={x(h)}
              x2={x(h)}
              y1="8"
              y2="122"
              stroke="var(--line)"
            />
          ))}
        </g>
        {[0, 12, 24, 36].map((h) => (
          <g key={h}>
            <text x={x(h) + 2} y="134" fontSize="7" fill="var(--muted)">
              {new Date(d.time[h] ?? d.time[0]).toLocaleString("en-US", {
                weekday: "short",
                hour: "numeric",
              })}
            </text>
          </g>
        ))}
        {[lo + 2, (lo + hi) / 2, hi - 2].map((t) => (
          <text key={t} x="2" y={y(t) + 2} fontSize="7" fill="var(--muted)">
            {Math.round(t)}°
          </text>
        ))}
        <DrawIn width={360} height={140}>
          {d.models.map((m) => (
            <polyline
              key={m.key}
              fill="none"
              stroke={c(m.key)}
              strokeWidth="1.7"
              strokeLinejoin="round"
              points={m.temp
                .flatMap((t, i) => (t == null ? [] : [`${x(i)},${y(t)}`]))
                .join(" ")}
            />
          ))}
        </DrawIn>
        <InfoScrub
          label="Temperature by model"
          x0={x(0)}
          x1={x(n - 1)}
          top={10}
          bottom={120}
          width={360}
          height={140}
          title={(i) =>
            new Date(d.time[i] ?? d.time[0]).toLocaleString("en-US", {
              weekday: "short",
              hour: "numeric",
            })
          }
          series={d.models.map((m) => ({
            key: m.key,
            label: m.label,
            color: c(m.key),
            y: m.temp.map((t) => (t == null ? null : y(t))),
            text: m.temp.map((t) => (t == null ? null : `${Math.round(t)}°`)),
          }))}
        />
      </svg>
      <ul className={s.models}>
        {d.models.map((m) => (
          <li key={m.key} style={{ ["--c" as string]: c(m.key) }}>
            <i />
            <b>{m.label}</b>
            <span>
              high{" "}
              {Math.max(
                ...m.temp.slice(0, 24).filter((v): v is number => v != null),
              )}
              °
            </span>
            <em>
              <u style={{ transform: `scaleX(${m.rain / maxRain})` }} />
            </em>
            <span>{m.rain.toFixed(2)}″ rain</span>
          </li>
        ))}
      </ul>
      <p className={s.muted}>
        Lines: temperature for the next 48 hours. Bars: rain each model expects
        over the same time.
      </p>
    </div>
  );
}
