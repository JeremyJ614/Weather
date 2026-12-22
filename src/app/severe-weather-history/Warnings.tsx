"use client";

import { useEffect, useMemo, useState } from "react";
import { UsMap, type MapDetail } from "@/features/maps/UsMap";
import type { GeoIn } from "@/features/maps/geoWork";
import { pick, type Colors } from "@/lib/colors/pick";
import {
  TAG_COLOR,
  TAG_LABEL,
  WARN_TAGS,
  type WarnTag,
} from "@/lib/warnings/style";
import type { WarnPoly } from "@/lib/history/data";
import { RasterPaths } from "./RasterPaths";
import {
  Filters,
  KIND,
  NO_T,
  NO_W,
  Picked,
  RASTER_FROM,
  TAG_CHIP,
  day,
  efColor,
  loadPick,
  useCampaignMap,
  useJson,
  useTowns,
  warm,
  warnColor,
  warnDetail,
  ymd,
  type Box,
  type Kind,
} from "./HistoryView";
import s from "./History.module.css";

/** The Warnings tab of Severe Weather History, split out so it loads when the tab opens. */
function monthsOf(from: string, to: string) {
  const out: string[] = [];
  let [y, m] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

/**
 * Warnings for a window past 30 days, a month at a time (each month cached on the server and
 * at the edge), joined and trimmed to the window as they arrive.
 */
function useMonths(range: { from: string; to: string } | null) {
  const [got, setGot] = useState<{
    key: string;
    polys: WarnPoly[];
    done: number;
    of: number;
    failed: boolean;
  } | null>(null);
  const key = range ? `${range.from}/${range.to}` : null;
  useEffect(() => {
    if (!range || !key) return;
    let live = true;
    const months = monthsOf(range.from, range.to);
    // Z4 a02: the months of a batch are joined, trimmed and sorted once, when the batch has
    // landed, and the page hears about it once, not once per month.
    let merged: WarnPoly[] = [];
    let done = 0;
    let failed = false;
    const rank = { FF: 0, SV: 1, TO: 2 };
    const order = (a: WarnPoly, b: WarnPoly) =>
      rank[a.kind] - rank[b.kind] || a.tier - b.tier;
    const publish = () =>
      live &&
      setGot({
        key,
        polys: merged,
        done,
        of: months.length,
        failed,
      });
    // The first line of the status ("Loading month 1 of 12") shows at once.
    publish();
    (async () => {
      for (let i = 0; i < months.length && live; i += 3) {
        const batch = months.slice(i, i + 3);
        const landed: WarnPoly[][] = [];
        await Promise.all(
          batch.map((m) =>
            fetch(`/api/history/warnings?month=${m}`)
              .then((r) => (r.ok ? r.json() : Promise.reject()))
              .then((d: { polys: WarnPoly[] }) => landed.push(d.polys))
              .catch(() => {
                failed = true;
              }),
          ),
        );
        if (!live) return;
        done += batch.length;
        const fresh = landed
          .flat()
          .filter((p) => p.date >= range.from && p.date <= range.to);
        if (fresh.length) merged = [...merged, ...fresh].sort(order);
        publish();
      }
    })();
    return () => {
      live = false;
    };
    // `key` stands for the range.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return got?.key === key ? got : null;
}

export function Warnings({ colors }: { colors: Colors }) {
  useEffect(() => {
    const t = setTimeout(warm, 1500);
    return () => clearTimeout(t);
  }, []);
  const [win, setWin] = useState<
    { days: number } | { from: string; to: string }
  >({ days: 3 });
  const [only, setOnly] = useState<Set<string> | null>(null);
  // Which warnings to show (owner, 2026-11-02): by type, and by the impact wording NWS put on
  // them ("none" = a plain warning). Everything shows until a chip is switched off.
  const [hideKind, setHideKind] = useState<Set<string>>(new Set());
  const [hideTag, setHideTag] = useState<Set<string>>(new Set());
  const [picked, setPicked] = useState<WarnPoly[]>([]);
  const [multi, setMulti] = useState(false);
  const [box, setBox] = useState<Box>();
  const [solo, setSolo] = useState(false);
  const cm = useCampaignMap(colors, solo, setSolo, setBox);
  const bare = Boolean(cm && solo);
  const clear = () => {
    setPicked([]);
    setMulti(false);
    setBox(undefined);
  };
  const short = "days" in win && win.days <= 30;
  const range = useMemo(() => {
    if (short) return null;
    if ("from" in win) return win;
    const to = new Date();
    return {
      from: ymd(new Date(to.getTime() - win.days * 86400_000)),
      to: ymd(to),
    };
    // Recomputed only when the choice changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [win]);
  const quick = useJson<{ polys: WarnPoly[] }>(
    short && "days" in win ? `/api/history/warnings?days=${win.days}` : null,
  );
  // Quiet weeks happen: until a period is chosen, open on the shortest one with warnings in it.
  const [chosen, setChosen] = useState(false);
  const bareWindow =
    !chosen && quick && quick !== "error" && !quick.polys.length;
  useEffect(() => {
    if (!bareWindow) return;
    queueMicrotask(() =>
      setWin((w) =>
        "days" in w && w.days < 30 ? { days: w.days < 7 ? 7 : 30 } : w,
      ),
    );
  }, [bareWindow, quick]);
  const long = useMonths(range);
  const loaded = useMemo(
    () =>
      short
        ? quick && quick !== "error"
          ? quick.polys
          : []
        : (long?.polys ?? []),
    [short, quick, long],
  );
  const stateCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of loaded) if (p.st) m.set(p.st, (m.get(p.st) ?? 0) + 1);
    return [...m.entries()].sort(
      (a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1),
    );
  }, [loaded]);
  const inStates = useMemo(
    () => (only ? loaded.filter((p) => only.has(p.st ?? "")) : loaded),
    [loaded, only],
  );
  // Z4 a01: the visible list and every chip's count come from one pass over the warnings,
  // and are recomputed only when the warnings or the chip choices change.
  const { polys, kindCounts, tagCounts, shownKind, shownTag, strong } =
    useMemo(() => {
      const polys: WarnPoly[] = [];
      // Each chip counts what it would add, given the other row's choices.
      const kindCounts: Record<string, number> = {};
      const tagCounts: Record<string, number> = {};
      const shownKind: Record<string, number> = {};
      const shownTag: Record<string, number> = {};
      let strong = 0;
      for (const p of inStates) {
        const t = p.tag ?? "none";
        const kindOn = !hideKind.has(p.kind);
        const tagOn = !hideTag.has(t);
        if (tagOn) kindCounts[p.kind] = (kindCounts[p.kind] ?? 0) + 1;
        if (kindOn) tagCounts[t] = (tagCounts[t] ?? 0) + 1;
        if (kindOn && tagOn) {
          polys.push(p);
          shownKind[p.kind] = (shownKind[p.kind] ?? 0) + 1;
          if (p.tag) shownTag[p.tag] = (shownTag[p.tag] ?? 0) + 1;
          if (p.tier >= 2) strong += 1;
        }
      }
      return { polys, kindCounts, tagCounts, shownKind, shownTag, strong };
    }, [inStates, hideKind, hideTag]);
  const kindCount = (k: string) => kindCounts[k] ?? 0;
  const tagCount = (t: string) => tagCounts[t] ?? 0;
  const flip = (set: Set<string>, key: string) => {
    const n = new Set(set);
    if (n.has(key)) n.delete(key);
    else n.add(key);
    return n;
  };
  const c = (k: Kind) => warnColor(colors, k);
  const tagC = (t: WarnTag) => pick(colors, `warntag:${t}`, TAG_COLOR[t]);
  const n = (k: keyof typeof KIND) => shownKind[k] ?? 0;
  const tags = WARN_TAGS.map((t) => ({ t, n: shownTag[t] ?? 0 }));
  const loading = short ? !quick : !long || long.done < long.of;
  const failed = short ? quick === "error" : Boolean(long?.failed);
  const status = bare
    ? "ready"
    : failed && !polys.length
      ? "error"
      : loading && !polys.length
        ? "loading"
        : polys.length
          ? "ready"
          : loading
            ? "loading"
            : "empty";
  const label =
    "from" in win
      ? `${day(win.from)} – ${day(win.to)}`
      : win.days === 1
        ? "last 24 hours"
        : win.days === 365
          ? "last 12 months"
          : `last ${win.days} days`;
  const raster = polys.length > RASTER_FROM;
  // The same warnings as real geometry, so a basemap draws them itself (sharp at any zoom).
  const camTracks = cm?.cam.tracks;
  const camWarns = cm?.cam.warnings;
  const few = polys.length < 150;
  const geo = useMemo<GeoIn>(
    () => ({
      fills: bare
        ? []
        : polys.map((p) => {
            const kc = warnColor(colors, p.kind);
            return {
              d: p.d,
              fill: kc,
              line: p.tag
                ? pick(colors, `warntag:${p.tag}`, TAG_COLOR[p.tag])
                : kc,
              // A handful of small boxes would vanish at the national view: draw them bolder.
              lw: (p.tag ? 0.8 + p.tier * 0.9 : 0.6) + (few ? 2.6 : 0),
            };
          }),
      picked: camTracks
        ? [
            ...(camWarns ?? []).map((p) => ({
              d: p.d,
              c: warnColor(colors, p.kind),
              fill: true,
            })),
            ...camTracks.map((t) => ({ d: t.d, c: efColor(colors, t.ef) })),
          ]
        : picked.map((p) => ({
            d: p.d,
            c: warnColor(colors, p.kind),
            fill: true,
          })),
    }),
    [bare, polys, few, colors, camTracks, camWarns, picked],
  );
  // Z4 a01: the shapes are made once per list and colours, so a pick, a hover or a zoom does
  // not rebuild thousands of elements.
  const paths = useMemo(
    () =>
      bare || raster
        ? null
        : polys.map((p, i) => (
            <path
              key={i}
              d={p.d}
              fill={warnColor(colors, p.kind)}
              fillOpacity={0.5}
              stroke={
                p.tag
                  ? pick(colors, `warntag:${p.tag}`, TAG_COLOR[p.tag])
                  : warnColor(colors, p.kind)
              }
              className={p.tag ? s.tagged : s.plain}
              style={
                p.tag
                  ? {
                      ["--cw" as string]: 0.4 + p.tier * 0.5,
                      ["--sw" as string]: 1.2 + p.tier * 0.5,
                    }
                  : undefined
              }
            />
          )),
    [bare, raster, polys, colors],
  );
  const choose = (p: WarnPoly) => {
    if (cm) return cm.camp.toggleWarn(p);
    const next = multi
      ? picked.includes(p)
        ? picked.filter((x) => x !== p)
        : [...picked, p]
      : [p];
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
  // A tap picks the smallest warning under it, or the closest one within a few pixels.
  const onTap = (x: number, y: number, px: number) =>
    void loadPick().then((m) => {
      let best: WarnPoly | null = null;
      let area = Infinity;
      const pool = cm
        ? bare
          ? cm.cam.warnings
          : [...polys, ...cm.cam.warnings]
        : polys;
      for (const p of pool)
        if (m.inside(p.d, x, y)) {
          const a = m.boxArea(p.d);
          if (a < area) {
            area = a;
            best = p;
          }
        }
      if (!best) {
        let bd = 8 * px;
        for (const p of pool) {
          const d = m.distTo(p.d, x, y);
          if (d < bd) {
            bd = d;
            best = p;
          }
        }
      }
      if (best) choose(best);
    });
  const where = useTowns(NO_T, cm ? NO_W : picked);
  const details: MapDetail[] = cm
    ? cm.details
    : picked.map((p) => warnDetail(colors, where, p));
  return (
    <div className="grid gap-3">
      <div className={s.pills} role="group" aria-label="Period">
        {[
          [1, "24 hours"],
          [3, "3 days"],
          [7, "7 days"],
          [30, "30 days"],
          [90, "90 days"],
          [365, "12 months"],
        ].map(([d, l]) => (
          <button
            key={d}
            type="button"
            aria-pressed={"days" in win && d === win.days}
            onClick={() => {
              setChosen(true);
              setWin({ days: Number(d) });
            }}
          >
            {l}
          </button>
        ))}
      </div>
      <Filters
        what="warnings"
        dates={label}
        custom={"from" in win}
        min="2008-01-01"
        maxDays={366}
        onDates={(from, to) => {
          setChosen(true);
          setWin({ from, to });
        }}
        counts={stateCounts}
        only={only}
        setOnly={setOnly}
      />
      <div className={s.chipRows}>
        <span>Warning types</span>
        <div className={s.chips} role="group" aria-label="Show warning types">
          {(Object.keys(KIND) as (keyof typeof KIND)[]).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={!hideKind.has(k)}
              onClick={() => setHideKind(flip(hideKind, k))}
              style={{ ["--c" as string]: c(k) }}
            >
              <i />
              {KIND[k].replace(" Warning", "")}{" "}
              <small>{kindCount(k).toLocaleString("en-US")}</small>
            </button>
          ))}
        </div>
        <span>Impact wording</span>
        <div
          className={s.chips}
          role="group"
          aria-label="Show warnings by impact wording"
        >
          <button
            type="button"
            aria-pressed={!hideTag.has("none")}
            onClick={() => setHideTag(flip(hideTag, "none"))}
            style={{ ["--c" as string]: "var(--muted)" }}
          >
            <i />
            Base warning{" "}
            <small>{tagCount("none").toLocaleString("en-US")}</small>
          </button>
          {WARN_TAGS.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={!hideTag.has(t)}
              onClick={() => setHideTag(flip(hideTag, t))}
              style={{ ["--c" as string]: tagC(t) }}
              title={TAG_LABEL[t]}
            >
              <i />
              {TAG_CHIP[t]} <small>{tagCount(t).toLocaleString("en-US")}</small>
            </button>
          ))}
        </div>
      </div>
      {!short && long && long.done < long.of && (
        <p className={s.muted} role="status">
          Loading month {long.done + 1} of {long.of}… the map fills in as each
          arrives.
        </p>
      )}
      <div className={s.band}>
        {(Object.keys(KIND) as (keyof typeof KIND)[]).map((k) => (
          <div key={k} style={{ ["--c" as string]: c(k) }}>
            <b className={s.tinted}>
              {status === "loading" ? "–" : n(k).toLocaleString("en-US")}
            </b>
            <span>{KIND[k].replace(" Warning", "")}</span>
          </div>
        ))}
        <div>
          <b>{status === "loading" ? "–" : strong.toLocaleString("en-US")}</b>
          <span>
            PDS / destructive
            {tags[0].n ? ` · ${tags[0].n} emergencies` : ""}
          </span>
        </div>
      </div>
      {polys.length > 0 && (
        <div className={s.comp} role="img" aria-label="Warnings by type">
          {(["TO", "SV", "FF"] as const).map((k) =>
            n(k) ? (
              <i key={k} style={{ flexGrow: n(k), background: c(k) }} />
            ) : null,
          )}
        </div>
      )}
      <UsMap
        steadyData
        emptyNote="No warnings in this period."
        title={cm ? cm.title : `Severe warnings · ${label}`}
        // Only what is on the map, with counts (owner's follow-up #3).
        legend={[
          ...(cm?.efs ?? []).map((ef) => ({
            label: ef,
            color: efColor(colors, ef),
          })),
          ...(cm?.kinds ?? [])
            .filter((k) => bare || !n(k))
            .map((k) => ({ label: KIND[k], color: c(k) })),
          ...(bare ? [] : (Object.keys(KIND) as Kind[]))
            .filter((k) => n(k))
            .map((k) => ({
              label: `${KIND[k]} · ${n(k).toLocaleString("en-US")}`,
              color: c(k),
            })),
          ...(bare ? [] : tags)
            .filter((x) => x.n)
            .map(({ t, n: k }) => ({
              label: `${TAG_LABEL[t]} · ${k.toLocaleString("en-US")}`,
              color: tagC(t),
              outline: true,
            })),
        ]}
        status={status}
        file={
          cm
            ? cm.file
            : `sswx-warnings-${"days" in win ? `${win.days}d` : `${win.from}-${win.to}`}`
        }
        onTap={onTap}
        details={details}
        geo={geo}
        focus={box}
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
                <g aria-hidden>
                  {picked.map((p, i) => (
                    <g key={i}>
                      <path d={p.d} className={s.pickedGlow} />
                      <path
                        d={p.d}
                        fill={c(p.kind)}
                        fillOpacity={0.85}
                        stroke="#fff"
                        className={s.pickedPoly}
                      />
                    </g>
                  ))}
                </g>
              )
        }
      >
        {bare ? null : raster ? (
          <RasterPaths
            polys={polys}
            fill={(p) => c(p.kind)}
            line={(p) => (p.tag ? tagC(p.tag) : null)}
          />
        ) : (
          paths
        )}
      </UsMap>
      {details.length > 0 && <Picked items={details} onRemove={cm?.remove} />}
      <p className={s.muted}>
        {cm
          ? "Campaign on: tap a warning to add it, tap it again to take it off. Picks from every date and filter stay on both maps."
          : "Tap a warning on the map to highlight it and see where and when it was; Multi Select picks as many as you like."}
      </p>
    </div>
  );
}

/** What's picked on a history map, under it: one card each. */
