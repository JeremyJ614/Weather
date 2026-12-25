import { CircleAlert, CircleCheck, Clock, type LucideIcon } from "lucide-react";
import { away, coming, when, type Level } from "@/lib/ops/forecast";
import type { Limit } from "./board";
import { Runout } from "./Runout";
import { amount, daily } from "./units";
import s from "./Limits.module.css";

const ICON: Record<Level, LucideIcon> = {
  ok: CircleCheck,
  soon: Clock,
  now: CircleAlert,
};
/** Where a day sits on the runway. The steps aren't even: the near ones matter most. */
const STEPS: [days: number, at: number, name: string][] = [
  [0, 0, "Now"],
  [30, 20, "1 month"],
  [91, 38, "3 months"],
  [365, 60, "1 year"],
  [1095, 80, "3 years"],
  [1825, 92, "5 years"],
];
export const place = (days: number | null) => {
  if (days === null || !coming(days)) return 100;
  const i = STEPS.findIndex((x) => days <= x[0]);
  if (i <= 0) return 0;
  const [a, b] = [STEPS[i - 1], STEPS[i]];
  return a[1] + ((days - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
};

/** The whole picture first: one lane per limit, running to the day it is used up. */
export function Runway({ rows, today }: { rows: Limit[]; today: string }) {
  const first = rows[0];
  const some = first && coming(first.days);
  return (
    <section className={s.runway}>
      <h2>
        {!some
          ? "Nothing runs out at today's pace"
          : first.level === "ok"
            ? "Nothing runs out for a long while"
            : `${first.name} runs out ${away(first.days)}`}
      </h2>
      <p>
        {some
          ? `First to go: ${first.name.toLowerCase()}, ${when(today, first.days)}.`
          : "Every free limit lasts as long as anyone can guess ahead."}
      </p>
      <ol>
        {rows.map((r) => {
          const I = ICON[r.level];
          const x = place(r.days);
          return (
            <li key={r.id} data-level={r.level}>
              <a href={`#limit-${r.id}`}>
                <span>
                  <I aria-hidden />
                  {r.name}
                </span>
                <b>{when(today, r.days)}</b>
                <i aria-hidden data-open={x === 100 || undefined}>
                  <em style={{ transform: `scaleX(${x / 100})` }} />
                  {x < 100 && <u style={{ left: `${x}%` }} />}
                </i>
              </a>
            </li>
          );
        })}
      </ol>
      <div className={s.steps} aria-hidden>
        {STEPS.map(([, at, name], i) => (
          <small
            key={name}
            style={{ left: `${at}%` }}
            data-minor={i === 2 || i === 5 || undefined}
          >
            {name}
          </small>
        ))}
      </div>
    </section>
  );
}

const words = (r: Limit) =>
  r.fresh
    ? `${amount(r.now, r.unit)} used this month, about ${daily(r.pace, r.unit)} a day. The month ends near ${amount(r.ends ?? 0, r.unit)}, ${Math.round(((r.ends ?? 0) / r.limit) * 100)}% of the free amount.`
    : r.pace > 0
      ? `${amount(r.now, r.unit)} now, growing about ${daily(r.pace, r.unit)} a day.`
      : `${amount(r.now, r.unit)} now, and not growing.`;

export function LimitCards({ rows, today }: { rows: Limit[]; today: string }) {
  return (
    <div className={s.cards}>
      {rows.map((r) => (
        <article key={r.id} id={`limit-${r.id}`} data-level={r.level}>
          <header>
            <h3>{r.name}</h3>
            <small>
              {r.by}
              {!r.exact && " · estimate"}
            </small>
          </header>
          <p className={s.when}>
            {r.fresh && !coming(r.days)
              ? "Lasts every month"
              : when(today, r.days)}
            <small>
              {r.fresh && !coming(r.days)
                ? "it starts over on the 1st"
                : away(r.days)}
            </small>
          </p>
          <Runout
            past={r.past}
            ahead={r.ahead}
            limit={r.limit}
            unit={r.unit}
            label={`${r.name}: ${words(r)}`}
          />
          <p>{words(r)}</p>
        </article>
      ))}
    </div>
  );
}
