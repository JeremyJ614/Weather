"use client";

import { useEffect, useRef } from "react";
import type { SatRec } from "satellite.js";
import { under } from "@/lib/sky/passes";

/**
 * The live dot globe: the land as dots, the night side dimmed, the space station where it is right
 * now with the track it flew and the one ahead, the circle of ground it can be seen from, and your
 * place. Drawn on a canvas (an orthographic view that turns to follow the station).
 */
type C = (k: string) => string;
const RAD = Math.PI / 180;
const RE = 6371;

let dotsP: Promise<Float32Array> | null = null;
/** Land dots as [lat, lon] pairs in radians (the globes' shared file). */
function landDots() {
  dotsP ??= fetch("/globe/land_dots.json")
    .then((r) => r.json())
    .then((d: { b64: string }) => {
      const b = Uint8Array.from(atob(d.b64), (c) => c.charCodeAt(0));
      const ll = new Int16Array(b.buffer);
      const out = new Float32Array(ll.length);
      for (let i = 0; i < ll.length; i++) out[i] = (ll[i] / 100) * RAD;
      return out;
    });
  return dotsP;
}

export function DotGlobe({
  rec,
  home,
  color,
  follow,
}: {
  rec: SatRec | null;
  home: { lat: number; lon: number } | null;
  color: C;
  /** Keep the station in the middle (otherwise your place is). */
  follow: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const view = useRef({ lat: 30, lon: -95, set: false });
  const latest = useRef({ rec, home, color, follow });
  useEffect(() => {
    latest.current = { rec, home, color, follow };
  });

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    let dots: Float32Array | null = null;
    let raf = 0;
    let last = 0;
    let track: { t: number; lat: number; lon: number }[] = [];
    let trackAt = 0;
    void landDots().then((d) => (dots = d));
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (now - last < (reduce ? 1000 : 33)) return;
      last = now;
      const { rec, home, color, follow } = latest.current;
      const W = cv.clientWidth;
      const H = cv.clientHeight;
      if (!W || !H) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(W * dpr)) {
        cv.width = Math.round(W * dpr);
        cv.height = Math.round(H * dpr);
      }
      const g = cv.getContext("2d")!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const ms = Date.now();
      const sat = rec ? under(rec, ms) : null;
      if (rec && ms - trackAt > 20_000) {
        trackAt = ms;
        track = [];
        for (let m = -45; m <= 95; m += 1) {
          const u = under(rec, ms + m * 60_000);
          if (u) track.push({ t: ms + m * 60_000, lat: u.lat, lon: u.lon });
        }
      }
      // The view eases toward its subject.
      const want =
        follow && sat
          ? { lat: sat.lat * 0.7, lon: sat.lon }
          : home
            ? { lat: home.lat * 0.8, lon: home.lon }
            : { lat: 30, lon: -95 };
      const v = view.current;
      if (!v.set) Object.assign(v, want, { set: true });
      const dl = ((want.lon - v.lon + 540) % 360) - 180;
      v.lon += dl * 0.06;
      v.lat += (want.lat - v.lat) * 0.06;
      const f0 = v.lat * RAD;
      const l0 = v.lon * RAD;
      const sf0 = Math.sin(f0);
      const cf0 = Math.cos(f0);
      const R = Math.min(W, H) * 0.44;
      const cx = W / 2;
      const cy = H / 2;
      const proj = (lat: number, lon: number) => {
        const sf = Math.sin(lat);
        const cf = Math.cos(lat);
        const dlon = lon - l0;
        const cl = Math.cos(dlon);
        const vis = sf0 * sf + cf0 * cf * cl;
        return {
          x: cx + R * cf * Math.sin(dlon),
          y: cy - R * (cf0 * sf - sf0 * cf * cl),
          vis,
        };
      };

      // Atmosphere and the dark sphere.
      const glow = g.createRadialGradient(cx, cy, R * 0.92, cx, cy, R * 1.16);
      glow.addColorStop(0, "rgba(56,189,248,0.35)");
      glow.addColorStop(1, "rgba(56,189,248,0)");
      g.fillStyle = glow;
      g.beginPath();
      g.arc(cx, cy, R * 1.16, 0, Math.PI * 2);
      g.fill();
      const ball = g.createRadialGradient(
        cx - R * 0.35,
        cy - R * 0.35,
        R * 0.1,
        cx,
        cy,
        R,
      );
      ball.addColorStop(0, "#0f1d33");
      ball.addColorStop(1, color("night"));
      g.fillStyle = ball;
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.fill();

      // The sun's direction, for the night side.
      const sub = subsolar(ms);
      const ss = {
        sf: Math.sin(sub.lat * RAD),
        cf: Math.cos(sub.lat * RAD),
        l: sub.lon * RAD,
      };

      if (dots) {
        const land = color("land");
        const r = Math.max(0.8, R / 260);
        for (let i = 0; i < dots.length; i += 2) {
          const p = proj(dots[i], dots[i + 1]);
          if (p.vis <= 0) continue;
          const day =
            ss.sf * Math.sin(dots[i]) +
            ss.cf * Math.cos(dots[i]) * Math.cos(dots[i + 1] - ss.l);
          g.globalAlpha = (0.25 + 0.75 * p.vis) * (day > 0 ? 0.95 : 0.32);
          g.fillStyle = land;
          g.fillRect(p.x - r, p.y - r, r * 2, r * 2);
        }
        g.globalAlpha = 1;
      }

      // The station's track: behind dim, ahead bright, broken where it goes round the back.
      const line = (
        from: number,
        to: number,
        col: string,
        w: number,
        dash: number[],
      ) => {
        g.beginPath();
        let on = false;
        for (const q of track) {
          if (q.t < from || q.t > to) continue;
          const p = proj(q.lat * RAD, q.lon * RAD);
          if (p.vis <= 0) {
            on = false;
            continue;
          }
          if (on) g.lineTo(p.x, p.y);
          else g.moveTo(p.x, p.y);
          on = true;
        }
        g.setLineDash(dash);
        g.strokeStyle = col;
        g.lineWidth = w;
        g.stroke();
        g.setLineDash([]);
      };
      line(ms - 45 * 60_000, ms, color("past"), 1.5, [3, 4]);
      g.save();
      g.shadowColor = color("track");
      g.shadowBlur = 10;
      line(ms, ms + 95 * 60_000, color("track"), 2.2, []);
      g.restore();

      // Where it can be seen from (10 degrees up), around the point beneath it.
      if (sat) {
        const e = 10 * RAD;
        const lam = Math.acos((RE * Math.cos(e)) / (RE + sat.km)) - e;
        const la = sat.lat * RAD;
        const lo = sat.lon * RAD;
        g.beginPath();
        let on = false;
        for (let k = 0; k <= 72; k++) {
          const b = (k / 72) * Math.PI * 2;
          const lat2 = Math.asin(
            Math.sin(la) * Math.cos(lam) +
              Math.cos(la) * Math.sin(lam) * Math.cos(b),
          );
          const lon2 =
            lo +
            Math.atan2(
              Math.sin(b) * Math.sin(lam) * Math.cos(la),
              Math.cos(lam) - Math.sin(la) * Math.sin(lat2),
            );
          const p = proj(lat2, lon2);
          if (p.vis <= 0) {
            on = false;
            continue;
          }
          if (on) g.lineTo(p.x, p.y);
          else g.moveTo(p.x, p.y);
          on = true;
        }
        g.strokeStyle = color("foot");
        g.globalAlpha = 0.8;
        g.lineWidth = 1.5;
        g.setLineDash([5, 5]);
        g.stroke();
        g.setLineDash([]);
        g.globalAlpha = 1;
      }

      // Your place, beating.
      if (home) {
        const p = proj(home.lat * RAD, home.lon * RAD);
        if (p.vis > 0) {
          const b = reduce ? 0.5 : (ms / 1400) % 1;
          g.strokeStyle = color("home");
          g.globalAlpha = 1 - b;
          g.lineWidth = 2;
          g.beginPath();
          g.arc(p.x, p.y, 4 + b * 16, 0, Math.PI * 2);
          g.stroke();
          g.globalAlpha = 1;
          g.fillStyle = color("home");
          g.beginPath();
          g.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
          g.fill();
        }
      }

      // The station itself.
      if (sat) {
        const p = proj(sat.lat * RAD, sat.lon * RAD);
        if (p.vis > 0) {
          const c = color("iss");
          g.save();
          g.shadowColor = c;
          g.shadowBlur = 22;
          g.fillStyle = "#fff";
          g.beginPath();
          g.arc(p.x, p.y, 5.5, 0, Math.PI * 2);
          g.fill();
          g.restore();
          g.strokeStyle = c;
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(p.x - 13, p.y);
          g.lineTo(p.x - 7, p.y);
          g.moveTo(p.x + 7, p.y);
          g.lineTo(p.x + 13, p.y);
          g.stroke();
        }
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <canvas
      ref={ref}
      aria-label="Live globe with the space station's position and track"
      role="img"
      style={{ width: "100%", height: "100%", display: "block" }}
    />
  );
}

/** The point on Earth with the sun straight overhead. */
function subsolar(ms: number) {
  const n = ms / 86_400_000 - 10957.5;
  const L = (280.46 + 0.9856474 * n) * RAD;
  const gA = (357.528 + 0.9856003 * n) * RAD;
  const lam = L + (1.915 * Math.sin(gA) + 0.02 * Math.sin(2 * gA)) * RAD;
  const eps = (23.439 - 0.0000004 * n) * RAD;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
  const gmst = ((280.46061837 + 360.98564736629 * n) % 360) * RAD;
  let lon = (ra - gmst) / RAD;
  lon = ((lon + 540) % 360) - 180;
  return { lat: dec / RAD, lon };
}
