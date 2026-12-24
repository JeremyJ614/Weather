"use client";

import { Wait } from "@/components/ui/Wait";
import { useEffect, useState } from "react";
import { GeoMap } from "@/features/hazards/GeoMap";
import { pick, type Colors } from "@/lib/colors/pick";
import { OBS_BANDS, PROB } from "@/lib/winter/style";
import type { Grade } from "@/lib/winter/grade";
import type { SnowIndexRow } from "@/lib/winter/verify";
import s from "./SnowVerify.module.css";
import { inColors } from "@/lib/colors/cv";

const nice = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/** W5-6: each snow day's forecast odds beside the snow that was reported, with a grade. */
export function SnowVerify({ colors }: { colors: Colors }) {
  const [rows, setRows] = useState<SnowIndexRow[] | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [meta, setMeta] = useState<{
    date: string;
    grade: Grade | null;
  } | null>(null);

  useEffect(() => {
    fetch(inColors("/api/winter/verify"))
      .then((r) => (r.ok ? r.json() : []))
      .then((r: SnowIndexRow[]) => {
        setRows(r);
        if (r[0]) setDate((d) => d ?? r[0]!.date);
      })
      .catch(() => setRows([]));
  }, []);

  useEffect(() => {
    if (!date) return;
    const ctl = new AbortController();
    fetch(inColors(`/api/winter/verify?date=${date}`), { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => m && setMeta(m))
      .catch(() => {});
    return () => ctl.abort();
  }, [date]);

  if (!rows) return <Wait as="list" h={220} />;
  if (!rows.length)
    return (
      <div className={s.empty}>
        <p className={s.big}>The first grade comes after the next snow.</p>
        <p>
          Every day WPC draws snow odds, we keep a copy. The morning after, we
          lay the NWS snow reports over it and grade how we did, right here.
        </p>
      </div>
    );

  const g = meta?.date === date ? meta.grade : null;
  return (
    <div className="grid gap-4">
      <div className={s.days} role="group" aria-label="Snow day">
        {rows.map((r) => (
          <button
            key={r.date}
            type="button"
            aria-pressed={r.date === date}
            onClick={() => setDate(r.date)}
          >
            <b data-letter={r.letter ?? "none"}>{r.letter ?? "·"}</b>
            <span>{nice(r.date)}</span>
            {r.top > 0 && <em>{r.top}″ top</em>}
          </button>
        ))}
      </div>

      {date && (
        <>
          <div className={s.grade} key={date}>
            <div className={s.letter} data-letter={g?.letter ?? "none"}>
              {g?.letter ?? "·"}
            </div>
            <div>
              <p className={s.big}>How we did, {nice(date)}</p>
              <p>
                {g
                  ? g.line
                  : "Too few 4 inch reports came in to grade this day fairly."}
              </p>
              {g && (
                <div className={s.stats}>
                  <span>
                    <b>{g.caught4}%</b> 4″ reports inside the odds
                  </span>
                  {g.caught8 != null && (
                    <span>
                      <b>{g.caught8}%</b> 8″ reports inside
                    </span>
                  )}
                  <span>
                    <b>{g.reports}</b> reports
                  </span>
                  {g.top && (
                    <span>
                      <b>{g.top[2]}″</b> {g.top[3]}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className={s.pair}>
            <figure>
              <figcaption>Forecast: odds of 4″+</figcaption>
              <GeoMap
                url={`/api/winter/verify?date=${date}&part=forecast`}
                label="Forecast odds of 4 inches of snow"
                when={nice(date)}
                legend={{
                  items: PROB.map((p, i) => [
                    p.label,
                    pick(colors, `winter:prob:${i + 1}`, p.color),
                  ]),
                }}
                className="h-[42dvh] min-h-64"
              />
              <div className={s.legend}>
                {PROB.map((p, i) => (
                  <span key={p.label}>
                    <i
                      style={{
                        background: pick(
                          colors,
                          `winter:prob:${i + 1}`,
                          p.color,
                        ),
                      }}
                    />
                    {p.label}
                  </span>
                ))}
              </div>
            </figure>
            <figure>
              <figcaption>What fell: NWS snow reports</figcaption>
              <GeoMap
                url={`/api/winter/verify?date=${date}&part=observed`}
                label="Observed snow reports"
                when={nice(date)}
                legend={{
                  items: OBS_BANDS.map((b, i) => [
                    b.label,
                    pick(colors, `winter:obs:${i}`, b.color),
                  ]),
                }}
                className="h-[42dvh] min-h-64"
              />
              <div className={s.legend}>
                {OBS_BANDS.map((b, i) => (
                  <span key={b.label}>
                    <i
                      style={{
                        background: pick(colors, `winter:obs:${i}`, b.color),
                      }}
                    />
                    {b.label}
                  </span>
                ))}
              </div>
            </figure>
          </div>
        </>
      )}
      <p className={s.note}>
        Graded on the 12Z to 12Z day WPC forecast. A report counts as caught
        when it sits inside any odds area for that amount.
      </p>
    </div>
  );
}
