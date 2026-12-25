"use server";

import { updateTag } from "next/cache";
import { ICON_NAMES } from "@/components/NavIcon";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { SLUG, clean, filled, type Block } from "@/lib/pages/blocks";
import { PAGES_TAG } from "@/lib/pages/read";
import { SITE_DEFAULTS_TAG } from "@/lib/settings";
import { supabaseAdmin } from "@/lib/supabase/admin";

type Db = Awaited<ReturnType<typeof requireAdmin>>["supabase"];
export type Draft = {
  title: string;
  slug: string;
  blurb: string;
  icon: string;
  menu: boolean;
  live: boolean;
  blocks: Block[];
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ICONS = new Set(ICON_NAMES);
const line = (x: unknown, max: number) =>
  typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Puts the live pages that ask for it in the menu. Written only when the list really changed. */
async function toMenu(supabase: Db) {
  const { data } = await supabase
    .from("site_pages")
    .select("slug,title,icon")
    .eq("live", true)
    .eq("menu", true)
    .order("title")
    .limit(12);
  const next = (data ?? []).map((p) => ({
    slug: p.slug as string,
    label: p.title as string,
    icon: p.icon as string,
  }));
  const db = supabaseAdmin();
  const { data: row } = await db
    .from("app_config")
    .select("value")
    .eq("key", "own_pages")
    .maybeSingle();
  const flat = (l: unknown) =>
    (Array.isArray(l) ? (l as typeof next) : [])
      .map((p) => [p.slug, p.label, p.icon].join("|"))
      .join("\n");
  if (flat(row?.value) === flat(next)) return;
  await db.from("app_config").upsert({ key: "own_pages", value: next });
  updateTag(SITE_DEFAULTS_TAG);
}

export async function savePage(
  id: string,
  raw: Draft,
): Promise<{ error?: string; page?: Draft }> {
  const { supabase } = await requireAdmin("news");
  if (!UUID.test(id)) return { error: "This page can't be saved." };
  const home = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/news/`;
  const page: Draft = {
    title: line(raw?.title, 80),
    slug: line(raw?.slug, 48),
    blurb: line(raw?.blurb, 160),
    icon: ICONS.has(raw?.icon) ? raw.icon : "Sparkles",
    menu: raw?.menu === true,
    live: raw?.live === true,
    blocks: clean(raw?.blocks, {
      pic: (src) => src.startsWith(home),
      icon: (name) => ICONS.has(name),
    }),
  };
  if (!page.title) return { error: "Give the page a name first." };
  if (!SLUG.test(page.slug))
    return {
      error: "The address can have small letters, numbers and dashes.",
    };
  if (page.live && !page.blocks.some((b) => b.t !== "line" && filled(b)))
    return { error: "Fill in at least one block before it goes live." };
  const { error } = await supabase
    .from("site_pages")
    .upsert({ id, ...page, updated_at: new Date().toISOString() });
  if (error)
    return {
      error:
        error.code === "23505"
          ? "Another page already has that address."
          : error.code === "23514"
            ? "This page is too long to save. Split it into two."
            : "It couldn't be saved. Try again.",
    };
  updateTag(PAGES_TAG);
  await toMenu(supabase);
  await supabase.rpc("log_admin", {
    p_action: page.live ? "page_live" : "page_draft",
    p_target: page.slug,
    p_detail: { blocks: page.blocks.length },
  });
  return { page };
}

export async function removePage(id: string): Promise<{ error?: string }> {
  const { supabase } = await requireAdmin("news");
  if (!UUID.test(id)) return { error: "It couldn't be deleted." };
  const { data, error } = await supabase
    .from("site_pages")
    .delete()
    .eq("id", id)
    .select("slug")
    .maybeSingle();
  if (error) return { error: "It couldn't be deleted. Try again." };
  updateTag(PAGES_TAG);
  await toMenu(supabase);
  await supabase.rpc("log_admin", {
    p_action: "page_delete",
    p_target: data?.slug ?? id,
    p_detail: {},
  });
  return {};
}
