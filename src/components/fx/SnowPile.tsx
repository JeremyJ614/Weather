"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useSwitch } from "@/features/fx/deviceSwitch";
import {
  clear,
  depth,
  flakeRate,
  land,
  MAX_DRIFT,
  newDrift,
} from "@/lib/fx/snow";
import s from "./SnowPile.module.css";

const STRIP = 72; // px of sky above the card the flakes fall through
const COL = 3; // px per drift column

type Flake = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  o: number;
  ph: number;
};
type Chunk = { x: number; y: number; vx: number; vy: number; r: number };

/**
 * A card that gets snowed on: flakes fall from above and really pile up along its top edge, and a
 * tap on the drift shakes it off. Only runs when there is snow to show (`inches` > 0), only on
 * this one card, stops when off screen, and stays out of the way on low tier devices, with
 * reduced motion, or when the visitor turned it off.
 */
export function SnowPile({
  inches,
  children,
  className,
}: {
  inches: number;
  children: ReactNode;
  className?: string;
}) {
  const on = useSwitch("snowPile");
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const shake = useRef<() => void>(() => {});

  useEffect(() => {
    const el = box.current;
    const canvas = cv.current;
    if (!on || !el || !canvas || inches <= 0) return;
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.dataset.tier === "low"
    )
      return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const g: CanvasRenderingContext2D = ctx;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let W = 0;
    let drift = newDrift(1);
    const flakes: Flake[] = [];
    const chunks: Chunk[] = [];
    let raf = 0;
    let last = 0;
    let acc = 0;
    let seen = true;

    const size = () => {
      W = el.clientWidth;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round((STRIP + 2) * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const old = drift;
      drift = newDrift(Math.max(1, Math.floor(W / COL)));
      old.forEach((v, i) => {
        if (drift[i] !== undefined) drift[i] = v;
      });
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(el);
    const io = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      if (seen && !raf) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    });
    io.observe(el);

    const rate = flakeRate(inches);
    const surface = (x: number) => {
      const c = Math.min(drift.length - 1, Math.max(0, Math.floor(x / COL)));
      return STRIP + 1 - drift[c];
    };

    function frame(now: number) {
      if (!seen) {
        raf = 0;
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      acc += dt * rate;
      while (acc >= 1) {
        acc -= 1;
        flakes.push({
          // Flakes land only along the flat top; the rounded corners stay clear.
          x: 22 + Math.random() * Math.max(1, W - 44),
          y: -4,
          vx: (Math.random() - 0.5) * 10,
          vy: 24 + Math.random() * 26,
          r: 0.9 + Math.random() * 1.5,
          o: 0.55 + Math.random() * 0.45,
          ph: Math.random() * 6.28,
        });
      }
      g.clearRect(0, 0, W, STRIP + 2);
      // The drift: a soft white bank with a lit top.
      if (depth(drift) > 0.02) {
        g.beginPath();
        g.moveTo(0, STRIP + 2);
        for (let i = 0; i < drift.length; i++)
          g.lineTo(i * COL, STRIP + 1 - drift[i]);
        g.lineTo(W, STRIP + 2);
        g.closePath();
        const grad = g.createLinearGradient(0, STRIP - MAX_DRIFT, 0, STRIP + 2);
        grad.addColorStop(0, "rgba(255,255,255,0.97)");
        grad.addColorStop(1, "rgba(205,226,244,0.92)");
        g.fillStyle = grad;
        g.shadowColor = "rgba(190,225,255,0.55)";
        g.shadowBlur = 8;
        g.fill();
        g.shadowBlur = 0;
      }
      g.fillStyle = "#fff";
      for (let i = flakes.length - 1; i >= 0; i--) {
        const f = flakes[i];
        f.ph += dt * 2;
        f.x += (f.vx + Math.sin(f.ph) * 8) * dt;
        f.y += f.vy * dt;
        if (f.y >= surface(f.x)) {
          land(drift, Math.floor(f.x / COL));
          flakes.splice(i, 1);
          continue;
        }
        g.globalAlpha = f.o * Math.min(1, (f.y + 4) / 14);
        g.beginPath();
        g.arc(f.x, f.y, f.r, 0, 6.2832);
        g.fill();
      }
      g.fillStyle = "rgba(240,248,255,0.95)";
      for (let i = chunks.length - 1; i >= 0; i--) {
        const c = chunks[i];
        c.vy += 520 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        if (c.y > STRIP + 40) {
          chunks.splice(i, 1);
          continue;
        }
        g.globalAlpha = Math.max(0, 1 - (c.y - STRIP) / 40);
        g.beginPath();
        g.arc(c.x, c.y, c.r, 0, 6.2832);
        g.fill();
      }
      g.globalAlpha = 1;
      raf = requestAnimationFrame(frame);
    }
    last = performance.now();
    raf = requestAnimationFrame(frame);

    shake.current = () => {
      // Chunks drop from wherever there is snow, then the bank clears.
      for (let i = 0; i < drift.length; i += 2) {
        const h = drift[i];
        if (h < 1.2) continue;
        for (let k = 0; k < Math.min(3, Math.ceil(h / 4)); k++)
          chunks.push({
            x: i * COL,
            y: STRIP + 1 - h * Math.random(),
            vx: (Math.random() - 0.5) * 60,
            vy: -40 - Math.random() * 60,
            r: 1 + Math.random() * 1.8,
          });
      }
      clear(drift);
      el.animate(
        [
          { transform: "translateX(0)" },
          { transform: "translateX(-5px) rotate(-0.4deg)" },
          { transform: "translateX(5px) rotate(0.4deg)" },
          { transform: "translateX(-3px)" },
          { transform: "translateX(2px)" },
          { transform: "translateX(0)" },
        ],
        { duration: 420, easing: "ease-out" },
      );
    };

    return () => {
      cancelAnimationFrame(raf);
      raf = 0;
      ro.disconnect();
      io.disconnect();
      shake.current = () => {};
    };
  }, [on, inches]);

  return (
    <div ref={box} className={`${s.box} ${className ?? ""}`}>
      {children}
      {on && inches > 0 && (
        <>
          <canvas
            ref={cv}
            className={s.cv}
            aria-hidden
            style={{ height: STRIP + 2 }}
          />
          <button
            type="button"
            className={s.shake}
            aria-label="Shake the snow off the card"
            onClick={() => shake.current()}
          />
        </>
      )}
    </div>
  );
}
