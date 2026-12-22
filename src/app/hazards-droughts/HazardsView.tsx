"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CalendarRange,
  Droplets,
  Map as MapIcon,
  MapPin,
  PlugZap,
  Sun,
} from "lucide-react";
import { withLive } from "@/features/live/Live";
import { HomeTabs } from "@/features/news/HomeTabs";
import { GeoMap } from "@/features/hazards/GeoMap";
import { UsMap } from "@/features/maps/UsMap";
import { RiskCities } from "@/features/maps/RiskCities";
import { WarnPolys } from "@/features/maps/WarnPolys";
import dynamic from "next/dynamic";
import { usePlaces } from "@/features/location/usePlaces";
import { pick, type Colors } from "@/lib/colors/pick";
import type { Hazard, Here } from "@/lib/hazards/data";
import { HAZ_KINDS, USDM } from "@/lib/hazards/style";
import s from "./Hazards.module.css";
import { inColors } from "@/lib/colors/cv";

const OutageMap = dynamic(
  () => import("@/features/hazards/OutageMap").then((m) => m.OutageMap),
  { ssr: false },
);

// The CPC drought outlook sits on its own tab: loaded when that tab opens (speed budget).
const Outlook = dynamic(
  () => import("@/features/outlooks/CpcPanel").then((m) => m.Outlook),
  { ssr: false },
);

type Trend = {
  week: string;
  d0: number;
  d1: number;
  d2: number;
  d3: number;
  d4: number;
}[];
const day = (d: string | null) =>
  d
    ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      })
    : "";
const span = (h: Pick<Hazard, "start" | "end">) =>
  h.start && h.end && h.start !== h.end
    ? `${day(h.start)} – ${day(h.end)}`
    : day(h.start);
const week = (w: string | null) =>
  w
    ? new Date(
        `${w.slice(0, 4)}-${w.slice(4, 6)}-${w.slice(6, 8)}T12:00:00Z`,
      ).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      })
    : "";

/** Hazards & Droughts: your area, live alerts and CPC hazards, power outages, the Drought Monitor and its outlook. */
export function HazardsView({
  hazards,
  national,
  trend,
  colors,
}: {
  hazards: Hazard[] | null;
  national: { week: string | null; pct: number[] } | null;
  trend: Trend;
  colors: Colors;
}) {
  const hc = (k: string) =>
    pick(colors, `haz:${k}`, HAZ_KINDS[k]?.color ?? HAZ_KINDS.other.color);
  const dc = (i: number) => pick(colors, `usdm:${i}`, USDM[i].color);
  return (
    <div className="grid gap-4">
      <YourArea hc={hc} dc={dc} />
      <HomeTabs
        label="Hazards"
        tabs={[
          {
            id: "haz-map",
            label: "Hazards Map",
            icon: <MapIcon aria-hidden />,
            panel: <HazardMap list={hazards} hc={hc} />,
          },
          {
            id: "haz-outages",
            label: "Power Outages",
            icon: <PlugZap aria-hidden />,
            panel: <OutageMap colors={colors} />,
          },
          {
            id: "haz-drought",
            label: "Drought Monitor",
            icon: <Sun aria-hidden />,
            panel: <DroughtMonitor national={national} trend={trend} dc={dc} />,
          },
          {
            id: "haz-outlook",
            label: "Drought Outlook",
            icon: <CalendarRange aria-hidden />,
            panel: <Outlook ids={["dm", "ds"]} />,
          },
        ]}
      />
      <p className={s.foot}>
        Sources: NOAA Climate Prediction Center hazards outlooks (updated
        weekdays), the U.S. Drought Monitor (National Drought Mitigation Center,
        USDA and NOAA; updated Thursdays for the week ending Tuesday) and CPC
        drought outlooks.
      </p>
    </div>
  );
}

function YourArea({
  hc,
  dc,
}: {
  hc: (k: string) => string;
  dc: (i: number) => string;
}) {
  const { active } = usePlaces();
  const key = active ? `${active.lat},${active.lon}` : "";
  const [res, setRes] = useState<{ key: string; d: Here | "error" } | null>(
    null,
  );
  useEffect(() => {
    if (!active) return;
    let live = true;
    fetch(`/api/hazards/here?lat=${active.lat}&lon=${active.lon}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Here) => live && setRes({ key, d }))
      .catch(() => live && setRes({ key, d: "error" }));
    return () => {
      live = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- key is the place

  if (!active)
    return (
      <p className={s.card}>
        Set your location on the Homepage to see the hazards and drought where
        you live.
      </p>
    );
  const d = res?.key === key ? res.d : null;
  if (d === "error")
    return (
      <p className={s.card}>
        Your area&apos;s hazards aren&apos;t available right now.
      </p>
    );
  const latest = d && d !== null ? d.stateWeeks[0] : undefined;
  const old = d ? d.stateWeeks.at(-1) : undefined;
  const dry = (w?: { d: number[] }) =>
    w ? w.d.slice(1).reduce((a, x) => a + x, 0) : 0;
  return (
    <section className={s.card}>
      <p className={s.place}>
        <MapPin aria-hidden /> {active.label}
      </p>
      {!d ? (
        <p className={s.muted}>Checking your area…</p>
      ) : (
        <>
          <div
            className={s.status}
            style={{
              ["--c" as string]: d.dm == null ? "var(--line)" : dc(d.dm),
            }}
          >
            <b>{d.dm == null ? "No drought" : USDM[d.dm].label}</b>
            <span>
              {d.dm == null
                ? "Not dry on this week's Drought Monitor"
                : `${USDM[d.dm].code} on this week's Drought Monitor`}
            </span>
          </div>
          {d.hazards.length ? (
            <ul className={s.list}>
              {d.hazards.map((h) => (
                <li key={h.id} style={{ ["--c" as string]: hc(h.kind) }}>
                  <i />
                  <span>
                    <b>{h.label}</b>
                    <small>
                      {span(h)} ·{" "}
                      {h.period === "3-7"
                        ? "3–7 day outlook"
                        : "8–14 day outlook"}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={s.muted}>
              No CPC hazards over your area in the next two weeks.
            </p>
          )}
          {latest && d.state && (
            <div className="grid gap-1.5">
              <p className={s.small}>
                {d.state}: {Math.round(dry(latest))}% in drought (D1 or worse)
                {old && old !== latest
                  ? `, ${dry(latest) > dry(old) + 0.5 ? "up" : dry(latest) < dry(old) - 0.5 ? "down" : "about even"} from ${Math.round(dry(old))}% on ${week(old.week)}`
                  : ""}
              </p>
              <div
                className={s.stack}
                role="img"
                aria-label={`${d.state} drought by category`}
              >
                {latest.d.map((v, i) => (
                  <i
                    key={i}
                    style={{ flexGrow: v, background: dc(i) }}
                    title={`${USDM[i].code} ${v}%`}
                  />
                ))}
                <i style={{ flexGrow: latest.none, background: "var(--bg)" }} />
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function HazardMap({
  list,
  hc,
}: {
  list: Hazard[] | null;
  hc: (k: string) => string;
}) {
  const [period, setPeriod] = useState<"now" | "3-7" | "8-14">("now");
  const [picked, setPicked] = useState<Record<string, unknown> | null>(null);
  const filter = useMemo(
    () => ["==", ["get", "period"], period] as never,
    [period],
  );
  // One row per hazard type: the earliest start to the latest end across its areas.
  const shown = Object.values(
    (list ?? [])
      .filter((h) => h.period === period)
      .reduce<Record<string, Hazard & { areas: number }>>((acc, h) => {
        const a = acc[h.label];
        acc[h.label] = a
          ? {
              ...a,
              start: [a.start, h.start].filter(Boolean).sort()[0] ?? null,
              end: [a.end, h.end].filter(Boolean).sort().at(-1) ?? null,
              areas: a.areas + 1,
            }
          : { ...h, areas: 1 };
        return acc;
      }, {}),
  ).sort((a, b) => (a.start ?? "").localeCompare(b.start ?? ""));
  return (
    <div className="grid gap-3" data-embed-part>
      <div className="flex gap-1.5" role="group" aria-label="Outlook period">
        {(["now", "3-7", "8-14"] as const).map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={period === p}
            onClick={() => (setPeriod(p), setPicked(null))}
            className={s.pill}
          >
            {p === "now"
              ? "Active alerts"
              : p === "3-7"
                ? "Days 3–7"
                : "Days 8–14"}
          </button>
        ))}
      </div>
      {period === "now" ? (
        <ActiveAlerts />
      ) : (
        <>
          <div className="relative">
            <GeoMap
              url="/api/hazards/map?layer=cpc"
              label="CPC hazards outlook map"
              when={period === "3-7" ? "Days 3 to 7" : "Days 8 to 14"}
              legend={{
                items: [
                  ...new Map(shown.map((h) => [h.label, hc(h.kind)])),
                ].slice(0, 12),
              }}
              filter={filter}
              onPick={setPicked}
            />
            {picked && (
              <button
                type="button"
                onClick={() => setPicked(null)}
                className={s.pop}
              >
                <b>{String(picked.label)}</b>
                <span>
                  {span({
                    start: (picked.start as string) ?? null,
                    end: (picked.end as string) ?? null,
                  })}
                </span>
              </button>
            )}
          </div>
          {list === null ? (
            <p className={s.muted}>
              CPC&apos;s hazards outlook isn&apos;t answering right now.
            </p>
          ) : shown.length ? (
            <ul className={s.list}>
              {shown.map((h) => (
                <li key={h.id} style={{ ["--c" as string]: hc(h.kind) }}>
                  <i />
                  <span>
                    <b>{h.label}</b>
                    <small>
                      {span(h)}
                      {h.areas > 1 ? ` · ${h.areas} areas` : ""}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={s.muted}>
              No hazards outlooked for days {period === "3-7" ? "3–7" : "8–14"}.
            </p>
          )}
        </>
      )}
    </div>
  );
}

type Layer = {
  polys: { c: string; d: string }[];
  legend: { label: string; color: string }[];
};
/** A layer fetched in the browser, with when it arrived. */
function useLayerJson(url: string | null) {
  const [d, setD] = useState<{
    url: string;
    v: Layer | "error";
    at: number;
  } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    // NOAA's map service stumbles now and then; two quiet retries before saying so.
    const get = (n: number): Promise<Layer> =>
      fetch(inColors(url))
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .catch(() =>
          n > 0 && live
            ? new Promise<Layer>((ok) => setTimeout(ok, 2500 * (3 - n))).then(
                () => get(n - 1),
              )
            : Promise.reject(),
        );
    get(2)
      .then((v: Layer) => live && setD({ url, v, at: Date.now() }))
      .catch(() => live && setD({ url, v: "error", at: Date.now() }));
    return () => {
      live = false;
    };
  }, [url]);
  return url && d?.url === url ? d : null;
}

/** weather.gov's national map, drawn natively: every watch, warning and advisory by area. */
function ActiveAlerts({
  view,
}: {
  view?: { x: number; y: number; w: number };
}) {
  const got = useLayerJson("/api/warnings/map");
  const m = got?.v ?? null;
  const ok = m && m !== "error" ? m : null;
  return (
    <div className="grid gap-3">
      <UsMap
        title="Watches, warnings & advisories"
        sub={
          got
            ? new Date(got.at).toLocaleString("en-US", {
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })
            : "Loading…"
        }
        legend={ok?.legend ?? []}
        status={!m ? "loading" : m === "error" ? "error" : "ready"}
        file="sswx-active-alerts"
        view={view}
      >
        {ok && <WarnPolys polys={ok.polys} page="hazards" />}
      </UsMap>
      <p className={s.muted}>
        Every National Weather Service watch, warning and advisory in effect,
        colored as weather.gov colors them. Tap Zoom &amp; pan to look closer;
        the Warnings &amp; Reports page has each one&apos;s full text.
      </p>
    </div>
  );
}

function DroughtMonitor({
  national,
  trend,
  dc,
}: {
  national: { week: string | null; pct: number[] } | null;
  trend: Trend;
  dc: (i: number) => string;
}) {
  const max = Math.max(1, ...trend.map((t) => t.d0));
  const first = trend[0];
  const last = trend.at(-1);
  const [past, setPast] = useState<string | null>(null);
  return (
    <div className="grid gap-3">
      <DroughtMap dc={dc} week={past} />
      <DroughtHistory dc={dc} onWeek={setPast} />
      {national && (
        <section className={s.card}>
          <h3>
            <Droplets aria-hidden /> The country this week
            {national.week ? ` · ${week(national.week)}` : ""}
          </h3>
          {USDM.map((d, i) => (
            <div
              key={d.code}
              className={s.bar}
              style={{ ["--c" as string]: dc(i) }}
            >
              <span>{i === 4 ? d.code : `${d.code}+`}</span>
              <i>
                <em style={{ transform: `scaleX(${national.pct[i] / 100})` }} />
              </i>
              <b>{national.pct[i].toFixed(1)}%</b>
            </div>
          ))}
          <p className={s.small}>
            Share of the lower 48 in each category or worse.
          </p>
        </section>
      )}
      {trend.length > 2 && first && last && (
        <section className={s.card}>
          <h3>Last {trend.length} weeks</h3>
          <svg
            viewBox="0 0 300 100"
            className="w-full"
            role="img"
            aria-label="Drought trend"
          >
            {(["d0", "d1", "d2", "d3", "d4"] as const).map((k, i) => (
              <polygon
                key={k}
                fill={dc(i)}
                fillOpacity={0.85}
                points={[
                  "0,100",
                  ...trend.map(
                    (t, j) =>
                      `${(j * 300) / (trend.length - 1)},${100 - (t[k] / max) * 92}`,
                  ),
                  "300,100",
                ].join(" ")}
              />
            ))}
          </svg>
          <p className={s.small}>
            In drought (D1+): {last.d1.toFixed(1)}%,{" "}
            {last.d1 > first.d1 + 0.5
              ? "up"
              : last.d1 < first.d1 - 0.5
                ? "down"
                : "about even"}{" "}
            from {first.d1.toFixed(1)}% on {week(first.week)}.
          </p>
        </section>
      )}
    </div>
  );
}

type HWeek = {
  w: string;
  d0: number;
  d1: number;
  d2: number;
  d3: number;
  d4: number;
};

/** "Most drought since…" for a week: the last earlier week that was as dry or drier. */
export function worstSince(rows: HWeek[], i: number) {
  const v = rows[i]?.d1 ?? 0;
  for (let j = i - 1; j >= 0; j -= 1)
    if (rows[j]!.d1 >= v) return { kind: "since" as const, j };
  return { kind: "record" as const, j: -1 };
}

/** W5-9: drag back through every week since 2000 and see this drought against the worst. */
function DroughtHistory({
  dc,
  onWeek,
}: {
  dc: (i: number) => string;
  onWeek: (w: string | null) => void;
}) {
  const [rows, setRows] = useState<HWeek[] | null>(null);
  const [i, setI] = useState(-1);
  useEffect(() => {
    let live = true;
    fetch(inColors("/api/hazards/map?layer=usdm-history"))
      .then((r) => (r.ok ? r.json() : []))
      .then((v: HWeek[]) => {
        if (!live) return;
        setRows(v);
        setI(v.length - 1);
      })
      .catch(() => live && setRows([]));
    return () => {
      live = false;
    };
  }, []);
  // Ask for the map once the slider rests, not on every step of a drag.
  useEffect(() => {
    if (!rows?.length || i < 0) return;
    const t = setTimeout(
      () => onWeek(i === rows.length - 1 ? null : rows[i]!.w),
      220,
    );
    return () => clearTimeout(t);
  }, [i, rows, onWeek]);
  if (!rows?.length) return null;
  const cur = rows[i] ?? rows[rows.length - 1]!;
  const peak = rows.reduce((a, r) => (r.d1 > a.d1 ? r : a), rows[0]!);
  const ws = worstSince(rows, i);
  const yrs =
    ws.kind === "since"
      ? (Date.parse(iso(cur.w)) - Date.parse(iso(rows[ws.j]!.w))) / 3.156e10
      : 0;
  const top = Math.max(1, ...rows.map((r) => r.d0));
  const W = 600;
  const x = (k: number) => (k * W) / (rows.length - 1);
  const area = (k: keyof Omit<HWeek, "w">) =>
    [
      "0,60",
      ...rows.map(
        (r, j) => `${x(j).toFixed(1)},${(60 - (r[k] / top) * 56).toFixed(1)}`,
      ),
      `${W},60`,
    ].join(" ");
  return (
    <section className={`${s.card} ${s.hist}`}>
      <h3>
        <Droplets aria-hidden /> 25 years of drought
      </h3>
      <p className={s.histNow}>
        <b>{week(cur.w)}</b>
        <span>{cur.d1.toFixed(1)}% in drought</span>
        <em data-kind={ws.kind} key={cur.w}>
          {ws.kind === "record"
            ? "Most drought on record since 2000"
            : yrs >= 1
              ? `Most drought since ${week(rows[ws.j]!.w)}`
              : cur.w === peak.w
                ? "The record"
                : `Record: ${peak.d1.toFixed(0)}% on ${week(peak.w)}`}
        </em>
      </p>
      <svg
        viewBox={`0 0 ${W} 60`}
        className="w-full"
        preserveAspectRatio="none"
        aria-hidden
      >
        {(["d0", "d1", "d2", "d3", "d4"] as const).map((k, n) => (
          <polygon key={k} points={area(k)} fill={dc(n)} fillOpacity={0.85} />
        ))}
        <line x1={x(i)} x2={x(i)} y1={0} y2={60} className={s.histCursor} />
      </svg>
      <input
        type="range"
        min={0}
        max={rows.length - 1}
        value={i}
        onChange={(e) => setI(Number(e.target.value))}
        aria-label="Drought Monitor week"
        aria-valuetext={`${week(cur.w)}, ${cur.d1.toFixed(1)}% in drought`}
        className={s.histRange}
      />
      <div className={s.histAxis}>
        <span>{rows[0]!.w.slice(0, 4)}</span>
        <button type="button" onClick={() => setI(rows.indexOf(peak))}>
          Jump to the record
        </button>
        <button type="button" onClick={() => setI(rows.length - 1)}>
          This week
        </button>
      </div>
    </section>
  );
}
const iso = (w: string) => `${w.slice(0, 4)}-${w.slice(4, 6)}-${w.slice(6, 8)}`;

type DLayer = {
  week: string | null;
  polys: { dm: number; c: string; d: string }[];
};

/** The Drought Monitor on the national map: clean category fills under the state lines. */
function DroughtMap({
  dc,
  view,
  title = "U.S. Drought Monitor",
  week: past,
}: {
  dc: (i: number) => string;
  view?: { x: number; y: number; w: number };
  title?: string;
  /** A past week (YYYYMMDD) from the 25 year scrubber; null for this week. */
  week?: string | null;
}) {
  const [d, setD] = useState<DLayer | "error" | null>(null);
  useEffect(() => {
    let live = true;
    fetch(
      inColors(
        past
          ? `/api/hazards/map?layer=usdm&week=${past}`
          : "/api/hazards/map?layer=usdm&shape=albers",
      ),
    )
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((v: DLayer) => live && setD(v))
      .catch(() => live && setD("error"));
    return () => {
      live = false;
    };
  }, [past]);
  const ok = d && d !== "error" ? d : null;
  return (
    <UsMap
      title={title}
      sub={ok?.week ? week(ok.week) : null}
      legend={USDM.map((x, i) => ({
        label: `${x.code} ${x.label}`,
        color: dc(i),
      }))}
      status={!d ? "loading" : d === "error" ? "error" : "ready"}
      file="sswx-drought-monitor"
      view={view}
      active={
        ok?.polys.length
          ? (() => {
              const w = Math.max(...ok.polys.map((p) => p.dm));
              return `${USDM[w].code} ${USDM[w].label}`;
            })()
          : null
      }
      overlay={
        ok && (
          <RiskCities
            areas={ok.polys.map((p) => ({ d: p.d, level: p.dm }))}
            minLevel={2}
            max={4}
          />
        )
      }
    >
      {ok?.polys.map((p, i) => (
        <path
          key={i}
          d={p.d}
          fill={dc(p.dm)}
          fillOpacity={0.88}
          stroke={dc(p.dm)}
          strokeWidth={0.6}
          strokeLinejoin="round"
        />
      ))}
    </UsMap>
  );
}

/** The page, with its newest numbers (lib/pages/live). */
export const HazardsLive = withLive(HazardsView, "The hazards feed");
