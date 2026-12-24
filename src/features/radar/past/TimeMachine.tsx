"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Flame,
  Link2,
  Pause,
  Play,
  Radio,
  Tornado,
  TriangleAlert,
  Waves,
} from "lucide-react";
import { pick, type Colors } from "@/lib/colors/pick";
import { keyAt, noaaColors } from "@/lib/radar/noaa";
import { PRODUCTS, type Product } from "@/lib/radar/products";
import { inkSteps, siteKeyAt, siteStops } from "@/lib/radar/site";
import { colorOf } from "@/lib/warnings/style";
import {
  DAY,
  FIRST,
  KINDS,
  MIN,
  binsOf,
  dayOf,
  inside,
  keyOf,
  fromKey,
  pastLink,
  pastMap,
  peakOf,
  readReports,
  readWarnings,
  type Box,
  type Kind,
  type Rep,
  type When,
} from "@/lib/radar/past";
import { KIND } from "@/lib/warnings/reports";
import MapShare from "@/features/share/MapShare";
import { MapKey } from "@/features/lens/MapKey";
import type { Look, Probe, Touch } from "@/features/lens/probe";
import { useProbe } from "../useProbe";
import { ColorKey } from "../ColorKey";
import { Pair, Speed, clockTime } from "../glide/GlideBar";
import { Clock } from "../glide/clock";
import { glideGap } from "../glide/useLiveGlide";
import r from "../Radar.module.css";
import { Calendar } from "./Calendar";
import { Overlay } from "./overlay";
import { Strip } from "./Strip";
import { usePast, type PastMp } from "./usePast";
import s from "./past.module.css";

const IEM = "https://mesonet.agron.iastate.edu/geojson";
const iso = (t: number) => `${new Date(t).toISOString().slice(0, 19)}Z`;
const read = async (url: string, signal: AbortSignal) => {
  for (let k = 0; ; k++)
    try {
      const x = await fetch(url, { signal });
      if (!x.ok) throw new Error(`${x.status}`);
      return await x.json();
    } catch (e) {
      if (signal.aborted || k > 1) throw e;
      await new Promise((f) => setTimeout(f, 900 * (k + 1)));
    }
};
const nowMs = () => Date.now();
const LABEL: Record<Kind, string> = {
  tornado: "tornado",
  hail: "hail",
  wind: "wind",
};
const fly = (
  map: RefObject<unknown>,
  at: [number, number, number],
  ms: number,
) =>
  (map.current as PastMp | null)?.flyTo({
    center: [at[1], at[0]],
    zoom: at[2],
    duration: ms,
  });
type Day = { day: number; reps: Rep[]; boxes: Box[]; down: boolean };

/** The moment on the map, over its corner, so nobody takes it for live radar. */
function PastStamp({ clock }: { clock: Clock }) {
  const min = useSyncExternalStore(clock.listen, clock.minute, () => 0);
  const d = new Date(min * MIN);
  return (
    <span className={s.stamp}>
      <i>Replay</i>
      <b>{min ? clockTime(+d) : ""}</b>
      <span>
        {min
          ? d.toLocaleDateString("en-US", {
              weekday: "short",
              month: "short",
              day: "numeric",
              year: "numeric",
            })
          : ""}
      </span>
    </span>
  );
}

/** The newest report as it came in, over the foot of the map; a tap goes there. */
function Ticker({
  clock,
  reps,
  color,
  onGo,
}: {
  clock: Clock;
  reps: Rep[];
  color: Record<Kind, string>;
  onGo: (r: Rep) => void;
}) {
  // Tornado reports hold the line for ten minutes before hail and wind take it back.
  const at = useSyncExternalStore(
    clock.listen,
    () => {
      const t = clock.t;
      let last = -1;
      let tor = -1;
      for (let i = 0; i < reps.length && reps[i].t <= t; i++) {
        last = i;
        if (reps[i].kind === "tornado") tor = i;
      }
      if (last < 0 || reps[last].t < t - 30 * MIN) return -1;
      return tor >= 0 && reps[tor].t > t - 10 * MIN ? tor : last;
    },
    () => -1,
  );
  const rep = reps[at];
  if (!rep) return null;
  return (
    <button
      key={at}
      type="button"
      className={s.tick}
      style={{ "--c": color[rep.kind] } as React.CSSProperties}
      onClick={() => onGo(rep)}
    >
      <i aria-hidden />
      <span>
        <b>
          {rep.kind === "tornado"
            ? "Tornado"
            : rep.size || KIND[rep.kind].label}
        </b>{" "}
        {rep.city}, {rep.st}
        {rep.says && <em>{rep.says}</em>}
      </span>
      <small>{clockTime(rep.t)}</small>
    </button>
  );
}

/**
 * The time machine (owner's pick zzw2a:4, upgrade 7.3): the radar page's own map, turned back to
 * any day since 2011. Storms glide between real archived scans, that day's warnings and reports
 * appear as they happened, and every map of the picker that was kept replays too.
 */
export function TimeMachine({
  map,
  over,
  ready,
  prod,
  own,
  start,
  onStill,
  onClose,
  touch,
  keyed,
  reads,
  onReads,
}: {
  map: RefObject<unknown>;
  /** The box over the map its stamp and ticker go in. */
  over: HTMLElement | null;
  ready: boolean;
  prod: Product;
  own?: Colors;
  /** From a link: the moment and the view. */
  start: When | null;
  /** The real scan it rests on (0 while it plays): the storm tracker reads that moment. */
  onStill: (t: number) => void;
  onClose: () => void;
  /** What the lens is on, the live key instead of the old ones, and whether the lens is on. */
  touch: Touch;
  keyed: boolean;
  reads: boolean;
  /** How to read the replayed map, for the lens. */
  onReads: (r: { look: Look; probe: Probe | null } | null) => void;
}) {
  const [now] = useState(nowMs);
  const [first] = useState(() => inside(start?.t ?? now - DAY, now));
  const [day, setDay] = useState(() => dayOf(first));
  const [choosing, setChoosing] = useState(!start);
  const [playing, setPlaying] = useState(false);
  const [smooth, setSmooth] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [lent, setLent] = useState(false);
  const [boxesOn, setBoxesOn] = useState(true);
  const [dotsOn, setDotsOn] = useState(true);
  const [copied, setCopied] = useState(false);
  const [ended, setEnded] = useState(false);
  const [gap] = useState(glideGap);
  const [clock] = useState(() => {
    const c = new Clock();
    c.set(first, true);
    return c;
  });
  const m = () => map.current as PastMp | null;

  const what = useMemo(() => pastMap(prod, day), [prod, day]);
  const paint = useMemo(
    () => (what.noaa ? noaaColors(what.noaa, own) : []),
    [what, own],
  );
  const color = useMemo(
    () =>
      Object.fromEntries(
        KINDS.map((k) => [k, pick(own, `report:${k}`, KIND[k].color)]),
      ) as Record<Kind, string>,
    [own],
  );
  const warn = useCallback(
    (e: string) => pick(own, `warn:${e}`, colorOf(e)),
    [own],
  );
  const past = usePast({
    map,
    ready,
    what,
    paint,
    own,
    day,
    smooth,
    speed,
    playing,
    lent,
    gap,
    clock,
    onEnd: () => {
      setPlaying(false);
      setEnded(true);
    },
  });
  useEffect(() => onStill(past.still), [onStill, past.still]);
  useEffect(() => () => onStill(0), [onStill]);
  const { look, probe } = useProbe({
    map,
    ready: ready && past.open,
    mosaic: what.kind === "mosaic",
    noaa: what.noaa,
    one: what.site,
    own,
    paint,
    live: false,
    now: {
      eye: past.eye,
      up: past.open,
      clock,
      times: past.times,
      files: past.files,
      shown: 0,
      turns: past.turns,
      radar: past.site,
      motion: past.motion,
    },
    stamp: `${day}|${past.still}`,
  });
  useEffect(() => {
    onReads(look && { look, probe });
  }, [onReads, look, probe]);
  useEffect(() => () => onReads(null), [onReads]);

  // The day's reports and warnings: one read of each.
  const [data, setData] = useState<Day | null>(null);
  /** Go to the day's busiest half hour once its reports are here. */
  const seekPeak = useRef(false);
  const drop = useRef(past.drop);
  useEffect(() => {
    drop.current = past.drop;
  });
  const go = useCallback(
    (t: number, at: [number, number, number] | null, ms = 1600) => {
      const end = inside(t, Date.now());
      // Another day opens at this moment; the one that is open goes to it.
      drop.current(end);
      clock.set(end, true);
      setDay(dayOf(end));
      setEnded(false);
      if (at) fly(map, at, ms);
    },
    [clock, map],
  );
  useEffect(() => {
    const stop = new AbortController();
    const [a, b] = [iso(day), iso(Math.min(day + DAY, Date.now()))];
    Promise.allSettled([
      read(`${IEM}/lsr.geojson?sts=${a}&ets=${b}`, stop.signal),
      read(`${IEM}/sbw.geojson?sts=${a}&ets=${b}`, stop.signal),
    ]).then(([l, w]) => {
      if (stop.signal.aborted) return;
      const reps = l.status === "fulfilled" ? readReports(l.value, day) : [];
      const boxes = w.status === "fulfilled" ? readWarnings(w.value, day) : [];
      setData({ day, reps, boxes, down: l.status === "rejected" });
      if (!seekPeak.current) return;
      seekPeak.current = false;
      const p = peakOf(reps);
      if (p) {
        go(Math.max(day, p.t - 40 * MIN), [p.lat, p.lon, 6.4]);
        setPlaying(gap > 0);
      }
    });
    return () => stop.abort();
  }, [day, go, gap]);
  const here = data?.day === day ? data : null;
  const bins = useMemo(() => binsOf(here?.reps ?? [], day), [here, day]);
  const peak = useMemo(() => (here ? peakOf(here.reps) : null), [here]);
  const total = (k: Kind) =>
    here?.reps.reduce((n, x) => n + +(x.kind === k), 0) ?? 0;

  // Warnings and reports on the map.
  const top = useRef<Overlay | null>(null);
  const colorKey = `${KINDS.map((k) => color[k])}|${warn("Tornado Warning")}|${warn("Severe Thunderstorm Warning")}|${warn("Flash Flood Warning")}`;
  const [laid, setLaid] = useState(0);
  useEffect(() => {
    const mp = map.current;
    if (!ready || !mp) return;
    const o = new Overlay(mp as never, warn, color);
    top.current = o;
    const t = setTimeout(() => setLaid((n) => n + 1), 0);
    const off = clock.listen(() => o.tell(clock.t));
    return () => {
      clearTimeout(t);
      off();
      o.remove();
      top.current = null;
    };
    // `colorKey` stands for the colors.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, ready, clock, colorKey]);
  useEffect(() => {
    const o = top.current;
    if (!o) return;
    o.tell(clock.t);
    o.fill(day, here?.reps ?? [], here?.boxes ?? []);
  }, [here, day, laid, clock]);
  useEffect(() => {
    top.current?.show({ boxes: boxesOn && !lent, dots: dotsOn && !lent });
  }, [boxesOn, dotsOn, lent, laid]);

  // A ring goes out where a tornado report lands while it plays: four at most, reused.
  const rings = useRef<HTMLDivElement>(null);
  const reps = here?.reps;
  useEffect(() => {
    if (!playing || !reps || !dotsOn || gap === 0) return;
    let was = clock.t;
    let k = 0;
    return clock.listen(() => {
      const t = clock.t;
      const mp = map.current as PastMp | null;
      const pool = rings.current?.children;
      if (!mp || !pool || t < was || t - was > 20 * MIN) return void (was = t);
      let shown = 0;
      for (const x of reps) {
        if (x.t <= was || x.kind !== "tornado") continue;
        if (x.t > t || shown > 1) break;
        shown++;
        const el = pool[k++ % pool.length] as HTMLElement;
        const { x: px, y: py } = mp.project([x.lon, x.lat]);
        el.style.left = `${px}px`;
        el.style.top = `${py}px`;
        el.animate(
          [
            { transform: "scale(.2)", opacity: 0.95 },
            { transform: "scale(1)", opacity: 0 },
          ],
          { duration: 1300, easing: "cubic-bezier(.16,.8,.3,1)" },
        );
      }
      was = t;
    });
  }, [playing, reps, dotsOn, gap, clock, map]);

  // The camera, from a link.
  const flown = useRef(false);
  useEffect(() => {
    if (!ready || flown.current || !start?.at) return;
    flown.current = true;
    const [lat, lon, zoom] = start.at;
    (map.current as PastMp | null)?.flyTo({
      center: [lon, lat],
      zoom,
      duration: 900,
    });
  }, [ready, start, map]);

  const step = (by: number) => go(clock.t + by * DAY, null);
  const link = async () => {
    const mp = m();
    if (!mp) return;
    const c = mp.getCenter();
    const url = `${location.origin}${pastLink({ t: clock.t, map: prod.id, at: [c.lat, c.lng, mp.getZoom()] })}`;
    const title = `Radar replay: ${clockTime(clock.t)}, ${new Date(clock.t).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`;
    if (matchMedia("(pointer: coarse)").matches && navigator.share)
      return void navigator.share({ url, title }).catch(() => {});
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };
  const { told } = past;
  const waiting =
    !past.open && !past.none
      ? "Opening the archive…"
      : past.none
        ? past.site
          ? `${past.site.id} has no scans in the archive for this day.`
          : "The archive has nothing for this map on this day."
        : told && (told.wait || (!playing && told.have < 1))
          ? what.kind === "site"
            ? "Reading the radar's own scan, about 3 MB…"
            : "Loading the next scans…"
          : what.kind === "site" && !past.site
            ? "Finding the nearest radar…"
            : "";
  const title = new Date(day).toLocaleDateString("en-US", {
    weekday: "short",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  const legend = what.kind === "mosaic" ? PRODUCTS[0].legend : [];
  return (
    <section className={s.deck} aria-label="Time machine">
      {over &&
        createPortal(
          <>
            <PastStamp clock={clock} />
            <div ref={rings} className={s.rings} aria-hidden>
              {[0, 1, 2, 3].map((i) => (
                <i key={i} />
              ))}
            </div>
            {waiting && (
              <span className={r.feedNote} role="status">
                {waiting}
              </span>
            )}
            {dotsOn && reps && !lent && (
              <Ticker
                clock={clock}
                reps={reps}
                color={color}
                onGo={(x) => {
                  setPlaying(false);
                  m()?.flyTo({
                    center: [x.lon, x.lat],
                    zoom: Math.max(7.6, m()!.getZoom()),
                    duration: 1200,
                  });
                }}
              />
            )}
          </>,
          over,
        )}
      <header className={s.top}>
        <button
          type="button"
          className={s.when}
          onClick={() => {
            setPlaying(false);
            setChoosing(true);
          }}
          aria-haspopup="dialog"
        >
          <CalendarDays aria-hidden />
          <span>
            <small>Time machine</small>
            <b>{title}</b>
          </span>
        </button>
        <button type="button" className={s.live} onClick={onClose}>
          <Radio aria-hidden />
          Back to live
        </button>
      </header>
      <p className={s.counts} role="status">
        {here ? (
          here.down ? (
            "The day's reports aren't answering right now. The radar still plays."
          ) : (
            KINDS.map((k) => (
              <span key={k}>
                <i style={{ background: color[k] }} aria-hidden />
                <b>{total(k).toLocaleString("en-US")}</b> {LABEL[k]}
              </span>
            ))
          )
        ) : (
          <span>Reading the day&apos;s reports…</span>
        )}
      </p>
      <Strip
        day={day}
        now={now}
        clock={clock}
        bins={bins}
        color={color}
        onGrab={() => {
          setPlaying(false);
          setEnded(false);
        }}
        onDrag={past.drag}
        onDrop={past.drop}
      />
      <div className={s.keys}>
        <button
          type="button"
          className={s.round}
          aria-label="The day before"
          disabled={day - DAY < FIRST}
          onClick={() => step(-1)}
        >
          <ChevronLeft aria-hidden />
        </button>
        <button
          type="button"
          className={s.play}
          aria-label={playing ? "Pause" : "Play"}
          onClick={() => {
            if (ended) {
              setEnded(false);
              go(day + DAY + MIN, null);
            }
            setPlaying(!playing);
          }}
        >
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
        </button>
        <button
          type="button"
          className={s.round}
          aria-label="The day after"
          disabled={day + DAY > now}
          onClick={() => step(1)}
        >
          <ChevronRight aria-hidden />
        </button>
        <Pair
          label="How it moves"
          value={smooth ? "smooth" : "scans"}
          options={[
            [
              "smooth",
              <>
                <Waves aria-hidden />
                Smooth
              </>,
            ],
            ["scans", "Real scans"],
          ]}
          onPick={(v) => setSmooth(v === "smooth")}
        />
        <Speed value={speed} onPick={setSpeed} />
      </div>
      <div className={s.extras}>
        {peak && peak.n >= 3 && (
          <button
            type="button"
            className={s.hot}
            onClick={() => {
              go(Math.max(day, peak.t - 30 * MIN), [peak.lat, peak.lon, 6.4]);
              setPlaying(true);
            }}
          >
            <Flame aria-hidden />
            Busiest: {clockTime(peak.t)}
          </button>
        )}
        <button
          type="button"
          aria-pressed={boxesOn}
          onClick={() => setBoxesOn(!boxesOn)}
        >
          <TriangleAlert aria-hidden />
          Warnings
        </button>
        <button
          type="button"
          aria-pressed={dotsOn}
          onClick={() => setDotsOn(!dotsOn)}
        >
          <Tornado aria-hidden />
          Reports
        </button>
        <button type="button" onClick={link}>
          <Link2 aria-hidden />
          {copied ? "Link copied" : "Link to this moment"}
        </button>
      </div>
      {what.note && <p className={s.note}>{what.note}</p>}
      {past.open && past.times.length > 1 && (
        <MapShare
          file={`sswx-replay-${keyOf(day)}`}
          cast={async () => {
            const t = playing ? clock.t : past.still || clock.t;
            return (await import("./cast")).pastCast({
              map: map.current,
              what,
              prod,
              colors: own,
              paint,
              at: t,
              times: past.times,
              files: past.files,
              boxes: here?.boxes ?? [],
              warn,
              site: past.site,
              motion: past.motion,
              turns: past.turns(),
              hold: past.hold,
              pause: () => setPlaying(false),
            });
          }}
          onFilming={setLent}
        />
      )}
      {keyed && look ? (
        <MapKey
          key={look.id}
          look={look}
          probe={probe}
          touch={touch}
          map={map}
          ready={ready}
          reads={reads}
        />
      ) : what.noaa ? (
        <ColorKey
          label={`${what.noaa.label} color key`}
          colors={paint}
          unit={what.noaa.unit === "/s" ? "per second" : what.noaa.unit}
          ticks={what.noaa.ticks.map((t) => ({
            at: keyAt(what.noaa!.levels, t),
            text:
              what.noaa!.unit === "/s"
                ? `.${String(t).padStart(3, "0")}`
                : String(t).replace(/^0\./, "."),
          }))}
        />
      ) : what.site ? (
        <ColorKey
          label={`${what.site.label} color key`}
          colors={inkSteps(what.site, siteStops(what.site, own))}
          unit={what.site.unit}
          ticks={what.site.ticks.map((t) => ({
            at: siteKeyAt(what.site!, t / what.site!.by),
            text: String(t),
          }))}
        />
      ) : (
        <div className={r.legend}>
          {legend.map((l) => (
            <span key={l.label}>
              <i style={{ background: l.color }} />
              {l.label}
            </span>
          ))}
        </div>
      )}
      <p className={s.how}>
        {past.site
          ? `${past.site.name}, ${past.site.state} (${past.site.id}): its own lowest scan, from NOAA's archive.`
          : what.kind === "noaa"
            ? "NOAA's own MRMS files, from the public archive."
            : "The national radar mosaic, every five minutes since 2011 (Iowa Environmental Mesonet)."}{" "}
        Reports are the National Weather Service&apos;s Local Storm Reports, as
        they came in. Times are yours.
      </p>
      {choosing && (
        <Calendar
          day={keyOf(day)}
          color={color.tornado}
          onDay={(key) => {
            const d = fromKey(key);
            seekPeak.current = true;
            // Early afternoon until the day's reports say when it was busiest.
            if (d === day && here) {
              seekPeak.current = false;
              const p = peakOf(here.reps);
              go(
                p ? Math.max(d, p.t - 40 * MIN) : d + DAY / 3,
                p && [p.lat, p.lon, 6.4],
              );
            } else go(Math.min(d + DAY / 3, Date.now() - 6 * MIN), null);
          }}
          onPeak={(p) => {
            seekPeak.current = false;
            go(p.t - 35 * MIN, [p.lat, p.lon, p.zoom]);
            setPlaying(gap > 0 && what.kind !== "site");
          }}
          onGone={() => setChoosing(false)}
        />
      )}
    </section>
  );
}
