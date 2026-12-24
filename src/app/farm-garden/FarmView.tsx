"use client";

import { Wait } from "@/components/ui/Wait";
import { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  CloudRain,
  Droplets,
  Info,
  MapPin,
  Snowflake,
  SprayCan,
  Sprout,
  Thermometer,
  Tractor,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { LocationSheet } from "@/features/location/LazyLocationSheet";
import { usePlaces } from "@/features/location/usePlaces";
import { dailyRange, inGrid } from "@/lib/air/acis";
import { pick, type Colors } from "@/lib/colors/pick";
import {
  CROPS,
  FROST_ADVICE,
  FROST_LABEL,
  PLANT_TEMPS,
  WET_LABEL,
  WORK_LABEL,
  farmUrl,
  frostNights,
  gddSeason,
  parseFarm,
  sprayHour,
  sprayWindows,
  waterBalance,
  wetness,
  workDays,
  type Farm,
  type FrostLevel,
  type MeteoAnswer,
  type Spray,
  type Wet,
  type Work,
} from "@/lib/farm/farm";
import { FARM_COLORS, type FarmColorKey } from "@/lib/farm/style";
import s from "./Farm.module.css";

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MO = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const wd = (d: string) => WD[new Date(`${d}T12:00:00Z`).getUTCDay()];
const md = (d: string) => `${MO[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}`;
const hr = (t: string) => {
  const h = +t.slice(11, 13);
  return `${h % 12 || 12}${h < 12 ? "a" : "p"}`;
};
const KEY = "sswx-farm";
type Saved = { crop: string; start: string };

/** Cumulative growing degree days, the forecast part in its own color, with the crop's stages marked. */
function GddChart({
  rows,
  today,
  stages,
  c,
}: {
  rows: { date: string; total: number }[];
  today: string;
  stages: [number, string][];
  c: (k: FarmColorKey) => string;
}) {
  const W = 340,
    H = 150,
    P = 6;
  const top =
    Math.max(
      rows.at(-1)?.total ?? 1,
      ...stages
        .filter(([g]) => g <= (rows.at(-1)?.total ?? 0) * 1.25)
        .map(([g]) => g),
      1,
    ) * 1.08;
  const x = (i: number) => P + (i / Math.max(1, rows.length - 1)) * (W - 2 * P);
  const y = (v: number) => H - P - (v / top) * (H - 2 * P);
  const cut = rows.findIndex((r) => r.date >= today);
  // Stages closer than a label's height to the one above are left out, so labels never overlap.
  const shown: [number, string][] = [];
  for (const st of [...stages].filter(([g]) => g < top).reverse())
    if (!shown.length || y(st[0]) - y(shown.at(-1)![0]) >= 12) shown.push(st);
  const line = (rs: typeof rows, o: number) =>
    rs
      .map(
        (r, i) =>
          `${i ? "L" : "M"}${x(i + o).toFixed(1)},${y(r.total).toFixed(1)}`,
      )
      .join("");
  const past = cut < 0 ? rows : rows.slice(0, cut + 1),
    ahead = cut < 0 ? [] : rows.slice(cut);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={s.chart}
      role="img"
      aria-label="Growing degree days so far this season"
    >
      <defs>
        <linearGradient id="gddFill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={c("gdd")} stopOpacity="0.35" />
          <stop offset="1" stopColor={c("gdd")} stopOpacity="0" />
        </linearGradient>
      </defs>
      {shown.map(([g, label]) => (
        <g key={g}>
          <line
            x1={P}
            x2={W - P}
            y1={y(g)}
            y2={y(g)}
            stroke={c("stage")}
            className={s.stageLine}
          />
          <text
            x={P + 2}
            y={y(g) - 3}
            fill={c("stage")}
            className={s.stageText}
          >
            {label}
          </text>
        </g>
      ))}
      {past.length > 1 && (
        <>
          <path
            d={`${line(past, 0)}L${x(past.length - 1)},${H - P}L${x(0)},${H - P}Z`}
            fill="url(#gddFill)"
          />
          <path d={line(past, 0)} stroke={c("gdd")} className={s.curve} />
        </>
      )}
      {ahead.length > 1 && (
        <path
          d={line(ahead, cut)}
          stroke={c("ahead")}
          className={`${s.curve} ${s.dash}`}
        />
      )}
      {cut >= 0 && (
        <circle
          cx={x(cut)}
          cy={y(rows[cut].total)}
          r="4.5"
          fill={c("gdd")}
          className={s.nowDot}
        />
      )}
    </svg>
  );
}

export function FarmView({ colors }: { colors: Colors }) {
  const c = (k: FarmColorKey) =>
    pick(colors, `farm:${k}`, FARM_COLORS.find((x) => x.key === k)!.color);
  const { active } = usePlaces();
  const [sheet, setSheet] = useState(false);
  const [saved, setSaved] = useState<Saved>({ crop: "corn", start: "" });
  const [data, setData] = useState<{
    key: string;
    farm: Farm | null;
    err?: string;
  }>();
  const [hist, setHist] = useState<{
    key: string;
    days: { date: string; max: number; min: number }[];
  }>();
  const [pickHour, setPickHour] = useState<number | null>(null);
  const placeKey = active ? `${active.lat},${active.lon}` : "";

  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from storage after mount
      if (v?.crop) setSaved(v);
    } catch {}
  }, []);
  const save = (v: Saved) => {
    setSaved(v);
    try {
      localStorage.setItem(KEY, JSON.stringify(v));
    } catch {}
  };

  useEffect(() => {
    if (!active) return;
    const key = `${active.lat},${active.lon}`;
    let live = true;
    fetch(farmUrl(active.lat, active.lon))
      .then(async (r) => {
        if (!r.ok)
          throw new Error(
            r.status === 429
              ? "The forecast service is busy. Try again in a little while."
              : "The forecast could not be loaded.",
          );
        return parseFarm((await r.json()) as MeteoAnswer);
      })
      .then((farm) => live && setData({ key, farm }))
      .catch(
        (e: Error) => live && setData({ key, farm: null, err: e.message }),
      );
    return () => {
      live = false;
    };
  }, [active]);

  const farm = data?.key === placeKey ? data.farm : null;
  const crop = CROPS.find((x) => x.id === saved.crop) ?? CROPS[0];
  // The season starts on the planting date, or the crop's usual start; still ahead this year means last year's season.
  const start = useMemo(() => {
    if (!farm) return "";
    if (saved.start && saved.start <= farm.today) return saved.start;
    const y = +farm.today.slice(0, 4);
    const d = `${y}-${crop.start}`;
    return d <= farm.today ? d : `${y - 1}-${crop.start}`;
  }, [farm, saved.start, crop.start]);

  useEffect(() => {
    if (!active || !farm || !start) return;
    const key = `${placeKey}|${start}`;
    let live = true;
    // ACIS reaches about two days back; the forecast's own week of past days covers the rest.
    const end = new Date(Date.parse(`${farm.today}T12:00:00Z`) - 2 * 864e5)
      .toISOString()
      .slice(0, 10);
    dailyRange(active.lat, active.lon, start, end)
      .catch(() => [])
      .then((days) => live && setHist({ key, days }));
    return () => {
      live = false;
    };
  }, [active, farm, start, placeKey]);

  const sheetEl = (
    <LocationSheet open={sheet} onClose={() => setSheet(false)} />
  );
  if (!active) {
    return (
      <Card className="grid gap-3">
        <p className="text-sm text-muted">
          Set a place to see its farm and garden weather.
        </p>
        <Button variant="primary" onClick={() => setSheet(true)}>
          <MapPin className="size-4" aria-hidden /> Set location
        </Button>
        {sheetEl}
      </Card>
    );
  }

  const histReady = hist?.key === `${placeKey}|${start}`;
  const err = data?.key === placeKey ? data.err : undefined;
  const loading = !err && (!farm || !histReady);
  const view = farm && histReady ? build(farm, hist!.days, crop, start) : null;
  const spray: Record<Spray, string> = {
    good: c("good"),
    caution: c("caution"),
    no: c("no"),
  };
  const work: Record<Work, string> = {
    workable: c("good"),
    marginal: c("caution"),
    "too-wet": c("no"),
    frozen: c("frozen"),
  };
  const frost: Record<FrostLevel, string> = {
    none: c("good"),
    frost: c("frost"),
    freeze: c("freeze"),
    hard: c("hard"),
  };
  const wet: Record<Wet, string> = {
    "very-dry": c("no"),
    dry: c("dry"),
    good: c("good"),
    wet: c("wet"),
    saturated: c("caution"),
  };

  return (
    <div className="grid gap-4">
      <button onClick={() => setSheet(true)} className={s.place}>
        <MapPin aria-hidden /> {active.label}
        <ChevronDown aria-hidden />
      </button>
      {err && <Card className="text-sm text-muted">{err}</Card>}
      {loading && <Wait as="list" h={400} />}
      {view && farm && (
        <>
          <section className={s.bento} aria-label="Right now">
            {[
              {
                Icon: SprayCan,
                k: "Spray now",
                v:
                  view.sprayNow.rate === "good"
                    ? "Good"
                    : view.sprayNow.rate === "caution"
                      ? "Use care"
                      : "Hold off",
                sub: view.sprayNow.why[0] ?? "Wind, rain and air all fine",
                col: spray[view.sprayNow.rate],
              },
              {
                Icon: Tractor,
                k: "Fields today",
                v: WORK_LABEL[view.workToday.work],
                sub:
                  view.workToday.wet != null
                    ? `Topsoil ${WET_LABEL[wetness(view.workToday.wet)].toLowerCase()}`
                    : "No soil reading",
                col: work[view.workToday.work],
              },
              {
                Icon: Snowflake,
                k: "Coldest night",
                v: view.coldest ? `${view.coldest.low}°` : "None",
                sub: view.coldest
                  ? `${wd(view.coldest.date)} night · ${FROST_LABEL[view.coldest.level]}`
                  : "No forecast",
                col: view.coldest ? frost[view.coldest.level] : c("good"),
              },
              {
                Icon: Thermometer,
                k: "Soil at 2 in",
                v:
                  view.soilNow != null
                    ? `${Math.round(view.soilNow)}°`
                    : "None",
                sub:
                  view.soilAvg != null
                    ? `${Math.round(view.soilAvg)}° average, last day`
                    : "No soil reading",
                col:
                  view.soilNow != null && view.soilNow >= 50
                    ? c("warm")
                    : c("cold"),
              },
            ].map(({ Icon, k, v, sub, col }, i) => (
              <div
                key={k}
                className={s.tile}
                style={{ ["--c" as string]: col, ["--i" as string]: i }}
              >
                <span className={s.tileK}>
                  <Icon aria-hidden /> {k}
                </span>
                <b>{v}</b>
                <em>{sub}</em>
              </div>
            ))}
          </section>

          <section className={s.card}>
            <h3 className={s.h3}>
              <Sprout aria-hidden /> Growing degree days
            </h3>
            <div className={s.chips} role="radiogroup" aria-label="Crop">
              {CROPS.map((x) => (
                <button
                  key={x.id}
                  role="radio"
                  aria-checked={x.id === crop.id}
                  className={s.chip}
                  onClick={() => save({ crop: x.id, start: "" })}
                >
                  {x.name}
                </button>
              ))}
            </div>
            <label className={s.date}>
              Planted or season start
              <input
                type="date"
                value={start}
                max={farm.today}
                onChange={(e) => save({ crop: crop.id, start: e.target.value })}
              />
            </label>
            <div className={s.gddHead} style={{ ["--c" as string]: c("gdd") }}>
              <b>{Math.round(view.gddNow).toLocaleString()}</b>
              <span>
                GDD since {md(start)} · base {crop.base}°F
                {crop.cap < 95 ? `, cap ${crop.cap}°F` : ""}
                <br />+{Math.round(view.gddWeek)} in the next week
              </span>
            </div>
            {view.gdd.length > 1 && (
              <GddChart
                rows={view.gdd}
                today={farm.today}
                stages={crop.stages ?? []}
                c={c}
              />
            )}
            {view.nextStage && (
              <p className={s.caption}>
                <b>{view.nextStage.label}</b> in about{" "}
                {Math.round(view.nextStage.left).toLocaleString()} more GDD
                {view.nextStage.date
                  ? `, near ${md(view.nextStage.date)} at this week's pace`
                  : ""}
                .
              </p>
            )}
            {!view.nextStage && view.doneStage && (
              <p className={s.caption}>
                Season complete: <b>{view.doneStage.label}</b> was reached near{" "}
                {md(view.doneStage.date)}.
              </p>
            )}
            {!inGrid(active.lat, active.lon) && (
              <p className={s.caption}>
                Season records cover the lower 48 states; here the total counts
                only the last week and the forecast.
              </p>
            )}
            {view.gaps > 0 && (
              <p className={s.caption}>
                {view.gaps} days had no record and are left out.
              </p>
            )}
          </section>

          <section className={s.card}>
            <h3 className={s.h3}>
              <SprayCan aria-hidden /> Spray windows · next 3 days
            </h3>
            <div className={s.strip}>
              {view.sprayDays.map((d) => (
                <div key={d.date} className={s.stripRow}>
                  <span>{wd(d.date)}</span>
                  <div className={s.cells}>
                    {d.hours.map((h) => (
                      <button
                        key={h.i}
                        className={`${s.cell} ${pickHour === h.i ? s.cellOn : ""}`}
                        style={{
                          background: spray[h.rate],
                          gridColumn: +farm.hours[h.i].t.slice(11, 13) + 1,
                        }}
                        aria-label={`${hr(farm.hours[h.i].t)}: ${h.rate}`}
                        onClick={() =>
                          setPickHour(pickHour === h.i ? null : h.i)
                        }
                      />
                    ))}
                  </div>
                </div>
              ))}
              <div className={s.stripAxis}>
                <span />
                <div>
                  <i>12a</i>
                  <i>6a</i>
                  <i>12p</i>
                  <i>6p</i>
                </div>
              </div>
            </div>
            {pickHour != null && farm.hours[pickHour] && (
              <p className={s.why}>
                <b>
                  {wd(farm.hours[pickHour].t.slice(0, 10))}{" "}
                  {hr(farm.hours[pickHour].t)} ·{" "}
                  {Math.round(farm.hours[pickHour].wind)} mph,{" "}
                  {Math.round(farm.hours[pickHour].temp)}°F
                </b>
                {sprayHour(farm.hours, pickHour).why.join(". ") ||
                  "Good: steady light wind, no rain coming, no inversion."}
              </p>
            )}
            <ul className={s.windows}>
              {view.windows.length ? (
                view.windows.slice(0, 5).map((w) => (
                  <li key={w.from} style={{ ["--c" as string]: c("good") }}>
                    <b>
                      {wd(w.from.slice(0, 10))} {hr(w.from)} to {hr(w.to)}
                    </b>
                    <span>{w.n} hours</span>
                  </li>
                ))
              ) : (
                <li style={{ ["--c" as string]: c("no") }}>
                  <b>No good window in the next 3 days</b>
                </li>
              )}
            </ul>
            <p className={s.caption}>
              Good means wind 2 to 10 mph, gusts under 20, no rain for 3 hours
              and no inversion. Always follow the product label.
            </p>
          </section>

          <section className={s.card}>
            <h3 className={s.h3}>
              <Snowflake aria-hidden /> Frost and freeze
            </h3>
            <div className={s.nights}>
              {view.nights.map((n) => (
                <div
                  key={n.date}
                  className={s.night}
                  style={{ ["--c" as string]: frost[n.level] }}
                >
                  <span>{wd(n.date)}</span>
                  <b>{n.low}°</b>
                  <em>{n.level === "none" ? "Clear" : FROST_LABEL[n.level]}</em>
                </div>
              ))}
            </div>
            {view.coldest && (
              <p className={s.caption}>{FROST_ADVICE[view.coldest.level]}</p>
            )}
          </section>

          <section className={s.card}>
            <h3 className={s.h3}>
              <Thermometer aria-hidden /> Soil
            </h3>
            <div className={s.soil}>
              {view.depths.map((d) => (
                <div key={d.label} className={s.depth}>
                  <span>{d.label}</span>
                  <i
                    style={{
                      ["--w" as string]:
                        d.temp != null
                          ? Math.min(1, Math.max(0.04, (d.temp - 20) / 70))
                          : 0,
                      ["--c" as string]:
                        d.temp != null && d.temp >= 50 ? c("warm") : c("cold"),
                    }}
                  />
                  <b>{d.temp != null ? `${Math.round(d.temp)}°F` : "None"}</b>
                  <i
                    style={{
                      ["--w" as string]:
                        d.wet != null ? Math.min(1, d.wet / 0.5) : 0,
                      ["--c" as string]:
                        d.wet != null ? wet[wetness(d.wet)] : "transparent",
                    }}
                  />
                  <em>{d.wet != null ? WET_LABEL[wetness(d.wet)] : ""}</em>
                </div>
              ))}
            </div>
            <h4 className={s.h4}>Warm enough to plant</h4>
            <ul className={s.plant}>
              {PLANT_TEMPS.map(([name, t]) => {
                const ok = view.soilAvg != null && view.soilAvg >= t;
                return (
                  <li
                    key={name}
                    style={{ ["--c" as string]: ok ? c("good") : c("cold") }}
                  >
                    <i aria-hidden />
                    {name} <span>{t}°F</span>
                  </li>
                );
              })}
            </ul>
            <p className={s.caption}>
              Soil temperature at about 2 inches, averaged over the last day.
              Moisture is a model estimate for a loam soil.
            </p>
          </section>

          <section className={s.card}>
            <h3 className={s.h3}>
              <Tractor aria-hidden /> Field workability
            </h3>
            <div className={s.days}>
              {view.work.map((d) => (
                <div
                  key={d.date}
                  className={s.day}
                  style={{ ["--c" as string]: work[d.work] }}
                >
                  <span>{d.date === farm.today ? "Today" : wd(d.date)}</span>
                  <i aria-hidden />
                  <b>{WORK_LABEL[d.work]}</b>
                  {d.rain >= 0.05 && <em>{d.rain.toFixed(2)} in</em>}
                </div>
              ))}
            </div>
          </section>

          <section className={s.card}>
            <h3 className={s.h3}>
              <Droplets aria-hidden /> Water balance
            </h3>
            {(
              [
                ["Last 7 days", view.water.past],
                ["Next 7 days", view.water.ahead],
              ] as const
            ).map(([label, w]) => {
              const max = Math.max(w.rain, w.use, 0.5);
              return (
                <div key={label} className={s.bal}>
                  <span>{label}</span>
                  <div>
                    <i
                      style={{
                        ["--w" as string]: w.rain / max,
                        ["--c" as string]: c("rain"),
                      }}
                    />
                    <em>
                      <CloudRain aria-hidden /> {w.rain.toFixed(2)} in rain
                    </em>
                    <i
                      style={{
                        ["--w" as string]: w.use / max,
                        ["--c" as string]: c("use"),
                      }}
                    />
                    <em>{w.use.toFixed(2)} in used by plants</em>
                  </div>
                </div>
              );
            })}
            <p
              className={s.verdict}
              style={{
                ["--c" as string]: view.water.water ? c("dry") : c("good"),
              }}
            >
              {view.water.water
                ? "Plants used more water than fell and little rain is coming: water gardens and new plantings."
                : "Rain is keeping up with what plants use."}
            </p>
          </section>

          <p className={s.note}>
            <Info aria-hidden /> From the Open-Meteo forecast and the Regional
            Climate Centers. A guide, not agronomic advice; follow product
            labels and your extension service.
          </p>
        </>
      )}
      {sheetEl}
    </div>
  );
}

/** Everything the page shows, from the forecast and the season's records. */
function build(
  f: Farm,
  hist: { date: string; max: number; min: number }[],
  crop: (typeof CROPS)[number],
  start: string,
) {
  // Records first, then the forecast's own days (past week and ahead) for anything they miss.
  const byDate = new Map<string, { date: string; max: number; min: number }>();
  for (const d of hist) byDate.set(d.date, d);
  for (const d of f.days)
    if (!byDate.has(d.date) || d.date >= f.today) byDate.set(d.date, d);
  const all = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const gdd = gddSeason(all, crop, start);
  const done = gdd.filter((r) => r.date < f.today);
  const gddNow = done.at(-1)?.total ?? 0;
  const ahead = gdd.filter((r) => r.date >= f.today);
  const gddWeek = ahead.slice(0, 7).reduce((a, r) => a + r.add, 0);
  const days = Math.round((Date.parse(f.today) - Date.parse(start)) / 864e5);
  const gaps = Math.max(0, days - done.length);
  const st = (crop.stages ?? []).find(([g]) => g > gddNow);
  let nextStage: { label: string; left: number; date: string | null } | null =
    null;
  if (st) {
    const hit = ahead.find((r) => r.total >= st[0]);
    const pace = gddWeek / 7;
    const last = ahead.at(-1);
    const date =
      hit?.date ??
      (pace >= 3 && last
        ? new Date(
            Date.parse(`${last.date}T12:00:00Z`) +
              Math.ceil((st[0] - last.total) / pace) * 864e5,
          )
            .toISOString()
            .slice(0, 10)
        : null);
    nextStage = {
      label: st[1],
      left: st[0] - gddNow,
      date:
        date && date < `${+f.today.slice(0, 4) + 1}${f.today.slice(4)}`
          ? date
          : null,
    };
  }
  const lastSt = crop.stages?.at(-1);
  const doneAt = lastSt ? gdd.find((r) => r.total >= lastSt[0]) : undefined;
  const doneStage =
    lastSt && doneAt && doneAt.date < f.today
      ? { label: lastSt[1], date: doneAt.date }
      : null;
  const nights = frostNights(f);
  const coldest = nights.length
    ? nights.reduce((a, b) => (b.low < a.low ? b : a))
    : null;
  const h = f.hours[f.nowIdx];
  const lastDay = f.hours
    .slice(Math.max(0, f.nowIdx - 23), f.nowIdx + 1)
    .map((x) => x.soil6)
    .filter((x): x is number => x != null);
  const sprayDays = [
    ...new Set(
      f.hours.slice(f.nowIdx, f.nowIdx + 72).map((x) => x.t.slice(0, 10)),
    ),
  ].map((date) => ({
    date,
    hours: f.hours
      .map((x, i) => ({ x, i }))
      .filter(
        ({ x, i }) =>
          i >= f.nowIdx && i < f.nowIdx + 72 && x.t.startsWith(date),
      )
      .map(({ i }) => ({ i, rate: sprayHour(f.hours, i).rate })),
  }));
  const work = workDays(f).filter((d) => d.date >= f.today);
  return {
    gdd,
    doneStage,
    gddNow,
    gddWeek,
    gaps,
    nextStage,
    nights,
    coldest,
    sprayNow: sprayHour(f.hours, f.nowIdx),
    windows: sprayWindows(f),
    sprayDays,
    workToday: work[0] ?? {
      work: "workable" as Work,
      wet: null,
      rain: 0,
      date: f.today,
    },
    work,
    soilNow: h?.soil6 ?? null,
    soilAvg: lastDay.length
      ? lastDay.reduce((a, b) => a + b, 0) / lastDay.length
      : null,
    depths: [
      { label: "Surface", temp: h?.soil0 ?? null, wet: h?.m1 ?? null },
      { label: "2 in", temp: h?.soil6 ?? null, wet: h?.m3 ?? null },
      { label: "7 in", temp: h?.soil18 ?? null, wet: h?.m27 ?? null },
      { label: "21 in", temp: h?.soil54 ?? null, wet: h?.m81 ?? null },
    ],
    water: waterBalance(f),
  };
}
