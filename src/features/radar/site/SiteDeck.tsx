"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { ChevronDown, ChevronUp, Crosshair, MapPin } from "lucide-react";
import { nearestSites } from "@/features/replay/radar/level2/sites";
import type { Colors } from "@/lib/colors/pick";
import { beamFeet, polarTo } from "@/lib/radar/live2";
import {
  inkSteps,
  siteKeyAt,
  siteStops,
  siteValue,
  type SiteMap,
} from "@/lib/radar/site";
import { ColorKey, type KeyPin } from "../ColorKey";
import { Fan } from "./Fan";
import { peakOf, readTurn } from "./read";
import type { Turn } from "./feed";
import type { SiteView } from "./useSite";
import s from "./Site.module.css";

type Place = { lat: number; lon: number; label: string } | null;
const feet = (ft: number) =>
  `${(Math.round(ft / 100) * 100).toLocaleString("en-US")} ft up`;
const deg = (t: number) => `${t.toFixed(1)}°`;

/** "1:20" to go; counts down by itself. */
function Wait({ until }: { until: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.round((until - now) / 1000));
  return left < 4 ? (
    <>any second</>
  ) : (
    <>
      in {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
    </>
  );
}

/** Up and down through the tilts, on the map itself. */
export function TiltStep({ view }: { view: SiteView }) {
  const tilts = view.state?.tilts ?? [];
  const at = tilts.indexOf(view.tilt);
  if (tilts.length < 2) return null;
  return (
    <div className={s.step} role="group" aria-label="Tilt">
      <button
        type="button"
        aria-label="Look higher"
        disabled={at >= tilts.length - 1}
        onClick={() => view.setTilt(tilts[at + 1])}
      >
        <ChevronUp aria-hidden />
      </button>
      <b>{deg(view.tilt)}</b>
      <button
        type="button"
        aria-label="Look lower"
        disabled={at <= 0}
        onClick={() => view.setTilt(tilts[at - 1])}
      >
        <ChevronDown aria-hidden />
      </button>
    </div>
  );
}

/**
 * The radar under the map (upgrade 7.2): which one it is and what its antenna is doing this
 * second, its beams from the side, every tilt, and what this one says at your place.
 */
export function SiteDeck({
  m,
  view,
  turn,
  place,
  colors,
  smooth,
  onSmooth,
  onGo,
  onPins,
}: {
  m: SiteMap;
  view: SiteView;
  /** The picture on screen. */
  turn: Turn | null;
  place: Place;
  colors?: Colors;
  smooth: boolean;
  onSmooth: (on: boolean) => void;
  onGo: (lat: number, lon: number) => void;
  /** The live key (7.4) stands under the map and takes these pins; none: this deck draws the old one. */
  onPins?: (pins: KeyPin[]) => void;
}) {
  const { state, tilt } = view;
  const site = state?.site ?? null;
  const up = state?.phase === "live";
  const stops = useMemo(() => siteStops(m, colors), [m, colors]);
  const steps = useMemo(() => inkSteps(m, stops), [m, stops]);
  const near = useMemo(
    () => (site ? nearestSites(site.lat, site.lon, 6) : []),
    [site],
  );
  const from = site && place ? polarTo(site, place) : null;
  const [motionE, motionN] = view.motion;
  const read = useMemo(() => {
    if (!turn || !site || !turn.sweeps[m.moment]) return null;
    const own = (v: number, az: number) =>
      m.relative
        ? v -
          motionE * Math.sin((az * Math.PI) / 180) -
          motionN * Math.cos((az * Math.PI) / 180)
        : v;
    const top = m.moment === "RHO" ? null : peakOf(turn, m, site);
    const low = m.moment === "VEL" ? peakOf(turn, m, site, -1) : null;
    const tell = (p: typeof top) =>
      p && { ...p, v: own(p.v, polarTo(site, p).az) };
    const mine =
      place && polarTo(site, place).miles < 200
        ? readTurn(turn, m.moment, site, place)
        : null;
    return {
      top: tell(top),
      low: tell(low),
      here: mine && {
        ...mine,
        v: mine.v === null ? null : own(mine.v, mine.az),
      },
    };
  }, [turn, site, m, place, motionE, motionN]);
  // The strongest wind either way, for the wind maps.
  const best =
    read?.low && (!read.top || Math.abs(read.low.v) > Math.abs(read.top.v))
      ? read.low
      : (read?.top ?? null);
  const [where, setWhere] = useState<{ key: string; text: string } | null>(
    null,
  );
  const spot = best ? `${best.lat.toFixed(2)},${best.lon.toFixed(2)}` : "";
  useEffect(() => {
    if (!spot) return;
    let on = true;
    const [lat, lon] = spot.split(",").map(Number);
    import("@/features/share/cast/read")
      .then((r) => r.nameSpot(lat, lon))
      .then((n) => on && setWhere({ key: spot, text: n.text }))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [spot]);
  const here = read?.here ?? null;
  const pins: KeyPin[] = [
    ...(best
      ? [
          {
            kind: "top" as const,
            at: siteKeyAt(m, best.v),
            text: siteValue(m, best.v),
          },
        ]
      : []),
    ...(here && here.v !== null
      ? [
          {
            kind: "here" as const,
            at: siteKeyAt(m, here.v),
            text: siteValue(m, here.v),
          },
        ]
      : []),
  ];
  const told = JSON.stringify(pins);
  useEffect(() => {
    onPins?.(JSON.parse(told) as KeyPin[]);
  }, [onPins, told]);
  if (!site || !state) return null;
  const { antenna, next } = state;
  const quiet = state.silent[0];
  return (
    <div className={s.deck}>
      <header className={s.head}>
        <span
          className={s.scope}
          data-on={antenna?.mine || undefined}
          aria-hidden
        >
          <i />
        </span>
        <div className={s.name}>
          <h3>
            {site.name}, {site.state}
          </h3>
          <p>
            {site.id}
            {from && place
              ? `, ${Math.round(from.miles)} mi from ${place.label.split(",")[0]}`
              : ""}
            {up && (state.storm ? " · Storm mode" : " · Clear-air mode")}
          </p>
        </div>
        {up && (
          <p className={s.now} role="status">
            {antenna?.mine ? (
              <b>Sweeping now</b>
            ) : (
              <>
                {antenna && <span>Antenna at {deg(antenna.angle)}</span>}
                {next && (
                  <b>
                    {deg(tilt)} again <Wait until={next} />
                  </b>
                )}
              </>
            )}
          </p>
        )}
      </header>
      {quiet && (
        <p className={s.quiet}>
          {quiet.site.name}&apos;s radar ({quiet.site.id}) is closer, but it{" "}
          {quiet.since
            ? `hasn't sent anything since ${new Date(quiet.since).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`
            : "isn't sending right now"}
          .
        </p>
      )}
      <Fan
        tilts={state.tilts}
        tilt={tilt}
        antenna={antenna?.angle ?? null}
        place={from && place ? { label: place.label, miles: from.miles } : null}
        onTilt={view.setTilt}
      />
      <div className={s.tilts} role="group" aria-label="Tilt">
        {state.tilts.map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={t === tilt}
            data-now={t === antenna?.angle || undefined}
            onClick={() => view.setTilt(t)}
          >
            {deg(t)}
          </button>
        ))}
      </div>
      {read && (
        <div className={s.reads}>
          {m.moment !== "RHO" &&
            (best ? (
              <button
                type="button"
                className={s.read}
                onClick={() => onGo(best.lat, best.lon)}
              >
                <Crosshair aria-hidden />
                <small>
                  {m.moment === "VEL" ? "Strongest wind" : "Strongest echo"}
                </small>
                <b>{siteValue(m, best.v)}</b>
                <em>
                  {[m.says(best.v), where?.key === spot && where.text]
                    .filter(Boolean)
                    .join(", ")}
                  . {feet(beamFeet(best.miles, tilt))}
                </em>
              </button>
            ) : (
              <p className={s.read}>
                <Crosshair aria-hidden />
                <small>
                  {m.moment === "VEL" ? "Strongest wind" : "Strongest echo"}
                </small>
                <b>None</b>
                <em>Nothing strong on this tilt</em>
              </p>
            ))}
          {here && place && (
            <p className={s.read}>
              <MapPin aria-hidden />
              <small>Over {place.label.split(",")[0]}</small>
              <b>{here.v === null ? "Clear" : siteValue(m, here.v)}</b>
              <em>
                {here.v === null
                  ? "Nothing in the beam there"
                  : m.says(here.v).replace(/^./, (c) => c.toUpperCase())}
                . {feet(beamFeet(here.miles, tilt))}
              </em>
            </p>
          )}
        </div>
      )}
      {!onPins && (
        <ColorKey
          label={`${m.label} color key`}
          colors={steps}
          unit={
            m.moment === "VEL"
              ? "mph: green toward the radar, red away"
              : m.moment === "RHO"
                ? "1 is all alike"
                : m.unit
          }
          ticks={m.ticks.map((t) => ({
            at: siteKeyAt(m, t / m.by),
            text: String(Math.abs(t)).replace(/^0\./, "."),
          }))}
          pins={pins}
        />
      )}
      <div className={s.foot}>
        <div className={s.look} role="group" aria-label="How it's drawn">
          {[true, false].map((on) => (
            <button
              key={String(on)}
              type="button"
              aria-pressed={smooth === on}
              onClick={() => onSmooth(on)}
            >
              {on ? "Smooth" : "As measured"}
            </button>
          ))}
        </div>
        <p>
          About half a megabyte a look, straight from NOAA, only while this map
          is on screen. {(state.bytes / 1e6).toFixed(1)} MB so far.
        </p>
      </div>
      <div className={s.near} role="group" aria-label="Nearby radars">
        <span>Nearby</span>
        {near.map((n) => {
          const off = state.silent.some((x) => x.site.id === n.id);
          return (
            <button
              key={n.id}
              type="button"
              aria-pressed={n.id === site.id}
              disabled={off}
              style={{ "--far": n.km } as CSSProperties}
              onClick={() => view.pick(n.id)}
            >
              {n.name}
              {off && <small>off</small>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
