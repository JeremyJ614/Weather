import { DEFAULT_MENUS, pickMenus } from "@/features/menus/catalog";
import {
  cleanConfidence,
  DEFAULT_CONFIDENCE,
  type Confidence,
} from "@/lib/engines/confidence";
import { DEFAULT_THEME, FONT_SETS, PALETTES } from "@/lib/theme/registry";
import { ICON_NAMES } from "@/components/NavIcon";
import { cleanLayout, type MenuLayout } from "@/lib/nav/layout";
import { EVERY_PAGE } from "@/lib/nav/extras";
import type { NavGroup } from "@/lib/nav/registry";
import {
  cleanItems,
  cleanMlSpot,
  type ExtrasStates,
  type MlSpot,
} from "@/lib/extras/items";
import {
  cleanLightning,
  DEFAULT_LIGHTNING,
  type LightningBackdrop,
} from "@/lib/lightning";
import { cleanDesigns, type Designs } from "@/lib/designs";
import { TAGGED } from "@/lib/cacheTimes";

export const SITE_DEFAULTS_TAG = "site-defaults";

export type Banner = { text: string; until: string | null };

export type SiteDefaults = {
  menus: { main: string; second: string };
  theme: { palette: string; font: string };
  /** Kill switches: modules showing a maintenance notice instead of their content. */
  disabled: string[];
  banner: Banner;
  /** The owner's menu arrangement, or null for the built-in menus. */
  layout: MenuLayout | null;
  /** Extras items switched off or hidden (admin → Extras); missing means on. */
  extras: ExtrasStates;
  /** Each Weather Engine's confidence level and the levels' colors (admin → Extras). */
  confidence: Confidence;
  /** Pages whose top banner shows the Lightning Storm (admin → Extras). */
  lightning: LightningBackdrop;
  /** Where SSWX Probability shows (admin → Extras). */
  mlSpot: MlSpot;
  /** Which look each redesigned part of the app wears (admin → Designs). */
  designs: Designs;
  /** The owner's own pages the menu lists (admin → Page builder). */
  ownPages: OwnLink[];
};
export type OwnLink = { slug: string; label: string; icon: string };

export const FALLBACK: SiteDefaults = {
  menus: DEFAULT_MENUS,
  theme: DEFAULT_THEME,
  disabled: [],
  banner: { text: "", until: null },
  layout: null,
  extras: {},
  confidence: DEFAULT_CONFIDENCE,
  lightning: DEFAULT_LIGHTNING,
  mlSpot: "both",
  designs: {},
  ownPages: [],
};

const ownLinks = (v: unknown): OwnLink[] =>
  (Array.isArray(v) ? (v as Partial<OwnLink>[]) : [])
    .filter(
      (x) =>
        typeof x?.slug === "string" &&
        /^[a-z0-9-]{1,48}$/.test(x.slug) &&
        typeof x.label === "string" &&
        typeof x.icon === "string",
    )
    .slice(0, 12)
    .map((x) => ({
      slug: x.slug!,
      label: x.label!.slice(0, 80),
      icon: x.icon!,
    }));
/** Their section of the main menu. */
export const ownGroup = (pages: OwnLink[]): NavGroup => ({
  id: "own-pages",
  label: "More From StormSync",
  icon: "Sparkles",
  pages: pages.map((p) => ({
    slug: `p/${p.slug}`,
    label: p.label,
    icon: p.icon,
    phase: "Pages",
  })),
});

/** Keeps only valid, offered values; anything else falls back to the built-in default. */
export function cleanDefaults(
  raw: { key: string; value: unknown }[],
): SiteDefaults {
  const get = (k: string) =>
    (raw.find((r) => r.key === k)?.value ?? {}) as Record<string, unknown>;
  const m = get("menu_defaults");
  const t = get("theme_default");
  const menus = pickMenus(
    { main: String(m.main ?? ""), second: String(m.second ?? "") },
    DEFAULT_MENUS,
  );
  const palette = PALETTES.some((p) => p.id === t.palette)
    ? String(t.palette)
    : DEFAULT_THEME.palette;
  const font = FONT_SETS.some((f) => f.id === t.font)
    ? String(t.font)
    : DEFAULT_THEME.font;
  const off = raw.find((r) => r.key === "disabled_modules")?.value;
  const disabled = Array.isArray(off)
    ? off.filter((x): x is string => typeof x === "string").slice(0, 50)
    : [];
  const b = get("banner");
  const banner = {
    text: typeof b.text === "string" ? b.text.slice(0, 200) : "",
    until:
      typeof b.until === "string" && !Number.isNaN(Date.parse(b.until))
        ? b.until
        : null,
  };
  const layout = cleanLayout(
    raw.find((r) => r.key === "menu_layout")?.value,
    new Set(EVERY_PAGE.map((p) => p.slug)),
    new Set(ICON_NAMES),
  );
  const ex = raw.find((r) => r.key === "extras_items")?.value;
  const extras = cleanItems(ex);
  const confidence = cleanConfidence(
    (ex as { _confidence?: unknown } | undefined)?._confidence,
  );
  const lightning = cleanLightning(
    (ex as { _lightning?: unknown } | undefined)?._lightning,
  );
  return {
    menus,
    theme: { palette, font },
    disabled,
    banner,
    layout,
    extras,
    confidence,
    lightning,
    mlSpot: cleanMlSpot((ex as { _mlSpot?: unknown } | undefined)?._mlSpot),
    designs: cleanDesigns(raw.find((r) => r.key === "designs")?.value),
    ownPages: ownLinks(raw.find((r) => r.key === "own_pages")?.value),
  };
}

/**
 * The owner's defaults for people who haven't chosen their own. Read with the public key
 * through the shared data cache, so pages stay static; saving in the admin panel refreshes it.
 */
export async function getSiteDefaults(): Promise<SiteDefaults> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return FALLBACK;
  try {
    const res = await fetch(
      `${url}/rest/v1/app_config?select=key,value&key=in.(menu_defaults,theme_default,disabled_modules,banner,menu_layout,extras_items,designs,own_pages)`,
      {
        headers: {
          apikey: key,
          // Part of the cache key: each release reads them once more, so a default set along
          // with it (outside the admin panel) shows from its first page.
          "x-release": process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "",
        },
        next: { revalidate: TAGGED, tags: [SITE_DEFAULTS_TAG] },
      },
    );
    return res.ok ? cleanDefaults(await res.json()) : FALLBACK;
  } catch {
    return FALLBACK;
  }
}
