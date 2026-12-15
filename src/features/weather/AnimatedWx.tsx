import s from "./AnimatedWx.module.css";

export type WxKind =
  | "sun"
  | "moon"
  | "partly"
  | "partlyNight"
  | "cloud"
  | "rain"
  | "storm"
  | "snow"
  | "fog"
  | "wind";

/** The picture for NWS wording ("Chance Showers And Thunderstorms", "Mostly Sunny", ...). */
export function kindFor(short: string, isDay: boolean): WxKind {
  const t = short.toLowerCase();
  if (t.includes("thunder")) return "storm";
  if (/snow|sleet|flurr|ice|freezing/.test(t)) return "snow";
  if (/rain|shower|drizzle/.test(t)) return "rain";
  if (/fog|haze|smoke|dust/.test(t)) return "fog";
  if (t.includes("wind") || t.includes("breezy")) return "wind";
  if (/partly|mostly sunny|mostly clear/.test(t))
    return isDay ? "partly" : "partlyNight";
  if (t.includes("cloud") || t.includes("overcast")) return "cloud";
  return isDay ? "sun" : "moon";
}

const CLOUD =
  "M20 44h26a9 9 0 0 0 .9-17.96A12 12 0 0 0 24.2 28 8 8 0 0 0 20 44Z";

/**
 * An animated condition picture in the app's line style (outline and glow, no fills): rays turn, a moon
 * breathes, clouds drift, rain and snow fall, lightning flashes, fog slides. Only transform and opacity
 * change, and reduced motion leaves it still.
 */
export function AnimatedWx({
  short,
  isDay,
  size = 72,
  className = "",
}: {
  short: string;
  isDay: boolean;
  size?: number;
  className?: string;
}) {
  const k = kindFor(short, isDay);
  const rays = [0, 45, 90, 135, 180, 225, 270, 315];
  const sun = (cx: number, cy: number, r: number, ray: number) => (
    <g className={s.sun}>
      <g className={s.rays} style={{ transformOrigin: `${cx}px ${cy}px` }}>
        {rays.map((a) => (
          <path
            key={a}
            d={`M${cx} ${cy - r - 4}v${-ray}`}
            transform={`rotate(${a} ${cx} ${cy})`}
          />
        ))}
      </g>
      <circle className={s.core} cx={cx} cy={cy} r={r} />
    </g>
  );
  const cloud = (cls = "") => (
    <path className={`${s.cloud} ${cls}`} d={CLOUD} />
  );
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={`${s.wx} ${className}`}
      data-kind={k}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {k === "sun" && sun(32, 32, 10, 6)}
      {k === "moon" && (
        <g className={s.moon}>
          <path d="M42 38A14 14 0 0 1 26 18a14 14 0 1 0 16 20Z" />
          <path className={s.star} d="M44 14v6M41 17h6" />
          <path className={`${s.star} ${s.late}`} d="M50 28v4M48 30h4" />
        </g>
      )}
      {(k === "partly" || k === "partlyNight") && (
        <>
          {k === "partly" ? (
            sun(24, 24, 7, 4)
          ) : (
            <path
              className={s.moon}
              d="M32 20A9 9 0 0 1 21 9a9 9 0 1 0 11 11Z"
            />
          )}
          {cloud(`${s.drift} ${s.occl}`)}
        </>
      )}
      {k === "cloud" && (
        <>
          <path
            className={`${s.cloud} ${s.drift2}`}
            d="M12 30h14a6 6 0 0 0 .6-11.9A8 8 0 0 0 12.6 20 5 5 0 0 0 12 30Z"
            opacity=".55"
          />
          {cloud(s.drift)}
        </>
      )}
      {k === "rain" && (
        <>
          {cloud()}
          {[24, 33, 42].map((x, i) => (
            <path
              key={x}
              className={s.drop}
              style={{ animationDelay: `${i * 0.28}s` }}
              d={`M${x} 49l-2 5`}
            />
          ))}
        </>
      )}
      {k === "storm" && (
        <>
          {cloud()}
          <path className={s.bolt} d="M33 40l-5 8h6l-3 8" />
          <path
            className={s.drop}
            style={{ animationDelay: "0.15s" }}
            d="M22 50l-2 5"
          />
          <path
            className={s.drop}
            style={{ animationDelay: "0.45s" }}
            d="M44 50l-2 5"
          />
        </>
      )}
      {k === "snow" && (
        <>
          {cloud()}
          {[24, 33, 42].map((x, i) => (
            <circle
              key={x}
              className={s.flake}
              style={{ animationDelay: `${i * 0.5}s` }}
              cx={x}
              cy={51}
              r="1.2"
            />
          ))}
        </>
      )}
      {k === "fog" && (
        <>
          {cloud()}
          <path className={s.slide} d="M18 50h22" />
          <path className={`${s.slide} ${s.late}`} d="M24 56h22" />
        </>
      )}
      {k === "wind" && (
        <>
          <path className={s.slide} d="M10 24h30a6 6 0 1 0-6-6" />
          <path
            className={`${s.slide} ${s.late}`}
            d="M10 34h40a6 6 0 1 1-6 6"
          />
          <path className={s.slide} d="M10 44h20" />
        </>
      )}
    </svg>
  );
}
