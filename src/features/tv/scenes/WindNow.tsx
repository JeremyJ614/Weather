"use client";

import { useEffect } from "react";
import { projectIn } from "@/lib/map/usAlbers";
import {
  BANDS,
  BOX,
  bandOf,
  meanSpeed,
  sample,
  windiest,
  type Grid,
  type Gust,
} from "@/lib/wind/field";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import {
  Hud,
  alpha,
  ease,
  haloText,
  rr,
  stamp,
  type HudCtx,
} from "./video/clip";
import {
  fitFrame,
  into,
  onFrame,
  plate,
  stage,
  stageBox,
  useLand,
  type Frame,
  type Land,
} from "./video/kit";

/**
 * The Wind Right Now (Jay's Social Corner, list W4): the country's wind as glowing particles, calm
 * blue to roaring magenta, built from what every airport station is reading this hour. The camera
 * visits the three windiest parts of the country, the strongest gusts glow, and the clip ends on
 * the strongest gust and where it blew. One canvas, so it plays the same on a phone and on the
 * render server; every particle's path is worked out once and replayed, so any second is exact.
 */
export const WIND_NOW_CLIP = 16;

type Live = Grid & {
  at: string;
  stations: number;
  gusts: Gust[];
  box: number[];
};

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const seg = (sec: number, a: number, b: number) => clamp((sec - a) / (b - a));
const rnd = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const N = 900;
const STEPS = 46;
/** Steps a particle moves in a second, and how many steps its tail covers. */
const RATE = 9;
const TAIL = 9;
/** Degrees a 1 mph wind moves a particle in one step (a time lapse, not a real hour). */
const DEG = 0.0145 * 1.5;

type Path = { x: Float32Array; y: Float32Array; b: Uint8Array };
const paths = new WeakMap<Live, Path>();

/** Every particle's whole life, once: where it starts on land and where the wind carries it. */
function pathsFor(d: Live, land: Land): Path {
  const hit = paths.get(d);
  if (hit) return hit;
  const x = new Float32Array(N * (STEPS + 1));
  const y = new Float32Array(N * (STEPS + 1));
  const b = new Uint8Array(N * (STEPS + 1));
  const probe = document.createElement("canvas").getContext("2d");
  for (let i = 0; i < N; i++) {
    let lon = 0;
    let lat = 0;
    for (let t = 0; t < 40; t++) {
      lon = BOX[0] + rnd(i * 7 + t * 13 + 1) * (BOX[2] - BOX[0]);
      lat = BOX[1] + rnd(i * 11 + t * 17 + 2) * (BOX[3] - BOX[1]);
      const p = projectIn(0, lon, lat);
      if (probe?.isPointInPath(land.path, p.x, p.y)) break;
    }
    for (let s = 0; s <= STEPS; s++) {
      const [u, v] = sample(d, lon, lat);
      const mph = Math.hypot(u, v);
      const p = projectIn(0, lon, lat);
      const k = i * (STEPS + 1) + s;
      x[k] = p.x;
      y[k] = p.y;
      b[k] = bandOf(mph);
      lon += (u * DEG) / Math.max(0.3, Math.cos((lat * Math.PI) / 180));
      lat += v * DEG;
    }
  }
  const out = { x, y, b };
  paths.set(d, out);
  return out;
}

/** A region's box (west, south, east, north in degrees) as a box in the picture's own units. */
function albersBox(r: readonly number[]): [number, number, number, number] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i <= 8; i++) {
    const lon = r[0] + ((r[2] - r[0]) * i) / 8;
    const lat = r[1] + ((r[3] - r[1]) * i) / 8;
    for (const [a, c] of [
      [lon, r[1]],
      [lon, r[3]],
      [r[0], lat],
      [r[2], lat],
    ]) {
      const p = projectIn(0, a, c);
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
  }
  return [x0, y0, x1, y1];
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export default function WindNow() {
  const ctx = useScene();
  const colors = useColors();
  const { data, failed } = useFeed<Live>("/api/tv/wind", 900_000);
  const { land, failed: noLand } = useLand();
  useDone((!!data && !!land) || failed || noLand);
  useEffect(() => {
    if (!data) return;
    ctx.title({
      kick: "The wind right now",
      title: "The Wind|Right Now",
      sub: `${Math.round(meanSpeed(data, BOX))} mph on average from ${data.stations} stations`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  if (!data || !land)
    return failed || noLand ? (
      <Empty
        title="No wind picture right now"
        text="The airport weather stations did not answer just now. Try again in a few minutes."
      />
    ) : null;

  const ramp = BANDS.map((_, i) => tvc(colors, `tv:flow:${i}`));
  const glowC = tvc(colors, "tv:flow:gust");
  const panel = tvc(colors, "tv:vid:panel");
  const edge = tvc(colors, "tv:vid:edge");
  const regions = windiest(data);
  const top = data.gusts[0] ?? null;

  const draw = (h: HudCtx) => {
    const { g, w: W, h: H, u, sec } = h;
    const tall = h.portrait;
    stage(h, ramp[1]);
    const B = stageBox(h, {
      top: tall ? 0.18 : 0.25,
      bottom: tall ? 0.8 : 0.84,
    });
    const L = land as Land;
    const full = fitFrame(B, L.box);
    const stops = regions.map((r) => fitFrame(B, albersBox(r.box)));
    // The camera: the whole country, then each region in turn, then back out for the end card.
    const hold = [2.2, 5.4, 8.6];
    const out = 10.8;
    const mv = 1;
    let f: Frame = full;
    let at = -1;
    stops.forEach((s, i) => {
      const a = hold[i];
      const k = ease(seg(sec, a - mv, a));
      const prev = i === 0 ? full : stops[i - 1];
      if (sec >= a - mv && sec < a + 2.2) {
        f = {
          x: lerp(prev.x, s.x, k),
          y: lerp(prev.y, s.y, k),
          k: lerp(prev.k, s.k, k),
        };
        if (sec >= a) at = i;
      }
    });
    if (sec >= out) {
      const k = ease(seg(sec, out, out + 1.1));
      const last = stops[stops.length - 1] ?? full;
      f = {
        x: lerp(last.x, full.x, k),
        y: lerp(last.y, full.y, k),
        k: lerp(last.k, full.k, k),
      };
    }
    // The land: dark ground with a fine lit edge.
    g.save();
    g.globalAlpha = into(sec, 0, 0.9);
    g.save();
    g.translate(f.x, f.y);
    g.scale(f.k, f.k);
    g.fillStyle = alpha("#0a1220", 0.96);
    g.fill(L.path);
    g.lineJoin = "round";
    g.lineWidth = (1.3 * u) / f.k;
    g.strokeStyle = alpha("#7aa2ff", 0.32);
    g.stroke(L.path);
    g.restore();
    g.restore();

    // The particles, drawn only over land, in bands so a frame is a handful of strokes.
    const m = g.getTransform();
    g.save();
    g.translate(f.x, f.y);
    g.scale(f.k, f.k);
    g.clip(L.path);
    g.setTransform(m);
    const P = pathsFor(data, L);
    g.globalCompositeOperation = "lighter";
    g.lineCap = "round";
    g.lineJoin = "round";
    const fadeIn = into(sec, 0.3, 1.4);
    const zoom = Math.min(2.6, Math.max(1, f.k / full.k));
    for (let tier = 0; tier < 3; tier++) {
      for (let band = 0; band < BANDS.length; band++) {
        g.beginPath();
        let any = false;
        for (let i = 0; i < N; i++) {
          const head = (sec * RATE + i * 5.37) % STEPS;
          const base = i * (STEPS + 1);
          const s1 = Math.floor(head);
          const sFrom = Math.max(0, s1 - Math.floor((TAIL * (tier + 1)) / 3));
          const sTo = s1 - Math.floor((TAIL * tier) / 3);
          if (sTo <= sFrom) continue;
          if (P.b[base + sFrom] !== band) continue;
          g.moveTo(
            f.x + P.x[base + sFrom] * f.k,
            f.y + P.y[base + sFrom] * f.k,
          );
          for (let s = sFrom + 1; s <= sTo; s++)
            g.lineTo(f.x + P.x[base + s] * f.k, f.y + P.y[base + s] * f.k);
          any = true;
        }
        if (!any) continue;
        g.strokeStyle = alpha(ramp[band], [0.2, 0.42, 0.85][2 - tier] * fadeIn);
        g.lineWidth =
          (tier === 2 ? 1.5 : 2.4) * u * (0.7 + band * 0.12) * Math.sqrt(zoom);
        g.stroke();
      }
    }
    g.restore();
    g.globalCompositeOperation = "source-over";

    // The strongest gusts glow and breathe: a warm core with a ring that widens and fades.
    g.save();
    g.globalCompositeOperation = "lighter";
    data.gusts.forEach((s, i) => {
      const [x, y] = onFrame(f, s.lon, s.lat);
      const k = into(sec, 1.5 + i * 0.25, 0.8);
      if (k <= 0) return;
      const size = (14 + 10 * (s.mph / Math.max(1, top?.mph ?? s.mph))) * u;
      const gr = g.createRadialGradient(x, y, 0, x, y, size * 2.2);
      gr.addColorStop(0, alpha(glowC, 0.8 * k));
      gr.addColorStop(0.35, alpha(glowC, 0.28 * k));
      gr.addColorStop(1, alpha(glowC, 0));
      g.fillStyle = gr;
      g.fillRect(x - size * 2.2, y - size * 2.2, size * 4.4, size * 4.4);
      const ring = (sec * 0.6 + i * 0.27) % 1;
      g.strokeStyle = alpha(glowC, 0.6 * (1 - ring) * k);
      g.lineWidth = 2 * u;
      g.beginPath();
      g.arc(x, y, size * (0.6 + ring * 2.2), 0, Math.PI * 2);
      g.stroke();
    });
    g.restore();

    // The region chip, while the camera sits on a region.
    if (at >= 0 && sec < out) {
      const r = regions[at];
      const k =
        ease(seg(sec, hold[at], hold[at] + 0.6)) *
        (1 - ease(seg(sec, hold[at] + 1.6, hold[at] + 2.15)));
      if (k > 0) {
        g.save();
        g.globalAlpha = k;
        const cw = Math.min(W - 80 * u, 560 * u);
        const cx = W / 2 - cw / 2;
        const cy = H - (tall ? 150 : 118) * u - 106 * u;
        plate(h, cx, cy, cw, 84 * u, { panel, edge, a: 0.92, r: 14 * u });
        g.textAlign = "center";
        g.fillStyle = "#ffffff";
        g.font = `800 ${36 * u}px ${h.font.display}`;
        g.fillText(r.name.toUpperCase(), W / 2, cy + 40 * u);
        g.font = `700 ${19 * u}px ${h.font.mono}`;
        g.letterSpacing = `${3 * u}px`;
        g.fillStyle = edge;
        g.fillText(`${Math.round(r.mph)} MPH ON AVERAGE`, W / 2, cy + 69 * u);
        g.letterSpacing = "0px";
        g.restore();
      }
    }

    // The end card: the strongest gust and where it blew.
    if (top) {
      const k = ease(seg(sec, 12.6, 13.6));
      if (k > 0) {
        g.save();
        g.globalAlpha = k;
        const cw = Math.min(W - 80 * u, 620 * u);
        const ch = 196 * u;
        const cx = W / 2 - cw / 2;
        const cy = H - (tall ? 150 : 118) * u - ch - 16 * u + (1 - k) * 30 * u;
        plate(h, cx, cy, cw, ch, {
          panel,
          edge,
          a: 0.94,
          r: 18 * u,
          glow: true,
        });
        g.textAlign = "center";
        g.font = `700 ${19 * u}px ${h.font.mono}`;
        g.letterSpacing = `${4 * u}px`;
        g.fillStyle = edge;
        g.fillText("STRONGEST GUST RIGHT NOW", W / 2, cy + 38 * u);
        g.letterSpacing = "0px";
        const shown = Math.round(top.mph * ease(seg(sec, 12.7, 14)));
        haloText(h, `${shown} MPH`, W / 2, cy + 124 * u, {
          size: 92,
          color: "#ffffff",
          align: "center",
        });
        g.font = `600 ${26 * u}px ${h.font.body}`;
        g.fillStyle = alpha("#ffffff", 0.9);
        g.fillText(`${top.name}, ${top.st}`, W / 2, cy + 172 * u);
        g.restore();
      }
    }

    // The legend: calm to roaring, and when the stations reported.
    const ly = H - (tall ? 150 : 118) * u;
    const lw = Math.min(W - 120 * u, 760 * u);
    const lx = W / 2 - lw / 2;
    g.save();
    g.globalAlpha = into(sec, 0.6, 1);
    const sw = lw / BANDS.length;
    BANDS.forEach((b, i) => {
      g.fillStyle = ramp[i];
      rr(g, lx + i * sw + 2 * u, ly, sw - 4 * u, 12 * u, 6 * u);
      g.fill();
      g.fillStyle = alpha("#ffffff", 0.85);
      g.textAlign = "center";
      g.font = `700 ${17 * u}px ${h.font.mono}`;
      g.fillText(
        i === BANDS.length - 1 ? `${b}+` : `${b}`,
        lx + i * sw + sw / 2,
        ly + 38 * u,
      );
    });
    g.textAlign = "left";
    g.fillStyle = alpha("#ffffff", 0.6);
    g.font = `600 ${16 * u}px ${h.font.mono}`;
    const t = stamp(Date.parse(data.at), "America/Chicago");
    g.fillText(
      `WIND MPH · AIRPORT STATIONS · ${t.day} ${t.time} ${t.zone}`,
      lx,
      ly + 72 * u,
    );
    g.restore();
  };
  return <Hud draw={draw} />;
}
