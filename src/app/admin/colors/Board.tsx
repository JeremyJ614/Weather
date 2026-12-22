"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Image from "next/image";
import { loadCities } from "@/features/maps/RiskCities";
import { RiskArea, SigHatch, edgeOf } from "@/features/maps/RiskArea";
import { UsMap } from "@/features/maps/UsMap";
import type { Group } from "@/lib/colors/registry";
import type { City } from "@/lib/map/cityLabels";
import type { Dot, Sample, Shape, View } from "./samples";
import s from "./Board.module.css";

/** One entry of the bar along the bottom: a numbered swatch and its name. */
export type Key = { n: string; name: string; color: string };

/** What each step of an SPC map stands for in SPC's own terms, short enough for the bar. */
const SPC_KEY: Record<string, string[]> = {
  cat: ["Thunder", "Marginal", "Slight", "Enhanced", "Moderate", "High"],
  tornadoLikelihood: ["2%", "5%", "10%", "15%", "30%+"],
  hailLikelihood: ["5%", "15%", "30%", "45%", "60%"],
  windLikelihood: ["5%", "15%", "30%", "45%", "60%"],
  tornadoIntensity: ["Risk area", "Intensity 1", "Intensity 2", "Intensity 3"],
  hailIntensity: ["Risk area", "Intensity 1", "Intensity 2"],
  windIntensity: ["Risk area", "Intensity 1", "Intensity 2", "Intensity 3"],
};
/** More than this and the key goes under the map as a plain list. */
const BAR = 8;

/** A group's key in the colors being edited: the numbered markers' own when a map has them. */
export function keysFor(
  group: Group,
  scene: Sample | null,
  colors: Record<string, string>,
): Key[] {
  if (scene?.marks)
    return scene.marks.map((m) => ({
      n: "",
      name: m.label,
      color: colors[m.k] ?? "#888888",
    }));
  const names = group.id.startsWith("spc-") ? SPC_KEY[group.id.slice(4)] : null;
  const keys = group.entries.map((e, i) => {
    // "4 · Near Guaranteed" carries its number; the SPC levels count from the first real one.
    const own = /^(\d) · (.+)$/.exec(e.label);
    const step = names
      ? i + (/^(cat|.*Intensity)$/.test(group.id.slice(4)) ? 0 : 1)
      : 0;
    return {
      n: own?.[1] ?? (names && step ? String(step) : ""),
      name: names?.[i] ?? own?.[2] ?? e.label,
      color: colors[e.key] ?? e.def,
    };
  });
  // The strongest first, the way outlook graphics read.
  return names || group.id === "prob" ? keys.reverse() : keys;
}

/**
 * Where cities may go, as shares of the square: clear of the title card, the issue time and the
 * logo.
 */
const ROOM = [0.03, 0.02, 0.98, 0.97];
const CARDS = [
  [0.06, 0.05, 0.94, 0.275],
  [0.3, 0, 1, 0.08],
  [0.66, 0.74, 1, 1],
];
/** The whole country, sitting just under the title card. */
const NATION: View = { x: 48, y: -22, w: 890 };
const hits = (a: number[], b: number[]) =>
  a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/** "+" markers and names in white, edged in black, spaced so they never touch. */
function Cities({ box }: { box: View }) {
  const [all, setAll] = useState<City[]>([]);
  useEffect(() => {
    let on = true;
    void loadCities().then((c) => on && setAll(c));
    return () => {
      on = false;
    };
  }, []);
  const list = useMemo(() => {
    // The square's top left corner, and one screen pixel of a phone-wide board in canvas units.
    const [left, top] = [box.x, box.y + (box.w * 610) / 975 / 2 - box.w / 2];
    const u = box.w / 340;
    const at = (r: number[]) => [
      left + r[0] * box.w,
      top + r[1] * box.w,
      left + r[2] * box.w,
      top + r[3] * box.w,
    ];
    const room = at(ROOM);
    const taken = CARDS.map(at);
    const out: City[] = [];
    for (const c of all) {
      if (out.length >= 20) break;
      const [name, x, y] = c;
      const b = [
        x - 6 * u,
        y - 8 * u,
        x + (name.length * 6.4 + 9) * u,
        y + 8 * u,
      ];
      if (
        b[0] < room[0] ||
        b[1] < room[1] ||
        b[2] > room[2] ||
        b[3] > room[3] ||
        taken.some((o) => hits(b, o))
      )
        continue;
      taken.push([b[0] - 7 * u, b[1] - 9 * u, b[2] + 7 * u, b[3] + 9 * u]);
      out.push(c);
    }
    return out;
  }, [all, box]);
  const text = {
    fontWeight: 800,
    fill: "#fff",
    stroke: "#05060a",
    paintOrder: "stroke",
  } as const;
  return (
    <g aria-hidden>
      {list.map(([name, x, y]) => (
        <g key={name} transform={`translate(${x} ${y})`}>
          <g style={{ transform: "scale(var(--zs, 1))" }}>
            <text
              {...text}
              textAnchor="middle"
              y={11}
              fontSize={37}
              strokeWidth={5}
            >
              +
            </text>
            <text {...text} x={14} y={10} fontSize={30} strokeWidth={6}>
              {name}
            </text>
          </g>
        </g>
      ))}
    </g>
  );
}

/**
 * The color editor's preview (W7): the page's own basemap framed the way an outlook graphic is,
 * with the areas filled and strongly edged, a title card, the issue time, our logo and a
 * numbered key along the bottom. Every shape carries its color key, so an edit shows at once.
 */
export function Board({
  page,
  scene,
  keys,
  color,
  status,
}: {
  /** Whose map to draw on (Admin → Maps). */
  page: string;
  scene: Sample | null;
  keys: Key[];
  /** A color key's color, as edited. */
  color: (k: string) => string;
  status: "loading" | "ready" | "error" | "empty";
}) {
  const draw = (list: Shape[]): ReactNode =>
    list.map((p, i) => {
      const c = color(p.k);
      if (p.risk)
        return <RiskArea key={i} d={p.d} c={c} sig={p.sig} dashed={p.dashed} />;
      return p.w ? (
        <path
          key={i}
          d={p.d}
          fill="none"
          stroke={c}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ strokeWidth: `calc(${p.w * 2.2}px * var(--zs, 1))` }}
        />
      ) : (
        <path key={i} d={p.d} fill={c} fillOpacity={p.o ?? 1} />
      );
    });
  const dot = (d: Dot, i: number) => (
    <circle
      key={i}
      cx={d.x}
      cy={d.y}
      fill={color(d.k)}
      stroke="#05060a"
      strokeWidth={1.4}
      // The attribute is what a real map reads; the style keeps the flat one's size as it zooms.
      r={d.r * 1.7}
      style={{ r: `calc(${d.r * 1.7}px * var(--zs, 1))` }}
    />
  );
  const bar = keys.length <= BAR;
  return (
    <UsMap
      mapPage={page}
      counties
      cityNames={false}
      title={scene ? `Preview · ${scene.head}` : "Preview"}
      legend={bar ? [] : keys.map((k) => ({ label: k.name, color: k.color }))}
      status={status}
      emptyNote={
        scene?.note ?? "Nothing on today's map uses these colors right now."
      }
      file="sswx-color-preview"
      actions={false}
      zoomable={false}
      view={scene?.view ?? NATION}
      board={
        <>
          {scene && (
            <div className={s.cards} data-whole={!scene.view || undefined}>
              {scene.issued && <p className={s.issued}>{scene.issued}</p>}
              <p className={s.title}>
                <b>{scene.head}</b>
                {scene.sub && <span>{scene.sub}</span>}
              </p>
              <p className={s.logo}>
                <Image
                  src="/brand/logo-primary-176.webp"
                  alt=""
                  width={176}
                  height={176}
                />
                <b>SSWX Weather Center</b>
                {scene.source && <span>{scene.source}</span>}
              </p>
            </div>
          )}
          {bar && (
            <ul className={s.key}>
              {keys.map((k, i) => (
                <li key={i}>
                  <i
                    style={{
                      ["--c" as string]: k.color,
                      ["--e" as string]: edgeOf(k.color),
                    }}
                  >
                    {k.n}
                  </i>
                  {k.name}
                </li>
              ))}
            </ul>
          )}
        </>
      }
      overlay={
        scene && (
          <g>
            {draw(scene.over)}
            {scene.marks?.map((m, i) => (
              <g key={`m${i}`} transform={`translate(${m.x} ${m.y})`}>
                <circle
                  r={17}
                  fill="#0b0b10"
                  stroke={color(m.k)}
                  strokeWidth={3}
                />
                <text
                  textAnchor="middle"
                  y={9}
                  fontSize={27}
                  fontWeight={800}
                  fill="#fff"
                >
                  {m.label.split(".")[0]}
                </text>
              </g>
            ))}
            {scene.dots.map(dot)}
            {scene.view && scene.cities !== false && (
              <Cities box={scene.view} />
            )}
          </g>
        )
      }
    >
      <SigHatch />
      {scene && draw(scene.under)}
    </UsMap>
  );
}
