"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { LocateFixed, Orbit, Sparkles } from "lucide-react";
import { HomeTabs } from "@/features/news/HomeTabs";
import { usePlaces } from "@/features/location/usePlaces";
import { pick, type Colors } from "@/lib/colors/pick";
import { compassPoint } from "@/lib/sky/astro";
import { hourAt } from "@/lib/sky/hours";
import { brightWord, passScore } from "@/lib/sky/passInfo";
import type { Pass, Tle } from "@/lib/sky/passes";
import { SAT_COLORS } from "@/lib/sky/satStyle";
import { SkyDome } from "./SkyDome";
import s from "./Passes.module.css";

type Orbits = typeof import("@/lib/sky/passes");

const DotGlobe = dynamic(() => import("./DotGlobe").then((m) => m.DotGlobe), {
  ssr: false,
  loading: () => <div className={s.globeWait} />,
});

const STATIONS = [25544, 48274, 20580];
const DAYS = 10;
const OKC = { lat: 35.47, lon: -97.52, label: "Oklahoma City" };
const MI = 0.621371;

type Place = { lat: number; lon: number; label: string };
type Hourly = { time: string[]; cloud_cover: (number | null)[] };

const day = (t: number) =>
  new Date(t).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
const hm = (t: number) =>
  new Date(t).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
const mins = (ms: number) => {
  const m = Math.round(ms / 60_000);
  return m < 1 ? "under a minute" : `${m} min`;
};

function countdown(ms: number) {
  if (ms <= 0) return "Now";
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const sec = Math.floor((ms % 60_000) / 1000);
  if (d) return `${d}d ${h}h ${m}m`;
  if (h) return `${h}h ${m}m ${String(sec).padStart(2, "0")}s`;
  return `${m}m ${String(sec).padStart(2, "0")}s`;
}

/** Ticks once a second (for the countdown and the live numbers). */
function useNow(every = 1000) {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setT(Date.now()), every);
    return () => clearInterval(id);
  }, [every]);
  return t;
}

/** Clouds by hour for the place (our cached Open-Meteo route), or null when it can't answer. */
function useClouds(place: Place) {
  const url = `/api/sky/here?lat=${place.lat.toFixed(2)}&lon=${place.lon.toFixed(2)}`;
  const [res, setRes] = useState<{ url: string; h: Hourly | null } | null>(
    null,
  );
  useEffect(() => {
    let live = true;
    fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(
        (d: { hourly?: Hourly }) =>
          live && setRes({ url, h: d.hourly ?? null }),
      )
      .catch(() => live && setRes({ url, h: null }));
    return () => {
      live = false;
    };
  }, [url]);
  return useMemo(() => {
    const h = res?.url === url ? res.h : null;
    if (!h?.time) return null;
    const m = new Map<number, number>();
    h.time.forEach((t, i) => {
      const v = h.cloud_cover?.[i];
      if (v != null) m.set(hourAt(t).getTime(), v);
    });
    return m;
  }, [res, url]);
}

const cloudAt = (m: Map<number, number> | null, t: number) =>
  m?.get(Math.round(t / 3_600_000) * 3_600_000) ?? null;

/**
 * Space Station & Satellite Passes: when the space stations fly over where you are, which of
 * those you can see by eye (and how well, with the clouds), the station live on a globe, each
 * pass drawn on your sky, and the brightest satellites going over tonight.
 */
export function PassesView({ colors }: { colors: Colors }) {
  const c = (k: string) =>
    pick(
      colors,
      `sat:${k}`,
      SAT_COLORS.find((x) => x.key === k)?.color ?? "#ffffff",
    );
  const { active } = usePlaces();
  const [mine, setMine] = useState<Place | null>(null);
  const [locating, setLocating] = useState(false);
  const place: Place =
    mine ??
    (active ? { lat: active.lat, lon: active.lon, label: active.label } : OKC);

  const [tles, setTles] = useState<Tle[] | "error" | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/sky/sats")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { sats: Tle[] }) => live && setTles(d.sats))
      .catch(() => live && setTles("error"));
    return () => {
      live = false;
    };
  }, []);

  const clouds = useClouds(place);
  const now = useNow();
  // Passes are worked out again when the place changes or every ten minutes.
  const epoch = Math.floor(now / 600_000);

  // The orbit math (satellite.js) loads after the page has drawn.
  const [orb, setOrb] = useState<Orbits | null>(null);
  useEffect(() => {
    let on = true;
    void import("@/lib/sky/passes").then((m) => on && setOrb(m));
    return () => {
      on = false;
    };
  }, []);

  const station = useMemo(() => {
    if (!orb || !Array.isArray(tles)) return null;
    const from = epoch * 600_000 - 15 * 60_000;
    return STATIONS.flatMap((id) => {
      const t = tles.find((x) => x.id === id);
      return t
        ? orb.passes(t, place, from, from + DAYS * 86_400_000, { min: 10 })
        : [];
    }).sort((a, b) => a.rise.t - b.rise.t);
  }, [orb, tles, place.lat, place.lon, epoch]); // eslint-disable-line react-hooks/exhaustive-deps -- the point is the input

  // The bright satellites tonight: worked out a few at a time so the page stays smooth.
  const [bright, setBright] = useState<{ key: string; list: Pass[] } | null>(
    null,
  );
  const brightKey = `${place.lat.toFixed(2)},${place.lon.toFixed(2)},${Math.floor(epoch / 3)}`;
  useEffect(() => {
    if (!orb || !Array.isArray(tles)) return;
    const list = tles.filter((t) => !STATIONS.includes(t.id));
    const from = Date.now();
    const to = from + 18 * 3_600_000;
    const out: Pass[] = [];
    let i = 0;
    let timer = 0;
    const run = () => {
      const end = Math.min(list.length, i + 12);
      for (; i < end; i++) {
        for (const p of orb.passes(list[i], place, from, to, {
          min: 25,
          step: 60_000,
          detail: 15_000,
        }))
          if (p.seen) out.push(p);
      }
      if (i < list.length) timer = window.setTimeout(run, 0);
      else
        setBright({
          key: brightKey,
          list: out
            .sort((a, b) => (a.seen?.from ?? 0) - (b.seen?.from ?? 0))
            .slice(0, 14),
        });
    };
    timer = window.setTimeout(run, 50);
    return () => clearTimeout(timer);
  }, [orb, tles, brightKey]); // eslint-disable-line react-hooks/exhaustive-deps -- the key holds the place

  const [daylight, setDaylight] = useState(false);
  const [follow, setFollow] = useState(true);
  const [sel, setSel] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const keyOf = (p: Pass) => `${p.id}-${p.rise.t}`;

  const upcoming = (station ?? []).filter((p) => p.set.t > now);
  const nextIss =
    upcoming.find((p) => p.id === 25544 && p.seen && p.seen.to > now) ?? null;
  const shown = upcoming.filter((p) => daylight || p.seen);
  const all = [...upcoming, ...(bright?.key === brightKey ? bright.list : [])];
  const chosen =
    all.find((p) => keyOf(p) === sel) ?? nextIss ?? shown[0] ?? null;

  const iss = Array.isArray(tles)
    ? tles.find((t) => t.id === 25544)
    : undefined;
  const rec = useMemo(() => (orb && iss ? orb.satrec(iss) : null), [orb, iss]);
  const live = orb && rec ? orb.under(rec, now) : null;
  const speed = orb && rec ? orb.speedOf(rec, now) : null;

  const locate = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setMine({
          lat: p.coords.latitude,
          lon: p.coords.longitude,
          label: "Your location",
        });
        setLocating(false);
      },
      () => setLocating(false),
      { maximumAge: 600_000, timeout: 10_000 },
    );
  };

  const badge = (p: Pass) => {
    if (!p.seen) return null;
    const cloud = cloudAt(clouds, p.seen.from);
    const score = passScore(p, cloud);
    const k =
      score >= 70
        ? "great"
        : score >= 50
          ? "good"
          : score >= 30
            ? "fair"
            : "poor";
    const word = { great: "Great", good: "Good", fair: "Fair", poor: "Poor" }[
      k
    ];
    return { score, cloud, color: c(k), word };
  };

  const row = (p: Pass) => {
    const b = badge(p);
    const on = chosen && keyOf(chosen) === keyOf(p);
    const w = p.seen;
    return (
      <li key={keyOf(p)}>
        <button
          type="button"
          className={s.row}
          data-on={on || undefined}
          onClick={() => setSel(keyOf(p))}
        >
          <span className={s.when}>
            <b>{day(w?.from ?? p.rise.t)}</b>
            <span>{hm(w?.from ?? p.rise.t)}</span>
          </span>
          <span className={s.what}>
            <b>{p.name}</b>
            <span>
              {w
                ? `${compassPoint(w.az0)} to ${compassPoint(w.az1)} · up to ${Math.round(p.peak.el)}° · ${mins(w.to - w.from)}`
                : `Daylight or in shadow · up to ${Math.round(p.peak.el)}°`}
              {brightWord(p.mag) && w ? ` · ${brightWord(p.mag)}` : ""}
            </span>
          </span>
          {b ? (
            <span
              className={s.badge}
              style={{ color: b.color, borderColor: b.color }}
            >
              {b.word}
            </span>
          ) : (
            <span className={s.badge}>Not visible</span>
          )}
        </button>
      </li>
    );
  };

  const hero = nextIss ? badge(nextIss) : null;

  return (
    <div className="grid gap-4">
      <section className={s.hero} aria-live="polite">
        <div className={s.place}>
          <span>
            Passes over <b>{place.label}</b>
          </span>
          <button
            type="button"
            className={s.locate}
            onClick={locate}
            disabled={locating}
          >
            <LocateFixed aria-hidden size={14} />{" "}
            {locating ? "Finding you…" : "Use my location"}
          </button>
        </div>
        {tles === "error" ? (
          <p className={s.note}>
            The orbit feed (CelesTrak) isn&apos;t answering right now, so passes
            can&apos;t be worked out. Try again in a few minutes.
          </p>
        ) : !station ? (
          <p className={s.note}>Working out the orbits…</p>
        ) : nextIss && nextIss.seen ? (
          <>
            <p className={s.eyebrow}>
              Next International Space Station pass you can see
            </p>
            <p className={s.count}>
              {nextIss.seen.from <= now
                ? "Overhead now"
                : countdown(nextIss.seen.from - now)}
            </p>
            <p className={s.lead}>
              {day(nextIss.seen.from)} at {hm(nextIss.seen.from)}: look{" "}
              {compassPoint(nextIss.seen.az0)}, it climbs to{" "}
              {Math.round(nextIss.peak.el)}° and fades{" "}
              {compassPoint(nextIss.seen.az1)} after{" "}
              {mins(nextIss.seen.to - nextIss.seen.from)}.
            </p>
            <div className={s.tiles}>
              <div>
                <span>Highest</span>
                <b>{Math.round(nextIss.peak.el)}°</b>
              </div>
              <div>
                <span>Brightness</span>
                <b>{brightWord(nextIss.mag) ?? "Bright"}</b>
              </div>
              <div>
                <span>Clouds</span>
                <b>
                  {hero?.cloud == null
                    ? "No forecast yet"
                    : `${Math.round(hero.cloud)}%`}
                </b>
              </div>
              <div>
                <span>Chance to see it</span>
                <b style={{ color: hero?.color }}>
                  {hero ? `${hero.word} · ${hero.score}` : "–"}
                </b>
              </div>
            </div>
          </>
        ) : (
          <p className={s.note}>
            No International Space Station pass you can see by eye from here in
            the next {DAYS} days (it&apos;s crossing in daylight or in
            Earth&apos;s shadow). Turn on daylight passes below to see every
            crossing.
          </p>
        )}
      </section>

      <section className={s.card}>
        <div className={s.cardHead}>
          <h2>
            <Orbit aria-hidden size={16} /> Space station live
          </h2>
          <label className={s.toggle}>
            <input
              type="checkbox"
              checked={follow}
              onChange={(e) => setFollow(e.target.checked)}
            />{" "}
            Follow it
          </label>
        </div>
        <div className={s.globe}>
          <DotGlobe rec={rec} home={place} color={c} follow={follow} />
        </div>
        <div className={s.tiles}>
          <div>
            <span>Over</span>
            <b>
              {live
                ? `${Math.abs(live.lat).toFixed(1)}°${live.lat >= 0 ? "N" : "S"} ${Math.abs(live.lon).toFixed(1)}°${live.lon >= 0 ? "E" : "W"}`
                : "–"}
            </b>
          </div>
          <div>
            <span>Height</span>
            <b>{live ? `${Math.round(live.km * MI)} mi` : "–"}</b>
          </div>
          <div>
            <span>Speed</span>
            <b>
              {speed
                ? `${Math.round(speed * MI * 3600).toLocaleString()} mph`
                : "–"}
            </b>
          </div>
          <div>
            <span>Laps a day</span>
            <b>{rec ? ((rec.no * 1440) / (2 * Math.PI)).toFixed(1) : "–"}</b>
          </div>
        </div>
        <p className={s.key}>
          <i style={{ background: c("track") }} /> Path ahead{" "}
          <i style={{ background: c("past") }} /> Path behind{" "}
          <i style={{ borderColor: c("foot") }} className={s.ring} /> Seen from
          inside this circle <i style={{ background: c("home") }} /> You
        </p>
      </section>

      {chosen && (
        <section className={s.card}>
          <div className={s.cardHead}>
            <h2>Your sky: {chosen.name}</h2>
            <span className={s.muted}>{day(chosen.rise.t)}</span>
          </div>
          <SkyDome pass={chosen} color={c} />
        </section>
      )}

      <HomeTabs
        label="Passes"
        tabs={[
          {
            id: "sat-stations",
            label: "Space stations",
            icon: <Orbit aria-hidden />,
            panel: (
              <div className="grid gap-3">
                <label className={s.toggle}>
                  <input
                    type="checkbox"
                    checked={daylight}
                    onChange={(e) => setDaylight(e.target.checked)}
                  />{" "}
                  Show passes you can&apos;t see too (daylight or Earth&apos;s
                  shadow)
                </label>
                {!station ? (
                  <p className={s.muted}>Working out the orbits…</p>
                ) : shown.length ? (
                  <>
                    <ul className={s.list}>
                      {(more ? shown : shown.slice(0, 10)).map(row)}
                    </ul>
                    {shown.length > 10 && (
                      <button
                        type="button"
                        className={s.locate}
                        onClick={() => setMore((m) => !m)}
                      >
                        {more
                          ? "Show fewer"
                          : `Show all ${shown.length} passes`}
                      </button>
                    )}
                  </>
                ) : (
                  <p className={s.muted}>
                    No visible passes of the space stations or Hubble in the
                    next {DAYS} days.
                  </p>
                )}
                <p className={s.muted}>
                  The International Space Station, China&apos;s Tiangong and the
                  Hubble Space Telescope for the next {DAYS} days. A pass is
                  visible when it&apos;s in sunlight while your sky is dark and
                  it climbs 10° or more.
                </p>
              </div>
            ),
          },
          {
            id: "sat-bright",
            label: "Bright satellites tonight",
            icon: <Sparkles aria-hidden />,
            panel: (
              <div className="grid gap-3">
                {bright?.key !== brightKey ? (
                  <p className={s.muted}>
                    Checking about 150 of the brightest satellites…
                  </p>
                ) : bright.list.length ? (
                  <ul className={s.list}>{bright.list.map(row)}</ul>
                ) : (
                  <p className={s.muted}>
                    None of the brightest satellites climb 25° or more while you
                    can see them in the next 18 hours.
                  </p>
                )}
                <p className={s.muted}>
                  The 18 hours ahead, from CelesTrak&apos;s list of the
                  brightest satellites; passes that climb 25° or more while lit
                  and in a dark sky.
                </p>
              </div>
            ),
          },
        ]}
      />
      <p className={s.muted}>
        Orbits from CelesTrak, refreshed every 6 hours. Clouds from Open-Meteo.
      </p>
    </div>
  );
}
