"use client";

import { useEffect, useState } from "react";
import {
  CloudHail,
  ExternalLink,
  Layers,
  MapPin,
  Tornado,
  Wind,
} from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { usePlaces } from "@/features/location/usePlaces";
import { Picker } from "@/features/maps/Section";
import { UsMap, type Swatch } from "@/features/maps/UsMap";
import { RiskCities } from "@/features/maps/RiskCities";
import type { Story } from "@/features/maps/nationalShare";
import type { Hazard } from "@/lib/colors/spc";

import s from "./Spc.module.css";

export type Step = {
  level: number;
  label: string;
  note: string;
  color: string;
  opacity: number;
};

// VIP's seven outlook types, laid out as Overview over a hazard × (likelihood, intensity) grid.
const TYPES: { hazard: Hazard; intensity: boolean; label: string }[] = [
  { hazard: "cat", intensity: false, label: "Overview" },
  { hazard: "torn", intensity: false, label: "Tornado Likelihood" },
  { hazard: "hail", intensity: false, label: "Hail Likelihood" },
  { hazard: "wind", intensity: false, label: "Wind Likelihood" },
  { hazard: "torn", intensity: true, label: "Tornado Intensity" },
  { hazard: "hail", intensity: true, label: "Hail Intensity" },
  { hazard: "wind", intensity: true, label: "Wind Intensity" },
];
const HAZ_ICON = {
  cat: Layers,
  torn: Tornado,
  hail: CloudHail,
  wind: Wind,
} as const;

type Outlook = {
  title: string;
  valid: string | null;
  polys: { c: string; d: string; sig: boolean }[];
  legend: Swatch[];
  top: string | null;
  note?: string | null;
};

// One shared cache for the page, so a tab or day seen once (or warmed below) opens at once.
const CACHE = new Map<string, Promise<unknown>>();
const DONE = new Map<string, unknown>();
function load(url: string) {
  let p = CACHE.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((d) => {
        if (d === null) CACHE.delete(url);
        DONE.set(url, d);
        return d;
      });
    CACHE.set(url, p);
  }
  return p;
}
/** Quietly fetch the other days and types once the page is idle. */
function warm(urls: string[]) {
  const go = () =>
    urls.reduce(
      (p, u) => p.then(() => load(u).then(() => undefined)),
      Promise.resolve(),
    );
  if (typeof window === "undefined") return;
  const ric = (window as { requestIdleCallback?: (f: () => void) => void })
    .requestIdleCallback;
  if (ric) ric(go);
  else setTimeout(go, 600);
}

function useJson<T>(url: string) {
  const [res, setRes] = useState<{ url: string; data: T | null } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    load(url).then((d) => live && setRes({ url, data: d as T | null }));
    return () => {
      live = false;
    };
  }, [url]);
  if (res?.url === url) return { data: res.data, loading: false };
  if (DONE.has(url) && DONE.get(url) !== null)
    return { data: DONE.get(url) as T, loading: false };
  return { data: null, loading: true };
}

/** A color lifted toward white, so even a dark level's edge reads on a dark map. */
function lift(hex: string, k = 0.4) {
  const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  const ch = (v: number) => Math.round(v + (255 - v) * k);
  return `rgb(${ch(n >> 16)}, ${ch((n >> 8) & 255)}, ${ch(n & 255)})`;
}

/** One risk area: soft glow, light wash, bright edge (dashed for general thunder). */
function RiskArea({
  d,
  c,
  sig,
  dashed,
  wash,
}: {
  d: string;
  c: string;
  sig?: boolean;
  dashed?: boolean;
  wash?: number;
}) {
  const edge = lift(c);
  return (
    <g>
      {!dashed && (
        <path
          d={d}
          data-glow=""
          fill="none"
          stroke={edge}
          strokeOpacity={0.35}
          strokeWidth={8}
          strokeLinejoin="round"
        />
      )}
      <path
        d={d}
        fill={c}
        fillOpacity={dashed ? 0.08 : sig ? 0.55 : (wash ?? 0.3)}
        stroke={edge}
        strokeWidth={dashed ? 1.5 : 2.4}
        strokeDasharray={dashed ? "6 5" : undefined}
        strokeLinejoin="round"
      />
      {sig && <path d={d} fill="url(#spc-hatch)" />}
    </g>
  );
}

const Hatch = () => (
  <defs>
    <pattern
      id="spc-hatch"
      width="7"
      height="7"
      patternUnits="userSpaceOnUse"
      patternTransform="rotate(45)"
    >
      <line
        x1="0"
        y1="0"
        x2="0"
        y2="7"
        stroke="#000"
        strokeOpacity="0.55"
        strokeWidth="2.4"
      />
    </pattern>
  </defs>
);

/** Your place, Days 1–8, on VIP's probability scale. */
export function PlaceStrip({
  steps,
  days,
}: {
  steps: Step[];
  days: { d: number; label: string }[];
}) {
  const { active } = usePlaces();
  const url = active
    ? `/api/spc/point?lat=${active.lat}&lon=${active.lon}`
    : "";
  const { data } = useJson<{ days: { day: number; step: number | null }[] }>(
    url || "/api/spc/point",
  );
  if (!active) return null;
  return (
    <section className={s.strip}>
      <p className="eyebrow">
        <MapPin className="mr-1 inline size-3.5" aria-hidden /> {active.label} ·
        next 8 days
      </p>
      <ol>
        {days.map(({ d, label }, i) => {
          const st = data?.days.find((x) => x.day === d)?.step;
          const step = st ? steps[st - 1] : null;
          return (
            <li
              key={d}
              style={{
                ["--c" as string]: step?.color ?? "transparent",
                ["--i" as string]: i,
              }}
            >
              <span>{label === "Tomorrow" ? "Tmrw" : label}</span>
              <i className={step ? s.sw : s.swNone} aria-hidden />
              <b>
                {st === undefined
                  ? "…"
                  : st === null
                    ? "—"
                    : step
                      ? step.level
                      : "0"}
              </b>
            </li>
          );
        })}
      </ol>
      <p className={s.muted}>
        {data
          ? (() => {
              const worst = Math.max(0, ...data.days.map((x) => x.step ?? 0));
              return worst
                ? `Highest this week: ${steps[worst - 1].label} (${steps[worst - 1].note}).`
                : "No severe risk drawn over your place this week.";
            })()
          : "Reading the outlooks…"}
      </p>
    </section>
  );
}

/** SPC Outlook: VIP's seven types for Days 1–2, categorical Day 3, probabilistic Days 4–8. */
export function OutlookView({
  days,
}: {
  days: { d: number; label: string }[];
}) {
  const [day, setDay] = useState(1);
  const [ti, setTi] = useState(0);
  const typesOk = day <= 2;
  const t = typesOk ? TYPES[ti] : TYPES[0];
  const url = `/api/spc/outlook?day=${day}&hazard=${t.hazard}&intensity=${t.intensity ? 1 : 0}`;
  const { data, loading } = useJson<Outlook>(url);
  useEffect(() => {
    if (loading) return;
    const all: string[] = [];
    for (const dd of days.map((x) => x.d))
      for (const ty of dd <= 2 ? TYPES : [TYPES[0]])
        all.push(
          `/api/spc/outlook?day=${dd}&hazard=${ty.hazard}&intensity=${ty.intensity ? 1 : 0}`,
        );
    warm(all);
  }, [loading, days]);
  const href =
    day >= 4
      ? "https://www.spc.noaa.gov/products/exper/day4-8/"
      : `https://www.spc.noaa.gov/products/outlook/day${day}otlk.html`;
  return (
    <div className="grid gap-4">
      <Picker>
        {days.map((x) => (
          <Chip key={x.d} pressed={day === x.d} onClick={() => setDay(x.d)}>
            {x.label}
          </Chip>
        ))}
      </Picker>
      {typesOk ? (
        <div className={s.types} role="group" aria-label="Outlook type">
          {TYPES.map((x, i) => {
            const Icon = HAZ_ICON[x.hazard];
            const [name, kind] =
              x.hazard === "cat"
                ? ["Overview", "All hazards"]
                : x.label.split(" ");
            return (
              <button
                key={x.label}
                type="button"
                aria-pressed={ti === i}
                onClick={() => setTi(i)}
                className={
                  x.hazard === "cat" ? `${s.type} ${s.typeWide}` : s.type
                }
              >
                <Icon aria-hidden />
                <b>{name}</b>
                <small>{kind}</small>
              </button>
            );
          })}
        </div>
      ) : (
        <p className={s.muted}>
          {day === 3
            ? "Day 3 issues a single categorical outlook (no hazard breakdown)."
            : "Days 4-8 show the combined probability of any severe weather (SPC issues one outlook — no hazard breakdown)."}
        </p>
      )}
      <UsMap
        title={data?.title ?? `Day ${day} — ${t.label}`}
        sub={data?.valid}
        legend={data?.legend ?? []}
        status={
          loading
            ? "loading"
            : !data
              ? "error"
              : data.polys.length
                ? "ready"
                : "empty"
        }
        emptyNote={data?.note}
        active={
          data?.polys.length
            ? data.legend[
                Math.max(
                  ...data.polys.map((p) =>
                    data.legend.findIndex((l) => l.color === p.c),
                  ),
                )
              ]?.label
            : null
        }
        file={`sswx-spc-day${day}-${t.hazard}${t.intensity ? "-intensity" : ""}`}
        story={
          data
            ? outlookStory(
                data,
                day,
                days.find((x) => x.d === day)?.label ?? `Day ${day}`,
                t,
              )
            : undefined
        }
        scale
        zoomable
        overlay={
          data && (
            <RiskCities
              areas={data.polys
                .filter((p) => !p.sig)
                .map((p) => ({
                  d: p.d,
                  level: data.legend.findIndex((l) => l.color === p.c),
                }))}
              minLevel={day >= 4 || t.hazard !== "cat" ? 0 : 1}
            />
          )
        }
      >
        <Hatch />
        {data?.polys.map((p, i) => {
          // A broadcast risk map: a light wash inside, a bright glowing edge, and general
          // thunder as a dashed line only.
          const tstm = /thunder/i.test(
            data.legend.find((l) => l.color === p.c)?.label ?? "",
          );
          return <RiskArea key={i} d={p.d} c={p.c} sig={p.sig} dashed={tstm} />;
        })}
      </UsMap>
      <div className={s.row}>
        {data?.top && (
          <span className={s.top}>
            Highest on the map: <b>{data.top}</b>
          </span>
        )}
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={s.link}
        >
          <ExternalLink aria-hidden /> SPC
        </a>
      </div>
      {t.intensity && (
        <p className={s.muted}>
          Intensity shows SPC&apos;s Conditional Intensity Groups: if a tornado,
          hail or damaging wind happens inside a hatched area, SPC expects it to
          be stronger than usual. It is about how strong, not how likely.
        </p>
      )}
    </div>
  );
}

/** What the outlook's share picture says: the highest level drawn, in its own color (W5). */
function outlookStory(
  d: Outlook,
  day: number,
  dayName: string,
  t: (typeof TYPES)[number],
): Story {
  const levels = d.legend.filter((l) => /level \d/i.test(l.label));
  const levelOf = (c: string) => levels.findIndex((l) => l.color === c) + 1;
  const at = Math.max(0, ...d.polys.map((p) => levelOf(p.c)));
  const top = levels[at - 1];
  const word = top?.label.split(" · ")[1];
  const thunder = !top && d.polys.length > 0;
  const what =
    t.hazard === "torn"
      ? "tornadoes"
      : t.hazard === "hail"
        ? "large hail"
        : t.hazard === "wind"
          ? "damaging wind"
          : "severe storms";
  return {
    page: "SPC Outlook",
    color: top?.color,
    dial: {
      frac: at / Math.max(1, levels.length),
      big: String(at),
      small: `of ${levels.length || 5}`,
      kicker: `Highest on the map · ${dayName}`,
    },
    name: top
      ? `Level ${at}${word ? ` · ${word}` : ""}`
      : thunder
        ? "Thunder only"
        : "No risk areas",
    body: !top
      ? (d.note ??
        (thunder
          ? "General thunderstorms are possible, but the Storm Prediction Center expects no severe storms."
          : `The Storm Prediction Center has no risk of ${what} on this map.`))
      : t.intensity
        ? `Inside the shaded area, any ${what} could be stronger than usual. This is how strong, not how likely.`
        : t.hazard === "cat" && day <= 3
          ? "The Storm Prediction Center's severe thunderstorm outlook. Higher levels mean more storms, stronger storms, or both."
          : `The chance of ${what} within about 25 miles of any spot in the shaded area.`,
    // Each hazard's own top level, from the same outlook.
    tiles:
      day <= 2
        ? async () => {
            const all = await Promise.all(
              (["torn", "hail", "wind"] as const).map(
                (h) =>
                  load(
                    `/api/spc/outlook?day=${day}&hazard=${h}&intensity=0`,
                  ) as Promise<(Outlook & { topPct?: number | null }) | null>,
              ),
            );
            return all.flatMap((o, i) =>
              o
                ? [
                    {
                      k: ["Tornado", "Large hail", "Damaging wind"][i],
                      v:
                        o.topPct != null
                          ? `${o.topPct}%`
                          : (o.top?.split(" · ")[0] ?? "None"),
                      sub: o.top ?? "no risk area",
                      color: o.legend.find((l) => l.label === o.top)?.color,
                    },
                  ]
                : [],
            );
          }
        : undefined,
    where: {
      areas: d.polys
        .filter((p) => !p.sig && levelOf(p.c) > 0)
        .map((p) => ({ d: p.d, level: levelOf(p.c) })),
      names: levels.map((l) => l.label.split(" · ")[0]),
    },
    panels: [
      {
        label: "What to do with it",
        bullets: top
          ? [
              "Have two ways to get warnings, one of them loud enough to wake you.",
              "Know where you'd go: the lowest floor, away from windows.",
              "Outlooks are redrawn through the day, so check back before storms arrive.",
            ]
          : [
              "Outlooks are redrawn through the day, so check back if you have plans outside.",
            ],
      },
    ],
    source: "NOAA Storm Prediction Center",
  };
}

type Prob = {
  valid: string | null;
  polys: { c: string; d: string; o: number }[];
  steps: Step[];
  top: number;
  note?: string | null;
};

/** What the storm probability's share picture says (W5). */
function probStory(
  d: Prob,
  day: number,
  days: { d: number; label: string }[],
  steps: Step[],
): Story {
  const st = d.top ? steps[d.top - 1] : null;
  const nameOf = (n: number) =>
    days.find((x) => x.d === n)?.label ?? `Day ${n}`;
  return {
    page: "Storm Probability",
    color: st?.color,
    dial: {
      frac: d.top / steps.length,
      big: String(d.top),
      small: `of ${steps.length}`,
      kicker: `Highest on the map · ${nameOf(day)}`,
    },
    name: st?.label ?? "Quiet",
    body: st
      ? `${st.note}. The chance of a tornado, damaging wind or large hail near any spot in the shaded area.`
      : (d.note ?? "No severe storms are expected in the lower 48."),
    // The days around it, on the same scale.
    tiles: async () => {
      const near = days
        .map((x) => x.d)
        .filter((n) => n !== day)
        .sort((a, b) => Math.abs(a - day) - Math.abs(b - day) || a - b)
        .slice(0, 3)
        .sort((a, b) => a - b);
      const all = await Promise.all(
        near.map((n) => load(`/api/spc/probability?day=${n}`)),
      );
      return (all as (Prob | null)[]).flatMap((o, i) =>
        o
          ? [
              {
                k: nameOf(near[i]),
                v: o.top ? `Level ${o.top}` : "Quiet",
                sub: o.top ? steps[o.top - 1].label : "no risk drawn",
                color: o.top ? steps[o.top - 1].color : undefined,
              },
            ]
          : [],
      );
    },
    where: {
      areas: d.polys.map((p) => ({
        d: p.d,
        level: steps.findIndex((x) => x.color === p.c) + 1,
      })),
      names: steps.map((x) => `Level ${x.level}`),
    },
    panels: [
      {
        label: "Reading the scale",
        bullets: [...steps]
          .reverse()
          .map((x) => `${x.level} · ${x.label}: ${x.note}`),
      },
    ],
    source: "Storm Prediction Center outlooks on SSWX's five-step scale",
  };
}

/** Probability: VIP's five-step severe probability map and scale, Days 1–8. */
export function ProbabilityView({
  days,
  steps,
}: {
  days: { d: number; label: string }[];
  steps: Step[];
}) {
  const [day, setDay] = useState(1);
  const { data, loading } = useJson<Prob>(`/api/spc/probability?day=${day}`);
  useEffect(() => {
    if (!loading) warm(days.map((x) => `/api/spc/probability?day=${x.d}`));
  }, [loading, days]);
  return (
    <div className="grid gap-4">
      <Picker>
        {days.map((x) => (
          <Chip key={x.d} pressed={day === x.d} onClick={() => setDay(x.d)}>
            {x.label}
          </Chip>
        ))}
      </Picker>
      <UsMap
        title={`Severe Weather Probability · Day ${day}`}
        sub={data?.valid}
        legend={steps.map((st) => ({
          label: `${st.level} · ${st.label}`,
          color: st.color,
        }))}
        status={
          loading
            ? "loading"
            : !data
              ? "error"
              : data.polys.length
                ? "ready"
                : "empty"
        }
        emptyNote={data?.note}
        active={
          data?.top
            ? `${steps[data.top - 1].level} · ${steps[data.top - 1].label}`
            : null
        }
        file={`sswx-severe-probability-day${day}`}
        story={data ? probStory(data, day, days, steps) : undefined}
        scale
        zoomable
        overlay={
          data && (
            <RiskCities
              areas={data.polys.map((p) => ({
                d: p.d,
                level: steps.findIndex((st) => st.color === p.c) + 1,
              }))}
              minLevel={2}
            />
          )
        }
      >
        {data?.polys.map((p, i) => (
          <RiskArea key={i} d={p.d} c={p.c} wash={Math.min(0.42, p.o * 0.6)} />
        ))}
      </UsMap>
      <section className={s.scale}>
        <p className="eyebrow">Likelihood Scale</p>
        <ol>
          {[...steps].reverse().map((st, i) => (
            <li
              key={st.level}
              className={data?.top === st.level ? s.now : undefined}
              style={{ ["--c" as string]: st.color, ["--i" as string]: i }}
            >
              <span
                className={s.num}
                style={{ color: st.level >= 4 ? "#fff" : "#101018" }}
              >
                {st.level}
              </span>
              <span>
                <b>{st.label}</b>
                <small>{st.note}</small>
              </span>
            </li>
          ))}
        </ol>
        <p className={s.muted}>
          This is the probability of <strong>any</strong> severe weather
          (tornado, damaging wind, or large hail) within about 25 miles of a
          point — not the categorical risk level. Days 1–3 come from the SPC
          categorical outlook, folded onto this five-level scale: General
          Thunder is 1, Marginal 2, Slight 3, Enhanced 4, and Moderate and High
          both reach 5. Days 4–8 use the SPC probabilistic any-severe outlook,
          cut at the same percentages the SPC uses to draw those categories, so
          a 15% day on Day 6 reads the same as a Slight risk on Day 1.
        </p>
      </section>
    </div>
  );
}
