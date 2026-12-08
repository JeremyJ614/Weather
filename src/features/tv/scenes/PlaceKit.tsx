"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";
import { usePlaces } from "@/features/location/usePlaces";
import { useScene } from "../core";
import b from "./Boards.module.css";
import p from "./Place.module.css";

/** Pieces the place screens share: the place, the scaled board, rings, bars and charts. */
export type Pl = { lat: number; lon: number; label: string };

const FALLBACK: Pl = { label: "Kansas City, MO", lat: 39.1, lon: -94.58 };
export const css = (c: string, extra: object = {}) =>
  ({ ["--c" as string]: c, ...extra }) as CSSProperties;
const num = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

export function usePlace(): Pl {
  const { opt } = useScene();
  const { active } = usePlaces();
  const lat = num(opt.lat);
  const lon = num(opt.lon);
  const name = String(opt.name ?? "");
  const [aLat, aLon, aLabel] = [active?.lat, active?.lon, active?.label];
  return useMemo(() => {
    if (lat != null && lon != null)
      return {
        lat,
        lon,
        label: name || `${lat.toFixed(2)}, ${lon.toFixed(2)}`,
      };
    if (aLat != null && aLon != null)
      return { lat: aLat, lon: aLon, label: aLabel ?? "Your place" };
    return FALLBACK;
  }, [lat, lon, name, aLat, aLon, aLabel]);
}

/**
 * The screen's content on the board, shrunk to fit when the picture is short (a square post, a
 * wide one): the whole layout scales together, so every size looks designed for it.
 */
export function Board({ children }: { children: ReactNode }) {
  const board = useRef<HTMLDivElement>(null);
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const bd = board.current;
    const o = outer.current;
    const i = inner.current;
    if (!bd || !o || !i) return;
    const fit = () => {
      // Start below the screen's title, however many lines it takes.
      const hd = document.querySelector("[data-tv-title]");
      const u = Math.min(bd.clientWidth, bd.clientHeight) / 1080;
      bd.style.paddingTop = hd
        ? `${Math.round(hd.getBoundingClientRect().bottom - bd.getBoundingClientRect().top + 22 * u)}px`
        : "";
      i.style.transform = "";
      i.style.width = "";
      o.style.height = "";
      const cs = getComputedStyle(bd);
      const avail =
        bd.clientHeight -
        parseFloat(cs.paddingTop) -
        parseFloat(cs.paddingBottom);
      const h = i.offsetHeight;
      const k = Math.max(0.45, Math.min(1, avail / (h || 1)));
      if (k < 1) {
        i.style.width = `${100 / k}%`;
        i.style.transform = `scale(${k})`;
        o.style.height = `${i.offsetHeight * k}px`;
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(bd);
    void document.fonts?.ready.then(fit);
    const later = setTimeout(fit, 1300);
    return () => {
      ro.disconnect();
      clearTimeout(later);
    };
  });
  return (
    <div ref={board} className={b.board}>
      <div ref={outer} className={p.fit}>
        <div ref={inner} className={p.fitIn}>
          {children}
        </div>
      </div>
    </div>
  );
}

export const Where = ({ label }: { label: string }) => (
  <div className={p.where}>
    <i /> {label}
  </div>
);

export function Ring({
  pct,
  color,
  big,
  small,
  sub,
}: {
  pct: number;
  color: string;
  big: string | number;
  small: string;
  sub?: string;
}) {
  const v = Math.max(0, Math.min(1, pct)) * 75;
  return (
    <div className={p.ring} style={css(color)}>
      <svg viewBox="0 0 200 200" aria-hidden>
        <circle cx="100" cy="100" r="84" pathLength="100" className={p.track} />
        <circle
          cx="100"
          cy="100"
          r="84"
          pathLength="100"
          className={p.fill}
          style={{ strokeDasharray: `${Math.max(0.01, v)} 100` }}
        />
      </svg>
      <div className={p.mid}>
        <b>{big}</b>
        <small>{small}</small>
        {sub && <span>{sub}</span>}
      </div>
    </div>
  );
}

export const Bars = ({
  rows,
}: {
  rows: { label: string; pct: number; value: string; color: string }[];
}) => (
  <div className={p.bars}>
    {rows.map((r, i) => (
      <div key={r.label} className={p.bar} style={css(r.color)}>
        <span>{r.label}</span>
        <div>
          <i
            style={{
              ["--w" as string]: `${Math.max(2, Math.min(100, r.pct * 100))}%`,
              animationDelay: `${0.2 + i * 0.07}s`,
            }}
          />
        </div>
        <em>{r.value}</em>
      </div>
    ))}
  </div>
);

export const Chart = ({
  cols,
  tall,
}: {
  cols: { h: number; color: string; label?: string }[];
  tall?: boolean;
}) => (
  <div className={`${p.chart} ${tall ? p.tall : ""}`}>
    {cols.map((c, i) => (
      <span key={i}>
        <div
          style={{
            ...css(c.color),
            ["--h" as string]: `${Math.max(3, Math.min(100, c.h * 100))}%`,
            animationDelay: `${i * 0.018}s`,
          }}
        />
        <small>{c.label ?? ""}</small>
      </span>
    ))}
  </div>
);

export const Mini = ({
  items,
}: {
  items: { k: string; v: string; sub?: string; c: string }[];
}) => (
  <div className={p.mini}>
    {items.map((x, i) => (
      <div key={x.k} style={css(x.c, { animationDelay: `${0.1 + i * 0.06}s` })}>
        <small>{x.k}</small>
        <b>{x.v}</b>
        {x.sub && <em>{x.sub}</em>}
      </div>
    ))}
  </div>
);

export const Panel = ({
  head,
  children,
}: {
  head: string;
  children: React.ReactNode;
}) => (
  <div className={b.panel}>
    <div className={b.head}>{head}</div>
    {children}
  </div>
);

export const Empty = ({ title, text }: { title: string; text: string }) => (
  <div className={`${b.board} ${p.empty}`}>
    <h3>{title}</h3>
    <p>{text}</p>
  </div>
);

/** Calls `done` once `ready` turns true. */
export function useDone(ready: boolean) {
  const ctx = useScene();
  useEffect(() => {
    if (ready) ctx.done();
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
}
