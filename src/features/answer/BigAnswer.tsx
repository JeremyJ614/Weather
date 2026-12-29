"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/IntentLink";
import { Button } from "@/components/ui/Button";
import { Wait } from "@/components/ui/Wait";
import { DownCard } from "@/features/down/DownCard";
import { LocationSheet } from "@/features/location/LazyLocationSheet";
import { usePlaces } from "@/features/location/usePlaces";
import { skyMoment } from "@/features/sky/moment";
import { useUnits } from "@/features/units/store";
import { kindFor } from "@/features/weather/kinds";
import { useWeather } from "@/features/weather/useWeather";
import { WxIcon } from "@/features/weather/WxIcon";
import type { Brief } from "@/lib/brief/compose";
import { pointAlerts, pointUrl } from "@/lib/nws/point";
import { convertText, temp } from "@/lib/units";
import {
  answers,
  briefOf,
  clockIn,
  countdown,
  moodOf,
  skyWord,
} from "./answer";
import { Giant } from "./Giant";
import s from "./Answer.module.css";

type More = Pick<Brief, "alerts" | "spc" | "aqi"> & { key: string };

/** The top of the home page as one giant living answer: what matters today. */
export default function BigAnswer({
  preview,
  words,
}: {
  preview: boolean;
  words: number;
}) {
  const { active } = usePlaces();
  const u = useUnits();
  const [sheet, setSheet] = useState(false);
  const [retry, setRetry] = useState(0);
  const { data: w, error } = useWeather(active, retry);
  const [more, setMore] = useState<More | null>(null);
  const [pick, setPick] = useState(0);
  const [turned, setTurned] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const back = useRef(0);

  // The sky reaches down behind the whole answer.
  useEffect(() => {
    const r = document.documentElement.style;
    r.setProperty("--sky-h", "min(100svh, 860px)");
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      r.removeProperty("--sky-h");
      clearInterval(t);
      clearTimeout(back.current);
      skyMoment.set(null);
    };
  }, []);

  // The phone asks NWS itself. Our server is asked only when storms or bad air are in the forecast,
  // for the severe outlook and the air quality that decide how much they matter.
  useEffect(() => {
    if (!active || !w) return;
    const ctl = new AbortController();
    const { lat, lon } = active;
    const get = <T,>(url: string) =>
      fetch(url, { signal: ctl.signal }).then((r) =>
        r.ok ? (r.json() as Promise<T>) : Promise.reject(new Error("down")),
      );
    const ask = w.hourly
      .slice(0, 24)
      .some((h) => /thunder|t-storm|smoke|haze|dust/i.test(h.short));
    void Promise.all([
      get<{ features: Parameters<typeof pointAlerts>[0] }>(pointUrl(lat, lon))
        .then((d) => pointAlerts(d.features, lat, lon))
        .catch(() => []),
      ask
        ? get<Brief>(`/api/brief?lat=${lat}&lon=${lon}`).catch(() => null)
        : null,
    ]).then(([a, b]) => {
      if (ctl.signal.aborted) return;
      setMore({
        key: active.id,
        spc: b?.spc ?? null,
        aqi: b?.aqi ?? null,
        alerts: a.map((x) => ({
          event: x.event,
          headline: x.headline,
          ends: x.expires,
        })),
      });
    });
    return () => ctl.abort();
  }, [active, w]);

  const extra = more && more.key === active?.id ? more : null;
  const list = useMemo(
    () => (w && extra ? answers(briefOf(w, now, extra), w.hourly, now, u) : []),
    [w, extra, now, u],
  );

  if (!active)
    return (
      <section className={s.hero}>
        <Giant lines={["YOUR SKY", "ANSWERED"]} mood="clear" max={words} />
        <p className={s.why}>
          Set your place, and the one thing that matters there today shows up
          right here.
        </p>
        <Button variant="primary" onClick={() => setSheet(true)}>
          Set my place
        </Button>
        <LocationSheet open={sheet} onClose={() => setSheet(false)} />
        {preview && <Preview />}
      </section>
    );
  if (error)
    return (
      <DownCard
        who="The National Weather Service"
        note="Your answer for today comes from its forecast."
        retry={() => setRetry((n) => n + 1)}
      />
    );
  const a = list[Math.min(pick, list.length - 1)];
  if (!w || !a)
    return (
      <div className={s.hero}>
        <Wait as="hero" h={300} label="Reading your sky" />
      </div>
    );

  const c = clockIn(w.place.timeZone);
  const hours = w.hourly
    .filter((h) => Date.parse(h.start) + 3_600_000 > now)
    .slice(0, 24);
  const h = turned === null ? null : hours[turned];
  const kind = h && kindFor(h.short, h.isDay);
  const lo = Math.min(...hours.map((x) => x.temp));
  const hi = Math.max(...hours.map((x) => x.temp));
  const turn = (i: number | null, quick = true) => {
    setTurned(i);
    skyMoment.set(
      i === null ? null : Math.max(now, Date.parse(hours[i].start) + 1_800_000),
      quick,
    );
  };
  const letGo = () => {
    clearTimeout(back.current);
    back.current = window.setTimeout(() => turn(null, false), 2600);
  };
  const count = countdown(a, now);
  const first = hours[0];
  // The hours the answer is about, unless that is all of them.
  const within = (at: number) =>
    a.from !== null &&
    at + 3_600_000 > a.from &&
    at < (a.to ?? a.from + 3_600_000);
  const all = hours.every((x) => within(Date.parse(x.start)));
  const inside = (at: number) => !all && within(at);
  const marks = [hi, lo].map((t) => hours.findIndex((x) => x.temp === t));

  return (
    <section className={s.hero} aria-label="What matters today">
      <p className={s.now}>
        <WxIcon
          short={first.short}
          isDay={first.isDay}
          className="size-5"
          ink="size-9"
        />
        <span>
          <b>{w.place.label}</b> {temp(first.temp, u)}° now
        </span>
      </p>
      <Giant
        lines={
          h && kind
            ? [
                `${temp(h.temp, u)}°`,
                `${c.hour(Date.parse(h.start))} ${skyWord(kind)}`.toUpperCase(),
              ]
            : a.lines
        }
        mood={kind ? moodOf(kind) : a.mood}
        max={words}
      />
      <div className={s.told} aria-live={h ? "off" : "polite"}>
        <p className={s.why}>
          {h
            ? `${h.short}. Wind ${convertText(h.wind, u)}${h.pop ? `, ${h.pop}% chance of rain or snow` : ""}.`
            : `${convertText(a.why, u)} ${a.todo}`}
        </p>
        {!h && (count || a.alert) && (
          <p className={s.count}>
            {count}
            {a.alert && <Link href="/warnings-reports">Read the alert</Link>}
          </p>
        )}
      </div>

      <div className={s.day}>
        <div className={s.ends} aria-hidden>
          {marks.map((i, n) =>
            n && hi === lo ? null : (
              <span
                key={n}
                style={{
                  left: `clamp(14px, ${((i + 0.5) / hours.length) * 100}%, 100% - 14px)`,
                }}
              >
                {temp(hours[i].temp, u)}°
              </span>
            ),
          )}
        </div>
        <div className={s.bars} aria-hidden>
          {hours.map((x, i) => {
            const at = Date.parse(x.start);
            const lit = turned === null ? inside(at) : i === turned;
            return (
              <i
                key={x.start}
                data-lit={lit || undefined}
                style={{
                  transform: `scaleY(${0.16 + (0.84 * (x.temp - lo)) / Math.max(1, hi - lo)})`,
                }}
              />
            );
          })}
        </div>
        <div className={s.hours} aria-hidden>
          {hours.map((x, i) =>
            i % 6 === 0 ? (
              <span key={x.start}>
                {i ? c.hour(Date.parse(x.start)) : "Now"}
              </span>
            ) : null,
          )}
        </div>
        <input
          type="range"
          min={0}
          max={hours.length - 1}
          value={turned ?? 0}
          aria-label="Look ahead, hour by hour"
          aria-valuetext={
            h
              ? `${c.hour(Date.parse(h.start))}, ${temp(h.temp, u)} degrees, ${h.short}`
              : "Now"
          }
          onPointerDown={() => clearTimeout(back.current)}
          onChange={(e) => {
            clearTimeout(back.current);
            turn(Number(e.target.value));
          }}
          onPointerUp={letGo}
          onPointerCancel={letGo}
          onKeyUp={letGo}
          onBlur={letGo}
        />
      </div>

      {list.length > 1 && (
        <ul className={s.next}>
          {list.map((x, i) =>
            i === pick ? null : (
              <li key={x.id}>
                <button type="button" onClick={() => setPick(i)}>
                  <WxIcon
                    short={x.short}
                    isDay
                    className="size-5"
                    ink="size-10"
                  />
                  <b>{x.lines.join(" ")}</b>
                </button>
              </li>
            ),
          )}
        </ul>
      )}
      {preview && <Preview />}
    </section>
  );
}

const Preview = () => (
  <p className={s.preview}>
    An example only you can see.{" "}
    <Link href="/admin/designs">Turn it on for everyone</Link>
  </p>
);
