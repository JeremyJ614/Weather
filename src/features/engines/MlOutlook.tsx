"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Brain,
  CloudHail,
  FlaskConical,
  Layers,
  Tornado,
  Trophy,
  Wind,
} from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { UsMap, type Swatch } from "@/features/maps/UsMap";
import { RiskCities } from "@/features/maps/RiskCities";
import { pick, type Colors } from "@/lib/colors/pick";
import { SPC_PALETTES, kindFor } from "@/lib/colors/spc";
import { geoPath } from "@/lib/map/geo";
import {
  CAT_NAME,
  HAZARD_NAME,
  ML_HAZARDS,
  STEP_PCT,
  dayName,
  loadMl,
  scoreboard,
  stepOf,
  topOf,
  viewAreas,
  type MlData,
  type MlHazard,
  type MlView,
} from "@/lib/ml/outlook";
import { regionName } from "@/lib/tornado/alley";
import type { Story } from "@/features/maps/nationalShare";
import s from "./MlOutlook.module.css";
import { inColors } from "@/lib/colors/cv";

const VIEWS: { id: MlView; icon: React.ReactNode }[] = [
  { id: "cat", icon: <Layers aria-hidden /> },
  { id: "torn", icon: <Tornado aria-hidden /> },
  { id: "hail", icon: <CloudHail aria-hidden /> },
  { id: "wind", icon: <Wind aria-hidden /> },
];

type SpcLayer = {
  title: string;
  valid: string | null;
  polys: { c: string; d: string; sig: boolean }[];
  legend: Swatch[];
  top: string | null;
};

/** What the official map's share picture says (W5). */
function spcStory(d: SpcLayer, day: number): Story {
  const steps = d.legend.filter((l) => /level \d/i.test(l.label));
  const at = steps.findIndex((l) => l.label === d.top) + 1;
  return {
    page: "SPC Outlook",
    color: steps[at - 1]?.color,
    dial: {
      frac: at / Math.max(1, steps.length),
      big: String(at),
      small: `of ${steps.length || 5}`,
      kicker: `Highest on the map · Day ${day}`,
    },
    name: at ? steps[at - 1].label : "No severe risk",
    body: "The official outlook from the Storm Prediction Center.",
    where: {
      areas: d.polys
        .filter((p) => !p.sig)
        .map((p) => ({
          d: p.d,
          level: steps.findIndex((l) => l.color === p.c) + 1,
        }))
        .filter((p) => p.level),
      names: steps.map((l) => l.label.split(" · ")[0]),
    },
    source: "NOAA Storm Prediction Center",
  };
}

/** The palette both maps share: SPC's categorical colors, or the hazard's likelihood steps. */
export function mlPalette(colors: Colors, view: MlView): Swatch[] {
  const kind = kindFor(view, false);
  return SPC_PALETTES[kind].map((l, i) => ({
    color: pick(colors, `spc:${kind}:${i}`, l.color),
    label:
      view === "cat"
        ? i === 0
          ? l.label
          : `${CAT_NAME[i]} (${i} of 5)`
        : `${STEP_PCT[view][i]}%+`,
  }));
}

export function MlOutlook({ colors }: { colors: Colors }) {
  const [data, setData] = useState<MlData | null | undefined>(undefined);
  const [day, setDay] = useState(1);
  const [view, setView] = useState<MlView>("cat");
  const [spc, setSpc] = useState<SpcLayer | null | "error">(null);

  useEffect(() => {
    let on = true;
    loadMl().then((x) => on && setData(x));
    return () => {
      on = false;
    };
  }, []);

  useEffect(() => {
    let on = true;
    const ctl = new AbortController();
    fetch(
      inColors(
        `/api/spc/outlook?day=${day}&hazard=${day === 3 ? "cat" : view}`,
      ),
      {
        signal: ctl.signal,
      },
    )
      .then((r) => (r.ok ? (r.json() as Promise<SpcLayer>) : Promise.reject()))
      .then((x) => on && setSpc(x))
      .catch(() => on && setSpc("error"));
    return () => {
      on = false;
      ctl.abort();
      setSpc(null);
    };
  }, [day, view]);

  const d = data?.o.days.find((x) => x.day === day) ?? null;
  const pal = useMemo(() => mlPalette(colors, view), [colors, view]);
  const ours = useMemo(() => {
    if (!data || !d) return [];
    return viewAreas(data.o, d, view).map((a) => ({
      d: geoPath(a.geometry, 1.2, 4),
      c: (pal[view === "cat" ? a.level : a.level - 1] ?? pal[pal.length - 1])
        .color,
      level: a.level,
    }));
  }, [data, d, view, pal]);

  // The hazard behind the overview: the one whose step is highest.
  const lead: MlHazard = useMemo(() => {
    if (!d) return "torn";
    if (view !== "cat") return view;
    return [...ML_HAZARDS].sort(
      (a, b) => stepOf(b, topOf(d, b)) - stepOf(a, topOf(d, a)),
    )[0];
  }, [d, view]);
  const board = useMemo(() => (data?.v ? scoreboard(data.v, 30) : []), [data]);

  const banner = (
    <div className={s.banner} role="note">
      <FlaskConical aria-hidden />
      <p>
        <b>Experimental, not official.</b> A computer model we trained on years
        of forecasts and storm reports drew this, not a forecaster. Always
        follow the Storm Prediction Center and your local National Weather
        Service office.
      </p>
    </div>
  );

  if (data === undefined)
    return (
      <section className={s.wrap} aria-busy="true">
        {banner}
        <p className={s.muted}>Loading the SSWX Probability…</p>
      </section>
    );
  if (!data || !d)
    return (
      <section className={s.wrap}>
        {banner}
        <p className={s.muted}>
          The first SSWX Probability arrives with the morning data run after the
          model&apos;s first training finishes. It builds every morning after
          that.
        </p>
      </section>
    );

  const top = topOf(d, view);
  const topWord =
    view === "cat"
      ? top
        ? `${CAT_NAME[top]} risk`
        : "No severe risk"
      : `${top}% ${HAZARD_NAME[view].toLowerCase()} chance`;
  const peak = d.peak[lead];
  const drivers = d.drivers[lead] ?? [];
  const most = drivers[0]?.[1] || 1;

  return (
    <section className={s.wrap} aria-label="SSWX Probability">
      {banner}
      <div className={s.pickers}>
        <div className={s.chips} role="group" aria-label="Day">
          {data.o.days.map((x) => (
            <Chip
              key={x.day}
              pressed={x.day === day}
              onClick={() => setDay(x.day)}
            >
              Day {x.day} · {dayName(x.from)}
            </Chip>
          ))}
        </div>
        <div className={s.chips} role="group" aria-label="Map">
          {VIEWS.map((v) => (
            <Chip
              key={v.id}
              pressed={v.id === view}
              onClick={() => setView(v.id)}
              className={s.chip}
            >
              {v.icon} {HAZARD_NAME[v.id]}
            </Chip>
          ))}
        </div>
      </div>

      <div className={s.maps}>
        <div className={s.side}>
          <h3 className={s.h}>
            <Brain aria-hidden /> SSWX
            <span className={s.top}>{topWord}</span>
          </h3>
          <UsMap
            title={`SSWX Probability · Day ${day} · ${HAZARD_NAME[view]}`}
            sub={`${dayName(d.from)}, 12Z to 12Z · GFS ${data.o.run.slice(0, 10)} 00Z · Experimental`}
            legend={view === "cat" ? pal.slice(1) : pal}
            status={ours.length ? "ready" : "empty"}
            file={`sswx-probability-day${day}-${view}`}
            story={{
              page: "SSWX Outlook",
              color: ours.length
                ? ours.reduce((a, b) => (b.level > a.level ? b : a)).c
                : undefined,
              dial: {
                frac: ours.length
                  ? Math.max(...ours.map((x) => x.level)) /
                    (view === "cat" ? pal.length - 1 : pal.length)
                  : 0,
                big: view === "cat" ? String(top) : `${top}%`,
                small: view === "cat" ? `of ${pal.length - 1}` : "highest",
                kicker: `Our model · ${dayName(d.from)}`,
              },
              name: topWord.replace(/^\w/, (x) => x.toUpperCase()),
              body: "Drawn by the computer model SSWX trained on years of forecasts and storm reports. Experimental, not official.",
              tiles: [
                {
                  k: "Tornado",
                  v: `${topOf(d, "torn")}%`,
                  sub: "highest chance",
                },
                { k: "Hail", v: `${topOf(d, "hail")}%`, sub: "highest chance" },
                { k: "Wind", v: `${topOf(d, "wind")}%`, sub: "highest chance" },
              ],
              where: {
                areas: ours.map((x) => ({ d: x.d, level: x.level })),
                names: (view === "cat" ? pal.slice(1) : pal).map(
                  (x) => x.label,
                ),
              },
              panels: [
                {
                  label: "Next to the official outlook",
                  text: `The Storm Prediction Center says: ${spc && spc !== "error" ? (spc.top ?? "no severe risk") : "see spc.noaa.gov"}. Always follow the Storm Prediction Center and your local National Weather Service office.`,
                },
              ],
              source: "SSWX experimental model on NOAA GFS data",
            }}
            basemaps={false}
            overlay={
              <RiskCities
                areas={ours.map((p) => ({ d: p.d, level: p.level }))}
                max={4}
              />
            }
          >
            {ours.map((p, i) => (
              <path
                key={i}
                d={p.d}
                fill={p.c}
                fillOpacity={0.62}
                stroke={p.c}
                strokeWidth={1.6}
                className={s.area}
                style={{ animationDelay: `${p.level * 90}ms` }}
              />
            ))}
          </UsMap>
        </div>
        <div className={s.side}>
          <h3 className={s.h}>
            SPC (official)
            {spc && spc !== "error" && (
              <span className={s.top}>{spc.top ?? "No severe risk"}</span>
            )}
          </h3>
          <UsMap
            title={spc && spc !== "error" ? spc.title : `SPC · Day ${day}`}
            sub={spc && spc !== "error" ? (spc.valid ?? undefined) : undefined}
            legend={spc && spc !== "error" ? spc.legend : []}
            status={
              spc === null
                ? "loading"
                : spc === "error"
                  ? "error"
                  : spc.polys.length
                    ? "ready"
                    : "empty"
            }
            file={`sswx-spc-vs-ai-day${day}-${view}`}
            story={spc && spc !== "error" ? spcStory(spc, day) : undefined}
            basemaps={false}
          >
            {spc &&
              spc !== "error" &&
              spc.polys.map((p, i) => (
                <path
                  key={i}
                  d={p.d}
                  fill={p.c}
                  fillOpacity={0.62}
                  stroke={p.c}
                  strokeWidth={1.4}
                />
              ))}
          </UsMap>
          {day === 3 && view !== "cat" && (
            <p className={s.muted}>
              SPC&apos;s Day 3 is one categorical outlook, so it shows here
              against our {HAZARD_NAME[view].toLowerCase()} map.
            </p>
          )}
        </div>
      </div>

      <div className={s.cards}>
        <article className={s.card}>
          <h3 className={s.h}>
            What drove the {HAZARD_NAME[lead].toLowerCase()} forecast
          </h3>
          {peak && peak.pct > 0 ? (
            <p className={s.lead}>
              Highest over the{" "}
              <b>{peak.lon < -104 ? "West" : regionName(peak.lat, peak.lon)}</b>{" "}
              at <b>{peak.pct}%</b>: {peak.mlcape.toLocaleString()} J/kg of
              instability, {peak.shear} kt of deep shear, {peak.srh3} m²/s² of
              helicity and {peak.pwat}&quot; of moisture.
            </p>
          ) : (
            <p className={s.lead}>Nothing stands out for this day.</p>
          )}
          <ul className={s.bars}>
            {drivers.map(([g, v]) => (
              <li key={g}>
                <span>{g}</span>
                <i>
                  <em style={{ transform: `scaleX(${v / most})` }} />
                </i>
                <b>{v}%</b>
              </li>
            ))}
          </ul>
          <p className={s.muted}>
            Each bar is how much that ingredient pushed the odds up where they
            are highest.
          </p>
        </article>

        <article className={s.card}>
          <h3 className={s.h}>
            <Trophy aria-hidden /> Scoreboard, last 30 days
          </h3>
          {board.some((b) => b.n) ? (
            <ul className={s.score}>
              {board.map((b) => (
                <li key={b.hz}>
                  <span>{HAZARD_NAME[b.hz]}</span>
                  <b>
                    {b.wins} of {b.n}
                  </b>
                  <small>
                    days closer than SPC · error {b.sswx?.toFixed(2)} vs{" "}
                    {b.spc?.toFixed(2)}
                  </small>
                </li>
              ))}
            </ul>
          ) : (
            <p className={s.lead}>
              Scoring starts the morning after the first forecast: each day 1 is
              checked against the storm reports, next to SPC&apos;s morning
              outlook.
            </p>
          )}
          <p className={s.muted}>
            Error is the Brier score (times 1,000, lower is better) over every
            box of the lower 48, a report within 25 miles counting as a hit.
          </p>
        </article>
      </div>

      <p className={s.muted}>
        How it works: gradient boosted trees read the GFS model&apos;s
        instability, shear, helicity, moisture and storm signals for each
        afternoon and evening, plus place and season, and learned from every day
        since March 2021 what SPC&apos;s storm reports showed. Trained{" "}
        {data.o.trained.on}; rebuilt every morning.
      </p>
    </section>
  );
}
