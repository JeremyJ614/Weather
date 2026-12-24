"use client";

import { Wait } from "@/components/ui/Wait";
import {
  Activity,
  useEffect,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import {
  CalendarRange,
  Crosshair,
  Database,
  MapPinned,
  Siren,
  Tornado,
  X,
} from "lucide-react";
import { HomeTabs } from "@/features/news/HomeTabs";
import { UsMap, type MapDetail } from "@/features/maps/UsMap";
import {
  DAT_FIRST_YEAR,
  SPC_FIRST,
  mergeTracks,
  useSpcTracks,
} from "./spcTracks";
import type { GeoIn } from "@/features/maps/geoWork";
import { pick, type Colors } from "@/lib/colors/pick";
import {
  STORM_COLOR as WARN,
  TAG_LABEL,
  type WarnTag,
} from "@/lib/warnings/storm";
import type { Track, WarnPoly } from "@/lib/history/data";
import { EF_ORDER, efColor, trackLines } from "@/lib/history/lines";
import type { TornadoHomeData } from "@/lib/tornado/home";
import {
  CampaignProvider,
  trackKey,
  useCampaign,
  warnKey,
  type Campaign,
} from "./Campaign";
// Founders only, so it loads on its own (the page's JavaScript budget).
const CampaignBar = dynamic(
  () => import("./CampaignBar").then((m) => m.CampaignBar),
  { loading: () => null },
);
// Picking helpers load with the first tap, not with the page.
export const loadPick = () => import("./pick");
// Fetched while the page settles: a pick then needs nothing new, so a deploy in between
// (whose old pieces 404 and reload the page) can't reset what you picked.
export const warm = () => {
  void loadPick().catch(() => undefined);
  void import("@/features/maps/glide").catch(() => undefined);
};
export type Box = { x: number; y: number; w: number; key: string };
// Loaded when its tab opens, so the page's first load stays light.
// Loaded when its tab opens (the page's JavaScript budget).
const Warnings = dynamic(() => import("./Warnings").then((m) => m.Warnings), {
  loading: () => <Wait as="list" h={408} />,
});
const TornadoHome = dynamic(
  () => import("./tornado-database/Home").then((m) => m.TornadoHome),
  { ssr: false },
);
import s from "./History.module.css";

export const KIND = {
  TO: "Tornado Warning",
  SV: "Severe Thunderstorm Warning",
  FF: "Flash Flood Warning",
} as const;
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
/** Short names for the impact chips (the legend keeps the full ones). */
export const TAG_CHIP: Record<WarnTag, string> = {
  emergency: "Emergency",
  pds: "PDS",
  destructive: "Destructive",
  considerable: "Considerable",
  observed: "Tornado observed",
};
/** A warning's time: date and time (Central) when it has one. */
export const when = (iso: string) =>
  iso.length > 10
    ? new Date(iso).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "America/Chicago",
        timeZoneName: "short",
      })
    : day(iso);
export const day = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
export const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Above this many warnings the map draws them as one picture (smooth on phones). */
export const RASTER_FROM = 6000;
export type Kind = keyof typeof KIND;
export { efColor };
export const warnColor = (colors: Colors, k: Kind) =>
  pick(colors, `warn:${KIND[k]}`, WARN[KIND[k]]);
type PickMod = typeof import("./pick");
export const NO_T: Track[] = [];
export const NO_W: WarnPoly[] = [];
/** Town lookups already made this visit, so a long campaign only looks up what's new. */
const TOWNS = new Map<string, readonly string[]>();
async function trackWhere(m: PickMod, t: Track) {
  const { a, b } = m.ends(t.d);
  const [from, to] = await Promise.all([
    m.nearTown(a[0], a[1]),
    m.nearTown(b[0], b[1]),
  ]);
  const st = t.st ? `, ${t.st}` : "";
  return [
    from && to && from !== to
      ? `From near ${from} to near ${to}${st}`
      : `Near ${from ?? to ?? "?"}${st}`,
    `Touchdown ${m.latLon(a[0], a[1])} · NWS ${t.wfo}`,
  ];
}
async function warnWhere(m: PickMod, p: WarnPoly) {
  const [x, y] = m.middle(p.d);
  const town = await m.nearTown(x, y);
  return [`Near ${town ?? "?"}${p.st ? `, ${p.st}` : ""} · ${m.latLon(x, y)}`];
}
/** Where each picked track went and where each picked warning sat, in towns. */
export function useTowns(tracks: Track[], warns: WarnPoly[]) {
  const [where, setWhere] = useState<Record<string, readonly string[]>>({});
  useEffect(() => {
    if (!tracks.length && !warns.length) return;
    let live = true;
    void loadPick()
      .then(async (m) => {
        await Promise.all([
          ...tracks
            .filter((t) => !TOWNS.has(trackKey(t)))
            .map(async (t) => TOWNS.set(trackKey(t), await trackWhere(m, t))),
          ...warns
            .filter((p) => !TOWNS.has(warnKey(p)))
            .map(async (p) => TOWNS.set(warnKey(p), await warnWhere(m, p))),
        ]);
        if (!live) return;
        const next: Record<string, readonly string[]> = {};
        for (const t of tracks) next[trackKey(t)] = TOWNS.get(trackKey(t))!;
        for (const p of warns) next[warnKey(p)] = TOWNS.get(warnKey(p))!;
        setWhere(next);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [tracks, warns]);
  return where;
}
const trackDetail = (
  colors: Colors,
  where: Record<string, readonly string[]>,
  t: Track,
): MapDetail => ({
  title: `${t.ef} tornado · ${day(t.date)}`,
  color: efColor(colors, t.ef),
  lines: [
    `${t.miles} mi long${t.yards ? ` · ${t.yards.toLocaleString("en-US")} yd wide` : ""}${t.deaths || t.hurt ? ` · ${t.deaths} killed, ${t.hurt} hurt` : ""}`,
    ...(where[trackKey(t)] ?? [`${t.st ? `${t.st} · ` : ""}NWS ${t.wfo}`]),
  ],
});
export const warnDetail = (
  colors: Colors,
  where: Record<string, readonly string[]>,
  p: WarnPoly,
): MapDetail => ({
  title: `${KIND[p.kind]} · ${when(p.date)}`,
  color: warnColor(colors, p.kind),
  lines: [
    p.tag ? TAG_LABEL[p.tag] : "Base warning (no impact tag)",
    ...(where[warnKey(p)] ?? (p.st ? [`In ${p.st}`] : [])),
  ],
});

/** A campaign drawn over either map: warnings under, tracks on top, all glowing. */
function CampaignLayer({ cam, colors }: { cam: Campaign; colors: Colors }) {
  return (
    <g aria-hidden>
      {cam.warnings.map((p) => (
        <g key={warnKey(p)}>
          <path d={p.d} className={s.pickedGlow} />
          <path
            d={p.d}
            fill={warnColor(colors, p.kind)}
            fillOpacity={0.85}
            stroke="#fff"
            className={s.pickedPoly}
          />
        </g>
      ))}
      <g className={s.picked}>
        {cam.tracks.map((t) => (
          <g key={trackKey(t)}>
            <path d={t.d} className={s.glow} />
            <path d={t.d} className={s.halo} />
            <path d={t.d} stroke={efColor(colors, t.ef)} />
          </g>
        ))}
      </g>
    </g>
  );
}
/** Everything a campaign adds to a map: details, legend, title, file name and tools. */
export function useCampaignMap(
  colors: Colors,
  solo: boolean,
  setSolo: (v: boolean) => void,
  setBox: (b: Box) => void,
) {
  const camp = useCampaign();
  const cam = camp.active;
  const where = useTowns(cam?.tracks ?? NO_T, cam?.warnings ?? NO_W);
  if (!cam) return null;
  const n = cam.tracks.length + cam.warnings.length;
  const details = [
    ...cam.tracks.map((t) => trackDetail(colors, where, t)),
    ...cam.warnings.map((p) => warnDetail(colors, where, p)),
  ];
  const efs = EF_ORDER.filter((ef) => cam.tracks.some((t) => t.ef === ef));
  const kinds = (Object.keys(KIND) as Kind[]).filter((k) =>
    cam.warnings.some((p) => p.kind === k),
  );
  const showAll = () =>
    void loadPick().then((m) =>
      setBox(
        m.fitAll(
          [...cam.tracks.map((t) => t.d), ...cam.warnings.map((p) => p.d)],
          String(Math.random()),
        ),
      ),
    );
  return {
    camp,
    cam,
    n,
    details,
    efs,
    kinds,
    title: `${cam.name} · ${cam.tracks.length} ${cam.tracks.length === 1 ? "track" : "tracks"}, ${cam.warnings.length} ${cam.warnings.length === 1 ? "warning" : "warnings"}`,
    file: `sswx-campaign-${
      cam.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "picks"
    }`,
    layer: n > 0 && <CampaignLayer cam={cam} colors={colors} />,
    remove: (i: number) =>
      i < cam.tracks.length
        ? camp.toggleTrack(cam.tracks[i], false)
        : camp.toggleWarn(cam.warnings[i - cam.tracks.length], false),
    tools: n > 0 && (
      <>
        <button type="button" onClick={showAll}>
          Show all
        </button>
        <button
          type="button"
          aria-pressed={solo}
          onClick={() => setSolo(!solo)}
        >
          Campaign only
        </button>
      </>
    ),
  };
}

/**
 * What the History maps asked for this visit, kept ten minutes: going back to a tab or a period
 * asks for nothing and hands over the very same data, so its map has nothing to redo (bug 462).
 */
const KEEP_MS = 10 * 60_000;
const KEEP_N = 12;
const kept = new Map<string, { at: number; p: Promise<unknown> }>();
export function ask<T>(url: string, ahead = false): Promise<T> {
  const k = kept.get(url);
  if (k && Date.now() - k.at < KEEP_MS) return k.p as Promise<T>;
  const p = fetch(url, ahead ? { priority: "low" } : undefined).then((r) =>
    r.ok ? (r.json() as Promise<T>) : Promise.reject(new Error(url)),
  );
  kept.delete(url);
  kept.set(url, { at: Date.now(), p });
  if (kept.size > KEEP_N) kept.delete(kept.keys().next().value!);
  p.catch(() => {
    if (kept.get(url)?.p === p) kept.delete(url);
  });
  return p;
}
/** The warnings the tab opens on: the shortest window with one in it, found by the server. */
export const OPENING_WARNINGS = "/api/history/warnings?days=auto";
/** The Tornado Database's front map: every surveyed path of last year and this one. */
export const pathsUrl = (year: number) =>
  `/api/history/tornadoes?from=${year - 1}-01-01&to=${new Date().toISOString().slice(0, 10)}`;
/** The other tabs' code and first data, fetched quietly so they open with their map filled in. */
function loadAhead(year: number | null) {
  const net = (navigator as { connection?: { saveData?: boolean } }).connection;
  if (net?.saveData) return;
  const quiet = () => undefined;
  void import("./Warnings").catch(quiet);
  void ask(OPENING_WARNINGS, true).catch(quiet);
  if (year === null) return;
  void import("./tornado-database/Home").catch(quiet);
  void ask(pathsUrl(year), true).catch(quiet);
}

/** Loads one JSON endpoint per key, remembering what it already fetched this visit. */
export function useJson<T>(url: string | null) {
  const [res, setRes] = useState<{ url: string; d: T | "error" } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    ask<T>(url)
      .then(
        (d) =>
          live && setRes((r) => (r?.url === url && r.d === d ? r : { url, d })),
      )
      .catch(() => live && setRes({ url, d: "error" }));
    return () => {
      live = false;
    };
  }, [url]);
  return url && res?.url === url ? res.d : null;
}

/** This year on the phone's clock (the page itself may have been built last year). */
function useThisYear(built: number) {
  const [y, setY] = useState(built);
  useEffect(() => {
    queueMicrotask(() => setY(new Date().getFullYear()));
  }, []);
  return y;
}

/** Pick dates: a from/to pair, checked against the allowed span before it's used. */
function Range({
  min,
  maxDays,
  onPick,
}: {
  min: string;
  maxDays: number;
  onPick: (from: string, to: string) => void;
}) {
  const [today] = useState(() => ymd(new Date()));
  const [from, setFrom] = useState(() =>
    ymd(new Date(Date.parse(today) - 30 * 86400_000)),
  );
  const [to, setTo] = useState(today);
  const span = (Date.parse(to) - Date.parse(from)) / 86400_000;
  const err =
    !from || !to
      ? "Pick both dates."
      : from > to
        ? "The start comes after the end."
        : from < min
          ? `The archive starts ${day(min)}.`
          : span > maxDays
            ? `Up to ${maxDays === 731 ? "two years" : "one year"} at a time.`
            : null;
  return (
    <div className={s.range}>
      <label>
        From
        <input
          type="date"
          value={from}
          min={min}
          max={today}
          onChange={(e) => setFrom(e.target.value)}
        />
      </label>
      <label>
        To
        <input
          type="date"
          value={to}
          min={min}
          max={today}
          onChange={(e) => setTo(e.target.value)}
        />
      </label>
      <button
        type="button"
        disabled={Boolean(err)}
        onClick={() => onPick(from, to)}
      >
        Show
      </button>
      {err && <small role="status">{err}</small>}
    </div>
  );
}

/**
 * The two filters every History map takes (owner's follow-up #3): a date range and a state
 * checklist, side by side so nobody has to hunt for them.
 */
export function Filters({
  what,
  dates,
  custom,
  min,
  maxDays,
  onDates,
  counts,
  only,
  setOnly,
}: {
  what: string;
  dates: string;
  custom: boolean;
  min: string;
  maxDays: number;
  onDates: (from: string, to: string) => void;
  counts: [string, number][];
  only: Set<string> | null;
  setOnly: (v: Set<string> | null) => void;
}) {
  const [open, setOpen] = useState<"dates" | "states" | null>(null);
  const toggle = (k: "dates" | "states") =>
    setOpen((o) => (o === k ? null : k));
  const all = counts.map(([x]) => x);
  return (
    <div className="grid gap-2">
      <div className={s.filters}>
        <button
          type="button"
          aria-expanded={open === "dates"}
          data-on={custom || undefined}
          onClick={() => toggle("dates")}
        >
          <CalendarRange aria-hidden />
          <span>
            <small>Dates</small>
            {custom ? dates : "Pick from / to"}
          </span>
        </button>
        <button
          type="button"
          aria-expanded={open === "states"}
          data-on={only ? true : undefined}
          onClick={() => toggle("states")}
        >
          <MapPinned aria-hidden />
          <span>
            <small>States</small>
            {only
              ? only.size
                ? `${[...only].slice(0, 4).join(", ")}${only.size > 4 ? ` +${only.size - 4}` : ""}`
                : "None"
              : "All states"}
          </span>
        </button>
      </div>
      {open === "dates" && (
        <Range
          min={min}
          maxDays={maxDays}
          onPick={(from, to) => {
            onDates(from, to);
            setOpen(null);
          }}
        />
      )}
      {open === "states" && (
        <div className={s.statePanel}>
          <div className={s.stateTools}>
            <button type="button" onClick={() => setOnly(null)}>
              All
            </button>
            <button type="button" onClick={() => setOnly(new Set())}>
              None
            </button>
            <button type="button" onClick={() => setOpen(null)}>
              Done
            </button>
          </div>
          <div className={s.stateGrid} role="group" aria-label="States">
            {counts.map(([st, n]) => (
              <label key={st}>
                <input
                  type="checkbox"
                  checked={!only || only.has(st)}
                  onChange={(e) => {
                    const next = new Set(only ?? all);
                    if (e.target.checked) next.add(st);
                    else next.delete(st);
                    setOnly(next.size === all.length ? null : next);
                  }}
                />
                {st} <small>{n.toLocaleString("en-US")}</small>
              </label>
            ))}
            {!counts.length && (
              <p className={s.muted}>States show once the {what} load.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Severe Weather History: tornado tracks, the warning archive and the Tornado Database. */
export function HistoryView({
  colors,
  year,
  db,
  first,
}: {
  colors: Colors;
  year: number;
  first?: string;
  /** The Tornado Database tab's data; null when the owner has it switched off. */
  db: TornadoHomeData | null;
}) {
  // Z4 a05: a tab that was opened and is hidden again keeps its state but stops its map,
  // observers and timers until it shows again.
  const [tab, setTab] = useState("h-tor");
  const ahead = db ? year : null;
  useEffect(() => {
    const t = setTimeout(() => loadAhead(ahead), 2500);
    return () => clearTimeout(t);
  }, [ahead]);
  const live = (id: string, node: ReactNode) => (
    <Activity mode={tab === id ? "visible" : "hidden"}>{node}</Activity>
  );
  // An address ending #tornado-database (or #h-warn) opens that tab: a link, a refresh or the old
  // Tornado Database address redirecting here. Choosing a tab keeps the address in step.
  useEffect(() => {
    const open = () =>
      document
        .getElementById(`tab-${decodeURIComponent(location.hash.slice(1))}`)
        ?.click();
    // A task of its own: opening a tab flushes React's work, which can't happen inside an effect.
    const first = setTimeout(open, 0);
    addEventListener("hashchange", open);
    return () => {
      clearTimeout(first);
      removeEventListener("hashchange", open);
    };
  }, []);
  return (
    <CampaignProvider>
      <div
        className="grid gap-4"
        onClickCapture={(e) => {
          const tab = (e.target as Element).closest?.("[role=tab]");
          if (!tab?.id.startsWith("tab-")) return;
          const id = tab.id.slice(4);
          history.replaceState(
            history.state,
            "",
            id === "h-tor" ? location.pathname : `#${id}`,
          );
        }}
      >
        <CampaignBar />
        <HomeTabs
          label="History"
          onChange={setTab}
          tabs={[
            {
              id: "h-tor",
              label: "Tornado Tracks",
              icon: <Tornado aria-hidden />,
              panel: live(
                "h-tor",
                <Tornadoes colors={colors} year={year} first={first} />,
              ),
            },
            {
              id: "h-warn",
              label: "Warnings",
              icon: <Siren aria-hidden />,
              panel: live("h-warn", <Warnings colors={colors} />),
            },
            ...(db
              ? [
                  {
                    id: "tornado-database",
                    label: "Tornado Database",
                    icon: <Database aria-hidden />,
                    panel: live(
                      "tornado-database",
                      <TornadoHome
                        colors={colors}
                        views={db.views}
                        famous={db.famous}
                        year={year}
                      />,
                    ),
                  },
                ]
              : []),
          ]}
        />
        <p className={s.foot}>
          Sources: NWS Damage Assessment Toolkit (surveyed tracks; recent
          surveys may still be in progress), the Iowa Environmental Mesonet
          storm-based warning archive and NOAA Storm Prediction Center&apos;s
          tornado record since 1950 (Tornado Database). Finished years and
          months are cached, so they open instantly.
        </p>
      </div>
    </CampaignProvider>
  );
}

function Tornadoes({
  colors,
  year: built,
  first,
}: {
  colors: Colors;
  year: number;
  /** This year's paths, ready drawn by the server (`/api/history/first`). */
  first?: string;
}) {
  useEffect(() => {
    const t = setTimeout(warm, 1500);
    return () => clearTimeout(t);
  }, []);
  const year = useThisYear(built);
  const periods = useMemo(
    () => [
      ...Array.from({ length: 8 }, (_, i) => ({
        id: `year=${year - i}`,
        label: String(year - i),
      })),
      ...Array.from({ length: year - 8 - SPC_FIRST + 1 }, (_, i) => ({
        id: `year=${year - 8 - i}`,
        label: String(year - 8 - i),
        older: true,
      })),
      { id: "famous", label: "Before 1950", older: true },
      { id: "days=30", label: "30 days" },
      { id: "days=90", label: "90 days" },
      { id: "days=365", label: "12 months" },
    ],
    [year],
  );
  // Opens on this year, always (Fix list 2026-10-30 #7).
  const [chosen, setChosen] = useState<string | null>(null);
  const period = chosen ?? `year=${year}`;
  const [hide, setHide] = useState<Set<string>>(new Set());
  const [only, setOnly] = useState<Set<string> | null>(null);
  // Picked tracks (tap one on the map or in the lists); Multi Select keeps adding.
  const [picked, setPicked] = useState<Track[]>([]);
  const [multi, setMulti] = useState(false);
  const [box, setBox] = useState<Box>();
  // A founder's open campaign keeps every pick on the map through any change of filters.
  const [solo, setSolo] = useState(false);
  const cm = useCampaignMap(colors, solo, setSolo, setBox);
  const cam = cm?.cam ?? null;
  const clear = () => {
    if (cam) return;
    setPicked([]);
    setMulti(false);
    setBox(undefined);
  };
  const mapId = useId();
  // W3: the damage survey for the years it covers, SPC's database for every tornado since 1950.
  const datYear = Number(new URLSearchParams(period).get("year") || year);
  const asksDat =
    period !== "famous" && datYear >= Math.max(DAT_FIRST_YEAR, year - 15);
  const dat = useJson<{ tracks: Track[] }>(
    asksDat ? `/api/history/tornadoes?${period}` : null,
  );
  const spc = useSpcTracks(period);
  const datOk = useMemo(
    () => (!asksDat ? [] : dat && dat !== "error" ? dat.tracks : null),
    [asksDat, dat],
  );
  // SPC's own tracks show at once; the survey's exact paths join them when they land.
  const adding = asksDat && dat === null;
  const data: { tracks: Track[] } | "error" | null =
    spc === null || (adding && !spc.length)
      ? null
      : asksDat && dat === "error" && !spc.length
        ? "error"
        : { tracks: [] };
  const all = useMemo(
    () => (spc ? mergeTracks(datOk ?? [], spc) : []),
    [datOk, spc],
  );
  // The states this period has tracks in, busiest first.
  const stateCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of all) if (t.st) m.set(t.st, (m.get(t.st) ?? 0) + 1);
    return [...m.entries()].sort(
      (a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1),
    );
  }, [all]);
  // Everything below follows the filters on screen: period, states and ratings.
  const inStates = useMemo(
    () => (only ? all.filter((t) => only.has(t.st)) : all),
    [all, only],
  );
  const shown = useMemo(
    () => inStates.filter((t) => !hide.has(t.ef)),
    [inStates, hide],
  );
  const c = (ef: string) => efColor(colors, ef);
  const bare = Boolean(cam && solo);
  // The same tracks as real geometry, so a basemap draws them itself (sharp at any zoom).
  const camTracks = cam?.tracks;
  const camWarns = cam?.warnings;
  const geo = useMemo<GeoIn>(
    () => ({
      lines: bare ? [] : trackLines(shown, colors),
      picked: camTracks
        ? [
            ...(camWarns ?? []).map((p) => ({
              d: p.d,
              c: warnColor(colors, p.kind),
              fill: true,
            })),
            ...camTracks.map((t) => ({ d: t.d, c: efColor(colors, t.ef) })),
          ]
        : picked.map((t) => ({ d: t.d, c: efColor(colors, t.ef) })),
    }),
    [bare, shown, colors, camTracks, camWarns, picked],
  );
  const count = (ef: string) => inStates.filter((t) => t.ef === ef).length;
  const strong = shown.filter((t) =>
    ["EF3", "EF4", "EF5"].includes(t.ef),
  ).length;
  const longest = shown.reduce<Track | null>(
    (a, t) => (!a || t.miles > a.miles ? t : a),
    null,
  );
  const deaths = shown.reduce((a, t) => a + t.deaths, 0);
  const hurt = shown.reduce((a, t) => a + t.hurt, 0);
  const isYear = period.startsWith("year=");
  const months = MONTHS.map(
    (_, i) => shown.filter((t) => Number(t.date.slice(5, 7)) === i + 1).length,
  );
  const peak = Math.max(1, ...months);
  const rank = (t: Track) => EF_ORDER.indexOf(t.ef);
  const strongest = [...shown]
    .sort((a, b) => rank(b) - rank(a) || b.miles - a.miles)
    .slice(0, 5);
  const longestFive = [...shown].sort((a, b) => b.miles - a.miles).slice(0, 5);
  const status = bare
    ? "ready"
    : !data
      ? "loading"
      : data === "error"
        ? "error"
        : shown.length
          ? "ready"
          : "empty";
  const label = chosen?.startsWith("from=")
    ? chosen
        .split("&")
        .map((x) => day(x.slice(x.indexOf("=") + 1)))
        .join(" – ")
    : periods.find((p) => p.id === period)?.label;
  const fit = (ds: string[]) =>
    void loadPick().then((m) =>
      setBox(ds.length ? m.fitAll(ds, String(Math.random())) : undefined),
    );
  const choose = (t: Track) => {
    if (cm) return cm.camp.toggleTrack(t);
    const next = multi
      ? picked.includes(t)
        ? picked.filter((x) => x !== t)
        : [...picked, t]
      : [t];
    setPicked(next);
    void loadPick().then((m) =>
      setBox(
        next.length
          ? m.fitAll(
              next.map((x) => x.d),
              String(Math.random()),
            )
          : undefined,
      ),
    );
  };
  const go = (t: Track) => {
    if (cm) {
      cm.camp.toggleTrack(t, true);
      fit([t.d]);
    } else choose(t);
    document
      .getElementById(mapId)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  // A tap picks the nearest track within a few screen pixels.
  const onTap = (x: number, y: number, px: number) =>
    void loadPick().then((m) => {
      let best: Track | null = null;
      let bd = 7 * px;
      const pool = cam
        ? bare
          ? cam.tracks
          : [...shown, ...cam.tracks]
        : shown;
      for (const t of pool) {
        const d = m.distTo(t.d, x, y);
        if (d < bd) {
          bd = d;
          best = t;
        }
      }
      if (best) choose(best);
    });
  const where = useTowns(cam ? NO_T : picked, NO_W);
  const details: MapDetail[] = cm
    ? cm.details
    : picked.map((t) => trackDetail(colors, where, t));
  const isOn = (t: Track) => (cm ? cm.camp.hasTrack(t) : picked.includes(t));
  const list = (ts: Track[], title: string) => (
    <section className={s.card}>
      <h3>{title}</h3>
      <ol className={s.top}>
        {ts.map((t, i) => (
          <li key={i} style={{ ["--c" as string]: c(t.ef) }}>
            <button
              type="button"
              onClick={() => go(t)}
              aria-current={isOn(t) || undefined}
              aria-label={`${t.ef}, ${t.miles} miles, ${day(t.date)}${t.st ? `, ${t.st}` : ""}: show on the map`}
            >
              <b>{t.ef}</b>
              <span>
                {t.miles} mi · {t.yards ? `${t.yards} yd wide · ` : ""}
                {day(t.date)}
                {t.deaths ? ` · ${t.deaths} killed` : ""}
              </span>
              <small>
                {t.st ? `${t.st} · ` : ""}NWS {t.wfo}
              </small>
              <Crosshair aria-hidden />
            </button>
          </li>
        ))}
      </ol>
    </section>
  );

  return (
    <div className="grid gap-3">
      <div className={s.pills} role="group" aria-label="Period">
        {periods
          .filter((p) => !("older" in p))
          .map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={p.id === period}
              onClick={() => {
                setChosen(p.id);
                clear();
              }}
            >
              {p.label}
            </button>
          ))}
        <select
          aria-label="Older years"
          className={s.older}
          value={
            periods.some((p) => "older" in p && p.id === period) ? period : ""
          }
          onChange={(e) => {
            if (!e.target.value) return;
            setChosen(e.target.value);
            clear();
          }}
        >
          <option value="">Older…</option>
          {periods
            .filter((p) => "older" in p)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
        </select>
      </div>
      <Filters
        what="tracks"
        dates={label ?? ""}
        custom={Boolean(chosen?.startsWith("from="))}
        min="1950-01-01"
        maxDays={731}
        onDates={(from, to) => {
          setChosen(`from=${from}&to=${to}`);
          clear();
        }}
        counts={stateCounts}
        only={only}
        setOnly={(v) => {
          setOnly(v);
          clear();
        }}
      />
      <div className={s.band}>
        <div>
          <b>{data ? shown.length.toLocaleString("en-US") : "–"}</b>
          <span>surveyed tornado tracks</span>
        </div>
        <div>
          <b>{data ? strong : "–"}</b>
          <span>EF3 or stronger</span>
        </div>
        <div>
          <b>{longest ? `${longest.miles} mi` : "–"}</b>
          <span>longest track</span>
        </div>
        <div>
          <b>{data ? deaths : "–"}</b>
          <span>deaths · {hurt} hurt, in surveyed tornadoes</span>
        </div>
      </div>
      {adding && data && (
        <p className={s.muted} role="status">
          Adding the NWS damage surveys to SPC&apos;s record…
        </p>
      )}
      {inStates.length > 0 && (
        <div className={s.comp} role="img" aria-label="Tracks by rating">
          {EF_ORDER.map((ef) =>
            count(ef) ? (
              <i
                key={ef}
                style={{ flexGrow: count(ef), background: c(ef) }}
                title={`${ef}: ${count(ef)}`}
              />
            ) : null,
          )}
        </div>
      )}
      <div className={s.chips} role="group" aria-label="Show ratings">
        {EF_ORDER.map((ef) => (
          <button
            key={ef}
            type="button"
            aria-pressed={!hide.has(ef)}
            onClick={() => {
              const n = new Set(hide);
              if (n.has(ef)) n.delete(ef);
              else n.add(ef);
              setHide(n);
            }}
            style={{ ["--c" as string]: c(ef) }}
          >
            <i />
            {ef} <small>{count(ef)}</small>
          </button>
        ))}
      </div>
      <div id={mapId}>
        <UsMap
          steadyData
          // Only while the map is still the one the page opens with.
          first={!chosen && !only && !hide.size && !cam ? first : undefined}
          emptyNote="No surveyed tornadoes in this period."
          title={cm ? cm.title : `Tornado tracks · ${label}`}
          legend={[
            ...(bare ? cm!.efs : EF_ORDER).map((ef) => ({
              label: ef,
              color: c(ef),
            })),
            ...(cm?.kinds ?? []).map((k) => ({
              label: KIND[k],
              color: warnColor(colors, k),
            })),
          ]}
          status={status}
          file={
            cm ? cm.file : `sswx-tornado-tracks-${period.replace(/[=&]/g, "-")}`
          }
          story={
            cm || !data || data === "error"
              ? undefined
              : {
                  page: "Severe Weather History",
                  color: strongest[0] ? c(strongest[0].ef) : undefined,
                  dial: {
                    frac: strongest[0]
                      ? Math.max(0, Number(strongest[0].ef.slice(2)) || 0) / 5
                      : 0,
                    big: strongest[0]?.ef ?? "0",
                    small: "strongest",
                    kicker: `Surveyed tornadoes · ${label ?? ""}`,
                  },
                  name: `${shown.length.toLocaleString("en-US")} tornado${shown.length === 1 ? "" : "es"}`,
                  body: strongest[0]
                    ? `The strongest was rated ${strongest[0].ef} on ${day(strongest[0].date)} and stayed on the ground for ${strongest[0].miles} miles.`
                    : "No surveyed tornadoes in this period.",
                  tiles: [
                    {
                      k: "EF3 or stronger",
                      v: String(strong),
                      color: strong ? c("EF3") : undefined,
                    },
                    {
                      k: "Longest track",
                      v: longest ? `${longest.miles} mi` : "–",
                      sub: longest
                        ? `${longest.ef} · ${day(longest.date)}`
                        : undefined,
                    },
                    {
                      k: "Deaths",
                      v: String(deaths),
                      sub: `${hurt.toLocaleString("en-US")} hurt`,
                    },
                  ],
                  panels: [
                    {
                      label: "Strongest tornadoes",
                      bullets: strongest.map(
                        (t) =>
                          `${t.ef} in ${t.st}, ${day(t.date)}: ${t.miles} miles long${t.deaths ? `, ${t.deaths} ${t.deaths === 1 ? "death" : "deaths"}` : ""}`,
                      ),
                    },
                  ].filter((x) => x.bullets.length),
                  source: "NOAA tornado record and NWS damage surveys",
                }
          }
          maxZoom={60}
          towns
          geo={geo}
          focus={box}
          onTap={onTap}
          details={details}
          tools={
            cm
              ? cm.tools
              : picked.length > 0 && (
                  <>
                    <button
                      type="button"
                      aria-pressed={multi}
                      onClick={() => setMulti(!multi)}
                    >
                      Multi Select
                    </button>
                    <button type="button" onClick={clear}>
                      Clear
                    </button>
                  </>
                )
          }
          overlay={
            cm
              ? cm.layer
              : picked.length > 0 && (
                  <g className={s.picked} aria-hidden>
                    {picked.map((t, i) => (
                      <g key={i}>
                        <path d={t.d} className={s.glow} />
                        <path d={t.d} className={s.halo} />
                        <path d={t.d} stroke={c(t.ef)} />
                      </g>
                    ))}
                  </g>
                )
          }
        >
          {/* Weakest first so the strongest paths draw on top. Widths are in screen
              pixels once zoomed in, so a track stays a line, never a blob. */}
          {!bare &&
            EF_ORDER.map((ef, k) => (
              <g
                key={ef}
                className={s.tracks}
                stroke={c(ef)}
                style={{
                  ["--cw" as string]: 0.9 + k * 0.45,
                  ["--sw" as string]: 1.6 + k * 0.35,
                }}
              >
                {shown
                  .filter((t) => t.ef === ef)
                  .map((t, i) => (
                    <path key={i} d={t.d} />
                  ))}
              </g>
            ))}
        </UsMap>
      </div>
      {status === "empty" && (
        <p className={s.muted}>
          {all.length
            ? "No tracks match these filters."
            : "No surveyed tornado tracks in this period yet."}
        </p>
      )}
      {details.length > 0 && <Picked items={details} onRemove={cm?.remove} />}
      {shown.length > 0 && (
        <p className={s.muted}>
          {cm
            ? "Campaign on: tap a track to add it, tap it again to take it off. Picks from every year and filter stay on both maps."
            : "Tap a track on the map, or a tornado below, to highlight it; Multi Select picks as many as you like."}{" "}
          Zoom &amp; pan goes 60× in, with town names as you get closer.
        </p>
      )}
      {strongest.length > 0 && list(strongest, "Strongest tornadoes")}
      {longestFive.length > 0 && list(longestFive, "Longest tracks")}
      {isYear && shown.length > 0 && (
        <section className={s.card}>
          <h3>By month</h3>
          <div className={s.months}>
            {months.map((n, i) => (
              <div key={MONTHS[i]}>
                <i style={{ transform: `scaleY(${n / peak})` }} />
                <span>{MONTHS[i][0]}</span>
                <b>{n || ""}</b>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/** Month keys (YYYY-MM) a date range touches. */
export function Picked({
  items,
  onRemove,
}: {
  items: MapDetail[];
  /** In a campaign, each card can take its pick off the maps. */
  onRemove?: (i: number) => void;
}) {
  return (
    <section className={s.pickedList} aria-live="polite" aria-label="Picked">
      {items.map((it, i) => (
        <article key={i} style={{ ["--c" as string]: it.color }}>
          <b>{it.title}</b>
          {it.lines.map((l, j) => (
            <span key={j}>{l}</span>
          ))}
          {onRemove && (
            <button
              type="button"
              className={s.unpick}
              aria-label={`Take ${it.title} off the campaign`}
              onClick={() => onRemove(i)}
            >
              <X aria-hidden />
            </button>
          )}
        </article>
      ))}
    </section>
  );
}
