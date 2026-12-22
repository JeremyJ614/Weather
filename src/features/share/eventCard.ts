import { grab, settled, sharpen } from "@/features/map/snapshot";
import type { AnyMap } from "@/features/map/WeatherMap";
import { lit } from "@/lib/colors/lit";
import type { EarthEvent, Kind } from "@/lib/earth/watch";
import { card, type Card, type Tile, stamp } from "./card";

/**
 * Earth Watch's share picture for the event that is open (W9): the globe close up on it with the
 * storm's track, a small globe that shows where on Earth it is, its level on the five-step scale,
 * its numbers, and for a storm the winds it is forecast to have. Loaded when someone taps Share.
 */
const COUNTED: Record<Kind, [string, string]> = {
  cyclone: ["tropical cyclone", "tropical cyclones"],
  flood: ["flood", "floods"],
  fire: ["wildfire", "wildfires"],
  volcano: ["volcano", "volcanoes"],
  dust: ["dust storm", "dust storms"],
  ice: ["ice report", "ice reports"],
  quake: ["earthquake", "earthquakes"],
  drought: ["drought", "droughts"],
};
type Loose = Record<string, (...a: unknown[]) => unknown>;
const RAD = Math.PI / 180;
const wrapLon = (d: number) => ((d + 540) % 360) - 180;

/** "14.2°N 121.0°E" */
export const coords = (lat: number, lon: number) =>
  `${Math.abs(lat).toFixed(1)}°${lat < 0 ? "S" : "N"} ${Math.abs(wrapLon(lon)).toFixed(1)}°${wrapLon(lon) < 0 ? "W" : "E"}`;

/** A whole polar sea's ice, not one iceberg. */
const polar = (e: EarthEvent) => e.id.startsWith("ice-");

/**
 * Where to look and how close: a storm with the path ahead of it, a polar sea's whole ice cap
 * (`wide`: the shorter side of the map on screen), anything else from nearby.
 */
export function eventView(e: EarthEvent, wide = 412) {
  // A globe is drawn bigger the nearer its middle is to a pole, so the zoom has to give that back.
  if (polar(e))
    return {
      center: [e.lon, Math.sign(e.lat) * 72],
      zoom: Math.log2((4.1 * Math.cos(72 * RAD) * wide) / 412),
    };
  const path = [...(e.track ?? []).slice(-6), ...(e.forecast ?? [])];
  const dx = path.map(([lon]) => wrapLon(lon - e.lon));
  const dy = path.map(([, lat]) => lat - e.lat);
  const x0 = Math.min(0, ...dx);
  const x1 = Math.max(0, ...dx);
  const y0 = Math.min(0, ...dy);
  const y1 = Math.max(0, ...dy);
  const span = Math.max((x1 - x0) * Math.cos(e.lat * RAD), y1 - y0, 1);
  return {
    center: [wrapLon(e.lon + (x0 + x1) / 2), e.lat + (y0 + y1) / 2],
    zoom: path.length
      ? Math.max(2.4, Math.min(4.4, Math.log2(300 / (span * 1.9))))
      : 4,
  };
}

/** The live globe moved onto the event for the picture, then put back exactly where it was. */
async function closeUp(map: AnyMap, e: EarthEvent) {
  const m = map as unknown as Loose;
  const was = {
    center: m.getCenter(),
    zoom: m.getZoom(),
    bearing: m.getBearing(),
    pitch: m.getPitch(),
  };
  const undo = sharpen(map);
  // Sea ice is pictured as sea ice: the weather satellites barely see the poles.
  const swapped: [string, unknown][] = [];
  if (polar(e))
    for (const l of (m.getStyle() as { layers: { id: string }[] }).layers) {
      const want = /^(clouds|ir|radar|rain|airmass)-/.test(l.id)
        ? "none"
        : l.id === "ice-0"
          ? "visible"
          : null;
      if (!want) continue;
      swapped.push([l.id, m.getLayoutProperty(l.id, "visibility")]);
      m.setLayoutProperty(l.id, "visibility", want);
    }
  try {
    m.stop();
    const box = map.getCanvas();
    m.jumpTo({
      ...eventView(e, Math.min(box.clientWidth, box.clientHeight)),
      bearing: 0,
      pitch: 0,
    });
    await settled(map, 9000);
    const shot = await grab(map);
    const k = shot.width / Math.max(1, map.getCanvas().clientWidth);
    const at = m.project([e.lon, e.lat]) as { x: number; y: number };
    return { shot, at: { x: at.x * k, y: at.y * k } };
  } finally {
    undo();
    for (const [id, v] of swapped)
      m.setLayoutProperty(id, "visibility", v ?? "visible");
    m.jumpTo(was);
  }
}

let dotsP: Promise<Int16Array | null> | null = null;
/** The land as dots, [lat, lon] in hundredths of a degree (the site's globes share this file). */
const landDots = () =>
  (dotsP ??= fetch("/globe/land_dots.json")
    .then((r) => r.json())
    .then(
      (d: { b64: string }) =>
        new Int16Array(
          Uint8Array.from(atob(d.b64), (c) => c.charCodeAt(0)).buffer,
        ),
    )
    .catch(() => null));

/** A small globe turned to the event, with a light on it. */
async function locator(
  c: Card,
  x: number,
  y: number,
  r: number,
  e: EarthEvent,
  color: string,
) {
  const dots = await landDots();
  const g = c.g;
  const lat0 = Math.max(-55, Math.min(55, e.lat)) * RAD;
  // Turned a little past the event, so it reads as a place on a ball and not a bull's-eye.
  const lon0 = (e.lon - 14) * RAD;
  const at = (lat: number, lon: number) => {
    const p = lat * RAD;
    const l = lon * RAD - lon0;
    const front =
      Math.sin(lat0) * Math.sin(p) + Math.cos(lat0) * Math.cos(p) * Math.cos(l);
    return {
      x: x + r * Math.cos(p) * Math.sin(l),
      y:
        y -
        r *
          (Math.cos(lat0) * Math.sin(p) -
            Math.sin(lat0) * Math.cos(p) * Math.cos(l)),
      front,
    };
  };
  g.save();
  c.glow(30, color);
  g.fillStyle = "#070b18";
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.restore();
  const sea = g.createRadialGradient(
    x - r * 0.35,
    y - r * 0.4,
    r * 0.1,
    x,
    y,
    r,
  );
  sea.addColorStop(0, "#23365f");
  sea.addColorStop(0.6, "#101a36");
  sea.addColorStop(1, "#060912");
  g.fillStyle = sea;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#c9d6f2";
  if (dots)
    for (let i = 0; i < dots.length; i += 2) {
      const p = at(dots[i] / 100, dots[i + 1] / 100);
      if (p.front <= 0.03) continue;
      g.globalAlpha = 0.25 + p.front * 0.6;
      g.fillRect(p.x - 0.7, p.y - 0.7, 1.4, 1.4);
    }
  g.globalAlpha = 1;
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.stroke();
  const p = at(e.lat, e.lon);
  c.glow(18, color);
  g.fillStyle = color;
  g.beginPath();
  g.arc(p.x, p.y, 6, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 2.5;
  g.beginPath();
  g.arc(p.x, p.y, 13, 0, Math.PI * 2);
  g.stroke();
  c.reset();
}

/** The part of the shot around the event, in the frame's shape, and where the event sits in it. */
function crop(shot: HTMLCanvasElement, at: { x: number; y: number }) {
  const shape = 1.12; // width over height
  const w = Math.min(shot.width, shot.height * shape);
  const h = Math.min(shot.height, w / shape);
  // The picture is centered on the view (it holds the whole path); it moves only if the event
  // itself would fall outside.
  const keep = (mid: number, size: number, full: number, p: number) => {
    const m = size * 0.16;
    const lo = p + m - size;
    const hi = p - m;
    return Math.max(0, Math.min(full - size, Math.min(hi, Math.max(lo, mid))));
  };
  const x = keep((shot.width - w) / 2, w, shot.width, at.x);
  const y = keep((shot.height - h) / 2, h, shot.height, at.y);
  return { x, y, w, h };
}

const day = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      })
    : null;

/** The winds ahead as bars, one per forecast time, in each strength's own color. */
function winds(c: Card, list: NonNullable<EarthEvent["winds"]>, tone: string) {
  const g = c.g;
  const H = 190;
  const n = list.length;
  const gap = 14;
  const w = Math.min(130, (c.w - gap * (n - 1)) / n);
  const x0 = c.x + (c.w - (w * n + gap * (n - 1))) / 2;
  const top = Math.max(74, ...list.map((p) => p.mph));
  const base = c.y + H;
  const hurricane = base - (74 / top) * (H - 34);
  g.strokeStyle = c.t.muted;
  g.globalAlpha = 0.55;
  g.lineWidth = 1.5;
  g.setLineDash([7, 7]);
  g.beginPath();
  g.moveTo(c.x, hurricane);
  g.lineTo(c.x + c.w, hurricane);
  g.stroke();
  g.setLineDash([]);
  g.globalAlpha = 1;
  list.forEach((p, i) => {
    const x = x0 + i * (w + gap);
    const h = Math.max(8, (p.mph / top) * (H - 34));
    const grad = g.createLinearGradient(0, base - h, 0, base);
    grad.addColorStop(0, tone);
    grad.addColorStop(1, "rgba(255,255,255,0.06)");
    g.fillStyle = grad;
    g.globalAlpha = 0.55 + 0.45 * (p.mph / top);
    c.rr(x, base - h, w, h, 10);
    g.fill();
    g.globalAlpha = 1;
    g.textAlign = "center";
    c.font(800, 24, true);
    g.fillStyle = c.t.text;
    g.fillText(String(p.mph), x + w / 2, base - h - 10);
    c.font(600, 16);
    g.fillStyle = c.t.muted;
    g.fillText(
      p.h === 0
        ? "Now"
        : p.h % 24
          ? `+${p.h} h`
          : `+${p.h / 24} ${p.h === 24 ? "day" : "days"}`,
      x + w / 2,
      base + 28,
    );
  });
  c.reset();
  c.y = base + 48;
  c.text(
    `Highest winds in mph${top >= 74 ? "; the dashed line is hurricane strength, 74 mph" : ""}.`,
    { size: 18, color: c.t.muted },
  );
}

export async function eventCard(o: {
  map: AnyMap;
  event: EarthEvent;
  kind: { label: string; color: string };
  levels: { label: string; color: string }[];
  /** The layers on the globe ("Satellite", "Wind"). */
  layers: string[];
  /** What else is going on, for the closing line. */
  others: { id: Kind; n: number; color: string }[];
  /** Only the close-up, with the event marked and named (W18). */
  plain: boolean;
}) {
  const e = o.event;
  const tone = lit(o.kind.color);
  const lv = o.levels[e.level - 1];
  const { shot, at } = await closeUp(o.map, e);
  const c = await card(
    "Earth Watch",
    [o.kind.label, e.place || coords(e.lat, e.lon)].join(" · "),
    tone,
    o.plain && [
      e.title,
      [
        o.kind.label,
        e.place || coords(e.lat, e.lon),
        e.updated ? stamp(new Date(e.updated)) : stamp(),
      ].join(" · "),
    ],
  );
  c.hero({
    frac: e.level / o.levels.length,
    color: lv?.color ?? tone,
    big: String(e.level),
    small: `of ${o.levels.length}`,
    kicker: `${lv?.label ?? ""} event`,
    name: e.title,
    // The page's line about its own track lines isn't about this picture.
    body: e.story.replace(/ The (solid )?line .*$/, ""),
  });

  // The close-up, a mark on the event, and the little globe over its corner.
  const box = crop(shot, at);
  const f = c.frame(
    await createImageBitmap(
      shot,
      Math.round(box.x),
      Math.round(box.y),
      Math.round(box.w),
      Math.round(box.h),
    ),
    900,
  );
  const g = c.g;
  const k = f.w / box.w;
  const px = f.x + (at.x - box.x) * k;
  const py = f.y + (at.y - box.y) * k;
  if (!polar(e)) {
    g.strokeStyle = tone;
    for (const [r, a, w] of [
      [38, 0.95, 4],
      [56, 0.5, 3],
      [78, 0.22, 2.5],
    ]) {
      g.globalAlpha = a;
      g.lineWidth = w;
      c.glow(16, tone);
      g.beginPath();
      g.arc(px, py, r, 0, Math.PI * 2);
      g.stroke();
    }
    c.reset();
    // Its name on a plate beside it, on whichever side has room.
    c.font(800, 25, true);
    const name = c.wrap(e.title, 330).slice(0, 2);
    const sub = e.stats[0] ? `${e.stats[0].label}: ${e.stats[0].value}` : "";
    const nw = Math.max(...name.map((l) => g.measureText(l).width));
    c.font(600, 18);
    const pw = Math.max(nw, sub ? g.measureText(sub).width : 0) + 36;
    const ph = name.length * 30 + (sub ? 26 : 0) + 22;
    const right = px + 96 + pw < f.x + f.w - 14;
    const bx = right ? px + 92 : Math.max(f.x + 14, px - 92 - pw);
    const by = Math.max(f.y + 14, Math.min(f.y + f.h - ph - 14, py - ph / 2));
    g.strokeStyle = tone;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(right ? px + 40 : px - 40, py);
    g.lineTo(right ? bx : bx + pw, py);
    g.stroke();
    g.fillStyle = "rgba(6,8,16,0.86)";
    c.rr(bx, by, pw, ph, 14);
    g.fill();
    g.stroke();
    c.font(800, 25, true);
    g.fillStyle = "#ffffff";
    name.forEach((l, i) => g.fillText(l, bx + 18, by + 34 + i * 30));
    if (sub) {
      c.font(600, 18);
      g.fillStyle = tone;
      g.fillText(sub, bx + 18, by + ph - 16);
    }
  }
  if (o.plain) return c.finish("");
  const low = py > f.y + f.h * 0.55 && px > f.x + f.w * 0.55;
  await locator(
    c,
    f.x + f.w - 116,
    low ? f.y + 116 : f.y + f.h - 116,
    92,
    e,
    tone,
  );

  c.label("How big it is", c.t.muted, "center");
  c.levels(o.levels, lv?.label ?? null);

  const tiles: Tile[] = e.stats.slice(0, 6).map((x, i) => ({
    k: x.label,
    v: x.value,
    color: i ? undefined : o.kind.color,
  }));
  const extra: Tile[] = [
    ...(polar(e) ? [] : [{ k: "Where", v: coords(e.lat, e.lon) }]),
    ...(e.started ? [{ k: "Since", v: day(e.started)! }] : []),
    ...(e.updated ? [{ k: "Updated", v: day(e.updated)! }] : []),
  ];
  while (extra.length && (tiles.length < 3 || tiles.length % 3))
    tiles.push(extra.shift()!);
  c.tiles(tiles, tiles.length === 4 || tiles.length === 2 ? 2 : 3);

  if (e.winds && e.winds.length > 1)
    c.panel("Its winds in the days ahead", null, () =>
      winds(c, e.winds!, tone),
    );
  const others = o.others.filter((x) => x.n > 0).slice(0, 6);
  if (others.length) {
    c.label("Also on Earth right now", c.t.muted, "center");
    c.legend(
      others.map((x) => [
        `${x.n} ${COUNTED[x.id][x.n === 1 ? 0 : 1]}`,
        x.color,
      ]),
    );
  }
  return c.finish(
    `Event from ${e.source.name}. ${o.layers.length ? "Map from NASA and NOAA. " : ""}weather.sswx.space/earth-watch`,
  );
}
