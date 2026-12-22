"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { ExternalLink } from "lucide-react";
import { InfoScrub } from "@/components/charts/InfoScrub";
import type { Gauge, Hydro } from "@/lib/rivers/data";
import type { Flowing } from "./useGauge";
import s from "./Rivers.module.css";

const MotionShare = dynamic(() => import("@/features/share/MotionShare"), {
  ssr: false,
});
const Terrain3D = dynamic(
  () => import("@/components/charts/Terrain3D").then((m) => m.Terrain3D),
  { ssr: false, loading: () => <div className="h-[260px]" /> },
);

const now = () => Date.now();
/** The graph is drawn at the size it is shown at, so its words stay readable on a phone. */
const WIDE = "(min-width: 640px)";
const useWide = () =>
  useSyncExternalStore(
    (cb) => {
      const m = matchMedia(WIDE);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => matchMedia(WIDE).matches,
    () => false,
  );
const bandName = (k: string) => (k === "minor" ? "FLOOD" : k.toUpperCase());

/** VIP's hydrograph, redrawn: flood bands, observed trace with fill, forecast, crest and now. */
export function HydroChart({
  g,
  d,
  c,
}: {
  g: Gauge;
  d: Flowing;
  c: (l: string) => string;
}) {
  const [three, setThree] = useState(false);
  const [shareThree, setShareThree] = useState(false);
  const fig = useRef<HTMLElement>(null);
  const wide = useWide();
  const W = wide ? 620 : 380;
  const H = wide ? 264 : 232;
  const P = { l: 34, r: 6, t: 18, b: 24 };
  const all = [...d.observed, ...d.forecast];
  const ts = all.map((p) => Date.parse(p.t));
  const t0 = Math.min(...ts);
  const t1 = Math.max(...ts);
  const span = Math.max(1, t1 - t0);
  const stages = all.map((p) => p.v);
  const marks = (
    [
      ["action", g.action],
      ["minor", g.flood],
      ["moderate", g.moderate],
      ["major", g.major],
    ] as [string, number | null][]
  ).filter((m): m is [string, number] => m[1] != null);
  const peak = Math.max(...stages);
  const low = Math.min(...stages);
  const near = marks
    .filter((m) => m[1] <= peak + (peak - low || 1) * 1.4)
    .map((m) => m[1]);
  const lo = Math.min(low, ...near);
  const hi = Math.max(peak, ...near);
  const pad = (hi - lo || 1) * 0.16;
  const yLo = lo - pad;
  const yHi = hi + pad;
  const X = (t: string | number) =>
    P.l +
    (((typeof t === "string" ? Date.parse(t) : t) - t0) / span) *
      (W - P.l - P.r);
  const Y = (v: number) =>
    P.t + (1 - (v - yLo) / (yHi - yLo || 1)) * (H - P.t - P.b);
  const line = (h: Hydro) =>
    h
      .map(
        (p, i) => `${i ? "L" : "M"}${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`,
      )
      .join("");
  const bands = marks.filter((m) => m[1] >= yLo && m[1] <= yHi);
  const crest = d.forecast.length
    ? d.forecast.reduce((m, p) => (p.v > m.v ? p : m))
    : null;
  const last = d.observed.at(-1);
  const hours = span / 3600_000;
  const step =
    [6, 12, 24, 48, 72].find((h) => hours / h <= (wide ? 9.5 : 6.5)) ?? 96;
  const ticks: number[] = [];
  const start = new Date(t0);
  start.setHours(0, 0, 0, 0);
  for (let t = start.getTime(); t <= t1; t += step * 3600_000)
    if (X(t) >= P.l + 10 && X(t) <= W - P.r - 12) ticks.push(t);
  const nowX = X(Math.min(Math.max(now(), t0), t1));
  const accent = c(g.level === "normal" ? "normal" : g.level);
  const seq = [...d.observed, ...d.forecast];
  // The 3D view: at most 44 columns across the record, forecast over a darker plate.
  const every = Math.max(1, Math.ceil(seq.length / 44));
  const pick3 = seq
    .map((p, j) => ({ ...p, fc: j >= d.observed.length }))
    .filter((_, j) => j % every === 0 || j === d.observed.length - 1);
  const catOf = (v: number) => [...marks].reverse().find((m) => v >= m[1]);
  return (
    <figure className={s.hydro} ref={fig}>
      <div className={s.view} role="group" aria-label="Graph style">
        <button
          type="button"
          aria-pressed={!three}
          onClick={() => setThree(false)}
        >
          Graph
        </button>
        <button
          type="button"
          aria-pressed={three}
          onClick={() => setThree(true)}
        >
          3D
        </button>
      </div>
      {three && (
        <Terrain3D
          label={`${g.name} river stage in 3D`}
          height={260}
          rows={[{ label: "Stage", color: accent }]}
          cols={pick3.map((p, j) => ({
            label: `${new Date(p.t).toLocaleString("en-US", { weekday: "short", hour: "numeric" })} · ${p.fc ? "forecast" : "observed"}`,
            tick:
              j % Math.max(1, Math.round(pick3.length / 5)) === 0
                ? new Date(p.t).toLocaleDateString("en-US", {
                    month: "numeric",
                    day: "numeric",
                  })
                : undefined,
            dim: p.fc,
          }))}
          values={[pick3.map((p) => Math.max(0, p.v - yLo))]}
          max={yHi - yLo}
          cellColor={(_r, j) => {
            const k = catOf(pick3[j].v);
            return k ? c(k[0]) : c("normal");
          }}
          planes={bands.map(([k, v]) => ({
            at: v - yLo,
            color: c(k),
            label: `${k === "minor" ? "FLOOD" : k.toUpperCase()} ${v}`,
          }))}
          start={Math.max(
            0,
            pick3.findIndex((p) => p.fc) - 1 >= 0
              ? pick3.findIndex((p) => p.fc) - 1
              : pick3.length - 1,
          )}
          readout={(j) => {
            const k = catOf(pick3[j].v);
            return [
              {
                label: pick3[j].fc ? "Forecast" : "Observed",
                text: `${pick3[j].v} ${d.units}`,
                color: accent,
              },
              {
                label: "Level",
                text: k
                  ? k[0] === "minor"
                    ? "Minor flooding"
                    : k[0][0].toUpperCase() + k[0].slice(1)
                  : "Below action",
                color: k ? c(k[0]) : c("normal"),
              },
            ];
          }}
        />
      )}
      <svg
        style={three ? { display: "none" } : undefined}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        role="img"
        aria-label={`${g.name} hydrograph`}
      >
        <defs>
          <linearGradient id={`hg-${g.id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accent} stopOpacity="0.3" />
            <stop offset="100%" stopColor={accent} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {bands.map(([k, v], i) => (
          <g key={k}>
            <rect
              x={P.l}
              y={i < bands.length - 1 ? Y(bands[i + 1][1]) : P.t}
              width={W - P.l - P.r}
              height={Math.max(
                0,
                Y(v) - (i < bands.length - 1 ? Y(bands[i + 1][1]) : P.t),
              )}
              fill={c(k)}
              opacity={0.13}
            />
            <line
              x1={P.l}
              x2={W - P.r}
              y1={Y(v)}
              y2={Y(v)}
              stroke={c(k)}
              strokeDasharray="5 4"
              opacity={0.8}
            />
            <text
              x={W - P.r - 2}
              y={Y(v) - 4}
              textAnchor="end"
              fontSize={10}
              fill={c(k)}
              fontFamily="var(--font-mono)"
            >
              {bandName(k)} {v}
            </text>
          </g>
        ))}
        {d.forecast.length > 0 && nowX < W - P.r - 60 && (
          <text
            x={nowX + 7}
            y={P.t - 6}
            fontSize={10}
            fontWeight={700}
            fill="var(--accent)"
          >
            Forecast
          </text>
        )}
        {(wide ? [0, 0.25, 0.5, 0.75, 1] : [0, 1 / 3, 2 / 3, 1]).map((f) => {
          const v = yLo + (yHi - yLo) * f;
          return (
            <g key={f}>
              <line
                x1={P.l}
                x2={W - P.r}
                y1={Y(v)}
                y2={Y(v)}
                stroke="var(--line)"
              />
              <text
                x={P.l - 6}
                y={Y(v) + 3}
                textAnchor="end"
                fontSize={9.5}
                fill="var(--muted)"
                fontFamily="var(--font-mono)"
              >
                {yHi >= 100 ? Math.round(v) : v.toFixed(1)}
              </text>
            </g>
          );
        })}
        {ticks.map((t) => (
          <text
            key={t}
            x={X(t)}
            y={H - 8}
            textAnchor="middle"
            fontSize={10}
            fill="var(--muted)"
            fontFamily="var(--font-mono)"
          >
            {step >= 24
              ? new Date(t).toLocaleDateString(
                  "en-US",
                  hours <= 190
                    ? { weekday: "short" }
                    : { month: "numeric", day: "numeric" },
                )
              : new Date(t)
                  .toLocaleTimeString("en-US", { hour: "numeric" })
                  .replace(" ", "")}
          </text>
        ))}
        <line
          x1={nowX}
          x2={nowX}
          y1={P.t}
          y2={H - P.b}
          stroke="var(--accent)"
          strokeDasharray="2 3"
          opacity={0.6}
        />
        {d.observed.length > 1 && (
          <path
            d={`${line(d.observed)}L${X(d.observed.at(-1)!.t).toFixed(1)},${H - P.b}L${X(d.observed[0].t).toFixed(1)},${H - P.b}Z`}
            fill={`url(#hg-${g.id})`}
          />
        )}
        <path
          d={line(d.observed)}
          fill="none"
          stroke={accent}
          strokeWidth={2.4}
          strokeLinejoin="round"
        />
        {d.forecast.length > 0 && (
          <path
            d={line(d.forecast)}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={2}
            strokeDasharray="7 5"
          />
        )}
        {last && (
          <circle
            cx={X(last.t)}
            cy={Y(last.v)}
            r={4.5}
            fill={accent}
            stroke="#0b0c14"
            strokeWidth={1.5}
          />
        )}
        {crest && (
          <g>
            <circle
              cx={X(crest.t)}
              cy={Y(crest.v)}
              r={4}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={1.6}
            />
            <text
              x={Math.max(P.l + 40, Math.min(W - P.r - 40, X(crest.t)))}
              y={Math.max(P.t + 9, Y(crest.v) - 9)}
              textAnchor="middle"
              fontSize={11}
              fontWeight={800}
              fill="var(--accent)"
              stroke="#0b0c14"
              strokeWidth={3}
              paintOrder="stroke"
            >
              Crest {crest.v} {d.units}
            </text>
          </g>
        )}
        <InfoScrub
          label={`${g.name} river stage`}
          xs={seq.map((p) => X(p.t))}
          top={P.t}
          bottom={H - P.b}
          width={W}
          height={H}
          font={wide ? 13 : 11.5}
          start={Math.max(0, d.observed.length - 1)}
          title={(i) =>
            new Date(seq[i].t).toLocaleString("en-US", {
              weekday: "short",
              hour: "numeric",
              minute: "2-digit",
            })
          }
          series={[
            {
              key: "stage",
              label: "Stage",
              color: accent,
              y: seq.map((p) => Y(p.v)),
              text: seq.map((p) => `${p.v} ${d.units}`),
            },
          ]}
          rows={(i) => {
            const v = seq[i].v;
            const band = [...marks].reverse().find((m) => v >= m[1]);
            return [
              {
                label: i < d.observed.length ? "Observed" : "Forecast",
                text: band
                  ? band[0] === "minor"
                    ? "Minor flooding"
                    : band[0][0].toUpperCase() + band[0].slice(1)
                  : "Below action",
                color: band ? c(band[0]) : undefined,
              },
            ];
          }}
        />
      </svg>
      <figcaption className={s.muted}>
        Solid: observed{last ? ` (now ${last.v} ${d.units})` : ""}. Dashed: NWS
        forecast
        {crest
          ? `, cresting ${new Date(crest.t).toLocaleString("en-US", { weekday: "short", hour: "numeric" })}`
          : ""}
        .{" "}
        <a
          href={`https://water.noaa.gov/gauges/${g.id.toLowerCase()}`}
          target="_blank"
          rel="noreferrer"
          className="text-accent"
        >
          NWPS page <ExternalLink className="inline size-3" aria-hidden />
        </a>
      </figcaption>
      <MotionShare
        file={`sswx-river-${g.id.toLowerCase()}${shareThree ? "-3d" : ""}`}
        frames={1}
        formats={["image"]}
        only="chart"
        label="Share this graph"
        remake={shareThree ? "3d" : "graph"}
        heading="Your river gauge picture"
        controls={
          <div
            className={s.pickGraph}
            role="radiogroup"
            aria-label="Which graph to share"
          >
            {(
              [
                [false, "Graph", "The hydrograph with flood bands"],
                [true, "3D", "The 3D board, as you have it turned"],
              ] as const
            ).map(([k, l, dsc]) => (
              <button
                key={l}
                type="button"
                role="radio"
                aria-checked={shareThree === k}
                onClick={() => {
                  setShareThree(k);
                  // The 3D picture is taken from the board on the page, so open it.
                  if (k) setThree(true);
                }}
              >
                {l}
                <small>{dsc}</small>
              </button>
            ))}
          </div>
        }
        build={async (_f, progress, plain) => {
          progress(0, 1);
          const { makeGauge } = await import("./share");
          let cv: HTMLCanvasElement | null = null;
          if (shareThree) {
            if (!three) setThree(true);
            const board = () => fig.current?.querySelector("canvas") ?? null;
            cv = board();
            // The 3D board loads on its own: wait for it (up to 4 s), then let it rise and settle
            // before it is copied.
            if (!cv) {
              for (let i = 0; i < 40 && !cv; i++) {
                await new Promise((ok) => setTimeout(ok, 100));
                cv = board();
              }
              await new Promise((ok) => setTimeout(ok, 1200));
            } else await new Promise((ok) => setTimeout(ok, 250));
          }
          return makeGauge(g, d, c, cv, plain);
        }}
      />
    </figure>
  );
}
