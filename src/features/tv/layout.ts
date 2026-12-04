import { SLOTS, SLOT_BY_ID, type SlotId } from "@/lib/tv/settings";

/**
 * Widget spots that stay clear of the screen's data (Fix list #44, 3rd round, 1D). The TV
 * measures what each screen draws (cards, lists, labels, the title) and moves a widget whose
 * set spot is covered, or already taken by another widget, to the first free spot in the
 * shape's order. Widgets dragged by hand stay exactly where they were put.
 */
export type Box = { x: number; y: number; w: number; h: number };

const area = (a: Box) => Math.max(0, a.w) * Math.max(0, a.h);
function cut(a: Box, b: Box) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}
const grow = (a: Box, by: number): Box => ({
  x: a.x - by,
  y: a.y - by,
  w: a.w + by * 2,
  h: a.h + by * 2,
});

/** A widget of w×h anchored at a spot, in the layer's pixels. */
export function boxAt(
  slot: SlotId,
  w: number,
  h: number,
  lw: number,
  lh: number,
): Box {
  const s = SLOT_BY_ID.get(slot)!;
  return {
    x: (lw * s.x) / 100 - (w * s.x) / 100,
    y: (lh * s.y) / 100 - (h * s.y) / 100,
    w,
    h,
  };
}

/**
 * What a screen shows that a widget shouldn't cover: every element holding text or a picture,
 * in the layer's pixels. Backdrops (anything over 45% of the picture) don't count: the map and
 * full screen art are meant to sit under widgets.
 */
export function busyBoxes(roots: (Element | null)[], layer: DOMRect): Box[] {
  const out: Box[] = [];
  const big = layer.width * layer.height * 0.45;
  const add = (el: Element) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    const b = {
      x: r.left - layer.left,
      y: r.top - layer.top,
      w: r.width,
      h: r.height,
    };
    if (area(b) > big) return;
    out.push(b);
  };
  for (const root of roots) {
    if (!root) continue;
    for (const el of root.querySelectorAll("*")) {
      if (el.closest("[data-tv-widget]")) continue;
      if (/^(IMG|SVG|CANVAS|VIDEO)$/i.test(el.tagName)) {
        add(el);
        continue;
      }
      for (const n of el.childNodes)
        if (n.nodeType === 3 && n.textContent?.trim()) {
          add(el);
          break;
        }
    }
  }
  return out;
}

/** How much of a spot is covered: by the screen's data, by widgets (counted four times), or off
 * the picture. Zero means the spot is clear. */
export function costAt(
  slot: SlotId,
  w: number,
  h: number,
  busy: Box[],
  placed: Box[],
  lw: number,
  lh: number,
) {
  const b = grow(boxAt(slot, w, h, lw, lh), Math.min(lw, lh) * 0.012);
  const off = area(b) - cut(b, { x: 0, y: 0, w: lw, h: lh });
  return (
    busy.reduce((a, x) => a + cut(b, x), 0) +
    placed.reduce((a, x) => a + cut(b, x) * 4, 0) +
    Math.max(0, off - area(b) * 0.04) * 2
  );
}

export type Want = {
  id: string;
  /** A set spot (movable) or null (dragged by hand: stays put). */
  slot: SlotId | null;
  /** Its box where it is now. */
  box: Box;
};

/**
 * Picks each widget's spot, in order (the first keeps its own spot when it can). A spot is free
 * when nothing busy and no widget already placed overlaps it; with none free, the least covered
 * spot wins. Returns the spot each movable widget ends up on.
 */
export function solve(
  wants: Want[],
  busy: Box[],
  order: SlotId[],
  lw: number,
  lh: number,
): Record<string, SlotId> {
  const placed: Box[] = wants.filter((w) => !w.slot).map((w) => w.box);
  const out: Record<string, SlotId> = {};
  const taken = new Set<SlotId>();
  for (const w of wants) {
    if (!w.slot) continue;
    const tries = [w.slot, ...order.filter((x) => x !== w.slot)];
    let best = w.slot;
    let cost = Infinity;
    for (const slot of tries) {
      if (taken.has(slot)) continue;
      const c = costAt(slot, w.box.w, w.box.h, busy, placed, lw, lh);
      if (c < cost) {
        cost = c;
        best = slot;
      }
      if (c === 0) break;
    }
    out[w.id] = best;
    taken.add(best);
    placed.push(boxAt(best, w.box.w, w.box.h, lw, lh));
  }
  return out;
}

/** Spot the nearest set spot to a point (percent), if it is close enough to snap to. */
export function snapTo(x: number, y: number): SlotId | null {
  let best: SlotId | null = null;
  let bd = 9;
  for (const s of SLOTS) {
    const d = Math.hypot(s.x - x, (s.y - y) * 0.8);
    if (d < bd) {
      bd = d;
      best = s.id;
    }
  }
  return best;
}

/** The closest set spot to a point (percent), however far. */
export function nearest(x: number, y: number): SlotId {
  let best: SlotId = "tr";
  let bd = Infinity;
  for (const s of SLOTS) {
    const d = Math.hypot(s.x - x, (s.y - y) * 0.8);
    if (d < bd) {
      bd = d;
      best = s.id;
    }
  }
  return best;
}
