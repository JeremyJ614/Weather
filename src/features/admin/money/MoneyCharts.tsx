"use client";

import { useState } from "react";
import type { Ahead, Month } from "@/lib/billing/books";
import { monthName, usd } from "./words";
import s from "./Money.module.css";

const PARTS = [
  ["plans", "Plans"],
  ["gifts", "Gifts"],
  ["other", "Passes and gift plans"],
] as const;

/** A forecast isn't good to the cent. */
const whole = (cents: number) => usd(Math.round(cents / 100) * 100);

/** Round numbers for the side of a chart: 0, 50, 100. */
const steps = (max: number) => {
  const raw = Math.max(max, 1000) / 3;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= raw)!;
  return Array.from(
    { length: Math.ceil(max / step || 1) + 1 },
    (_, i) => i * step,
  );
};

/** Slide a finger along the bars to read them one after another. */
const slide = (n: number, pick: (i: number) => void) => ({
  onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
    if (!e.buttons) return;
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - r.left) / r.width) * n);
    if (i >= 0 && i < n) pick(i);
  },
});

/**
 * A year of money in, by where it came from, and the six months ahead. Tap a month for its
 * numbers. The months ahead are outlines: solid for what is already signed up, dashed for the pace
 * of the last three months.
 */
export function Income({
  months,
  ahead,
  goal,
}: {
  months: Month[];
  ahead: Ahead[];
  goal: number;
}) {
  const [at, setAt] = useState(months.length - 1);
  const sum = (m: Month) => m.plans + m.gifts + m.other;
  const max = Math.max(
    ...months.map(sum),
    ...ahead.map((a) => Math.max(a.sure, a.likely)),
    goal,
  );
  const side = steps(max);
  const top = side.at(-1)!;
  const h = (v: number) => `${(v / top) * 100}%`;
  const n = months.length;
  const m = months[at];
  const a = at >= n ? ahead[at - n] : null;
  return (
    <div>
      <ul className={s.keys} aria-hidden>
        {PARTS.map(([k, name]) => (
          <li key={k} data-part={k}>
            <i />
            {name}
          </li>
        ))}
        <li data-part="ahead">
          <i />
          Ahead
        </li>
      </ul>
      <div className={s.chart}>
        <div className={s.grid} aria-hidden>
          {side.map((v) => (
            <span key={v} style={{ bottom: h(v) }}>
              <small>{usd(v)}</small>
            </span>
          ))}
          {goal > 0 && (
            <span className={s.goal} style={{ bottom: h(goal) }}>
              <small>goal</small>
            </span>
          )}
        </div>
        <div
          className={s.bars}
          role="radiogroup"
          aria-label="Month"
          {...slide(n + ahead.length, setAt)}
          style={{ "--n": n + ahead.length } as React.CSSProperties}
        >
          {months.map((x, i) => (
            <button
              key={x.key}
              type="button"
              role="radio"
              aria-checked={at === i}
              aria-label={`${monthName(x.key, true)}: ${usd(sum(x))}`}
              onClick={() => setAt(i)}
            >
              <span>
                {PARTS.map(
                  ([k]) =>
                    x[k] > 0 && (
                      <i key={k} data-part={k} style={{ height: h(x[k]) }} />
                    ),
                )}
              </span>
              <small data-some={(n - 1 - i) % 3 === 0 || undefined}>
                {monthName(x.key)}
              </small>
            </button>
          ))}
          {ahead.map((x, i) => (
            <button
              key={x.key}
              type="button"
              role="radio"
              aria-checked={at === n + i}
              aria-label={`${monthName(x.key, true)}, ahead: about ${usd(x.likely)}`}
              data-ahead
              onClick={() => setAt(n + i)}
            >
              <span>
                {x.likely > x.sure && (
                  <i
                    data-part="likely"
                    style={{ height: h(x.likely - x.sure) }}
                  />
                )}
                {x.sure > 0 && (
                  <i
                    data-part="sure"
                    style={{ height: h(Math.min(x.sure, x.likely || x.sure)) }}
                  />
                )}
              </span>
              <small data-some={i % 3 === 2 || undefined}>
                {monthName(x.key)}
              </small>
            </button>
          ))}
        </div>
      </div>
      <dl className={s.read} aria-live="polite">
        {a ? (
          <>
            <Line
              k={monthName(a.key, true)}
              v={`about ${whole(a.likely)}`}
              big
            />
            <Line k="Already signed up" v={usd(a.sure)} />
            <Line
              k="At the pace of the last three months"
              v={`${a.likely >= a.sure ? "+" : "−"}${whole(Math.abs(a.likely - a.sure))}`}
            />
          </>
        ) : (
          <>
            <Line k={monthName(m.key, true)} v={usd(sum(m))} big />
            {PARTS.map(
              ([k, name]) =>
                m[k] > 0 && <Line key={k} k={name} v={usd(m[k])} />,
            )}
            {m.back > 0 && <Line k="Given back" v={`−${usd(m.back)}`} />}
            {m.fee > 0 && <Line k="Stripe's fees" v={`−${usd(m.fee)}`} />}
            {(m.fee > 0 || m.back > 0) && (
              <Line k="Yours to keep" v={usd(m.net)} />
            )}
          </>
        )}
      </dl>
    </div>
  );
}

const Line = ({ k, v, big }: { k: string; v: string; big?: boolean }) => (
  <div data-big={big || undefined}>
    <dt>{k}</dt>
    <dd>{v}</dd>
  </div>
);

/** Who joined above the line, who left below it, month by month. */
export function Supporters({ months }: { months: Month[] }) {
  const [at, setAt] = useState(months.length - 1);
  const up = Math.max(1, ...months.map((m) => m.gained));
  const down = Math.max(0, ...months.map((m) => m.lost));
  const all = up + down;
  const m = months[at];
  return (
    <div>
      <ul className={s.keys} aria-hidden>
        <li data-part="gained">
          <i />
          Joined
        </li>
        <li data-part="lost">
          <i />
          Left
        </li>
      </ul>
      <div
        className={s.both}
        role="radiogroup"
        aria-label="Month"
        {...slide(months.length, setAt)}
        style={
          {
            "--n": months.length,
            "--up": `${(up / all) * 100}%`,
          } as React.CSSProperties
        }
      >
        {months.map((x, i) => (
          <button
            key={x.key}
            type="button"
            role="radio"
            aria-checked={at === i}
            aria-label={`${monthName(x.key, true)}: ${x.gained} joined, ${x.lost} left`}
            onClick={() => setAt(i)}
          >
            <span>
              <i
                data-part="gained"
                style={{ height: `${(x.gained / all) * 100}%` }}
              />
              <i
                data-part="lost"
                style={{ height: `${(x.lost / all) * 100}%` }}
              />
            </span>
            <small data-some={(months.length - 1 - i) % 3 === 0 || undefined}>
              {monthName(x.key)}
            </small>
          </button>
        ))}
      </div>
      <dl className={s.read} aria-live="polite">
        <Line
          k={monthName(m.key, true)}
          v={`${m.total} supporter${m.total === 1 ? "" : "s"}`}
          big
        />
        <Line k="Joined" v={`+${m.gained}`} />
        <Line k="Left" v={m.lost ? `−${m.lost}` : "0"} />
      </dl>
    </div>
  );
}
