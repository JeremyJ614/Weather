"use client";

import { useEffect, useMemo, useState, type ComponentProps } from "react";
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
import { RiskArea, SigHatch } from "@/features/maps/RiskArea";
import { RiskCities } from "@/features/maps/RiskCities";
import { HomeTabs } from "@/features/news/HomeTabs";
import type { Story } from "@/features/maps/nationalShare";
import { useToday } from "@/lib/client/useToday";
import { inColors } from "@/lib/colors/cv";
import { dayTabs, type Hazard } from "@/lib/colors/spc";
import { GAME_TZ } from "@/lib/game/score";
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
  /** `l` is the level's place in the legend. */
  polys: { c: string; d: string; sig: boolean; l: number }[];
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
    p = fetch(inColors(url))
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
const SETS = new Set<string>();
/**
 * Once the page is idle, fetches every other day and type in one answer (it used to be 20) and
 * files each under its own address, so tapping one opens it at once.
 */
function warm(feed: string, urlOf: (key: string) => string) {
  if (typeof window === "undefined" || SETS.has(feed)) return;
  SETS.add(feed);
  const go = () => {
    fetch(inColors(`${feed}?set=all`))
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(({ maps }: { maps: Record<string, unknown> }) => {
        for (const [key, map] of Object.entries(maps)) {
          const url = urlOf(key);
          if (DONE.get(url)) continue;
          DONE.set(url, map);
          CACHE.set(url, Promise.resolve(map));
        }
      })
      // Each map still loads on its own when it's tapped.
      .catch(() => SETS.delete(feed));
  };
  const ric = (window as { requestIdleCallback?: (f: () => void) => void })
    .requestIdleCallback;
  if (ric) ric(go);
  else setTimeout(go, 600);
}

const outlookUrl = (day: number | string, hazard: string, intensity: unknown) =>
  `/api/spc/outlook?day=${day}&hazard=${hazard}&intensity=${Number(intensity) ? 1 : 0}`;
const outlookKey = (key: string) => {
  const [day, hazard, intensity] = key.split("|");
  return outlookUrl(day, hazard, intensity);
};
const probUrl = (day: number | string) => `/api/spc/probability?day=${day}`;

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

/** SPC's own word for each outlook level, under the owner's names. */
const SPC_WORD = [
  "general thunderstorms",
  "SPC Marginal",
  "SPC Slight",
  "SPC Enhanced",
  "SPC Moderate",
  "SPC High",
];

/**
 * Your place, Days 1–8. It reads like the map under it: the outlook's own levels and colors on
 * SPC Outlook, the five-step scale on Probability, so an edit to either shows here too (bug 464).
 */
function PlaceStrip({
  steps,
  levels,
  days,
  outlook,
}: {
  steps: Step[];
  levels: Swatch[];
  days: { d: number; label: string }[];
  outlook: boolean;
}) {
  const { active } = usePlaces();
  const url = active
    ? `/api/spc/point?lat=${active.lat}&lon=${active.lon}`
    : "";
  const { data } = useJson<{
    days: { day: number; step: number | null; cat: number | null }[];
  }>(url || "/api/spc/point");
  if (!active) return null;
  /** A day's color, number and place in line; null when nothing is drawn there. */
  const at = (x: { step: number | null; cat: number | null }) =>
    outlook
      ? x.cat === null || !levels[x.cat]
        ? null
        : { color: levels[x.cat].color, n: x.cat, rank: x.cat + 1 }
      : x.step
        ? { color: steps[x.step - 1].color, n: x.step, rank: x.step }
        : null;
  const top = (data?.days ?? [])
    .map(at)
    .reduce((a, b) => ((b?.rank ?? 0) > (a?.rank ?? 0) ? b : a), null);
  return (
    <section className={s.strip}>
      <p className="eyebrow">
        <MapPin className="mr-1 inline size-3.5" aria-hidden /> {active.label} ·
        next 8 days
      </p>
      <ol>
        {days.map(({ d, label }, i) => {
          const x = data?.days.find((y) => y.day === d);
          const v = x ? at(x) : null;
          return (
            <li
              key={d}
              style={{
                ["--c" as string]: v?.color ?? "transparent",
                ["--i" as string]: i,
              }}
            >
              <span>{label === "Tomorrow" ? "Tmrw" : label}</span>
              <i className={v ? s.sw : s.swNone} aria-hidden />
              <b>
                {!x
                  ? "…"
                  : x.step === null
                    ? "—"
                    : !v
                      ? "0"
                      : outlook && !v.n
                        ? "T"
                        : v.n}
              </b>
            </li>
          );
        })}
      </ol>
      <p className={s.muted}>
        {!data
          ? "Reading the outlooks…"
          : !top
            ? "No severe risk drawn over your place this week."
            : outlook
              ? `Highest this week: ${levels[top.n].label} (${SPC_WORD[top.n]}).${top.n ? "" : " T is thunder without severe storms."}`
              : `Highest this week: ${steps[top.n - 1].label} (${steps[top.n - 1].note}).`}
      </p>
    </section>
  );
}

/** The eight days' names, from the phone's own date (`built`: the date the page was made with). */
function useDays(built: string) {
  const today = useToday(built, GAME_TZ);
  return useMemo(() => dayTabs(Date.parse(`${today}T12:00:00Z`)), [today]);
}

/** The strip over the page's tabs: it follows whichever map is open. */
export function SpcTabs({
  steps,
  levels,
  built,
  tabs,
}: {
  steps: Step[];
  /** The outlook's six levels, thunder first, in the owner's colors. */
  levels: Swatch[];
  built: string;
  tabs: ComponentProps<typeof HomeTabs>["tabs"];
}) {
  const days = useDays(built);
  const [tab, setTab] = useState(tabs[0].id);
  return (
    <div className="grid gap-5">
      <PlaceStrip
        steps={steps}
        levels={levels}
        days={days}
        outlook={tab === "spc-outlook"}
      />
      <HomeTabs variant="vortex" label="SPC" tabs={tabs} onChange={setTab} />
    </div>
  );
}

/** SPC Outlook: VIP's seven types for Days 1–2, categorical Day 3, probabilistic Days 4–8. */
export function OutlookView({ built }: { built: string }) {
  const days = useDays(built);
  const [day, setDay] = useState(1);
  const [ti, setTi] = useState(0);
  const typesOk = day <= 2;
  const t = typesOk ? TYPES[ti] : TYPES[0];
  const url = outlookUrl(day, t.hazard, t.intensity);
  const { data, loading } = useJson<Outlook>(url);
  useEffect(() => {
    if (!loading) warm("/api/spc/outlook", outlookKey);
  }, [loading]);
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
            ? data.legend[Math.max(...data.polys.map((p) => p.l))]?.label
            : null
        }
        file={`sswx-spc-day${day}-${t.hazard}${t.intensity ? "-intensity" : ""}`}
        counties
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
                .map((p) => ({ d: p.d, level: p.l }))}
              minLevel={day >= 4 || t.hazard !== "cat" ? 0 : 1}
            />
          )
        }
      >
        <SigHatch />
        {data?.polys.map((p, i) => (
          <RiskArea
            key={i}
            d={p.d}
            c={p.c}
            sig={p.sig}
            // General thunder is a pale wash inside a dashed line: not a severe level.
            dashed={/thunder/i.test(data.legend[p.l]?.label ?? "")}
          />
        ))}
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
  // The numbered levels; what comes before them is general thunder, or an intensity map's
  // plain risk area.
  const levels = d.legend.filter((l) => /(level|intensity) \d/i.test(l.label));
  const levelOf = (i: number) => i - (d.legend.length - levels.length) + 1;
  const at = Math.max(0, ...d.polys.map((p) => levelOf(p.l)));
  const top = levels[at - 1];
  const word = top?.label.split(" · ")[1];
  const drawn = !top && d.polys.length > 0;
  const thunder = drawn && t.hazard === "cat";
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
      ? `${t.intensity ? "Intensity" : "Level"} ${at}${word ? ` · ${word}` : ""}`
      : thunder
        ? "Thunder only"
        : drawn
          ? "Usual strength"
          : "No risk areas",
    body: !top
      ? (d.note ??
        (thunder
          ? "General thunderstorms are possible, but the Storm Prediction Center expects no severe storms."
          : drawn
            ? `There is a risk of ${what} in the shaded area, but nothing says it would be stronger than usual.`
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
                  load(outlookUrl(day, h, 0)) as Promise<
                    (Outlook & { topPct?: number | null }) | null
                  >,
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
        .filter((p) => (t.intensity || !p.sig) && levelOf(p.l) > 0)
        .map((p) => ({ d: p.d, level: levelOf(p.l) })),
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
  /** `l` is the step (1–5). */
  polys: { c: string; d: string; o: number; l: number }[];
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
      const all = await Promise.all(near.map((n) => load(probUrl(n))));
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
      areas: d.polys.map((p) => ({ d: p.d, level: p.l })),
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
  built,
  steps,
}: {
  built: string;
  steps: Step[];
}) {
  const days = useDays(built);
  const [day, setDay] = useState(1);
  const { data, loading } = useJson<Prob>(probUrl(day));
  useEffect(() => {
    if (!loading) warm("/api/spc/probability", probUrl);
  }, [loading]);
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
        counties
        story={data ? probStory(data, day, days, steps) : undefined}
        scale
        zoomable
        overlay={
          data && (
            <RiskCities
              areas={data.polys.map((p) => ({ d: p.d, level: p.l }))}
              minLevel={2}
            />
          )
        }
      >
        {data?.polys.map((p, i) => (
          <RiskArea key={i} d={p.d} c={p.c} dashed={p.l === 1} />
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
