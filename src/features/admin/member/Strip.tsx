"use client";

import { useRef, useState } from "react";
import s from "./Member.module.css";

export type DayViews = { day: string; views: number };

const DAY = 864e5;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const said = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "short",
  month: "short",
  day: "numeric",
});
const month = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
});

/**
 * How often they were here: a bar for each of the last 17 weeks' days. Slide along it to read a
 * day; letting go takes the timeline there.
 */
export function Strip({
  views,
  today,
  onDay,
}: {
  views: DayViews[];
  today: string;
  onDay: (day: string) => void;
}) {
  const N = 119;
  const end = Date.parse(today);
  const by = new Map(views.map((v) => [v.day, v.views]));
  const list = Array.from({ length: N }, (_, i) => {
    const t = end - (N - 1 - i) * DAY;
    return { day: iso(t), t, n: by.get(iso(t)) ?? 0 };
  });
  const top = Math.max(4, ...list.map((d) => d.n));
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<number | null>(null);
  const find = (x: number) => {
    const b = box.current!.getBoundingClientRect();
    return Math.min(
      N - 1,
      Math.max(0, Math.floor(((x - b.left) / b.width) * N)),
    );
  };
  const here = list.filter((d) => d.n).length;
  const on = at === null ? null : list[at];
  return (
    <section className={s.strip}>
      <p>
        {on ? (
          <>
            <b>{said.format(on.t)}</b>{" "}
            {on.n ? `${on.n} page${on.n === 1 ? "" : "s"}` : "not here"}
          </>
        ) : (
          <>
            <b>{here} days</b> here in the last 17 weeks
          </>
        )}
      </p>
      <div
        ref={box}
        role="slider"
        tabIndex={0}
        aria-label="Days they were here"
        aria-valuemin={0}
        aria-valuemax={N - 1}
        aria-valuenow={at ?? N - 1}
        aria-valuetext={
          on ? `${said.format(on.t)}, ${on.n} pages` : `${here} days here`
        }
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setAt(find(e.clientX));
        }}
        onPointerMove={(e) =>
          (e.pointerType === "mouse" || at !== null) && setAt(find(e.clientX))
        }
        onPointerUp={(e) => {
          onDay(list[find(e.clientX)].day);
          setAt(null);
        }}
        onPointerCancel={() => setAt(null)}
        onPointerLeave={() => setAt(null)}
        onKeyDown={(e) => {
          const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
          if (by) setAt(Math.min(N - 1, Math.max(0, (at ?? N - 1) + by)));
          else if (e.key === "Enter" && on) onDay(on.day);
          else return;
          e.preventDefault();
        }}
      >
        <svg viewBox={`0 0 ${N} 40`} preserveAspectRatio="none" aria-hidden>
          <path
            className={s.none}
            d={list.map((d, i) => (d.n ? "" : `M${i + 0.2} 39h.6`)).join("")}
          />
          <path
            className={s.bars}
            d={list
              .map((d, i) =>
                d.n
                  ? `M${i + 0.18} 40V${(38 - Math.sqrt(d.n / top) * 36).toFixed(1)}h.64V40z`
                  : "",
              )
              .join("")}
          />
          {on && <rect className={s.at} x={at!} width={1} height={40} />}
        </svg>
      </div>
      <div className={s.months} aria-hidden>
        {list.map((d, i) =>
          d.day.endsWith("-01") && i < N - 8 ? (
            <small key={d.day} style={{ left: `${(i / N) * 100}%` }}>
              {month.format(d.t)}
            </small>
          ) : null,
        )}
      </div>
    </section>
  );
}
