"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { BarChart3, Map as MapIcon, MoonStar, Telescope } from "lucide-react";
import { HomeTabs } from "@/features/news/HomeTabs";
import { usePlaces } from "@/features/location/usePlaces";
import { pick, type Colors } from "@/lib/colors/pick";
import { lit } from "@/lib/colors/lit";
import { fresh, hourAt } from "@/lib/sky/hours";
import type { SkyGrid } from "@/lib/sky/gridCore";
import { MoonSphere } from "@/components/sky/MoonSphere";
import {
  moonIllumination,
  moonTimes,
  nightWindow,
  sunPosition,
} from "@/lib/sky/astro";
import {
  bandOf,
  bestRun,
  skyScore,
  SKY_APERTURE,
  SKY_BANDS,
  type SkyHour,
} from "@/lib/sky/score";
import s from "./Stars.module.css";

// Hour by Hour (its chart and scrubber) loads when its tab opens.
const Hours = dynamic(() => import("./Hours").then((m) => m.Hours), {
  loading: () => <p className={s.muted}>Loading…</p>,
});

const SkyMap = dynamic(() => import("./SkyMap").then((m) => m.SkyMap), {
  loading: () => <div className="aspect-[16/10] animate-pulse rounded-2xl" />,
});
const DarkSpots = dynamic(
  () => import("./DarkSpots").then((m) => m.DarkSpots),
  { ssr: false },
);
const Targets = dynamic(() => import("./Targets").then((m) => m.Targets), {
  loading: () => <p className={s.muted}>Loading…</p>,
});

type Grid = SkyGrid;
type Hourly = Record<string, (number | null)[]> & { time: string[] };
const now = () => Date.now();
const hr = (d: Date) => d.toLocaleTimeString("en-US", { hour: "numeric" });
const hm = (d: Date | null) =>
  d
    ? d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    : "–";

function useJson<T>(url: string | null) {
  const [res, setRes] = useState<{ url: string; d: T | "error" } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: T) => live && setRes({ url, d }))
      .catch(() => live && setRes({ url, d: "error" }));
    return () => {
      live = false;
    };
  }, [url]);
  return url && res?.url === url ? res.d : null;
}

/**
 * The forecast from our server, or straight from Open-Meteo in this browser when the server
 * can't get a current one (Open-Meteo rate-limits Vercel's shared addresses; bug 171). The
 * browser asks from the viewer's own address, so it still works for everyone.
 */
function useSkyHere(place: { lat: number; lon: number } | null) {
  const url = place
    ? `/api/sky/here?lat=${place.lat.toFixed(2)}&lon=${place.lon.toFixed(2)}`
    : null;
  const server = useJson<{ hourly: Hourly }>(url);
  const ok =
    server && server !== "error" && fresh(server.hourly as never, now());
  const direct = useJson<unknown>(
    place && server && !ok
      ? `https://api.open-meteo.com/v1/forecast?latitude=${place.lat.toFixed(2)}&longitude=${place.lon.toFixed(2)}&hourly=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,relative_humidity_2m,precipitation,visibility&forecast_days=3&timezone=GMT`
      : null,
  );
  if (ok) return server;
  if (!server || !direct) return null;
  const h = direct !== "error" && (direct as { hourly?: Hourly }).hourly;
  return h ? { hourly: h } : ("error" as const);
}

const GRID_KEY = "sswx-sky-grid";

/** The national grid; built in this browser (code loaded only then) when the server can't. */
function useSkyGrid(): Grid | "error" | null {
  const server = useJson<Grid>("/api/sky/grid");
  const ok = server && server !== "error" && !!server.t0;
  // A grid this browser built in the last hour (so repeat visits spend no more calls).
  const [kept] = useState<Grid | null>(() => {
    try {
      const k = JSON.parse(localStorage.getItem(GRID_KEY) ?? "null") as {
        at: number;
        g: Grid;
      } | null;
      return k && now() - k.at < 3600_000 && k.g.t0 ? k.g : null;
    } catch {
      return null;
    }
  });
  const [built, setBuilt] = useState<Grid | "error" | null>(null);
  useEffect(() => {
    if (!server || ok || kept) return;
    let live = true;
    import("@/lib/sky/gridCore")
      .then(async (m) => {
        const p = m.gridPoints();
        const r = await fetch(m.skyUrl(p.lats, p.lons));
        if (!r.ok) throw new Error(String(r.status));
        const g = m.buildGrid(m.hourlies(await r.json()), now());
        if (!g.t0) throw new Error("empty");
        try {
          localStorage.setItem(GRID_KEY, JSON.stringify({ at: now(), g }));
        } catch {
          /* storage full or blocked: it just isn't kept */
        }
        if (live) setBuilt(g);
      })
      .catch(() => live && setBuilt("error"));
    return () => {
      live = false;
    };
  }, [server, ok, kept]);
  if (ok) return server;
  if (!server) return null;
  return kept ?? built;
}

type ScoredHour = SkyHour & { f: ReturnType<typeof skyScore> };

/** The first dark night in the hours given: its best run at 60+ and its peak hour. */
function nightOf(hours: ScoredHour[], place: { lat: number; lon: number }) {
  const dark = hours.filter(
    (h) => sunPosition(h.at, place.lat, place.lon).altitude < -12,
  );
  const first: ScoredHour[] = [];
  for (const h of dark) {
    if (
      first.length &&
      h.at.getTime() - first[first.length - 1].at.getTime() > 3600_000
    )
      break;
    first.push(h);
  }
  return {
    best: bestRun(first, 60),
    peak: first.reduce<ScoredHour | null>(
      (b, h) => (!b || h.score > b.score ? h : b),
      null,
    ),
  };
}

/** What the map's share card says about your night, when you have a place. */
export function nightCard(
  hours: ScoredHour[],
  place: { lat: number; lon: number; label: string } | null,
  c: (k: string) => string,
) {
  if (!place || !hours.length) return null;
  const { best, peak } = nightOf(hours, place);
  if (!peak) return null;
  const band = bandOf(peak.score);
  const at = new Date(now());
  const n = nightWindow(place.lat, place.lon, at);
  const ill = moonIllumination(at);
  return {
    place: place.label,
    score: peak.score,
    band: band.label,
    color: c(band.key),
    read: `${best ? `Good skies ${hr(best.start)}–${hr(best.end)} (${best.hours} hours at 60+). ` : `Peaks around ${hr(peak.at)}. `}${peak.f.limiting ? `Holding it back: ${peak.f.limiting.label.toLowerCase()}, ${peak.f.limiting.detail}.` : "Nothing is holding it back."}`,
    tiles: [
      { k: "Dark from", v: hm(n.darkStart) },
      { k: "Dark until", v: hm(n.darkEnd) },
      { k: "Moon", v: `${Math.round(ill.fraction * 100)}% lit` },
    ],
  };
}

/** Star Gazing Forecast: your night, the national map, and what to point at. */
export function StarsView({ colors }: { colors: Colors }) {
  const skyGrid = useSkyGrid();
  const c = (k: string) =>
    pick(
      colors,
      `sky:${k}`,
      [...SKY_BANDS, ...SKY_APERTURE].find((b) => b.key === k)?.color ??
        "#ffffff",
    );
  const { active } = usePlaces();
  const [picked, setPicked] = useState<{ lat: number; lon: number } | null>(
    null,
  );
  const place = picked
    ? {
        ...picked,
        label: `${picked.lat.toFixed(1)}°, ${picked.lon.toFixed(1)}°`,
      }
    : active
      ? { lat: active.lat, lon: active.lon, label: active.label }
      : null;
  const here = useSkyHere(place);
  const hours = useMemo<
    (SkyHour & { f: ReturnType<typeof skyScore> })[]
  >(() => {
    if (!place || !here || here === "error") return [];
    const h = here.hourly;
    const from = Math.floor(now() / 3600_000) * 3600_000;
    return h.time
      .map((t, i) => {
        const at = hourAt(t);
        const f = skyScore({
          at,
          lat: place.lat,
          lon: place.lon,
          cloud: h.cloud_cover[i] ?? 50,
          low: h.cloud_cover_low[i],
          mid: h.cloud_cover_mid[i],
          high: h.cloud_cover_high[i],
          rh: h.relative_humidity_2m[i] ?? 60,
          precip: h.precipitation[i] ?? 0,
          vis: h.visibility[i],
        });
        return { at, score: f.score, f };
      })
      .filter((x) => x.at.getTime() >= from)
      .slice(0, 36);
  }, [here, place?.lat, place?.lon]); // eslint-disable-line react-hooks/exhaustive-deps -- the point is the input

  return (
    <div className="grid gap-4">
      {place ? (
        <Tonight
          place={place}
          hours={hours}
          state={here}
          c={c}
          picked={!!picked}
          onReset={() => setPicked(null)}
        />
      ) : (
        <p className={s.card}>
          Set your location on the Homepage, or tap the map, to see your night
          hour by hour.
        </p>
      )}
      <HomeTabs
        label="Star gazing"
        tabs={[
          {
            id: "sg-map",
            label: "Map",
            icon: <MapIcon aria-hidden />,
            panel: (
              <SkyMap
                g={skyGrid}
                c={c}
                onPick={setPicked}
                night={() => nightCard(hours, place, c)}
              />
            ),
          },
          {
            id: "sg-dark",
            label: "Dark Spots",
            icon: <MoonStar aria-hidden />,
            panel: place ? (
              <DarkSpots place={place} />
            ) : (
              <p className={s.muted}>Pick a place first.</p>
            ),
          },
          {
            id: "sg-hours",
            label: "Hour by Hour",
            icon: <BarChart3 aria-hidden />,
            panel: (
              <Hours
                hours={hours}
                c={c}
                night={() => nightCard(hours, place, c)}
              />
            ),
          },
          {
            id: "sg-targets",
            label: "Targets",
            icon: <Telescope aria-hidden />,
            panel: place ? (
              <Targets lat={place.lat} lon={place.lon} c={c} />
            ) : (
              <p className={s.muted}>Pick a place first.</p>
            ),
          },
        ]}
      />
      <p className={s.foot}>
        Score = darkness × cloud (low, middle and high layers weighed) × moon ×
        air (humidity, haze, rain), from Open-Meteo model forecasts and computed
        sun and moon positions. Star positions from SIMBAD.
      </p>
    </div>
  );
}

function Tonight({
  place,
  hours,
  state,
  c,
  picked,
  onReset,
}: {
  place: { lat: number; lon: number; label: string };
  hours: (SkyHour & { f: ReturnType<typeof skyScore> })[];
  state: unknown;
  c: (k: string) => string;
  picked: boolean;
  onReset: () => void;
}) {
  const sky = useMemo(() => {
    const at = new Date(now());
    const n = nightWindow(place.lat, place.lon, at);
    const ill = moonIllumination(at);
    const mt = [0, 1].map((d) =>
      moonTimes(new Date(at.getTime() + d * 86400_000), place.lat, place.lon),
    );
    const next = (k: "rise" | "set") =>
      mt.map((m) => m[k]).find((t) => t && t > at) ?? null;
    return { at, n, ill, rise: next("rise"), set: next("set") };
  }, [place.lat, place.lon]);
  const { best, peak } = nightOf(hours, place);
  const band = peak ? bandOf(peak.score) : null;
  return (
    <section className={s.tonight}>
      <div className={s.head}>
        <div>
          <p className={s.eyebrow}>Tonight · {place.label}</p>
          {state === "error" ? (
            <p className={s.muted}>
              The sky forecast isn&apos;t answering right now.
            </p>
          ) : !state ? (
            <p className={s.muted}>Reading the sky…</p>
          ) : peak && band ? (
            <h2>
              Best {peak.score}{" "}
              <span style={{ color: lit(c(band.key)) }}>{band.label}</span>
            </h2>
          ) : (
            <h2>No dark hours tonight</h2>
          )}
        </div>
        {picked && (
          <button type="button" className={s.reset} onClick={onReset}>
            Back to my place
          </button>
        )}
      </div>
      {peak && (
        <p className={s.read}>
          {best
            ? `Good skies ${hr(best.start)}–${hr(best.end)} (${best.hours} hours at 60+). `
            : `Peaks around ${hr(peak.at)}. `}
          {peak.f.limiting
            ? `Holding it back: ${peak.f.limiting.label.toLowerCase()}, ${peak.f.limiting.detail}.`
            : "Nothing is holding it back."}
        </p>
      )}
      {peak && (
        <div className={s.factors}>
          {peak.f.factors.map((f) => (
            <div key={f.key}>
              <span>{f.label}</span>
              <i>
                <b style={{ transform: `scaleX(${f.value})` }} />
              </i>
              <small>{f.detail}</small>
            </div>
          ))}
        </div>
      )}
      <div className={s.moonRow}>
        <MoonSphere
          at={sky.at}
          illum={sky.ill.fraction}
          waxing={sky.ill.waxing}
          size={96}
          label={`The moon tonight: ${sky.ill.name}, ${Math.round(sky.ill.fraction * 100)}% lit`}
        />
        <p>
          <b>{sky.ill.name}</b>
          <span>
            {Math.round(sky.ill.fraction * 100)}% lit, shown as it looks from
            Earth right now.
          </span>
        </p>
      </div>
      <dl className={s.times}>
        <div>
          <dt>Dark from</dt>
          <dd>{hm(sky.n.darkStart)}</dd>
        </div>
        <div>
          <dt>Dark until</dt>
          <dd>{hm(sky.n.darkEnd)}</dd>
        </div>
        <div>
          <dt>Moon</dt>
          <dd>
            {sky.ill.emoji} {Math.round(sky.ill.fraction * 100)}%
          </dd>
        </div>
        <div>
          <dt>Moonrise / set</dt>
          <dd>
            {hm(sky.rise)} / {hm(sky.set)}
          </dd>
        </div>
      </dl>
    </section>
  );
}
