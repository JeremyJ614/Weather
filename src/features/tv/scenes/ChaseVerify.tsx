"use client";

import { useEffect, useMemo, useRef } from "react";
import { BANDS, BUST_STEPS, CAT_NAMES, bustStep } from "@/lib/chase/score";
import { letterColor } from "@/lib/chase/grading";
import {
  NEAR_MI,
  asSpeed,
  beats,
  legAt,
  placesOf,
  type Beats,
  type VKind,
  type VerifyDay,
} from "@/lib/chase/verify";
import { SPC_PALETTES } from "@/lib/colors/spc";
import { pick } from "@/lib/colors/pick";
import { milesBetween } from "@/lib/warnings/reports";
import { tvc } from "@/lib/tv/colors";
import { CONUS, useColors, useFeed, useMapScene, useScene } from "../core";
import {
  Hud,
  alpha,
  ease,
  lift,
  rr,
  useClipLoop,
  type HudCtx,
} from "./video/clip";
import { into, span } from "./video/kit";

/**
 * "How close was it?" (Jay's Social Corner, owner's request N1): a past day's Storm Chasing
 * Outlook targets laid on the real map one by one (place, score, storm mode, bust odds, why),
 * then what really happened that SPC day: storm reports falling in the order they came in,
 * warnings drawing on, NWS damage survey tracks, and a verdict that counts the reports within
 * 50 miles of each target beside the outlook's own grade. Everything is drawn on the clip's
 * canvas over the map, so the owner's view (tilted, any basemap) is exactly what the file shows;
 * "Glide to each target" moves the camera from that view and back to it.
 */

type Cam = {
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
};
type Pt = { x: number; y: number };
type MapLike = {
  project: (l: [number, number]) => Pt;
  jumpTo: (o: object) => void;
  getCenter: () => { lng: number; lat: number };
  getZoom: () => number;
  getPitch: () => number;
  getBearing: () => number;
};

const TZ = "America/Chicago";
const HOLD = 1.6;
const KIND_KEY: Record<VKind, string> = {
  t: "tv:cv:tor",
  w: "tv:cv:wind",
  h: "tv:cv:hail",
};
const WARN_KEY = { TO: "tv:cv:wTO", SV: "tv:cv:wSV", FF: "tv:cv:wFF" } as const;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const shortPlace = (p: string) => p.replace(/^near /i, "");
const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: TZ,
  });
const longDate = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
const shortDate = (day: string) =>
  new Date(`${day}T12:00:00Z`)
    .toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    })
    .toUpperCase();
const band = (v: number) =>
  [...BANDS].reverse().find((b) => v >= b.min) ?? BANDS[0];
/** SPC's level (1 to 5) and name for the chase engine's category index (2 Marginal ... 6 High). */
const spcLevel = (cat: number) =>
  cat >= 2
    ? `LEVEL ${cat - 1} ${CAT_NAMES[cat].toUpperCase()}`
    : cat === 1
      ? "THUNDER ONLY"
      : "NO SEVERE RISK";

/** A 50 mile circle around a point, as [lon, lat]. */
function circle(lat: number, lon: number, mi: number, n = 72) {
  const out: [number, number][] = [];
  const dLat = mi / 69.05;
  const dLon = mi / (69.17 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push([lon + dLon * Math.sin(a), lat + dLat * Math.cos(a)]);
  }
  return out;
}

/** Words cut into lines that fit `max` pixels, at most `lines` of them. */
function wrap(
  g: CanvasRenderingContext2D,
  text: string,
  max: number,
  lines = 2,
) {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (g.measureText(next).width <= max || !cur) cur = next;
    else {
      out.push(cur);
      cur = w;
      if (out.length === lines) break;
    }
  }
  if (out.length < lines && cur) out.push(cur);
  if (out.length === lines && words.join(" ") !== out.join(" ")) {
    let last = out[lines - 1];
    while (last && g.measureText(`${last}…`).width > max)
      last = last.slice(0, -1);
    out[lines - 1] = `${last.trimEnd()}…`;
  }
  return out;
}

/** Where the cards and the ledger sit for the picture's shape. */
function layout(h: HudCtx) {
  const { w, h: H, u, portrait } = h;
  const square = !portrait && w / H < 1.3;
  const m = (portrait ? 34 : 44) * u;
  const cardW = portrait || square ? w - 2 * m : Math.min(720 * u, w * 0.4);
  const ledgerW = (portrait ? 360 : 380) * u;
  return {
    m,
    cardX: m,
    cardW,
    bottom: H - (portrait ? 0.045 * H : m),
    ledgerX: w - ledgerW - m,
    ledgerY: portrait ? H * 0.2 : square ? H * 0.2 : 40 * u,
    ledgerW,
    wide: cardW >= 640 * u,
  };
}

/** A glass panel: dark, a soft sheen at the top, a lit rim and a deep shadow. */
function glass(
  h: HudCtx,
  x: number,
  y: number,
  w: number,
  ht: number,
  o: { panel: string; edge: string; r?: number },
) {
  const { g, u } = h;
  const r = (o.r ?? 24) * u;
  g.save();
  g.shadowColor = "rgba(0,0,0,0.55)";
  g.shadowBlur = 34 * u;
  g.shadowOffsetY = 10 * u;
  rr(g, x, y, w, ht, r);
  g.fillStyle = alpha(o.panel, 0.84);
  g.fill();
  g.shadowColor = "transparent";
  const sheen = g.createLinearGradient(0, y, 0, y + ht * 0.6);
  sheen.addColorStop(0, "rgba(255,255,255,0.09)");
  sheen.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = sheen;
  g.fill();
  g.lineWidth = 1.6 * u;
  const rim = g.createLinearGradient(x, y, x + w, y + ht);
  rim.addColorStop(0, alpha(o.edge, 0.95));
  rim.addColorStop(0.5, alpha(o.edge, 0.25));
  rim.addColorStop(1, alpha(o.edge, 0.7));
  g.strokeStyle = rim;
  g.stroke();
  g.restore();
}

function text(
  h: HudCtx,
  s: string,
  x: number,
  y: number,
  o: {
    size: number;
    color: string;
    face?: "display" | "mono" | "body";
    weight?: number;
    align?: CanvasTextAlign;
    track?: number;
    glow?: string;
  },
) {
  const { g, u } = h;
  g.save();
  g.textAlign = o.align ?? "left";
  g.textBaseline = "alphabetic";
  const face = o.face ?? "display";
  g.font = `${o.weight ?? (face === "body" ? 500 : 800)} ${o.size * u}px ${h.font[face]}`;
  if (o.track) g.letterSpacing = `${o.track * u}px`;
  if (o.glow) {
    g.shadowColor = o.glow;
    g.shadowBlur = 18 * u;
  }
  g.fillStyle = o.color;
  g.fillText(s, x, y);
  g.restore();
}

/** A report's mark: a falling triangle for a tornado, a diamond for wind, a dot for hail. */
function mark(
  g: CanvasRenderingContext2D,
  k: VKind,
  x: number,
  y: number,
  r: number,
) {
  g.beginPath();
  if (k === "t") {
    g.moveTo(x - r * 1.15, y - r * 0.8);
    g.lineTo(x + r * 1.15, y - r * 0.8);
    g.lineTo(x, y + r * 1.2);
    g.closePath();
  } else if (k === "w") {
    g.moveTo(x, y - r * 1.2);
    g.lineTo(x + r * 1.2, y);
    g.lineTo(x, y + r * 1.2);
    g.lineTo(x - r * 1.2, y);
    g.closePath();
  } else g.arc(x, y, r, 0, Math.PI * 2);
}

export default function ChaseVerify() {
  const ctx = useScene();
  const colors = useColors();
  const asked = String(ctx.opt.day ?? "auto");
  const day = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : "auto";
  const speed = asSpeed(ctx.opt.speed);
  const glide = ctx.opt.cam === "glide";
  const { data: raw, failed } = useFeed<VerifyDay | { error: string }>(
    `/api/tv/chase?day=${day}&v=2`,
    3_600_000,
  );
  const data = raw && "targets" in raw ? raw : null;
  // The morning picks and the move to the final targets, when the outlook retargeted.
  const early =
    ctx.opt.re !== "off" && data?.earlier?.length ? data.earlier : null;
  const B: Beats = useMemo(
    () => beats(data?.targets.length ?? 0, speed, !!early),
    [data, speed, early],
  );

  // Each report's moment in the clip (its real time, spread over the reports beat) and which
  // target it landed near; each warning's moment in the warnings beat.
  const prep = useMemo(() => {
    if (!data) return null;
    const rs = data.reports;
    const t0 = rs[0]?.t ?? 0;
    const t1 = rs[rs.length - 1]?.t ?? t0;
    const spanMs = Math.max(1, t1 - t0);
    const reports = rs.map((r) => {
      let near = -1;
      let best = Infinity;
      data.targets.forEach((t, i) => {
        // Where it stood when this came in: a storm from before a move was the old spot's.
        const path = data.paths?.[i];
        const s = path?.length ? legAt(path, r.t) : t;
        const d = s ? milesBetween(s.lat, s.lon, r.la, r.lo) : Infinity;
        if (d <= NEAR_MI && d < best) {
          best = d;
          near = i;
        }
      });
      return {
        ...r,
        at: B.reports.at + B.reports.len * 0.82 * ((r.t - t0) / spanMs),
        near,
      };
    });
    const nw = Math.max(1, data.warnings.length);
    const warnings = data.warnings.map((w, i) => ({
      ...w,
      at: B.warnings.at + B.warnings.len * 0.7 * (i / nw),
    }));
    const nt = Math.max(1, data.tracks.length);
    const tracks = data.tracks.map((tr, i) => ({
      ...tr,
      at: B.surveys.at + B.surveys.len * 0.45 * (i / nt),
    }));
    const rings = data.targets.map((t) => circle(t.lat, t.lon, NEAR_MI));
    return { reports, warnings, tracks, rings, t0, t1 };
  }, [data, B]);

  // The camera: framed once per day on the targets (or the country), then left where the owner
  // puts it. "Glide" moves from that view to each target and back, every frame from `home`.
  const framed = useRef("");
  useMapScene(
    (kit) => {
      if (!data) return;
      const m = kit.m as unknown as MapLike;
      if (framed.current !== data.day) {
        framed.current = data.day;
        const ts = [...data.targets, ...(early ?? [])];
        const b: [number, number, number, number] = ts.length
          ? [
              Math.min(...ts.map((t) => t.lon)) - 2.6,
              Math.min(...ts.map((t) => t.lat)) - 1.9,
              Math.max(...ts.map((t) => t.lon)) + 2.6,
              Math.max(...ts.map((t) => t.lat)) + 1.9,
            ]
          : CONUS;
        const cam = kit.fit(
          b,
          ctx.portrait
            ? { top: 0.3, bottom: 0.36, left: 0.05, right: 0.05 }
            : { top: 0.16, bottom: 0.1, left: 0.42, right: 0.05 },
        );
        kit.shot({
          ...cam,
          pitch: ctx.tier === "low" ? 20 : 38,
          bearing: -6,
        });
      }
      if (glide) {
        const c = m.getCenter();
        window.__sswxHome = {
          center: [c.lng, c.lat],
          zoom: m.getZoom(),
          pitch: m.getPitch(),
          bearing: m.getBearing(),
        };
      }
      ctx.done();
      return () => {
        if (glide) delete window.__sswxHome;
      };
    },
    [data, glide, early],
  );
  useEffect(() => {
    if (failed || (raw && !data)) ctx.done();
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failed, raw, data]);
  useEffect(() => {
    ctx.title({
      kick: "Storm Chasing Outlook",
      title: "How Close|Was It?",
      sub: data
        ? `${longDate(data.day)} · the outlook's targets beside what really happened`
        : "The outlook's targets beside what really happened",
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // Glide: the camera follows the timeline, from the owner's view to each target and back.
  const lastCam = useRef("");
  useClipLoop((sec) => {
    const home = window.__sswxHome;
    const m = ctx.map as unknown as MapLike | null;
    if (!home || !m || !data?.targets.length) return;
    const t = sec % (B.total + HOLD);
    const ts = data.targets;
    const at = (i: number): Cam =>
      i < 0
        ? home
        : {
            center: [ts[i].lon, ts[i].lat],
            zoom: home.zoom + 0.55,
            pitch: home.pitch,
            bearing: home.bearing,
          };
    let from = home;
    let to = home;
    let k = 1;
    const i = B.targets.findIndex((b) => t >= b.at && t < b.at + b.len);
    if (i >= 0) {
      from = at(i - 1);
      to = at(i);
      k = ease(span(t, B.targets[i].at, B.targets[i].len * 0.5));
    } else if (t >= B.lit.at && t < B.reports.at + 0.8) {
      from = at(ts.length - 1);
      k = ease(span(t, B.lit.at, B.lit.len + 0.8));
    }
    const far = milesBetween(
      from.center[1],
      from.center[0],
      to.center[1],
      to.center[0],
    );
    const dip = Math.min(1.1, far / 700) * Math.sin(Math.PI * k);
    const cam = {
      center: [
        lerp(from.center[0], to.center[0], k),
        lerp(from.center[1], to.center[1], k),
      ],
      zoom: lerp(from.zoom, to.zoom, k) - dip,
      pitch: lerp(from.pitch, to.pitch, k),
      bearing: lerp(from.bearing, to.bearing, k),
    };
    const key = `${cam.center[0].toFixed(4)},${cam.center[1].toFixed(4)},${cam.zoom.toFixed(3)},${cam.pitch.toFixed(1)},${cam.bearing.toFixed(1)}`;
    if (key === lastCam.current) return;
    lastCam.current = key;
    m.jumpTo(cam);
  }, glide && !!data?.targets.length);

  const draw = (h: HudCtx) => {
    const m = ctx.map as unknown as MapLike | null;
    if (!m) return;
    const { g, w, h: H, u } = h;
    const L = layout(h);
    const panel = tvc(colors, "tv:vid:panel");
    const edge = tvc(colors, "tv:vid:edge");
    const ink = h.ink;
    if (!data || !prep) {
      if (failed || raw) {
        const msg =
          raw && "error" in raw ? raw.error : "The outlook isn't answering.";
        glass(h, L.cardX, L.bottom - 120 * u, L.cardW, 120 * u, {
          panel,
          edge,
        });
        text(h, msg, L.cardX + 28 * u, L.bottom - 52 * u, {
          size: 30,
          color: ink,
        });
      }
      return;
    }
    const t = h.sec % (B.total + HOLD);
    const TC = [tvc(colors, "tv:cv:t1"), tvc(colors, "tv:cv:t2")];
    const tc = (i: number) => TC[Math.max(0, i) % TC.length];
    const kc = (k: VKind) => tvc(colors, KIND_KEY[k]);
    const wc = (k: keyof typeof WARN_KEY) => lift(tvc(colors, WARN_KEY[k]));
    const hit = tvc(colors, "tv:cv:hit");
    const miss = tvc(colors, "tv:cv:miss");
    const P = (lon: number, lat: number) => m.project([lon, lat]);
    const onScreen = (p: Pt) =>
      p.x > -w && p.x < 2 * w && p.y > -H && p.y < 2 * H;
    const ts = data.targets;
    const quiet = data.quiet || ts.length === 0;
    const inVerdict = t >= B.verdict.at;

    // A soft vignette, deeper while a card speaks over the whole picture.
    const deep =
      0.22 +
      0.28 * (1 - span(t, B.title.at + B.title.len - 0.6, 0.6)) +
      0.22 * span(t, B.verdict.at, 0.6);
    const v = g.createRadialGradient(
      w / 2,
      H * 0.45,
      Math.min(w, H) * 0.25,
      w / 2,
      H * 0.5,
      Math.max(w, H) * 0.8,
    );
    v.addColorStop(0, "rgba(2,4,10,0)");
    v.addColorStop(1, `rgba(2,4,10,${deep.toFixed(3)})`);
    g.fillStyle = v;
    g.fillRect(0, 0, w, H);
    // A band of light that crosses the map while the title card speaks.
    const sweep = span(t, 0.2, B.title.len + 0.4);
    if (sweep > 0 && sweep < 1) {
      const x = lerp(-0.4 * w, 1.4 * w, ease(sweep));
      const sg = g.createLinearGradient(x - w * 0.25, 0, x + w * 0.25, H * 0.4);
      sg.addColorStop(0, "rgba(255,255,255,0)");
      sg.addColorStop(0.5, alpha(edge, 0.1 * Math.sin(Math.PI * sweep)));
      sg.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = sg;
      g.fillRect(0, 0, w, H);
    }

    // Warnings: each outline draws on in the order they were issued, then rests as a tint.
    if (t >= B.warnings.at)
      for (const wn of [
        ...prep.warnings.filter((x) => x.k !== "TO"),
        ...prep.warnings.filter((x) => x.k === "TO"),
      ]) {
        const age = t - wn.at;
        if (age < 0) continue;
        const pts = wn.ring.map(([x, y]) => P(x, y));
        if (!pts.some(onScreen)) continue;
        const c = wc(wn.k);
        const k = clamp01(age / 0.55);
        g.save();
        g.beginPath();
        pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
        g.closePath();
        g.fillStyle = alpha(
          c,
          (wn.k === "TO" ? 0.24 : wn.k === "FF" ? 0.12 : 0.07) * k,
        );
        g.fill();
        let len = 0;
        for (let i = 1; i < pts.length; i++)
          len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
        g.setLineDash([len * k, len]);
        g.lineJoin = "round";
        g.lineWidth = (wn.k === "TO" ? 2.6 : 1.8) * u;
        g.strokeStyle = alpha(c, wn.k === "SV" ? 0.8 : 0.95);
        if (age < 0.9) {
          g.shadowColor = c;
          g.shadowBlur = 14 * u * (1 - age / 0.9);
        }
        g.stroke();
        g.restore();
      }

    // Damage surveys: each track drawn along its path, glowing, its rating at the end.
    if (t >= B.surveys.at) {
      const sc = tvc(colors, "tv:cv:survey");
      for (const tr of prep.tracks) {
        const age = t - tr.at;
        if (age < 0 || tr.pts.length < 2) continue;
        const k = ease(clamp01(age / 0.9));
        const pts = tr.pts.map(([x, y]) => P(x, y));
        if (!pts.some(onScreen)) continue;
        const n = Math.max(2, Math.ceil(pts.length * k));
        g.save();
        g.lineCap = "round";
        g.lineJoin = "round";
        for (const [lw, a, blur] of [
          [9, 0.25, 18],
          [3.4, 1, 0],
        ] as const) {
          g.beginPath();
          pts
            .slice(0, n)
            .forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
          g.lineWidth = lw * u;
          g.strokeStyle = alpha(sc, a);
          g.shadowColor = blur ? sc : "transparent";
          g.shadowBlur = blur * u;
          g.stroke();
        }
        g.restore();
        if (k > 0.95 && tr.ef !== "EFU") {
          const e = pts[pts.length - 1];
          g.save();
          g.font = `800 ${17 * u}px ${h.font.display}`;
          const tw = g.measureText(tr.ef).width + 16 * u;
          rr(g, e.x + 8 * u, e.y - 26 * u, tw, 24 * u, 12 * u);
          g.fillStyle = alpha(panel, 0.9);
          g.fill();
          g.strokeStyle = sc;
          g.lineWidth = 1.4 * u;
          g.stroke();
          g.fillStyle = sc;
          g.textBaseline = "middle";
          g.fillText(tr.ef, e.x + 16 * u, e.y - 13.5 * u);
          g.restore();
        }
      }
    }

    // The 50 mile rings, drawn on as each target lands and kept.
    ts.forEach((tg, i) => {
      const b = B.targets[i];
      if (!b || t < b.at) return;
      const c = tc(i);
      const k = ease(clamp01((t - b.at - 0.15) / 0.9));
      const ring = prep.rings[i].map(([x, y]) => P(x, y));
      if (!ring.some(onScreen)) return;
      const n = Math.max(2, Math.ceil(ring.length * k));
      const lit = inVerdict ? 0.35 + 0.3 * Math.sin((t - B.verdict.at) * 3) : 0;
      g.save();
      g.beginPath();
      ring.forEach((p, j) => (j ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.closePath();
      g.fillStyle = alpha(c, (0.07 + Math.max(0, lit) * 0.12) * k);
      g.fill();
      g.beginPath();
      ring
        .slice(0, n)
        .forEach((p, j) => (j ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.setLineDash([10 * u, 7 * u]);
      g.lineDashOffset = -t * 18 * u;
      g.lineWidth = 2.2 * u;
      g.strokeStyle = alpha(c, 0.92);
      g.shadowColor = c;
      g.shadowBlur = 12 * u;
      g.stroke();
      g.restore();
      if (k > 0.9) {
        const top = ring[0];
        text(h, `${NEAR_MI} MI`, top.x, top.y - 8 * u, {
          size: 13,
          face: "mono",
          weight: 700,
          color: alpha(c, 0.95 * Math.min(1, (k - 0.9) * 10)),
          align: "center",
          track: 2,
        });
      }
    });

    // Storm reports, falling in the order they came in.
    if (t >= B.reports.at)
      for (const r of prep.reports) {
        const age = t - r.at;
        if (age < 0) continue;
        const p = P(r.lo, r.la);
        if (!onScreen(p)) continue;
        const c = kc(r.k);
        const fall = ease(clamp01(age / 0.42));
        const y = p.y - (1 - fall) * 70 * u;
        const big = r.near >= 0 ? 1.35 : 1;
        const rad = (r.k === "t" ? 7.5 : 6) * u * big;
        g.save();
        g.globalAlpha = Math.min(1, age / 0.18);
        if (age > 0.42 && age < 1.3) {
          const q = (age - 0.42) / 0.88;
          g.beginPath();
          g.arc(p.x, p.y, rad + q * 30 * u, 0, Math.PI * 2);
          g.lineWidth = 2 * u * (1 - q) + 0.5 * u;
          g.strokeStyle = alpha(r.near >= 0 ? tc(r.near) : c, 1 - q);
          g.stroke();
        }
        if (r.near >= 0) {
          g.beginPath();
          g.arc(p.x, y, rad + 5 * u, 0, Math.PI * 2);
          g.strokeStyle = alpha(tc(r.near), 0.85);
          g.lineWidth = 1.6 * u;
          g.stroke();
        }
        const hot = Math.max(0, 1 - age / 0.8);
        g.shadowColor = c;
        g.shadowBlur = (4 + 14 * hot) * u;
        mark(g, r.k, p.x, y, rad);
        g.fillStyle = c;
        g.fill();
        g.shadowBlur = 0;
        g.lineWidth = 1.2 * u;
        g.strokeStyle = "rgba(4,6,12,0.85)";
        g.stroke();
        g.restore();
      }

    // The morning picks (when the outlook retargeted): they land, then each one sweeps to its
    // final target along a glowing arc with a comet head, and stays behind as a faded ghost.
    if (early && t >= B.morning.at) {
      const moveK = ease(
        clamp01((t - B.retarget.at - 0.3) / (B.retarget.len * 0.7)),
      );
      early.forEach((eg, i) => {
        const c = tc(eg.to);
        const p = P(eg.lon, eg.lat);
        const age = t - B.morning.at - i * 0.35;
        if (age < 0) return;
        const pin = ease(clamp01(age / 0.5));
        const ghost = t >= B.retarget.at ? 1 - 0.6 * moveK : 1;
        if (onScreen(p)) {
          g.save();
          g.globalAlpha = pin * ghost;
          if (age < 1.2)
            for (let j = 0; j < 2; j++) {
              const q = ((age + j * 0.5) % 1) / 1;
              g.beginPath();
              g.arc(p.x, p.y, (12 + q * 54) * u, 0, Math.PI * 2);
              g.lineWidth = 2 * u * (1 - q) + 0.5 * u;
              g.strokeStyle = alpha(c, 1 - q);
              g.stroke();
            }
          g.setLineDash([5 * u, 5 * u]);
          g.beginPath();
          g.arc(p.x, p.y, 15 * u, 0, Math.PI * 2);
          g.fillStyle = alpha(panel, 0.85);
          g.fill();
          g.lineWidth = 2.2 * u;
          g.strokeStyle = c;
          g.shadowColor = c;
          g.shadowBlur = 14 * u;
          g.stroke();
          g.restore();
          text(h, "AM", p.x, p.y + 5 * u, {
            size: 12,
            face: "mono",
            weight: 700,
            color: alpha(c, pin * ghost),
            align: "center",
          });
        }
        // The move: an arc from the morning pick to the final target the log says it became.
        const to = ts[eg.to];
        if (!to || t < B.retarget.at) return;
        const q = P(to.lon, to.lat);
        const mx = (p.x + q.x) / 2;
        const my = (p.y + q.y) / 2 - Math.hypot(q.x - p.x, q.y - p.y) * 0.28;
        const at = (k: number) => ({
          x: (1 - k) * (1 - k) * p.x + 2 * (1 - k) * k * mx + k * k * q.x,
          y: (1 - k) * (1 - k) * p.y + 2 * (1 - k) * k * my + k * k * q.y,
        });
        const kk = clamp01(
          (t - B.retarget.at - i * 0.25) / (B.retarget.len * 0.6),
        );
        const k = ease(kk);
        if (k <= 0) return;
        g.save();
        g.beginPath();
        for (let j = 0; j <= 40; j++) {
          const pt = at((j / 40) * k);
          if (j) g.lineTo(pt.x, pt.y);
          else g.moveTo(pt.x, pt.y);
        }
        g.lineCap = "round";
        g.lineWidth = 3 * u;
        g.strokeStyle = alpha(c, 0.85);
        g.shadowColor = c;
        g.shadowBlur = 16 * u;
        g.setLineDash([14 * u, 9 * u]);
        g.lineDashOffset = -t * 40 * u;
        g.stroke();
        g.setLineDash([]);
        const head = at(k);
        const back = at(Math.max(0, k - 0.04));
        const ang = Math.atan2(head.y - back.y, head.x - back.x);
        if (kk < 1) {
          const glow = g.createRadialGradient(
            head.x,
            head.y,
            0,
            head.x,
            head.y,
            26 * u,
          );
          glow.addColorStop(0, alpha("#ffffff", 0.95));
          glow.addColorStop(0.3, alpha(c, 0.8));
          glow.addColorStop(1, alpha(c, 0));
          g.fillStyle = glow;
          g.beginPath();
          g.arc(head.x, head.y, 26 * u, 0, Math.PI * 2);
          g.fill();
        } else {
          g.translate(head.x, head.y);
          g.rotate(ang);
          g.beginPath();
          g.moveTo(-22 * u, -9 * u);
          g.lineTo(-6 * u, 0);
          g.lineTo(-22 * u, 9 * u);
          g.lineWidth = 3 * u;
          g.strokeStyle = c;
          g.stroke();
        }
        g.restore();
      });
    }

    // The targets themselves: a pulse while each lands, a numbered badge after.
    ts.forEach((tg, i) => {
      const b = B.targets[i];
      if (!b || t < b.at) return;
      const c = tc(i);
      const p = P(tg.lon, tg.lat);
      if (!onScreen(p)) return;
      const age = t - b.at;
      if (age < b.len)
        for (let j = 0; j < 3; j++) {
          const q = ((age + j * 0.33) % 1) / 1;
          g.save();
          g.globalAlpha = (1 - q) * 0.8;
          g.beginPath();
          g.arc(p.x, p.y, (14 + q * 70) * u, 0, Math.PI * 2);
          g.lineWidth = 2.5 * u * (1 - q) + 0.5 * u;
          g.strokeStyle = c;
          g.stroke();
          g.restore();
        }
      const pop = 1 + 0.35 * Math.max(0, 1 - age / 0.5);
      g.save();
      g.shadowColor = c;
      g.shadowBlur = 22 * u;
      g.beginPath();
      g.arc(p.x, p.y, 17 * u * pop, 0, Math.PI * 2);
      g.fillStyle = alpha(panel, 0.92);
      g.fill();
      g.lineWidth = 3 * u;
      g.strokeStyle = c;
      g.stroke();
      g.restore();
      text(h, String(i + 1), p.x, p.y + 7.5 * u * pop, {
        size: 21 * pop,
        color: c,
        align: "center",
      });
    });

    drawLedger(h, L, t);
    drawCard(h, L, t);

    function drawLedger(h: HudCtx, L: ReturnType<typeof layout>, t: number) {
      if (!data || !prep || t < (B.targets[0]?.at ?? B.reports.at)) return;
      const rows: { label: string; draw: (x: number, y: number) => void }[] =
        [];
      const x0 = L.ledgerX;
      const W = L.ledgerW;
      if (ts.length)
        rows.push({
          label: "TARGETS",
          draw: (x, y) =>
            ts.forEach((_, i) => {
              const on = t >= (B.targets[i]?.at ?? Infinity);
              g.beginPath();
              g.arc(x - i * 30 * u, y - 7 * u, 10 * u, 0, Math.PI * 2);
              g.fillStyle = on ? tc(i) : alpha(ink, 0.15);
              g.fill();
              text(h, String(i + 1), x - i * 30 * u, y - 1.5 * u, {
                size: 14,
                color: on ? panel : alpha(ink, 0.5),
                align: "center",
              });
            }),
        });
      if (t >= B.reports.at) {
        const shown = prep.reports.filter((r) => r.at <= t);
        const n = { t: 0, w: 0, h: 0 };
        for (const r of shown) n[r.k]++;
        rows.push({
          label: "REPORTS",
          draw: (x, y) => {
            let cx = x;
            for (const k of ["h", "w", "t"] as VKind[]) {
              const s = String(n[k]);
              g.save();
              g.font = `800 ${24 * u}px ${h.font.display}`;
              const tw = g.measureText(s).width;
              g.restore();
              text(h, s, cx, y, { size: 24, color: kc(k), align: "right" });
              g.save();
              mark(g, k, cx - tw - 12 * u, y - 8 * u, 5.5 * u);
              g.fillStyle = kc(k);
              g.fill();
              g.restore();
              cx -= tw + 34 * u;
            }
          },
        });
      }
      if (t >= B.warnings.at) {
        const shown = prep.warnings.filter((x) => x.at <= t);
        const n = { TO: 0, SV: 0, FF: 0 };
        for (const x of shown) n[x.k]++;
        rows.push({
          label: "WARNINGS",
          draw: (x, y) => {
            let cx = x;
            for (const k of ["FF", "SV", "TO"] as const) {
              const s = `${k === "TO" ? "TOR" : k === "SV" ? "SVR" : "FF"} ${n[k]}`;
              g.save();
              g.font = `800 ${21 * u}px ${h.font.display}`;
              const tw = g.measureText(s).width;
              g.restore();
              text(h, s, cx, y, { size: 21, color: wc(k), align: "right" });
              cx -= tw + 18 * u;
            }
          },
        });
      }
      if (t >= B.surveys.at) {
        const top = data.tracks.reduce(
          (b, x) =>
            Number(x.ef.replace(/\D/g, "") || -1) >
            Number(b.replace(/\D/g, "") || -1)
              ? x.ef
              : b,
          "",
        );
        rows.push({
          label: "SURVEYS",
          draw: (x, y) =>
            text(
              h,
              data.missing.includes("surveys")
                ? "NOT ANSWERING"
                : data.tracks.length
                  ? `${data.tracks.length} TRACK${data.tracks.length === 1 ? "" : "S"}${top && top !== "EFU" ? ` · ${top}` : ""}`
                  : "NONE FILED",
              x,
              y,
              {
                size: 20,
                color: tvc(colors, "tv:cv:survey"),
                align: "right",
              },
            ),
        });
      }
      const rowH = 44 * u;
      const ht = 58 * u + rows.length * rowH;
      const k = into(t, B.targets[0]?.at ?? B.reports.at, 0.5);
      g.save();
      g.globalAlpha = k;
      g.translate(0, (1 - k) * -14 * u);
      glass(h, x0, L.ledgerY, W, ht, { panel, edge, r: 20 });
      text(h, shortDate(data.day), x0 + 22 * u, L.ledgerY + 36 * u, {
        size: 14,
        face: "mono",
        weight: 700,
        color: alpha(edge, 0.95),
        track: 2,
      });
      if (t >= B.reports.at && t < B.verdict.at && prep.reports.length) {
        const f = clamp01((t - B.reports.at) / (B.reports.len * 0.82));
        text(
          h,
          `${clock(lerp(prep.t0, prep.t1, f))} CT`,
          x0 + W - 22 * u,
          L.ledgerY + 36 * u,
          { size: 15, face: "mono", weight: 700, color: ink, align: "right" },
        );
      } else if (!data.final)
        text(h, "STILL COMING IN", x0 + W - 22 * u, L.ledgerY + 36 * u, {
          size: 13,
          face: "mono",
          weight: 700,
          color: miss,
          align: "right",
          track: 1.5,
        });
      rows.forEach((r, i) => {
        const y = L.ledgerY + 58 * u + i * rowH + 28 * u;
        g.fillStyle = alpha(ink, 0.08);
        g.fillRect(x0 + 22 * u, y - 34 * u, W - 44 * u, 1 * u);
        text(h, r.label, x0 + 22 * u, y, {
          size: 13,
          face: "mono",
          weight: 700,
          color: alpha(ink, 0.6),
          track: 2,
        });
        r.draw(x0 + W - 22 * u, y);
      });
      g.restore();
    }

    function drawCard(h: HudCtx, L: ReturnType<typeof layout>, t: number) {
      if (!data) return;
      const pad = 28 * u;
      const X = L.cardX;
      const W = L.cardW;
      const inner = W - 2 * pad;
      // Which card speaks now, and how far into it we are.
      type Card = { id: string; at: number; len: number };
      const cards: Card[] = [
        { id: "title", ...B.title },
        ...(B.morning.len
          ? [
              { id: "morning", ...B.morning },
              { id: "retarget", ...B.retarget },
            ]
          : []),
        ...B.targets.map((b, i) => ({ id: `t${i}`, ...b })),
        ...(B.lit.len ? [{ id: "lit", ...B.lit }] : []),
        {
          id: "story",
          at: B.reports.at,
          len: B.reports.len + B.warnings.len + B.surveys.len,
        },
        { id: "verdict", at: B.verdict.at, len: B.verdict.len + HOLD + 1 },
      ];
      const c = cards.find((x) => t >= x.at && t < x.at + x.len);
      if (!c) return;
      const kin = ease(clamp01((t - c.at) / 0.38));
      const kout =
        c.id === "verdict" ? 1 : ease(clamp01((c.at + c.len - t) / 0.3));
      const a = Math.min(kin, kout);
      const ht = cardHeight(c.id);
      const Y = L.bottom - ht;
      g.save();
      g.globalAlpha = a;
      g.translate(0, (1 - kin) * 34 * u);
      const accent = c.id.startsWith("t")
        ? c.id === "title"
          ? edge
          : tc(Number(c.id.slice(1)))
        : c.id === "verdict" && data.verdict.letter
          ? letterColor(data.verdict.letter)
          : edge;
      glass(h, X, Y, W, ht, { panel, edge: accent });
      const sec = t - c.at;
      if (c.id === "title") titleCard(X + pad, Y, inner, sec);
      else if (c.id === "morning") morningCard(X + pad, Y, inner, sec);
      else if (c.id === "retarget") retargetCard(X + pad, Y, inner, sec);
      else if (c.id.startsWith("t"))
        targetCard(Number(c.id.slice(1)), X + pad, Y, inner, sec);
      else if (c.id === "lit") litCard(X + pad, Y, inner, sec);
      else if (c.id === "story") storyCard(X + pad, Y, inner, t);
      else verdictCard(X + pad, Y, inner, sec);
      g.restore();
    }

    function cardHeight(id: string) {
      if (id === "title") {
        const tp = titleParts(L.cardW - 56 * u);
        return (
          140 * u +
          tp.rows * 46 * u +
          (tp.note.length ? 14 + tp.note.length * 22 : 0) * u +
          20 * u
        );
      }
      if (id === "lit") return (96 + ts.length * 58) * u;
      if (id === "morning") return (96 + (early?.length ?? 0) * 58) * u;
      if (id === "retarget") return (data?.retarget ? 214 : 160) * u;
      if (id === "story") return 172 * u;
      if (id === "verdict") {
        const vp = verdictParts(L.cardW - 56 * u);
        const rows = Math.max(
          92 + vp.lines.length * 42 + (L.wide ? 34 : 26) + ts.length * 64,
          L.wide && data?.verdict.letter ? 196 : 0,
        );
        // A narrow card keeps the grade ring beside the rows: room for it when there are few.
        const ring = L.wide ? 0 : Math.max(0, 180 - ts.length * 64);
        return (rows + ring + 6 + vp.rule.length * 19 + 22) * u;
      }
      return (L.wide ? 452 : 520) * u;
    }

    function kicker(s: string, x: number, y: number, c: string) {
      text(h, s, x, y, {
        size: 15,
        face: "mono",
        weight: 700,
        color: c,
        track: 2.4,
      });
    }

    /** The title card's chips laid out in rows and its closing note, measured once per frame. */
    function titleParts(W: number) {
      const chips: {
        s: string;
        c: string;
        x: number;
        row: number;
        w: number;
      }[] = [];
      if (!data) return { chips, rows: 0, note: [] as string[] };
      const list: [string, string][] = [];
      const lvl = data.spcTop;
      list.push([
        `SPC TOP RISK · ${spcLevel(lvl)}`,
        lvl >= 2
          ? lift(
              pick(
                colors,
                `spc:cat:${lvl - 1}`,
                SPC_PALETTES.cat[lvl - 1]?.color ?? "#9be3a6",
              ),
              0.45,
            )
          : alpha(ink, 0.7),
      ]);
      if (ts.length) {
        const top = Math.max(...ts.map((x) => x.score));
        list.push([
          `DAY SCORE ${top} · ${band(top).label.toUpperCase()}`,
          band(top).color,
        ]);
      }
      list.push([
        ts.length
          ? `${ts.length} TARGET${ts.length === 1 ? "" : "S"}`
          : "NO TARGETS",
        alpha(ink, 0.85),
      ]);
      g.save();
      g.font = `700 ${15 * u}px ${h.font.mono}`;
      g.letterSpacing = `${1.6 * u}px`;
      let cx = 0;
      let row = 0;
      for (const [str, c] of list) {
        const cw = g.measureText(str).width + 26 * u;
        if (cx && cx + cw > W) {
          cx = 0;
          row++;
        }
        chips.push({ s: str, c, x: cx, row, w: cw });
        cx += cw + 12 * u;
      }
      g.font = `700 ${14 * u}px ${h.font.mono}`;
      g.letterSpacing = `${1.2 * u}px`;
      const say = quiet
        ? ts.length
          ? "THE OUTLOOK STAYED QUIET: ITS BEST SPOTS WERE NOT WORTH THE DRIVE"
          : "THE OUTLOOK STAYED QUIET: NO TARGETS THAT DAY"
        : data.backfill
          ? "THIS DAY'S OUTLOOK WAS REBUILT FROM ARCHIVES"
          : "";
      const note = say ? wrap(g, say, W, 2) : [];
      g.restore();
      return { chips, rows: row + 1, note };
    }

    function titleCard(x: number, Y: number, W: number, sec: number) {
      if (!data) return;
      kicker("STORM CHASING OUTLOOK · HOW CLOSE WAS IT?", x, Y + 44 * u, edge);
      g.save();
      g.font = `800 ${58 * u}px ${h.font.display}`;
      const date = longDate(data.day);
      const fit = g.measureText(date).width > W ? 44 : 58;
      g.restore();
      text(h, date, x, Y + 112 * u, {
        size: fit,
        color: ink,
        glow: alpha(edge, 0.4),
      });
      const tp = titleParts(W);
      tp.chips.forEach((ch, i) => {
        const k = ease(clamp01((sec - 0.35 - i * 0.18) / 0.4));
        const cy = Y + 140 * u + ch.row * 46 * u;
        g.save();
        g.globalAlpha *= k;
        rr(g, x + ch.x, cy, ch.w, 36 * u, 18 * u);
        g.fillStyle = alpha(ch.c.startsWith("#") ? ch.c : "#ffffff", 0.12);
        g.fill();
        g.strokeStyle = ch.c;
        g.lineWidth = 1.4 * u;
        g.stroke();
        text(h, ch.s, x + ch.x + 13 * u, cy + 24 * u, {
          size: 15,
          face: "mono",
          weight: 700,
          color: ch.c,
          track: 1.6,
        });
        g.restore();
      });
      const ny = Y + 140 * u + tp.rows * 46 * u + 22 * u;
      tp.note.forEach((ln, i) =>
        text(h, ln, x, ny + i * 22 * u, {
          size: 14,
          face: "mono",
          weight: 700,
          color: quiet ? alpha(edge, 0.95) : alpha(ink, 0.55),
          track: 1.2,
        }),
      );
    }

    function targetCard(
      i: number,
      x: number,
      Y: number,
      W: number,
      sec: number,
    ) {
      const tg = ts[i];
      if (!tg) return;
      const c = tc(i);
      kicker(
        `${quiet ? "QUIET DAY · BEST SPOT" : "TARGET"} ${i + 1} OF ${ts.length} · PEAK ${clock(Date.parse(tg.peak))}`,
        x,
        Y + 44 * u,
        c,
      );
      g.save();
      g.font = `800 ${56 * u}px ${h.font.display}`;
      const place = shortPlace(tg.place);
      const size = g.measureText(place).width > W ? 42 : 56;
      g.restore();
      text(h, place, x, Y + 108 * u, {
        size,
        color: ink,
        glow: alpha(c, 0.45),
      });
      // Score, storm mode and bust odds.
      const cols = L.wide ? 3 : 2;
      const cw = W / cols;
      const top = Y + 146 * u;
      const k1 = ease(clamp01((sec - 0.25) / 0.9));
      const b = band(tg.score);
      const blocks = [
        (bx: number, top: number) => {
          text(h, "CHASE SCORE", bx, top + 18 * u, {
            size: 13,
            face: "mono",
            weight: 700,
            color: alpha(ink, 0.6),
            track: 2,
          });
          text(h, String(Math.round(tg.score * k1)), bx, top + 70 * u, {
            size: 56,
            color: b.color,
            glow: alpha(b.color, 0.5),
          });
          text(h, b.label, bx + 78 * u, top + 66 * u, {
            size: 19,
            face: "body",
            weight: 700,
            color: b.color,
          });
        },
        (bx: number, top: number) => {
          text(h, "STORM MODE", bx, top + 18 * u, {
            size: 13,
            face: "mono",
            weight: 700,
            color: alpha(ink, 0.6),
            track: 2,
          });
          g.save();
          g.font = `800 ${28 * u}px ${h.font.display}`;
          const lines = wrap(g, tg.mode.mode, cw - 18 * u, 2);
          g.restore();
          lines.forEach((ln, j) =>
            text(h, ln, bx, top + 52 * u + j * 30 * u, {
              size: 28,
              color: ink,
            }),
          );
          const sub = [
            tg.mode.flavor && tg.mode.flavor !== "n/a" ? tg.mode.flavor : "",
            tg.mode.hailIn > 0 ? `hail to ${tg.mode.hailIn}"` : "",
          ]
            .filter(Boolean)
            .join(" · ");
          if (sub)
            text(h, sub, bx, top + 52 * u + lines.length * 30 * u, {
              size: 17,
              face: "body",
              color: alpha(ink, 0.7),
            });
        },
        (bx: number, top: number) => {
          text(h, "BUST ODDS", bx, top + 18 * u, {
            size: 13,
            face: "mono",
            weight: 700,
            color: alpha(ink, 0.6),
            track: 2,
          });
          const pct = Math.round(tg.bust.pct * k1);
          const step = BUST_STEPS[bustStep(tg.bust.pct)];
          text(h, `${pct}%`, bx, top + 62 * u, { size: 40, color: ink });
          text(h, step, bx + 92 * u, top + 60 * u, {
            size: 18,
            face: "body",
            weight: 700,
            color: alpha(ink, 0.75),
          });
          const bw = cw - 30 * u;
          rr(g, bx, top + 78 * u, bw, 8 * u, 4 * u);
          g.fillStyle = alpha(ink, 0.12);
          g.fill();
          const grad = g.createLinearGradient(bx, 0, bx + bw, 0);
          grad.addColorStop(0, hit);
          grad.addColorStop(1, miss);
          rr(
            g,
            bx,
            top + 78 * u,
            Math.max(8 * u, (bw * pct) / 100),
            8 * u,
            4 * u,
          );
          g.fillStyle = grad;
          g.fill();
        },
      ];
      let wy: number;
      if (cols === 3) {
        blocks.forEach((f, j) => f(x + j * cw, top));
        wy = top + 162 * u;
      } else {
        blocks[0](x, top);
        blocks[1](x + cw, top);
        blocks[2](x, top + 118 * u);
        wy = top + 230 * u;
      }
      // The why, typed in line by line.
      g.save();
      g.font = `500 ${20 * u}px ${h.font.body}`;
      const why = tg.why.slice(0, 2);
      let shown = (sec - 0.5) * 85;
      for (const line of why) {
        const lines = wrap(g, line, W - 24 * u, 2);
        for (const ln of lines) {
          if (shown <= 0) break;
          const part = ln.slice(0, Math.max(0, Math.floor(shown)));
          shown -= ln.length;
          if (ln === lines[0]) {
            g.beginPath();
            g.arc(x + 5 * u, wy - 7 * u, 4 * u, 0, Math.PI * 2);
            g.fillStyle = c;
            g.fill();
          }
          g.fillStyle = alpha(ink, 0.86);
          g.fillText(part, x + 22 * u, wy);
          wy += 27 * u;
        }
        wy += 6 * u;
      }
      g.restore();
    }

    function morningCard(x: number, Y: number, W: number, sec: number) {
      kicker("THE MORNING PICKS", x, Y + 44 * u, edge);
      (early ?? []).forEach((tg, i) => {
        const y = Y + 92 * u + i * 58 * u;
        const k = ease(clamp01((sec - i * 0.35) / 0.4));
        g.save();
        g.globalAlpha *= k;
        g.translate((1 - k) * 24 * u, 0);
        g.beginPath();
        g.arc(x + 14 * u, y - 10 * u, 14 * u, 0, Math.PI * 2);
        g.setLineDash([4 * u, 4 * u]);
        g.lineWidth = 2.4 * u;
        g.strokeStyle = tc(tg.to);
        g.stroke();
        g.setLineDash([]);
        text(h, tg.to < 0 ? "·" : String(tg.to + 1), x + 14 * u, y - 3 * u, {
          size: 18,
          color: tc(tg.to),
          align: "center",
        });
        text(h, shortPlace(tg.place), x + 40 * u, y, { size: 32, color: ink });
        text(h, `${tg.score}`, x + W, y, {
          size: 32,
          color: band(tg.score).color,
          align: "right",
        });
        g.restore();
      });
    }

    function retargetCard(x: number, Y: number, W: number, sec: number) {
      // A sweeping beam behind the word, then the verdict on the move once it is graded.
      const k = ease(clamp01(sec / 0.6));
      kicker("LATER THAT DAY", x, Y + 44 * u, edge);
      g.save();
      const sweep = (sec * 0.9) % 1.4;
      const gx = x + (sweep - 0.2) * W;
      const beam = g.createLinearGradient(gx - 120 * u, 0, gx + 120 * u, 0);
      beam.addColorStop(0, alpha(edge, 0));
      beam.addColorStop(0.5, alpha(edge, 0.35));
      beam.addColorStop(1, alpha(edge, 0));
      g.fillStyle = beam;
      g.fillRect(x - 8 * u, Y + 64 * u, W + 16 * u, 64 * u);
      g.restore();
      text(h, "RETARGETING", x, Y + 112 * u, {
        size: 56 * (0.92 + 0.08 * k),
        color: ink,
        glow: alpha(edge, 0.5),
        track: 3,
      });
      const moves = (early ?? [])
        .map((e) => {
          const to = ts[e.to];
          if (!to) return "";
          const mi = milesBetween(e.lat, e.lon, to.lat, to.lon);
          return mi < 5
            ? `${shortPlace(to.place)} stays`
            : `${shortPlace(e.place)} → ${shortPlace(to.place)} (${Math.round(mi)} mi)`;
        })
        .filter(Boolean);
      g.save();
      g.font = `600 ${19 * u}px ${h.font.body}`;
      const line = wrap(g, moves.join(" · "), W, 1)[0] ?? "";
      g.restore();
      text(h, line, x, Y + 146 * u, { size: 19, color: alpha(ink, 0.82) });
      const rt = data?.retarget;
      if (rt && sec > 1.2) {
        const a = ease(clamp01((sec - 1.2) / 0.4));
        const sc = rt.score ?? 0;
        const col = sc >= 80 ? hit : sc >= 60 ? edge : miss;
        g.save();
        g.globalAlpha *= a;
        const label =
          sc >= 90
            ? "THE MOVE PAID OFF"
            : sc >= 65
              ? "ABOUT THE SAME EITHER WAY"
              : "THE MORNING PICKS WOULD HAVE DONE BETTER";
        text(h, `RETARGET GRADE ${Math.round(sc)} · ${label}`, x, Y + 188 * u, {
          size: 16,
          face: "mono",
          weight: 700,
          color: col,
          track: 1.5,
        });
        g.restore();
      }
    }

    function litCard(x: number, Y: number, W: number, sec: number) {
      kicker(
        ts.length > 1
          ? "BOTH TARGETS SET · NOW, WHAT REALLY HAPPENED"
          : "TARGET SET · NOW, WHAT REALLY HAPPENED",
        x,
        Y + 44 * u,
        edge,
      );
      ts.forEach((tg, i) => {
        const y = Y + 92 * u + i * 58 * u;
        const k = ease(clamp01((sec - i * 0.15) / 0.4));
        g.save();
        g.globalAlpha *= k;
        g.beginPath();
        g.arc(x + 14 * u, y - 10 * u, 14 * u, 0, Math.PI * 2);
        g.fillStyle = tc(i);
        g.fill();
        text(h, String(i + 1), x + 14 * u, y - 3 * u, {
          size: 18,
          color: panel,
          align: "center",
        });
        text(h, shortPlace(tg.place), x + 40 * u, y, { size: 32, color: ink });
        text(h, `${tg.score}`, x + W, y, {
          size: 32,
          color: band(tg.score).color,
          align: "right",
        });
        g.restore();
      });
    }

    function storyCard(x: number, Y: number, W: number, t: number) {
      if (!data || !prep) return;
      const phase =
        t < B.warnings.at
          ? "reports"
          : t < B.surveys.at
            ? "warnings"
            : "surveys";
      const caption =
        phase === "reports"
          ? data.missing.includes("reports")
            ? "The storm report feed isn't answering right now."
            : prep.reports.length
              ? "Storm reports fall in the order they came in."
              : "No tornado, wind or hail reports came in."
          : phase === "warnings"
            ? data.missing.includes("warnings")
              ? "The warning archive isn't answering right now."
              : data.warnings.length
                ? "Every tornado, severe thunderstorm and flash flood warning issued."
                : "No storm warnings were issued that day."
            : data.missing.includes("surveys")
              ? "The damage survey feed isn't answering right now."
              : data.tracks.length
                ? "Tornado tracks the Weather Service surveyed on the ground."
                : "No tornado damage surveys were filed for this day.";
      kicker(
        `WHAT REALLY HAPPENED${data.final ? "" : " · REPORTS STILL COMING IN"}`,
        x,
        Y + 44 * u,
        data.final ? edge : miss,
      );
      g.save();
      g.font = `800 ${32 * u}px ${h.font.display}`;
      const lines = wrap(g, caption, W, 2);
      g.restore();
      lines.forEach((ln, i) =>
        text(h, ln, x, Y + 86 * u + i * 34 * u, { size: 32, color: ink }),
      );
      // The SPC day as a bar: 12Z to 12Z, the sweep riding it while reports fall.
      const by = Y + 142 * u;
      const f =
        phase === "reports"
          ? clamp01((t - B.reports.at) / (B.reports.len * 0.82))
          : 1;
      rr(g, x, by, W, 6 * u, 3 * u);
      g.fillStyle = alpha(ink, 0.12);
      g.fill();
      const grad = g.createLinearGradient(x, 0, x + W, 0);
      grad.addColorStop(0, kc("h"));
      grad.addColorStop(0.5, kc("w"));
      grad.addColorStop(1, kc("t"));
      rr(g, x, by, Math.max(6 * u, W * f), 6 * u, 3 * u);
      g.fillStyle = grad;
      g.fill();
      if (prep.reports.length) {
        text(h, `${clock(prep.t0)} CT`, x, by + 22 * u, {
          size: 12,
          face: "mono",
          weight: 700,
          color: alpha(ink, 0.55),
        });
        text(h, `${clock(prep.t1)} CT`, x + W, by + 22 * u, {
          size: 12,
          face: "mono",
          weight: 700,
          color: alpha(ink, 0.55),
          align: "right",
        });
      }
    }

    /** The verdict's headline and rule, wrapped to the card (for its height and its drawing). */
    function verdictParts(W: number) {
      const vd = data!.verdict;
      const badge = L.wide ? 150 * u : 0;
      g.save();
      g.font = `800 ${40 * u}px ${h.font.display}`;
      const lines = wrap(g, vd.headline, W - badge - (badge ? 20 * u : 0), 2);
      g.font = `500 ${14 * u}px ${h.font.body}`;
      const rule = wrap(
        g,
        `Near means within ${vd.radius} miles of a target, ${data!.day} 12Z to 12Z the next day. ${vd.letter ? "The grade is StormSync's own measure of the outlook, not an NWS or SPC rating." : "No grade yet: the day hasn't been graded."}`,
        W,
        3,
      );
      g.restore();
      return { lines, rule, badge };
    }

    function verdictCard(x: number, Y: number, W: number, sec: number) {
      if (!data) return;
      const vd = data.verdict;
      const lc = vd.letter ? letterColor(vd.letter) : edge;
      kicker(
        data.final ? "THE VERDICT" : "EARLY VERDICT · REPORTS STILL COMING IN",
        x,
        Y + 44 * u,
        data.final ? lc : miss,
      );
      const { lines, rule, badge } = verdictParts(W);
      lines.forEach((ln, i) =>
        text(h, ln, x, Y + 92 * u + i * 42 * u, {
          size: 40,
          color: ink,
          glow: alpha(lc, 0.35),
        }),
      );
      // The grade: our own measure, in a ring that fills.
      const gx = L.wide ? x + W - 68 * u : x + W - 68 * u;
      const gy = L.wide
        ? Y + 104 * u
        : Y + 92 * u + lines.length * 42 * u + 70 * u;
      if (vd.letter && vd.grade != null) {
        const k = ease(clamp01((sec - 0.3) / 1.1));
        g.save();
        g.lineWidth = 9 * u;
        g.lineCap = "round";
        g.beginPath();
        g.arc(gx, gy, 54 * u, 0, Math.PI * 2);
        g.strokeStyle = alpha(ink, 0.1);
        g.stroke();
        g.beginPath();
        g.arc(
          gx,
          gy,
          54 * u,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * (vd.grade / 100) * k,
        );
        g.strokeStyle = lc;
        g.shadowColor = lc;
        g.shadowBlur = 16 * u;
        g.stroke();
        g.restore();
        text(h, vd.letter, gx, gy + 16 * u, {
          size: 48,
          color: lc,
          align: "center",
        });
        text(h, "OUR GRADE", gx, gy + 80 * u, {
          size: 12,
          face: "mono",
          weight: 700,
          color: alpha(ink, 0.65),
          align: "center",
          track: 2,
        });
      }
      // Each target: what landed inside its ring.
      let ry = Y + 92 * u + lines.length * 42 * u + (L.wide ? 34 : 26) * u;
      if (!L.wide && vd.letter) ry += 0;
      const rowW = L.wide ? W - badge - 20 * u : W - 150 * u;
      vd.near.forEach((n, i) => {
        const k = ease(clamp01((sec - 0.5 - i * 0.25) / 0.45));
        g.save();
        g.globalAlpha *= k;
        const c = tc(i);
        g.beginPath();
        g.arc(x + 13 * u, ry - 9 * u, 13 * u, 0, Math.PI * 2);
        g.fillStyle = c;
        g.fill();
        text(h, String(i + 1), x + 13 * u, ry - 2.5 * u, {
          size: 17,
          color: panel,
          align: "center",
        });
        // A target that moved goes by every place it stood: the count is of all of them.
        const stood = placesOf(data?.paths?.[i]).map((l) =>
          shortPlace(l.place),
        );
        const name =
          stood.length > 1 ? stood.join(" → ") : shortPlace(ts[i]?.place ?? "");
        g.save();
        g.font = `800 ${24 * u}px ${h.font.display}`;
        const size = Math.min(
          24,
          (24 * (rowW - 40 * u)) / Math.max(1, g.measureText(name).width),
        );
        g.restore();
        text(h, name, x + 36 * u, ry, { size, color: ink });
        const got = n.tor + n.wind + n.hail;
        const parts = got
          ? [
              n.tor ? [`${n.tor} TORNADO`, kc("t")] : null,
              n.wind ? [`${n.wind} WIND`, kc("w")] : null,
              n.hail ? [`${n.hail} HAIL`, kc("h")] : null,
            ].filter((p): p is [string, string] => !!p)
          : [
              [
                n.closest != null
                  ? `NONE INSIDE ${vd.radius} MI · CLOSEST ${n.closest} MI`
                  : "NO REPORTS ANYWHERE",
                alpha(ink, 0.7),
              ] as [string, string],
            ];
        if (n.surveyed)
          parts.push([`SURVEYED ${n.surveyed}`, tvc(colors, "tv:cv:survey")]);
        else if (n.warned && got === 0)
          parts.push([`${n.warned} WARNED`, wc("SV")]);
        let cx = x + 36 * u;
        for (const [s, col] of parts) {
          text(h, s, cx, ry + 28 * u, {
            size: 14,
            face: "mono",
            weight: 700,
            color: col,
            track: 1.4,
          });
          g.save();
          g.font = `700 ${14 * u}px ${h.font.mono}`;
          g.letterSpacing = `${1.4 * u}px`;
          cx += g.measureText(s).width + 16 * u;
          g.restore();
        }
        g.restore();
        ry += 64 * u;
      });
      // The rule, in small type, so nobody mistakes our grade for an official one.
      if (L.wide && vd.letter) ry = Math.max(ry, Y + 196 * u);
      rule.forEach((ln, i) =>
        text(h, ln, x, ry + 6 * u + i * 19 * u, {
          size: 14,
          face: "body",
          color: alpha(ink, 0.55),
        }),
      );
    }
  };

  return <Hud draw={draw} />;
}
