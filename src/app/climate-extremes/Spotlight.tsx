"use client";

import { useMemo } from "react";
import { Trophy } from "lucide-react";
import { RECORD_LABEL, type WxRecord } from "@/lib/extremes/records";
import s from "./Extremes.module.css";

/**
 * W6E: the record of the day and of the week, the way the Social Corner screen leads with
 * them: the biggest margin over the oldest mark wins (the same score as /api/tv/extremes).
 */
const score = (r: WxRecord, year: number) => {
  const v = parseFloat(r.value);
  const o = r.old ? parseFloat(r.old) : NaN;
  const margin =
    Number.isFinite(v) && Number.isFinite(o)
      ? Math.abs(v - o) * (r.unit === "in" ? 10 : 1)
      : 0;
  const age = r.oldYear ? Math.max(0, year - Number(r.oldYear)) : 0;
  return (r.tied ? 0 : 5) + margin * 2 + age / 15;
};
const day = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

function Card({
  r,
  kick,
  color,
  i,
}: {
  r: WxRecord;
  kick: string;
  color: string;
  i: number;
}) {
  const u = r.unit === "in" ? '"' : "°";
  const v = parseFloat(r.value);
  const o = r.old ? parseFloat(r.old) : NaN;
  const by =
    Number.isFinite(v) && Number.isFinite(o) && !r.tied
      ? `${Math.round(Math.abs(v - o) * (r.unit === "in" ? 100 : 1)) / (r.unit === "in" ? 100 : 1)}${u}`
      : null;
  const age = r.oldYear ? new Date().getFullYear() - Number(r.oldYear) : null;
  return (
    <article
      className={s.spot}
      style={{ ["--c" as string]: color, ["--i" as string]: i }}
    >
      <span className={s.spotRing} aria-hidden />
      <p className={s.spotKick}>
        <Trophy aria-hidden /> {kick}
      </p>
      <div className={s.spotMain}>
        <b className={s.spotVal}>
          {r.value}
          {u}
        </b>
        <div>
          <p className={s.spotType}>{RECORD_LABEL[r.type]}</p>
          <p className={s.spotPlace}>
            {r.place}, {r.st}
          </p>
        </div>
      </div>
      <p className={s.spotWhy}>
        {r.tied ? "Tied" : "Broke"} {r.old ? `${r.old}${u}` : "the old mark"}
        {r.oldYear ? ` from ${r.oldYear}` : ""}
        {by ? `, by ${by}` : ""}
        {age && age >= 20 ? `. The old mark stood ${age} years` : ""}.
        <span> {day(r.day)}</span>
      </p>
    </article>
  );
}

export function Spotlight({
  records,
  color,
}: {
  records: WxRecord[];
  color: (r: WxRecord) => string;
}) {
  const pickd = useMemo(() => {
    if (!records.length) return null;
    const y = new Date().getFullYear();
    const best = (rs: WxRecord[]) =>
      rs.reduce((a, b) => (score(b, y) > score(a, y) ? b : a));
    const newest = records.reduce((a, r) => (r.day > a ? r.day : a), "");
    const today = best(records.filter((r) => r.day === newest));
    const week = best(records);
    return { today, week, same: today === week };
  }, [records]);
  if (!pickd) return null;
  return (
    <section className={s.spots} aria-label="Record spotlight">
      <Card
        r={pickd.today}
        kick="Record of the day"
        color={color(pickd.today)}
        i={0}
      />
      {!pickd.same && (
        <Card
          r={pickd.week}
          kick="Record of the week"
          color={color(pickd.week)}
          i={1}
        />
      )}
    </section>
  );
}
