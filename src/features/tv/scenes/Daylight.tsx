"use client";

import { useEffect, useMemo, useState } from "react";
import { seasonEvents, sunTimes } from "@/lib/sky/astro";
import { tvc } from "@/lib/tv/colors";
import { useColors, useScene } from "../core";
import SunRoad from "./looks/SunRoad";
import { useZone } from "./looks/Stage";
import { useDone, usePlace } from "./PlaceKit";
import { localDate, zonedMidnight } from "./video/clip";
import b from "./Boards.module.css";
import d from "./Daylight.module.css";

const len = (ms: number) =>
  `${Math.floor(ms / 3600_000)}h ${Math.round((ms % 3600_000) / 60_000)}m`;
const frac = (x: Date | null, day0: number) =>
  x ? (x.getTime() - day0) / 864e5 : null;

/**
 * Daylight Tracker as a broadcast card: today's daylight on a 24-hour ring with the twilight
 * bands, how much it changed since yesterday, the next solstice or equinox, and the year's curve.
 */
export default function Daylight() {
  return useScene().opt.look === "road" ? <SunRoad /> : <Dial />;
}

function Dial() {
  const colors = useColors();
  const place = usePlace();
  // The place's own clock, not this device's.
  const tz = useZone(place);
  const t = (x: Date | null) =>
    x
      ? x.toLocaleTimeString("en-US", {
          hour: "numeric",
          minute: "2-digit",
          timeZone: tz ?? undefined,
        })
      : "–";
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const i = setInterval(tick, 30_000);
    return () => clearInterval(i);
  }, []);

  const info = useMemo(() => {
    const day0 =
      now && tz ? zonedMidnight(localDate(now.getTime(), tz), tz) : null;
    if (!now || day0 == null) return null;
    const today = sunTimes(
      new Date(day0 + 12 * 3600_000),
      place.lat,
      place.lon,
    );
    const yest = sunTimes(new Date(day0 - 12 * 3600_000), place.lat, place.lon);
    const L = (s: ReturnType<typeof sunTimes>) =>
      s.sunrise && s.sunset
        ? s.sunset.getTime() - s.sunrise.getTime()
        : s.alwaysUp
          ? 864e5
          : 0;
    const year = Array.from({ length: 73 }, (_, i) => {
      const dt = new Date(now.getFullYear(), 0, 1 + i * 5, 12);
      return L(sunTimes(dt, place.lat, place.lon)) / 864e5;
    });
    const next = [
      ...seasonEvents(now.getFullYear()),
      ...seasonEvents(now.getFullYear() + 1),
    ].find((e) => e.at.getTime() > now.getTime());
    return { day0, today, len: L(today), diff: L(today) - L(yest), year, next };
  }, [now, tz, place.lat, place.lon]);
  useDone(!!info);

  if (!info || !now) return null;
  const { today, day0 } = info;
  const arc = (a: number | null, z: number | null, r: number) => {
    if (a == null || z == null) return "";
    const p = (f: number) => {
      const ang = f * Math.PI * 2 - Math.PI / 2;
      return [100 + r * Math.cos(ang), 100 + r * Math.sin(ang)];
    };
    const [x0, y0] = p(a);
    const [x1, y1] = p(z);
    return `M${x0} ${y0} A${r} ${r} 0 ${z - a > 0.5 ? 1 : 0} 1 ${x1} ${y1}`;
  };
  const nowF = (now.getTime() - day0) / 864e5;
  const ang = nowF * 360;
  const doy = Math.floor(
    (now.getTime() - new Date(now.getFullYear(), 0, 1).getTime()) / 864e5,
  );
  const lo = Math.min(...info.year);
  const hi = Math.max(...info.year);
  const pts = info.year
    .map(
      (v, i) =>
        `${(i / (info.year.length - 1)) * 300},${76 - ((v - lo) / (hi - lo || 1)) * 68}`,
    )
    .join(" ");
  const days = info.next
    ? Math.ceil((info.next.at.getTime() - now.getTime()) / 864e5)
    : null;
  const up = info.diff >= 0;
  return (
    <div className={b.board}>
      <div className={d.wrap}>
        <div className={d.dial}>
          <svg
            viewBox="0 0 200 200"
            aria-label={`Daylight today: ${len(info.len)}`}
          >
            <circle cx="100" cy="100" r="84" className={d.night} />
            <path
              d={arc(
                frac(today.astronomicalDawn, day0),
                frac(today.astronomicalDusk, day0),
                84,
              )}
              className={d.astro}
            />
            <path
              d={arc(
                frac(today.nauticalDawn, day0),
                frac(today.nauticalDusk, day0),
                84,
              )}
              className={d.naut}
            />
            <path
              d={arc(
                frac(today.civilDawn, day0),
                frac(today.civilDusk, day0),
                84,
              )}
              className={d.civil}
            />
            <path
              d={arc(frac(today.sunrise, day0), frac(today.sunset, day0), 84)}
              className={d.day}
            />
            {Array.from({ length: 24 }, (_, h) => {
              const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
              return (
                <line
                  key={h}
                  x1={100 + 70 * Math.cos(a)}
                  y1={100 + 70 * Math.sin(a)}
                  x2={100 + (h % 6 ? 73 : 66) * Math.cos(a)}
                  y2={100 + (h % 6 ? 73 : 66) * Math.sin(a)}
                  className={d.tick}
                />
              );
            })}
            <g
              style={{
                transform: `rotate(${ang}deg)`,
                transformOrigin: "100px 100px",
              }}
            >
              <line x1="100" y1="100" x2="100" y2="20" className={d.hand} />
              <circle cx="100" cy="16" r="5" className={d.sun} />
            </g>
          </svg>
          <div className={d.center}>
            <small>Daylight today</small>
            <b>{len(info.len)}</b>
            <span data-up={up ? "" : undefined}>
              {up ? "+" : "−"}
              {Math.round(Math.abs(info.diff) / 6000) / 10} min vs yesterday
            </span>
          </div>
        </div>
        <div className={d.side}>
          <div className={b.tiles}>
            {(
              [
                ["Sunrise", today.sunrise, tvc(colors, "tv:sun:rise")],
                ["Sunset", today.sunset, tvc(colors, "tv:sun:set")],
                ["Solar noon", today.solarNoon, tvc(colors, "tv:sun:noon")],
                ["First light", today.civilDawn, tvc(colors, "tv:sun:dawn")],
                ["Last light", today.civilDusk, tvc(colors, "tv:sun:dusk")],
                [
                  "Dark sky",
                  today.astronomicalDusk,
                  tvc(colors, "tv:sun:dark"),
                ],
              ] as const
            ).map(([label, v, c], i) => (
              <div
                key={label}
                className={b.tile}
                style={{
                  ["--c" as string]: c,
                  animationDelay: `${0.15 + i * 0.07}s`,
                }}
              >
                <small>{label}</small>
                <b>{t(v)}</b>
              </div>
            ))}
          </div>
          <div className={b.panel}>
            <div className={b.head}>The year in daylight · {place.label}</div>
            <svg viewBox="0 0 300 84" className={d.curve} aria-hidden>
              <polyline points={pts} className={d.line} />
              <line
                x1={(doy / 365) * 300}
                x2={(doy / 365) * 300}
                y1="0"
                y2="84"
                className={d.today}
              />
            </svg>
            {info.next && (
              <p className={d.next}>
                {info.next.name} in {days} {days === 1 ? "day" : "days"} ·{" "}
                {info.next.at.toLocaleDateString([], {
                  month: "short",
                  day: "numeric",
                })}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
