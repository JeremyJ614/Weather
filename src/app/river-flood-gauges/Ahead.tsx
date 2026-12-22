"use client";

import { useState } from "react";
import type { Flow } from "@/lib/rivers/data";
import { floods, ft, rankOf } from "@/lib/rivers/read";
import { Detail } from "./Detail";
import { Tank } from "./Tank";
import { dayHour, levelName, placeOf, type Paint } from "./words";
import { limits, waterline } from "@/lib/rivers/read";
import s from "./Rivers.module.css";

const DAY = 86400_000;

/**
 * Floods on the way: a week laid out left to right, each gauge a line that climbs from today's
 * level to its forecast crest on the day it peaks. New floods first, then rivers already in flood.
 */
export function Ahead({
  gauges,
  days,
  asOf,
  c,
}: {
  gauges: Flow[];
  days: string[];
  asOf: string;
  c: Paint;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const t0 = Date.parse(asOf);
  const coming = gauges
    .filter((g) => floods(g.crest?.level))
    .map((g) => ({
      g,
      at: g.crest!.at ? Date.parse(g.crest!.at) : t0,
      fresh: !floods(g.level),
    }));
  // First day each new flood is expected by: how many places cross into flood on each one.
  const fresh = coming.filter((x) => x.fresh);
  const by = days.map(
    (_, d) =>
      fresh.filter(
        (x) =>
          floods(x.g.by?.[d] ?? null) &&
          !(d && floods(x.g.by?.[d - 1] ?? null)),
      ).length,
  );
  const later = fresh.length - by.reduce((a, b) => a + b, 0);
  const cols = [...by, later];
  const tall = Math.max(1, ...cols);
  const list = [
    ...fresh.sort(
      (a, b) =>
        rankOf(b.g.crest!.level) - rankOf(a.g.crest!.level) || a.at - b.at,
    ),
    ...coming.filter((x) => !x.fresh),
  ];
  // The week on the track: crests past the last day sit at its end.
  const span = Math.max(
    5,
    Math.min(
      10,
      Math.ceil(
        (Math.max(t0 + 5 * DAY, ...coming.map((x) => x.at)) - t0) / DAY,
      ),
    ),
  );
  const X = (t: number) =>
    Math.max(2, Math.min(98, ((t - t0) / (span * DAY)) * 100));
  if (!coming.length)
    return (
      <p className={s.card}>
        No river is forecast to reach flood stage in the days ahead.
      </p>
    );
  const shown = more ? list : list.slice(0, 20);
  return (
    <div className="grid gap-3">
      <section className={s.card}>
        <h3>
          {fresh.length
            ? `${fresh.length} ${fresh.length === 1 ? "place" : "places"} forecast to go into flood`
            : "No new floods in the forecast"}
        </h3>
        {fresh.length > 0 && (
          <div className={s.week}>
            {cols.map((n, d) => (
              <div key={d}>
                <b>{n || ""}</b>
                <i>
                  <u
                    style={{
                      transform: `scaleY(${n ? Math.max(0.08, n / tall) : 0.015})`,
                    }}
                  />
                </i>
                <span>{days[d] ?? "Later"}</span>
              </div>
            ))}
          </div>
        )}
        <p className={s.muted}>
          {fresh.length
            ? "How many places reach flood stage by each day. Tap one below for its forecast."
            : "Rivers already in flood are listed below with their crests."}
        </p>
      </section>
      <ul className={s.coming}>
        {shown.map(({ g, at, fresh: isNew }, i) => {
          const first = i === 0 || shown[i - 1].fresh !== isNew;
          const crest = g.crest!;
          const from = c(g.level);
          const to = c(crest.level);
          const up = g.stage != null && crest.stage > g.stage + 0.1;
          return (
            <li key={g.id}>
              {first && (
                <h3 className={s.groupName}>
                  {isNew ? "New floods" : "Already in flood"}
                </h3>
              )}
              <button
                type="button"
                className={s.crestRow}
                aria-expanded={open === g.id}
                style={{ ["--c" as string]: to, ["--from" as string]: from }}
                onClick={() => setOpen(open === g.id ? null : g.id)}
              >
                <Tank
                  small
                  h={limits(g).length ? waterline(g, crest.stage) : 0.4}
                />
                <span className={s.who}>
                  <b>{g.river || g.name}</b>
                  <small>{placeOf(g)}</small>
                </span>
                <em>{levelName(crest.level)}</em>
                <span className={s.track} aria-hidden>
                  {Array.from({ length: span - 1 }, (_, d) => (
                    <s key={d} style={{ left: `${((d + 1) / span) * 100}%` }} />
                  ))}
                  <i style={{ transform: `scaleX(${X(at) / 100})` }} />
                  <u style={{ left: `${X(at)}%` }} />
                </span>
                <span className={s.says}>
                  {up
                    ? `${ft(g.stage!)} now, cresting at ${ft(crest.stage)} ${g.units}`
                    : `${isNew ? "Peaks" : "Highest now, about"} ${isNew ? "at " : ""}${ft(crest.stage)} ${g.units}`}
                  {up || isNew ? ` ${dayHour(at)}` : ""}
                  {g.flood != null ? ` · flood stage ${ft(g.flood)}` : ""}
                </span>
              </button>
              {open === g.id && (
                <div className={s.under}>
                  <Detail g={g} c={c} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {list.length > 20 && (
        <button type="button" className={s.more} onClick={() => setMore(!more)}>
          {more ? "Show fewer" : `Show all ${list.length}`}
        </button>
      )}
    </div>
  );
}
