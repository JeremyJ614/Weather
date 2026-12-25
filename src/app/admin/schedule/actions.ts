"use server";

import { revalidatePath, updateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { gameDate } from "@/lib/game/score";
import { publishFields } from "@/lib/news/publish";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export type Kind = "post" | "notice" | "poll";
const plus = (day: string, n: number) =>
  new Date(Date.parse(`${day}T12:00:00Z`) + n * 864e5)
    .toISOString()
    .slice(0, 10);
const done = () => {
  revalidatePath("/admin/schedule");
  return null;
};

/**
 * Moves one planned thing to another time (upgrade 11.2, zzw7b:1). What already went out stays
 * where it is. Returns what went wrong, or null.
 */
export async function move(
  kind: Kind,
  id: string,
  to: string,
): Promise<string | null> {
  if (!UUID.test(id)) return "That one couldn't be found.";
  if (kind === "poll") {
    const { supabase } = await requireAdmin("polls");
    if (!DAY.test(to)) return "Pick a week.";
    const monday = plus(
      to,
      -((new Date(`${to}T12:00:00Z`).getUTCDay() + 6) % 7),
    );
    if (plus(monday, 6) < gameDate()) return "That week is already over.";
    const { count } = await supabase
      .from("poll_votes")
      .select("id", { count: "exact", head: true })
      .eq("poll_id", id);
    if (count) return "People have voted, so this poll stays put.";
    const { data, error } = await supabase
      .from("polls")
      .update({ starts_on: monday, ends_on: plus(monday, 6) })
      .eq("id", id)
      .select("question")
      .maybeSingle();
    if (error || !data) return "That poll couldn't be moved.";
    await supabase.rpc("log_admin", {
      p_action: "edit_poll",
      p_target: data.question.slice(0, 120),
      p_detail: { starts_on: monday },
    });
    revalidatePath("/weekly-polls");
    return done();
  }

  const when = publishFields("schedule", to, null);
  if ("error" in when) return "Pick a time that is still ahead.";
  const at = when.publish_at;
  const now = new Date().toISOString();
  if (kind === "post") {
    const { supabase } = await requireAdmin("news");
    const { data, error } = await supabase
      .from("news_posts")
      .update({ ...when, updated_at: now })
      .eq("id", id)
      .or(`status.eq.draft,publish_at.gt.${now}`)
      .select("title")
      .maybeSingle();
    if (error || !data) return "That post is already out.";
    await supabase.rpc("log_admin", {
      p_action: "edit_news",
      p_target: data.title,
      p_detail: { state: "published", at },
    });
    updateTag("news");
    return done();
  }
  // A notice has no edit rule of its own, so it is written again at its new time.
  const { supabase, viewer } = await requireAdmin("notify");
  const { data: old } = await supabase
    .from("notifications")
    .select("user_id, level, title, body")
    .eq("id", id)
    .gt("created_at", now)
    .maybeSingle();
  if (!old) return "That notice already went out.";
  const { error } = await supabase
    .from("notifications")
    .insert({ ...old, created_at: at, sent_by: viewer.id });
  if (error) return "That notice couldn't be moved.";
  await supabase.from("notifications").delete().eq("id", id);
  return done();
}

/** Takes one off the calendar: a post goes back to being a draft, the others are deleted. */
export async function takeOff(kind: Kind, id: string): Promise<string | null> {
  if (!UUID.test(id)) return "That one couldn't be found.";
  const now = new Date().toISOString();
  if (kind === "post") {
    const { supabase } = await requireAdmin("news");
    const { data } = await supabase
      .from("news_posts")
      .update({ status: "draft", publish_at: null, updated_at: now })
      .eq("id", id)
      .gt("publish_at", now)
      .select("title")
      .maybeSingle();
    if (!data) return "That post is already out.";
    await supabase.rpc("log_admin", {
      p_action: "edit_news",
      p_target: data.title,
      p_detail: { state: "draft" },
    });
    updateTag("news");
  } else if (kind === "notice") {
    const { supabase } = await requireAdmin("notify");
    await supabase
      .from("notifications")
      .delete()
      .eq("id", id)
      .gt("created_at", now);
  } else {
    const { supabase } = await requireAdmin("polls");
    const { count } = await supabase
      .from("poll_votes")
      .select("id", { count: "exact", head: true })
      .eq("poll_id", id);
    if (count) return "People have voted, so this poll stays put.";
    const { data } = await supabase
      .from("polls")
      .delete()
      .eq("id", id)
      .select("question")
      .maybeSingle();
    if (data)
      await supabase.rpc("log_admin", {
        p_action: "remove_poll",
        p_target: data.question.slice(0, 120),
      });
    revalidatePath("/weekly-polls");
  }
  return done();
}
