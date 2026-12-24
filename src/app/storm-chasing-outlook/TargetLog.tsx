"use client";

import { useState } from "react";
import { ArrowRight, Crosshair, Navigation, ScanLine } from "lucide-react";
import type { ChaseDay } from "@/lib/chase/engine";
import {
  isRetarget,
  isSwap,
  nextLook,
  retargetsOf,
  scansOf,
  shortPlace,
} from "@/lib/chase/scans";
import { project } from "@/lib/map/usAlbers";
import { ct, tv } from "./ChaseParts";
import s from "./TargetLog.module.css";

/** Turns the arrow (drawn pointing northeast) the way the target went. */
const TURN: Record<string, number> = {
  N: -45,
  NE: 0,
  E: 45,
  SE: 90,
  S: 135,
  SW: 180,
  W: 225,
  NW: 270,
};

/** SPC's Day 1 issues by the hour they are meant for. */
const issue = (iso: string) => {
  const h = new Date(iso).getUTCHours() + new Date(iso).getUTCMinutes() / 60;
  return h < 9
    ? "overnight"
    : h < 15
      ? "morning"
      : h < 18.5
        ? "midday"
        : "afternoon";
};

/** On the targets map: where the day's targets used to be, and the way each one moved. */
export function Ghosts({
  day,
  band,
  alt,
}: {
  day: ChaseDay;
  band: (score: number) => string;
  alt: string;
}) {
  const log = scansOf(day);
  const hops = log.flatMap((x, i) =>
    x.moves.flatMap((m, j) =>
      m.moved ? [{ a: log[i - 1].picks[m.from], b: x.picks[j], j, i }] : [],
    ),
  );
  return (
    <g>
      {hops.map(({ a, b, j, i }) => {
        const p = project(a.lon, a.lat);
        const q = project(b.lon, b.lat);
        const c = j ? alt : band(b.score);
        const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
        // Bowed to one side, so a move away and the move back don't lie on each other.
        const mx = (p.x + q.x) / 2 - ((q.y - p.y) / len) * len * 0.22;
        const my = (p.y + q.y) / 2 + ((q.x - p.x) / len) * len * 0.22;
        return (
          <g key={`${i}-${j}`} className={s.ghost}>
            <circle
              cx={p.x}
              cy={p.y}
              r={11}
              fill="var(--bg)"
              fillOpacity={0.55}
              stroke={c}
              strokeOpacity={0.75}
              strokeWidth={2}
              strokeDasharray="3 4"
            />
            <path
              d={`M${p.x} ${p.y}Q${mx} ${my} ${q.x} ${q.y}`}
              fill="none"
              stroke={c}
              strokeOpacity={0.8}
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeDasharray="1 7"
            />
          </g>
        );
      })}
    </g>
  );
}

/**
 * Every look the model took at the day (ZW5): what it picked, whether it moved the targets, how
 * far and why. Newest first, so the last word is on top.
 */
export function TargetLog({
  day,
  band,
  alt,
}: {
  day: ChaseDay;
  band: (score: number) => string;
  alt: string;
}) {
  const log = scansOf(day);
  const moves = retargetsOf(log).length;
  const [now] = useState(() => Date.now());
  const next = nextLook(day, now);
  const [t1] = day.targets;
  const times = (n: number) =>
    n === 1 ? "once" : n === 2 ? "twice" : `${n} times`;
  return (
    <section className={s.log} aria-label="Target log">
      <header className={s.head}>
        <h3>
          <ScanLine aria-hidden /> Target log
        </h3>
        <p>
          Looked {times(log.length)}
          <i aria-hidden />
          {moves ? `moved ${times(moves)}` : "never moved"}
          {next && (
            <>
              <i aria-hidden />
              next look {ct(next, t1)}
            </>
          )}
        </p>
      </header>
      <ol className={s.rail}>
        {log
          .map((x, i) => ({ x, i }))
          .reverse()
          .map(({ x, i }, k) => {
            const moved = isRetarget(x);
            const what = !x.moves.length
              ? "First look"
              : moved
                ? "Retargeted"
                : isSwap(x)
                  ? "Same places, new order"
                  : "Targets held";
            return (
              <li
                key={x.at}
                className={s.look}
                data-moved={moved || undefined}
                data-now={!k || undefined}
                style={{ ["--i" as string]: k }}
              >
                <span className={s.node} aria-hidden>
                  {moved ? <Crosshair /> : null}
                </span>
                <div className={s.when}>
                  <b>{ct(x.at, t1)}</b>
                  <span>{what}</span>
                  {x.spc && <small>SPC&apos;s {issue(x.spc)} outlook</small>}
                  {x.rebuilt && <small>rebuilt from archived runs</small>}
                </div>
                <ul className={s.picks}>
                  {x.picks.map((p, j) => {
                    const m = x.moves[j];
                    const was = m?.moved ? log[i - 1].picks[m.from] : null;
                    return (
                      <li key={j} style={tv(j ? alt : band(p.score))}>
                        <span className={s.rank}>{j + 1}</span>
                        <div>
                          <p className={s.place}>
                            {was && (
                              <>
                                <s>{shortPlace(was.place)}</s>
                                <ArrowRight aria-label="to" />
                              </>
                            )}
                            <b>{shortPlace(p.place)}</b>
                          </p>
                          {m?.moved && (
                            <>
                              <span className={s.hop}>
                                <Navigation
                                  aria-hidden
                                  style={{
                                    transform: `rotate(${TURN[m.dir] ?? 0}deg)`,
                                  }}
                                />
                                {m.mi} mi {m.dir}
                              </span>
                              <p className={s.why}>{m.why}</p>
                            </>
                          )}
                        </div>
                        <span className={s.score}>
                          {(p.score / 10).toFixed(1)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </li>
            );
          })}
      </ol>
    </section>
  );
}
