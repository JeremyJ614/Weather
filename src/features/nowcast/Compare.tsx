"use client";

import { Wait } from "@/components/ui/Wait";
import { useEffect, useMemo, useState } from "react";
import { pick } from "@/lib/colors/pick";
import { useOwnColors } from "@/lib/colors/useOwnColors";
import {
  NC_MODELS,
  confidence,
  ncUrl,
  parseNc,
  summarize,
  trendUrl,
  type NcSeries,
} from "@/lib/nowcast/compare";
import s from "./Compare.module.css";

type Trend = {
  hourly: Record<string, (number | null)[] | string[]>;
};
type Opinion = { body: string; by: string } | { error: string };

const sum = (a: (number | null)[], from = 0, to = a.length) =>
  a.slice(from, to).reduce<number>((t, v) => t + (v ?? 0), 0);
const W = 600;

/** This run against yesterday's and the day before's, over the next 48 hours. */
function trendOf(t: Trend, now: number) {
  const h = t.hourly as Record<string, (number | null)[]>;
  const at = Math.max(
    0,
    (t.hourly.time as string[]).findIndex(
      (x) => Date.parse(x) >= now - 3600_000,
    ),
  );
  const end = at + 48;
  const total = (a?: (number | null)[]) => (a ? sum(a, at, end) : 0);
  const mean = (a?: (number | null)[]) => {
    const v = (a ?? []).slice(at, end).filter((x): x is number => x != null);
    return v.length ? v.reduce((p, c) => p + c, 0) / v.length : NaN;
  };
  const rain = [
    total(h.precipitation_previous_day2),
    total(h.precipitation_previous_day1),
    total(h.precipitation),
  ];
  const temp = [
    mean(h.temperature_2m_previous_day2),
    mean(h.temperature_2m_previous_day1),
    mean(h.temperature_2m),
  ];
  const words: string[] = [];
  if (rain[2] > rain[1] * 1.25 + 0.05) words.push("wetter");
  else if (rain[2] < rain[1] * 0.75 - 0.05) words.push("drier");
  if (temp[2] - temp[1] >= 2) words.push("warmer");
  else if (temp[1] - temp[2] >= 2) words.push("colder");
  return {
    head: words.length
      ? `Trending ${words.join(" and ")} than yesterday's run`
      : "Steady: today's run matches yesterday's",
    rain,
    temp,
  };
}

/**
 * Nowcast, the next 48 hours from four models side by side: temperature and gusts as lines,
 * rain as one row of bars per model, the run-to-run trend, a confidence meter from how far apart
 * they are, and on request (or by itself when confidence is low) an AI read of why they disagree.
 */
export function Compare({ lat, lon }: { lat: number; lon: number }) {
  const colors = useOwnColors();
  const k = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const [d, setD] = useState<{ k: string; s: NcSeries | "error" } | null>(null);
  const [tr, setTr] = useState<{
    k: string;
    t: ReturnType<typeof trendOf> | null;
  } | null>(null);
  const [op, setOp] = useState<{ k: string; o: Opinion | "loading" } | null>(
    null,
  );

  useEffect(() => {
    let on = true;
    fetch(ncUrl(lat, lon))
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => on && setD({ k, s: parseNc(j) }))
      .catch(() => on && setD({ k, s: "error" }));
    fetch(trendUrl(lat, lon))
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: Trend) => on && setTr({ k, t: trendOf(j, Date.now()) }))
      .catch(() => on && setTr({ k, t: null }));
    return () => {
      on = false;
    };
  }, [lat, lon, k]);

  const series = d?.k === k && d.s !== "error" ? d.s : null;
  const sums = useMemo(() => (series ? summarize(series) : []), [series]);
  const conf = useMemo(
    () => (series && sums.length ? confidence(series, sums) : null),
    [series, sums],
  );
  const color = (id: string) => {
    const m = NC_MODELS.find((x) => x.id === id)!;
    return pick(colors, m.key, m.def);
  };

  const explain = () => {
    setOp({ k, o: "loading" });
    fetch(`/api/nowcast/opinion?lat=${lat}&lon=${lon}`)
      .then((r) => r.json())
      .then((o: Opinion) => setOp({ k, o }))
      .catch(() =>
        setOp({
          k,
          o: { error: "The explanation isn't available right now." },
        }),
      );
  };
  // Low confidence: explain without being asked (once per place).
  const lowConf = conf?.label === "Low";
  useEffect(() => {
    if (!lowConf || op?.k === k) return;
    const t = setTimeout(explain, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lowConf, k]);

  if (d?.k === k && d.s === "error")
    return (
      <p className={s.muted}>The models aren&apos;t answering right now.</p>
    );
  if (!series || !conf) return <p className={s.muted}>Lining up the models…</p>;

  const n = series.time.length;
  const x = (i: number) => (i / Math.max(1, n - 1)) * W;
  const hour = (i: number) =>
    new Date(series.time[i]).toLocaleTimeString("en-US", { hour: "numeric" });
  const day = (i: number) =>
    new Date(series.time[i]).toLocaleDateString("en-US", { weekday: "short" });
  const ticks = series.time
    .map((t, i) => ({ i, h: new Date(t).getHours() }))
    .filter((t) => t.h % 6 === 0);

  // A line chart of one variable for every model.
  const lines = (key: "temp" | "gust", H: number, unit: string) => {
    const all = NC_MODELS.flatMap((m) =>
      series.models[m.id][key].filter((v): v is number => v != null),
    );
    if (!all.length) return null;
    const lo = Math.floor(Math.min(...all) - 2);
    const hi = Math.ceil(Math.max(...all) + 2);
    const y = (v: number) => 6 + (1 - (v - lo) / (hi - lo || 1)) * (H - 12);
    return (
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className={s.svg}
        role="img"
        aria-label={`${key === "temp" ? "Temperature" : "Gusts"} by model`}
      >
        {ticks.map((t) => (
          <line
            key={t.i}
            x1={x(t.i)}
            x2={x(t.i)}
            y1={0}
            y2={H}
            className={s.grid}
          />
        ))}
        {[lo, (lo + hi) / 2, hi].map((v) => (
          <text
            key={v}
            x={2}
            y={Math.min(H - 3, Math.max(16, y(v) + 6))}
            className={s.axis}
          >
            {Math.round(v)}
            {unit}
          </text>
        ))}
        {NC_MODELS.map((m) => {
          const v = series.models[m.id][key];
          let dpath = "";
          v.forEach((val, i) => {
            if (val == null) return;
            dpath += `${dpath && v[i - 1] != null ? "L" : "M"}${x(i).toFixed(1)},${y(val).toFixed(1)}`;
          });
          return dpath ? (
            <path
              key={m.id}
              d={dpath}
              fill="none"
              stroke={color(m.id)}
              strokeWidth={2}
              strokeLinejoin="round"
            />
          ) : null;
        })}
      </svg>
    );
  };

  // Rain: one row of bars per model on the same clock.
  const maxRain = Math.max(
    0.05,
    ...NC_MODELS.flatMap((m) => series.models[m.id].rain.map((v) => v ?? 0)),
  );
  const rows = NC_MODELS.filter((m) => sums.some((x) => x.id === m.id));
  const RH = 26;
  const rain = (
    <svg
      viewBox={`0 0 ${W} ${rows.length * RH + 22}`}
      className={s.svg}
      role="img"
      aria-label="Rain by model, hour by hour"
    >
      {ticks.map((t) => (
        <g key={t.i}>
          <line
            x1={x(t.i)}
            x2={x(t.i)}
            y1={0}
            y2={rows.length * RH}
            className={s.grid}
          />
          <text x={x(t.i) + 2} y={rows.length * RH + 19} className={s.axis}>
            {new Date(series.time[t.i]).getHours() === 0 ? day(t.i) : hour(t.i)}
          </text>
        </g>
      ))}
      {rows.map((m, r) => (
        <g key={m.id}>
          <line
            x1={0}
            x2={W}
            y1={(r + 1) * RH - 1}
            y2={(r + 1) * RH - 1}
            className={s.grid}
          />
          {series.models[m.id].rain.map((v, i) =>
            v && v >= 0.005 ? (
              <rect
                key={i}
                x={x(i) - 3}
                width={6}
                y={(r + 1) * RH - 2 - (v / maxRain) * (RH - 6)}
                height={(v / maxRain) * (RH - 6)}
                rx={1.5}
                fill={color(m.id)}
              />
            ) : null,
          )}
        </g>
      ))}
    </svg>
  );

  const trend = tr?.k === k ? tr.t : null;

  const meter =
    conf.label === "High"
      ? pick(colors, "nowcast:high", "#4cd964")
      : conf.label === "Medium"
        ? pick(colors, "nowcast:mid", "#ffcc00")
        : pick(colors, "nowcast:low", "#ff5a5f");
  const o = op?.k === k ? op.o : null;
  const arc = (p: number) => {
    const a = Math.PI * (1 - p);
    return `${60 + 50 * Math.cos(a)},${60 - 50 * Math.sin(a)}`;
  };

  return (
    <div className={s.wrap}>
      <section className={s.card}>
        <h3 className={s.h}>The models, next 48 hours</h3>
        <div className={s.legend}>
          {rows.map((m) => (
            <span key={m.id}>
              <i style={{ background: color(m.id) }} />
              {m.label}
            </span>
          ))}
        </div>
        <p className={s.label}>Temperature</p>
        {lines("temp", 120, "°")}
        <p className={s.label}>Rain, hour by hour (one row per model)</p>
        <div className={s.rainWrap}>
          <div className={s.rowNames}>
            {rows.map((m) => (
              <span key={m.id} style={{ color: color(m.id) }}>
                {m.label}
              </span>
            ))}
          </div>
          {rain}
        </div>
        <p className={s.label}>Gusts</p>
        {lines("gust", 90, "")}
        <table className={s.table}>
          <thead>
            <tr>
              <th>Model</th>
              <th>Rain</th>
              <th>Total</th>
              <th>Gust</th>
              <th>High / low</th>
            </tr>
          </thead>
          <tbody>
            {sums.map((m) => (
              <tr key={m.id}>
                <td style={{ color: color(m.id) }}>{m.label}</td>
                <td>
                  {m.start == null
                    ? "Dry"
                    : `${hour(m.start)}–${hour(Math.min(n - 1, m.end ?? m.start))}`}
                </td>
                <td>{m.total.toFixed(2)}″</td>
                <td>{m.maxGust ?? "–"} mph</td>
                <td>
                  {m.high}° / {m.low}°
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className={s.muted}>
          HRRR: 3 km, updated hourly, best for today and storms (some runs reach
          18 hours). NBM: the National Weather Service&apos;s blend. GFS and
          ECMWF: the big global models.
        </p>
      </section>

      <div className={s.pair}>
        <section className={s.card}>
          <h3 className={s.h}>Confidence</h3>
          <svg
            viewBox="0 0 120 70"
            className={s.gauge}
            role="img"
            aria-label={`Confidence ${conf.score} of 100, ${conf.label}`}
          >
            <path d={`M10,60 A50,50 0 0 1 110,60`} className={s.track} />
            <path
              d={`M10,60 A50,50 0 0 1 ${arc(conf.score / 100)}`}
              fill="none"
              stroke={meter}
              strokeWidth={9}
              strokeLinecap="round"
            />
            <text
              x={60}
              y={52}
              textAnchor="middle"
              className={s.score}
              fill={meter}
            >
              {conf.score}
            </text>
            <text x={60} y={66} textAnchor="middle" className={s.small}>
              {conf.label}
            </text>
          </svg>
          <p className={s.muted}>
            Temperatures {conf.temp}° apart on average
            {conf.split
              ? "; some models wet, some dry"
              : conf.timing
                ? `; rain timing ${conf.timing} h apart`
                : ""}
            .
          </p>
        </section>
        <section className={s.card}>
          <h3 className={s.h}>Run to run</h3>
          {trend ? (
            <>
              <p className={s.trendHead}>{trend.head}</p>
              <div className={s.spark}>
                {trend.rain.map((v, i) => (
                  <span key={i}>
                    <i
                      style={{
                        height: `${Math.max(4, (v / Math.max(0.1, ...trend.rain)) * 44)}px`,
                      }}
                    />
                    <small>{["2 days ago", "Yesterday", "Now"][i]}</small>
                    <b>{v.toFixed(2)}″</b>
                  </span>
                ))}
              </div>
              <p className={s.muted}>
                Rain over the next 48 hours in each day&apos;s run; average
                temperature{" "}
                {trend.temp
                  .map((v) => (Number.isFinite(v) ? `${Math.round(v)}°` : "–"))
                  .join(" → ")}
                .
              </p>
            </>
          ) : (
            <p className={s.muted}>Loading earlier runs…</p>
          )}
        </section>
      </div>

      <section className={s.card}>
        <h3 className={s.h}>Why the models disagree</h3>
        {!o ? (
          <button type="button" className={s.explain} onClick={explain}>
            Explain it
          </button>
        ) : o === "loading" ? (
          <Wait as="chart" h={240} say="Reading the models…" />
        ) : "error" in o ? (
          <p className={s.muted}>{o.error}</p>
        ) : (
          <>
            <p className={s.opinion}>{o.body}</p>
            <p className={s.muted}>
              Explained by {o.by}. An AI explanation: check official forecasts
              and warnings.
            </p>
          </>
        )}
      </section>
    </div>
  );
}
