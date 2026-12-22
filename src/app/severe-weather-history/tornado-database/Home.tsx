"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "@/components/IntentLink";
import { usePlaces } from "@/features/location/usePlaces";
import type { Colors } from "@/lib/colors/pick";
import { pick } from "@/lib/colors/pick";
import { EF_COLORS } from "@/lib/colors/ef";
import { TDB } from "@/lib/tornado/view";
import { UsMap, loadBase } from "@/features/maps/UsMap";
import type { GeoIn } from "@/features/maps/geoWork";
import { ask, pathsUrl } from "../HistoryView";
import { Search, whereIs } from "./Search";
import s from "./Tornado.module.css";

type Track = {
  d: string;
  ef: string;
  date: string;
  st: string;
  miles: number;
  deaths: number;
};
type View = { x: number; y: number; w: number };
type Pick = { slug: string; label: string; n: number; top: number };
const EF = ["EFU", "EF0", "EF1", "EF2", "EF3", "EF4", "EF5"];

/**
 * The Tornado Database's front page: the region around the saved place, with every surveyed
 * tornado path of the last two years in that state only, then the search, then counties to
 * open (owner's Weather list #42, item 2).
 */
export function TornadoHome({
  colors,
  views,
  famous,
  year,
}: {
  colors: Colors;
  views: Record<string, View>;
  famous: Pick[];
  year: number;
}) {
  const { active } = usePlaces();
  const [st, setSt] = useState<string | null>(null);
  // The place whose state is known, or known to have none (outside the US).
  const [placed, setPlaced] = useState<string | null>(null);
  const here = active ? `${active.lat},${active.lon}` : null;
  const [mine, setMine] = useState<Pick | null>(null);
  const [busiest, setBusiest] = useState<Pick[]>([]);
  const [tracks, setTracks] = useState<Track[] | null | "error">(null);
  const c = (ef: string) => pick(colors, `ef:${ef}`, EF_COLORS[ef]);

  useEffect(() => {
    if (!active) return;
    let off = false;
    whereIs(active.lat, active.lon).then((r) => {
      if (off) return;
      setPlaced(`${active.lat},${active.lon}`);
      if (!r?.county) return;
      setSt(r.county.st);
      setMine(r.county);
      setBusiest(r.busiest ?? []);
    });
    return () => {
      off = true;
    };
  }, [active]);

  useEffect(() => {
    let off = false;
    ask<{ tracks: Track[] }>(pathsUrl(year))
      .then((j) => !off && setTracks(j.tracks))
      .catch(() => !off && setTracks("error"));
    return () => {
      off = true;
    };
  }, [year]);

  // The state's own outline, lit, so the eye finds it in the region.
  const [outline, setOutline] = useState<string | null>(null);
  useEffect(() => {
    if (!st) return;
    let off = false;
    loadBase()
      .then((b) => {
        if (!off) setOutline(b.states.find((x) => x.id === st)?.d ?? null);
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [st]);
  const mineTracks = useMemo(
    () =>
      Array.isArray(tracks) ? tracks.filter((t) => !st || t.st === st) : [],
    [tracks, st],
  );
  const counts = EF.map((ef) => ({
    ef,
    n: mineTracks.filter((t) => t.ef === ef).length,
  })).filter((x) => x.n);
  // Without a saved place the map shows the whole country, never an empty frame.
  const status =
    tracks === "error"
      ? "error"
      : tracks === null || (!st && here !== placed)
        ? "loading"
        : mineTracks.length
          ? "ready"
          : "empty";
  const view = st ? views[st] : undefined;
  // W4: on a basemap the paths are drawn as map lines (sharp at any zoom), not a picture.
  const geo = useMemo<GeoIn>(
    () => ({
      lines: [
        ...(outline ? [{ d: outline, c: "#f4e3b2", w: 1.2 }] : []),
        ...EF.flatMap((ef, k) =>
          mineTracks
            .filter((t) => t.ef === ef)
            .map((t) => ({ d: t.d, c: c(ef), w: 1.6 + k * 0.35 })),
        ),
      ],
    }),
    // c reads colors only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [outline, mineTracks, colors],
  );
  const strong = mineTracks.filter((t) =>
    ["EF3", "EF4", "EF5"].includes(t.ef),
  ).length;
  const rate = (t: Track) => Number(t.ef.slice(2)) || 0;
  const best = mineTracks.reduce<Track | null>(
    (a, t) => (!a || rate(t) > rate(a) ? t : a),
    null,
  );
  const deaths = mineTracks.reduce((a, t) => a + t.deaths, 0);
  const newest = mineTracks.reduce((a, t) => (t.date > a ? t.date : a), "");

  return (
    <div className={s.page}>
      <section className={s.region}>
        <div className={s.rHead}>
          <p className={s.eye}>
            {st ? `${st} · ${year - 1} and ${year}` : `${year - 1} and ${year}`}
          </p>
          <h2>
            {st
              ? `Tornado paths in ${stateName(st)}, January ${year - 1} to today`
              : "Tornado paths near you"}
          </h2>
          {st && Array.isArray(tracks) && (
            <p className={s.lead}>
              {mineTracks.length.toLocaleString("en-US")} surveyed tornado
              {mineTracks.length === 1 ? "" : "es"}
              {strong ? `, ${strong} rated EF3 or stronger` : ""}
              {deaths
                ? `, ${deaths} ${deaths === 1 ? "death" : "deaths"} in them`
                : ""}
              {newest ? `; the newest surveyed ${longDay(newest)}` : ""}. Only
              your state&apos;s paths are drawn; the map shows the region around
              it.
            </p>
          )}
          {!st && status !== "loading" && (
            <p className={s.lead}>
              {Array.isArray(tracks)
                ? `${tracks.length.toLocaleString("en-US")} surveyed tornadoes across the country since January ${year - 1}. `
                : ""}
              Set your location (the pin at the top of the page) and this map
              frames your region with your state&apos;s own paths.
            </p>
          )}
        </div>
        <UsMap
          title={
            st ? `Tornado paths · ${st} · ${year - 1}–${year}` : "Tornado paths"
          }
          sub={null}
          emptyNote={
            st
              ? `No surveyed tornado paths in ${stateName(st)} since January ${year - 1}.`
              : null
          }
          legend={(counts.length ? counts : EF.map((ef) => ({ ef, n: 0 }))).map(
            ({ ef, n }) => ({ label: n ? `${ef} · ${n}` : ef, color: c(ef) }),
          )}
          status={status}
          file={`sswx-tornado-paths-${st ?? "us"}-${year}`}
          story={
            st && status === "ready"
              ? {
                  page: "Tornado Database",
                  color: best ? c(best.ef) : undefined,
                  dial: {
                    frac: best ? (Number(best.ef.slice(2)) || 0) / 5 : 0,
                    big: best?.ef ?? "–",
                    small: "strongest",
                    kicker: `${stateName(st)} · ${year - 1} to today`,
                  },
                  name: `${mineTracks.length.toLocaleString("en-US")} tornado${mineTracks.length === 1 ? "" : "es"}`,
                  body: `Every surveyed path in ${stateName(st)} since January ${year - 1}, colored by its rating.`,
                  tiles: [
                    {
                      k: "EF3 or stronger",
                      v: String(strong),
                      color: strong ? c("EF3") : undefined,
                    },
                    { k: "Deaths", v: String(deaths) },
                    { k: "Newest surveyed", v: newest ? longDay(newest) : "–" },
                  ],
                  panels: [
                    {
                      label: "By rating",
                      bullets: counts.map(
                        ({ ef, n }) =>
                          `${ef}: ${n} (${Math.round((n / mineTracks.length) * 100)}%)`,
                      ),
                    },
                  ],
                  fit: mineTracks.map((t) => t.d),
                  source: "NWS damage surveys",
                }
              : undefined
          }
          view={view}
          maxZoom={40}
          geo={status === "ready" ? geo : null}
          overlay={
            outline ? (
              <g>
                <path
                  d={outline}
                  className={s.mineGlow}
                  vectorEffect="non-scaling-stroke"
                />
                <path
                  d={outline}
                  className={s.mine}
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            ) : null
          }
          towns
        >
          {EF.map((ef, k) => (
            <g
              key={ef}
              className={s.rTracks}
              stroke={c(ef)}
              style={{
                ["--cw" as string]: 1.1 + k * 0.5,
                ["--sw" as string]: 1.8 + k * 0.4,
              }}
            >
              {mineTracks
                .filter((t) => t.ef === ef)
                .map((t, i) => (
                  <path key={i} d={t.d} />
                ))}
            </g>
          ))}
        </UsMap>
      </section>
      <section className={s.card}>
        <Search colors={colors} />
      </section>
      {mine && (
        <section className={s.card}>
          <p className={s.eye}>Your state</p>
          <h2>Open a county</h2>
          <ul className={s.picks}>
            {[mine, ...busiest].map((p) => (
              <PickCard key={p.slug} p={p} c={c} />
            ))}
          </ul>
        </section>
      )}
      <section className={s.card}>
        <p className={s.eye}>Famous tornado country</p>
        <h2>Counties with a story</h2>
        <ul className={s.picks}>
          {famous.map((p) => (
            <PickCard key={p.slug} p={p} c={c} />
          ))}
        </ul>
      </section>
      <p className={s.source}>
        Map: NWS Damage Assessment Toolkit surveys for {year - 1} and {year}{" "}
        (this year&apos;s are preliminary). County pages: NOAA Storm Prediction
        Center&apos;s tornado record since 1950.
      </p>
    </div>
  );
}

function PickCard({ p, c }: { p: Pick; c: (ef: string) => string }) {
  const ef = p.top === -2 ? "" : p.top < 0 ? "EFU" : `EF${p.top}`;
  return (
    <li>
      <Link
        href={`${TDB}/${p.slug}`}
        style={{ ["--c" as string]: ef ? c(ef) : undefined }}
      >
        <span>
          <b>{p.label}</b>
          <small>
            {p.n
              ? `${p.n.toLocaleString("en-US")} tornadoes since 1950`
              : "No tornadoes since 1950"}
          </small>
        </span>
        {ef && <em className={s.rate}>{ef === "EFU" ? "U" : ef}</em>}
        <i aria-hidden>→</i>
      </Link>
    </li>
  );
}

const NAMES: Record<string, string> = {
  AL: "Alabama",
  AK: "Alaska",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DE: "Delaware",
  DC: "Washington, DC",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  IA: "Iowa",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  ME: "Maine",
  MD: "Maryland",
  MA: "Massachusetts",
  MI: "Michigan",
  MN: "Minnesota",
  MS: "Mississippi",
  MO: "Missouri",
  MT: "Montana",
  NE: "Nebraska",
  NV: "Nevada",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NY: "New York",
  NC: "North Carolina",
  ND: "North Dakota",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VT: "Vermont",
  VA: "Virginia",
  WA: "Washington",
  WV: "West Virginia",
  WI: "Wisconsin",
  WY: "Wyoming",
  PR: "Puerto Rico",
};
const stateName = (st: string) => NAMES[st] ?? st;
const longDay = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
