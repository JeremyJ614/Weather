"use client";

import { useMemo } from "react";
import { pick } from "@/lib/colors/pick";
import { GAUGE_LEVELS } from "@/lib/rivers/style";
import type { Gauge, Hydro } from "@/lib/rivers/data";
import { useColors, useFeed, useScene } from "../core";
import {
  Bars,
  Board,
  Empty,
  Mini,
  Panel,
  Where,
  css,
  useDone,
  usePlace,
} from "./PlaceKit";
import RiverCut from "./looks/RiverCut";
import { LiveTerrain } from "./Terrain";
import p from "./Place.module.css";

/**
 * The River & Flood Gauges screen of Jay's Social Corner: for one place, the NWS river gauge
 * nearest it (or the highest one nearby): stage now, flood category, how far from flood stage,
 * the 6-hour trend and the forecast crest. Two designs (`opt.look`): the hydrograph (last 3 days
 * and the official forecast against the flood stages), or a swaying 3D graph of the nearest
 * gauges' stage as a share of their flood stage. The numbers are the River & Flood Gauges page's
 * own (`/api/rivers/near`, `/api/rivers/gauge`).
 */
type Near = Gauge & { miles: number };
type Hyd = { observed: Hydro; forecast: Hydro; units: string };

const ORDER = ["normal", "action", "minor", "moderate", "major"];
const rank = (g: Gauge) => ORDER.indexOf(g.level);
const share = (g: Gauge) =>
  g.stage != null && g.flood ? g.stage / g.flood : 0;
const dayHour = (t: string | number) =>
  new Date(t).toLocaleString("en-US", { weekday: "short", hour: "numeric" });
const r1 = (v: number) => (Math.round(v * 10) / 10).toString();
/** A signed change to one decimal; a hair either way is steady, not "-0.0". */
const signed = (v: number) =>
  Math.abs(v) < 0.05
    ? "0.0"
    : `${v > 0 ? "+" : ""}${(Math.round(v * 10) / 10).toFixed(1)}`;

/** The category a stage reaches on one gauge's own thresholds. */
function category(g: Gauge, v: number): string {
  if (g.major != null && v >= g.major) return "major";
  if (g.moderate != null && v >= g.moderate) return "moderate";
  if (g.flood != null && v >= g.flood) return "minor";
  if (g.action != null && v >= g.action) return "action";
  return "normal";
}

/** A gauge's record as one line in time: observed, then the forecast. */
const seqOf = (h?: Hyd | null) =>
  h
    ? [...h.observed, ...h.forecast].map((x) => ({
        t: Date.parse(x.t),
        v: x.v,
      }))
    : [];

function at(seq: { t: number; v: number }[], t: number): number | null {
  if (!seq.length || t < seq[0].t || t > seq[seq.length - 1].t) return null;
  let i = 1;
  while (i < seq.length - 1 && seq[i].t < t) i++;
  const a = seq[i - 1];
  const b = seq[i];
  return b.t === a.t ? b.v : a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t);
}

/** Up to four hydrographs at once (hooks cannot loop). */
function useHydros(ids: (string | undefined)[]) {
  const u = (i: number) => (ids[i] ? `/api/rivers/gauge?id=${ids[i]}` : null);
  return [
    useFeed<Hyd>(u(0), 900_000),
    useFeed<Hyd>(u(1), 900_000),
    useFeed<Hyd>(u(2), 900_000),
    useFeed<Hyd>(u(3), 900_000),
  ];
}

export default function Rivers() {
  return useScene().opt.look === "water" ? <RiverCut /> : <Stages />;
}

function Stages() {
  const ctx = useScene();
  const look = String(ctx.opt.look ?? "hydro");
  const worst = String(ctx.opt.pick ?? "nearest") === "worst";
  const pl = usePlace();
  const colors = useColors();
  const near = useFeed<{ gauges: Near[] }>(
    `/api/rivers/near?lat=${pl.lat}&lon=${pl.lon}`,
    600_000,
  );
  const list = useMemo(
    () => (near.data?.gauges ?? []).filter((g) => g.stage != null),
    [near.data],
  );
  const main = useMemo(
    () =>
      worst
        ? [...list].sort((a, b) => rank(b) - rank(a) || share(b) - share(a))[0]
        : list[0],
    [list, worst],
  );
  // The 3D graph's rows: the main gauge and the nearest others that have a flood stage.
  const rows = useMemo(
    () =>
      look === "d3" && main
        ? [main, ...list.filter((g) => g.id !== main.id)]
            .filter((g) => g.flood != null)
            .slice(0, 4)
        : [],
    [look, list, main],
  );
  const ids = useMemo(
    () => [...new Set([main?.id, ...rows.map((g) => g.id)])].slice(0, 4),
    [main, rows],
  );
  const hy = useHydros(ids);
  const mine = hy[0].data;
  const settled = !!near.data || near.failed;
  useDone(settled && ids.every((_, i) => !!hy[i].data || hy[i].failed));

  if (!main)
    return settled ? (
      <Empty
        title={near.failed ? "No gauges to show" : "No river gauge near here"}
        text={
          near.failed
            ? "The river gauge service is not answering for this place right now. River gauges cover U.S. places."
            : "The nearest National Weather Service river gauge with a reading is more than 75 miles away."
        }
      />
    ) : null;

  const c = (lvl: string) =>
    pick(
      colors,
      `gauge:${lvl}`,
      GAUGE_LEVELS.find((l) => l.key === lvl)?.color ?? "#22c55e",
    );
  const label = (lvl: string) =>
    GAUGE_LEVELS.find((l) => l.key === lvl)?.label ?? lvl;
  const g = main;
  const u = mine?.units || g.units;
  const obs = mine?.observed ?? [];
  const fc = mine?.forecast ?? [];
  const lastObs = obs.at(-1);
  const now = lastObs?.v ?? g.stage ?? 0;
  const lvl = g.level === "normal" ? category(g, now) : g.level;
  const tone = c(lvl);
  // The 6-hour change.
  const tNow = lastObs ? Date.parse(lastObs.t) : null;
  const back =
    tNow != null
      ? [...obs].reverse().find((x) => Date.parse(x.t) <= tNow - 6 * 3600_000)
      : undefined;
  const delta = back ? Math.round((now - back.v) * 100) / 100 : null;
  const crest = fc.length ? fc.reduce((m, x) => (x.v > m.v ? x : m)) : null;
  const higher = crest && crest.v > now + 0.2 ? crest : null;
  const gap = g.flood != null ? Math.round((now - g.flood) * 10) / 10 : null;
  const ref = g.flood != null ? g.flood : g.action;
  const refName = g.flood != null ? "Flood stage" : "Action stage";

  const hero = (
    <div className={p.hero} style={css(tone)}>
      <small>{label(lvl)}</small>
      <strong style={{ fontSize: "calc(var(--u) * 120)" }}>
        {r1(now)}
        <i>{u}</i>
      </strong>
      <span>
        {g.river || g.name} · {g.name}, {g.state}
      </span>
      <p>
        {gap != null
          ? `${Math.abs(gap)} ${u} ${gap >= 0 ? "above" : "below"} flood stage. `
          : ""}
        {delta == null
          ? ""
          : Math.abs(delta) < 0.1
            ? "Holding steady over the last 6 hours. "
            : `${delta > 0 ? "Rising" : "Falling"} ${r1(Math.abs(delta))} ${u} in 6 hours. `}
        {higher
          ? `Forecast to crest at ${r1(higher.v)} ${u} ${dayHour(higher.t)}.`
          : fc.length
            ? "No higher crest in the forecast."
            : ""}
      </p>
    </div>
  );

  const tiles = (
    <Mini
      items={[
        { k: "Stage now", v: `${r1(now)} ${u}`, sub: label(lvl), c: tone },
        {
          k: "Last 6 hours",
          v: delta == null ? "–" : `${signed(delta)} ${u}`,
          sub:
            delta == null
              ? undefined
              : Math.abs(delta) < 0.1
                ? "Steady"
                : delta > 0
                  ? "Rising"
                  : "Falling",
          c: delta != null && delta > 0.1 ? c("action") : c("normal"),
        },
        {
          k: "Forecast crest",
          v: crest ? `${r1(crest.v)} ${u}` : "–",
          sub: crest ? dayHour(crest.t) : "No forecast",
          c: crest ? c(category(g, crest.v)) : c("normal"),
        },
        ...(ref != null
          ? [
              {
                k: refName,
                v: `${ref} ${u}`,
                sub: g.name,
                c: c(g.flood != null ? "minor" : "action"),
              },
            ]
          : []),
      ]}
    />
  );

  const withFlood = list.filter((x) => x.flood != null);
  const nearby = [
    ...withFlood,
    ...list.filter((x) => x.flood == null && (x.stage ?? 0) < 200),
  ].slice(0, 4);
  const nearbyPanel = (
    <Panel head="Gauges near here">
      <Bars rows={nearbyRows(nearby, c)} />
    </Panel>
  );

  if (look === "d3") {
    const seqs = rows.map((_, i) => seqOf(hy[ids.indexOf(rows[i].id)]?.data));
    const nowT = Math.max(
      0,
      ...seqs.map((s, i) => {
        const o = hy[ids.indexOf(rows[i].id)]?.data?.observed ?? [];
        return o.length ? Date.parse(o[o.length - 1].t) : 0;
      }),
    );
    const t0 = nowT - 72 * 3600_000;
    const end = Math.max(
      nowT,
      ...seqs.map((s) => (s.length ? s[s.length - 1].t : 0)),
    );
    const t1 = Math.min(end, nowT + 5 * 24 * 3600_000);
    const N = 40;
    const times = Array.from(
      { length: N },
      (_, j) => t0 + ((t1 - t0) * j) / (N - 1),
    );
    const raw = rows.map((_, i) => times.map((t) => at(seqs[i], t)));
    const values = rows.map((row, i) =>
      raw[i].map((v) => (v == null ? null : Math.max(0, v / (row.flood ?? 1)))),
    );
    const top = Math.max(1.25, ...values.flatMap((r) => r.map((v) => v ?? 0)));
    const day = (t: number) => new Date(t).getDate();
    const ready = nowT > 0 && rows.length > 0;
    return (
      <Board>
        <Where label={`${pl.label} · rivers near here`} />
        <div className={p.cols}>
          <div className={p.stack}>
            {hero}
            {tiles}
          </div>
          <Panel head="Stage as a share of flood stage">
            {ready ? (
              <LiveTerrain
                rows={rows.map((row) => ({
                  label: row.name.slice(0, 11),
                  color: c(row.level),
                }))}
                values={values}
                max={top}
                ticks={times.map((t, j) =>
                  j === 0 || day(t) !== day(times[j - 1])
                    ? new Date(t).toLocaleDateString("en-US", {
                        weekday: "short",
                      })
                    : undefined,
                )}
                dim={times.map((t) => t > nowT)}
                planes={[{ at: 1, color: c("minor"), label: "Flood stage" }]}
                cell={(r, j) => {
                  const x = raw[r][j];
                  return c(x == null ? "normal" : category(rows[r], x));
                }}
                aspect={2.05}
              />
            ) : (
              <Empty
                title="Gauges loading"
                text="Waiting for the gauges' last three days."
              />
            )}
          </Panel>
        </div>
      </Board>
    );
  }

  // Design A: the hydrograph.
  const seq = [...obs, ...fc];
  const W = 1000;
  const H = 290;
  const L = 64;
  const R = 150;
  const T = 24;
  const B = 44;
  const tA = seq.length ? Date.parse(seq[0].t) : 0;
  const tB = seq.length ? Date.parse(seq[seq.length - 1].t) : 1;
  const vals = seq.map((x) => x.v);
  const marks = (
    [
      ["action", g.action],
      ["minor", g.flood],
      ["moderate", g.moderate],
      ["major", g.major],
    ] as [string, number | null][]
  ).filter((m): m is [string, number] => m[1] != null);
  const lo0 = vals.length ? Math.min(...vals) : 0;
  const hi0 = vals.length ? Math.max(...vals) : 1;
  const near2 = marks
    .filter((m) => m[1] <= hi0 + (hi0 - lo0 || 1) * 1.4)
    .map((m) => m[1]);
  const lo = Math.min(lo0, ...near2);
  const hi = Math.max(hi0, ...near2);
  const pad = (hi - lo || 1) * 0.16;
  const yLo = lo - pad;
  const yHi = hi + pad;
  const X = (t: number) => L + ((t - tA) / (tB - tA || 1)) * (W - L - R);
  const Y = (v: number) => T + (1 - (v - yLo) / (yHi - yLo || 1)) * (H - T - B);
  const path = (h: Hydro) =>
    h
      .map(
        (x, i) =>
          `${i ? "L" : "M"}${X(Date.parse(x.t)).toFixed(1)},${Y(x.v).toFixed(1)}`,
      )
      .join("");
  const days: number[] = [];
  if (seq.length) {
    const d = new Date(tA);
    d.setHours(24, 0, 0, 0);
    for (let t = d.getTime(); t < tB; t += 24 * 3600_000) days.push(t);
  }
  const bands = marks.filter((m) => m[1] >= yLo && m[1] <= yHi);
  const gid = `rv-${g.id}`;
  return (
    <Board>
      <Where label={`${pl.label} · ${g.miles} mi to the gauge`} />
      <div className={p.cols}>
        <div className={p.stack}>
          {hero}
          {tiles}
        </div>
        <div className={p.stack}>
          <Panel head="Last 3 days and the forecast">
            {seq.length > 1 ? (
              <svg
                viewBox={`0 0 ${W} ${H}`}
                role="img"
                aria-label={`${g.river || g.name} stage, last 3 days and forecast`}
                style={{ width: "100%", display: "block" }}
              >
                <defs>
                  <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor={tone} stopOpacity="0.42" />
                    <stop offset="1" stopColor={tone} stopOpacity="0" />
                  </linearGradient>
                </defs>
                {days.map((t) => (
                  <g key={t}>
                    <line
                      x1={X(t)}
                      x2={X(t)}
                      y1={T}
                      y2={H - B}
                      stroke="rgba(255,255,255,0.08)"
                    />
                    <text
                      x={X(t)}
                      y={H - 14}
                      textAnchor="middle"
                      fontSize="20"
                      fill="rgba(255,255,255,0.55)"
                      fontFamily="var(--ff-jetbrains, monospace)"
                    >
                      {new Date(t).toLocaleDateString("en-US", {
                        weekday: "short",
                      })}
                    </text>
                  </g>
                ))}
                {bands.map(([k, v]) => (
                  <g key={k}>
                    <line
                      x1={L}
                      x2={W - R}
                      y1={Y(v)}
                      y2={Y(v)}
                      stroke={c(k)}
                      strokeWidth="2"
                      strokeDasharray="8 7"
                      opacity="0.85"
                    />
                    <text
                      x={W - R + 10}
                      y={Y(v) + 7}
                      fontSize="19"
                      fontWeight="700"
                      fill={c(k)}
                      fontFamily="var(--ff-jetbrains, monospace)"
                    >
                      {k === "minor" ? "FLOOD" : k.toUpperCase()} {v}
                    </text>
                  </g>
                ))}
                {obs.length > 1 && (
                  <path
                    d={`${path(obs)}L${X(Date.parse(obs[obs.length - 1].t)).toFixed(1)},${H - B}L${X(Date.parse(obs[0].t)).toFixed(1)},${H - B}Z`}
                    fill={`url(#${gid})`}
                  />
                )}
                {obs.length > 1 && (
                  <path
                    d={path(obs)}
                    fill="none"
                    stroke={tone}
                    strokeWidth="5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}
                {fc.length > 0 && lastObs && (
                  <path
                    d={path([lastObs, ...fc])}
                    fill="none"
                    stroke={tone}
                    strokeWidth="4"
                    strokeDasharray="4 11"
                    strokeLinecap="round"
                    opacity="0.9"
                  />
                )}
                {lastObs && (
                  <g>
                    <line
                      x1={X(Date.parse(lastObs.t))}
                      x2={X(Date.parse(lastObs.t))}
                      y1={T}
                      y2={H - B}
                      stroke="rgba(255,255,255,0.5)"
                      strokeDasharray="3 6"
                    />
                    <circle
                      cx={X(Date.parse(lastObs.t))}
                      cy={Y(lastObs.v)}
                      r="8"
                      fill={tone}
                      stroke="#fff"
                      strokeWidth="2.5"
                    />
                    <text
                      x={X(Date.parse(lastObs.t))}
                      y={T - 6}
                      textAnchor="middle"
                      fontSize="19"
                      fontWeight="700"
                      fill="rgba(255,255,255,0.8)"
                      fontFamily="var(--ff-jetbrains, monospace)"
                    >
                      NOW
                    </text>
                  </g>
                )}
                {higher && (
                  <g>
                    <circle
                      cx={X(Date.parse(higher.t))}
                      cy={Y(higher.v)}
                      r="7"
                      fill={c(category(g, higher.v))}
                      stroke="#fff"
                      strokeWidth="2"
                    />
                    <text
                      x={X(Date.parse(higher.t))}
                      y={Y(higher.v) - 16}
                      textAnchor="middle"
                      fontSize="20"
                      fontWeight="700"
                      fill="#fff"
                      fontFamily="var(--ff-jetbrains, monospace)"
                    >
                      CREST {r1(higher.v)}
                    </text>
                  </g>
                )}
              </svg>
            ) : (
              <Empty
                title="No history to draw"
                text="The gauge's last three days are not available right now."
              />
            )}
          </Panel>
          {nearbyPanel}
        </div>
      </div>
    </Board>
  );
}

function nearbyRows(list: Near[], c: (lvl: string) => string) {
  const seen = new Set<string>();
  return list.map((x) => {
    let label = `${x.name} · ${x.miles} mi`;
    if (seen.has(label)) label = `${x.name} ${x.id} · ${x.miles} mi`;
    seen.add(label);
    return {
      label,
      pct: x.flood ? Math.min(1, (x.stage ?? 0) / x.flood) : 0.25,
      value: `${r1(x.stage ?? 0)} ${x.units}`,
      color: c(x.level),
    };
  });
}
