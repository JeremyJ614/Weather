"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { tvc } from "@/lib/tv/colors";
import { CONUS, useColors, useFeed, useMapScene, useScene } from "../core";
import s from "./People.module.css";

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
  const walk = (c: unknown): void => {
    if (typeof (c as number[])[0] === "number") {
      const [x, y] = c as number[];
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
 * People Under Warnings (W3-2): a giant live count of the people inside tornado, severe
 * thunderstorm and flash flood warnings, each polygon glowing on the map with its own count,
 * the five biggest cities inside, the change since an hour ago and a share frame with the logo.
 */
export default function PeopleUnder() {
  const ctx = useScene();
  const colors = useColors();
  const focus = String(ctx.opt.focus ?? "all") as Kind | "all";
  const zoom = String(ctx.opt.zoom ?? "fit");
  const { data } = useFeed<Data>("/api/tv/people", 60_000);
  const main = data
    ? focus === "all"
      ? data.total
      : data.kinds[focus].people
    : 0;
  const shown = useGlide(main);
  const tor = useGlide(data?.kinds.tor.people ?? 0, 2200);
  const svr = useGlide(data?.kinds.svr.people ?? 0, 2200);
  const ffw = useGlide(data?.kinds.ffw.people ?? 0, 2200);
  const glide: Record<Kind, number> = { tor, svr, ffw };
  const max = Math.max(
    1,
    ...(["tor", "svr", "ffw"] as Kind[]).map((k) => data?.kinds[k].people ?? 0),
  );
  const ago = data?.hourAgo
    ? focus === "all"
      ? data.hourAgo.total
      : data.hourAgo[focus]
    : null;
  const diff = ago === null ? null : main - ago;
  const geoKey = useMemo(
    () => (data ? data.geo.features.length + ":" + data.total : ""),
    [data],
  );
  const lit =
    focus === "all"
      ? tvc(colors, "tv:alert")
      : (data?.colors[focus] ?? tvc(colors, "tv:alert"));

  useMapScene(
    (kit) => {
      if (!data) return;
      const geo =
        focus === "all"
          ? data.geo
          : {
              ...data.geo,
              features: data.geo.features.filter(
                (f) => f.properties?.kind === focus,
              ),
            };
      kit.src("pw", { type: "geojson", data: geo });
      kit.layer({
        id: "pw-f",
        type: "fill",
        source: "pw",
        paint: { "fill-color": ["get", "fill"], "fill-opacity": 0.28 },
      });
      kit.layer({
        id: "pw-g",
        type: "line",
        source: "pw",
        paint: {
          "line-color": ["get", "fill"],
          "line-width": 14,
          "line-blur": 12,
          "line-opacity": 0.75,
        },
      });
      kit.layer({
        id: "pw-l",
        type: "line",
        source: "pw",
        paint: { "line-color": ["get", "fill"], "line-width": 2.4 },
      });
      kit.layer({
        id: "pw-t",
        type: "symbol",
        source: "pw",
        filter: [">", ["get", "people"], 999],
        layout: {
          "text-field": [
            "number-format",
            ["get", "people"],
            { locale: "en-US" },
          ],
          "text-font": kit.bold(),
          "text-size": 15,
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": tvc(colors, "tv:text"),
          "text-halo-color": tvc(colors, "tv:ink"),
          "text-halo-width": 2,
        },
      });
      const box = zoom === "fit" ? (boxOf(geo) ?? CONUS) : CONUS;
      const pad = ctx.portrait
        ? { top: 0.1, bottom: 0.52 }
        : { left: 0.42, top: 0.08, bottom: 0.1 };
      const cam = kit.fit(box, pad);
      kit.shot(
        { ...cam, zoom: cam.zoom - 0.3 },
        { ...cam, pitch: ctx.tier === "high" ? 30 : 15, bearing: -4 },
      );
      ctx.done();
    },
    [geoKey, focus, zoom, colors],
  );

  const since = data?.hourAgo
    ? new Date(data.hourAgo.t).toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
      })
    : "";
  const head =
    focus === "all"
      ? "people are under a warning right now"
      : `people are under a ${LABEL[focus].toLowerCase()} warning right now`;

  return (
    <div
      className={s.root}
      data-portrait={ctx.portrait || undefined}
      style={{ ["--lit" as string]: lit }}
    >
      <section className={s.panel}>
        <span className={s.eyebrow}>
          <i /> Live · People under warnings
        </span>
        <b className={s.big}>{data ? fmt(shown) : "…"}</b>
        <span className={s.head}>
          {data && main === 0
            ? "No one is under a severe warning right now"
            : head}
        </span>
        {diff !== null && (
          <span
            className={s.diff}
            data-up={diff > 0 || undefined}
            data-down={diff < 0 || undefined}
          >
            {diff > 0 ? "▲" : diff < 0 ? "▼" : "•"} {fmt(Math.abs(diff))} since{" "}
            {since}
          </span>
        )}
        <div className={s.kinds}>
          {(["tor", "svr", "ffw"] as Kind[]).map((k, i) => (
            <div
              key={k}
              className={s.kind}
              data-dim={(focus !== "all" && focus !== k) || undefined}
              style={{
                ["--c" as string]: data?.colors[k],
                ["--d" as string]: `${0.4 + i * 0.15}s`,
              }}
            >
              <span className={s.kl}>
                <i />
                {LABEL[k]}
                <em>{data ? `${data.kinds[k].warnings} warnings` : ""}</em>
              </span>
              <b>{fmt(glide[k])}</b>
              <span className={s.bar}>
                <span
                  style={{
                    transform: `scaleX(${(data?.kinds[k].people ?? 0) / max})`,
                  }}
                />
              </span>
            </div>
          ))}
        </div>
        {!!data?.cities.length && (
          <div className={s.cities}>
            <span className={s.sub}>Biggest cities inside a warning</span>
            {data.cities.map((c, i) => (
              <span
                key={c.name + c.st}
                className={s.city}
                style={{
                  ["--c" as string]: data.colors[c.kind],
                  ["--d" as string]: `${0.9 + i * 0.12}s`,
                }}
              >
                <i>{i + 1}</i>
                <b>
                  {c.name}, {c.st}
                </b>
                <em>{fmt(c.pop)}</em>
              </span>
            ))}
          </div>
        )}
      </section>
      <footer className={s.brand}>
        {/* eslint-disable-next-line @next/next/no-img-element -- brand logo */}
        <img src="/brand/logo-primary-176.webp" alt="" />
        <span>
          weather.sswx.space
          <em>2020 Census population inside active NWS warning polygons</em>
        </span>
      </footer>
    </div>
  );
}
