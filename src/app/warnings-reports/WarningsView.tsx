"use client";

import { pollWhileVisible } from "@/lib/client/poll";
import { alertIdsAt } from "@/lib/nws/here";
import { EmptyState } from "@/components/ui/EmptyState";
import { nextWatch } from "@/lib/ui/nextWatch";
import { useEffect, useMemo, useState, useRef } from "react";
import {
  ChevronDown,
  CloudLightning,
  Flame,
  Siren,
  Snowflake,
  Sun,
  Tornado,
  Waves,
  Wind,
} from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { CountUp } from "@/features/dashboard/widgets/CountUp";
import { usePlaces } from "@/features/location/usePlaces";
import { UsMap, type Swatch } from "@/features/maps/UsMap";
import { WarnPolys } from "@/features/maps/WarnPolys";
import type { Warning } from "@/lib/warnings/feed";
import { PlaceTime } from "@/components/ui/PlaceTime";
import s from "./Warn.module.css";

type MapData = { polys: { c: string; d: string }[]; legend: Swatch[] };

const TYPES: {
  id: string;
  label: string;
  icon: React.ReactNode;
  re: RegExp;
}[] = [
  {
    id: "tornado",
    label: "Tornado",
    icon: <Tornado aria-hidden />,
    re: /tornado/i,
  },
  {
    id: "severe",
    label: "Severe",
    icon: <CloudLightning aria-hidden />,
    re: /severe thunderstorm/i,
  },
  {
    id: "flood",
    label: "Flood",
    icon: <Waves aria-hidden />,
    re: /flood|hydrologic/i,
  },
  {
    id: "winter",
    label: "Winter",
    icon: <Snowflake aria-hidden />,
    re: /winter|blizzard|ice storm|snow|freez|frost|cold|chill/i,
  },
  {
    id: "tropical",
    label: "Tropical",
    icon: <Wind aria-hidden />,
    re: /hurricane|tropical|storm surge|typhoon/i,
  },
  { id: "wind", label: "Wind", icon: <Wind aria-hidden />, re: /wind|dust/i },
  {
    id: "fire",
    label: "Fire",
    icon: <Flame aria-hidden />,
    re: /fire|red flag|smoke/i,
  },
  { id: "heat", label: "Heat", icon: <Sun aria-hidden />, re: /heat/i },
];

/** "until Tue, 4:45 PM CDT": the warning's own zone, with the viewer's time when they are elsewhere. */
const Until = ({ w }: { w: Warning }) =>
  w.expires ? (
    <>
      until <PlaceTime iso={w.expires} zone={w.zone} weekday />
    </>
  ) : null;

function Card({
  w,
  i,
  big,
  arrived,
}: {
  w: Warning;
  i: number;
  big?: boolean;
  /** Issued since the page opened: arrives with a flash and a ring (post-launch A5). */
  arrived?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<
    { description: string; instruction: string } | null | "err"
  >(null);
  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next && text === null) {
      try {
        const r = await fetch(
          `/api/warnings/detail?id=${encodeURIComponent(w.id)}`,
        );
        setText(r.ok ? await r.json() : "err");
      } catch {
        setText("err");
      }
    }
  };
  return (
    <article
      className={`${s.card} ${big ? s.big : ""} ${w.tags.some((t) => t.level === 3) ? s.critical : ""} ${arrived ? (/Tornado Warning/.test(w.event) ? `${s.arrive} ${s.arriveTor}` : s.arrive) : ""}`}
      style={{ ["--c" as string]: w.color, ["--i" as string]: Math.min(i, 12) }}
    >
      <button className={s.cardHead} onClick={toggle} aria-expanded={open}>
        <span className={s.stripe} aria-hidden />
        <span className={s.cardMain}>
          <b className={s.event}>
            {w.event}
            {w.pds && <em className={s.tag3}>PDS</em>}
          </b>
          {w.tags.length > 0 && (
            <span className={s.tags}>
              {w.tags.map((t) => (
                <em key={t.label} className={t.level === 3 ? s.tag3 : s.tag2}>
                  {t.label}
                </em>
              ))}
            </span>
          )}
          <span className={s.area}>{w.area}</span>
          <span className={s.meta}>
            {w.sender} · <Until w={w} />
          </span>
        </span>
        <ChevronDown className={open ? s.chevOpen : s.chev} aria-hidden />
      </button>
      {open && (
        <div className={s.text}>
          {text === null ? (
            <p className={s.muted}>Loading the full text…</p>
          ) : text === "err" ? (
            <p>
              {w.event} for {w.area}. Issued by {w.sender}, <Until w={w} />.{" "}
              <span className={s.muted}>
                The National Weather Service didn&apos;t send the full text just
                now; open this again in a minute.
              </span>
            </p>
          ) : (
            <>
              <pre>{text.description}</pre>
              {text.instruction && (
                <>
                  <p className="eyebrow">What to do</p>
                  <pre>{text.instruction}</pre>
                </>
              )}
            </>
          )}
        </div>
      )}
    </article>
  );
}

/** Active Warnings: counters, the national map, the most serious now, and every alert. */
export function WarningsView() {
  /** Null until the first list arrives: never "no warnings" while they are still loading. */
  const [list, setList] = useState<Warning[] | null>(null);
  const [failed, setFailed] = useState(false);
  const items = useMemo(() => list ?? [], [list]);
  const [map, setMap] = useState<MapData | null | "err">(null);
  const [state, setState] = useState("");
  const [type, setType] = useState("");
  const [here, setHere] = useState<string[]>([]);
  const { active } = usePlaces();
  // A warning arrives once per device: ones issued while the page is open, and (B6) ones issued
  // in the last 10 minutes that this phone hasn't shown before. Older ones never animate.
  const seen = useRef<Set<string> | null>(null);
  const [arrived, setArrived] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    if (!list) return;
    let shown: string[] = [];
    try {
      shown = JSON.parse(localStorage.getItem("sswx-warn-seen") ?? "[]");
    } catch {}
    seen.current ??= new Set(
      list
        .filter(
          (w) =>
            shown.includes(w.id) ||
            !(Date.now() - Date.parse(w.sent) < 10 * 60_000),
        )
        .map((w) => w.id),
    );
    const fresh = list.filter((w) => !seen.current!.has(w.id)).map((w) => w.id);
    try {
      localStorage.setItem(
        "sswx-warn-seen",
        JSON.stringify([...new Set([...fresh, ...shown])].slice(0, 300)),
      );
    } catch {}
    if (!fresh.length) return;
    fresh.forEach((id) => seen.current!.add(id));
    setArrived(new Set(fresh));
    const t = setTimeout(() => setArrived(new Set()), 4000);
    return () => clearTimeout(t);
  }, [list]);

  useEffect(() => {
    const load = () =>
      fetch("/api/warnings")
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((d) => {
          setList(d.items);
          setFailed(false);
        })
        .catch(() => setFailed(true));
    // A refresh that fails leaves the map that is up; it asks again in two minutes.
    const loadMap = () =>
      fetch("/api/warnings/map")
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then(setMap)
        .catch(() => setMap((m) => m ?? "err"));
    return pollWhileVisible(() => {
      load();
      loadMap();
    }, 120_000);
  }, []);

  useEffect(() => {
    if (!active) return;
    let live = true;
    alertIdsAt(active.lat, active.lon).then((ids) => live && setHere(ids));
    return () => {
      live = false;
    };
  }, [active, list]);

  const mine = items.filter((w) => here.includes(w.id));
  const calm = mine.some((w) => /Warning/.test(w.event));
  const states = useMemo(
    () => [...new Set(items.flatMap((w) => w.states))].sort(),
    [items],
  );
  const shown = items.filter(
    (w) =>
      (!state || w.states.includes(state)) &&
      (!type || TYPES.find((t) => t.id === type)!.re.test(w.event)),
  );
  const count = (re: RegExp) => items.filter((w) => re.test(w.event)).length;
  const top = items.filter((w) => w.rank <= 9).slice(0, 5);

  return (
    <div className={s.wrap} data-calm={calm || undefined}>
      {mine.length > 0 && (
        <section className={s.mine}>
          <Siren aria-hidden />
          <div>
            <b>
              In effect for {active?.label}:{" "}
              {mine.map((w) => w.event).join(", ")}
            </b>
            {calm && (
              <span>Animations are paused on this page while it lasts.</span>
            )}
          </div>
        </section>
      )}

      <section className={s.stats}>
        {[
          ["Tornado", count(/^Tornado Warning$/), "#ff0000"],
          ["Severe T-storm", count(/^Severe Thunderstorm Warning$/), "#ffa500"],
          ["Flash flood", count(/^Flash Flood Warning$/), "#ff4d4d"],
          ["All warnings", count(/Warning$/), "var(--accent)"],
        ].map(([label, n, c], i) => (
          <div
            key={label as string}
            className={`${s.stat} ${(n as number) > 0 && i < 3 ? s.statHot : ""}`}
            style={{ ["--c" as string]: c as string, ["--i" as string]: i }}
          >
            <b>{list ? <CountUp value={n as number} /> : "–"}</b>
            <span>{label}</span>
          </div>
        ))}
      </section>

      <UsMap
        title="Active watches, warnings & advisories"
        sub={null}
        legend={map && map !== "err" ? map.legend : []}
        status={
          map === null
            ? "loading"
            : map === "err"
              ? "error"
              : map.polys.length
                ? "ready"
                : "empty"
        }
        file="sswx-warnings"
        zoomable
      >
        {map && map !== "err" && (
          <WarnPolys polys={map.polys} page="warnings" />
        )}
      </UsMap>

      {top.length > 0 && (
        <section className="grid gap-2">
          <p className="eyebrow">Most serious right now</p>
          {top.map((w, i) => (
            <Card key={w.id} w={w} i={i} big arrived={arrived.has(w.id)} />
          ))}
        </section>
      )}

      <section className="grid gap-3">
        <div className={s.filters}>
          <select
            value={state}
            onChange={(e) => setState(e.target.value)}
            aria-label="State"
          >
            <option value="">All states</option>
            {states.map((st) => (
              <option key={st}>{st}</option>
            ))}
          </select>
          <div className={s.chips}>
            {TYPES.map((t) => (
              <Chip
                key={t.id}
                pressed={type === t.id}
                onClick={() => setType(type === t.id ? "" : t.id)}
              >
                {t.label}
              </Chip>
            ))}
          </div>
        </div>
        <p className="eyebrow" role="status">
          {list
            ? `${shown.length} active ${shown.length === 1 ? "alert" : "alerts"}${state && ` in ${state}`}`
            : failed
              ? "Alerts aren't loading"
              : "Loading every active alert…"}
        </p>
        {list && failed && (
          <p className={s.empty}>
            Newer alerts aren&apos;t loading right now, so this list may be
            missing some. Trying again every two minutes.
          </p>
        )}
        {!list ? (
          failed ? (
            <p className={s.empty}>
              The National Weather Service alert feed isn&apos;t answering right
              now. Trying again every two minutes.
            </p>
          ) : (
            [0, 1, 2].map((i) => (
              <div
                key={i}
                aria-hidden
                className="h-24 animate-pulse rounded-2xl border border-line bg-surface"
              />
            ))
          )
        ) : shown.length === 0 ? (
          type || state ? (
            <p className={s.empty}>Nothing active for this filter.</p>
          ) : (
            <EmptyState next={nextWatch("warnings", new Date().getMonth())} />
          )
        ) : (
          shown
            .slice(0, 150)
            .map((w, i) => (
              <Card key={w.id} w={w} i={i} arrived={arrived.has(w.id)} />
            ))
        )}
        {shown.length > 150 && (
          <p className={s.muted}>
            Showing the 150 most serious. Narrow by state or type to see the
            rest.
          </p>
        )}
        <p className={s.muted}>Marine alerts are left out.</p>
      </section>
    </div>
  );
}
