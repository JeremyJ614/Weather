"use client";

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import { useDesign } from "@/features/designs/Designs";
import { usePlaces } from "@/features/location/usePlaces";
import { useOwnColors } from "@/lib/colors/useOwnColors";
import { everyFrame } from "@/lib/motion/clock";
import type { Center, Pressure } from "@/lib/systems/core";
import type { Words } from "./lines";
import s from "./IsobarField.module.css";

type Map = { pressure?: Pressure | null; centers: Center[] };

/**
 * Isobar Field (upgrade 10.3, owner's pick zzw12:2): the pressure lines over this part of the
 * country right now, behind the header. Press and they bend around the finger as if a low were
 * forming; let go and they spring back. Moves only while touched.
 */
export function IsobarField({
  children,
  given,
}: {
  children: ReactNode;
  given?: Map;
}) {
  const on = useDesign("isobar-field") === "on";
  const { active } = usePlaces();
  const own = useOwnColors();
  const box = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLCanvasElement>(null);
  const press = useRef<(x: number, y: number, down: boolean) => void>(() => {});
  const [ready, setReady] = useState(false);
  const [lat, lon] = [active?.lat, active?.lon];

  useEffect(() => {
    const el = box.current;
    const c = art.current;
    if (!on || !el || !c) return;
    let live = true;
    const ends: (() => void)[] = [];
    const begin = async () => {
      const [{ Lines }, { paintsOf, rgb }, map] = await Promise.all([
        import("./lines"),
        import("../scales"),
        given ??
          fetch("/api/storm-systems").then((r) =>
            r.ok ? (r.json() as Promise<Map>) : null,
          ),
      ]);
      if (!live || !map?.pressure) return;
      const root = document.documentElement;
      const calm =
        root.dataset.tier === "low" ||
        matchMedia("(prefers-reduced-motion: reduce)").matches;
      const accent = getComputedStyle(el).getPropertyValue("--accent").trim();
      const lines = new Lines(
        c,
        map.pressure,
        map.centers,
        lat == null || lon == null ? null : { lat, lon },
        paintsOf(own),
        rgb(/^#[0-9a-f]{6}$/i.test(accent) ? accent : "#f5c86b"),
        getComputedStyle(el).fontFamily,
      );
      const p = { x: 0.7, y: 0.5, k: 0 };
      let [goal, vel, slip] = [0, 0, calm ? 0 : 5];
      let stop: (() => void) | null = null;
      ends.push(() => stop?.());
      const frame = (_: number, ms: number) => {
        const dt = Math.min(0.034, ms / 1000);
        // A tight string: it overshoots and rings a little when let go.
        const [pull, drag] = goal ? [90, 13] : [120, 7.5];
        for (let n = 0; n < 2; n++) {
          vel += ((goal - p.k) * pull - vel * drag) * (dt / 2);
          p.k += vel * (dt / 2);
        }
        slip *= Math.exp(-dt * 2.6);
        if (slip < 0.02) slip = 0;
        if (!goal && !slip && Math.abs(p.k) < 0.004 && Math.abs(vel) < 0.02) {
          p.k = vel = 0;
          stop?.();
          stop = null;
        }
        lines.draw(p, slip);
      };
      const run = () => {
        stop ??= everyFrame(el, frame);
      };
      const read = () => {
        const r = c.getBoundingClientRect();
        lines.words = [...el.querySelectorAll("h1, h2, p")].flatMap((n) => {
          const words = document.createRange();
          words.selectNodeContents(n);
          return [...words.getClientRects()].map((q): Words => [
            (q.left - r.left) / r.width,
            (q.top - r.top) / r.height,
            (q.right - r.left) / r.width,
            (q.bottom - r.top) / r.height,
          ]);
        });
      };
      const ro = new ResizeObserver(() => {
        if (!lines.fit()) return;
        read();
        lines.draw(p, slip);
      });
      ro.observe(c);
      ends.push(() => ro.disconnect());
      if (!calm) run();
      setReady(true);
      press.current = (x, y, down) => {
        if (calm) return;
        if (down) {
          if (p.k < 0.05) [p.x, p.y] = [x, y];
          // The low trails the finger a little, like something heavy.
          p.x += (x - p.x) * 0.45;
          p.y += (y - p.y) * 0.45;
        }
        goal = down ? 1 : 0;
        run();
      };
    };
    const quiet =
      window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 400));
    quiet(() => live && void begin().catch(() => {}));
    return () => {
      live = false;
      press.current = () => {};
      ends.forEach((f) => f());
      setReady(false);
    };
  }, [on, lat, lon, own, given]);

  const at = (e: PointerEvent, down: boolean) => {
    const r = art.current?.getBoundingClientRect();
    if (r)
      press.current(
        (e.clientX - r.left) / r.width,
        (e.clientY - r.top) / r.height,
        down,
      );
  };
  if (!on) return children;
  return (
    <div
      ref={box}
      className={s.box}
      data-on={ready || undefined}
      onPointerDown={(e) => at(e, true)}
      onPointerMove={(e) =>
        (e.pointerType === "mouse" || e.buttons > 0) && at(e, true)
      }
      onPointerUp={(e) => e.pointerType !== "mouse" && at(e, false)}
      onPointerCancel={(e) => at(e, false)}
      onPointerLeave={(e) => at(e, false)}
    >
      <canvas ref={art} aria-hidden />
      {children}
      <p className={s.note}>Pressure lines right now. Press to form a low.</p>
    </div>
  );
}
