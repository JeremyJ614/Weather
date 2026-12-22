import { unproject } from "@/lib/map/usAlbers";
import type { FC, Feat } from "./geoWork";

/**
 * W2/W5/W10: a national map's own drawing (the page's SVG, 975×610 Albers canvas) read as real
 * map geometry, so a basemap draws it natively: sharp at every zoom, no picture to warp, and
 * labels as map text that never goes missing. Polygons and lines are geographic; dots and labels
 * keep their screen size (markers). Anything a map layer can't show (rasters) returns null and
 * the caller falls back to the picture.
 */
export type SvgGeo = {
  fills: FC;
  hatch: FC;
  lines: FC;
  dots: FC;
  labels: FC;
};

type Pt = [number, number];
type M = DOMMatrix;

const pf = (v: string) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 1;
};
const r5 = (n: number) => Math.round(n * 1e5) / 1e5;
const geoPt = (x: number, y: number): Pt => {
  const g = unproject(x, y);
  return [r5(g.lon), r5(g.lat)];
};
const apply = (m: M, x: number, y: number): Pt => [
  m.a * x + m.c * y + m.e,
  m.b * x + m.d * y + m.f,
];
const scaleOf = (m: M) => Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1;

const NUM = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
const SEG = /([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g;

/** Any SVG path as polylines in its own user space (curves and arcs flattened). */
export function flatten(d: string): { pts: Pt[]; closed: boolean }[] {
  const out: { pts: Pt[]; closed: boolean }[] = [];
  let cur: Pt[] = [];
  let x = 0,
    y = 0,
    sx = 0,
    sy = 0,
    cx = 0,
    cy = 0,
    prev = "";
  const flush = (closed: boolean) => {
    if (cur.length > 1) out.push({ pts: cur, closed });
    cur = [];
  };
  const to = (nx: number, ny: number) => {
    x = nx;
    y = ny;
    cur.push([x, y]);
  };
  const cubic = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    ex: number,
    ey: number,
  ) => {
    const x0 = x,
      y0 = y;
    for (let i = 1; i <= 8; i++) {
      const t = i / 8,
        u = 1 - t;
      to(
        u * u * u * x0 +
          3 * u * u * t * x1 +
          3 * u * t * t * x2 +
          t * t * t * ex,
        u * u * u * y0 +
          3 * u * u * t * y1 +
          3 * u * t * t * y2 +
          t * t * t * ey,
      );
    }
    cx = x2;
    cy = y2;
  };
  const quad = (x1: number, y1: number, ex: number, ey: number) => {
    const x0 = x,
      y0 = y;
    for (let i = 1; i <= 6; i++) {
      const t = i / 6,
        u = 1 - t;
      to(
        u * u * x0 + 2 * u * t * x1 + t * t * ex,
        u * u * y0 + 2 * u * t * y1 + t * t * ey,
      );
    }
    cx = x1;
    cy = y1;
  };
  const arc = (
    rx: number,
    ry: number,
    rot: number,
    large: number,
    sweep: number,
    ex: number,
    ey: number,
  ) => {
    if (!rx || !ry) return to(ex, ey);
    const phi = (rot * Math.PI) / 180;
    const cp = Math.cos(phi),
      sp = Math.sin(phi);
    const dx = (x - ex) / 2,
      dy = (y - ey) / 2;
    const x1 = cp * dx + sp * dy,
      y1 = -sp * dx + cp * dy;
    rx = Math.abs(rx);
    ry = Math.abs(ry);
    const l = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
    if (l > 1) {
      rx *= Math.sqrt(l);
      ry *= Math.sqrt(l);
    }
    const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
    const k =
      (large === sweep ? -1 : 1) *
      Math.sqrt(Math.max(0, num / (rx * rx * y1 * y1 + ry * ry * x1 * x1)));
    const ccx = (k * rx * y1) / ry,
      ccy = (-k * ry * x1) / rx;
    const mx = cp * ccx - sp * ccy + (x + ex) / 2,
      my = sp * ccx + cp * ccy + (y + ey) / 2;
    const ang = (ux: number, uy: number, vx: number, vy: number) =>
      Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    const t1 = ang(1, 0, (x1 - ccx) / rx, (y1 - ccy) / ry);
    let dt = ang(
      (x1 - ccx) / rx,
      (y1 - ccy) / ry,
      (-x1 - ccx) / rx,
      (-y1 - ccy) / ry,
    );
    if (!sweep && dt > 0) dt -= 2 * Math.PI;
    if (sweep && dt < 0) dt += 2 * Math.PI;
    const n = Math.max(4, Math.ceil(Math.abs(dt) / 0.3));
    for (let i = 1; i <= n; i++) {
      const t = t1 + (dt * i) / n;
      to(
        mx + rx * Math.cos(t) * cp - ry * Math.sin(t) * sp,
        my + rx * Math.cos(t) * sp + ry * Math.sin(t) * cp,
      );
    }
  };
  SEG.lastIndex = 0;
  for (let m = SEG.exec(d); m; m = SEG.exec(d)) {
    const c = m[1];
    const a = (m[2].match(NUM) ?? []).map(Number);
    const rel = c === c.toLowerCase();
    const C = c.toUpperCase();
    const ox = () => (rel ? x : 0),
      oy = () => (rel ? y : 0);
    if (C === "Z") {
      if (cur.length) cur.push([sx, sy]);
      flush(true);
      x = sx;
      y = sy;
      cur = [[x, y]];
      prev = C;
      continue;
    }
    let i = 0;
    const step: Record<string, number> = {
      M: 2,
      L: 2,
      H: 1,
      V: 1,
      C: 6,
      S: 4,
      Q: 4,
      T: 2,
      A: 7,
    };
    const n = step[C] ?? 2;
    while (i + n <= a.length || (i === 0 && n === 0)) {
      const p = a.slice(i, i + n);
      if (C === "M") {
        if (i === 0) {
          flush(false);
          x = p[0] + ox();
          y = p[1] + oy();
          sx = x;
          sy = y;
          cur = [[x, y]];
        } else to(p[0] + ox(), p[1] + oy());
      } else if (C === "L") to(p[0] + ox(), p[1] + oy());
      else if (C === "H") to(p[0] + ox(), y);
      else if (C === "V") to(x, p[0] + oy());
      else if (C === "C") {
        const b = [ox(), oy()];
        cubic(
          p[0] + b[0],
          p[1] + b[1],
          p[2] + b[0],
          p[3] + b[1],
          p[4] + b[0],
          p[5] + b[1],
        );
      } else if (C === "S") {
        const b = [ox(), oy()];
        const rx = prev === "C" || prev === "S" ? 2 * x - cx : x;
        const ry = prev === "C" || prev === "S" ? 2 * y - cy : y;
        cubic(rx, ry, p[0] + b[0], p[1] + b[1], p[2] + b[0], p[3] + b[1]);
      } else if (C === "Q") {
        const b = [ox(), oy()];
        quad(p[0] + b[0], p[1] + b[1], p[2] + b[0], p[3] + b[1]);
      } else if (C === "T") {
        const rx = prev === "Q" || prev === "T" ? 2 * x - cx : x;
        const ry = prev === "Q" || prev === "T" ? 2 * y - cy : y;
        quad(rx, ry, p[0] + ox(), p[1] + oy());
      } else if (C === "A")
        arc(p[0], p[1], p[2], p[3], p[4], p[5] + ox(), p[6] + oy());
      prev = C;
      i += n;
    }
  }
  flush(false);
  return out;
}

const feat = (
  type: Feat["geometry"]["type"] | "Point",
  coordinates: unknown,
  properties: Record<string, string | number>,
): Feat =>
  ({ type: "Feature", properties, geometry: { type, coordinates } }) as Feat;

const SKIP = new Set([
  "defs",
  "clipPath",
  "mask",
  "pattern",
  "linearGradient",
  "radialGradient",
  "title",
  "desc",
  "style",
  "filter",
  "marker",
  "symbol",
]);
const SHAPES = new Set([
  "path",
  "line",
  "polyline",
  "polygon",
  "circle",
  "ellipse",
  "rect",
  "text",
  "g",
  "a",
]);

/** A paint value as a color, or the pattern / gradient it points at. */
function paintOf(
  v: string,
  root: SVGSVGElement,
): { color: string; hatch?: boolean } | null {
  if (!v || v === "none" || v === "transparent") return null;
  const u = /url\(["']?#([^"')]+)["']?\)/.exec(v);
  if (!u)
    return /rgba?\(\s*0,\s*0,\s*0,\s*0\s*\)/.test(v) ? null : { color: v };
  const ref = root.querySelector(`[id="${CSS.escape(u[1])}"]`);
  if (!ref) return null;
  if (ref.tagName === "pattern") return { color: "#000", hatch: true };
  const stop = ref.querySelector("stop");
  const c = stop ? getComputedStyle(stop).getPropertyValue("stop-color") : "";
  return c ? { color: c } : null;
}

/**
 * Reads the page's layers (`[data-layer]` groups) of the live SVG. `k` is screen pixels per canvas
 * unit at the national view, so markers and labels keep the size they have on the flat map.
 */
export function svgToGeo(svg: SVGSVGElement, k: number): SvgGeo | null {
  const fills: Feat[] = [];
  const hatch: Feat[] = [];
  const lines: Feat[] = [];
  const dots: Feat[] = [];
  const labels: Feat[] = [];
  let failed = false;
  // Canvas units whatever size (or zoom) the drawing is on screen: a small flat map read as it
  // stood put every shape hundreds of miles northwest on the share picture.
  const toCanvas = svg.getScreenCTM()?.inverse();
  const halo = new WeakMap<Element, { c: string }>();

  const walk = (el: Element, op: number) => {
    if (failed) return;
    const tag = el.tagName;
    if (SKIP.has(tag)) return;
    if (!SHAPES.has(tag)) {
      if (
        tag === "image" ||
        tag === "foreignObject" ||
        tag === "use" ||
        tag === "canvas"
      )
        failed = true;
      return;
    }
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") return;
    const o = op * pf(cs.opacity);
    if (o <= 0.01) return;
    if (tag === "g" || tag === "a") {
      // A marker's label: a box with a text in the same group becomes the text's halo.
      const kids = [...el.children];
      const t = kids.find((c) => c.tagName === "text");
      const box = kids.find((c) => c.tagName === "rect");
      if (t && box) {
        const f = paintOf(getComputedStyle(box).fill, svg);
        if (f) halo.set(t, { c: f.color });
        halo.set(box, { c: "" });
      }
      for (const c of kids) walk(c, o);
      return;
    }
    if (halo.get(el)?.c === "") return;
    const at = (el as SVGGraphicsElement).getScreenCTM();
    if (!at) return;
    const m = toCanvas ? toCanvas.multiply(at) : at;
    const sc = scaleOf(m);
    const fill = paintOf(cs.fill, svg);
    const stroke = paintOf(cs.stroke, svg);
    const fo = o * pf(cs.fillOpacity);
    const so = o * pf(cs.strokeOpacity);
    const sw = (parseFloat(cs.strokeWidth) || 0) * sc;
    const dash = cs.strokeDasharray && cs.strokeDasharray !== "none" ? 1 : 0;
    const lineProps = {
      c: stroke?.color ?? "#fff",
      o: so,
      w: Math.min(8, Math.max(0.6, sw * k)),
      dash,
      // A soft glow under an outline (`data-glow` on the SVG path) is blurred on the map.
      bl: el.hasAttribute("data-glow") ? 1 : 0,
    };
    const num = (n: string) => parseFloat(el.getAttribute(n) ?? "0") || 0;

    if (tag === "text") {
      const t = (el.textContent ?? "").trim();
      if (!t || !fill) return;
      const at = apply(m, num("x"), num("y"));
      // Anchor on the marker this label belongs to, so it stays beside it at every zoom.
      const g = el.parentElement?.closest(
        "g[transform]",
      ) as SVGGraphicsElement | null;
      const gs = g?.getScreenCTM();
      const gm = gs && toCanvas ? toCanvas.multiply(gs) : gs;
      const base = gm ? apply(gm, 0, 0) : at;
      const size = Math.max(
        10,
        Math.min(22, (parseFloat(cs.fontSize) || 11) * sc * k),
      );
      const ta =
        cs.textAnchor === "middle"
          ? "center"
          : cs.textAnchor === "end"
            ? "right"
            : "left";
      const h = halo.get(el);
      labels.push(
        feat("Point", geoPt(base[0], base[1]), {
          t,
          c: fill.color,
          o: fo,
          z: size,
          a: ta,
          // text-offset is in ems; SVG text sits on its baseline, map text on its middle.
          off: [
            r5(((at[0] - base[0]) * k) / size),
            r5(((at[1] - base[1]) * k) / size - 0.32),
          ] as unknown as number,
          // A text's own stroke (paint-order halo) wins over the default halo.
          h: h?.c || (stroke && sw ? stroke.color : "") || "rgba(5,7,12,0.85)",
          hw: h ? 4 : stroke && sw ? Math.min(4, (sw * k) / 2 + 1) : 1.6,
          ho: stroke && sw && !h ? so : 1,
          wt: parseInt(cs.fontWeight) >= 600 ? 1 : 0,
          // The page's real font, so the map draws the label in it (svgLayers).
          ff: cs.fontFamily,
          fw: cs.fontWeight,
          ls: parseFloat(cs.letterSpacing) * sc * k || 0,
        }),
      );
      return;
    }
    if (tag === "circle" || tag === "ellipse") {
      const c = apply(m, num("cx"), num("cy"));
      const r =
        (tag === "circle" ? num("r") : (num("rx") + num("ry")) / 2) * sc;
      if (!r) return;
      // Big circles are areas (a range ring); small ones are markers.
      if (r * k > 40) {
        const ring: Pt[] = [];
        for (let i = 0; i <= 48; i++) {
          const a = (i / 48) * Math.PI * 2;
          ring.push(geoPt(c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)));
        }
        if (fill)
          fills.push(feat("MultiPolygon", [[ring]], { f: fill.color, o: fo }));
        if (stroke && sw)
          lines.push(feat("MultiLineString", [ring], lineProps));
        return;
      }
      dots.push(
        feat("Point", geoPt(c[0], c[1]), {
          r: Math.max(1, r * k),
          f: fill?.color ?? "#000",
          fo: fill ? fo : 0,
          s: stroke?.color ?? "#000",
          so: stroke ? so : 0,
          sw: stroke ? Math.max(0.5, sw * k) : 0,
        }),
      );
      return;
    }
    let parts: { pts: Pt[]; closed: boolean }[] = [];
    if (tag === "path") parts = flatten(el.getAttribute("d") ?? "");
    else if (tag === "line")
      parts = [
        {
          pts: [
            [num("x1"), num("y1")],
            [num("x2"), num("y2")],
          ],
          closed: false,
        },
      ];
    else if (tag === "rect") {
      const x = num("x"),
        y = num("y"),
        w = num("width"),
        h = num("height");
      if (!w || !h) return;
      parts = [
        {
          pts: [
            [x, y],
            [x + w, y],
            [x + w, y + h],
            [x, y + h],
            [x, y],
          ],
          closed: true,
        },
      ];
    } else if (tag === "polyline" || tag === "polygon") {
      const n = (el.getAttribute("points")?.match(NUM) ?? []).map(Number);
      const pts: Pt[] = [];
      for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]);
      if (tag === "polygon" && pts.length) pts.push(pts[0]);
      parts = [{ pts, closed: tag === "polygon" }];
    }
    const geo = parts
      .filter((p) => p.pts.length > 1)
      .map((p) => ({
        closed: p.closed,
        pts: p.pts.map(([x, y]) => apply(m, x, y)).map(([x, y]) => geoPt(x, y)),
      }));
    if (!geo.length) return;
    if (fill && tag !== "line" && tag !== "polyline") {
      const rings = geo.filter((p) => p.pts.length > 2);
      // Ring winding decides holes in SVG; on the map each ring stands alone, which is right for
      // the outlooks' nested contours (each level is its own shape).
      const poly = rings.map((r) => {
        const ring = r.pts;
        const a = ring[0],
          b = ring[ring.length - 1];
        return [a[0] === b[0] && a[1] === b[1] ? ring : [...ring, a]];
      });
      if (poly.length)
        (fill.hatch ? hatch : fills).push(
          feat(
            "MultiPolygon",
            poly,
            fill.hatch ? { o: fo } : { f: fill.color, o: fo },
          ),
        );
    }
    if (stroke && sw > 0)
      lines.push(
        feat(
          "MultiLineString",
          geo.map((p) => p.pts),
          lineProps,
        ),
      );
  };

  for (const layer of svg.querySelectorAll("[data-layer]"))
    for (const c of layer.children) walk(c, 1);
  if (failed) return null;
  const fc = (f: Feat[]): FC => ({ type: "FeatureCollection", features: f });
  return {
    fills: fc(fills),
    hatch: fc(hatch),
    lines: fc(lines),
    dots: fc(dots),
    labels: fc(labels),
  };
}
