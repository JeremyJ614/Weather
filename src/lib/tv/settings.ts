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

/** Where a screen's map starts (its own motion continues from here). */
export type TvView = {
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
};

export type SceneSetting = {
  id: string;
  on: boolean;
  /** Seconds on screen. */
  secs: number;
  /** Scene options (an engine id, a model and field, a place for the sounding ad...). */
  opt?: Record<string, string | number | boolean>;
  /** The owner's start view for the screen's map. */
  view?: TvView;
  /** A start view of its own on one screen shape (wins over `view` there). */
  views?: Partial<Record<SizeId, TvView>>;
};

/**
 * Screen shapes. A widget can sit in a different spot on each (the TV fills whatever it is shown
 * on: a television, a phone held either way, the homepage card). The TV picks the shape from its
 * own width over height; the editor previews each at `ar`.
 */
export const SIZES = [
  {
    id: "ultra",
    label: "Phone sideways",
    hint: "full screen, about 19.5:9",
    ar: 19.5 / 9,
    min: 2,
  },
  {
    id: "wide",
    label: "TV and computer",
    hint: "16:9 and 16:10, the homepage card on computers",
    ar: 16 / 9,
    min: 1.45,
  },
  {
    id: "standard",
    label: "Tablet sideways",
    hint: "about 4:3",
    ar: 4 / 3,
    min: 1.1,
  },
  {
    id: "square",
    label: "Square",
    hint: "square embeds and posts",
    ar: 1,
    min: 0.9,
  },
  {
    id: "portrait",
    label: "Homepage card on phones",
    hint: "4:5, tablets upright",
    ar: 4 / 5,
    min: 0.62,
  },
  {
    id: "tall",
    label: "Phone upright",
    hint: "full screen, about 9:19.5",
    ar: 9 / 19.5,
    min: 0,
  },
] as const;
export type SizeId = (typeof SIZES)[number]["id"];

/**
 * Where a TV link or embed is going (Fix list #44, 3rd round, item 1B). `/tv?fit=<id>` holds the
 * picture at exactly that shape, centered with dark bars around it, so a post, a screen recording
 * or a live stream crops nothing: titles, widgets and both tickers stay inside the frame.
 */
export const FITS = [
  {
    id: "facebook",
    label: "Facebook feed",
    hint: "4:5, the tallest a Facebook or Instagram post shows without cropping",
    ar: 4 / 5,
    w: 1080,
    h: 1350,
  },
  {
    id: "link",
    label: "Link card",
    hint: "1.91:1, the shape Facebook, X and texts show a shared link",
    ar: 1.91,
    w: 1200,
    h: 628,
  },
  {
    id: "square",
    label: "Square post",
    hint: "1:1, Instagram, Facebook and most chat apps",
    ar: 1,
    w: 1080,
    h: 1080,
  },
  {
    id: "story",
    label: "Stories and Reels",
    hint: "9:16, Facebook and Instagram Stories, Reels, TikTok, Shorts",
    ar: 9 / 16,
    w: 1080,
    h: 1920,
  },
  {
    id: "wide",
    label: "Websites and live video",
    hint: "16:9, web pages, YouTube, Facebook Live and TVs",
    ar: 16 / 9,
    w: 1920,
    h: 1080,
  },
] as const;
export type FitId = (typeof FITS)[number]["id"];
export const fitOf = (v: string | null | undefined) =>
  FITS.find((f) => f.id === v) ?? null;
export const sizeOf = (ar: number): SizeId =>
  (SIZES.find((z) => ar >= z.min) ?? SIZES[SIZES.length - 1]).id;

export type TickerMessage = {
  id: string;
  /** Text with color marks: [#ff3b30]these words[/]. */
  text: string;
  badge?: { label: string; color: string };
  on: boolean;
  /** Shown only from and until these times (ISO, either may be missing). */
  from?: string;
  to?: string;
};

/** Ticker layouts: warnings and partners on two rows, both on one row, or warnings only. */
export const TICKER_ROWS = [
  {
    id: "two",
    label: "Two rows",
    desc: "Warnings and messages on top, partners under",
  },
  {
    id: "one",
    label: "One row",
    desc: "Partners join the warnings row, a slimmer band",
  },
  {
    id: "alerts",
    label: "Warnings only",
    desc: "No partners row, a slimmer band",
  },
] as const;
export type TickerRows = (typeof TICKER_ROWS)[number]["id"];
export const TICKER_SEPS = [
  { id: "diamond", label: "◆" },
  { id: "dot", label: "•" },
  { id: "bar", label: "|" },
  { id: "none", label: "None" },
] as const;
export type TickerSep = (typeof TICKER_SEPS)[number]["id"];
export const TICKER_TZ = [
  { id: "", label: "Each viewer's own" },
  { id: "America/New_York", label: "Eastern" },
  { id: "America/Chicago", label: "Central" },
  { id: "America/Denver", label: "Mountain" },
  { id: "America/Los_Angeles", label: "Pacific" },
] as const;
/** Warnings that turn the ticker's tag into a pulsing BREAKING. */
export const BREAKING =
  /Tornado Warning|Tornado Emergency|Flash Flood Emergency|Extreme Wind Warning|Hurricane Warning/i;
/** Is a ticker message inside its time window? */
export const inWindow = (m: TickerMessage, now = Date.now()) =>
  (!m.from || Date.parse(m.from) <= now) && (!m.to || Date.parse(m.to) > now);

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
  /** Left and top edge in percent of the screen (a spot dragged by hand). */
  x: number;
  y: number;
  /** 0.5 to 2.5 times the widget's normal size. */
  scale: number;
  hidden?: boolean;
  /** A set spot on the edge of the picture; wins over x and y (Fix list #44, 3rd round, 1D). */
  slot?: SlotId;
  /** Small, Medium or Large; wins over scale. */
  size?: WSize;
};

/**
 * Set spots for widgets, around the edge of every screen shape (in percent, anchored to that
 * point of the widget, so a widget at the right edge grows leftward). The TV moves a widget off
 * a spot that something else already covers (a data card, the title or another widget), to the
 * first free spot in the shape's order below.
 */
export const SLOTS = [
  { id: "tr", label: "Top right", x: 98, y: 2.5 },
  { id: "rt", label: "Right, upper", x: 98, y: 27 },
  { id: "r", label: "Right, middle", x: 98, y: 50 },
  { id: "rb", label: "Right, lower", x: 98, y: 73 },
  { id: "br", label: "Bottom right", x: 98, y: 97.5 },
  { id: "bc", label: "Bottom middle", x: 50, y: 97.5 },
  { id: "bl", label: "Bottom left", x: 2, y: 97.5 },
  { id: "lb", label: "Left, lower", x: 2, y: 73 },
  { id: "l", label: "Left, middle", x: 2, y: 50 },
  { id: "lt", label: "Left, upper", x: 2, y: 27 },
  { id: "tc", label: "Top middle", x: 50, y: 2.5 },
] as const;
export type SlotId = (typeof SLOTS)[number]["id"];
export const SLOT_BY_ID = new Map<string, (typeof SLOTS)[number]>(
  SLOTS.map((x) => [x.id, x]),
);
/** Where to look for a free spot first, per shape: the edges the map and title leave clear. */
export const SLOT_ORDER: Record<SizeId, SlotId[]> = {
  ultra: ["tr", "br", "rb", "r", "rt", "bl", "lb", "bc", "l", "lt", "tc"],
  wide: ["tr", "br", "rb", "r", "rt", "bl", "lb", "bc", "l", "lt", "tc"],
  standard: ["tr", "br", "rb", "r", "rt", "bl", "lb", "bc", "l", "lt", "tc"],
  square: ["tr", "br", "bl", "rb", "lb", "r", "l", "bc", "rt", "lt", "tc"],
  portrait: ["br", "bl", "tr", "rb", "lb", "bc", "r", "l", "rt", "lt", "tc"],
  tall: ["br", "bl", "bc", "rb", "lb", "tr", "r", "l", "rt", "lt", "tc"],
};
export const WSIZES = [
  { id: "s", label: "Small", scale: 0.72 },
  { id: "m", label: "Medium", scale: 1 },
  { id: "l", label: "Large", scale: 1.4 },
] as const;
export type WSize = (typeof WSIZES)[number]["id"];
/** At most this many widgets on one screen at once. */
export const MAX_WIDGETS = 4;

/** A spot's real anchor and scale: a set spot and a size win over the dragged values. */
export function spotXY(p: WidgetPos) {
  const sl = p.slot ? SLOT_BY_ID.get(p.slot) : undefined;
  const sz = p.size ? WSIZES.find((z) => z.id === p.size) : undefined;
  return {
    x: sl?.x ?? p.x,
    y: sl?.y ?? p.y,
    scale: sz?.scale ?? p.scale,
  };
}
export type WidgetSetting = {
  id: string;
  on: boolean;
  pos: WidgetPos;
  /** Its spot on one screen shape (every TV screen). */
  sizes?: Partial<Record<SizeId, WidgetPos>>;
  /** Its spot (or hidden) on one TV screen ("radar"), or one screen on one shape ("radar@tall"). */
  per?: Record<string, WidgetPos>;
  /** Only on these TV screens (none: every screen). */
  only?: string[];
};

/**
 * Where a widget sits on a screen and shape, or null when it isn't shown there. The most
 * specific spot wins: this screen on this shape, this shape, this screen, then its usual spot.
 */
export function placeFor(
  w: WidgetSetting,
  scene: string | undefined,
  size: SizeId,
): WidgetPos | null {
  if (scene && w.only?.length && !w.only.includes(scene)) return null;
  const p =
    (scene && w.per?.[`${scene}@${size}`]) ||
    w.sizes?.[size] ||
    (scene && w.per?.[scene]) ||
    w.pos;
  return p.hidden ? null : p;
}

/** Ticker typefaces (Admin → Weather Center TV → Ticker). */
export const TICKER_FONTS = [
  {
    id: "broadcast",
    label: "Broadcast",
    desc: "Tall condensed capitals, like a news channel",
  },
  { id: "bold", label: "Bold", desc: "Heavy wide capitals" },
  { id: "digital", label: "Digital", desc: "Squared, screen-style letters" },
  { id: "classic", label: "Classic", desc: "The app's own font" },
] as const;
export type TickerFont = (typeof TICKER_FONTS)[number]["id"];

export type TvSettings = {
  v: 1;
  /** Homepage: false turns the Weather Center TV tab off and the Panorama stands alone. */
  homeTv?: boolean;
  scenes: SceneSetting[];
  shuffle: boolean;
  transition: TransitionId | "mix";
  /** The transitions "mix" rotates through. */
  mix: TransitionId[];
  ticker: {
    messages: TickerMessage[];
    alerts: boolean;
    every: number;
    font?: TickerFont;
    /** Crawl speed, 0.5 (slow) to 2 (fast). */
    speed?: number;
    rows?: TickerRows;
    sep?: TickerSep;
    /** Warning types on the ticker (empty: every type). */
    kinds?: string[];
    /** One entry per warning type with its places, instead of one per warning. */
    group?: boolean;
    /** Tornado warnings and emergencies turn the tag into BREAKING and lead the crawl. */
    breaking?: boolean;
    clock?: "12" | "24" | "off";
    /** IANA zone for the clock; empty: each viewer's own. */
    tz?: string;
  };
  sponsors: {
    items: SponsorItem[];
    fallback: string;
    contact: string;
    /** Show the "advertise here" line every loop, even with partners on the ticker. */
    always?: boolean;
  };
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
  ticker: {
    messages: [],
    alerts: true,
    every: 4,
    font: "broadcast",
    speed: 1,
    rows: "two",
    sep: "diamond",
    kinds: [],
    group: false,
    breaking: true,
    clock: "12",
    tz: "",
  },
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

const PER = /^[a-z0-9-]{1,40}(@[a-z]{1,10})?$/;

function cleanView(v: unknown): TvView | undefined {
  const o = obj(v);
  const c = arr(o.center);
  const lon = num(c[0], -180, 180, NaN);
  const lat = num(c[1], -85, 85, NaN);
  const zoom = num(o.zoom, 0, 20, NaN);
  if (![lon, lat, zoom].every(Number.isFinite)) return undefined;
  return {
    center: [Math.round(lon * 1e4) / 1e4, Math.round(lat * 1e4) / 1e4],
    zoom: Math.round(zoom * 100) / 100,
    pitch: num(o.pitch, 0, 80, 0),
    bearing: num(o.bearing, -180, 180, 0),
  };
}

function cleanPos(v: unknown, d: WidgetPos): WidgetPos {
  const o = obj(v);
  const slot = SLOT_BY_ID.has(str(o.slot, 4)) ? (o.slot as SlotId) : undefined;
  const size = WSIZES.some((z) => z.id === o.size)
    ? (o.size as WSize)
    : undefined;
  return {
    x: num(o.x, 0, 100, d.x),
    y: num(o.y, 0, 100, d.y),
    scale: num(o.scale, 0.4, 3, d.scale),
    ...(o.hidden === true ? { hidden: true } : {}),
    ...(slot ? { slot } : {}),
    ...(size ? { size } : {}),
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
    const view = cleanView(o.view);
    const views: Partial<Record<SizeId, TvView>> = {};
    for (const z of SIZES) {
      const v = cleanView(obj(o.views)[z.id]);
      if (v) views[z.id] = v;
    }
    scenes.push({
      id,
      on: o.on !== false,
      secs: num(o.secs, 5, 120, 12),
      ...(Object.keys(opt).length ? { opt } : {}),
      ...(view ? { view } : {}),
      ...(Object.keys(views).length ? { views } : {}),
    });
  }
  const ticker = obj(r.ticker);
  const messages: TickerMessage[] = arr(ticker.messages)
    .slice(0, 40)
    .map((m) => {
      const o = obj(m);
      const b = obj(o.badge);
      const label = str(b.label, 24).trim();
      const when = (v: unknown) => {
        const t = str(v, 40);
        return t && Number.isFinite(Date.parse(t)) ? t : undefined;
      };
      const from = when(o.from);
      const to = when(o.to);
      return {
        id: str(o.id, 40) || Math.random().toString(36).slice(2, 10),
        text: str(o.text, 400),
        on: o.on !== false,
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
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
      if (PER.test(k)) per[k] = cleanPos(v, pos);
    const sizes: Partial<Record<SizeId, WidgetPos>> = {};
    for (const z of SIZES)
      if (obj(o.sizes)[z.id]) sizes[z.id] = cleanPos(obj(o.sizes)[z.id], pos);
    const only = arr(o.only)
      .map((v) => str(v, 40))
      .filter((v) => ID.test(v))
      .slice(0, 200);
    widgets.push({
      id,
      on: o.on !== false,
      pos,
      ...(Object.keys(sizes).length ? { sizes } : {}),
      ...(Object.keys(per).length ? { per } : {}),
      ...(only.length ? { only: [...new Set(only)] } : {}),
    });
  }
  const mix = arr(r.mix).filter(isTransition);
  return {
    v: 1,
    ...(r.homeTv === false ? { homeTv: false } : {}),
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
      font: TICKER_FONTS.some((f) => f.id === ticker.font)
        ? (ticker.font as TickerFont)
        : "broadcast",
      speed: num(ticker.speed, 0.5, 2, 1),
      rows: TICKER_ROWS.some((x) => x.id === ticker.rows)
        ? (ticker.rows as TickerRows)
        : "two",
      sep: TICKER_SEPS.some((x) => x.id === ticker.sep)
        ? (ticker.sep as TickerSep)
        : "diamond",
      kinds: arr(ticker.kinds)
        .map((v) => str(v, 60))
        .filter(Boolean)
        .slice(0, 80),
      group: ticker.group === true,
      breaking: ticker.breaking !== false,
      clock:
        ticker.clock === "24" || ticker.clock === "off" ? ticker.clock : "12",
      tz: TICKER_TZ.some((z) => z.id === ticker.tz) ? str(ticker.tz, 40) : "",
    },
    sponsors: {
      items,
      fallback: str(sp.fallback, 300) || DEFAULT_TV.sponsors.fallback,
      contact: str(sp.contact, 120) || DEFAULT_TV.sponsors.contact,
      ...(sp.always === true ? { always: true } : {}),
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
