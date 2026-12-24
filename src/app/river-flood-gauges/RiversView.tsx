"use client";

import { useMemo, useState } from "react";
import { CalendarClock, MapPin, Map as MapIcon, Trophy, X } from "lucide-react";
import { withLive } from "@/features/live/Live";
import { HomeTabs } from "@/features/news/HomeTabs";
import { pick, type Colors } from "@/lib/colors/pick";
import type { Flow, Gauge, Level } from "@/lib/rivers/data";
import { byState, ft, verdict } from "@/lib/rivers/read";
import { GAUGE_LEVELS } from "@/lib/rivers/style";
import { RiverMap, mapStory } from "./RiverMap";
import { Tank } from "./Tank";
import { levelName, stateName } from "./words";
import s from "./Rivers.module.css";
import { Wait } from "@/components/ui/Wait";
import dynamic from "next/dynamic";

// The other three tabs (each with the river drawing and the level chart) load when they open.
const Worst = dynamic(() => import("./Worst").then((m) => m.Worst), {
  ssr: false,
  loading: () => <Wait h={460} />,
});
const Ahead = dynamic(() => import("./Ahead").then((m) => m.Ahead), {
  ssr: false,
  loading: () => <Wait h={460} />,
});
const Near = dynamic(() => import("./Near").then((m) => m.Near), {
  ssr: false,
  loading: () => <Wait h={460} />,
});

const WELLS = [
  ["major", "Major"],
  ["moderate", "Moderate"],
  ["minor", "Minor"],
  ["action", "Action"],
] as const;

/**
 * River & Flood Gauges: the country's rivers in one look (tap a level or a state to narrow
 * everything below), then the map, the worst rivers, the floods on the way and your own rivers.
 */
export function RiversView({
  gauges,
  odd,
  forecasts,
  asOf,
  stamp,
  days,
  colors,
}: {
  gauges: Flow[];
  odd: Gauge[];
  forecasts: boolean;
  asOf: string;
  stamp: string;
  days: string[];
  colors: Colors;
}) {
  const c = (lvl: string) =>
    pick(
      colors,
      `gauge:${lvl}`,
      GAUGE_LEVELS.find((l) => l.key === lvl)?.color ?? "#888888",
    );
  const [level, setLevel] = useState<Level | null>(null);
  const [state, setState] = useState<string | null>(null);
  const [allStates, setAllStates] = useState(false);
  const v = useMemo(() => verdict(gauges, stateName), [gauges]);
  const states = useMemo(() => byState(gauges), [gauges]);
  const count = (l: string) => gauges.filter((g) => g.level === l).length;
  const top = Math.max(60, ...WELLS.map(([l]) => count(l)));
  const here = useMemo(
    () => gauges.filter((g) => !state || g.state === state),
    [gauges, state],
  );
  const now = useMemo(
    () => (level ? here.filter((g) => g.level === level) : here),
    [here, level],
  );
  const coming = useMemo(
    () => (level ? here.filter((g) => g.crest?.level === level) : here),
    [here, level],
  );
  const shownStates = allStates ? states : states.slice(0, 9);
  return (
    <div className="grid gap-4">
      <section
        className={s.board}
        style={{
          ["--c" as string]: c(v.level === "normal" ? "normal" : v.level),
        }}
      >
        <span className={s.eyebrow}>
          <i /> The nation&apos;s rivers · {stamp}
        </span>
        <h2>{v.head}</h2>
        <p>
          {v.body} {v.ahead && <b>{v.ahead}</b>}
        </p>
        <div className={s.wells} role="group" aria-label="Show one flood level">
          {WELLS.map(([l, name]) => {
            const n = count(l);
            return (
              <button
                key={l}
                type="button"
                aria-pressed={level === l}
                aria-label={`${n} at ${levelName(l).toLowerCase()}`}
                style={{ ["--c" as string]: c(l) }}
                onClick={() => setLevel(level === l ? null : l)}
              >
                <Tank
                  h={n ? 0.14 + (0.72 * Math.log1p(n)) / Math.log1p(top) : 0}
                />
                <b>{n}</b>
                <span>{name}</span>
              </button>
            );
          })}
        </div>
        {states.length > 0 && (
          <div className={s.states} role="group" aria-label="Show one state">
            {shownStates.map((x) => (
              <button
                key={x.state}
                type="button"
                aria-pressed={state === x.state}
                title={stateName(x.state)}
                onClick={() => setState(state === x.state ? null : x.state)}
              >
                <b>{x.state}</b> {x.all}
                <i aria-hidden>
                  {WELLS.map(([l]) =>
                    x.n[l] ? (
                      <u
                        key={l}
                        style={{ flexGrow: x.n[l], background: c(l) }}
                      />
                    ) : null,
                  )}
                </i>
              </button>
            ))}
            {states.length > 9 && (
              <button type="button" onClick={() => setAllStates(!allStates)}>
                {allStates ? "Fewer" : `+${states.length - 9} states`}
              </button>
            )}
          </div>
        )}
      </section>
      {(level || state) && (
        <button
          type="button"
          className={s.picked}
          onClick={() => {
            setLevel(null);
            setState(null);
          }}
        >
          Showing{" "}
          {level && state
            ? `${levelName(level).toLowerCase()} in ${stateName(state)}`
            : level
              ? `only ${levelName(level).toLowerCase()}`
              : `only ${stateName(state!)}`}
          <X aria-hidden /> Show all
        </button>
      )}
      <HomeTabs
        label="Rivers"
        variant="deck"
        tabs={[
          {
            id: "rv-map",
            label: "Map",
            icon: <MapIcon aria-hidden />,
            panel: (
              <RiverMap
                gauges={now}
                days={days}
                c={c}
                story={mapStory(gauges, c, v)}
                focusKey={state}
              />
            ),
          },
          {
            id: "rv-top",
            label: "Worst 5",
            icon: <Trophy aria-hidden />,
            panel: (
              <Worst
                key={`${level}-${state}`}
                gauges={now}
                c={c}
                narrowed={!!(level || state)}
              />
            ),
          },
          {
            id: "rv-ahead",
            label: "Forecast to Flood",
            icon: <CalendarClock aria-hidden />,
            panel: forecasts ? (
              <Ahead gauges={coming} days={days} asOf={asOf} c={c} />
            ) : (
              <p className={s.card}>
                River forecasts aren&apos;t answering right now.
              </p>
            ),
          },
          {
            id: "rv-near",
            label: "Near You",
            icon: <MapPin aria-hidden />,
            panel: <Near c={c} />,
          },
        ]}
      />
      <p className={s.foot}>
        Source: NOAA National Water Prediction Service gauges, forecasts and
        flood impacts, updated about every 15 minutes. The river drawings show
        what each flood level means, not a survey of the spot.
        {odd.length > 0 &&
          ` Left out as ${odd.length === 1 ? "a broken sensor" : "broken sensors"}: ${odd
            .map(
              (g) =>
                `${g.name}, ${g.state} (reads ${ft(g.stage ?? 0)} ${g.units})`,
            )
            .join("; ")}.`}
      </p>
    </div>
  );
}

/** The page, with its newest numbers (lib/pages/live). */
export const RiversLive = withLive(
  RiversView,
  "The national river gauge service",
);
