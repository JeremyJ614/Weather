import { mapShot } from "@/features/map/snapshot";
import type { AnyMap } from "@/features/map/WeatherMap";
import { project } from "@/lib/map/usAlbers";
import {
  HAZ,
  HAZARDS,
  RISK,
  days,
  isNight,
  riskIndex,
  worstWindow,
} from "@/lib/timing/calc";
import type { Haz } from "@/lib/timing/calc";
import {
  KIND,
  magnitude,
  type Report,
  type ReportKind,
} from "@/lib/warnings/reports";
import { nationalStage, NH, NK, NW } from "@/features/maps/nationalShare";
import { card, stamp, type Card, type Tile } from "./card";
import { shareStyle } from "./stage";

/**
 * The share cards for Earth Watch, Satellite Studio, Storm Timing Index and Warnings &
 * Reports (A3, 2026-12-08), in the same kit as the Storm Chasing Outlook's: the theme's ground
 * and glow, a lit frame for the picture, tiles, a hero line. Loaded when someone taps Share,
 * never with the page; every number on a card is the one on the page.
 */
const SITE = "weather.sswx.space";
const when = () =>
  new Date().toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const GRADE = { Sharp: "#4ade80", Good: "#facc15", Fair: "#fb923c" } as const;

/** The live map as a picture the card can frame. */
async function mapPicture(map: AnyMap) {
  return createImageBitmap(await mapShot(map));
}

/**
 * The map cropped to what is drawn on it: on a tall phone the globe is a ball in a black
 * field, and a share card should show the ball. Finds the box of non-dark pixels on a small
 * copy, adds a margin, keeps the shape between 4:5 and 5:4 and crops the full-size shot.
 */
async function contentPicture(map: AnyMap) {
  const src = await mapShot(map);
  const N = 96;
  const probe = document.createElement("canvas");
  probe.width = N;
  probe.height = N;
  const g = probe.getContext("2d", { willReadFrequently: true });
  if (!g) return createImageBitmap(src);
  g.drawImage(src, 0, 0, N, N);
  const px = g.getImageData(0, 0, N, N).data;
  let x0 = N;
  let y0 = N;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      const lum = 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2];
      if (px[i + 3] > 40 && lum > 22) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  if (x1 < 0 || (x1 - x0 + 1) * (y1 - y0 + 1) > N * N * 0.8)
    return createImageBitmap(src);
  const W = src.width;
  const H = src.height;
  let cx = ((x0 + x1 + 1) / 2 / N) * W;
  let cy = ((y0 + y1 + 1) / 2 / N) * H;
  let w = ((x1 - x0 + 1) / N) * W * 1.24;
  let h = ((y1 - y0 + 1) / N) * H * 1.24;
  if (w / h > 1.25) h = w / 1.25;
  if (h / w > 1.25) w = h / 1.25;
  w = Math.min(w, W);
  h = Math.min(h, H);
  cx = Math.min(Math.max(cx, w / 2), W - w / 2);
  cy = Math.min(Math.max(cy, h / 2), H - h / 2);
  return createImageBitmap(
    src,
    Math.round(cx - w / 2),
    Math.round(cy - h / 2),
    Math.round(w),
    Math.round(h),
  );
}

/* ───────────────────────────── Earth Watch ───────────────────────────── */

export async function earthCard(
  o: {
    map: AnyMap;
    /** The layers on, with the page's own quality grade for each. */
    layers: { label: string; grade: keyof typeof GRADE }[];
    kinds: { id: string; label: string; color: string }[];
    counts: Record<string, number>;
    levels: { label: string; color: string }[];
    biggest: {
      title: string;
      place: string;
      level: number;
      story: string;
    } | null;
  },
  plain = false,
) {
  const names = o.layers.map((l) => l.label).join(" + ");
  const c = await card(
    "Earth Watch",
    `${names || "The globe"} · ${when()}`,
    undefined,
    plain && [names || "Earth right now", stamp()],
  );
  if (o.biggest) {
    const lv = o.levels[o.biggest.level - 1];
    c.hero({
      frac: o.biggest.level / o.levels.length,
      color: lv?.color ?? c.t.accent,
      big: String(o.biggest.level),
      small: `of ${o.levels.length}`,
      kicker: "Biggest event on Earth right now",
      name: o.biggest.title,
      body: `${lv?.label ?? ""}${o.biggest.place ? ` · ${o.biggest.place}` : ""}. ${o.biggest.story}`,
    });
  }
  c.frame(await contentPicture(o.map), 1000);
  const tiles: Tile[] = o.kinds
    .map((k) => ({
      k: k.label,
      v: String(o.counts[k.id] ?? 0),
      color: k.color,
    }))
    .filter((t) => t.v !== "0")
    .slice(0, 6);
  if (plain) {
    // The dots on the globe.
    c.legend(tiles.map((t) => [`${t.k} ${t.v}`, t.color!]));
    return c.finish("");
  }
  if (tiles.length) {
    c.label("Happening now", c.t.muted, "center");
    c.tiles(tiles, 3);
  }
  if (o.layers.length)
    c.legend(o.layers.map((l) => [`${l.label} · ${l.grade}`, GRADE[l.grade]]));
  return c.finish(
    `Live from NASA GIBS, NOAA, USGS, NASA EONET and the Joint Typhoon Warning Center. ${SITE}`,
  );
}

/* ─────────────────────────── Satellite Studio ─────────────────────────── */

export async function satelliteCard(
  o: {
    map: AnyMap;
    product: string;
    what: string;
    /** The frame on screen (ISO) and how many are in the loop. */
    time: string | null;
    frames: number;
    overlays: string[];
  },
  plain = false,
) {
  const at = o.time ? new Date(o.time) : null;
  const mins = at ? Math.max(0, Math.round((Date.now() - +at) / 60000)) : null;
  const c = await card(
    "Satellite Studio",
    `GOES-19 ${o.product}${at ? ` · ${at.toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" })}` : ""}`,
    undefined,
    plain && [`GOES-19 ${o.product}`, stamp(at ?? undefined)],
  );
  c.frame(await mapPicture(o.map), 1250);
  c.tiles(
    [
      { k: "Product", v: o.product, sub: "GOES-19 ABI" },
      {
        k: "Frame",
        v: at
          ? at.toLocaleTimeString("en-US", {
              hour: "numeric",
              minute: "2-digit",
            })
          : "–",
        sub:
          mins == null
            ? ""
            : mins < 60
              ? `${mins} min ago`
              : `${Math.floor(mins / 60)} h ${mins % 60} min ago`,
      },
      {
        k: "Loop",
        v: o.frames > 1 ? `${o.frames} frames` : "One frame",
        sub:
          o.frames > 1 ? `about ${Math.round((o.frames * 10) / 60)} hours` : "",
      },
    ],
    3,
  );
  c.panel("What you're looking at", null, () =>
    c.text(o.what, { size: 24, color: c.t.text, alpha: 0.9, lh: 1.5 }),
  );
  if (o.overlays.length) c.chips(o.overlays.map((x) => ["On", x]));
  return c.finish(`NASA GIBS and NOAA GOES-East. ${SITE}`);
}

/* ─────────────────────────── Storm Timing Index ─────────────────────────── */

type Hour = {
  time: string;
  threat: number;
  prob: Record<Haz, number>;
};

const clock = (t: string) =>
  new Date(`${t}:00`)
    .toLocaleString("en-US", { weekday: "short", hour: "numeric" })
    .replace(" ", " ");
const hourOnly = (t: string) =>
  new Date(`${t}:00`)
    .toLocaleTimeString("en-US", { hour: "numeric" })
    .replace(" ", "");

export async function timingCard(
  o: {
    place: string;
    hours: Hour[];
    sun: { date: string; rise: string; set: string }[];
    colors: { haz: Record<Haz, string>; risk: string[] };
  },
  plain = false,
) {
  const { hours } = o;
  const top = Math.max(...hours.map((h) => h.threat));
  const ri = riskIndex(top);
  const tone = o.colors.risk[ri] ?? RISK[ri].color;
  const win = worstWindow(hours.map((h) => ({ swti: h.threat })));
  const c = await card(
    "Storm Timing Index",
    `${o.place} · next ${hours.length} hours`,
    tone,
    plain && [
      `Storm timing: ${o.place}`,
      `Chance of each hazard, hour by hour · from ${stamp(new Date(`${hours[0].time}:00`))}`,
    ],
  );
  const night = hours.map((h) => isNight(h.time, o.sun));
  c.hero({
    frac: Math.min(1, top / 100),
    color: tone,
    big: String(Math.round(top)),
    small: "SWTI",
    kicker: win ? "Worst window" : "All clear",
    name: win
      ? `${clock(hours[win.start].time)} → ${hourOnly(hours[win.end].time)}`
      : "Nothing organized",
    body: win
      ? `${RISK[ri].label} threat, peaking ${clock(hours[win.peak].time)}. ${night[win.peak] ? "The peak falls after dark: have a way to be woken." : ""}`
      : `No stretch in the next ${hours.length} hours reaches Marginal.`,
  });
  // Each hazard's peak chance.
  c.tiles(
    HAZARDS.map((k) => {
      const j = hours.reduce(
        (b, x, i) => (x.prob[k] > hours[b].prob[k] ? i : b),
        0,
      );
      return {
        k: HAZ[k].label,
        v: `${Math.round(hours[j].prob[k])}%`,
        sub: `peaks ${clock(hours[j].time)}`,
        color: o.colors.haz[k] ?? HAZ[k].color,
      };
    }),
    3,
  );
  // The hour-by-hour chance of each hazard, with the dark hours shaded.
  c.panel(
    "Hour by hour",
    null,
    () => {
      const g = c.g;
      const H = 300;
      const x0 = c.x;
      const w = c.w;
      const y0 = c.y;
      const pmax = Math.max(
        10,
        ...hours.flatMap((x) => HAZARDS.map((k) => x.prob[k])),
      );
      const X = (j: number) => x0 + (j / Math.max(1, hours.length - 1)) * w;
      const Y = (v: number) => y0 + H - 34 - (v / pmax) * (H - 60);
      g.fillStyle = "rgba(120,130,255,0.10)";
      night.forEach((n, j) => {
        if (n)
          g.fillRect(X(j) - w / hours.length / 2, y0, w / hours.length, H - 30);
      });
      g.strokeStyle = c.t.line;
      g.lineWidth = 1.5;
      for (let i = 0; i <= 3; i++) {
        const y = y0 + ((H - 34) * i) / 3 + 4;
        g.beginPath();
        g.moveTo(x0, y);
        g.lineTo(x0 + w, y);
        g.stroke();
      }
      for (const k of HAZARDS) {
        const col = o.colors.haz[k] ?? HAZ[k].color;
        g.beginPath();
        hours.forEach((h, j) =>
          j ? g.lineTo(X(j), Y(h.prob[k])) : g.moveTo(X(j), Y(h.prob[k])),
        );
        g.save();
        c.glow(14, col);
        g.strokeStyle = col;
        g.lineWidth = 4;
        g.lineJoin = "round";
        g.stroke();
        g.restore();
      }
      c.font(600, 17);
      g.fillStyle = c.t.muted;
      g.textAlign = "left";
      const step = Math.max(1, Math.round(hours.length / 6));
      hours.forEach((h, j) => {
        if (j % step === 0) g.fillText(hourOnly(h.time), X(j), y0 + H - 6);
      });
      g.textAlign = "right";
      g.fillText(`${Math.round(pmax)}%`, x0 + w, y0 + 2);
      g.textAlign = "left";
      c.y = y0 + H;
      if (plain)
        c.legend(
          HAZARDS.map((k) => [HAZ[k].label, o.colors.haz[k] ?? HAZ[k].color]),
        );
    },
    true,
  );
  const per = days(hours.map((x) => ({ ...x, swti: x.threat }))).slice(0, 3);
  c.bullets(
    per.map((d, i) => {
      const r = RISK[riskIndex(d.peak)];
      const name =
        i === 0
          ? "Today"
          : new Date(`${d.date}T12:00`).toLocaleDateString("en-US", {
              weekday: "long",
            });
      return d.window
        ? `${name}: ${r.label} (${Math.round(d.peak)}), ${hourOnly(d.hours[d.window.start].time)} to ${hourOnly(d.hours[d.window.end].time)}`
        : `${name}: ${r.label}, nothing organized`;
    }),
    tone,
  );
  return c.finish(
    `SWTI is our storm-ingredient index from model data (CAPE, shear, helicity); it is not an NWS product. Follow your local NWS office for warnings. ${SITE}`,
  );
}

/* ─────────────────────────── Warnings & Reports ─────────────────────────── */

type Poly = { c: string; d: string };
type Warn = { event: string; rank: number; states: string[]; headline: string };

const SEVERE: ReportKind[] = ["tornado", "funnel", "hail", "wind", "flood"];

/** The same on the page's basemap (W5): warnings as real map shapes, then the report dots. */
async function usOnMap(
  polys: Poly[],
  reports: Report[],
  kindColor: Record<ReportKind, string>,
) {
  const style = shareStyle("warnings-reports");
  if (!style) return null;
  const w = NW;
  const h = NH;
  const st = await nationalStage(
    {
      style,
      vec: null,
      pic: null,
      tilt: false,
      geo: {
        fills: polys.map((p) => ({ d: p.d, fill: p.c, line: p.c, lw: 1.1 })),
      },
    },
    h,
  );
  try {
    const cv = document.createElement("canvas");
    cv.width = w * NK;
    cv.height = Math.round(h * NK);
    const g = cv.getContext("2d")!;
    g.scale(NK, NK);
    await st.draw(g, 0, 0);
    const order = [...SEVERE].reverse();
    for (const r of reports
      .filter((x) => SEVERE.includes(x.kind))
      .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))) {
      const [x, y] = st.at(r.lon, r.lat);
      if (x < 0 || x > w || y < 0 || y > h) continue;
      g.fillStyle = kindColor[r.kind];
      g.strokeStyle = "rgba(0,0,0,0.8)";
      g.lineWidth = 1.2;
      g.beginPath();
      g.arc(x, y, r.kind === "tornado" ? 5 : 2.8, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    return cv;
  } finally {
    st.close();
  }
}

/** The U.S. as a flat picture: nation, state lines, warning polygons, then report dots. */
async function usPicture(
  c: Card,
  polys: Poly[],
  reports: Report[],
  kindColor: Record<ReportKind, string>,
) {
  const W = 975;
  const H = 610;
  const k = 3;
  const base = (await fetch("/api/maps/base").then((r) => r.json())) as {
    states: { id: string; d: string }[];
    nation: string;
  };
  const cv = document.createElement("canvas");
  cv.width = W * k;
  cv.height = H * k;
  const g = cv.getContext("2d")!;
  g.scale(k, k);
  g.fillStyle = "rgba(10,14,26,1)";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "rgba(255,255,255,0.045)";
  g.fill(new Path2D(base.nation));
  g.save();
  g.clip(new Path2D(base.nation));
  for (const p of polys) {
    g.globalAlpha = 0.5;
    g.fillStyle = p.c;
    g.fill(new Path2D(p.d));
    g.globalAlpha = 0.95;
    g.strokeStyle = p.c;
    g.lineWidth = 1.1;
    g.stroke(new Path2D(p.d));
  }
  g.restore();
  g.globalAlpha = 0.45;
  g.strokeStyle = c.t.muted;
  g.lineWidth = 0.6;
  for (const s of base.states) g.stroke(new Path2D(s.d));
  g.globalAlpha = 1;
  g.strokeStyle = c.t.accent;
  g.lineWidth = 1.4;
  g.shadowColor = c.t.accent;
  g.shadowBlur = 6;
  g.stroke(new Path2D(base.nation));
  g.shadowBlur = 0;
  // Reports on top, the worst kinds last.
  const order = [...SEVERE].reverse();
  for (const r of [...reports].sort(
    (a, b) => order.indexOf(b.kind) - order.indexOf(a.kind),
  )) {
    if (!SEVERE.includes(r.kind)) continue;
    const { x, y } = project(r.lon, r.lat);
    if (!Number.isFinite(x) || x < 0 || x > W || y < 0 || y > H) continue;
    g.fillStyle = kindColor[r.kind];
    g.strokeStyle = "rgba(0,0,0,0.75)";
    g.lineWidth = 1;
    g.beginPath();
    g.arc(x, y, r.kind === "tornado" ? 5 : 3.2, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  return cv;
}

export async function warnReportsCard(
  o: {
    kindColor: Record<ReportKind, string>;
  },
  plain = false,
) {
  const [wr, mr, rr] = await Promise.all([
    fetch("/api/warnings").then((r) => (r.ok ? r.json() : null)),
    fetch("/api/warnings/map").then((r) => (r.ok ? r.json() : null)),
    fetch("/api/reports?hours=24").then((r) => (r.ok ? r.json() : null)),
  ]);
  const items = ((wr?.items ?? []) as Warn[]).filter(Boolean);
  const polys = (mr?.polys ?? []) as Poly[];
  const reports = (rr?.reports ?? []) as Report[];
  const n = (re: RegExp) => items.filter((w) => re.test(w.event)).length;
  const tor = n(/tornado warning/i);
  const svr = n(/severe thunderstorm warning/i);
  const ff = n(/flash flood warning/i);
  const c = await card(
    "Warnings & Reports",
    `${when()} · last 24 hours of reports`,
    undefined,
    plain && [
      "Warnings and storm reports",
      `${stamp()} · reports from the last 24 hours`,
    ],
  );
  const sev = reports.filter((r) => SEVERE.includes(r.kind)).length;
  const top = items.find((w) => w.event) ?? null;
  c.hero({
    frac: Math.min(1, (tor * 6 + svr * 2 + ff * 3 + items.length / 4) / 80),
    color: tor ? "#ef4444" : svr ? "#f59e0b" : ff ? "#22c55e" : c.t.accent,
    big: String(items.length),
    small: items.length === 1 ? "alert" : "alerts",
    kicker: "Active across the U.S. right now",
    name: tor
      ? `${tor} tornado warning${tor > 1 ? "s" : ""}`
      : svr
        ? `${svr} severe thunderstorm warning${svr > 1 ? "s" : ""}`
        : ff
          ? `${ff} flash flood warning${ff > 1 ? "s" : ""}`
          : (top?.event ?? "All quiet"),
    body: `Tornado ${tor} · Severe thunderstorm ${svr} · Flash flood ${ff}. ${sev} severe storm report${sev === 1 ? "" : "s"} in the last 24 hours.`,
  });
  c.frame(
    (await usOnMap(polys, reports, o.kindColor).catch(() => null)) ??
      (await usPicture(c, polys, reports, o.kindColor)),
    1100,
  );
  const counts = SEVERE.map((k) => ({
    k,
    n: reports.filter((r) => r.kind === k).length,
  }));
  const legend = ((mr?.legend ?? []) as { label: string; color: string }[])
    .slice(0, 6)
    .map((l) => [l.label, l.color] as [string, string]);
  c.legend([
    ...legend,
    ...counts
      .filter(({ n }) => n > 0)
      .map(
        ({ k }) =>
          [`${KIND[k].label} report`, o.kindColor[k]] as [string, string],
      ),
  ]);
  c.tiles(
    counts.map(({ k, n }) => ({
      k: `${KIND[k].label} reports`,
      v: String(n),
      color: o.kindColor[k],
    })),
    3,
  );
  // The biggest of each, once each: the same report often comes in twice.
  const seen = new Set<string>();
  const worst = reports
    .filter(
      (r) =>
        r.kind === "tornado" ||
        (r.kind === "hail" && (r.mag ?? 0) >= 2) ||
        (r.kind === "wind" && (r.mag ?? 0) >= 75),
    )
    .sort(
      (a, b) =>
        SEVERE.indexOf(a.kind) - SEVERE.indexOf(b.kind) ||
        (b.mag ?? 0) - (a.mag ?? 0),
    )
    .filter((r) => {
      const key = `${r.kind}${r.city || r.county}${r.st}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 6);
  if (worst.length)
    c.panel("Biggest reports", null, () =>
      c.bullets(
        worst.map(
          (r) =>
            `${KIND[r.kind].label}${magnitude(r) ? ` ${magnitude(r)}` : ""}: ${r.city || r.county}, ${r.st}`,
        ),
        c.t.accent,
        6,
      ),
    );
  const far = items.filter((w) =>
    w.states?.some((x) => x === "AK" || x === "HI"),
  ).length;
  if (far) c.chips([["Alaska and Hawaii, not on the map", `${far} alerts`]]);
  return c.finish(
    `NWS alerts (api.weather.gov) and Local Storm Reports (Iowa Environmental Mesonet). Reports are unverified until surveyed. ${SITE}`,
  );
}
