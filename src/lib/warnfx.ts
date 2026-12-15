/**
 * Warning polygons that breathe (W6-4). Three kinds of warning get a soft inner glow and a shimmering
 * edge so they read at a glance: tornado (red, slow pulse), severe thunderstorm (yellow shimmer) and
 * flash flood. The owner sets the colors (Admin, Map & data colors, "Warning map effects"), the pace,
 * the strength and which pages move at all. Visitors have no switch; reduced motion keeps it still.
 * Pure rules live here so they are tested; the drawing is in features/maps/WarnPolys.
 */
import { cleanLive, LIVE_DEFAULT, type LiveFx } from "./fx/live";

export type WarnKind = "tor" | "svr" | "ffw";

export const KINDS: {
  id: WarnKind;
  label: string;
  def: string;
  hint: string;
}[] = [
  {
    id: "tor",
    label: "Tornado warning glow",
    def: "#ff2a2a",
    hint: "slow red pulse",
  },
  {
    id: "svr",
    label: "Severe thunderstorm warning shimmer",
    def: "#ffd23f",
    hint: "yellow shimmer",
  },
  {
    id: "ffw",
    label: "Flash flood warning glow",
    def: "#35e0a1",
    hint: "soft green pulse",
  },
];

/** Warning products that get the effect, by the name the National Weather Service gives them. */
export function kindOf(product: string): WarnKind | null {
  if (product === "Tornado Warning") return "tor";
  if (product === "Severe Thunderstorm Warning") return "svr";
  if (product === "Flash Flood Warning") return "ffw";
  return null;
}

/** The pages with a warning map, by the id used in settings. */
export const PAGES = [
  { id: "warnings", label: "Warnings & Reports" },
  { id: "hazards", label: "Hazards & Droughts" },
  { id: "flooding", label: "Flooding Outlook" },
] as const;
export type PageId = (typeof PAGES)[number]["id"];
const IDS = new Set<string>(PAGES.map((p) => p.id));

/** The owner's site wide settings (stored in app_config "warn_fx"). */
export type SiteFx = {
  on: boolean;
  offPages: string[];
  /** Seconds for one breath, 2 to 12. */
  speed: number;
  /** Glow strength, 10 to 100 percent. */
  strength: number;
  /** The live components' switches (lib/fx/live). */
  live: LiveFx;
};
export const SITE_DEFAULT: SiteFx = {
  on: true,
  offPages: [],
  speed: 4,
  strength: 70,
  live: LIVE_DEFAULT,
};

const num = (v: unknown, lo: number, hi: number, d: number) =>
  typeof v === "number" && Number.isFinite(v)
    ? Math.min(hi, Math.max(lo, v))
    : d;

/** Reads the stored setting safely; anything odd falls back to the default. */
export function cleanSite(v: unknown): SiteFx {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return {
    on: o.on !== false,
    offPages: Array.isArray(o.off_pages)
      ? o.off_pages.filter(
          (p): p is string => typeof p === "string" && IDS.has(p),
        )
      : [],
    speed: num(o.speed, 2, 12, SITE_DEFAULT.speed),
    strength: num(o.strength, 10, 100, SITE_DEFAULT.strength),
    live: cleanLive(o.live),
  };
}

/** Whether a page's warning polygons move: the owner allows it there. */
export function effectOn(site: SiteFx, page: string): boolean {
  return site.on && !site.offPages.includes(page);
}
