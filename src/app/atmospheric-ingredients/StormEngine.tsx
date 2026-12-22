"use client";

import { useEffect, useRef } from "react";

export type Engine = {
  cape: number;
  srh: number;
  shear: number;
  dew: number;
  score: number;
  color: string;
  spin: string;
};

/**
 * The storm engine (W6): a column of rising air drawn from the hour's own numbers. Fuel (CAPE)
 * sets how much air rises and how fast, wind shear leans the column, helicity makes it turn and
 * moisture thickens the cloud base. The picture is a model of the ingredients, not a storm.
 * Draws only while on screen; with reduced motion it is one still frame.
 */
export function StormEngine({ v, label }: { v: Engine; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const goal = useRef(v);
  const redraw = useRef<() => void>(() => {});
  useEffect(() => {
    goal.current = v;
    redraw.current();
  }, [v]);
  useEffect(() => {
    const cv = ref.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const low = document.documentElement.dataset.tier === "low";
    const STEPS = low ? 26 : 44;
    const rnd = (i: number, k: number) => {
      const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    let W = 0;
    let H = 0;
    const size = () => {
      const k = Math.min(2, devicePixelRatio || 1);
      W = cv.clientWidth;
      H = cv.clientHeight;
      cv.width = W * k;
      cv.height = H * k;
      g.setTransform(k, 0, 0, k, 0, 0);
    };
    size();
    const now = { ...goal.current };
    let turn = 0;
    let flash = 0;
    const draw = (dt: number) => {
      const to = goal.current;
      const ease = still ? 1 : 1 - Math.exp(-dt * 3.2);
      for (const k of ["cape", "srh", "shear", "dew", "score"] as const)
        now[k] += (to[k] - now[k]) * ease;
      const fuel = Math.min(1, Math.sqrt(Math.max(0, now.cape) / 4000));
      const spin = Math.min(1, now.srh / 400);
      const lean = Math.min(1, now.shear / 70);
      const wet = Math.min(1, Math.max(0, (now.dew + 4) / 26));
      g.clearRect(0, 0, W, H);
      const top = H * (0.44 - fuel * 0.3);
      const base = H * 0.86;
      const span = base - top;
      const cx = (h: number) => W * (0.5 + lean * 0.2 * (h * h - 0.3));
      const wide = (h: number) =>
        W *
        (0.1 +
          fuel * 0.05 +
          (1 - h) ** 4 * 0.1 +
          h ** 4 * (0.06 + fuel * 0.16));
      const at = (h: number, a: number, r: number) => {
        const w = wide(h) * r;
        return [
          cx(h) + Math.cos(a) * w,
          base - span * h + Math.sin(a) * w * 0.24,
        ] as const;
      };
      // The ground: rings in perspective, lit by the hour's color, with the inflow sliding over it.
      g.save();
      g.translate(W / 2, base);
      g.scale(1, 0.24);
      const floor = g.createRadialGradient(0, 0, 0, 0, 0, W * 0.5);
      floor.addColorStop(0, to.color);
      floor.addColorStop(1, "transparent");
      g.globalAlpha = 0.24 + fuel * 0.2;
      g.fillStyle = floor;
      g.beginPath();
      g.arc(0, 0, W * 0.5, 0, 7);
      g.fill();
      g.strokeStyle = to.color;
      g.lineWidth = 1;
      for (let i = 1; i < 5; i++) {
        g.globalAlpha = 0.34 - i * 0.065;
        g.beginPath();
        g.arc(0, 0, W * 0.1 * i, 0, 7);
        g.stroke();
      }
      g.lineCap = "round";
      g.lineWidth = 2.4;
      g.strokeStyle = to.spin;
      for (let i = 0; i < 12; i++) {
        // Inflow curls in from the outside and tightens as it nears the column.
        const k = (rnd(i, 1) + turn * (0.09 + lean * 0.12)) % 1;
        const r = W * (0.48 - k * 0.36);
        const a0 = rnd(i, 2) * 6.28 + k * (0.6 + spin * 2.4);
        g.globalAlpha = Math.sin(Math.PI * k) * (0.25 + lean * 0.45);
        g.beginPath();
        g.arc(0, 0, r, a0, a0 + 0.25 + spin * 0.45);
        g.stroke();
      }
      g.restore();
      // The cloud: a dark tower that swells with fuel and spreads into an anvil downwind.
      const puffs = low ? 34 : 64;
      for (let i = 0; i < puffs; i++) {
        const h = 0.34 + (i / puffs) * 0.7;
        const a = rnd(i, 5) * 6.28 + turn * (0.12 + spin * 0.5);
        const out = h > 0.86 ? 1.25 + lean * 0.7 : 0.75;
        const [x0, y] = at(h, a, out * (0.4 + rnd(i, 3) * 0.6));
        const x = x0 + (h > 0.86 ? lean * W * 0.07 : 0);
        const r = wide(h) * (0.5 + rnd(i, 6) * 0.4);
        const lit = 0.35 + h * 0.65 - Math.max(0, Math.sin(a)) * 0.18;
        const c = g.createRadialGradient(
          x - r * 0.25,
          y - r * 0.35,
          r * 0.05,
          x,
          y,
          r,
        );
        const al = (0.1 + wet * 0.2) * (0.35 + fuel * 0.9);
        c.addColorStop(
          0,
          `rgba(${150 * lit + 30},${160 * lit + 32},${200 * lit + 40},${al})`,
        );
        c.addColorStop(
          0.6,
          `rgba(${84 * lit},${92 * lit},${130 * lit},${al * 0.6})`,
        );
        c.addColorStop(1, "rgba(20,24,40,0)");
        g.globalAlpha = 1;
        g.fillStyle = c;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      // The updraft: ribbons of air winding up the column, bright in front and dim behind,
      // each with a pulse running up it at the updraft's speed.
      g.globalCompositeOperation = "lighter";
      const bands = Math.round(6 + fuel * 10);
      const twist = 1.2 + spin * 7;
      for (let i = 0; i < bands; i++) {
        const a0 = (i / bands) * 6.28 + turn * (0.25 + spin * 1.5);
        const r = i % 3 === 2 ? 0.45 : i % 3 === 1 ? 0.72 : 0.96;
        const pulse = (rnd(i, 4) + turn * (0.1 + fuel * 0.42)) % 1.3;
        g.strokeStyle = i % 4 === 1 ? to.spin : to.color;
        let [x0, y0] = at(0, a0, r);
        for (let j = 1; j <= STEPS; j++) {
          const h = j / STEPS;
          const a = a0 + h * twist;
          const [x, y] = at(h, a, r);
          const near = (Math.sin(a) + 1) / 2;
          const hot = Math.exp(-(((h - pulse + 0.15) / 0.12) ** 2));
          const fade = Math.min(1, h * 7) * Math.min(1, (1 - h) * 3.2);
          const shine = fade * (0.1 + near * 0.42 + hot * 0.7);
          for (const [w, k] of [
            [7, 0.16],
            [1.1 + near * 1.3 + hot * 1.4, 1],
          ]) {
            g.globalAlpha = Math.min(1, shine * k);
            g.lineWidth = w;
            g.beginPath();
            g.moveTo(x0, y0);
            g.lineTo(x, y);
            g.stroke();
          }
          x0 = x;
          y0 = y;
        }
      }
      // Lightning inside the cloud once there's real fuel.
      if (!still && fuel > 0.45 && Math.random() < dt * (fuel - 0.3) * 0.9)
        flash = 1;
      if (flash > 0.02) {
        const [x, y] = [cx(0.75), base - span * 0.75];
        const f = g.createRadialGradient(x, y, 0, x, y, W * 0.34);
        f.addColorStop(0, "rgba(220,230,255,0.8)");
        f.addColorStop(1, "transparent");
        g.globalAlpha = flash * 0.7;
        g.fillStyle = f;
        g.fillRect(0, 0, W, H);
        flash *= Math.exp(-dt * 7);
      }
      g.globalCompositeOperation = "source-over";
      g.globalAlpha = 1;
      turn += dt;
    };
    let raf = 0;
    let last = 0;
    let seen = false;
    const loop = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
      last = t;
      draw(dt);
      raf = requestAnimationFrame(loop);
    };
    const sync = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      if (seen && !still && !document.hidden) raf = requestAnimationFrame(loop);
    };
    // Settle the still picture (and the first frame) before anyone sees it.
    for (let i = 0; i < 40; i++) draw(0.05);
    redraw.current = () => {
      if (!raf) for (let i = 0; i < (still ? 1 : 30); i++) draw(0.05);
    };
    const io = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      sync();
    });
    io.observe(cv);
    const ro = new ResizeObserver(() => {
      size();
      draw(0.016);
    });
    ro.observe(cv);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return <canvas ref={ref} role="img" aria-label={label} />;
}
