/** Which dashboard widgets show, in what order. Saved on this device (account sync in 62b). */
export const WIDGETS = [
  { id: "now", title: "Right now" },
  { id: "dial", title: "Storm Dial" },
  { id: "hourly", title: "Next 24 hours" },
  { id: "week", title: "7-day" },
  { id: "plume", title: "Forecast confidence" },
  { id: "spc", title: "SPC severe risk" },
  { id: "uv", title: "UV index" },
  { id: "sun", title: "Sunrise & sunset" },
  { id: "moon", title: "Moon phase" },
  { id: "wind", title: "Wind" },
  { id: "table", title: "Wind Table" },
  { id: "pressure", title: "Pressure trend" },
  { id: "feels", title: "Feels like" },
  { id: "dew", title: "Dew point & humidity" },
  { id: "aqi", title: "Air quality" },
  { id: "pollen", title: "Pollen" },
] as const;

export type WidgetId = (typeof WIDGETS)[number]["id"];
export type Layout = { order: WidgetId[]; hidden: WidgetId[] };

const ids = WIDGETS.map((w) => w.id) as WidgetId[];
export const DEFAULT_LAYOUT: Layout = { order: ids, hidden: [] };

/** Keeps known ids, drops unknown ones, and appends widgets added since the layout was saved. */
export function cleanLayout(v: unknown): Layout {
  const o = (v ?? {}) as Partial<Layout>;
  const known = (a: unknown) =>
    Array.isArray(a)
      ? a.filter((x): x is WidgetId => ids.includes(x as WidgetId))
      : [];
  const order = [...new Set(known(o.order))];
  // A widget added since the layout was saved goes in after the one before it in the default order.
  for (const id of ids) {
    if (order.includes(id)) continue;
    const before = ids
      .slice(0, ids.indexOf(id))
      .reverse()
      .find((x) => order.includes(x));
    order.splice(before ? order.indexOf(before) + 1 : order.length, 0, id);
  }
  return {
    order,
    hidden: [...new Set(known(o.hidden))],
  };
}

export function move(l: Layout, id: WidgetId, dir: -1 | 1): Layout {
  const visible = l.order.filter((i) => !l.hidden.includes(i));
  const at = visible.indexOf(id);
  const swap = visible[at + dir];
  if (at < 0 || !swap) return l;
  const order = [...l.order];
  const a = order.indexOf(id);
  const b = order.indexOf(swap);
  [order[a], order[b]] = [order[b], order[a]];
  return { ...l, order };
}

export const toggle = (l: Layout, id: WidgetId): Layout => ({
  ...l,
  hidden: l.hidden.includes(id)
    ? l.hidden.filter((i) => i !== id)
    : [...l.hidden, id],
});

const KEY = "sswx-dashboard";
let raw: string | null | undefined;
let cached: Layout = DEFAULT_LAYOUT;
export function readLayout(): Layout {
  let r: string | null = null;
  try {
    r = localStorage.getItem(KEY);
  } catch {
    return cached;
  }
  if (r !== raw) {
    raw = r;
    try {
      cached = r ? cleanLayout(JSON.parse(r)) : DEFAULT_LAYOUT;
    } catch {
      cached = DEFAULT_LAYOUT;
    }
  }
  return cached;
}
export function writeLayout(l: Layout) {
  try {
    localStorage.setItem(KEY, JSON.stringify(l));
  } catch {
    cached = l;
  }
  window.dispatchEvent(new Event(KEY));
}
export function subscribeLayout(cb: () => void) {
  window.addEventListener(KEY, cb);
  const onStorage = (e: StorageEvent) => e.key === KEY && cb();
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(KEY, cb);
    window.removeEventListener("storage", onStorage);
  };
}

/* W5-21: two saved boards, "Normal day" and "Storm day", switching by itself on SPC risk. */
export type Mode = "normal" | "storm" | "auto";
export type Boards = { normal: Layout; storm: Layout; mode: Mode };

const STORM_FIRST: WidgetId[] = [
  "spc",
  "now",
  "hourly",
  "wind",
  "plume",
  "pressure",
  "dew",
];
export const DEFAULT_BOARDS: Boards = {
  normal: DEFAULT_LAYOUT,
  storm: cleanLayout({
    order: STORM_FIRST,
    hidden: ["moon", "pollen", "uv", "sun"],
  }),
  mode: "auto",
};

export function cleanBoards(v: unknown): Boards {
  const o = (v ?? {}) as Partial<Record<keyof Boards, unknown>>;
  return {
    normal: o.normal ? cleanLayout(o.normal) : DEFAULT_BOARDS.normal,
    storm: o.storm ? cleanLayout(o.storm) : DEFAULT_BOARDS.storm,
    mode: o.mode === "normal" || o.mode === "storm" ? o.mode : "auto",
  };
}

/** SPC Day 1 categories that make it a storm day. */
export const stormy = (spc: string | null | undefined) =>
  spc === "SLGT" || spc === "ENH" || spc === "MDT" || spc === "HIGH";

/** Move a tile to a new place among the visible ones (drag and drop). */
export function reorder(l: Layout, id: WidgetId, to: number): Layout {
  const visible = l.order.filter((i) => !l.hidden.includes(i));
  const from = visible.indexOf(id);
  if (from < 0 || from === to) return l;
  const next = visible.filter((i) => i !== id);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, id);
  // Hidden tiles keep their slots after the visible ones.
  return {
    ...l,
    order: [...next, ...l.order.filter((i) => l.hidden.includes(i))],
  };
}

export const BOARDS_KEY = "sswx-dashboards";
let rawB: string | null | undefined;
let cachedB: Boards = DEFAULT_BOARDS;
export function readBoards(): Boards {
  let r: string | null = null;
  try {
    r = localStorage.getItem(BOARDS_KEY);
    // First run after this change: the one saved layout becomes the normal day board.
    if (r == null && localStorage.getItem(KEY) != null)
      r = JSON.stringify({ ...DEFAULT_BOARDS, normal: readLayout() });
  } catch {
    return cachedB;
  }
  if (r !== rawB) {
    rawB = r;
    try {
      cachedB = r ? cleanBoards(JSON.parse(r)) : DEFAULT_BOARDS;
    } catch {
      cachedB = DEFAULT_BOARDS;
    }
  }
  return cachedB;
}
export function writeBoards(b: Boards) {
  try {
    localStorage.setItem(BOARDS_KEY, JSON.stringify(b));
  } catch {
    cachedB = b;
  }
  window.dispatchEvent(new Event(BOARDS_KEY));
}
export function subscribeBoards(cb: () => void) {
  window.addEventListener(BOARDS_KEY, cb);
  const onStorage = (e: StorageEvent) => e.key === BOARDS_KEY && cb();
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(BOARDS_KEY, cb);
    window.removeEventListener("storage", onStorage);
  };
}
