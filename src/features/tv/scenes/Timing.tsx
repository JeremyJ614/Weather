"use client";

import { useMemo } from "react";
import { pick } from "@/lib/colors/pick";
import {
  HAZ,
  HAZARDS,
  RISK,
  days,
  isNight,
  leader,
  riskIndex,
  worstWindow,
  type Haz,
} from "@/lib/timing/calc";
import { useColors, useFeed, useScene } from "../core";
import {
  Bars,
  Board,
  Chart,
  Empty,
  Mini,
  Panel,
  Where,
  css,
  useDone,
  usePlace,
} from "./PlaceKit";
import StormLine from "./looks/StormLine";
import { LiveTerrain } from "./Terrain";
import p from "./Place.module.css";

/**
 * The Storm Timing Index screen of Jay's Social Corner: for one place, when the atmosphere is
 * at its worst over the next days, for how long, and whether the peak falls after dark. Two
 * designs (`opt.look`): the worst window with the hour-by-hour bars, or the same with the 3D
 * graph of each hazard's chances. The numbers are the Storm Timing Index page's own
 * (`/api/ingredients`, `lib/timing/calc.ts`).
 */
type Hour = {
  time: string;
  swti: number;
  threat: number;
  prob: Record<Haz, number>;
};
type Data = {
  hours: Hour[];
  sun: { date: string; rise: string; set: string }[];
};

const at = (t: string) => new Date(`${t}:00`);
const hr = (t: string) =>
  at(t).toLocaleTimeString("en-US", { hour: "numeric" }).replace(" ", "");
const full = (t: string) =>
  at(t).toLocaleString("en-US", { weekday: "short", hour: "numeric" });
const dayName = (d: string, i: number) =>
  i === 0
    ? "Today"
    : new Date(`${d}T12:00:00`).toLocaleDateString("en-US", {
        weekday: "long",
      });

export default function Timing() {
  return useScene().opt.look === "sky" ? <StormLine /> : <Window />;
}

function Window() {
  const ctx = useScene();
  const look = String(ctx.opt.look ?? "window");
  const pl = usePlace();
  const colors = useColors();
  const { data, failed } = useFeed<Data>(
    `/api/ingredients?lat=${pl.lat}&lon=${pl.lon}`,
    600_000,
  );
  const hours = useMemo(() => data?.hours ?? [], [data]);
  const night = useMemo(
    () => hours.map((h) => isNight(h.time, data?.sun ?? [])),
    [hours, data],
  );
  useDone(!!data || failed);
  if (!hours.length)
    return failed || data ? (
      <Empty
        title="No timing to show"
        text="The model feed is not answering for this place right now. Try again in a few minutes."
      />
    ) : null;

  const haz = Object.fromEntries(
    HAZARDS.map((k) => [k, pick(colors, `timing:${k}`, HAZ[k].color)]),
  ) as Record<Haz, string>;
  const risk = RISK.map((r, i) => pick(colors, `timing:risk:${i}`, r.color));
  const win = worstWindow(hours.map((x) => ({ swti: x.threat })));
  const top = Math.max(...hours.map((h) => h.threat));
  const ri = riskIndex(top);
  const tone = risk[ri];
  const peakOf = (k: Haz) =>
    hours.reduce((b, x, j) => (x.prob[k] > hours[b].prob[k] ? j : b), 0);
  const first = hours.slice(0, 48);
  const pmax = Math.max(
    10,
    ...first.flatMap((x) => HAZARDS.map((k) => x.prob[k])),
  );
  const peaks = (
    <Mini
      items={HAZARDS.map((k) => {
        const j = peakOf(k);
        return {
          k: `${HAZ[k].label} peak`,
          v: `${Math.round(hours[j].prob[k])}%`,
          sub: full(hours[j].time),
          c: haz[k],
        };
      })}
    />
  );
  const hero = win ? (
    <div className={p.hero} style={css(tone)}>
      <small>{RISK[ri].label} · worst window</small>
      <strong style={{ fontSize: "calc(var(--u) * 78)" }}>
        {full(hours[win.start].time)} → {hr(hours[win.end].time)}
      </strong>
      <span>
        Peaks {full(hours[win.peak].time)} ·{" "}
        {HAZ[leader(hours[win.peak].prob)].label} leads
      </span>
      {night[win.peak] && (
        <p>
          The peak falls after dark. Night storms are the ones people sleep
          through, so have a way to be woken.
        </p>
      )}
    </div>
  ) : (
    <div className={p.hero} style={css(tone)}>
      <small>All clear</small>
      <strong style={{ fontSize: "calc(var(--u) * 78)" }}>
        Nothing organized
      </strong>
      <span>No stretch in the next {hours.length} hours reaches Marginal</span>
    </div>
  );

  if (look === "graph")
    return (
      <Board>
        <Where label={`${pl.label} · next ${hours.length} hours`} />
        <div className={p.cols}>
          <div className={p.stack}>
            {hero}
            {peaks}
          </div>
          <Panel head="Chances by hazard and hour">
            <LiveTerrain
              rows={HAZARDS.map((k) => ({
                label: HAZ[k].label,
                color: haz[k],
              }))}
              values={HAZARDS.map((k) => first.map((x) => x.prob[k]))}
              max={pmax}
              ticks={first.map((x, j) =>
                j % 6 === 0 ? hr(x.time) : undefined,
              )}
              dim={night.slice(0, 48)}
              aspect={2.05}
            />
          </Panel>
        </div>
      </Board>
    );

  const perDay = days(hours.map((x) => ({ ...x, swti: x.threat }))).slice(0, 3);
  const max = Math.max(20, top);
  return (
    <Board>
      <Where label={`${pl.label} · next ${hours.length} hours`} />
      <div className={p.cols}>
        <div className={p.stack}>
          {hero}
          {peaks}
        </div>
        <div className={p.stack}>
          <Panel head="Hour by hour, the threat">
            <Chart
              tall
              cols={first.map((x, j) => ({
                h: x.threat / max,
                color:
                  x.threat >= 8
                    ? haz[leader(x.prob)]
                    : "rgba(255,255,255,0.28)",
                label: j % 6 === 0 ? hr(x.time) : "",
              }))}
            />
          </Panel>
          <Panel head="The days ahead">
            <Bars
              rows={perDay.map((d, i) => ({
                label: dayName(d.date, i),
                pct: d.peak / Math.max(40, top),
                value: d.window
                  ? `${hr(d.hours[d.window.start].time)}–${hr(d.hours[d.window.end].time)}`
                  : "Quiet",
                color: risk[riskIndex(d.peak)],
              }))}
            />
          </Panel>
        </div>
      </div>
    </Board>
  );
}
