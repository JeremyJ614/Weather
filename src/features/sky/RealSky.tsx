"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useDesign } from "@/features/designs/Designs";
import { usePlaces } from "@/features/location/usePlaces";
import { onScreen } from "@/lib/motion/screen";
import { skyMoment } from "./moment";
import type { Tier } from "./paint";
import s from "./Sky.module.css";

/** Pages that fill the screen with their own picture. */
const FULL = /^\/(tv|tv-render|embed|stormscope)(\/|$)/;

/**
 * Sky that matches your sky (upgrade 10.2, owner's pick zzw11:4): the top of every page takes the
 * color of the sky over the member's place right now, header and status bar included.
 */
export function RealSky() {
  const on = useDesign("real-sky") === "on";
  const { active } = usePlaces();
  const path = usePathname();
  if (!on || !active || FULL.test(path)) return null;
  return <Sky lat={active.lat} lon={active.lon} path={path} />;
}

const root = () => document.documentElement;
const bar = () =>
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
/** The header and the phone's status bar wear the color of the high sky. */
function wear(color: string) {
  root().dataset.sky = "";
  root().style.setProperty("--sky-top", color);
  const m = bar();
  if (m) {
    m.dataset.was ??= m.content;
    m.content = color;
  }
}
function takeOff() {
  delete root().dataset.sky;
  root().style.removeProperty("--sky-top");
  const m = bar();
  if (m?.dataset.was) m.content = m.dataset.was;
}

function Sky({ lat, lon, path }: { lat: number; lon: number; path: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const top = useRef("");
  // A new page may bring its own status bar color: the sky's goes back on.
  useEffect(() => {
    if (top.current) wear(top.current);
  }, [path]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let live = true;
    const ends: (() => void)[] = [];
    const begin = async () => {
      const [{ Painter }, { skyHours, hourAt }] = await Promise.all([
        import("./paint"),
        import("./hours"),
      ]);
      const hours = await skyHours(lat, lon).catch(() => []);
      if (!live) return;
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const p = new Painter(
        el,
        calm ? "low" : ((root().dataset.tier as Tier) ?? "mid"),
      );
      let up = true;
      const draw = (quick = false) => {
        // A Storm Dial on the page may have turned the sky to another hour.
        const at = skyMoment.get() ?? Date.now();
        const h = hourAt(hours, at);
        p.show(
          { at, lat, lon, kind: h?.kind ?? "clear-day", wind: h?.wind ?? 6 },
          quick,
        );
        el.dataset.on = "";
        wear((top.current = p.top));
      };
      let last = 0;
      ends.push(
        skyMoment.on((_, quick) => {
          const t = performance.now();
          if (quick && (!up || t - last < 110)) return;
          last = t;
          draw(quick);
        }),
      );
      let size = "";
      const ro = new ResizeObserver(() => {
        const is = `${el.clientWidth}x${el.clientHeight}`;
        if (is === size) return;
        size = is;
        draw();
      });
      ro.observe(el);
      const t = setInterval(() => document.hidden || draw(), 3 * 60_000);
      ends.push(
        () => ro.disconnect(),
        () => clearInterval(t),
        onScreen(el, (on) => p.rest(!(up = on))),
      );
    };
    // The page comes first: the sky is painted once the phone has a quiet moment.
    const quiet =
      window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 600));
    const id = quiet(() => live && void begin().catch(() => {}), {
      timeout: 2500,
    });
    return () => {
      live = false;
      (window.cancelIdleCallback ?? clearTimeout)(id as number);
      ends.forEach((f) => f());
      el.replaceChildren();
      delete el.dataset.on;
    };
  }, [lat, lon]);
  useEffect(() => takeOff, []);
  return <div ref={ref} className={s.sky} aria-hidden />;
}
