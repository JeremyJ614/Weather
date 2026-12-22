"use client";

import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useFeed, useScene } from "../../core";
import { type HudCtx, useClipLoop } from "../video/clip";
import type { Pl } from "../PlaceKit";
import type { Win } from "./art";
import s from "./Stage.module.css";

/**
 * The full-picture designs of the place screens (W10): one painted scene behind everything, with
 * glass instruments laid over it. The page's own grid decides where things go in every shape a
 * post can take; the painting reads the empty boxes the grid leaves (`<Box name>`) and draws its
 * subject there, so a story, a square and a TV each look composed for it.
 */
export type Boxes = (name: string) => Win;

export const Box = ({
  name,
  className,
  children,
}: {
  name: string;
  className?: string;
  children?: ReactNode;
}) => (
  <div data-box={name} className={className}>
    {children}
  </div>
);

const NONE: Win = { x: 0, y: 0, w: 0, h: 0 };

export function Stage({
  draw,
  onBoxes,
  children,
  className,
}: {
  /** Paints one frame; `box` gives a named box's place on the canvas. */
  draw: (h: HudCtx, box: Boxes) => void;
  /** Told where the boxes landed, each time they are measured. */
  onBoxes?: (box: Boxes, stage: HTMLElement) => void;
  children: ReactNode;
  className?: string;
}) {
  const ctx = useScene();
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const boxes = useRef<Record<string, Win>>({});
  const type = useRef<Pick<HudCtx, "font" | "ink"> | null>(null);
  const last = useRef({ sec: 0, drew: -1 });
  const paint = (sec: number) => {
    const c = cv.current;
    const w = c?.clientWidth ?? 0;
    const h = c?.clientHeight ?? 0;
    const g = c?.getContext("2d");
    if (!c || !g || !w || !h) return;
    const dpr = Math.min(
      window.devicePixelRatio || 1,
      ctx.tier === "low" ? 1.25 : 2,
    );
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (c.width !== pw || c.height !== ph) {
      c.width = pw;
      c.height = ph;
      type.current = null;
    }
    if (!type.current) {
      const cs = getComputedStyle(c);
      const v = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
      type.current = {
        font: {
          display: v("--ff-barlowc", "sans-serif"),
          mono: v("--ff-jetbrains", "monospace"),
          body: v("--ff-dmsans", "system-ui, sans-serif"),
        },
        ink: v("--tv-text", "#f4efe2"),
      };
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    draw(
      {
        g,
        w,
        h,
        u: Math.min(w, h) / 1080,
        portrait: ctx.portrait,
        sec,
        ...type.current,
      },
      (n) => boxes.current[n] ?? NONE,
    );
  };
  // A still picture where motion is turned off; thirty pictures a second on a phone that needs it.
  const gap = ctx.tier === "high" ? 0 : 1 / 31;
  // On a share page the scene stands complete from the first frame, so a picture can be taken at
  // any moment; a clip starts it from the beginning.
  const filming = useRef(false);
  useEffect(() => {
    const on = () => void (filming.current = true);
    window.addEventListener("sswx:clip", on);
    return () => window.removeEventListener("sswx:clip", on);
  }, []);
  useClipLoop((at) => {
    const sec = window.__sswxTv && !filming.current ? at + 3 : at;
    const l = last.current;
    if (gap && sec >= l.drew && sec - l.drew < gap) return;
    l.drew = sec;
    l.sec = sec;
    paint(sec);
  }, !ctx.calm);
  const still = useEffectEvent(() => {
    if (ctx.calm) paint(3);
  });

  const told = useEffectEvent((box: Boxes, el: HTMLElement) =>
    onBoxes?.(box, el),
  );

  // The body starts under the screen's title, and everything in it shrinks together when a short
  // picture leaves too little room (every size in it is a design unit).
  useLayoutEffect(() => {
    const r = root.current;
    const b = body.current;
    if (!r || !b) return;
    const fit = () => {
      const R = r.getBoundingClientRect();
      if (!R.width) return;
      const u = Math.min(r.clientWidth, r.clientHeight) / 1080;
      const hd = document
        .querySelector("[data-tv-title]")
        ?.getBoundingClientRect();
      // Boxes come back in the page's own pixels even inside a scaled preview.
      const k0 = r.clientWidth / R.width;
      const top = hd ? (hd.bottom - R.top) * k0 + 18 * u : 200 * u;
      b.style.setProperty("--top", `${Math.round(top)}px`);
      let k = 1;
      b.style.setProperty("--k", "1");
      for (let i = 0; i < 5; i++) {
        const over = b.scrollHeight / (b.clientHeight || 1);
        if (over <= 1.003) break;
        k = Math.max(0.45, (k / over) * 0.992);
        b.style.setProperty("--k", k.toFixed(4));
      }
      const out: Record<string, Win> = {};
      b.querySelectorAll<HTMLElement>("[data-box]").forEach((e) => {
        const q = e.getBoundingClientRect();
        out[e.dataset.box!] = {
          x: (q.left - R.left) * k0,
          y: (q.top - R.top) * k0,
          w: q.width * k0,
          h: q.height * k0,
        };
      });
      boxes.current = out;
      told((n) => out[n] ?? NONE, r);
      still();
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(r);
    void document.fonts?.ready.then(() => {
      type.current = null;
      fit();
    });
    // The title settles a moment after the screen opens.
    const ts = [350, 1300].map((ms) => setTimeout(fit, ms));
    return () => {
      ro.disconnect();
      ts.forEach(clearTimeout);
    };
  });

  return (
    <div ref={root} className={`${s.stage} ${className ?? ""}`} data-settle>
      <div className={s.art}>
        <canvas ref={cv} data-live="under" aria-hidden />
      </div>
      <div ref={body} className={s.body}>
        {children}
      </div>
    </div>
  );
}

export const tone = (c: string, extra: object = {}) =>
  ({ ["--c" as string]: c, ...extra }) as CSSProperties;

/** The clock, for screens that say how long until something. */
export function useNow(ms = 20_000) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

const deviceZone = () =>
  typeof Intl === "undefined"
    ? "UTC"
    : Intl.DateTimeFormat().resolvedOptions().timeZone;

/** The place's own time zone (null until it is known; the device's if it can't be read). */
export function useZone(pl: Pl): string | null {
  const { data, failed } = useFeed<{ place?: { timeZone?: string } }>(
    `/api/weather?lat=${pl.lat}&lon=${pl.lon}&hours=24`,
    1_800_000,
  );
  return data?.place?.timeZone ?? (data || failed ? deviceZone() : null);
}

/** "in 2 h 14 min", "in 1 day 7 h". */
export function until(ms: number) {
  const m = Math.max(0, Math.round(ms / 60_000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return `${d} ${d === 1 ? "day" : "days"}${h % 24 ? ` ${h % 24} h` : ""}`;
}

export const clockIn = (ms: number, tz: string) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
  }).format(ms);

export const longDay = (ms: number, tz: string) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(ms);

/** Sets the screen's own title line once its data is in. */
export function useTitle(title: string | null, sub: string | null) {
  const ctx = useScene();
  useEffect(() => {
    if (title || sub)
      ctx.title({ ...(title ? { title } : {}), ...(sub ? { sub } : {}) });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, sub]);
}
