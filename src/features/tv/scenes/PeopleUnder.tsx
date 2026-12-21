"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { tvc } from "@/lib/tv/colors";
import { CONUS, useColors, useFeed, useMapScene, useScene } from "../core";
import { FAMILIES, isFamily, type Family } from "@/lib/people/families";
import s from "./PeopleUnder.module.css";

type Kind = "tor" | "svr" | "ffw";
type Data = {
  total: number;
  at: string;
  kinds: Record<Kind, { people: number; warnings: number }>;
  cities: { name: string; st: string; pop: number; kind: Kind }[];
  hourAgo: {
    t: number;
    total: number;
    tor: number;
    svr: number;
    ffw: number;
  } | null;
  colors: Record<Kind, string>;
  geo: GeoJSON.FeatureCollection;
};
type Every = {
  total: number;
  groups: { event: string; people: number; warnings: number; color: string }[];
  cities: {
    name: string;
    st: string;
    pop: number;
    event: string;
    color: string;
  }[];
  geo: GeoJSON.FeatureCollection;
};
const LABEL: Record<Kind, string> = {
  tor: "Tornado",
  svr: "Severe Thunderstorm",
  ffw: "Flash Flood",
};
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

/** A number that glides to each new value instead of jumping (transform free, text only). */
function useGlide(target: number, ms = 1800) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const dur = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : ms;
    const a = from.current;
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - p, 4);
      const x = a + (target - a) * e;
      from.current = x;
      setV(x);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

function boxOf(
  fc: GeoJSON.FeatureCollection,
): [number, number, number, number] | null {
  let w = 180,
    so = 90,
    e = -180,
    n = -90,
    any = false;
  // Alaska, Hawaii and the territories would pull the camera out to the whole Pacific: the
  // lower 48 decide the view whenever any warning is there.
  const lower48 = (x: number, y: number) =>
    x > -128 && x < -64 && y > 23 && y < 50;
  let has48 = false;
  const scan = (c: unknown): void => {
    if (typeof (c as number[])[0] === "number") {
      if (lower48((c as number[])[0], (c as number[])[1])) has48 = true;
    } else (c as unknown[]).forEach(scan);
  };
  for (const f of fc.features)
    scan((f.geometry as { coordinates: unknown }).coordinates);
  const walk = (c: unknown): void => {
    if (typeof (c as number[])[0] === "number") {
      const [x, y] = c as number[];
      if (has48 && !lower48(x, y)) return;
      any = true;
      w = Math.min(w, x);
      e = Math.max(e, x);
      so = Math.min(so, y);
      n = Math.max(n, y);
    } else (c as unknown[]).forEach(walk);
  };
  for (const f of fc.features)
    walk((f.geometry as { coordinates: unknown }).coordinates);
  return any ? [w - 1, so - 0.7, e + 1, n + 0.7] : null;
}

/**
 * People Under Warnings, redone (W12A): a broadcast story in four beats. The title lands, a
 * compact live counter ticks up while the warning shapes glow in on the map, each warning type
 * slides in with its own count, then the biggest cities inside run along the bottom. The count
 * can be one family of warnings (winter, cold, flood, wind, heat, fire) or the severe three.
 */
export default function PeopleUnder() {
  const ctx = useScene();
  const colors = useColors();
  const raw = String(ctx.opt.focus ?? "auto");
  const family: Family | null = isFamily(raw) ? raw : null;
  const pickFocus = (family ? "every" : raw) as Kind | "all" | "auto" | "every";
  const zoom = String(ctx.opt.zoom ?? "fit");
  const { data } = useFeed<Data>(family ? null : "/api/tv/people", 60_000);
  const { data: all } = useFeed<Every>(
    `/api/tv/people?set=every${family ? `&only=${family}` : ""}`,
    120_000,
  );
  // Every NWS warning when picked (or one family), or by itself on a day with no one under a
  // tornado, severe or flash flood warning (owner fix list, 2026-12-16).
  const every =
    pickFocus === "every" ||
    (pickFocus === "auto" && !!data && data.total === 0 && !!all?.total);
  const focus: Kind | "all" =
    pickFocus === "auto" || pickFocus === "every" ? "all" : pickFocus;
  const main = every
    ? (all?.total ?? 0)
    : data
      ? focus === "all"
        ? data.total
        : data.kinds[focus].people
      : 0;
  const ready = every ? !!all : !!data;
  const shown = useGlide(ready ? main : 0, 2600);
  const ago =
    !every && data?.hourAgo
      ? focus === "all"
        ? data.hourAgo.total
        : data.hourAgo[focus]
      : null;
  const diff = ago === null ? null : main - ago;
  const geoKey = useMemo(
    () =>
      every
        ? all
          ? "e" + all.geo.features.length + ":" + all.total
          : ""
        : data
          ? data.geo.features.length + ":" + data.total
          : "",
    [data, all, every],
  );
  const lit = every
    ? (all?.groups[0]?.color ?? tvc(colors, "tv:alert"))
    : focus === "all"
      ? tvc(colors, "tv:alert")
      : (data?.colors[focus] ?? tvc(colors, "tv:alert"));

  useMapScene(
    (kit) => {
      if (every ? !all : !data) return;
      const geo = every
        ? all!.geo
        : focus === "all"
          ? data!.geo
          : {
              ...data!.geo,
              features: data!.geo.features.filter(
                (f) => f.properties?.kind === focus,
              ),
            };
      kit.src("pw", { type: "geojson", data: geo });
      kit.layer({
        id: "pw-f",
        type: "fill",
        source: "pw",
        paint: { "fill-color": ["get", "fill"], "fill-opacity": 0.3 },
      });
      kit.layer({
        id: "pw-g",
        type: "line",
        source: "pw",
        paint: {
          "line-color": ["get", "fill"],
          "line-width": 12,
          "line-blur": 10,
          "line-opacity": 0.6,
        },
      });
      kit.layer({
        id: "pw-l",
        type: "line",
        source: "pw",
        paint: { "line-color": ["get", "fill"], "line-width": 2.2 },
      });
      const box = zoom === "fit" ? (boxOf(geo) ?? CONUS) : CONUS;
      const pad = ctx.portrait
        ? { top: 0.3, bottom: 0.3 }
        : { left: 0.38, top: 0.12, bottom: 0.22 };
      const cam = kit.fit(box, pad);
      kit.shot(
        { ...cam, zoom: cam.zoom - 0.45 },
        { ...cam, pitch: ctx.tier === "high" ? 32 : 16, bearing: -5 },
      );
      ctx.done();
    },
    [geoKey, focus, zoom, colors, every],
  );

  // What is being counted, in the title's second line.
  const what = family
    ? `${FAMILIES[family].label} warnings`
    : every
      ? "NWS warnings"
      : focus === "all"
        ? "Severe warnings"
        : `${LABEL[focus]} warnings`;
  const rows: {
    key: string;
    label: string;
    n: number;
    w: number;
    c: string;
  }[] = every
    ? (all?.groups ?? []).slice(0, 4).map((g) => ({
        key: g.event,
        label: g.event.replace(/ Warning$/, ""),
        n: g.people,
        w: g.warnings,
        c: g.color,
      }))
    : (["tor", "svr", "ffw"] as Kind[])
        .filter((k) => focus === "all" || focus === k)
        .map((k) => ({
          key: k,
          label: LABEL[k],
          n: data?.kinds[k].people ?? 0,
          w: data?.kinds[k].warnings ?? 0,
          c: data?.colors[k] ?? lit,
        }));
  const max = Math.max(1, ...rows.map((r) => r.n));
  const cities = (
    every
      ? (all?.cities ?? []).map((c) => ({
          ...c,
          tag: c.event.replace(/ Warning$/, ""),
        }))
      : (data?.cities ?? []).map((c) => ({
          ...c,
          color: data!.colors[c.kind],
          tag: LABEL[c.kind],
        }))
  ).slice(0, 5);
  const since = data?.hourAgo
    ? new Date(data.hourAgo.t).toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
      })
    : "";

  return (
    <div
      className={s.root}
      data-portrait={ctx.portrait || undefined}
      style={{ ["--lit" as string]: lit }}
    >
      <header className={s.title}>
        <span className={s.kick}>
          <i /> Live · National Weather Service
        </span>
        <h2>
          People under
          <b>{what}</b>
        </h2>
      </header>

      <section className={s.count}>
        <b>{ready ? fmt(shown) : "…"}</b>
        <span>
          {ready && main === 0
            ? "No one is inside one right now"
            : "people inside one right now"}
        </span>
        {diff !== null && diff !== 0 && (
          <em data-up={diff > 0 || undefined}>
            {diff > 0 ? "▲" : "▼"} {fmt(Math.abs(diff))} since {since}
          </em>
        )}
      </section>

      {rows.length > 1 && (
        <section className={s.rows}>
          {rows.map((r, i) => (
            <Row key={r.key} r={r} i={i} max={max} />
          ))}
        </section>
      )}

      {cities.length > 0 && (
        <section className={s.cities}>
          <span className={s.cap}>Biggest cities inside</span>
          <ol>
            {cities.map((c, i) => (
              <li
                key={c.name + c.st}
                style={{
                  ["--c" as string]: c.color,
                  ["--d" as string]: `${7.2 + i * 0.45}s`,
                }}
              >
                <i>{i + 1}</i>
                <b>{c.name}</b>
                <em>
                  {c.st} · {c.tag}
                </em>
              </li>
            ))}
          </ol>
        </section>
      )}

      <footer className={s.brand}>
        {/* eslint-disable-next-line @next/next/no-img-element -- brand logo */}
        <img src="/brand/logo-primary-176.webp" alt="" />
        <span>
          weather.sswx.space
          <em>2020 Census population inside active NWS warnings</em>
        </span>
      </footer>
    </div>
  );
}

/** One warning type: its color, how many warnings and people, and a bar that fills. */
function Row({
  r,
  i,
  max,
}: {
  r: { label: string; n: number; w: number; c: string };
  i: number;
  max: number;
}) {
  const v = useGlide(r.n, 2200);
  return (
    <div
      className={s.row}
      style={{
        ["--c" as string]: r.c,
        ["--d" as string]: `${3.2 + i * 0.4}s`,
        ["--k" as string]: r.n / max,
      }}
    >
      <span className={s.rl}>
        <i />
        {r.label}
        <em>
          {r.w} warning{r.w === 1 ? "" : "s"}
        </em>
      </span>
      <b>{fmt(v)}</b>
      <span className={s.bar}>
        <span />
      </span>
    </div>
  );
}
