"use client";

import { useEffect, useMemo, type CSSProperties } from "react";
import { pick } from "@/lib/colors/pick";
import { SPAG_FAMS } from "@/lib/tropical/spaghetti-colors";
import { compass } from "@/lib/tropical/style";
import type { TvStorm, TvTropical } from "@/app/api/tv/tropical/route";
import { useColors, useFeed, useMapScene, useScene, type Kit } from "../core";
import t from "../Tv.module.css";
import s from "./Social.module.css";

/**
 * The tropical screens of Jay's Social Corner, one component, five modes (`opt.mode`):
 * active (every hurricane, typhoon and tropical storm on Earth), world (the same with a global
 * camera and basin counts), history (a season's tracks), models (the GEFS and ECMWF ensemble
 * tracks of a storm) and ai (Google DeepMind's runs against NHC's forecast). Two designs
 * (`opt.look`: cards or board) on the live screens.
 */
type Mode = "active" | "world" | "history" | "models" | "ai";
type Fix = [number, number, number];
type Season = {
  year: number;
  basin: string;
  storms: {
    id: string;
    name: string;
    peakKt: number;
    peak: string;
    ace: number;
    track: Fix[];
  }[];
  totals: {
    storms: number;
    named: number;
    hurricanes: number;
    majors: number;
    ace: number;
  };
};
type Ens = {
  dtg: string;
  members: { id: string; pts: [number, number, number, number][] }[];
  mean: { id: string; pts: [number, number, number, number][] } | null;
};
type Spag = { storm: string; gefs: Ens | null; ecens: Ens | null };
type Score = {
  tech: string;
  track: Record<string, { err: number; n: number } | null>;
  wins: number;
};
type Ai = {
  runs: {
    dtg: string;
    points: { tau: number; lat: number; lon: number; kt: number }[];
  }[];
  ofcl: {
    dtg: string;
    points: { tau: number; lat: number; lon: number; kt: number }[];
  };
  best: { lat: number; lon: number }[];
  place: number;
  of: number;
  ai: Score;
  nhc: Score;
};
type Archived = {
  id: string;
  name: string;
  basin: string;
  year: number;
  from: string;
};

const NHC_ID = /^(al|ep|cp)\d{6}$/;
const MODE_TITLE: Record<Mode, string> = {
  active: "Active storms",
  world: "Worldwide",
  history: "Season",
  models: "Model tracks",
  ai: "Google DeepMind",
};

/** Longitudes made continuous along a track, so a storm crossing the date line draws whole. */
function unwrap(lons: number[]) {
  let off = 0;
  let prev: number | null = null;
  return lons.map((x) => {
    let v = x + off;
    if (prev != null) {
      while (v - prev > 180) {
        off -= 360;
        v -= 360;
      }
      while (prev - v > 180) {
        off += 360;
        v += 360;
      }
    }
    prev = v;
    return v;
  });
}

const fc = (features: object[]) => ({ type: "FeatureCollection", features });
const line = (coords: [number, number][], props: object) => ({
  type: "Feature",
  properties: props,
  geometry: { type: "LineString", coordinates: coords },
});
const dot = (c: [number, number], props: object) => ({
  type: "Feature",
  properties: props,
  geometry: { type: "Point", coordinates: c },
});

function boundsOf(
  pts: [number, number][],
  minLon = 16,
  minLat = 11,
  trim = 0,
): [number, number, number, number] {
  if (!pts.length) return [-100, 5, -10, 45];
  // `trim`: leave out that share of the farthest points on each side (a stray ensemble member).
  const cut = (v: number[]) => {
    const a = [...v].sort((x, y) => x - y);
    const k = Math.floor(a.length * trim);
    return [a[k], a[a.length - 1 - k]];
  };
  const [w, e] = cut(pts.map((p) => p[0]));
  const [so, n] = cut(pts.map((p) => p[1]));
  const cx = (w + e) / 2;
  const cy = (so + n) / 2;
  const hx = Math.max(e - w, minLon) / 2;
  const hy = Math.max(n - so, minLat) / 2;
  return [cx - hx, Math.max(-80, cy - hy), cx + hx, Math.min(80, cy + hy)];
}

const colorFor = (scale: TvTropical["scale"] | undefined, kt: number) =>
  [...(scale ?? [])].reverse().find((x) => kt >= x.min)?.color ?? "#8fa3bf";

const catBadge = (tier: string) => {
  const m = /^Cat (\d)$/.exec(tier);
  return m
    ? { big: m[1], small: "CATEGORY" }
    : { big: tier, small: tier === "TD" ? "DEPRESSION" : "STORM" };
};
const move = (x: TvStorm) =>
  x.speedMph && x.speedMph > 1 && x.dir != null
    ? `${compass(x.dir)} at ${x.speedMph} mph`
    : "Nearly stationary";

/** Draws one polyline per fix pair, colored by the wind at the later fix. */
function segments(
  pts: Fix[],
  lons: number[],
  scale: TvTropical["scale"] | undefined,
  extra: object = {},
) {
  const out: object[] = [];
  for (let i = 1; i < pts.length; i++)
    out.push(
      line(
        [
          [lons[i - 1], pts[i - 1][0]],
          [lons[i], pts[i][0]],
        ],
        { color: colorFor(scale, pts[i][2]), ...extra },
      ),
    );
  return out;
}

function baseLayers(
  kit: Kit,
  past: object,
  fcst: object,
  points: object,
  now: object,
) {
  kit.src("trp-past", { type: "geojson", data: past });
  kit.src("trp-fcst", { type: "geojson", data: fcst });
  kit.src("trp-pts", { type: "geojson", data: points });
  kit.src("trp-now", { type: "geojson", data: now });
  kit.layer({
    id: "trp-past-g",
    type: "line",
    source: "trp-past",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ["get", "color"],
      "line-width": 12,
      "line-blur": 8,
      "line-opacity": 0.5,
    },
  });
  kit.layer({
    id: "trp-past-l",
    type: "line",
    source: "trp-past",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": ["get", "color"], "line-width": 3.6 },
  });
  kit.layer({
    id: "trp-fcst-g",
    type: "line",
    source: "trp-fcst",
    paint: {
      "line-color": ["get", "color"],
      "line-width": 10,
      "line-blur": 8,
      "line-opacity": 0.35,
    },
  });
  kit.layer({
    id: "trp-fcst-l",
    type: "line",
    source: "trp-fcst",
    paint: {
      "line-color": ["get", "color"],
      "line-width": 2.8,
      "line-dasharray": [2, 1.6],
    },
  });
  kit.layer({
    id: "trp-pts",
    type: "circle",
    source: "trp-pts",
    paint: {
      "circle-radius": 6,
      "circle-color": ["get", "color"],
      "circle-stroke-color": "#06080f",
      "circle-stroke-width": 2,
    },
  });
  kit.layer({
    id: "trp-now-h",
    type: "circle",
    source: "trp-now",
    paint: {
      "circle-radius": 30,
      "circle-color": ["get", "color"],
      "circle-blur": 1,
      "circle-opacity": 0.55,
    },
  });
  kit.layer({
    id: "trp-now-c",
    type: "circle",
    source: "trp-now",
    paint: {
      "circle-radius": 11,
      "circle-color": ["get", "color"],
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 3,
    },
  });
  kit.layer({
    id: "trp-now-t",
    type: "symbol",
    source: "trp-now",
    layout: {
      "text-field": ["get", "label"],
      "text-font": kit.bold(),
      "text-size": 22,
      "text-anchor": "top",
      "text-offset": [0, 1.3],
      "text-allow-overlap": true,
    },
    paint: {
      "text-color": "#ffffff",
      "text-halo-color": "rgba(4,6,12,0.95)",
      "text-halo-width": 2.4,
    },
  });
}

function Badge({ x }: { x: TvStorm }) {
  const b = catBadge(x.tier);
  return (
    <div
      className={s.badge}
      style={{ ["--c" as string]: x.color } as CSSProperties}
    >
      <span>
        {b.big}
        <small>{b.small}</small>
      </span>
    </div>
  );
}

function StormCard({
  x,
  compact = false,
  delay = 0,
}: {
  x: TvStorm;
  compact?: boolean;
  delay?: number;
}) {
  return (
    <div
      className={`${s.card} ${compact ? s.compact : ""}`}
      style={
        {
          ["--c" as string]: x.color,
          animationDelay: `${delay}s`,
        } as CSSProperties
      }
    >
      <div className={s.storm}>
        <Badge x={x} />
        <div className={s.name}>
          <b>{x.name}</b>
          <span>
            {x.basin} · {move(x)}
          </span>
        </div>
        <div className={s.stats}>
          <b>
            {x.mph}
            <i>mph</i>
          </b>
          <span>{x.pressure ? `${x.pressure} mb` : `${x.kt} kt`}</span>
        </div>
      </div>
    </div>
  );
}

/** Where the storm cards stand: the Saffir-Simpson strip with a pin per storm. */
function Strip({
  scale,
  storms,
}: {
  scale: TvTropical["scale"];
  storms: TvStorm[];
}) {
  const top = 150;
  const at = (kt: number) => {
    const i = scale.findIndex(
      (x, k) =>
        kt >= x.min && (k === scale.length - 1 || kt < scale[k + 1].min),
    );
    const lo = scale[Math.max(0, i)].min;
    const hi = scale[i + 1]?.min ?? top;
    return (
      ((Math.max(0, i) + Math.min(1, (kt - lo) / (hi - lo))) / scale.length) *
      100
    );
  };
  return (
    <div className={s.scale}>
      {scale.map((x) => (
        <div key={x.key}>
          <i style={{ ["--c" as string]: x.color } as CSSProperties} />
          <span>{x.short}</span>
        </div>
      ))}
      {storms.slice(0, 4).map((x) => (
        <b
          key={x.id}
          className={s.pin}
          style={
            {
              ["--c" as string]: x.color,
              left: `${at(x.kt)}%`,
            } as CSSProperties
          }
        >
          {x.name}
        </b>
      ))}
    </div>
  );
}

export default function Tropics() {
  const ctx = useScene();
  const mode =
    (String(ctx.opt.mode ?? "active") as Mode) in MODE_TITLE
      ? (String(ctx.opt.mode ?? "active") as Mode)
      : "active";
  const look = String(ctx.opt.look ?? "cards");
  const colors = useColors();
  const optStorm = String(ctx.opt.storm ?? "").toLowerCase();
  const year =
    Number(ctx.opt.year) ||
    (new Date().getMonth() >= 10
      ? new Date().getFullYear()
      : new Date().getFullYear() - 1);

  const live = useFeed<TvTropical>(
    mode === "history" ? null : "/api/tv/tropical",
    600_000,
  ).data;
  const al = useFeed<Season>(
    mode === "history" ? `/api/tropical/season?year=${year}&basin=al` : null,
    3_600_000,
  ).data;
  const ep = useFeed<Season>(
    mode === "history" ? `/api/tropical/season?year=${year}&basin=ep` : null,
    3_600_000,
  ).data;

  const needStorm = mode === "models" || mode === "ai";
  const active = live?.storms.find((x) => NHC_ID.test(x.id));
  const arch = useFeed<{ storms: Archived[] }>(
    needStorm && !optStorm && live && !active ? "/api/tropical/archive" : null,
    3_600_000,
  ).data;
  const archived = useMemo(
    () =>
      [...(arch?.storms ?? [])]
        .filter((x) => x.basin === "AL")
        .sort((a, b) => (a.from < b.from ? 1 : -1))[0],
    [arch],
  );
  const stormId = optStorm || active?.id || archived?.id || "";
  const stormName =
    active && stormId === active.id
      ? active.name
      : archived && stormId === archived.id
        ? archived.name
        : stormId.toUpperCase();
  const spag = useFeed<Spag>(
    mode === "models" && stormId
      ? `/api/tropical/spaghetti?storm=${stormId}`
      : null,
    1_800_000,
  ).data;
  const ai = useFeed<Ai>(
    mode === "ai" && stormId ? `/api/tropical/ai?storm=${stormId}` : null,
    1_800_000,
  ).data;

  const storms = useMemo(() => live?.storms ?? [], [live]);
  const scale = live?.scale ?? [
    { key: "TD", label: "Depression", short: "TD", min: 0, color: "#8fa3bf" },
    {
      key: "TS",
      label: "Tropical Storm",
      short: "TS",
      min: 34,
      color: "#5b9dd9",
    },
    {
      key: "C1",
      label: "Category 1",
      short: "Cat 1",
      min: 64,
      color: "#d9b775",
    },
    {
      key: "C2",
      label: "Category 2",
      short: "Cat 2",
      min: 83,
      color: "#e0954e",
    },
    {
      key: "C3",
      label: "Category 3",
      short: "Cat 3",
      min: 96,
      color: "#d96a45",
    },
    {
      key: "C4",
      label: "Category 4",
      short: "Cat 4",
      min: 113,
      color: "#d9454f",
    },
    {
      key: "C5",
      label: "Category 5",
      short: "Cat 5",
      min: 137,
      color: "#c13ad9",
    },
  ];
  const seasons = useMemo(() => [al, ep].filter(Boolean) as Season[], [al, ep]);
  const ready =
    mode === "history"
      ? seasons.length > 0
      : mode === "models"
        ? !!spag || (!!stormId && false)
        : mode === "ai"
          ? !!ai
          : !!live;

  useEffect(() => {
    if (ready) ctx.done();
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const gefs = pick(colors, SPAG_FAMS[0].key, SPAG_FAMS[0].def);
  const ecens = pick(colors, SPAG_FAMS[1].key, SPAG_FAMS[1].def);

  useMapScene(
    (kit) => {
      const wide = (
        b: [number, number, number, number],
        pad = ctx.portrait ? { top: 0.2, bottom: 0.38 } : { right: 0.36 },
      ) => {
        const cam = kit.fit(b, pad);
        kit.shot(cam, { ...cam, zoom: cam.zoom + 0.18 });
      };
      if ((mode === "active" || mode === "world") && live) {
        const past: object[] = [];
        const fcst: object[] = [];
        const pts: object[] = [];
        const now: object[] = [];
        const all: [number, number][] = [];
        for (const x of storms) {
          const seq: Fix[] = [
            ...x.past,
            [x.lat, x.lon, x.kt],
            ...x.fcst.map((p) => [p[0], p[1], p[2]] as Fix),
          ];
          const lons = unwrap(seq.map((p) => p[1]));
          const k = x.past.length;
          past.push(
            ...segments(seq.slice(0, k + 1), lons.slice(0, k + 1), scale),
          );
          const f = seq.slice(k);
          fcst.push(
            line(
              f.map((p, i) => [lons[k + i], p[0]] as [number, number]),
              { color: "#e8eefc" },
            ),
          );
          f.slice(1).forEach((p, i) =>
            pts.push(
              dot([lons[k + 1 + i], p[0]], { color: colorFor(scale, p[2]) }),
            ),
          );
          now.push(
            dot([lons[k], x.lat], {
              color: x.color,
              label: `${x.name}\n${x.mph} mph`,
            }),
          );
          if (mode === "active")
            lons.forEach((lo, i) => all.push([lo, seq[i][0]]));
          else all.push([lons[k], x.lat]);
        }
        baseLayers(kit, fc(past), fc(fcst), fc(pts), fc(now));
        if (mode === "world") {
          const cam = kit.fit(
            [-180, -55, 180, 70],
            ctx.portrait ? { top: 0.16, bottom: 0.36 } : { right: 0.34 },
          );
          kit.shot(
            { ...cam, zoom: Math.max(0.6, cam.zoom - 0.05) },
            { ...cam, zoom: Math.max(0.6, cam.zoom + 0.12) },
          );
        } else if (storms.length) wide(boundsOf(all));
        else wide([-100, 6, -8, 44]);
      }
      if (mode === "history" && seasons.length) {
        const all: [number, number][] = [];
        const segs: object[] = [];
        for (const se of seasons)
          for (const st of se.storms) {
            const lons = unwrap(st.track.map((p) => p[1]));
            segs.push(...segments(st.track, lons, scale));
            lons.forEach((lo, i) => all.push([lo, st.track[i][0]]));
          }
        baseLayers(kit, fc(segs), fc([]), fc([]), fc([]));
        wide(
          boundsOf(all, 60, 30),
          ctx.portrait ? { top: 0.2, bottom: 0.34 } : { right: 0.34 },
        );
      }
      if (mode === "models" && spag) {
        const all: [number, number][] = [];
        const lines: object[] = [];
        for (const [e, c, fam] of [
          [spag.gefs, gefs, "gefs"],
          [spag.ecens, ecens, "ecens"],
        ] as const) {
          if (!e) continue;
          for (const m of e.members) {
            const lons = unwrap(m.pts.map((p) => p[2]));
            lines.push(
              line(
                m.pts.map((p, i) => [lons[i], p[1]] as [number, number]),
                { color: c, w: 1.6, o: 0.45, fam },
              ),
            );
            lons.forEach((lo, i) => all.push([lo, m.pts[i][1]]));
          }
          if (e.mean) {
            const lons = unwrap(e.mean.pts.map((p) => p[2]));
            lines.push(
              line(
                e.mean.pts.map((p, i) => [lons[i], p[1]] as [number, number]),
                { color: "#ffffff", w: 4.2, o: 0.95, fam: `${fam}m` },
              ),
            );
          }
        }
        kit.src("trp-m", { type: "geojson", data: fc(lines) });
        kit.layer({
          id: "trp-m-g",
          type: "line",
          source: "trp-m",
          filter: ["in", ["get", "fam"], ["literal", ["gefsm", "ecensm"]]],
          paint: {
            "line-color": "#ffffff",
            "line-width": 12,
            "line-blur": 9,
            "line-opacity": 0.3,
          },
        });
        kit.layer({
          id: "trp-m-l",
          type: "line",
          source: "trp-m",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": ["get", "color"],
            "line-width": ["get", "w"],
            "line-opacity": ["get", "o"],
          },
        });
        wide(boundsOf(all, 18, 12, 0.06));
      }
      if (mode === "ai" && ai) {
        const all: [number, number][] = [];
        const lines: object[] = [];
        const add = (pts: { lat: number; lon: number }[], props: object) => {
          const lons = unwrap(pts.map((p) => p.lon));
          lines.push(
            line(
              pts.map((p, i) => [lons[i], p.lat] as [number, number]),
              props,
            ),
          );
          lons.forEach((lo, i) => all.push([lo, pts[i].lat]));
        };
        ai.runs
          .slice(1, 4)
          .forEach((r) =>
            add(r.points, { color: "#5ee6ff", w: 1.6, o: 0.4, k: "old" }),
          );
        add(ai.ofcl.points, { color: "#f5c86b", w: 3.4, o: 0.95, k: "nhc" });
        if (ai.runs[0])
          add(ai.runs[0].points, { color: "#5ee6ff", w: 4.4, o: 1, k: "ai" });
        add(ai.best, { color: "#ffffff", w: 3.2, o: 0.95, k: "best" });
        kit.src("trp-a", { type: "geojson", data: fc(lines) });
        kit.layer({
          id: "trp-a-g",
          type: "line",
          source: "trp-a",
          filter: ["in", ["get", "k"], ["literal", ["ai", "nhc"]]],
          paint: {
            "line-color": ["get", "color"],
            "line-width": 13,
            "line-blur": 9,
            "line-opacity": 0.32,
          },
        });
        kit.layer({
          id: "trp-a-l",
          type: "line",
          source: "trp-a",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": ["get", "color"],
            "line-width": ["get", "w"],
            "line-opacity": ["get", "o"],
          },
        });
        wide(boundsOf(all, 18, 12));
      }
    },
    [live, seasons, spag, ai, mode, gefs, ecens],
  );

  /* ---------------- Cards ---------------- */
  const dock = (() => {
    if (mode === "history") {
      if (!seasons.length) return null;
      const tot = seasons.reduce(
        (a, x) => ({
          named: a.named + x.totals.named,
          hurricanes: a.hurricanes + x.totals.hurricanes,
          majors: a.majors + x.totals.majors,
          ace: a.ace + x.totals.ace,
        }),
        { named: 0, hurricanes: 0, majors: 0, ace: 0 },
      );
      const best = seasons
        .flatMap((x) => x.storms)
        .filter((x) => x.name)
        .sort((a, b) => b.peakKt - a.peakKt || b.ace - a.ace)
        .slice(0, look === "board" ? 6 : 3);
      const maxAce = Math.max(1, ...best.map((x) => x.ace));
      return (
        <>
          <div className={s.card}>
            <div className={t.cardHead}>
              {year} season · Atlantic and eastern Pacific
            </div>
            <div className={s.tiles4}>
              {(
                [
                  ["Named storms", tot.named, "#5b9dd9"],
                  ["Hurricanes", tot.hurricanes, "#e0954e"],
                  ["Major (Cat 3+)", tot.majors, "#d9454f"],
                  ["ACE", Math.round(tot.ace), "#c13ad9"],
                ] as const
              ).map(([label, v, c]) => (
                <div
                  key={label}
                  style={{ ["--c" as string]: c } as CSSProperties}
                >
                  <b>{v}</b>
                  <small>{label}</small>
                </div>
              ))}
            </div>
          </div>
          <div className={s.card}>
            <div className={t.cardHead}>Strongest of the season</div>
            <div className={s.rows}>
              {best.map((x) => (
                <div key={x.id} className={s.line}>
                  <span>{x.name}</span>
                  <div
                    className={s.meter}
                    style={
                      {
                        ["--c" as string]: colorFor(scale, x.peakKt),
                        ["--w" as string]: `${Math.max(6, (x.ace / maxAce) * 100)}%`,
                      } as CSSProperties
                    }
                  >
                    <i />
                  </div>
                  <em>{Math.round(x.peakKt * 1.15078)}</em>
                </div>
              ))}
            </div>
          </div>
        </>
      );
    }
    if (mode === "models") {
      if (!spag) return null;
      const e = spag.gefs ?? spag.ecens;
      return (
        <div
          className={s.card}
          style={{ ["--c" as string]: gefs } as CSSProperties}
        >
          <div className={t.cardHead}>{stormName} · ensemble tracks</div>
          <div className={s.legendRow}>
            {spag.gefs && (
              <span style={{ ["--c" as string]: gefs } as CSSProperties}>
                <i />
                American GEFS · {spag.gefs.members.length}
              </span>
            )}
            {spag.ecens && (
              <span style={{ ["--c" as string]: ecens } as CSSProperties}>
                <i />
                European ECMWF · {spag.ecens.members.length}
              </span>
            )}
            <span style={{ ["--c" as string]: "#ffffff" } as CSSProperties}>
              <i />
              Ensemble mean
            </span>
          </div>
          {e && (
            <p
              style={{
                margin: "calc(var(--u) * 12) 0 0",
                font: "700 calc(var(--u) * 15) / 1.3 var(--ff-jetbrains, monospace)",
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                opacity: 0.6,
              }}
            >
              Run {e.dtg.slice(4, 6)}/{e.dtg.slice(6, 8)} {e.dtg.slice(8)}Z ·
              every member is one possible path
            </p>
          )}
        </div>
      );
    }
    if (mode === "ai") {
      if (!ai) return null;
      const leads = ["24", "48", "72", "120"].filter(
        (l) => ai.ai.track[l] || ai.nhc.track[l],
      );
      const max = Math.max(
        1,
        ...leads.flatMap((l) => [
          ai.ai.track[l]?.err ?? 0,
          ai.nhc.track[l]?.err ?? 0,
        ]),
      );
      return (
        <div
          className={s.card}
          style={{ ["--c" as string]: "#5ee6ff" } as CSSProperties}
        >
          <div className={t.cardHead}>
            {stormName} · DeepMind vs NHC · rank {ai.place} of {ai.of}
          </div>
          <div className={s.rows}>
            {leads.map((l) => {
              const a = ai.ai.track[l]?.err;
              const n = ai.nhc.track[l]?.err;
              return (
                <div
                  key={l}
                  style={{ display: "grid", gap: "calc(var(--u) * 6)" }}
                >
                  <div
                    className={s.line}
                    style={{ ["--c" as string]: "#5ee6ff" } as CSSProperties}
                  >
                    <span>{l} h · AI</span>
                    <div
                      className={s.meter}
                      style={
                        {
                          ["--w" as string]: `${a != null ? Math.max(3, (a / max) * 100) : 0}%`,
                        } as CSSProperties
                      }
                    >
                      <i />
                    </div>
                    <em>{a != null ? Math.round(a) : "–"}</em>
                  </div>
                  <div
                    className={s.line}
                    style={{ ["--c" as string]: "#f5c86b" } as CSSProperties}
                  >
                    <span>{l} h · NHC</span>
                    <div
                      className={s.meter}
                      style={
                        {
                          ["--w" as string]: `${n != null ? Math.max(3, (n / max) * 100) : 0}%`,
                        } as CSSProperties
                      }
                    >
                      <i />
                    </div>
                    <em>{n != null ? Math.round(n) : "–"}</em>
                  </div>
                </div>
              );
            })}
          </div>
          <p
            style={{
              margin: "calc(var(--u) * 12) 0 0",
              font: "700 calc(var(--u) * 15) / 1.3 var(--ff-jetbrains, monospace)",
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              opacity: 0.6,
            }}
          >
            Average track error in nautical miles · lower wins · DeepMind{" "}
            {ai.ai.wins} wins, NHC {ai.nhc.wins}
          </p>
        </div>
      );
    }
    if (!live) return null;
    if (!storms.length) return null;
    if (look === "board") {
      const lead = storms[0];
      return (
        <div
          className={s.card}
          style={{ ["--c" as string]: lead.color } as CSSProperties}
        >
          <div className={t.cardHead}>
            {mode === "world" ? "Strongest on Earth" : "Strongest right now"}
          </div>
          <StormCard x={lead} />
          <Strip scale={scale} storms={storms} />
          {storms.length > 1 && (
            <div
              className={s.chips}
              style={{
                marginTop: "calc(var(--u) * 22)",
                justifyContent: "flex-start",
              }}
            >
              {storms.slice(1, 7).map((x) => (
                <span
                  key={x.id}
                  className={s.chip}
                  style={{ ["--c" as string]: x.color } as CSSProperties}
                >
                  {x.name} · {x.mph} mph
                </span>
              ))}
            </div>
          )}
        </div>
      );
    }
    const many = storms.length > 3;
    return (
      <>
        {mode === "world" && (
          <div className={s.card}>
            <div className={t.cardHead}>Right now, around the world</div>
            <div className={s.tiles4}>
              {(
                [
                  ["Storms", storms.length, "#5b9dd9"],
                  [
                    "Hurricane strength",
                    storms.filter((x) => x.kt >= 64).length,
                    "#e0954e",
                  ],
                  ["Strongest mph", storms[0].mph, "#d9454f"],
                  [
                    "Basins",
                    new Set(storms.map((x) => x.basin)).size,
                    "#59e0c2",
                  ],
                ] as const
              ).map(([label, v, c]) => (
                <div
                  key={label}
                  style={{ ["--c" as string]: c } as CSSProperties}
                >
                  <b>{v}</b>
                  <small>{label}</small>
                </div>
              ))}
            </div>
          </div>
        )}
        {storms.slice(0, many ? 4 : 3).map((x, i) => (
          <StormCard
            key={x.id}
            x={x}
            compact={many || mode === "world"}
            delay={0.2 + i * 0.12}
          />
        ))}
      </>
    );
  })();

  const quiet =
    (mode === "active" || mode === "world") && live && !storms.length;
  const watch = (live?.areas ?? []).filter(
    (a) => a.seven != null && a.seven > 0,
  );
  const empty =
    needStorm &&
    ((mode === "models" && !spag && live && !stormId) ||
      (mode === "ai" && !ai && live && !stormId));

  return (
    <>
      {dock && <div className={s.dock}>{dock}</div>}
      {quiet && (
        <div className={s.quiet}>
          <h3>Quiet across the tropics</h3>
          <p>
            {mode === "world"
              ? "No hurricane, typhoon or tropical storm is active anywhere on Earth right now."
              : "No hurricane, typhoon or tropical storm is active right now."}
          </p>
          {watch.length > 0 && (
            <div className={s.chips}>
              {watch.map((a) => (
                <span
                  key={a.basin}
                  className={s.chip}
                  style={{ ["--c" as string]: "#f29a3a" } as CSSProperties}
                >
                  {a.basin} · {a.seven}% in 7 days
                </span>
              ))}
            </div>
          )}
        </div>
      )}
      {empty && (
        <div className={s.quiet}>
          <h3>No storm to show</h3>
          <p>
            Model tracks appear when a hurricane or tropical storm is active.
          </p>
        </div>
      )}
    </>
  );
}
