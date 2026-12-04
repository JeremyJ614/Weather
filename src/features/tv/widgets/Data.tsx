"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePlaces } from "@/features/location/usePlaces";
import { mountGlobe, type GlobeApi } from "@/features/globe/mount";
import { moonPhases, nightWindow, seasonEvents } from "@/lib/sky/astro";
import { nextShowers } from "@/lib/sky/showers";
import { targetsTonight, USABLE_ALTITUDE } from "@/lib/sky/deep-sky";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed } from "../core";
import w from "./Widgets.module.css";

const FALLBACK = { lat: 39.1, lon: -94.58 };
const hm = (d: Date) =>
  d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const md = (d: Date) =>
  d.toLocaleDateString([], { month: "short", day: "numeric" });

function Box({ head, children }: { head: string; children: React.ReactNode }) {
  return (
    <div className={w.box}>
      <div className={w.head}>{head}</div>
      {children}
    </div>
  );
}

/** City Snowfall (Winter Center): the cities with the most snow in the next week. */
export function Snow() {
  const colors = useColors();
  const { data } = useFeed<{
    cities: { city: string; total: number }[] | null;
  }>("/api/tv/widgets?w=snow", 1_800_000);
  const top = [...(data?.cities ?? [])]
    .sort((a, b) => b.total - a.total)
    .slice(0, 5);
  if (!data) return null;
  return (
    <Box head="City snowfall · next 7 days">
      <div className={w.rows}>
        {top.length === 0 || top[0].total < 0.1 ? (
          <span className={w.muted}>No snow in the big cities this week</span>
        ) : (
          top.map((c) => (
            <div key={c.city} className={w.row}>
              <span>{c.city}</span>
              <b style={{ color: tvc(colors, "tv:w:snow") }}>
                {c.total.toFixed(1)}&quot;
              </b>
            </div>
          ))
        )}
      </div>
    </Box>
  );
}

/** The SSWXCon score over the last 48 hours. */
export function Trend() {
  const colors = useColors();
  const { data } = useFeed<{ snaps: { at: string; total: number }[] }>(
    "/api/tv/widgets?w=trend",
    900_000,
  );
  const s = data?.snaps ?? [];
  if (s.length < 2) return null;
  const max = Math.max(30, ...s.map((x) => x.total));
  const pts = s
    .map((x, i) => `${(i / (s.length - 1)) * 300},${70 - (x.total / max) * 64}`)
    .join(" ");
  const last = s[s.length - 1].total;
  const first = s[0].total;
  return (
    <Box head="SSWXCon · last 48 hours">
      <svg
        viewBox="0 0 300 74"
        className={w.spark}
        aria-label={`SSWXCon trend, now ${Math.round(last)}`}
      >
        <polyline points={`0,74 ${pts} 300,74`} className={w.area} />
        <polyline points={pts} className={w.line} />
      </svg>
      <div className={w.row}>
        <span className={w.muted}>Now {Math.round(last)}</span>
        <b
          style={{
            color: tvc(colors, last >= first ? "tv:w:up" : "tv:w:down"),
          }}
        >
          {last >= first ? "▲" : "▼"} {Math.abs(Math.round(last - first))}
        </b>
      </div>
    </Box>
  );
}

const REGIONS = [
  ["nw", "NW"],
  ["sw", "SW"],
  ["np", "N Plains"],
  ["sp", "S Plains"],
  ["mw", "Midwest"],
  ["se", "SE"],
  ["ne", "NE"],
] as const;
const CATS = ["TSTM", "MRGL", "SLGT", "ENH", "MDT", "HIGH"];

/** Weather Patterns' 7-day outlook by region, as a lit grid. */
export function Regions() {
  const colors = useColors();
  const CAT_C = CATS.map((_, i) => tvc(colors, `tv:w:cat:${i}`));
  const { data } = useFeed<{
    days:
      | {
          day: number;
          date: string;
          kind: "cat" | "prob";
          cells: Record<string, string | number | null>;
        }[]
      | null;
  }>("/api/tv/widgets?w=regions", 1_800_000);
  const days = data?.days ?? [];
  if (!days.length) return null;
  const cell = (v: string | number | null, kind: "cat" | "prob") => {
    if (v == null || v === "") return null;
    if (kind === "cat") {
      const i = CATS.indexOf(String(v));
      return i < 0 ? null : CAT_C[i];
    }
    const p = Number(v);
    return p >= 30 ? CAT_C[4] : p >= 15 ? CAT_C[3] : p > 0 ? CAT_C[2] : null;
  };
  return (
    <Box head="Severe outlook · 7 days by region">
      <div
        className={w.grid}
        style={{ gridTemplateColumns: `auto repeat(${days.length}, 1fr)` }}
      >
        <span />
        {days.map((d) => (
          <span key={d.day} className={w.muted}>
            {new Date(`${d.date}T12:00:00Z`).toLocaleDateString([], {
              weekday: "narrow",
              timeZone: "UTC",
            })}
          </span>
        ))}
        {REGIONS.map(([id, label]) => (
          <div key={id} className={w.gridRow}>
            <span>{label}</span>
            {days.map((d) => {
              const c = cell(d.cells[id] ?? null, d.kind);
              return (
                <i
                  key={d.day}
                  style={
                    c ? { background: c, boxShadow: `0 0 8px ${c}` } : undefined
                  }
                />
              );
            })}
          </div>
        ))}
      </div>
    </Box>
  );
}

type Ev = {
  id: string;
  kind: string;
  title: string;
  place: string;
  level: number;
};

/** Earth Watch: the five most severe events on Earth right now. */
export function Earth() {
  const colors = useColors();
  const LV = [0, 1, 2, 3, 4, 5].map((i) => tvc(colors, `tv:w:lv:${i}`));
  const { data } = useFeed<{ events: Ev[] }>("/api/earth-watch", 900_000);
  const top = [...(data?.events ?? [])]
    .sort((a, b) => b.level - a.level)
    .slice(0, 5);
  if (!top.length) return null;
  return (
    <Box head="Earth Watch · most severe now">
      <div className={w.rows}>
        {top.map((e) => (
          <div key={e.id} className={w.row}>
            <span>
              <i
                className={w.dot}
                style={{ background: LV[e.level] ?? LV[0] }}
              />
              {e.title}
            </span>
            <b style={{ color: LV[e.level] ?? LV[0] }}>L{e.level}</b>
          </div>
        ))}
      </div>
    </Box>
  );
}

/** A small spinning globe with no frame at all (Planet Pulse dots + map, or the Jet Stream). */
export function makeGlobe(kind: "pulse" | "jet") {
  function MiniGlobe() {
    const el = useRef<HTMLDivElement>(null);
    useEffect(() => {
      const box = el.current;
      if (!box) return;
      let api: GlobeApi | null = null;
      let gone = false;
      mountGlobe(box, {
        globe: kind,
        look: kind === "jet" ? "map" : "merge",
        level: "jet",
        lat: 28,
        lon: -96,
        // The whole sphere floating on its own: no names, no backdrop.
        dist: 4.6,
        labels: false,
        spin: 0.8,
        pixelRatio: Math.min(devicePixelRatio || 1, 1.5),
      })
        .then((a) => (gone ? a.dispose() : (api = a)))
        .catch(() => {});
      return () => {
        gone = true;
        api?.dispose();
      };
    }, []);
    return (
      <div
        ref={el}
        className={w.globe}
        aria-label={kind === "jet" ? "Jet stream globe" : "Planet Pulse globe"}
      />
    );
  }
  return MiniGlobe;
}

/** Astronomy's Sky Calendar: the next moon phases, meteor showers and the next solstice or equinox. */
export function SkyCal() {
  const colors = useColors();
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setNow(new Date()), 0);
    return () => clearTimeout(t);
  }, []);
  const items = useMemo(() => {
    if (!now) return [];
    const out: { at: Date; label: string; c: string }[] = [];
    for (const p of moonPhases(now, 4))
      out.push({ at: p.at, label: p.name, c: tvc(colors, "tv:w:moon") });
    for (const m of nextShowers(now, 3))
      out.push({
        at: m.at,
        label: `${m.name} peak`,
        c: tvc(colors, "tv:w:meteor"),
      });
    const ev = [
      ...seasonEvents(now.getFullYear()),
      ...seasonEvents(now.getFullYear() + 1),
    ].find((e) => e.at > now);
    if (ev)
      out.push({ at: ev.at, label: ev.name, c: tvc(colors, "tv:w:season") });
    return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, 5);
  }, [now, colors]);
  if (!items.length) return null;
  return (
    <Box head="Sky calendar">
      <div className={w.rows}>
        {items.map((x) => (
          <div key={x.label + x.at.getTime()} className={w.row}>
            <span>
              <i className={w.dot} style={{ background: x.c }} />
              {x.label}
            </span>
            <b>{md(x.at)}</b>
          </div>
        ))}
      </div>
    </Box>
  );
}

/** Star Gazing's targets: tonight's best objects from the viewer's saved place. */
export function Targets() {
  const { active } = usePlaces();
  const p = active ?? FALLBACK;
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setNow(Date.now()), 0);
    return () => clearTimeout(t);
  }, []);
  const list = useMemo(() => {
    if (!now) return null;
    const n = nightWindow(p.lat, p.lon, new Date(now));
    if (!n.darkStart || !n.darkEnd) return null;
    return targetsTonight(p.lat, p.lon, n.darkStart, n.darkEnd)
      .filter((t) => t.peakAltitude >= USABLE_ALTITUDE)
      .sort((a, b) => b.peakAltitude - a.peakAltitude)
      .slice(0, 5);
  }, [p.lat, p.lon, now]);
  if (!list?.length) return null;
  return (
    <Box head="Tonight's sky targets">
      <div className={w.rows}>
        {list.map((t) => (
          <div key={t.object.id} className={w.row}>
            <span>{t.object.name}</span>
            <b className={w.muted}>
              {Math.round(t.peakAltitude)}° {t.compass} · {hm(t.peakAt)}
            </b>
          </div>
        ))}
      </div>
    </Box>
  );
}
