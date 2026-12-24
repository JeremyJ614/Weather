"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  ArrowUpToLine,
  CloudHail,
  MapPin,
  Navigation,
  Radar,
  Tornado,
  X,
} from "lucide-react";
import { pollWhileVisible } from "@/lib/client/poll";
import { pick } from "@/lib/colors/pick";
import { useOwnColors } from "@/lib/colors/useOwnColors";
import { townsIn } from "@/lib/geo/towns";
import {
  SPIN_WORD,
  STORM_FEED,
  STORM_RAMP,
  bearing,
  clock,
  comingTo,
  inMinutes,
  milesTo,
  placeIn,
  readStorms,
  stopsOf,
  wayWord,
  type Storm,
  type Town,
} from "@/lib/radar/storms";
import { Board } from "./Board";
import {
  TAPS,
  addStorms,
  boxOf,
  fadeStorms,
  focusOn,
  pace,
  showGhost,
  showSpot,
  showStorms,
  showWay,
  type StormMap,
  type Tap,
} from "./draw";
import s from "./Storms.module.css";

/** What the sheet is about: a storm that was tapped, or a place and whatever is heading for it. */
type Open = { storm: Storm | null; spot: Town | null };

/**
 * The storm tracker (upgrade 7.1): a disc and a tag on every storm the radars are following, a
 * dotted path ahead of it, and a tap for the towns in its way with the time it gets to each.
 * Tapping anywhere else answers for that place. Read by this device every two minutes.
 */
export function Storms({
  map,
  provider,
  place,
  filming,
  close = 7,
  faded = false,
  when = 0,
}: {
  map: RefObject<unknown>;
  provider: string;
  place: { label: string; lat: number; lon: number } | null;
  /** A share is filming the map: nothing on it changes meanwhile. */
  filming: RefObject<boolean>;
  /** The zoom plain storms get their tags from. */
  close?: number;
  /** The radar shows an earlier hour, and these are where the storms are now. */
  faded?: boolean;
  /** A past moment (ms): the storms the radars followed then. None: now, kept fresh. */
  when?: number;
}) {
  const own = useOwnColors();
  const paint = STORM_RAMP.map((r) => pick(own, r.key, r.def)).join();
  const colors = useMemo(() => paint.split(","), [paint]);
  const [d, setD] = useState<{ at: number; list: Storm[] } | null>(null);
  const [down, setDown] = useState(false);
  const [open, setOpen] = useState<Open | null>(null);
  const [near, setNear] = useState<{ key: string; list: Town[] } | null>(null);
  const m = () => map.current as StormMap | null;

  useEffect(() => {
    let on = true;
    const pull = async () => {
      const r = await fetch(
        when
          ? `${STORM_FEED}?valid=${new Date(when).toISOString().slice(0, 19)}Z`
          : STORM_FEED,
        { signal: AbortSignal.timeout(20_000) },
      );
      if (!r.ok) throw new Error(`${r.status}`);
      const at = when || Date.now();
      const list = readStorms(await r.json(), at);
      if (!on || filming.current) return;
      setD({ at, list });
      setDown(false);
    };
    const ask = () => pull().catch(() => on && setDown(true));
    // The past doesn't change: it is read once, when the replay rests.
    const wait = when ? setTimeout(ask, 350) : 0;
    const stop = when
      ? () => clearTimeout(wait)
      : pollWhileVisible(ask, 120_000);
    return () => {
      on = false;
      stop();
    };
  }, [filming, when]);

  // The layers, then what is on them. The map is up before this component is.
  useEffect(() => {
    const mp = m();
    if (!mp) return;
    return addStorms(
      mp,
      colors,
      provider === "mapbox"
        ? ["DIN Pro Bold", "Arial Unicode MS Bold"]
        : ["Noto Sans Bold"],
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `m` only reads the map's ref
  }, [colors, provider]);
  useEffect(() => {
    const mp = m();
    if (mp && d) showStorms(mp, d.list);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- colors rebuild the layers above
  }, [d, colors, provider]);

  // The storm on the sheet, found again in every new list: by its name, or by where it should be.
  const spot = open?.spot ?? null;
  const hits = useMemo(
    () => (spot && d ? comingTo(d.list, spot) : []),
    [spot, d],
  );
  const was = open?.storm ?? null;
  const storm = useMemo(() => {
    if (!d) return null;
    if (!was) return hits[0]?.s ?? null;
    const same = d.list.find((x) => x.id === was.id);
    if (same) return same;
    const now = placeIn(was, Math.max(0, d.at - was.seen) / 60_000);
    const next = d.list
      .map((x) => ({ x, off: milesTo(now, x) }))
      .sort((a, b) => a.off - b.off)[0];
    return next && next.off < 8 ? next.x : null;
  }, [d, was, hits]);
  const level = Math.max(1, storm?.level ?? 1);
  const color = colors[level - 1];
  const toSpot = spot ? hits.find((h) => h.s === storm)?.a : undefined;
  const until = toSpot && toSpot.min > 60 ? 90 : 60;

  const home = useMemo<Town | null>(
    () =>
      place
        ? {
            name: place.label.split(",")[0],
            st: place.label.split(",")[1]?.trim() ?? "",
            lat: place.lat,
            lon: place.lon,
            pop: 0,
          }
        : null,
    [place],
  );
  const mine = useMemo(
    () => (home && d ? (comingTo(d.list, home)[0] ?? null) : null),
    [home, d],
  );

  // The towns around its path, once per storm (and again if it has wandered out of that box).
  const boxKey = storm
    ? boxOf(storm, until)
        .map((v) => v.toFixed(1))
        .join()
    : "";
  useEffect(() => {
    if (!boxKey) return;
    let on = true;
    const box = boxKey.split(",").map(Number) as [
      number,
      number,
      number,
      number,
    ];
    townsIn(box).then(
      (list) => on && setNear({ key: boxKey, list }),
      () => {},
    );
    return () => {
      on = false;
    };
  }, [boxKey]);
  const towns = near?.list;
  const stops = useMemo(
    () => (storm && towns ? stopsOf(storm, towns, spot ?? home, until) : []),
    [storm, towns, spot, home, until],
  );
  const closest = useMemo(() => {
    if (!storm || !towns) return "";
    const t = towns
      .map((x) => ({ x, off: milesTo(x, storm) }))
      // A bigger town a little farther off is the one people know.
      .sort(
        (a, b) =>
          a.off -
          Math.log10(a.x.pop + 1) * 2 -
          b.off +
          Math.log10(b.x.pop + 1) * 2,
      )[0];
    if (!t) return "";
    const name = `${t.x.name}, ${t.x.st}`;
    return t.off < 4
      ? `over ${name}`
      : `${Math.round(t.off)} mi ${wayWord(bearing(t.x, storm))} of ${name}`;
  }, [storm, towns]);

  const at = d?.at ?? 0;
  useEffect(() => {
    const mp = m();
    if (!mp) return;
    showWay(mp, storm, at, until);
    showSpot(mp, spot);
    focusOn(mp, storm?.id ?? null, close);
    fadeStorms(mp, faded && !open);
    if (!storm) showGhost(mp, null, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- colors rebuild the layers above
  }, [storm, at, until, spot, colors, provider, close, faded, open]);

  // Bring a newly opened storm and its path into view, above the sheet.
  const opened = storm ? `${storm.id}${spot?.name ?? ""}` : "";
  useEffect(() => {
    const mp = m();
    if (!mp || !storm) return;
    const [w, so, e, n] = boxOf(storm, until);
    mp.fitBounds(
      [
        [w, so],
        [e, n],
      ],
      {
        padding: {
          top: 58,
          left: 26,
          right: 26,
          // The sheet covers the map's lower half, less on a short map.
          bottom: Math.min(262, mp.getContainer().clientHeight * 0.55),
        },
        maxZoom: 9,
        duration: 1100,
      },
    );
    // Only when a different one opens; a fresh scan never moves the camera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);

  // Taps: a storm opens itself; anywhere else asks what is heading there.
  const latest = useRef<Storm[]>([]);
  useEffect(() => {
    latest.current = d?.list ?? [];
  });
  useEffect(() => {
    const mp = m();
    if (!mp) return;
    const tap = async ({ point: p, lngLat }: Tap) => {
      const on = mp.queryRenderedFeatures(
        [
          [p.x - 14, p.y - 14],
          [p.x + 14, p.y + 14],
        ],
        { layers: TAPS.filter((l) => mp.getLayer(l)) },
      );
      const id = on[0]?.properties?.id;
      const hit = id && latest.current.find((x) => x.id === id);
      if (hit) return setOpen({ storm: hit, spot: null });
      // A radar's own marker opens that radar.
      if (
        mp.getLayer("site-dots") &&
        mp.queryRenderedFeatures(
          [
            [p.x - 16, p.y - 16],
            [p.x + 16, p.y + 16],
          ],
          { layers: ["site-dots"] },
        ).length
      )
        return;
      // Far out, a tap is a miss, not a town.
      if (mp.getZoom() < 4.6) return setOpen(null);
      const { lat, lng: lon } = lngLat;
      const reach = Math.max(0.08, 24 / 2 ** mp.getZoom());
      const list = await townsIn([
        lon - reach,
        lat - reach,
        lon + reach,
        lat + reach,
      ]).catch(() => [] as Town[]);
      const here = { lat, lon };
      const town = list
        .map((x) => ({
          x,
          off: milesTo(here, x) - Math.log10(x.pop + 1) * reach * 9,
        }))
        .sort((a, b) => a.off - b.off)[0]?.x;
      setOpen({
        storm: null,
        spot: town ?? { name: "This spot", st: "", ...here, pop: 0 },
      });
    };
    mp.on("click", tap);
    return () => mp.off("click", tap);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the map is the same one throughout
  }, []);

  const ghost = useCallback(
    (min: number) => {
      const mp = m();
      if (mp) showGhost(mp, storm, min);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `m` only reads the map's ref
    [storm],
  );

  const count = d?.list.filter((x) => x.level).length ?? 0;
  const spotName = spot ? [spot.name, spot.st].filter(Boolean).join(", ") : "";
  return (
    <>
      <span className={s.count} role="status">
        {down && !d
          ? "Storm list isn't answering"
          : !d
            ? "Finding storms…"
            : count
              ? `${count} storm${count === 1 ? "" : "s"} · ${clock(d.at)}`
              : "No storms right now"}
      </span>
      {mine && !open && home && (
        <button
          type="button"
          className={s.mine}
          style={
            {
              "--c": colors[Math.max(1, mine.s.level) - 1],
            } as React.CSSProperties
          }
          onClick={() => setOpen({ storm: null, spot: home })}
        >
          <MapPin aria-hidden />
          <span>
            {home.name}
            <b>
              {mine.a.min < 1
                ? "Storm overhead"
                : `${mine.a.sure ? "Storm" : "Could reach you"} ${clock(at + mine.a.min * 60_000)}`}
            </b>
          </span>
        </button>
      )}
      {open && d && (
        <section
          className={s.sheet}
          aria-label="Storm tracker"
          style={{ "--c": color } as React.CSSProperties}
        >
          <button
            type="button"
            className={s.close}
            aria-label="Close"
            onClick={() => setOpen(null)}
          >
            <X aria-hidden />
          </button>
          {spot ? (
            <header>
              <small>{spotName}</small>
              {hits[0] ? (
                <h3>
                  {hits[0].a.min < 1
                    ? "A storm is overhead"
                    : `${hits[0].a.sure ? "Arrives" : "Could arrive"} ${clock(at + hits[0].a.min * 60_000)}`}
                  {hits[0].a.min >= 1 && <i>{inMinutes(hits[0].a.min)}</i>}
                </h3>
              ) : (
                <h3>Nothing is heading here</h3>
              )}
              <p>
                {!hits[0]
                  ? "No storm the radars are following is on course for this spot in the next hour and a half."
                  : hits.length > 1
                    ? `More behind it: ${hits
                        .slice(1, 4)
                        .map((h) => clock(at + h.a.min * 60_000))
                        .join(", ")}`
                    : hits[0].a.min >= 1
                      ? `From a storm ${Math.round(milesTo(spot, hits[0].s))} miles ${wayWord(bearing(spot, hits[0].s))}`
                      : "It is right on top of this spot"}
              </p>
            </header>
          ) : (
            <header>
              <small>
                {STORM_RAMP[level - 1].label}
                {storm && ` · ${inWords(at, storm.seen)}`}
              </small>
              <h3>
                {storm
                  ? closest
                    ? `Storm ${closest}`
                    : "Storm"
                  : "This storm has faded"}
              </h3>
              {!storm && (
                <p>The radars have stopped following it. Tap another one.</p>
              )}
            </header>
          )}
          {storm && (
            <ul className={s.facts}>
              <li>
                <Navigation
                  aria-hidden
                  style={{ transform: `rotate(${storm.to - 45}deg)` }}
                />
                {storm.guess ? `About ${pace(storm)}` : pace(storm)}
              </li>
              {storm.top >= 5 && (
                <li>
                  <ArrowUpToLine aria-hidden />
                  {Math.round(storm.top)},000 ft tall
                </li>
              )}
              {storm.hail > 0 && (
                <li data-hot={storm.hail >= 1 || undefined}>
                  <CloudHail aria-hidden />
                  Hail up to {storm.hail.toFixed(2)} in
                </li>
              )}
              {storm.spin > 0 && (
                <li data-hot>
                  <Tornado aria-hidden />
                  {SPIN_WORD[storm.spin]}
                </li>
              )}
              <li>
                <Radar aria-hidden />
                {storm.dbz} dBZ
              </li>
            </ul>
          )}
          {storm &&
            (storm.mph >= 4 ? (
              <Board
                key={storm.id}
                storm={storm}
                at={at}
                stops={stops}
                until={until}
                start={
                  toSpot?.min ??
                  stops.find((x) => x.own)?.min ??
                  Math.max(stops.find((x) => x.min > 3)?.min ?? 15, 8)
                }
                color={color}
                onTime={ghost}
                onTown={(f) => {
                  const mp = m();
                  mp?.easeTo({
                    center: [f.town.lon, f.town.lat],
                    // Above the sheet. (A padding here would stay on the map for good.)
                    offset: [0, -100],
                    duration: 800,
                  });
                }}
              />
            ) : (
              <p className={s.note}>
                {storm.mph === 0
                  ? "Too new to have a path. The radars need another scan or two, about 4 minutes."
                  : "It is hardly moving, so it could rain a long time in one spot."}
              </p>
            ))}
        </section>
      )}
    </>
  );
}

const inWords = (now: number, seen: number) => {
  const min = Math.round((now - seen) / 60_000);
  return min < 1 ? "seen just now" : `seen ${min} min ago`;
};
