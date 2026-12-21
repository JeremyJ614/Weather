"use client";

import { useEffect, useRef } from "react";
import { BANDS, BUST_STEPS, bustStep } from "@/lib/chase/score";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useMapScene, useScene } from "../core";
import { drawAreas } from "./Spc";
import { Hud, alpha, rr, useClipLoop, type HudCtx } from "./video/clip";
import { glass, pop, riseText, smooth, sweep } from "./video/wow";

type T = {
  place: string;
  lat: number;
  lon: number;
  score: number;
  peak: string;
  mode: { mode: string; flavor: string; hailIn: number; notes: string[] };
  bust: { pct: number; reasons: string[] };
  why: string[];
};
type Out = { day: string | null; quiet: boolean; targets: T[] };
const band = (v: number) =>
  [...BANDS].reverse().find((b) => v >= b.min) ?? BANDS[0];
const hour = (iso: string) =>
  new Date(iso)
    .toLocaleTimeString("en-US", {
      hour: "numeric",
      timeZone: "America/Chicago",
    })
    .toUpperCase();

/** The beats (seconds, before the speed option). */
const OPEN = 2.6;
const TARGET = 6.4;
const VERDICT = 4;
export const chase2Length = (targets: number) =>
  OPEN + Math.max(1, targets) * TARGET + VERDICT;

type Cam = {
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
};
const mixCam = (a: Cam, b: Cam, k: number): Cam => ({
  center: [
    a.center[0] + (b.center[0] - a.center[0]) * k,
    a.center[1] + (b.center[1] - a.center[1]) * k,
  ],
  // Out and back in, so a hop between targets reads as a flight.
  zoom: a.zoom + (b.zoom - a.zoom) * k - Math.sin(Math.PI * k) * 0.9,
  pitch: a.pitch + (b.pitch - a.pitch) * k,
  bearing: a.bearing + (b.bearing - a.bearing) * k,
});

/**
 * Storm Chasing Outlook II (W12E/W12G, owner 2026-12-21: a better second design to pick from).
 * A flyover: the lower 48 with SPC's day 1 risk and both targets glowing, then the camera dives
 * to each target in turn, with a dial for its chase score, the storm mode, the peak hour, the bust
 * meter with the main way it fails, and the forecaster's why, and a verdict card to finish. The
 * camera and every card run on the clip clock, so it records cleanly.
 */
export default function ChaseOutlook2() {
  const ctx = useScene();
  const colors = useColors();
  const sp = Math.max(0.5, Number(ctx.opt.speed ?? 1) || 1);
  const TC = [tvc(colors, "tv:chase:1"), tvc(colors, "tv:chase:2")];
  const panel = tvc(colors, "tv:vid:panel");
  const { data } = useFeed<Out>("/api/tv/chase", 900_000);
  const { data: spc } = useFeed<{ data: object }>(
    "/api/tv/spc?day=1&hazard=cat&intensity=0&prob=0",
    600_000,
  );
  const ts = (data?.targets ?? []).slice(0, 2);
  const BASE = chase2Length(ts.length);
  const cams = useRef<Cam[] | null>(null);
  const tNow = useRef(0);

  useMapScene(
    (kit) => {
      if (!data) return;
      if (spc)
        drawAreas(
          kit,
          "tc2-spc",
          spc.data,
          "low",
          true,
          tvc(colors, "tv:spc:tstm"),
        );
      const us = kit.fit([-124.8, 24.4, -66.9, 49.4], {
        top: 0.16,
        bottom: 0.1,
      });
      const wide: Cam = {
        center: us.center,
        zoom: us.zoom,
        pitch: 0,
        bearing: 0,
      };
      const deep = ctx.tier === "high" ? 52 : 38;
      const el = (
        kit.m as unknown as { getContainer: () => HTMLElement }
      ).getContainer();
      const z = (ctx.portrait ? 6 : 6.4) + (ctx.tier === "low" ? -0.3 : 0);
      // Degrees per pixel at that zoom: sets the target a fifth of the screen right of center
      // (landscape, clear of the cards) or a sixth above it (portrait, cards below).
      const dpp = 360 / (512 * 2 ** z);
      cams.current = [
        wide,
        ...ts.map((t, i) => ({
          center: [
            t.lon - (ctx.portrait ? 0 : el.clientWidth * 0.2 * dpp),
            t.lat - (ctx.portrait ? el.clientHeight * 0.16 * dpp * 0.75 : 0.2),
          ] as [number, number],
          zoom: z,
          pitch: deep,
          bearing: i % 2 ? 14 : -14,
        })),
      ];
      kit.shot(wide);
      ctx.done();
      return () => {
        cams.current = null;
      };
    },
    [data, spc, colors],
  );
  useEffect(() => {
    if (!data) return;
    ctx.title({
      kick: "Storm Chasing Outlook",
      title: ts.length ? "Today's|Chase Targets" : "No Chase|Targets Today",
      sub: ts.length
        ? `${ts.length} target${ts.length > 1 ? "s" : ""}: where to go, what storms to expect and how it could bust`
        : "A quiet day: nothing worth the drive",
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  useClipLoop((sec) => {
    const t = Math.min(BASE, (sec / sp) % (BASE + 1.2));
    tNow.current = t;
    const m = ctx.map as unknown as { jumpTo: (o: object) => void } | null;
    const C = cams.current;
    if (!m || !C || ctx.editing) return;
    if (ctx.calm || C.length < 2) return m.jumpTo(C[0]);
    let cam: Cam = C[0];
    if (t >= OPEN - 0.8) {
      const i = Math.min(
        ts.length - 1,
        Math.max(0, Math.floor((t - OPEN) / TARGET)),
      );
      const lt = t - OPEN - i * TARGET;
      const from = i === 0 ? C[0] : C[i];
      const to = C[i + 1];
      const fly = smooth((lt + 0.8) / 1.8);
      cam = mixCam(from, to, fly);
      // A slow drift while the cards are up.
      cam = {
        ...cam,
        bearing: cam.bearing + lt * 1.2,
        zoom: cam.zoom + 0.04 * lt,
      };
      if (t >= OPEN + ts.length * TARGET) {
        const k = smooth((t - OPEN - ts.length * TARGET) / 1.4);
        cam = mixCam(cam, { ...C[0], zoom: C[0].zoom + 0.2 }, k);
      }
    }
    m.jumpTo(cam);
  }, !!data);

  const draw = (h: HudCtx) => {
    if (!data) return;
    const { g, w, u } = h;
    const t = tNow.current;
    const m = ctx.map as unknown as {
      project: (l: [number, number]) => { x: number; y: number };
    } | null;
    if (!m) return;

    // Target rings on the map, always.
    ts.forEach((tg, i) => {
      const p = m.project([tg.lon, tg.lat]);
      const c = TC[i];
      const beat = (t * 0.8 + i * 0.5) % 1;
      g.save();
      for (let r = 0; r < 2; r++) {
        const a = (beat + r * 0.5) % 1;
        g.beginPath();
        g.arc(p.x, p.y, (14 + a * 60) * u, 0, Math.PI * 2);
        g.strokeStyle = alpha(c, (1 - a) * 0.9);
        g.lineWidth = 3 * u * (1 - a) + u;
        g.stroke();
      }
      g.beginPath();
      g.arc(p.x, p.y, 15 * u, 0, Math.PI * 2);
      g.fillStyle = alpha(panel, 0.92);
      g.fill();
      g.lineWidth = 3 * u;
      g.strokeStyle = c;
      g.shadowColor = c;
      g.shadowBlur = 16 * u;
      g.stroke();
      g.shadowBlur = 0;
      g.font = `800 ${18 * u}px ${h.font.display}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillStyle = c;
      g.fillText(String(i + 1), p.x, p.y + u);
      g.textBaseline = "alphabetic";
      // The place name under the wide view.
      if (t < OPEN + 0.4) {
        g.globalAlpha =
          smooth((t - 0.6 - i * 0.3) / 0.6) *
          (1 - smooth((t - OPEN + 0.2) / 0.6));
        g.font = `800 ${24 * u}px ${h.font.display}`;
        g.fillStyle = "#ffffff";
        g.fillText(tg.place.replace(/^near /, ""), p.x, p.y + 44 * u);
      }
      g.restore();
    });

    if (!ts.length) {
      const k = smooth((t - 0.6) / 0.8);
      const bw = Math.min(w - 64 * u, 760 * u);
      const bx = (w - bw) / 2;
      const by = h.h * 0.42;
      g.save();
      g.globalAlpha = k;
      glass(h, bx, by, bw, 200 * u, { edge: BANDS[0].color, r: 26, a: 0.9 });
      g.textAlign = "center";
      g.font = `800 ${60 * u}px ${h.font.display}`;
      g.fillStyle = "#ffffff";
      g.fillText("STAY HOME TODAY", w / 2, by + 92 * u);
      g.font = `500 ${22 * u}px ${h.font.body}`;
      g.fillStyle = alpha("#ffffff", 0.82);
      g.fillText(
        "Nothing worth the drive. The outlook is rebuilt every morning.",
        w / 2,
        by + 146 * u,
      );
      g.restore();
      return;
    }

    // A target's cards.
    const i = Math.floor((t - OPEN) / TARGET);
    if (i >= 0 && i < ts.length) {
      const tg = ts[i];
      const c = TC[i];
      const lt = t - OPEN - i * TARGET;
      const k =
        smooth((lt - 1) / 0.6) * (1 - smooth((lt - TARGET + 0.5) / 0.5));
      const b = band(tg.score);
      const pw = h.portrait ? w - 64 * u : 620 * u;
      const px = h.portrait ? 32 * u : 48 * u;
      const py0 = h.portrait ? h.h * 0.52 : 262 * u;
      g.save();
      g.globalAlpha = k;
      g.translate((1 - k) * -40 * u, 0);
      // Header: number, place, peak hour.
      glass(h, px, py0, pw, 96 * u, { edge: c, r: 22, a: 0.88, glow: 18 });
      g.textAlign = "left";
      g.font = `700 ${14 * u}px ${h.font.mono}`;
      g.letterSpacing = `${2.4 * u}px`;
      g.fillStyle = c;
      g.fillText(
        `TARGET ${i + 1} OF ${ts.length} · PEAK ${hour(tg.peak)} CT`,
        px + 24 * u,
        py0 + 34 * u,
      );
      g.letterSpacing = "0px";
      g.font = `800 ${40 * u}px ${h.font.display}`;
      g.fillStyle = "#ffffff";
      g.fillText(
        tg.place.replace(/^near /, "Near "),
        px + 24 * u,
        py0 + 78 * u,
      );

      // The score dial and the storm mode.
      const ry = py0 + 112 * u;
      const rh = 200 * u;
      glass(h, px, ry, pw, rh, { edge: b.color, r: 22, a: 0.88 });
      const dx = px + 104 * u;
      const dy = ry + rh / 2 + 10 * u;
      const R = 70 * u;
      const fill = smooth((lt - 1.2) / 1) * (tg.score / 100);
      g.lineCap = "round";
      g.lineWidth = 14 * u;
      g.strokeStyle = alpha("#ffffff", 0.1);
      g.beginPath();
      g.arc(dx, dy, R, Math.PI * 0.75, Math.PI * 2.25);
      g.stroke();
      g.strokeStyle = b.color;
      g.shadowColor = b.color;
      g.shadowBlur = 18 * u;
      g.beginPath();
      g.arc(dx, dy, R, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5 * fill);
      g.stroke();
      g.shadowBlur = 0;
      g.textAlign = "center";
      g.font = `800 ${58 * u}px ${h.font.display}`;
      g.fillStyle = "#ffffff";
      g.fillText(
        String(Math.round(tg.score * smooth((lt - 1.2) / 1))),
        dx,
        dy + 18 * u,
      );
      g.font = `700 ${12 * u}px ${h.font.mono}`;
      g.letterSpacing = `${1.6 * u}px`;
      g.fillStyle = b.color;
      g.fillText(b.label.toUpperCase(), dx, dy + 52 * u);
      g.letterSpacing = "0px";
      g.textAlign = "left";
      const mx = px + 210 * u;
      g.font = `700 ${13 * u}px ${h.font.mono}`;
      g.letterSpacing = `${2 * u}px`;
      g.fillStyle = alpha("#ffffff", 0.7);
      g.fillText("STORM MODE", mx, ry + 44 * u);
      g.letterSpacing = "0px";
      g.font = `800 ${28 * u}px ${h.font.display}`;
      g.fillStyle = "#ffffff";
      wrap(g, tg.mode.mode, mx, ry + 80 * u, pw - 230 * u, 32 * u, 2);
      g.font = `500 ${17 * u}px ${h.font.body}`;
      g.fillStyle = alpha("#ffffff", 0.82);
      wrap(
        g,
        `${tg.mode.flavor !== "n/a" ? `${tg.mode.flavor} supercells` : "Not supercells"}${tg.mode.hailIn > 0 ? ` · hail to ${tg.mode.hailIn}"` : ""}`,
        mx,
        ry + 146 * u,
        pw - 230 * u,
        24 * u,
        2,
      );

      // Bust meter and the main way it fails.
      const by = ry + rh + 16 * u;
      const bh = 150 * u;
      const step = bustStep(tg.bust.pct);
      const bustC = step >= 3 ? "#ff5c6c" : step === 2 ? "#ffb347" : "#47e6c4";
      glass(h, px, by, pw, bh, { edge: bustC, r: 22, a: 0.88 });
      g.font = `700 ${13 * u}px ${h.font.mono}`;
      g.letterSpacing = `${2 * u}px`;
      g.fillStyle = alpha("#ffffff", 0.7);
      g.fillText("BUST ODDS", px + 24 * u, by + 36 * u);
      g.letterSpacing = "0px";
      g.textAlign = "right";
      g.font = `800 ${30 * u}px ${h.font.display}`;
      g.fillStyle = bustC;
      g.fillText(
        `${Math.round(tg.bust.pct * smooth((lt - 1.6) / 0.8))}% · ${BUST_STEPS[step].toUpperCase()}`,
        px + pw - 24 * u,
        by + 40 * u,
      );
      g.textAlign = "left";
      rr(g, px + 24 * u, by + 56 * u, pw - 48 * u, 12 * u, 6 * u);
      g.fillStyle = alpha("#ffffff", 0.1);
      g.fill();
      rr(
        g,
        px + 24 * u,
        by + 56 * u,
        (pw - 48 * u) * (tg.bust.pct / 100) * smooth((lt - 1.6) / 0.8),
        12 * u,
        6 * u,
      );
      const gr = g.createLinearGradient(px, 0, px + pw, 0);
      gr.addColorStop(0, "#47e6c4");
      gr.addColorStop(0.5, "#ffb347");
      gr.addColorStop(1, "#ff5c6c");
      g.fillStyle = gr;
      g.fill();
      g.font = `500 ${17 * u}px ${h.font.body}`;
      g.fillStyle = alpha("#ffffff", 0.86);
      wrap(
        g,
        tg.bust.reasons[0] ?? "No obvious way it fails.",
        px + 24 * u,
        by + 100 * u,
        pw - 48 * u,
        24 * u,
        2,
      );

      // The why, one line at a time (landscape only: portrait has no room).
      if (!h.portrait && tg.why.length) {
        const wy = by + bh + 16 * u;
        const lines = tg.why.slice(0, 2);
        const wh = 40 * u + lines.length * 56 * u;
        glass(h, px, wy, pw, wh, { edge: c, r: 22, a: 0.84 });
        g.font = `700 ${13 * u}px ${h.font.mono}`;
        g.letterSpacing = `${2 * u}px`;
        g.fillStyle = c;
        g.fillText("WHY HERE", px + 24 * u, wy + 32 * u);
        g.letterSpacing = "0px";
        lines.forEach((ln, q) => {
          g.globalAlpha = k * smooth((lt - 2.2 - q * 0.5) / 0.5);
          g.font = `500 ${16 * u}px ${h.font.body}`;
          g.fillStyle = alpha("#ffffff", 0.88);
          wrap(
            g,
            ln,
            px + 24 * u,
            wy + 60 * u + q * 56 * u,
            pw - 48 * u,
            22 * u,
            2,
          );
        });
      }
      g.restore();
    }

    // The verdict.
    const vt = t - OPEN - ts.length * TARGET;
    if (vt > 0) {
      const e = smooth(vt / 0.8);
      const best = ts[0];
      const b = band(best.score);
      const bw = Math.min(w - 48 * u, 880 * u);
      const bh = 300 * u;
      const bx = (w - bw) / 2;
      const by = (h.h - bh) / 2;
      g.save();
      g.fillStyle = `rgba(2,5,12,${0.5 * e})`;
      g.fillRect(0, 0, w, h.h);
      g.globalAlpha = e;
      g.translate(0, (1 - pop(Math.min(1, vt / 0.8))) * 20 * u);
      glass(h, bx, by, bw, bh, { edge: b.color, glow: 36, r: 30, a: 0.9 });
      g.textAlign = "center";
      g.font = `700 ${16 * u}px ${h.font.mono}`;
      g.letterSpacing = `${3 * u}px`;
      g.fillStyle = b.color;
      g.fillText("TODAY'S VERDICT", w / 2, by + 50 * u);
      g.letterSpacing = "0px";
      riseText(
        h,
        b.label.toUpperCase(),
        w / 2,
        by + 140 * u,
        Math.min(1, vt / 1.1),
        {
          size: 92,
          color: "#ffffff",
          align: "center",
          glow: b.color,
        },
      );
      sweep(h, bx, by, bw, bh, (vt - 0.9) / 1.4, {
        color: b.color,
        a: 0.22,
        r: 30,
      });
      g.font = `700 ${26 * u}px ${h.font.display}`;
      g.fillStyle = "#ffffff";
      g.fillText(
        `Best bet: ${best.place.replace(/^near /, "near ")} · score ${Math.round(best.score)} · peak ${hour(best.peak)} CT`,
        w / 2,
        by + 200 * u,
      );
      g.font = `700 ${15 * u}px ${h.font.mono}`;
      g.letterSpacing = `${3 * u}px`;
      g.fillStyle = alpha("#ffffff", 0.85);
      g.fillText(
        "STORM CHASING OUTLOOK · WEATHER.SSWX.SPACE",
        w / 2,
        by + 254 * u,
      );
      g.restore();
    }
  };

  if (!data) return null;
  return <Hud draw={draw} />;
}

function wrap(
  g: CanvasRenderingContext2D,
  txt: string,
  x: number,
  y: number,
  maxW: number,
  lineH: number,
  maxLines = 3,
) {
  const words = txt.split(" ");
  let line = "";
  let yy = y;
  let n = 0;
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (g.measureText(t).width > maxW && line) {
      n++;
      if (n >= maxLines) {
        g.fillText(`${line}…`, x, yy);
        return;
      }
      g.fillText(line, x, yy);
      line = w;
      yy += lineH;
    } else line = t;
  }
  if (line) g.fillText(line, x, yy);
}
