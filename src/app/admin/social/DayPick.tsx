"use client";

import { useEffect, useMemo, useState } from "react";
import { BANDS } from "@/lib/chase/score";
import { lastFinished } from "@/lib/chase/verify";
import s from "./Social.module.css";

type Row = [
  day: string,
  targets: number,
  quiet: 0 | 1,
  score: number,
  /** Times the outlook moved its targets that day. */
  moved?: number,
];
type List = { days: Row[]; years: string[] };

const band = (v: number) =>
  [...BANDS].reverse().find((b) => v >= b.min) ?? BANDS[0];
const shift = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const times = (n: number) => `${n} retarget${n === 1 ? "" : "s"}`;
const nice = (day: string, o: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    ...o,
    timeZone: "UTC",
  });

/**
 * The chase check's day picker (N1): any day the Storm Chasing Outlook has a record of. A date
 * box with previous and next buttons that step between saved days, the week around the pick
 * with each saved day marked by its score and its retargets, and "latest finished day" as the
 * default. Picking a day also hands back its number of targets, which sets the clip's length.
 */
export default function DayPick({
  list,
  value,
  pick,
}: {
  list: string;
  value: string;
  pick: (day: string, targets: number) => void;
}) {
  const [data, setData] = useState<List | null | "error">(null);
  useEffect(() => {
    let live = true;
    fetch(list)
      .then((r) =>
        r.ok ? r.json() : Promise.reject(new Error(String(r.status))),
      )
      .then((d: List) => live && setData(d))
      .catch(() => live && setData("error"));
    return () => {
      live = false;
    };
  }, [list]);

  const rows = useMemo(
    () => (data && data !== "error" ? data.days : []),
    [data],
  );
  const by = useMemo(() => new Map(rows.map((r) => [r[0], r])), [rows]);
  const sorted = useMemo(() => rows.map((r) => r[0]).sort(), [rows]);
  const latest = useMemo(() => lastFinished(sorted), [sorted]);
  const auto = !value || value === "auto";
  const day = auto ? latest : value;
  const archived = new Set(data && data !== "error" ? data.years : []);

  // The automatic day's target count sets the clip's length once the list is in.
  useEffect(() => {
    if (!auto || !latest) return;
    const n = by.get(latest)?.[1] ?? 2;
    if (n !== 2) pick("auto", n);
    // Only when the list arrives or the automatic day changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latest]);

  if (data === "error")
    return (
      <p className={s.dayNote}>
        The outlook&apos;s days aren&apos;t answering right now.
      </p>
    );
  if (!data || !day)
    return (
      <p className={s.dayNote}>
        {data ? "No outlook days saved yet." : "Loading the outlook's days…"}
      </p>
    );

  const go = (d: string) => pick(d, by.get(d)?.[1] ?? 2);
  const i = sorted.indexOf(day);
  const before = i > 0 ? sorted[i - 1] : sorted.filter((d) => d < day).pop();
  const after =
    i >= 0 && i < sorted.length - 1
      ? sorted[i + 1]
      : sorted.find((d) => d > day);
  const row = by.get(day);
  const week = Array.from({ length: 7 }, (_, k) => shift(day, k - 3));
  const inArchive = !row && archived.has(day.slice(0, 4));

  return (
    <div className={s.dayPick}>
      <div className={s.dayRow}>
        <button
          type="button"
          onClick={() => before && go(before)}
          disabled={!before}
          aria-label="Previous saved day"
        >
          ◀
        </button>
        <input
          className={s.input}
          type="date"
          value={day}
          min={sorted[0]}
          max={sorted[sorted.length - 1]}
          aria-label="Day"
          onChange={(e) => e.target.value && go(e.target.value)}
        />
        <button
          type="button"
          onClick={() => after && go(after)}
          disabled={!after}
          aria-label="Next saved day"
        >
          ▶
        </button>
      </div>
      <div
        className={s.week}
        role="group"
        aria-label="The week around this day"
      >
        {week.map((d) => {
          const r = by.get(d);
          const b = r ? band(r[3]) : null;
          return (
            <button
              key={d}
              type="button"
              aria-pressed={d === day}
              disabled={!r}
              onClick={() => go(d)}
              title={
                r
                  ? `${nice(d, { weekday: "long", month: "long", day: "numeric" })}: score ${r[3]}${r[2] ? ", quiet" : ""}${r[4] ? `, ${times(r[4])}` : ""}`
                  : "No outlook saved"
              }
            >
              <small>{nice(d, { weekday: "narrow" })}</small>
              <b>{Number(d.slice(8))}</b>
              <i
                style={
                  b
                    ? r?.[2]
                      ? { borderColor: b.color }
                      : { background: b.color, borderColor: b.color }
                    : undefined
                }
              />
              {!!r?.[4] && <em aria-hidden>↻{r[4]}</em>}
            </button>
          );
        })}
      </div>
      <div className={s.dayRow}>
        <button
          type="button"
          aria-pressed={auto}
          className={s.dayAuto}
          onClick={() => latest && pick("auto", by.get(latest)?.[1] ?? 2)}
        >
          Latest finished day
        </button>
        <p className={s.dayNote}>
          {row
            ? `${nice(day, { weekday: "short", month: "short", day: "numeric", year: "numeric" })} · ${row[1]} target${row[1] === 1 ? "" : "s"} · score ${row[3]}${row[2] ? " · quiet" : ` · ${band(row[3]).label}`}${row[4] ? ` · ${times(row[4])}` : ""}`
            : inArchive
              ? "From the archive: loads when you press create."
              : "No outlook saved for this day."}
        </p>
      </div>
    </div>
  );
}
