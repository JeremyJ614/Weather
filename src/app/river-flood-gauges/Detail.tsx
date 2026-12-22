"use client";

import { useState } from "react";
import { RiverScene } from "@/features/rivers/RiverScene";
import type { Flow, GaugeInfo } from "@/lib/rivers/data";
import {
  change,
  ft,
  ladder,
  levelAt,
  nth,
  place,
  trendOf,
} from "@/lib/rivers/read";
import { HydroChart } from "./HydroChart";
import { useGauge } from "./useGauge";
import { dayHour, type Paint } from "./words";
import s from "./Rivers.module.css";

/** Everything about one gauge: the river cut across, its numbers, what floods and its records. */
export function Detail({ g, c }: { g: Flow; c: Paint }) {
  const d = useGauge(g.id);
  const got = d && d !== "error" ? d : null;
  const obs = got?.observed ?? [];
  const stage = obs.at(-1)?.v ?? g.stage;
  const u = got?.units || g.units;
  const crest = got?.forecast.length
    ? got.forecast.reduce((m, p) => (p.v > m.v ? p : m))
    : null;
  const top = crest
    ? { stage: crest.v, at: crest.t }
    : g.crest?.at
      ? { stage: g.crest.stage, at: g.crest.at }
      : null;
  const higher = top && stage != null && top.stage > stage + 0.1 ? top : null;
  const day = change(obs, 24);
  const six = change(obs, 6);
  const low = obs.length ? Math.min(...obs.map((p) => p.v)) : null;
  const over =
    stage != null && g.flood != null
      ? Math.round((stage - g.flood) * 10) / 10
      : null;
  if (stage == null)
    return (
      <p className={s.muted}>This gauge isn&apos;t reporting a height now.</p>
    );
  const way = trendOf(day, 24) ?? trendOf(six, 6);
  return (
    <div className={s.detail}>
      <RiverScene
        g={g}
        stage={stage}
        crest={higher && { stage: higher.stage, when: dayHour(higher.at) }}
        low={low}
        c={c}
        trend={way}
      />
      <div className={s.facts}>
        <div style={{ ["--c" as string]: c(g.level) }}>
          <span>
            {over != null && over >= 0 ? "Over flood stage" : "Room left"}
          </span>
          <b>{over == null ? "–" : `${ft(Math.abs(over))} ${u}`}</b>
          <small>
            {over == null
              ? "No flood stage set here"
              : over >= 0
                ? `Flood stage is ${ft(g.flood!)} ${u}`
                : `before flood stage, ${ft(g.flood!)} ${u}`}
          </small>
        </div>
        <div>
          <span>Last 24 hours</span>
          <b>
            {day == null
              ? d
                ? "–"
                : "…"
              : `${day > 0 ? "+" : ""}${ft(day)} ${u}`}
          </b>
          <small>
            {six == null
              ? way === "steady"
                ? "Holding steady"
                : " "
              : Math.abs(six) < 0.05
                ? "Steady in the last 6"
                : `${six > 0 ? "+" : ""}${ft(six)} ${u} in the last 6`}
          </small>
        </div>
        <div
          style={
            top
              ? { ["--c" as string]: c(levelAt(g, top.stage) ?? "normal") }
              : undefined
          }
        >
          <span>{higher ? "Forecast crest" : "Forecast"}</span>
          <b>{higher ? `${ft(higher.stage)} ${u}` : top ? "No higher" : "–"}</b>
          <small>
            {higher
              ? dayHour(higher.at)
              : top
                ? "Highest is now, then it eases"
                : d
                  ? "None issued for this gauge"
                  : "Loading"}
          </small>
        </div>
      </div>
      {got?.info && <Impacts info={got.info} stage={stage} u={u} c={c} g={g} />}
      {got?.info && (
        <Records info={got.info} stage={stage} u={u} tone={c(g.level)} />
      )}
      {!d ? (
        <p className={s.muted}>Loading this gauge&apos;s record…</p>
      ) : got && (obs.length > 0 || got.forecast.length > 0) ? (
        <HydroChart g={g} d={got} c={c} />
      ) : (
        <p className={s.muted}>
          This gauge&apos;s history isn&apos;t available right now.
        </p>
      )}
    </div>
  );
}

/** What the National Weather Service says floods at each height, with today's height in it. */
function Impacts({
  info,
  stage,
  u,
  c,
  g,
}: {
  info: GaugeInfo;
  stage: number;
  u: string;
  c: Paint;
  g: Flow;
}) {
  const [all, setAll] = useState(false);
  const { reached, next } = ladder(info, stage);
  if (!reached.length && !next) return null;
  const show = all ? reached : reached.slice(0, 1);
  const tone = (v: number) => ({
    ["--c" as string]: c(levelAt(g, v) ?? "normal"),
  });
  return (
    <section className={s.ladder}>
      <h3>
        {reached.length
          ? "What floods at this height"
          : "What it takes to flood"}
      </h3>
      <ol>
        {next && (
          <li data-next style={tone(next.stage)}>
            <b>
              {ft(next.stage)} <small>{u}</small>
            </b>
            <p>
              <em>
                Next, if it rises {ft(next.stage - stage)} {u} more
              </em>
              {next.text}
            </p>
          </li>
        )}
        {show.map((i, k) => (
          <li key={`${i.stage}-${k}`} style={tone(i.stage)}>
            <b>
              {ft(i.stage)} <small>{u}</small>
            </b>
            <p>
              {k === 0 && <em>Happening now</em>}
              {i.text}
            </p>
          </li>
        ))}
      </ol>
      {reached.length > 1 && (
        <button type="button" className={s.more} onClick={() => setAll(!all)}>
          {all
            ? "Show less"
            : `Show the ${reached.length - 1} lower ${reached.length === 2 ? "height" : "heights"} it has passed`}
        </button>
      )}
    </section>
  );
}

/** Today's height among the highest this gauge has ever seen. */
function Records({
  info,
  stage,
  u,
  tone,
}: {
  info: GaugeInfo;
  stage: number;
  u: string;
  tone: string;
}) {
  const best = info.records[0];
  if (!best) return null;
  const at = place(info, stage);
  const list = info.records.slice(0, 5).map((r) => ({ ...r, now: false }));
  const rows = [...list, { stage, date: "", now: true }].sort(
    (a, b) => b.stage - a.stage,
  );
  // Bars start a little under the lowest one, so a gauge read from sea level still shows a spread.
  const lo = Math.min(...rows.map((r) => r.stage));
  const hi = Math.max(...rows.map((r) => r.stage));
  const from = lo - (hi - lo || 1) * 0.35;
  return (
    <section className={s.records}>
      <h3>
        {at
          ? at === 1
            ? "Higher than its record crest"
            : `As high as its ${nth(at)} highest crest on record`
          : `${ft(Math.max(0, best.stage - stage))} ${u} below its record crest`}
      </h3>
      <ol>
        {rows.map((r) => (
          <li
            key={r.now ? "now" : `${r.date}-${r.stage}`}
            data-now={r.now || undefined}
            style={r.now ? { ["--c" as string]: tone } : undefined}
          >
            <span>
              {r.now
                ? "Now"
                : new Date(`${r.date}T12:00:00Z`).toLocaleDateString("en-US", {
                    month: "short",
                    year: "numeric",
                  })}
            </span>
            <i>
              <u
                style={{
                  transform: `scaleX(${((r.stage - from) / (hi - from || 1)).toFixed(3)})`,
                }}
              />
            </i>
            <b>
              {ft(r.stage)} {u}
            </b>
          </li>
        ))}
      </ol>
    </section>
  );
}
