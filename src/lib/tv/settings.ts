/**
 * Weather Center TV settings (Admin → Weather Center TV), stored in app_config "tv_settings".
 * Shared by the server (read and save) and the player (no heavy imports here).
 */

export const TV_SETTINGS_TAG = "tv-settings";

export const TRANSITIONS = [
  {
    id: "loader",
    label: "Split Loader",
    desc: "Two panels close softly over a pulsing loader, then glide open",
  },
  {
    id: "distortion",
    label: "Distortion Wave",
    desc: "A gold brand panel melts in and out through a WebGL displacement wave",
  },
  {
    id: "liquid",
    label: "Liquid RGB",
    desc: "A liquid front rises with an RGB split edge, then drains away",
  },
  {
    id: "section",
    label: "Title Card Slide",
    desc: "A title card slides up with the next screen's name, letters rising",
  },
  { id: "iris", label: "Iris", desc: "A glowing ring opens from the center" },
  {
    id: "blinds",
    label: "Blinds",
    desc: "Twelve panels flip shut and open in a wave",
  },
  {
    id: "radar",
    label: "Radar Sweep",
    desc: "A radar beam sweeps the screen clean",
  },
  {
    id: "sweep",
    label: "Gold Sweep",
    desc: "A diagonal light bar wipes the screen",
  },
  {
    id: "fade",
    label: "Dip to dark",
    desc: "A quick, quiet fade through black",
  },
] as const;
export type TransitionId = (typeof TRANSITIONS)[number]["id"];
export const isTransition = (v: unknown): v is TransitionId =>
  TRANSITIONS.some((t) => t.id === v);

export type SceneSetting = {
  id: string;
  on: boolean;
  /** Seconds on screen. */
  secs: number;
  /** Scene options (an engine id, a model and field, a place for the sounding ad...). */
  opt?: Record<string, string | number | boolean>;
};

export type TickerMessage = {
  id: string;
  /** Text with color marks: [#ff3b30]these words[/]. */
  text: string;
  badge?: { label: string; color: string };
  on: boolean;
};

export type SponsorItem = {
  id: string;
  kind: "logo" | "text";
  /** Public URL of the processed logo (logo items). */
  src?: string;
  name?: string;
  /** Text items: [#color]marks[/] work here too. */
  text?: string;
  on: boolean;
};

export type WidgetPos = {
  /** Left and top edge in percent of the screen. */
  x: number;
  y: number;
  /** 0.5 to 2.5 times the widget's normal size. */
  scale: number;
  hidden?: boolean;
};
export type WidgetSetting = {
  id: string;
  on: boolean;
  pos: WidgetPos;
  /** A different place (or hidden) on one screen. */
  per?: Record<string, WidgetPos>;
};

export type TvSettings = {
  v: 1;
  scenes: SceneSetting[];
  shuffle: boolean;
  transition: TransitionId | "mix";
  /** The transitions "mix" rotates through. */
  mix: TransitionId[];
  ticker: { messages: TickerMessage[]; alerts: boolean; every: number };
  sponsors: { items: SponsorItem[]; fallback: string; contact: string };
  widgets: WidgetSetting[];
  /** Warning types the warning history screens show (empty = all). */
  warnTypes: string[];
};

export const DEFAULT_TRANSITION: TransitionId = "loader";

export const DEFAULT_TV: TvSettings = {
  v: 1,
  scenes: [],
  shuffle: false,
  transition: "mix",
  mix: ["loader", "distortion", "liquid", "section", "iris", "radar"],
  ticker: { messages: [], alerts: true, every: 4 },
  sponsors: {
    items: [],
    fallback:
      "[#f5c86b]Your business on the SSWX Weather Center TV[/] · Put your logo, name or message on this ticker, or run a full screen ad",
    contact: "Tap Contact on weather.sswx.space",
  },
  widgets: [],
  warnTypes: [],
};

const ID = /^[a-z0-9-]{1,40}$/;
const HEX = /^#[0-9a-f]{6}$/i;
const str = (v: unknown, max: number) =>
  typeof v === "string" ? v.slice(0, max) : "";
const num = (v: unknown, lo: number, hi: number, d: number) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" ? (v as Record<string, unknown>) : {};

function cleanPos(v: unknown, d: WidgetPos): WidgetPos {
  const o = obj(v);
  return {
    x: num(o.x, 0, 100, d.x),
    y: num(o.y, 0, 100, d.y),
    scale: num(o.scale, 0.4, 3, d.scale),
    ...(o.hidden === true ? { hidden: true } : {}),
  };
}

/** Keeps only well-formed values; unknown scene and widget ids are dropped by the player. */
export function cleanTv(raw: unknown): TvSettings {
  const r = obj(raw);
  const scenes: SceneSetting[] = [];
  const seen = new Set<string>();
  for (const s of arr(r.scenes)) {
    const o = obj(s);
    const id = str(o.id, 40);
    if (!ID.test(id) || seen.has(id)) continue;
    seen.add(id);
    const opt: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(obj(o.opt)))
      if (
        /^[a-z0-9]{1,20}$/i.test(k) &&
        ["string", "number", "boolean"].includes(typeof v)
      )
        opt[k] =
          typeof v === "string" ? v.slice(0, 120) : (v as number | boolean);
    scenes.push({
      id,
      on: o.on !== false,
      secs: num(o.secs, 5, 120, 12),
      ...(Object.keys(opt).length ? { opt } : {}),
    });
  }
  const ticker = obj(r.ticker);
  const messages: TickerMessage[] = arr(ticker.messages)
    .slice(0, 40)
    .map((m) => {
      const o = obj(m);
      const b = obj(o.badge);
      const label = str(b.label, 24).trim();
      return {
        id: str(o.id, 40) || Math.random().toString(36).slice(2, 10),
        text: str(o.text, 400),
        on: o.on !== false,
        ...(label
          ? {
              badge: {
                label,
                color: HEX.test(str(b.color, 7)) ? str(b.color, 7) : "#f5c86b",
              },
            }
          : {}),
      };
    })
    .filter((m) => m.text.trim());
  const sp = obj(r.sponsors);
  const items: SponsorItem[] = arr(sp.items)
    .slice(0, 40)
    .map((m) => {
      const o = obj(m);
      const src = str(o.src, 400);
      return {
        id: str(o.id, 40) || Math.random().toString(36).slice(2, 10),
        kind: o.kind === "logo" ? ("logo" as const) : ("text" as const),
        on: o.on !== false,
        ...(src.startsWith("https://") ? { src } : {}),
        ...(str(o.name, 80) ? { name: str(o.name, 80) } : {}),
        ...(str(o.text, 300) ? { text: str(o.text, 300) } : {}),
      };
    })
    .filter((m) => (m.kind === "logo" ? !!m.src : !!(m.text || m.name)));
  const widgets: WidgetSetting[] = [];
  const wseen = new Set<string>();
  for (const w of arr(r.widgets)) {
    const o = obj(w);
    const id = str(o.id, 40);
    if (!ID.test(id) || wseen.has(id)) continue;
    wseen.add(id);
    const pos = cleanPos(o.pos, { x: 70, y: 4, scale: 1 });
    const per: Record<string, WidgetPos> = {};
    for (const [k, v] of Object.entries(obj(o.per)))
      if (ID.test(k)) per[k] = cleanPos(v, pos);
    widgets.push({
      id,
      on: o.on !== false,
      pos,
      ...(Object.keys(per).length ? { per } : {}),
    });
  }
  const mix = arr(r.mix).filter(isTransition);
  return {
    v: 1,
    scenes,
    shuffle: r.shuffle === true,
    transition:
      r.transition === "mix" || isTransition(r.transition)
        ? (r.transition as TvSettings["transition"])
        : DEFAULT_TV.transition,
    mix: mix.length ? [...new Set(mix)] : DEFAULT_TV.mix,
    ticker: {
      messages,
      alerts: ticker.alerts !== false,
      every: num(ticker.every, 1, 20, 4),
    },
    sponsors: {
      items,
      fallback: str(sp.fallback, 300) || DEFAULT_TV.sponsors.fallback,
      contact: str(sp.contact, 120) || DEFAULT_TV.sponsors.contact,
    },
    widgets,
    warnTypes: arr(r.warnTypes)
      .map((v) => str(v, 60))
      .filter(Boolean)
      .slice(0, 80),
  };
}

/** Splits "[#ff3b30]words[/] more" into colored runs for the tickers. */
export function marks(text: string): { t: string; c?: string }[] {
  const out: { t: string; c?: string }[] = [];
  const re = /\[(#[0-9a-f]{6})\]([\s\S]*?)\[\/\]/gi;
  let at = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > at) out.push({ t: text.slice(at, m.index) });
    out.push({ t: m[2], c: m[1] });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ t: text.slice(at) });
  return out;
}
