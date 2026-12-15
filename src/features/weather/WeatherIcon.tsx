import { createElement, type ReactNode } from "react";
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
  Wind,
  type LucideIcon,
} from "lucide-react";
import s from "./WeatherIcon.module.css";

/** Picks a plain line icon from NWS wording (kept for places that want a still glyph). */
export function iconFor(short: string, isDay: boolean): LucideIcon {
  const t = short.toLowerCase();
  if (t.includes("thunder")) return CloudLightning;
  if (/snow|sleet|flurr|ice|freezing/.test(t)) return CloudSnow;
  if (/rain|shower|drizzle/.test(t)) return CloudRain;
  if (/fog|haze|smoke|dust/.test(t)) return CloudFog;
  if (t.includes("wind") || t.includes("breezy")) return Wind;
  if (/partly|mostly sunny|mostly clear/.test(t))
    return isDay ? CloudSun : CloudMoon;
  if (t.includes("cloud") || t.includes("overcast")) return Cloud;
  return isDay ? Sun : Moon;
}

export const KINDS = [
  "clear-day",
  "clear-night",
  "mostly-sunny",
  "mostly-clear",
  "partly-day",
  "partly-night",
  "mostly-cloudy-day",
  "mostly-cloudy-night",
  "cloudy",
  "fog",
  "haze",
  "smoke",
  "dust",
  "wind",
  "drizzle",
  "chance-rain-day",
  "chance-rain-night",
  "rain",
  "heavy-rain",
  "tstorm",
  "tstorm-day",
  "tstorm-night",
  "severe",
  "snow",
  "heavy-snow",
  "flurries",
  "chance-snow-day",
  "chance-snow-night",
  "sleet",
  "freezing-rain",
  "mix",
  "hail",
  "hot",
  "cold",
  "tornado",
] as const;
export type Kind = (typeof KINDS)[number];

const CHANCE = /chance|slight|isolated|scattered|patchy|periods/;

/** The animated scene for NWS wording ("Chance Showers And Thunderstorms", "Mostly Sunny", ...). */
export function kindFor(short: string, isDay: boolean): Kind {
  const t = short.toLowerCase();
  const dn = (d: Kind, n: Kind) => (isDay ? d : n);
  if (/tornado|funnel/.test(t)) return "tornado";
  if (t.includes("thunder") || t.includes("t-storm")) {
    if (t.includes("severe")) return "severe";
    return CHANCE.test(t) ? dn("tstorm-day", "tstorm-night") : "tstorm";
  }
  if (/blizzard|heavy snow|snow squall/.test(t)) return "heavy-snow";
  if (/freezing (rain|drizzle)|ice storm|glaze/.test(t)) return "freezing-rain";
  if (/sleet|ice pellets/.test(t)) return "sleet";
  if (
    /rain and snow|snow and rain|wintry mix|rain\/snow|snow\/rain|mix/.test(t)
  )
    return "mix";
  if (t.includes("hail")) return "hail";
  if (t.includes("flurr")) return "flurries";
  if (t.includes("snow"))
    return CHANCE.test(t) ? dn("chance-snow-day", "chance-snow-night") : "snow";
  if (/heavy rain|torrential/.test(t)) return "heavy-rain";
  if (t.includes("drizzle")) return "drizzle";
  if (/rain|shower/.test(t))
    return CHANCE.test(t) ? dn("chance-rain-day", "chance-rain-night") : "rain";
  if (t.includes("smoke")) return "smoke";
  if (/dust|sand|blowing/.test(t)) return "dust";
  if (t.includes("haze")) return "haze";
  if (/fog|mist/.test(t)) return "fog";
  if (/wind|breezy|blustery|gust/.test(t)) return "wind";
  if (/\bhot\b|heat/.test(t)) return "hot";
  if (/\bcold\b|frigid|bitter/.test(t)) return "cold";
  if (/mostly cloudy|considerable cloud|increasing cloud/.test(t))
    return dn("mostly-cloudy-day", "mostly-cloudy-night");
  if (/partly|decreasing cloud|becoming sunny|clearing/.test(t))
    return dn("partly-day", "partly-night");
  if (/cloudy|overcast/.test(t)) return "cloudy";
  if (t.includes("mostly sunny")) return "mostly-sunny";
  if (t.includes("mostly clear")) return "mostly-clear";
  return dn("clear-day", "clear-night");
}

/* ---------- The pieces, on a 64 by 64 grid */

const CLOUD =
  "M18 46h28a9 9 0 0 0 1.2-17.9A13 13 0 0 0 22.4 25 11 11 0 0 0 18 46Z";

function SunG({
  x = 32,
  y = 32,
  r = 9,
  hot = false,
}: {
  x?: number;
  y?: number;
  r?: number;
  hot?: boolean;
}) {
  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    const r0 = r + 4.5;
    const r1 = r + 9;
    return (
      <line
        key={i}
        x1={(x + Math.cos(a) * r0).toFixed(1)}
        y1={(y + Math.sin(a) * r0).toFixed(1)}
        x2={(x + Math.cos(a) * r1).toFixed(1)}
        y2={(y + Math.sin(a) * r1).toFixed(1)}
      />
    );
  });
  return (
    <g className={hot ? s.hotSun : s.sun}>
      <circle className={s.sunGlow} cx={x} cy={y} r={r + 7} />
      <g className={s.spin}>{rays}</g>
      <circle className={s.sunCore} cx={x} cy={y} r={r} />
    </g>
  );
}

function MoonG({
  x = 32,
  y = 30,
  k = 1,
}: {
  x?: number;
  y?: number;
  k?: number;
}) {
  return (
    <g
      className={s.moon}
      transform={`translate(${x - 32 * k} ${y - 30 * k}) scale(${k})`}
    >
      <path
        className={s.moonGlow}
        d="M37 14a17 17 0 1 0 13 27A14 14 0 0 1 37 14Z"
      />
      <path d="M37 14a17 17 0 1 0 13 27A14 14 0 0 1 37 14Z" />
    </g>
  );
}

function Stars({ pts }: { pts: [number, number, number][] }) {
  return (
    <g className={s.stars}>
      {pts.map(([x, y, d], i) => (
        <path
          key={i}
          className={s.twinkle}
          style={{ animationDelay: `${d}s` }}
          d={`M${x} ${y - 3}L${x + 0.9} ${y - 0.9}L${x + 3} ${y}L${x + 0.9} ${y + 0.9}L${x} ${y + 3}L${x - 0.9} ${y + 0.9}L${x - 3} ${y}L${x - 0.9} ${y - 0.9}Z`}
        />
      ))}
    </g>
  );
}

function CloudG({
  x = 0,
  y = 0,
  k = 1,
  dark = false,
  back = false,
}: {
  x?: number;
  y?: number;
  k?: number;
  dark?: boolean;
  back?: boolean;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <g
        className={`${back ? s.driftBack : s.drift} ${dark ? s.cloudDark : s.cloud}`}
      >
        <path d={CLOUD} />
      </g>
    </g>
  );
}

function Drops({
  xs,
  y = 50,
  len = 6,
  cls = s.rain,
  fall = s.fall,
}: {
  xs: number[];
  y?: number;
  len?: number;
  cls?: string;
  fall?: string;
}) {
  return (
    <g className={cls}>
      {xs.map((x, i) => (
        <line
          key={i}
          className={fall}
          style={{ animationDelay: `${(i * 0.37) % 1}s` }}
          x1={x}
          y1={y + (i % 2) * 3}
          x2={x - 2}
          y2={y + len + (i % 2) * 3}
        />
      ))}
    </g>
  );
}

function Flakes({ xs, y = 52 }: { xs: number[]; y?: number }) {
  return (
    <g className={s.snow}>
      {xs.map((x, i) => {
        const yy = y + (i % 2) * 5;
        return (
          <g
            key={i}
            className={s.flake}
            style={{ animationDelay: `${(i * 0.61) % 2.4}s` }}
          >
            <g className={s.spinSlow}>
              <line x1={x - 3} y1={yy} x2={x + 3} y2={yy} />
              <line x1={x - 1.5} y1={yy - 2.6} x2={x + 1.5} y2={yy + 2.6} />
              <line x1={x - 1.5} y1={yy + 2.6} x2={x + 1.5} y2={yy - 2.6} />
            </g>
          </g>
        );
      })}
    </g>
  );
}

function Dots({
  xs,
  y = 52,
  r = 1.6,
  cls = s.rain,
  fall = s.fallDot,
}: {
  xs: number[];
  y?: number;
  r?: number;
  cls?: string;
  fall?: string;
}) {
  return (
    <g className={cls}>
      {xs.map((x, i) => (
        <circle
          key={i}
          className={fall}
          style={{ animationDelay: `${(i * 0.29) % 1}s` }}
          cx={x}
          cy={y + (i % 2) * 4}
          r={r}
        />
      ))}
    </g>
  );
}

function Bolt({ x = 0, y = 0, k = 1 }: { x?: number; y?: number; k?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <path className={s.bolt} d="M34 40l-7 11h6l-3 10 11-14h-6l4-7Z" />
    </g>
  );
}

function Bands({
  ys,
  cls = s.fog,
  wave = false,
}: {
  ys: [number, number, number][];
  cls?: string;
  wave?: boolean;
}) {
  return (
    <g className={cls}>
      {ys.map(([y, x0, x1], i) => (
        <path
          key={i}
          className={i % 2 ? s.slideBack : s.slide}
          d={
            wave
              ? `M${x0} ${y}q4 -3 8 0t8 0t8 0t8 0${x1 - x0 > 36 ? "t8 0" : ""}`
              : `M${x0} ${y}H${x1}`
          }
        />
      ))}
    </g>
  );
}

function Streaks() {
  return (
    <g className={s.wind}>
      <path className={s.gust} d="M8 24h30a6 6 0 1 0-6-6" />
      <path
        className={s.gust}
        style={{ animationDelay: "0.5s" }}
        d="M8 34h40a6 6 0 1 1-6 6"
      />
      <path className={s.gust} style={{ animationDelay: "1s" }} d="M8 44h22" />
    </g>
  );
}

function scene(k: Kind): ReactNode {
  const night = (k: Kind) => k.endsWith("night") || k === "mostly-clear";
  switch (k) {
    case "clear-day":
      return <SunG r={10} />;
    case "clear-night":
      return (
        <>
          <MoonG />
          <Stars
            pts={[
              [50, 14, 0],
              [54, 30, 1.1],
              [44, 50, 0.6],
            ]}
          />
        </>
      );
    case "mostly-sunny":
      return (
        <>
          <SunG x={28} y={28} r={9} />
          <CloudG x={20} y={18} k={0.62} />
        </>
      );
    case "mostly-clear":
      return (
        <>
          <MoonG x={28} y={26} k={0.85} />
          <Stars pts={[[52, 14, 0.3]]} />
          <CloudG x={20} y={20} k={0.6} />
        </>
      );
    case "partly-day":
    case "partly-night":
      return (
        <>
          {night(k) ? (
            <MoonG x={21} y={17} k={0.62} />
          ) : (
            <SunG x={23} y={22} r={7.5} />
          )}
          <CloudG x={4} y={6} k={0.9} />
        </>
      );
    case "mostly-cloudy-day":
    case "mostly-cloudy-night":
      return (
        <>
          {night(k) ? (
            <MoonG x={19} y={15} k={0.55} />
          ) : (
            <SunG x={20} y={18} r={6.5} />
          )}
          <CloudG x={14} y={-4} k={0.7} dark back />
          <CloudG x={0} y={6} k={0.95} />
        </>
      );
    case "cloudy":
      return (
        <>
          <CloudG x={14} y={-6} k={0.72} dark back />
          <CloudG x={-2} y={4} k={1} />
        </>
      );
    case "fog":
      return (
        <>
          <CloudG x={2} y={-8} k={0.9} />
          <Bands
            ys={[
              [44, 10, 46],
              [50, 16, 54],
              [56, 8, 40],
            ]}
          />
        </>
      );
    case "haze":
      return (
        <>
          <SunG x={32} y={24} r={8} />
          <Bands
            cls={s.haze}
            wave
            ys={[
              [44, 12, 52],
              [51, 8, 44],
              [58, 14, 50],
            ]}
          />
        </>
      );
    case "smoke":
      return (
        <>
          <Bands
            cls={s.smoke}
            wave
            ys={[
              [22, 12, 52],
              [32, 8, 48],
              [42, 14, 54],
              [52, 10, 46],
            ]}
          />
          <circle className={s.smokeSun} cx={44} cy={16} r={6} />
        </>
      );
    case "dust":
      return (
        <>
          <Bands
            cls={s.dust}
            wave
            ys={[
              [26, 10, 50],
              [36, 6, 46],
              [46, 12, 52],
            ]}
          />
          <Dots
            cls={s.dust}
            fall={s.blow}
            xs={[14, 26, 38, 50]}
            y={54}
            r={1.4}
          />
        </>
      );
    case "wind":
      return <Streaks />;
    case "drizzle":
      return (
        <>
          <CloudG y={-4} />
          <Dots xs={[22, 30, 38, 46]} y={50} r={1.3} />
        </>
      );
    case "chance-rain-day":
    case "chance-rain-night":
      return (
        <>
          {night(k) ? (
            <MoonG x={19} y={15} k={0.55} />
          ) : (
            <SunG x={20} y={18} r={6.5} />
          )}
          <CloudG x={2} y={0} k={0.92} />
          <Drops xs={[26, 34, 42]} y={50} />
        </>
      );
    case "rain":
      return (
        <>
          <CloudG y={-4} />
          <Drops xs={[22, 30, 38, 46]} y={48} />
        </>
      );
    case "heavy-rain":
      return (
        <>
          <CloudG x={14} y={-10} k={0.7} dark back />
          <CloudG y={-4} dark />
          <Drops
            xs={[18, 24, 30, 36, 42, 48]}
            y={47}
            len={9}
            fall={s.fallFast}
          />
        </>
      );
    case "tstorm":
      return (
        <>
          <CloudG y={-6} dark />
          <Bolt />
          <Drops xs={[22, 44]} y={47} />
        </>
      );
    case "tstorm-day":
    case "tstorm-night":
      return (
        <>
          {night(k) ? (
            <MoonG x={19} y={15} k={0.55} />
          ) : (
            <SunG x={20} y={18} r={6.5} />
          )}
          <CloudG x={2} y={-2} k={0.92} dark />
          <Bolt x={2} y={-2} />
          <Drops xs={[24, 46]} y={48} />
        </>
      );
    case "severe":
      return (
        <>
          <CloudG x={14} y={-10} k={0.7} dark back />
          <CloudG y={-6} dark />
          <Bolt />
          <Dots cls={s.ice} fall={s.bounce} xs={[20, 46]} y={50} r={2.3} />
        </>
      );
    case "snow":
      return (
        <>
          <CloudG y={-4} />
          <Flakes xs={[22, 32, 42]} />
        </>
      );
    case "heavy-snow":
      return (
        <>
          <CloudG x={14} y={-10} k={0.7} dark back />
          <CloudG y={-4} />
          <Flakes xs={[18, 27, 36, 45]} />
          <path className={`${s.wind} ${s.gust}`} d="M6 40h12" />
        </>
      );
    case "flurries":
      return (
        <>
          <CloudG y={-4} />
          <Flakes xs={[26, 40]} />
        </>
      );
    case "chance-snow-day":
    case "chance-snow-night":
      return (
        <>
          {night(k) ? (
            <MoonG x={19} y={15} k={0.55} />
          ) : (
            <SunG x={20} y={18} r={6.5} />
          )}
          <CloudG x={2} y={0} k={0.92} />
          <Flakes xs={[28, 42]} />
        </>
      );
    case "sleet":
      return (
        <>
          <CloudG y={-4} />
          <Dots cls={s.ice} xs={[22, 38]} y={50} r={1.8} />
          <Drops xs={[30, 46]} y={48} len={5} />
        </>
      );
    case "freezing-rain":
      return (
        <>
          <CloudG y={-4} />
          <Drops cls={s.ice} xs={[22, 30, 38, 46]} y={48} />
          <path className={s.glaze} d="M14 61h36" />
        </>
      );
    case "mix":
      return (
        <>
          <CloudG y={-4} />
          <Drops xs={[22, 40]} y={48} />
          <Flakes xs={[31, 48]} />
        </>
      );
    case "hail":
      return (
        <>
          <CloudG y={-4} dark />
          <Dots cls={s.ice} fall={s.bounce} xs={[22, 32, 42]} y={50} r={2.4} />
        </>
      );
    case "hot":
      return (
        <>
          <SunG x={32} y={26} r={10} hot />
          <Bands
            cls={s.heat}
            wave
            ys={[
              [52, 14, 46],
              [58, 18, 50],
            ]}
          />
        </>
      );
    case "cold":
      return (
        <g className={s.cold}>
          <g className={s.spinSlow}>
            {[0, 60, 120].map((a) => (
              <g key={a} transform={`rotate(${a} 32 32)`}>
                <line x1={32} y1={12} x2={32} y2={52} />
                <path d="M27 16l5 5 5-5M27 48l5-5 5 5" />
              </g>
            ))}
          </g>
        </g>
      );
    case "tornado":
      return (
        <>
          <CloudG x={2} y={-14} k={0.92} dark />
          <g className={s.funnel}>
            <g className={s.sway}>
              <path d="M16 30h34" />
              <path d="M20 37h26" />
              <path d="M25 44h17" />
              <path d="M29 51h10" />
              <path d="M32 58h4" />
            </g>
          </g>
        </>
      );
  }
}

/**
 * The forecast's weather icon (W6-5): a tiny animated scene for the conditions (rain falls,
 * lightning flickers, sun rays turn, snow drifts, fog slides). Pure SVG and CSS keyframes on
 * transform and opacity; with reduced motion every part stands still in its resting pose.
 */
export function WeatherIcon({
  short,
  isDay,
  className = "",
}: {
  short: string;
  isDay: boolean;
  className?: string;
}) {
  const k = kindFor(short, isDay);
  return (
    <svg
      viewBox="0 0 64 64"
      className={`${s.icon} ${className}`}
      aria-hidden
      data-kind={k}
    >
      {scene(k)}
    </svg>
  );
}

/** A still line glyph, for spots that must not move. */
export function WeatherGlyph({
  short,
  isDay,
  className = "",
}: {
  short: string;
  isDay: boolean;
  className?: string;
}) {
  return createElement(iconFor(short, isDay), {
    className,
    "aria-hidden": true,
  });
}
