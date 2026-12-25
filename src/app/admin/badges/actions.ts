"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { RARITIES, RARITY } from "@/lib/badges";
import { BADGE_ICON_NAMES } from "@/lib/badge-icons";
import { isMetric, MAX_GOAL } from "@/lib/badge-rules";
import { pick } from "@/lib/colors/pick";
import { getColors } from "@/lib/colors/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isScene, ownKey, stockPicture } from "@/features/badges/globe/pick";

const BUCKET = "badges";
const uuid = (x: string) => /^[0-9a-f-]{36}$/.test(x);
const files = (key: string) => [`${key}.webp`, `${key}-s.webp`];

/** How many members have already done what a rule asks for, out of how many. */
export async function countRule(metric: string, goal: number) {
  await requireAdmin("badges");
  if (!isMetric(metric) || !(goal >= 1 && goal <= MAX_GOAL)) return null;
  try {
    const db = supabaseAdmin();
    const all = db
      .from("profiles")
      .select("id", { count: "exact", head: true });
    if (!metric.startsWith("page:")) {
      const [{ count: members }, { count, error }] = await Promise.all([
        all,
        db
          .rpc("badge_metrics", {}, { head: true, count: "exact" })
          .eq("metric", metric)
          .gte("value", goal),
      ]);
      return error ? null : { have: count ?? 0, members: members ?? 0 };
    }
    // One row per member and day; a page nobody has a badge for yet isn't counted elsewhere.
    const days = new Map<string, number>();
    for (let from = 0; from < 20_000; from += 1000) {
      const { data, error } = await db
        .from("page_views")
        .select("user_id")
        .eq("slug", metric.slice(5))
        .order("day")
        .order("user_id")
        .range(from, from + 999);
      if (error) return null;
      for (const r of data) days.set(r.user_id, (days.get(r.user_id) ?? 0) + 1);
      if (data.length < 1000) break;
    }
    const { count: members } = await all;
    return {
      have: [...days.values()].filter((d) => d >= goal).length,
      members: members ?? 0,
    };
  } catch {
    return null;
  }
}

export type Published =
  { error: string } | { id: string; gave: number; kept: boolean };

/**
 * Publishes a badge from the workshop, or changes one: stores its finished picture, saves it,
 * and gives it right away to everyone who has already earned it.
 */
export async function publishBadge(fd: FormData): Promise<Published> {
  const { supabase } = await requireAdmin("badges");
  const s = (k: string, n: number) =>
    String(fd.get(k) ?? "")
      .trim()
      .slice(0, n);
  const id = s("id", 36);
  const [metric, goal] = [s("metric", 60), Number(s("goal", 8))];
  const row = {
    name: s("name", 40),
    description: s("description", 160),
    icon: s("icon", 32),
    rarity: s("rarity", 12),
    grp: s("grp", 30) || "General",
    scene: s("scene", 32),
    rule_metric: metric || null,
    rule_goal: metric ? goal : null,
  };
  if (id && !uuid(id)) return { error: "That badge couldn't be found." };
  if (!row.name) return { error: "Give the badge a name." };
  if (!isScene(row.scene)) return { error: "Pick the storm inside." };
  if (!RARITIES.includes(row.rarity)) return { error: "Pick a tier." };
  if (!BADGE_ICON_NAMES.includes(row.icon)) return { error: "Pick an icon." };
  if (metric && !isMetric(metric))
    return { error: "Pick what it is earned for." };
  if (metric && !(Number.isInteger(goal) && goal >= 1 && goal <= MAX_GOAL))
    return { error: "The goal must be a whole number from 1 up." };

  const db = supabaseAdmin();
  const { data: others } = await db.from("badges").select("id, name, auto_key");
  const same = row.name.toLowerCase();
  if (others?.some((b) => b.id !== id && b.name.trim().toLowerCase() === same))
    return { error: `There is already a badge called ${row.name}.` };
  const was = others?.find((b) => b.id === id)?.auto_key ?? null;

  // Its finished picture is stored under a name made from its look, so an old one is never shown.
  const color = pick(
    await getColors(),
    `badge:${row.rarity}`,
    RARITY[row.rarity],
  );
  let key = was;
  let kept = !!stockPicture(row);
  const pics = [fd.get("big"), fd.get("small")];
  if (!kept) {
    key = null;
    if (
      pics.every(
        (p) => p instanceof File && p.type === "image/webp" && p.size < 4e5,
      )
    ) {
      const own = ownKey(row, color);
      const put = () =>
        Promise.all(
          files(own).map((f, i) =>
            db.storage.from(BUCKET).upload(f, pics[i] as File, {
              contentType: "image/webp",
              cacheControl: "31536000",
              upsert: true,
            }),
          ),
        );
      let r = await put();
      if (r.some((x) => x.error)) {
        // The very first badge makes the shelf its picture stands on.
        await db.storage.createBucket(BUCKET, {
          public: true,
          fileSizeLimit: 400_000,
          allowedMimeTypes: ["image/webp"],
        });
        r = await put();
      }
      if (r.every((x) => !x.error)) [key, kept] = [own, true];
    }
  }

  const put = { ...row, auto_key: key };
  const { data: saved, error } = id
    ? await db.from("badges").update(put).eq("id", id).select("id").single()
    : await db.from("badges").insert(put).select("id").single();
  if (error || !saved)
    return { error: "The badge couldn't be saved. Try again." };
  if (was && was !== key && was.startsWith("own-"))
    await db.storage.from(BUCKET).remove(files(was));

  let gave = 0;
  if (metric) {
    const { data } = await db.rpc("award_badges");
    gave = ((data ?? []) as { badge_id: string }[]).filter(
      (x) => x.badge_id === saved.id,
    ).length;
  }
  await supabase.rpc("log_admin", {
    p_action: id ? "edit_badge" : "add_badge",
    p_target: row.name,
    p_detail: { rarity: row.rarity, rule: metric || "by hand", gave },
  });
  revalidatePath("/admin/badges");
  return { id: saved.id, gave, kept };
}

/** Deletes the picked badges and their own pictures. */
export async function deleteBadges(raw: string[]): Promise<{ error?: string }> {
  const { supabase } = await requireAdmin("badges");
  const ids = [...new Set(raw)].filter(uuid).slice(0, 100);
  if (!ids.length) return { error: "Pick at least one badge." };
  const { data, error } = await supabase
    .from("badges")
    .delete()
    .in("id", ids)
    .select("name, auto_key");
  if (error || !data?.length)
    return { error: "They couldn't be deleted. Try again." };
  const own = data
    .map((b) => b.auto_key as string | null)
    .filter((k): k is string => !!k?.startsWith("own-"));
  if (own.length)
    await supabaseAdmin().storage.from(BUCKET).remove(own.flatMap(files));
  await supabase.rpc("log_admin", {
    p_action: "delete_badge",
    p_target: data
      .map((b) => b.name)
      .join(", ")
      .slice(0, 300),
    p_detail: { badges: data.length },
  });
  revalidatePath("/admin/badges");
  return {};
}

export async function deleteBadge(id: string, name: string) {
  const { supabase } = await requireAdmin("badges");
  if (!uuid(id)) return { error: "That badge couldn't be found." };
  const { data, error } = await supabase
    .from("badges")
    .delete()
    .eq("id", id)
    .select("auto_key");
  if (error || !data?.length)
    return { error: "It couldn't be deleted. Try again." };
  const key = data[0].auto_key as string | null;
  if (key?.startsWith("own-"))
    await supabaseAdmin().storage.from(BUCKET).remove(files(key));
  await supabase.rpc("log_admin", {
    p_action: "delete_badge",
    p_target: name,
    p_detail: {},
  });
  revalidatePath("/admin/badges");
  return {};
}
