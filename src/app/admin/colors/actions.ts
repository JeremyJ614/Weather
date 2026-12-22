"use server";

import { revalidatePath, updateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { GROUPS, HEX, cleanColors } from "@/lib/colors/registry";
import { COLORS_TAG } from "@/lib/colors/server";
import { LIVE } from "@/lib/fx/liveInfo";
import { PAGES } from "@/lib/warnfx";
import { WARNFX_TAG } from "@/lib/warnfx-server";
import type { ChaseDay } from "@/lib/chase/engine";
import type { Ledger } from "@/app/storm-chasing-outlook/ChaseParts";

export type ColorState = { ok?: string; error?: string } | null;

/** Saves one group's colors; a color equal to its default is stored as no override. */
export async function saveGroup(
  _: ColorState,
  fd: FormData,
): Promise<ColorState> {
  const { supabase } = await requireAdmin("colors");
  const group = GROUPS.find((g) => g.id === fd.get("group"));
  if (!group) return { error: "Unknown color group." };
  const { data } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", "color_overrides")
    .maybeSingle();
  const next = cleanColors(data?.value);
  for (const e of group.entries) {
    const v = String(fd.get(e.key) ?? "").trim();
    if (!HEX.test(v))
      return { error: `${e.label}: use a hex code like #ff8800.` };
    if (v.toLowerCase() === e.def.toLowerCase()) delete next[e.key];
    else next[e.key] = v.toLowerCase();
  }
  // A save that changed no row (the sign-in lapsed, say) reads as one that worked: ask for the row.
  const { data: row, error } = await supabase
    .from("app_config")
    .update({ value: next })
    .eq("key", "color_overrides")
    .select("key");
  if (error || !row?.length)
    return {
      error: "The colors couldn't be saved. Sign in again and retry.",
    };
  await supabase.rpc("log_admin", {
    p_action: "save_colors",
    p_target: group.label,
  });
  updateTag(COLORS_TAG);
  revalidatePath("/", "layout");
  return { ok: "Saved. Every map shows it on its next load." };
}

/** Today's Storm Chasing Outlook (and the year so far) for the Chase score preview. */
export async function chasePreview() {
  const { supabase } = await requireAdmin("colors");
  const [{ data: row }, { data: year }] = await Promise.all([
    supabase
      .from("chase_days")
      .select("data")
      .order("day", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("chase_days")
      .select("day, top_score, spc_cat, tornado_pct, place, generated_at")
      .gte("day", `${new Date().getUTCFullYear()}-01-01`)
      .order("day"),
  ]);
  return {
    day: (row?.data as ChaseDay | undefined) ?? null,
    ledger: (year ?? []) as Ledger,
  };
}

/** Saves the owner's motion switches: warning glow (pages, pace, strength) and every live component. */
export async function saveWarnFx(
  _: ColorState,
  fd: FormData,
): Promise<ColorState> {
  const { supabase } = await requireAdmin("colors");
  const speed = Number(fd.get("speed"));
  const strength = Number(fd.get("strength"));
  if (!Number.isFinite(speed) || speed < 2 || speed > 12)
    return { error: "Pace is 2 to 12 seconds a breath." };
  if (!Number.isFinite(strength) || strength < 10 || strength > 100)
    return { error: "Strength is 10 to 100 percent." };
  const value = {
    on: fd.get("on") === "on",
    off_pages: PAGES.filter((p) => fd.get(`page:${p.id}`) !== "on").map(
      (p) => p.id,
    ),
    speed,
    strength,
    live: Object.fromEntries(
      LIVE.map((l) => [l.id, fd.get(`live:${l.id}`) === "on"]),
    ),
  };
  const { error } = await supabase
    .from("app_config")
    .update({ value })
    .eq("key", "warn_fx");
  if (error) return { error: "The settings couldn't be saved." };
  await supabase.rpc("log_admin", {
    p_action: "save_warn_fx",
    p_target: "Live components and warning glow",
  });
  updateTag(WARNFX_TAG);
  revalidatePath("/", "layout");
  return { ok: "Saved. Every page picks it up on its next load." };
}
