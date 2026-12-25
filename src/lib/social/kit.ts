/**
 * The brand kit (upgrade 12.1, zzw8:7): one place for the logo, the names, the colors and the end
 * card every Social Corner file carries. Kept inside the TV settings (`tv_settings.brand`), which
 * the framed page already reads, so a file made on the phone and one made on the server match.
 */
export const CORNERS = [
  { id: "br", label: "Bottom right" },
  { id: "bl", label: "Bottom left" },
  { id: "tr", label: "Top right" },
] as const;
export const MARKS = [
  { id: "s", label: "Small", k: 0.78 },
  { id: "m", label: "Medium", k: 1 },
  { id: "l", label: "Large", k: 1.35 },
] as const;
export const SHOWS = [
  { id: "site", label: "Website" },
  { id: "handle", label: "Handle" },
  { id: "both", label: "Both" },
  { id: "none", label: "Neither" },
] as const;
export const ENDS = [
  {
    id: "glass",
    label: "Storm glass",
    hint: "The last frame frosts over behind rain on glass",
  },
  {
    id: "radar",
    label: "Radar sweep",
    hint: "A beam sweeps the picture away and keeps turning",
  },
  {
    id: "bolt",
    label: "Lightning",
    hint: "One strike lights the logo out of the dark",
  },
] as const;
export const END_SECS = [2, 2.5, 3, 4];

export type EndStyle = (typeof ENDS)[number]["id"];
export type BrandKit = {
  /** An uploaded picture's address; "" is the StormSync Media logo. */
  logo: string;
  logoOn: boolean;
  corner: (typeof CORNERS)[number]["id"];
  size: (typeof MARKS)[number]["id"];
  site: string;
  handle: string;
  show: (typeof SHOWS)[number]["id"];
  /** The main color, the second light and the dark behind the end card. */
  accent: string;
  glow: string;
  ink: string;
  /** Hashtags every caption ends with. */
  tags: string;
  end: {
    on: boolean;
    style: EndStyle;
    secs: number;
    line: string;
    sub: string;
  };
};

export const DEFAULT_KIT: BrandKit = {
  logo: "",
  logoOn: true,
  corner: "br",
  size: "m",
  site: "weather.sswx.space",
  handle: "",
  show: "site",
  accent: "#f5c86b",
  glow: "#4aa8ff",
  ink: "#060a14",
  tags: "#StormSync",
  end: {
    on: true,
    style: "glass",
    secs: 2.5,
    line: "Know before the storm",
    sub: "Live radar, warnings and forecasts",
  },
};

const HEX = /^#[0-9a-f]{6}$/i;
const text = (v: unknown, max: number, d: string) =>
  typeof v === "string"
    ? v
        .replace(/[\u0000-\u001f<>]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, max)
    : d;
const one = <T extends string>(
  v: unknown,
  list: readonly { id: T }[],
  d: T,
): T => (list.some((x) => x.id === v) ? (v as T) : d);
const hex = (v: unknown, d: string) =>
  typeof v === "string" && HEX.test(v) ? v.toLowerCase() : d;

/** "#One two, #three" → "#One #two #three", at most eight, letters and numbers only. */
export function cleanTags(v: unknown): string {
  if (typeof v !== "string") return DEFAULT_KIT.tags;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const w of v.split(/[\s,]+/)) {
    const t = w.replace(/[^\p{L}\p{N}_]/gu, "").slice(0, 40);
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(`#${t}`);
    if (out.length === 8) break;
  }
  return out.join(" ");
}

export function cleanKit(raw: unknown): BrandKit {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
  const e = (r.end && typeof r.end === "object" ? r.end : {}) as Record<
    string,
    unknown
  >;
  const d = DEFAULT_KIT;
  const logo = typeof r.logo === "string" ? r.logo.slice(0, 400) : "";
  const secs = Number(e.secs);
  return {
    logo: /^https:\/\/[\w./%-]+$/.test(logo) ? logo : "",
    logoOn: r.logoOn !== false,
    corner: one(r.corner, CORNERS, d.corner),
    size: one(r.size, MARKS, d.size),
    site: text(r.site, 40, d.site),
    handle: text(r.handle, 40, d.handle),
    show: one(r.show, SHOWS, d.show),
    accent: hex(r.accent, d.accent),
    glow: hex(r.glow, d.glow),
    ink: hex(r.ink, d.ink),
    tags: cleanTags(r.tags),
    end: {
      on: e.on !== false,
      style: one(e.style, ENDS, d.end.style),
      secs: END_SECS.includes(secs) ? secs : d.end.secs,
      line: text(e.line, 44, d.end.line),
      sub: text(e.sub, 70, d.end.sub),
    },
  };
}

/** The words beside the logo on every frame. */
export const stripWords = (k: BrandKit) =>
  (k.show === "none"
    ? []
    : k.show === "handle"
      ? [k.handle]
      : k.show === "both"
        ? [k.site, k.handle]
        : [k.site]
  ).filter(Boolean);

/** Seconds of end card a file of this kind gets (videos only: a GIF goes round and round). */
export const endOf = (k: BrandKit, kind: string, wanted = true) =>
  kind === "video" && wanted && k.end.on ? k.end.secs : 0;
