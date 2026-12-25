import { useDesign } from "@/features/designs/Designs";
import { WxIcon } from "@/features/weather/WxIcon";
import { useUnits } from "@/features/units/store";
import { fmtTemp } from "@/lib/units";
import { dayShort } from "@/lib/weather/days";
import type { Period } from "@/lib/weather/types";
import s from "./widgets.module.css";

/** Seven days as temperature-range bars on one shared scale (cool → warm gradient). */
export function WeekRanges({ daily }: { daily: Period[] }) {
  const u = useUnits();
  const ink = useDesign("weather-icons") !== "classic";
  const days = daily
    .filter((p) => p.isDay)
    .slice(0, 7)
    .map((d) => ({
      d,
      night: daily.find(
        (n) => !n.isDay && Date.parse(n.start) > Date.parse(d.start),
      ),
    }));
  const all = days.flatMap(({ d, night }) => [d.temp, night?.temp ?? d.temp]);
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const pos = (t: number) => (hi === lo ? 0.5 : (t - lo) / (hi - lo));
  return (
    <ol className={s.week} data-ink={ink || undefined}>
      {days.map(({ d, night }, i) => {
        const a = pos(night?.temp ?? d.temp);
        const b = pos(d.temp);
        return (
          <li key={d.start} style={{ ["--i" as string]: i }}>
            <span className={s.wName}>
              {i === 0 ? "Today" : dayShort(d.start)}
            </span>
            <WxIcon short={d.short} isDay className={s.wIcon} ink={s.wInk} />
            <span className={s.wPop}>{d.pop ? `${d.pop}%` : ""}</span>
            <span className={s.wLo}>{fmtTemp(night?.temp, u)}</span>
            <span className={s.wTrack}>
              <i
                style={{
                  left: `${a * 100}%`,
                  width: `${Math.max(4, (b - a) * 100)}%`,
                  background: `linear-gradient(90deg, hsl(${200 - a * 170} 90% 60%), hsl(${200 - b * 170} 90% 58%))`,
                }}
              />
            </span>
            <span className={s.wHi}>{fmtTemp(d.temp, u)}</span>
          </li>
        );
      })}
    </ol>
  );
}
