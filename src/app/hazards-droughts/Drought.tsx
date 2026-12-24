"use client";

import { useEffect, useState } from "react";
import { Droplets } from "lucide-react";
import { UsMap } from "@/features/maps/UsMap";
import { RiskCities } from "@/features/maps/RiskCities";
import { USDM } from "@/lib/hazards/style";
import s from "./Hazards.module.css";
import { inColors } from "@/lib/colors/cv";

export type Trend = {
  week: string;
  d0: number;
  d1: number;
  d2: number;
  d3: number;
  d4: number;
}[];

const week = (w: string | null) =>
  w
    ? new Date(
        `${w.slice(0, 4)}-${w.slice(4, 6)}-${w.slice(6, 8)}T12:00:00Z`,
      ).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      })
    : "";

export function DroughtMonitor({
  national,
  trend,
  dc,
}: {
  national: { week: string | null; pct: number[] } | null;
  trend: Trend;
  dc: (i: number) => string;
}) {
  const max = Math.max(1, ...trend.map((t) => t.d0));
  const first = trend[0];
  const last = trend.at(-1);
  const [past, setPast] = useState<string | null>(null);
  return (
    <div className="grid gap-3">
      <DroughtMap dc={dc} week={past} />
      <DroughtHistory dc={dc} onWeek={setPast} />
      {national && (
        <section className={s.card}>
          <h3>
            <Droplets aria-hidden /> The country this week
            {national.week ? ` · ${week(national.week)}` : ""}
          </h3>
          {USDM.map((d, i) => (
            <div
              key={d.code}
              className={s.bar}
              style={{ ["--c" as string]: dc(i) }}
            >
              <span>{i === 4 ? d.code : `${d.code}+`}</span>
              <i>
                <em style={{ transform: `scaleX(${national.pct[i] / 100})` }} />
              </i>
              <b>{national.pct[i].toFixed(1)}%</b>
            </div>
          ))}
          <p className={s.small}>
            Share of the lower 48 in each category or worse.
          </p>
        </section>
      )}
      {trend.length > 2 && first && last && (
        <section className={s.card}>
          <h3>Last {trend.length} weeks</h3>
          <svg
            viewBox="0 0 300 100"
            className="w-full"
            role="img"
            aria-label="Drought trend"
          >
            {(["d0", "d1", "d2", "d3", "d4"] as const).map((k, i) => (
              <polygon
                key={k}
                fill={dc(i)}
                fillOpacity={0.85}
                points={[
                  "0,100",
                  ...trend.map(
                    (t, j) =>
                      `${(j * 300) / (trend.length - 1)},${100 - (t[k] / max) * 92}`,
                  ),
                  "300,100",
                ].join(" ")}
              />
            ))}
          </svg>
          <p className={s.small}>
            In drought (D1+): {last.d1.toFixed(1)}%,{" "}
            {last.d1 > first.d1 + 0.5
              ? "up"
              : last.d1 < first.d1 - 0.5
                ? "down"
                : "about even"}{" "}
            from {first.d1.toFixed(1)}% on {week(first.week)}.
          </p>
        </section>
      )}
    </div>
  );
}

type HWeek = {
  w: string;
  d0: number;
  d1: number;
  d2: number;
  d3: number;
  d4: number;
};

/** "Most drought since…" for a week: the last earlier week that was as dry or drier. */
export function worstSince(rows: HWeek[], i: number) {
  const v = rows[i]?.d1 ?? 0;
  for (let j = i - 1; j >= 0; j -= 1)
    if (rows[j]!.d1 >= v) return { kind: "since" as const, j };
  return { kind: "record" as const, j: -1 };
}

/** W5-9: drag back through every week since 2000 and see this drought against the worst. */
function DroughtHistory({
  dc,
  onWeek,
}: {
  dc: (i: number) => string;
  onWeek: (w: string | null) => void;
}) {
  const [rows, setRows] = useState<HWeek[] | null>(null);
  const [i, setI] = useState(-1);
  useEffect(() => {
    let live = true;
    fetch(inColors("/api/hazards/map?layer=usdm-history"))
      .then((r) => (r.ok ? r.json() : []))
      .then((v: HWeek[]) => {
        if (!live) return;
        setRows(v);
        setI(v.length - 1);
      })
      .catch(() => live && setRows([]));
    return () => {
      live = false;
    };
  }, []);
  // Ask for the map once the slider rests, not on every step of a drag.
  useEffect(() => {
    if (!rows?.length || i < 0) return;
    const t = setTimeout(
      () => onWeek(i === rows.length - 1 ? null : rows[i]!.w),
      220,
    );
    return () => clearTimeout(t);
  }, [i, rows, onWeek]);
  if (!rows?.length) return null;
  const cur = rows[i] ?? rows[rows.length - 1]!;
  const peak = rows.reduce((a, r) => (r.d1 > a.d1 ? r : a), rows[0]!);
  const ws = worstSince(rows, i);
  const yrs =
    ws.kind === "since"
      ? (Date.parse(iso(cur.w)) - Date.parse(iso(rows[ws.j]!.w))) / 3.156e10
      : 0;
  const top = Math.max(1, ...rows.map((r) => r.d0));
  const W = 600;
  const x = (k: number) => (k * W) / (rows.length - 1);
  const area = (k: keyof Omit<HWeek, "w">) =>
    [
      "0,60",
      ...rows.map(
        (r, j) => `${x(j).toFixed(1)},${(60 - (r[k] / top) * 56).toFixed(1)}`,
      ),
      `${W},60`,
    ].join(" ");
  return (
    <section className={`${s.card} ${s.hist}`}>
      <h3>
        <Droplets aria-hidden /> 25 years of drought
      </h3>
      <p className={s.histNow}>
        <b>{week(cur.w)}</b>
        <span>{cur.d1.toFixed(1)}% in drought</span>
        <em data-kind={ws.kind} key={cur.w}>
          {ws.kind === "record"
            ? "Most drought on record since 2000"
            : yrs >= 1
              ? `Most drought since ${week(rows[ws.j]!.w)}`
              : cur.w === peak.w
                ? "The record"
                : `Record: ${peak.d1.toFixed(0)}% on ${week(peak.w)}`}
        </em>
      </p>
      <svg
        viewBox={`0 0 ${W} 60`}
        className="w-full"
        preserveAspectRatio="none"
        aria-hidden
      >
        {(["d0", "d1", "d2", "d3", "d4"] as const).map((k, n) => (
          <polygon key={k} points={area(k)} fill={dc(n)} fillOpacity={0.85} />
        ))}
        <line x1={x(i)} x2={x(i)} y1={0} y2={60} className={s.histCursor} />
      </svg>
      <input
        type="range"
        min={0}
        max={rows.length - 1}
        value={i}
        onChange={(e) => setI(Number(e.target.value))}
        aria-label="Drought Monitor week"
        aria-valuetext={`${week(cur.w)}, ${cur.d1.toFixed(1)}% in drought`}
        className={s.histRange}
      />
      <div className={s.histAxis}>
        <span>{rows[0]!.w.slice(0, 4)}</span>
        <button type="button" onClick={() => setI(rows.indexOf(peak))}>
          Jump to the record
        </button>
        <button type="button" onClick={() => setI(rows.length - 1)}>
          This week
        </button>
      </div>
    </section>
  );
}
const iso = (w: string) => `${w.slice(0, 4)}-${w.slice(4, 6)}-${w.slice(6, 8)}`;

type DLayer = {
  week: string | null;
  polys: { dm: number; c: string; d: string }[];
};

/** The Drought Monitor on the national map: clean category fills under the state lines. */
function DroughtMap({
  dc,
  view,
  title = "U.S. Drought Monitor",
  week: past,
}: {
  dc: (i: number) => string;
  view?: { x: number; y: number; w: number };
  title?: string;
  /** A past week (YYYYMMDD) from the 25 year scrubber; null for this week. */
  week?: string | null;
}) {
  const [d, setD] = useState<DLayer | "error" | null>(null);
  useEffect(() => {
    let live = true;
    fetch(
      inColors(
        past
          ? `/api/hazards/map?layer=usdm&week=${past}`
          : "/api/hazards/map?layer=usdm&shape=albers",
      ),
    )
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((v: DLayer) => live && setD(v))
      .catch(() => live && setD("error"));
    return () => {
      live = false;
    };
  }, [past]);
  const ok = d && d !== "error" ? d : null;
  return (
    <UsMap
      title={title}
      sub={ok?.week ? week(ok.week) : null}
      legend={USDM.map((x, i) => ({
        label: `${x.code} ${x.label}`,
        color: dc(i),
      }))}
      status={!d ? "loading" : d === "error" ? "error" : "ready"}
      file="sswx-drought-monitor"
      view={view}
      active={
        ok?.polys.length
          ? (() => {
              const w = Math.max(...ok.polys.map((p) => p.dm));
              return `${USDM[w].code} ${USDM[w].label}`;
            })()
          : null
      }
      overlay={
        ok && (
          <RiskCities
            areas={ok.polys.map((p) => ({ d: p.d, level: p.dm }))}
            minLevel={2}
            max={4}
          />
        )
      }
    >
      {ok?.polys.map((p, i) => (
        <path
          key={i}
          d={p.d}
          fill={dc(p.dm)}
          fillOpacity={0.88}
          stroke={dc(p.dm)}
          strokeWidth={0.6}
          strokeLinejoin="round"
        />
      ))}
    </UsMap>
  );
}
