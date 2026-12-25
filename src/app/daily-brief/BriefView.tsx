"use client";

import dynamic from "next/dynamic";
import { Wait } from "@/components/ui/Wait";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CloudRain,
  Leaf,
  MapPin,
  Mountain,
  Orbit,
  Snowflake,
  Thermometer,
  ThermometerSnowflake,
  CloudFog,
  CloudLightning,
  Sun,
  TrendingDown,
  Moon,
  Sunrise,
  Sunset,
  Wind,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { LocationSheet } from "@/features/location/LazyLocationSheet";
import { useDesign } from "@/features/designs/Designs";
import { usePlaces } from "@/features/location/usePlaces";
import { useUnits } from "@/features/units/store";
import { convertText, fmtTemp, fmtWind } from "@/lib/units";
import { useWeather } from "@/features/weather/useWeather";
import { WxIcon } from "@/features/weather/WxIcon";
import { Gauge } from "@/features/dashboard/widgets/Gauge";
import { SpcOrGauge } from "@/components/fx/SpcOrGauge";
import { crossings, useLines } from "@/features/fx/lines";
import Link from "@/components/IntentLink";
import { Scene } from "@/features/dashboard/widgets/Scene";
import { timeIn, type Brief } from "@/lib/brief/compose";
import { dayParts24, type PartName } from "@/lib/brief/parts";
import { moonPhase, sunTimes } from "@/lib/weather/astro";
import { catColors } from "@/lib/colors/spc";
import { useOwnColors } from "@/lib/colors/useOwnColors";
import { SPC_NAMES } from "@/lib/weather/conditions-math";
import { aqiBand, windMph } from "@/lib/air/scales";
import { forYou, type ForYouKind } from "@/features/forecast/forYou";
import s from "./BriefView.module.css";

// The two living pieces (upgrade 10.3) bring their own drawing code, so they come on their own.
const StormDial = dynamic(
  () => import("@/features/living/dial/StormDial").then((m) => m.StormDial),
  { ssr: false, loading: () => <Wait as="plate" h={440} /> },
);
const RidgeWeek = dynamic(
  () => import("@/features/living/ridge/RidgeWeek").then((m) => m.RidgeWeek),
  { ssr: false, loading: () => <Wait as="chart" h={330} /> },
);

const FOR_ICON: Record<ForYouKind, typeof Sun> = {
  alert: AlertTriangle,
  severe: CloudLightning,
  storms: Zap,
  snow: Snowflake,
  ice: ThermometerSnowflake,
  rain: CloudRain,
  freeze: ThermometerSnowflake,
  cold: Thermometer,
  heat: Thermometer,
  wind: Wind,
  air: Leaf,
  swing: TrendingDown,
  fog: CloudFog,
  nice: Sun,
};

const SKY: Record<PartName, string> = {
  Morning: "linear-gradient(160deg, #ff9a5a33, #ffd16620 45%, transparent)",
  Afternoon: "linear-gradient(160deg, #4dabf733, #74c0fc1f 45%, transparent)",
  Evening: "linear-gradient(160deg, #b04bdb33, #ff6b6b1f 45%, transparent)",
  Overnight: "linear-gradient(160deg, #4c6ef533, #1c2a5a33 45%, transparent)",
};
const SPC_LEVELS = ["TSTM", "MRGL", "SLGT", "ENH", "MDT", "HIGH"];

/** Today's brief for the active place, laid out as a morning front page. */
export function BriefView({
  onTimeZone,
}: {
  onTimeZone?: (tz: string) => void;
}) {
  const own = useOwnColors();
  const { active } = usePlaces();
  const u = useUnits();
  const lines = useLines();
  const dial = useDesign("storm-dial") !== "off";
  const ridge = useDesign("ridge-week") !== "off";
  const [sheet, setSheet] = useState(false);
  const [res, setRes] = useState<{
    key: string;
    brief?: Brief;
    error?: string;
  } | null>(null);
  const key = active?.id ?? "";
  const { data: w } = useWeather(active);

  useEffect(() => {
    if (!active) return;
    const ctl = new AbortController();
    fetch(`/api/brief?lat=${active.lat}&lon=${active.lon}`, {
      signal: ctl.signal,
    })
      .then(async (r) => {
        const b = await r.json();
        if (!r.ok) throw new Error(b.error ?? "The brief is unavailable");
        setRes({ key, brief: b });
        onTimeZone?.(b.timeZone);
      })
      .catch(
        (e: Error) =>
          e.name !== "AbortError" && setRes({ key, error: e.message }),
      );
    return () => ctl.abort();
  }, [active, key, onTimeZone]);

  const sheetEl = (
    <LocationSheet open={sheet} onClose={() => setSheet(false)} />
  );
  if (!active) {
    return (
      <Card className="grid gap-3">
        <p className="text-sm text-muted">Set a place to see its brief.</p>
        <Button variant="primary" onClick={() => setSheet(true)}>
          <MapPin className="size-4" aria-hidden /> Set location
        </Button>
        {sheetEl}
      </Card>
    );
  }
  const cur = res?.key === key ? res : null;
  const b = cur?.brief;
  const tz = b?.timeZone ?? w?.place.timeZone ?? "America/New_York";
  const parts = w ? dayParts24(w.hourly, tz) : [];
  const hours = w?.hourly.slice(0, 24) ?? [];
  const now = new Date();
  const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(
    now,
  );
  const sun = sunTimes(
    active.lat,
    active.lon,
    new Date(`${localDate}T12:00:00Z`),
  );
  const moon = moonPhase(now);
  const gust = Math.max(0, ...hours.map((h) => windMph(h.wind)));
  const cross = crossings(
    hours.map((h) => ({
      start: h.start,
      temp: h.temp,
      windMph: windMph(h.wind),
    })),
    lines,
  );
  const long = now.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: tz,
  });
  const picks =
    b && w
      ? forYou(b, w.hourly, (a, z) => `${timeIn(a, tz)} to ${timeIn(z, tz)}`)
      : [];
  const diff =
    b?.today?.high != null && b.tomorrow?.high != null
      ? b.tomorrow.high - b.today.high
      : null;

  return (
    <div className="grid gap-4">
      <button onClick={() => setSheet(true)} className={s.place}>
        <MapPin aria-hidden /> {active.label}
        <span>{long}</span>
      </button>

      {cur?.error && <Card className="text-sm text-muted">{cur.error}</Card>}
      {!cur && <Wait as="text" h={300} label="Loading your brief" />}

      {b && (
        <>
          {picks.length > 0 && (
            <section className={s.forYou} aria-label="For you today">
              <p className={s.kicker}>For you today</p>
              <ol>
                {picks.map((p, i) => {
                  const Icon = FOR_ICON[p.kind];
                  return (
                    <li
                      key={p.kind}
                      data-kind={p.kind}
                      data-top={i === 0 || undefined}
                      style={{ ["--d" as string]: i }}
                    >
                      <span className={s.fyIcon}>
                        <Icon aria-hidden />
                      </span>
                      <div>
                        <p className={s.fyTitle}>
                          {p.title}
                          {(p.at || p.window) && (
                            <time className={s.fyTime}>
                              {p.window && p.at
                                ? p.window === "until"
                                  ? `until ${timeIn(p.at, tz)}`
                                  : p.window
                                : p.at
                                  ? timeIn(p.at, tz)
                                  : p.window}
                            </time>
                          )}
                        </p>
                        <p className={s.fyWhy}>{convertText(p.why, u)}</p>
                        <p className={s.fyTodo}>{p.todo}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}
          {b.alerts.length > 0 && (
            <section className={s.alerts} role="alert">
              {b.alerts.map((a) => (
                <p key={a.event + a.ends}>
                  <AlertTriangle aria-hidden />
                  <span>
                    <b>{a.event}</b>
                    {a.ends && <em> until {timeIn(a.ends, b.timeZone)}</em>}
                  </span>
                </p>
              ))}
            </section>
          )}

          {b.today && (
            <section className={s.front}>
              <Scene short={b.today.short} isDay />
              <p className={s.kicker}>
                <Sunrise aria-hidden /> {b.today.name}
              </p>
              <h2 className={s.headline}>{b.today.short}</h2>
              <p className={s.hilo}>
                <span>
                  <ArrowUp aria-hidden />
                  {fmtTemp(b.today.high, u)}
                </span>
                <span>
                  <ArrowDown aria-hidden />
                  {fmtTemp(b.today.low, u)}
                </span>
              </p>
              <p className={s.detail}>{convertText(b.today.detail, u)}</p>
            </section>
          )}

          {dial && w && (
            <section className={s.card}>
              <h3 className={s.h3}>
                <Orbit aria-hidden /> Turn through your day
              </h3>
              <StormDial
                hours={w.week ?? w.hourly}
                lat={active.lat}
                lon={active.lon}
                tz={tz}
              />
            </section>
          )}

          {parts.length > 0 && (
            <section className={s.parts} aria-label="Your day">
              {parts.map((p, i) => (
                <article
                  key={p.name}
                  style={{ background: SKY[p.name], ["--d" as string]: i }}
                >
                  <p className={s.pName}>{p.name}</p>
                  <WxIcon
                    short={p.short}
                    isDay={p.isDay}
                    className={s.pIcon}
                    ink={s.pInk}
                  />
                  <p className={s.pTemp}>
                    {fmtTemp(p.hi, u)}
                    <small> / {fmtTemp(p.lo, u)}</small>
                  </p>
                  <p className={s.pShort}>{p.short}</p>
                  <p className={s.pPop}>
                    <CloudRain aria-hidden /> {p.pop}%
                  </p>
                </article>
              ))}
            </section>
          )}

          <section className={s.card}>
            <h3 className={s.h3}>
              <CloudRain aria-hidden /> Rain, next 24 hours
            </h3>
            <p className={s.lead}>
              {b.rain.startsAt
                ? `Rain likely from about ${timeIn(b.rain.startsAt, b.timeZone)}, up to ${b.rain.peakPop}%.`
                : b.rain.peakPop
                  ? `Mostly dry. Chances stay low (up to ${b.rain.peakPop}%).`
                  : "Dry. No rain expected."}
            </p>
            <div className={s.rain} aria-hidden>
              {hours.map((h, i) => (
                <i
                  key={h.start}
                  style={{
                    transform: `scaleY(${Math.max(0.04, (h.pop ?? 0) / 100)})`,
                    animationDelay: `${i * 25}ms`,
                    opacity: (h.pop ?? 0) >= 40 ? 1 : 0.55,
                  }}
                />
              ))}
            </div>
            {hours.length > 0 && (
              <div className={s.rainAxis}>
                <span>Now</span>
                <span>{timeIn(hours[12].start, tz)}</span>
                <span>{timeIn(hours[hours.length - 1].start, tz)}</span>
              </div>
            )}
          </section>

          {(lines.tempF !== null || lines.windKt !== null) && (
            <section className={s.card}>
              <h3 className={s.h3}>
                <AlertTriangle aria-hidden /> Your lines
              </h3>
              {lines.tempF !== null && (
                <p>
                  {cross.temp
                    ? `Temperature reaches your ${fmtTemp(lines.tempF, u)} line around ${timeIn(cross.temp.start, tz)} (${fmtTemp(cross.temp.value, u)}).`
                    : `Stays under your ${fmtTemp(lines.tempF, u)} line for the next 24 hours.`}
                </p>
              )}
              {lines.windKt !== null && (
                <p>
                  {cross.wind
                    ? `Wind reaches your ${lines.windKt} knot line around ${timeIn(cross.wind.start, tz)} (${Math.round(cross.wind.value)} knots).`
                    : `Wind stays under your ${lines.windKt} knot line for the next 24 hours.`}
                </p>
              )}
              <Link
                href="/settings"
                className="text-[13px] font-bold text-accent"
              >
                Change your lines
              </Link>
            </section>
          )}

          <div className={s.duo}>
            <section className={s.card}>
              <h3 className={s.h3}>
                <Zap aria-hidden /> Severe risk
              </h3>
              <SpcOrGauge
                risk={b.spc ?? null}
                gauge={
                  <Gauge
                    value={b.spc ? SPC_LEVELS.indexOf(b.spc) + 1 : 0}
                    min={0}
                    max={6}
                    stops={["#3a3f55", ...catColors(own)]}
                    center={<p className={s.gValue}>{b.spc ?? "None"}</p>}
                    caption={
                      b.spc ? SPC_NAMES[b.spc] : "No risk from SPC today"
                    }
                  />
                }
              />
            </section>
            <section className={s.card}>
              <h3 className={s.h3}>
                <Leaf aria-hidden /> Air quality
              </h3>
              {b.aqi != null ? (
                <Gauge
                  value={b.aqi}
                  min={0}
                  max={300}
                  stops={[
                    "#00e400",
                    "#ffff00",
                    "#ff7e00",
                    "#ff0000",
                    "#8f3f97",
                    "#7e0023",
                  ]}
                  center={
                    <p
                      className={s.gValue}
                      style={{ color: aqiBand(b.aqi).color }}
                    >
                      {b.aqi}
                    </p>
                  }
                  caption={aqiBand(b.aqi).label}
                />
              ) : (
                <p className="text-sm text-muted">No reading here.</p>
              )}
            </section>
          </div>

          <section className={s.chips}>
            <div>
              <Sunrise aria-hidden />
              <b>{sun.rise ? timeIn(sun.rise.toISOString(), tz) : "–"}</b>
              <span>Sunrise</span>
            </div>
            <div>
              <Sunset aria-hidden />
              <b>{sun.set ? timeIn(sun.set.toISOString(), tz) : "–"}</b>
              <span>Sunset</span>
            </div>
            <div>
              <Wind aria-hidden />
              <b>{fmtWind(gust, u)}</b>
              <span>Top wind</span>
            </div>
            <div>
              <Moon aria-hidden />
              <b>{Math.round(moon.illumination * 100)}%</b>
              <span>{moon.name}</span>
            </div>
          </section>

          {b.tomorrow && (
            <section className={s.tomorrow}>
              <WxIcon
                short={b.tomorrow.short}
                isDay
                className={s.tIcon}
                ink={s.tInk}
              />
              <div>
                <p className={s.kicker}>Tomorrow</p>
                <p className={s.tShort}>{b.tomorrow.short}</p>
                <p className={s.tTemps}>
                  <b>{fmtTemp(b.tomorrow.high, u)}</b> /{" "}
                  {fmtTemp(b.tomorrow.low, u)}
                  {diff != null && diff !== 0 && (
                    <em className={diff > 0 ? s.warm : s.cool}>
                      {Math.abs(
                        u === "metric" ? Math.round((diff * 5) / 9) : diff,
                      )}
                      ° {diff > 0 ? "warmer" : "cooler"}
                    </em>
                  )}
                </p>
              </div>
            </section>
          )}

          {ridge && w?.week && w.week.length > 72 && (
            <section className={s.card}>
              <h3 className={s.h3}>
                <Mountain aria-hidden /> Your week as a mountain range
              </h3>
              <RidgeWeek hours={w.week} tz={tz} />
            </section>
          )}
        </>
      )}
      {sheetEl}
    </div>
  );
}
