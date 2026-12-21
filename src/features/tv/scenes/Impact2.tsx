"use client";

import { useEffect, useRef, useState } from "react";
import { CONUS, useMapScene, useScene, useColors } from "../core";
import { tvc } from "@/lib/tv/colors";
import { Hud, alpha, rr, useClipLoop, type HudCtx } from "./video/clip";
import { glass, pop, riseText, smooth, sweep } from "./video/wow";

// WPC's declared WSSI image extent (lib/winter/data.ts).
const B: [number, number, number, number] = [
  -125.811668332, 24.714103649, -64.964629385, 57.560767331,
];
/** WPC's own WSSI colors: they come inside WPC's picture, so the legend must match it. */
const LEVELS = [
  { label: "Limited", color: "#c3e6f5" },
  { label: "Minor", color: "#ffe066" },
  { label: "Moderate", color: "#ff9a3d" },
  { label: "Major", color: "#ff3b30" },
  { label: "Extreme", color: "#c23bff" },
];
const LINE = [
  "Use caution: a few slick spots.",
  "Expect some travel trouble and delays.",
  "Plan ahead: travel will be hard, some closures.",
  "Avoid travel: dangerous, widespread disruption.",
  "Life-threatening: travel impossible, long-lasting.",
];
/** The colors WPC's picture really uses for each level (read from it, 2026-12-21; the top two are
 * WPC's published red and purple), matched to the nearest. */
const REF = [
  [210, 223, 231],
  [250, 245, 163],
  [247, 150, 47],
  [230, 40, 40],
  [160, 40, 170],
];
const clamp = (v: number) => Math.max(0, Math.min(1, v));
export const IMPACT2_LEN = 16;

type Read = {
  share: number[];
  top: number;
  at: [number, number] | null;
};

/** Which WSSI levels the picture holds, how much of the drawn area each covers, and where the worst sits. */
function readImage(img: HTMLImageElement): Read {
  const W = 320;
  const H = 200;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.drawImage(img, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data;
  const ref = REF;
  const n = [0, 0, 0, 0, 0];
  const sx = [0, 0, 0, 0, 0];
  const sy = [0, 0, 0, 0, 0];
  let colored = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      if (d[o + 3] < 60) continue;
      colored++;
      let best = -1;
      let bd = 1e9;
      ref.forEach((r, k) => {
        const dd =
          (d[o] - r[0]) ** 2 + (d[o + 1] - r[1]) ** 2 + (d[o + 2] - r[2]) ** 2;
        if (dd < bd) {
          bd = dd;
          best = k;
        }
      });
      if (best < 0 || bd > 4200) continue;
      n[best]++;
      sx[best] += x;
      sy[best] += y;
    }
  const tot = Math.max(1, colored);
  let top = -1;
  for (let k = 4; k >= 0; k--)
    if (n[k] > 6) {
      top = k;
      break;
    }
  const at: [number, number] | null =
    top >= 0
      ? [
          B[0] + ((sx[top] / n[top] + 0.5) / W) * (B[2] - B[0]),
          B[3] - ((sy[top] / n[top] + 0.5) / H) * (B[3] - B[1]),
        ]
      : null;
  return { share: n.map((v) => v / tot), top, at };
}

/**
 * Storm Impact II (owner W12G, 2026-12-21: a better second design). WPC's Winter Storm Severity
 * Index read on the device: the levels in the picture light up on an impact meter with the share of
 * the impact area each covers, the camera dives in 3D onto the worst of it with a pin and what that
 * level means for travel, then pulls back out. On the clip clock.
 */
export default function Impact2() {
  const ctx = useScene();
  const colors = useColors();
  const gold = tvc(colors, "tv:gold");
  const url = "/api/winter/img?id=wssi-overall";
  const [read, setRead] = useState<Read | "error" | null>(null);
  const cams = useRef<{ wide: object; deep: object | null } | null>(null);
  const tNow = useRef(0);

  useEffect(() => {
    let on = true;
    const img = new Image();
    img.onload = () => {
      if (!on) return;
      try {
        setRead(readImage(img));
      } catch {
        setRead({ share: [0, 0, 0, 0, 0], top: -1, at: null });
      }
    };
    img.onerror = () => on && setRead("error");
    img.src = url;
    return () => {
      on = false;
    };
  }, []);

  useMapScene(
    (kit) => {
      if (!read) return;
      if (read !== "error" && read.top >= 0) {
        kit.src("tvwi2", {
          type: "image",
          url,
          coordinates: [
            [B[0], B[3]],
            [B[2], B[3]],
            [B[2], B[1]],
            [B[0], B[1]],
          ],
        });
        kit.layer({
          id: "tvwi2",
          type: "raster",
          source: "tvwi2",
          paint: { "raster-opacity": 0, "raster-fade-duration": 0 },
        });
      }
      const side = ctx.portrait
        ? { top: 0.18, bottom: 0.42 }
        : { top: 0.16, right: 0.38 };
      const wide = kit.fit(CONUS, side);
      let deep: object | null = null;
      if (read !== "error" && read.at) {
        const [x, y] = read.at;
        const f = kit.fit([x - 4, y - 2.6, x + 4, y + 2.6], side);
        deep = { ...f, pitch: ctx.tier === "low" ? 25 : 52, bearing: -16 };
      }
      cams.current = { wide: { ...wide, pitch: 0, bearing: 0 }, deep };
      kit.shot(cams.current.wide as never);
      ctx.done();
      return () => {
        cams.current = null;
      };
    },
    [read],
  );

  useClipLoop((sec) => {
    const t = Math.min(IMPACT2_LEN, sec);
    tNow.current = t;
    const m = ctx.map as unknown as {
      jumpTo: (o: object) => void;
      getLayer: (id: string) => unknown;
      setPaintProperty: (l: string, k: string, v: number) => void;
    } | null;
    const C = cams.current;
    if (!m || !C) return;
    if (m.getLayer("tvwi2"))
      m.setPaintProperty(
        "tvwi2",
        "raster-opacity",
        0.9 * smooth(clamp((t - 0.6) / 1.4)),
      );
    if (ctx.editing) return;
    type Cm = {
      center: [number, number];
      zoom: number;
      pitch: number;
      bearing: number;
    };
    const W = C.wide as Cm;
    const D = (C.deep ?? C.wide) as Cm;
    if (ctx.calm) return m.jumpTo(W);
    const k =
      smooth(clamp((t - 4.2) / 2.2)) * (1 - smooth(clamp((t - 12.4) / 2)));
    const arc =
      Math.sin(Math.PI * clamp((t - 4.2) / 2.2)) * 0.4 * (t < 7 ? 1 : 0);
    m.jumpTo({
      center: [
        W.center[0] + (D.center[0] - W.center[0]) * k,
        W.center[1] + (D.center[1] - W.center[1]) * k,
      ],
      zoom: W.zoom + (D.zoom - W.zoom) * k - arc,
      pitch: (D.pitch ?? 0) * k,
      bearing: (D.bearing ?? 0) * k + Math.sin(t / 5) * 2 * k,
    });
  }, !!read);

  const draw = (h0: HudCtx) => {
    if (!read) return;
    const h: HudCtx = { ...h0, u: h0.u * (h0.portrait ? 1.4 : 1.1) };
    const { g, w, u } = h;
    const H = h.h;
    const P = h.portrait;
    const t = tNow.current;
    const label = (
      txt: string,
      x: number,
      y: number,
      c: string,
      size = 13,
      align: CanvasTextAlign = "left",
    ) => {
      g.font = `700 ${size * u}px ${h.font.mono}`;
      g.letterSpacing = `${size * 0.18 * u}px`;
      g.textAlign = align;
      g.fillStyle = c;
      g.fillText(txt, x, y);
      g.letterSpacing = "0px";
    };
    const quiet = read === "error" || read.top < 0;
    const cw = P ? w - 48 * u : 500 * u;
    const cx = P ? 24 * u : w - cw - 40 * u;
    const cy = P ? H * 0.6 : 50 * u;
    const e = clamp((t - 0.3) / 0.7);
    const topC = quiet ? gold : LEVELS[read.top].color;
    const ch = quiet ? 230 * u : 420 * u;
    g.save();
    g.globalAlpha = e;
    g.translate((1 - pop(e)) * 40 * u, 0);
    glass(h, cx, cy, cw, ch, { edge: topC, r: 24, a: 0.9, glow: 16 });
    label(
      "WPC WINTER STORM SEVERITY INDEX · NEXT 3 DAYS",
      cx + 26 * u,
      cy + 38 * u,
      gold,
      10.5,
    );
    const head =
      read === "error"
        ? "IMPACT MAP OFFLINE"
        : quiet
          ? "NO WINTER IMPACTS"
          : `UP TO ${LEVELS[read.top].label.toUpperCase()}`;
    riseText(h, head, cx + 26 * u, cy + 96 * u, clamp((t - 0.4) / 0.8), {
      size: 46,
      color: "#ffffff",
      glow: topC,
    });
    g.font = `500 ${18 * u}px ${h.font.body}`;
    g.fillStyle = alpha("#ffffff", 0.86);
    g.textAlign = "left";
    g.fillText(
      read === "error"
        ? "WPC's picture isn't answering right now."
        : quiet
          ? "WPC's impact index shows nothing in the next three days."
          : LINE[read.top],
      cx + 26 * u,
      cy + 132 * u,
      cw - 52 * u,
    );
    if (!quiet) {
      // The impact meter: one row per level, lit if it's on the map, with its share.
      const max = Math.max(...read.share, 0.0001);
      LEVELS.forEach((l, q) => {
        const row = 4 - q;
        const y = cy + 170 * u + row * 46 * u;
        const on = read.share[q] > 0.002;
        const ee = smooth(clamp((t - 1.2 - row * 0.15) / 0.6));
        g.globalAlpha = e * (on ? 1 : 0.35);
        rr(g, cx + 26 * u, y, 14 * u, 34 * u, 5 * u);
        g.fillStyle = l.color;
        g.fill();
        g.font = `${on ? 800 : 600} ${22 * u}px ${h.font.display}`;
        g.fillStyle = "#ffffff";
        g.textAlign = "left";
        g.fillText(l.label.toUpperCase(), cx + 52 * u, y + 25 * u);
        const bx = cx + 200 * u;
        const bw = cw - 300 * u;
        rr(g, bx, y + 11 * u, bw, 12 * u, 6 * u);
        g.fillStyle = alpha("#ffffff", 0.1);
        g.fill();
        if (on) {
          rr(
            g,
            bx,
            y + 11 * u,
            Math.max(6 * u, bw * (read.share[q] / max) * ee),
            12 * u,
            6 * u,
          );
          g.fillStyle = l.color;
          g.shadowColor = l.color;
          g.shadowBlur = 12 * u;
          g.fill();
          g.shadowBlur = 0;
          label(
            `${Math.max(1, Math.round(read.share[q] * 100 * ee))}%`,
            cx + cw - 26 * u,
            y + 24 * u,
            "#ffffff",
            13,
            "right",
          );
        }
      });
      g.globalAlpha = e;
      label(
        "SHARE OF THE IMPACT AREA BY LEVEL",
        cx + 26 * u,
        cy + ch - 18 * u,
        alpha("#ffffff", 0.55),
        10,
      );
    }
    sweep(h, cx, cy, cw, ch, (t - 0.8) / 1.4, { color: topC, a: 0.18, r: 24 });
    g.restore();

    // The pin on the worst of it, once the camera is down.
    const m = ctx.map as unknown as {
      project: (l: [number, number]) => { x: number; y: number };
    } | null;
    if (!quiet && read.at && m) {
      const pe = clamp((t - 6.2) / 0.6) * (1 - clamp((t - 12.2) / 0.6));
      if (pe > 0) {
        const p = m.project(read.at);
        const c = LEVELS[read.top].color;
        g.save();
        g.globalAlpha = pe;
        for (let r = 0; r < 3; r++) {
          const a = (t * 0.7 + r / 3) % 1;
          g.beginPath();
          g.arc(p.x, p.y, (10 + a * 90) * u, 0, Math.PI * 2);
          g.strokeStyle = alpha(c, (1 - a) * 0.9);
          g.lineWidth = 3 * u * (1 - a) + u;
          g.stroke();
        }
        const txt = `WORST: ${LEVELS[read.top].label.toUpperCase()} IMPACTS`;
        g.font = `700 ${13 * u}px ${h.font.mono}`;
        const tw = g.measureText(txt).width * 1.2 + 30 * u;
        g.strokeStyle = "#ffffff";
        g.lineWidth = 2 * u;
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(p.x, p.y - 80 * u);
        g.stroke();
        glass(h, p.x - tw / 2, p.y - 118 * u, tw, 38 * u, {
          edge: c,
          r: 19,
          a: 0.92,
        });
        label(txt, p.x, p.y - 93 * u, "#ffffff", 13, "center");
        g.restore();
      }
    }
  };

  if (!read) return null;
  return <Hud draw={draw} />;
}
