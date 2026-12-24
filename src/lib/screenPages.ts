import { savedStyle, type StyleId } from "@/features/map/styles/types";
import { FITS, type FitId } from "@/lib/tv/fits";
import { TAGGED } from "@/lib/cacheTimes";

/**
 * Screen pages (Admin → Screen pages): the owner turns any Weather Center TV screen or Social
 * Corner video into a page of the app, alone or several together under subtabs. Stored as one
 * app_config row (`screen_pages`), read with the public key through the shared data cache, so a
 * visit costs no database read; each tab plays in its own frame from `/tv?scene=…&clean=1`.
 */
export const SCREEN_PAGES_KEY = "screen_pages";
export const SCREEN_PAGES_TAG = "screen-pages";
export const SCREEN_BASE = "/screens";

export type ScreenTab = {
  /** Subtab name. */
  label: string;
  scene: string;
  /** Basemap the screen draws on ("" keeps the screen's own). */
  base: StyleId | "";
  /** The frame's shape on the page. */
  fit: FitId;
  /** The screen's options, as `key=value` pairs (Social Corner picks: place, day, model run…). */
  opts: Record<string, string>;
};

export type ScreenPage = {
  slug: string;
  title: string;
  blurb: string;
  icon: string;
  /** Listed in the menus (off: reachable only by its address). */
  menu: boolean;
  tabs: ScreenTab[];
};

export const MAX_PAGES = 40;
export const MAX_TABS = 12;

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const OPT_KEY = /^[a-z]{1,12}$/i;
const OPT_VAL = /^[\w .,:-]{1,40}$/;
const FIT_IDS = new Set<string>(FITS.map((f) => f.id));

export const toSlug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");

const text = (v: unknown, n: number) =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "";

function cleanTab(v: unknown): ScreenTab | null {
  if (!v || typeof v !== "object") return null;
  const t = v as Record<string, unknown>;
  const scene = typeof t.scene === "string" ? t.scene : "";
  if (!/^[\w-]{1,48}$/.test(scene)) return null;
  const opts: Record<string, string> = {};
  if (t.opts && typeof t.opts === "object")
    for (const [k, x] of Object.entries(t.opts as Record<string, unknown>))
      if (OPT_KEY.test(k) && typeof x === "string" && OPT_VAL.test(x))
        opts[k] = x;
  return {
    label: text(t.label, 40) || "Screen",
    scene,
    base: savedStyle(t.base) ?? "",
    fit: (typeof t.fit === "string" && FIT_IDS.has(t.fit)
      ? t.fit
      : "wide") as FitId,
    opts,
  };
}

/** Keeps only valid pages; a bad row never breaks the menus or a page. */
export function cleanScreenPages(v: unknown, icons?: Set<string>) {
  if (!Array.isArray(v)) return [];
  const out: ScreenPage[] = [];
  const seen = new Set<string>();
  for (const raw of v.slice(0, MAX_PAGES)) {
    if (!raw || typeof raw !== "object") continue;
    const p = raw as Record<string, unknown>;
    const slug = typeof p.slug === "string" ? p.slug : "";
    if (!SLUG.test(slug) || seen.has(slug)) continue;
    const tabs = (Array.isArray(p.tabs) ? p.tabs : [])
      .slice(0, MAX_TABS)
      .map(cleanTab)
      .filter((x): x is ScreenTab => !!x);
    const icon = typeof p.icon === "string" ? p.icon : "";
    seen.add(slug);
    out.push({
      slug,
      title: text(p.title, 60) || "Screens",
      blurb: text(p.blurb, 200),
      icon: icon && (!icons || icons.has(icon)) ? icon : "Tv",
      menu: p.menu !== false,
      tabs,
    });
  }
  return out;
}

/** The frame address for one tab: the screen alone, held, in its shape, on its basemap. */
export function tabSrc(t: ScreenTab) {
  const q = new URLSearchParams({ scene: t.scene, clean: "1", fit: t.fit });
  for (const [k, v] of Object.entries(t.opts)) q.set(`o.${k}`, v);
  if (t.base) q.set("base", t.base);
  return `/tv?${q.toString()}`;
}

/** Reads the pages through the shared data cache (an hour, or until the admin saves). */
export async function getScreenPages(): Promise<ScreenPage[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return [];
  try {
    const res = await fetch(
      `${url}/rest/v1/app_config?select=value&key=eq.${SCREEN_PAGES_KEY}`,
      {
        headers: { apikey: key },
        next: { revalidate: TAGGED, tags: [SCREEN_PAGES_TAG] },
      },
    );
    if (!res.ok) return [];
    const rows = (await res.json()) as { value: unknown }[];
    return cleanScreenPages(rows[0]?.value);
  } catch {
    return [];
  }
}

/** The menus' "Screens" section: the pages the owner listed. */
export const screensGroup = (pages: ScreenPage[]) => ({
  id: "screen-pages",
  label: "Screens",
  icon: "Tv",
  pages: pages
    .filter((p) => p.menu && p.tabs.length)
    .map((p) => ({
      slug: `${SCREEN_BASE.slice(1)}/${p.slug}`,
      label: p.title,
      icon: p.icon,
      phase: "Screens",
    })),
});
