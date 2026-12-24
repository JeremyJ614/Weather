"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { Pause, Play, X } from "lucide-react";
import { UsMap } from "@/features/maps/UsMap";
import type { Story } from "@/features/maps/nationalShare";
import { project } from "@/lib/map/usAlbers";
import type { Flow, Level } from "@/lib/rivers/data";
import { byRiver, floods, ft, rankOf } from "@/lib/rivers/read";
import { GAUGE_LEVELS } from "@/lib/rivers/style";
import { Wait } from "@/components/ui/Wait";
import { Head } from "./Head";
import type { Paint } from "./words";
import s from "./Rivers.module.css";

// A gauge's own page (its river scene and graph) comes when one is tapped.
const Detail = dynamic(() => import("./Detail").then((m) => m.Detail), {
  ssr: false,
  loading: () => <Wait h={420} />,
});

/** Dot sizes on the 975-wide map: they stay this size at any zoom. */
const SIZE: Record<Level, number> = {
  normal: 7,
  action: 8,
  minor: 12.5,
  moderate: 16,
  major: 19.5,
};

/**
 * The country's gauges on the map, now or at the highest level expected within one to five days,
 * with the picked gauge opened under it.
 */
export function RiverMap({
  gauges,
  days,
  c,
  story,
  focusKey,
}: {
  gauges: Flow[];
  /** What each day ahead is called ("Wed"), from the server so both sides agree. */
  days: string[];
  c: Paint;
  story: Story;
  /** Changes when the list is narrowed to a state, so the map glides to what is left. */
  focusKey: string | null;
}) {
  const [day, setDay] = useState(0);
  const [play, setPlay] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const hasDays = gauges.some((g) => g.by);
  useEffect(() => {
    if (!play) return;
    const t = setTimeout(
      () => (day >= days.length ? setPlay(false) : setDay(day + 1)),
      day ? 1500 : 700,
    );
    return () => clearTimeout(t);
  }, [play, day, days.length]);

  const dots = useMemo(
    () =>
      gauges
        .map((g) => {
          const ahead = day ? (g.by?.[day - 1] ?? null) : g.level;
          return {
            g,
            level: ahead ?? g.level,
            known: ahead != null,
            p: project(g.lon, g.lat),
          };
        })
        .filter((x) => x.level !== "normal" && x.p)
        .sort(
          (a, b) =>
            Number(a.known) - Number(b.known) ||
            rankOf(a.level) - rankOf(b.level),
        ),
    [gauges, day],
  );
  // The worst rivers by name, each only where it doesn't run into one already written.
  const names = useMemo(() => {
    const put: { name: string; p: { x: number; y: number } }[] = [];
    const rivers = byRiver(
      [...dots]
        .reverse()
        .filter((x) => x.known && rankOf(x.level) >= 3)
        .map((x) => x.g),
    );
    for (const r of rivers.slice(0, 12)) {
      const p = project(r.gauges[0].lon, r.gauges[0].lat);
      const clear = put.every(
        (o) =>
          Math.abs(o.p.y - p.y) > 42 ||
          Math.abs(o.p.x - p.x) > (o.name.length + r.name.length) * 8,
      );
      if (clear) put.push({ name: r.name, p });
      if (put.length === 5) break;
    }
    return put;
  }, [dots]);
  const focus = useMemo(() => {
    if (!focusKey || !gauges.length) return undefined;
    const pts = gauges.map((g) => project(g.lon, g.lat));
    const x = pts.map((p) => p.x);
    const y = pts.map((p) => p.y);
    const x0 = Math.min(...x);
    const y0 = Math.min(...y);
    const w = Math.max(
      110,
      (Math.max(...x) - x0) * 1.5,
      (Math.max(...y) - y0) * 2.4,
    );
    return {
      x: (x0 + Math.max(...x)) / 2 - w / 2,
      y: (y0 + Math.max(...y)) / 2 - (w * 610) / 975 / 2,
      w,
      key: focusKey,
    };
  }, [gauges, focusKey]);
  const picked = gauges.find((g) => g.id === open) ?? null;
  const at = picked && project(picked.lon, picked.lat);
  const flooding = dots.filter((x) => x.known && floods(x.level)).length;

  return (
    <div className="grid gap-3">
      <UsMap
        title={
          day
            ? `Highest river levels expected by ${days[day - 1]}`
            : "River levels right now"
        }
        legend={GAUGE_LEVELS.filter((l) => l.key !== "normal").map((l) => ({
          label: l.label,
          color: c(l.key),
        }))}
        status={dots.length ? "ready" : "empty"}
        emptyNote="Every gauge in the country is below action stage."
        file={day ? `sswx-river-levels-day-${day}` : "sswx-river-levels"}
        story={story}
        focus={focus}
        onTap={(x, y, px) => {
          let best: { id: string; d: number } | null = null;
          for (const m of dots) {
            const d = Math.hypot(m.p.x - x, m.p.y - y);
            if (d < 26 * px && (!best || d < best.d)) best = { id: m.g.id, d };
          }
          setOpen(best && best.id !== open ? best.id : null);
        }}
        overlay={
          <g>
            {dots.map(({ g, level, known, p }) => {
              const r = SIZE[level];
              return (
                <g key={g.id} opacity={known ? 1 : 0.3}>
                  {floods(level) && known && (
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={r * 1.9}
                      fill={c(level)}
                      opacity={0.22}
                    />
                  )}
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={r}
                    fill={c(level)}
                    stroke="#0b0c14"
                    strokeWidth={2.4}
                  >
                    <title>{`${g.river || g.name}, ${g.state}`}</title>
                  </circle>
                </g>
              );
            })}
            {at && (
              <circle
                cx={at.x}
                cy={at.y}
                r={27}
                fill="none"
                stroke="#ffffff"
                strokeWidth={5}
              />
            )}
            {names.map((n) => (
              <text
                key={n.name}
                x={n.p.x}
                y={n.p.y - 30}
                textAnchor="middle"
                fontSize={27}
                fontWeight={800}
                fill="#ffffff"
                stroke="#0b0c14"
                strokeWidth={5}
                paintOrder="stroke"
              >
                {n.name}
              </text>
            ))}
          </g>
        }
      />
      {hasDays && (
        <div className={s.days}>
          <button
            type="button"
            className={s.play}
            aria-label={play ? "Pause" : "Play the days ahead"}
            onClick={() => {
              if (!play && day >= days.length) setDay(0);
              setPlay(!play);
            }}
          >
            {play ? <Pause aria-hidden /> : <Play aria-hidden />}
          </button>
          <div role="group" aria-label="Day on the map">
            {["Now", ...days].map((d, i) => (
              <button
                key={i}
                type="button"
                aria-pressed={day === i}
                onClick={() => {
                  setPlay(false);
                  setDay(i);
                }}
              >
                {d}
              </button>
            ))}
          </div>
          <p>
            {day
              ? `${flooding} ${flooding === 1 ? "gauge" : "gauges"} at flood stage or higher by ${days[day - 1]}. Faded dots have no forecast that far out.`
              : "Tap a dot to open its gauge, or play the days ahead."}
          </p>
        </div>
      )}
      {picked && (
        <section
          className={s.sheet}
          style={{ ["--c" as string]: c(picked.level) }}
        >
          <button
            type="button"
            className={s.close}
            aria-label="Close this gauge"
            onClick={() => setOpen(null)}
          >
            <X aria-hidden />
          </button>
          <Head g={picked} c={c} />
          <Detail key={picked.id} g={picked} c={c} />
        </section>
      )}
    </div>
  );
}

/** What the map's share picture says (the owner's tall design). */
export function mapStory(
  gauges: Flow[],
  c: Paint,
  v: { head: string; body: string; ahead: string; level: Level },
): Story {
  const n = (l: Level) => gauges.filter((g) => g.level === l).length;
  const flooding = gauges.filter((g) => floods(g.level));
  return {
    page: "River & Flood Gauges",
    color: c(v.level),
    dial: {
      frac: Math.min(1, Math.log1p(flooding.length) / Math.log(160)),
      big: `${flooding.length}`,
      small: "in flood",
      kicker: "The nation's rivers now",
    },
    name: v.head,
    body: [v.body, v.ahead].filter(Boolean).join(" "),
    tiles: (["major", "moderate", "minor"] as const).map((l) => ({
      k: GAUGE_LEVELS.find((x) => x.key === l)!.label,
      v: `${n(l)}`,
      sub: n(l) === 1 ? "gauge" : "gauges",
      color: c(l),
    })),
    panels: flooding.length
      ? [
          {
            label: "The worst rivers",
            bullets: byRiver(flooding)
              .slice(0, 5)
              .map((r) => {
                const g = r.gauges[0];
                return `${r.name}, ${r.states.join(" and ")}: ${ft(g.stage ?? 0)} ${g.units}${g.flood != null && g.stage != null && g.stage >= g.flood ? `, ${ft(g.stage - g.flood)} over flood stage` : ""}${r.gauges.length > 1 ? ` (${r.gauges.length} gauges in flood)` : ""}`;
              }),
          },
        ]
      : undefined,
    source: "NOAA National Water Prediction Service",
  };
}
