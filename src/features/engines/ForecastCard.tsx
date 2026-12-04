"use client";

import { useEffect, useState } from "react";
import { pick } from "@/lib/colors/pick";
import { useOwnColors } from "@/lib/colors/useOwnColors";

type Grade = {
  n: number;
  hi: number | null;
  lo: number | null;
  rainPct: number | null;
  wind: number | null;
  hiBias: number | null;
  loBias: number | null;
  score: number | null;
};
type Engine = Grade & {
  id: string;
  label: string;
  towns: (Grade & { id: string; name: string })[];
};

const deg = (v: number | null) => (v == null ? "–" : `${v.toFixed(1)}°`);
/** "Runs 2° warm on highs" from the average signed miss. */
const bias = (v: number | null, what: string) =>
  v == null || Math.abs(v) < 0.8
    ? null
    : `runs ${Math.abs(Math.round(v))}° ${v > 0 ? "warm" : "cold"} on ${what}`;

/**
 * Forecast engines report card (Fix list #43 spec §11): which forecast was closest over the
 * last 30 days in 25 towns, scored every day against what each town's airport station measured.
 */
export function ForecastCard() {
  const colors = useOwnColors();
  const [d, setD] = useState<
    { days: number; engines: Engine[] } | "error" | null
  >(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    fetch("/api/engines/forecast-card")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((v) => on && setD(v))
      .catch(() => on && setD("error"));
    return () => {
      on = false;
    };
  }, []);
  const color = (id: string) =>
    pick(
      colors,
      `engines-forecast:${id}`,
      id === "pirate" ? "#c27bff" : id === "nws" ? "#5ac8fa" : "#f5c86b",
    );

  return (
    <section className="panel grid gap-3 p-4">
      <div className="grid gap-1">
        <h3 className="text-lg font-semibold text-accent">Forecast engines</h3>
        <p className="text-xs text-muted">
          Every day each engine&apos;s forecast for tomorrow in 25 towns is
          saved, then scored against what the town&apos;s airport station
          measured: the high, the low, whether it rained, and the wind.
        </p>
      </div>
      {d === null ? (
        <p className="text-sm text-muted">Loading the scores…</p>
      ) : d === "error" || !d.engines.length ? (
        <p className="text-sm text-muted">
          The first scores arrive the day after the first forecasts are saved,
          then a new day every morning.
        </p>
      ) : (
        <>
          <p className="text-xs text-muted">
            Last {d.days} days, best first. Tap an engine for its towns.
          </p>
          <div className="grid gap-2">
            {d.engines.map((e, i) => {
              const notes = [
                bias(e.hiBias, "highs"),
                bias(e.loBias, "lows"),
              ].filter(Boolean);
              return (
                <div
                  key={e.id}
                  className="grid gap-2 rounded-xl border border-line p-3"
                >
                  <button
                    type="button"
                    className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 text-left"
                    onClick={() => setOpen(open === e.id ? null : e.id)}
                    aria-expanded={open === e.id}
                  >
                    <b
                      className="text-lg tabular-nums"
                      style={{ color: color(e.id) }}
                    >
                      {i + 1}
                    </b>
                    <span className="grid">
                      <b>{e.label}</b>
                      <small className="text-xs text-muted">
                        Highs off {deg(e.hi)} · lows off {deg(e.lo)} · rain
                        right {e.rainPct == null ? "–" : `${e.rainPct}%`} · wind
                        off {e.wind == null ? "–" : `${e.wind.toFixed(1)} mph`}
                        {notes.length ? ` · ${notes.join(", ")}` : ""}
                      </small>
                    </span>
                    <span className="grid justify-items-end">
                      <b
                        className="text-xl tabular-nums"
                        style={{ color: color(e.id) }}
                      >
                        {e.score ?? "–"}
                      </b>
                      <small className="text-[10px] text-muted">score</small>
                    </span>
                  </button>
                  {open === e.id && (
                    <table className="w-full text-xs tabular-nums">
                      <thead className="text-muted">
                        <tr>
                          <th className="text-left font-semibold">Town</th>
                          <th className="text-right font-semibold">High</th>
                          <th className="text-right font-semibold">Low</th>
                          <th className="text-right font-semibold">Rain</th>
                          <th className="text-right font-semibold">Score</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...e.towns]
                          .sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
                          .map((t) => (
                            <tr key={t.id} className="border-t border-line">
                              <td className="py-1">{t.name}</td>
                              <td className="text-right">{deg(t.hi)}</td>
                              <td className="text-right">{deg(t.lo)}</td>
                              <td className="text-right">
                                {t.rainPct == null ? "–" : `${t.rainPct}%`}
                              </td>
                              <td className="text-right">{t.score ?? "–"}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  )}
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-muted">
            Score: 100 is perfect; each degree of average miss on highs or lows
            costs 3 points each, missed rain calls and wind misses cost a little
            too.
          </p>
        </>
      )}
    </section>
  );
}
