"use client";

import { useEffect, useRef, type PointerEvent } from "react";
import { DAY, HOUR, MIN, TEN, type binsOf, type Kind } from "@/lib/radar/past";
import type { Clock } from "../glide/clock";
import { clockTime } from "../glide/GlideBar";
import s from "./past.module.css";

/** Pixels an hour takes, and how tall the strip is. */
const WIDE = 60;
const TALL = 92;
const BASE = 40;
const DEEP = 24;

/** What the strip is made of: hours, and each ten minutes' reports standing on them. */
function draw(
  el: HTMLCanvasElement,
  day: number,
  now: number,
  bins: ReturnType<typeof binsOf>,
  color: Record<Kind, string>,
) {
  const dpr = Math.min(2, devicePixelRatio || 1);
  el.width = 24 * WIDE * dpr;
  el.height = TALL * dpr;
  const c = el.getContext("2d");
  if (!c) return;
  const css = getComputedStyle(el);
  const v = (k: string, d: string) => css.getPropertyValue(k).trim() || d;
  c.scale(dpr, dpr);
  c.textAlign = "center";
  const x = (t: number) => ((t - day) / HOUR) * WIDE;
  // Hours; midnight starts a new date.
  const first = new Date(day);
  first.setMinutes(0, 0, 0);
  for (let t = first.getTime(); t <= day + DAY; t += HOUR) {
    const h = new Date(t);
    const night = h.getHours() === 0;
    c.fillStyle = night ? "rgba(255,255,255,.34)" : "rgba(255,255,255,.1)";
    c.fillRect(x(t) - 0.5, 6, 1, BASE + DEEP - 2);
    c.fillStyle = v("--muted", "#9a9ab0");
    c.font = `600 11px ${css.fontFamily}`;
    c.fillText(
      night
        ? h.toLocaleDateString("en-US", { month: "short", day: "numeric" })
        : h.toLocaleTimeString("en-US", { hour: "numeric" }),
      x(t),
      TALL - 8,
    );
  }
  c.fillStyle = "rgba(255,255,255,.22)";
  c.fillRect(0, BASE, 24 * WIDE, 1);
  // Tornado reports stand on the line; hail and wind hang from it. Each side has its own scale.
  const w = WIDE / 6;
  let up = 4;
  let down = 8;
  for (let i = 0; i < TEN; i++) {
    up = Math.max(up, bins.tornado[i]);
    down = Math.max(down, bins.hail[i] + bins.wind[i]);
  }
  const bar = (i: number, y: number, h: number, fill: string, top: boolean) => {
    c.fillStyle = fill;
    c.beginPath();
    c.roundRect(i * w + 1.5, y, w - 3, h, top ? [3, 3, 0, 0] : [0, 0, 3, 3]);
    c.fill();
  };
  for (let i = 0; i < TEN; i++) {
    const n = bins.tornado[i];
    if (n) {
      const h = 5 + (n / up) * (BASE - 14);
      c.shadowColor = color.tornado;
      c.shadowBlur = n > up / 2 ? 10 * dpr : 0;
      bar(i, BASE - 1 - h, h, color.tornado, true);
      c.shadowBlur = 0;
    }
    const hail = (bins.hail[i] / down) * (DEEP - 4);
    const wind = (bins.wind[i] / down) * (DEEP - 4);
    if (hail) bar(i, BASE + 2, Math.max(1.5, hail), color.hail, !wind);
    if (wind)
      bar(
        i,
        BASE + 2 + (hail ? Math.max(1.5, hail) + 1 : 0),
        Math.max(1.5, wind),
        color.wind,
        false,
      );
  }
  if (now < day + DAY) {
    c.fillStyle = "rgba(4,5,10,.72)";
    c.fillRect(x(now), 0, 24 * WIDE, BASE + DEEP);
  }
}

/**
 * The storm day as a strip of film under a needle (upgrade 7.3): drag or flick it, or use the
 * arrow keys. It runs by itself while the replay plays. Only its transform moves.
 */
export function Strip({
  day,
  now,
  clock,
  bins,
  color,
  onGrab,
  onDrag,
  onDrop,
}: {
  day: number;
  now: number;
  clock: Clock;
  bins: ReturnType<typeof binsOf>;
  color: Record<Kind, string>;
  onGrab: () => void;
  onDrag: (t: number) => void;
  onDrop: (t: number) => void;
}) {
  const film = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const hand = useRef({ on: false, x: 0, t: 0, v: 0, at: 0, raf: 0 });
  const end = Math.min(day + DAY, now);
  const paint = `${color.tornado}${color.hail}${color.wind}`;
  useEffect(() => {
    if (film.current) draw(film.current, day, now, bins, color);
    // `paint` stands for the colors.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, now, bins, paint]);
  useEffect(() => {
    const place = () => {
      const el = film.current;
      if (!el) return;
      el.style.transform = `translate3d(${(-((clock.t - day) / HOUR) * WIDE).toFixed(1)}px,0,0)`;
      const b = box.current;
      b?.setAttribute(
        "aria-valuenow",
        String(Math.round((clock.t - day) / MIN)),
      );
      b?.setAttribute("aria-valuetext", clockTime(clock.t));
    };
    place();
    return clock.listen(place);
  }, [clock, day]);
  useEffect(() => () => cancelAnimationFrame(hand.current.raf), []);

  const keep = (t: number) => Math.max(day, Math.min(end, t));
  const move = (t: number) => {
    const at = keep(t);
    hand.current.t = at;
    const el = film.current;
    if (el)
      el.style.transform = `translate3d(${(-((at - day) / HOUR) * WIDE).toFixed(1)}px,0,0)`;
    onDrag(at);
    return at;
  };
  const down = (e: PointerEvent) => {
    const h = hand.current;
    cancelAnimationFrame(h.raf);
    e.currentTarget.setPointerCapture(e.pointerId);
    Object.assign(h, {
      on: true,
      x: e.clientX,
      t: clock.t,
      v: 0,
      at: e.timeStamp,
    });
    if (film.current) film.current.dataset.held = "";
    onGrab();
  };
  const slide = (e: PointerEvent) => {
    const h = hand.current;
    if (!h.on) return;
    const dx = e.clientX - h.x;
    const dt = Math.max(1, e.timeStamp - h.at);
    h.v = h.v * 0.6 + (dx / dt) * 0.4;
    h.x = e.clientX;
    h.at = e.timeStamp;
    move(h.t - (dx / WIDE) * HOUR);
  };
  const up = (e: PointerEvent) => {
    const h = hand.current;
    if (!h.on) return;
    h.on = false;
    // Held still before letting go: no flick.
    let v = e.timeStamp - h.at > 60 ? 0 : h.v;
    let last = performance.now();
    const roll = (at: number) => {
      const dt = Math.min(40, at - last);
      last = at;
      v *= Math.pow(0.996, dt);
      const t = h.t - ((v * dt) / WIDE) * HOUR;
      move(t);
      if (Math.abs(v) > 0.02 && t > day && t < end)
        return void (h.raf = requestAnimationFrame(roll));
      delete film.current?.dataset.held;
      onDrop(h.t);
    };
    h.raf = requestAnimationFrame(roll);
  };
  const KEYS: Record<string, number> = {
    ArrowLeft: -5 * MIN,
    ArrowRight: 5 * MIN,
    PageUp: HOUR,
    PageDown: -HOUR,
    Home: -DAY,
    End: DAY,
  };
  return (
    <div
      ref={box}
      className={s.strip}
      role="slider"
      tabIndex={0}
      aria-label="Time of the replay"
      aria-valuemin={0}
      aria-valuemax={Math.round((end - day) / MIN)}
      aria-valuenow={0}
      onPointerDown={down}
      onPointerMove={slide}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={(e) => {
        const by = KEYS[e.key];
        if (!by) return;
        e.preventDefault();
        onGrab();
        onDrop(keep(clock.t + by));
      }}
    >
      <canvas ref={film} className={s.film} style={{ width: 24 * WIDE }} />
      <i className={s.needle} aria-hidden />
    </div>
  );
}
