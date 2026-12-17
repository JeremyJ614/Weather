"use server";

import { revalidatePath, updateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { ICON_NAMES } from "@/components/NavIcon";
import {
  cleanScreenPages,
  MAX_PAGES,
  MAX_TABS,
  SCREEN_BASE,
  SCREEN_PAGES_KEY,
  SCREEN_PAGES_TAG,
  toSlug,
  type ScreenPage,
  type ScreenTab,
} from "@/lib/screenPages";

type Db = Awaited<ReturnType<typeof requireAdmin>>["supabase"];

async function read(supabase: Db) {
  const { data } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", SCREEN_PAGES_KEY)
    .maybeSingle();
  return cleanScreenPages(data?.value, new Set(ICON_NAMES));
}

async function write(supabase: Db, before: ScreenPage[], next: ScreenPage[]) {
  const { error } = await supabase
    .from("app_config")
    .update({ value: next, updated_at: new Date().toISOString() })
    .eq("key", SCREEN_PAGES_KEY);
  if (error) return { error: "It couldn't be saved. Try again." };
  await supabase.rpc("log_admin", {
    p_action: "screen_pages",
    p_target: SCREEN_PAGES_KEY,
    p_detail: { pages: next.length },
  });
  updateTag(SCREEN_PAGES_TAG);
  for (const p of [...before, ...next])
    revalidatePath(`${SCREEN_BASE}/${p.slug}`);
  // The menus live in the root layout.
  revalidatePath("/", "layout");
  return { pages: next };
}

/** Saves every screen page at once (the editor sends the whole list). */
export async function saveScreenPages(
  pages: ScreenPage[],
): Promise<{ pages?: ScreenPage[]; error?: string }> {
  const { supabase } = await requireAdmin("tv");
  const next = cleanScreenPages(pages, new Set(ICON_NAMES));
  if (next.length !== pages.length)
    return {
      error: "Each page needs its own address (letters, numbers, dashes).",
    };
  return write(supabase, await read(supabase), next);
}

/** Jay's Social Corner → Add to a page: puts the screen as it's set up there on a page (new or not). */
export async function addScreenTab(
  slug: string,
  title: string,
  tab: ScreenTab,
): Promise<{ slug?: string; error?: string }> {
  const { supabase } = await requireAdmin("tv");
  const before = await read(supabase);
  const pages = before.map((p) => ({ ...p, tabs: [...p.tabs] }));
  let page = pages.find((p) => p.slug === slug);
  if (!page) {
    if (pages.length >= MAX_PAGES)
      return { error: "That's the most pages there can be." };
    const base = toSlug(title) || "screens";
    let s = base;
    for (let n = 2; pages.some((p) => p.slug === s); n++) s = `${base}-${n}`;
    page = {
      slug: s,
      title: title.trim().slice(0, 60) || "Screens",
      blurb: "",
      icon: "Tv",
      menu: true,
      tabs: [],
    };
    pages.push(page);
  }
  if (page.tabs.length >= MAX_TABS)
    return { error: `A page holds up to ${MAX_TABS} screens.` };
  page.tabs.push(tab);
  const r = await write(
    supabase,
    before,
    cleanScreenPages(pages, new Set(ICON_NAMES)),
  );
  return r.error ? { error: r.error } : { slug: page.slug };
}

/** The pages as they are now (the Social Corner's "Add to a page" list). */
export async function listScreenPages(): Promise<
  { slug: string; title: string }[]
> {
  const { supabase } = await requireAdmin("tv");
  return (await read(supabase)).map((p) => ({ slug: p.slug, title: p.title }));
}
