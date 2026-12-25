"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { chargesOf, type Charge } from "@/lib/billing/stripe";
import { getColors } from "@/lib/colors/server";
import type { Badge } from "@/lib/badges";

/** What came of a change to several members: one line for the person who made it. */
export type Many = { error?: string; ok?: string };

const UUID = /^[0-9a-f-]{36}$/;
const clean = (ids: string[]) =>
  [...new Set(ids)].filter((x) => UUID.test(x)).slice(0, 200);
const people = (n: number) => (n === 1 ? "1 member" : `${n} members`);

/** The badges to pick from, fetched when the sheet opens. */
export async function badgeShelf() {
  const { supabase } = await requireAdmin("members");
  const [{ data }, colors] = await Promise.all([
    supabase
      .from("badges")
      .select("id, name, description, icon, rarity, grp, auto_key, scene")
      .order("name"),
    getColors(),
  ]);
  return { badges: (data ?? []) as Badge[], colors };
}

/** Gives one badge to several members; anyone who has it already keeps theirs. */
export async function giveBadge(raw: string[], badge: string): Promise<Many> {
  const { supabase } = await requireAdmin("members");
  const ids = clean(raw);
  if (!ids.length || !UUID.test(badge))
    return { error: "Pick a badge and at least one member." };
  const { data: b } = await supabase
    .from("badges")
    .select("name")
    .eq("id", badge)
    .maybeSingle();
  if (!b) return { error: "That badge couldn't be found." };
  const { data: had } = await supabase
    .from("member_badges")
    .select("user_id")
    .eq("badge_id", badge)
    .in("user_id", ids);
  const has = new Set((had ?? []).map((x) => x.user_id));
  const get = ids.filter((id) => !has.has(id));
  if (!get.length)
    return {
      ok:
        ids.length > 1 ? "They all have it already." : "They have it already.",
    };
  const { error } = await supabase
    .from("member_badges")
    .insert(get.map((user_id) => ({ user_id, badge_id: badge })));
  if (error) return { error: "The badge couldn't be given. Try again." };
  await supabase.rpc("log_admin", {
    p_action: "award_badge",
    p_target: b.name,
    p_detail: { members: get },
  });
  revalidatePath("/admin/members", "layout");
  return {
    ok: `${b.name} went to ${people(get.length)}${has.size ? `; ${has.size} had it already` : ""}.`,
  };
}

/** Puts several members on one plan with nothing to bill (comped), or back on Free. */
export async function planForMany(
  raw: string[],
  tier: string,
  cycle: "month" | "year",
): Promise<Many> {
  const { supabase } = await requireAdmin("members");
  const ids = clean(raw);
  if (!ids.length) return { error: "Pick at least one member." };
  let done = 0;
  for (let i = 0; i < ids.length; i += 8) {
    const r = await Promise.all(
      ids.slice(i, i + 8).map((id) =>
        supabase.rpc("admin_set_plan", {
          p_user: id,
          p_tier: tier,
          p_cycle: cycle,
        }),
      ),
    );
    done += r.filter((x) => !x.error).length;
  }
  revalidatePath("/admin/members", "layout");
  if (!done) return { error: "Their plans couldn't be changed. Try again." };
  return {
    ok: `${people(done)} changed; nothing is billed.${done < ids.length ? ` ${ids.length - done} couldn't be changed.` : ""}`,
  };
}

const LEVELS = ["info", "warning", "alert"];

/** Sends one notice to several members: a pop-up the next time each opens the app. */
export async function noticeToMany(
  raw: string[],
  n: { level: string; title: string; body: string },
): Promise<Many> {
  const { supabase, viewer } = await requireAdmin("notify");
  const ids = clean(raw);
  const title = n.title.trim().slice(0, 80);
  if (!ids.length) return { error: "Pick at least one member." };
  if (!LEVELS.includes(n.level)) return { error: "Pick a level." };
  if (!title) return { error: "Give it a title." };
  const { error } = await supabase.from("notifications").insert(
    ids.map((user_id) => ({
      user_id,
      level: n.level,
      title,
      body: n.body.trim().slice(0, 400),
      sent_by: viewer.id,
    })),
  );
  if (error) return { error: "It couldn't be sent. Try again." };
  await supabase.rpc("log_admin", {
    p_action: "send_notice",
    p_target: title,
    p_detail:
      ids.length === 1
        ? { to: ids[0], level: n.level }
        : { members: ids, level: n.level },
  });
  revalidatePath("/admin/notify");
  return {
    ok: `Sent to ${people(ids.length)}. It shows the next time they open the app.`,
  };
}

/** One member's card payments, read from Stripe only when asked for. */
export async function stripePayments(
  id: string,
): Promise<{ error?: string; none?: string; list?: Charge[] }> {
  await requireAdmin("members");
  if (!UUID.test(id)) return { error: "That member couldn't be found." };
  const { data } = await supabaseAdmin()
    .from("subscriptions")
    .select("stripe_customer")
    .eq("user_id", id)
    .maybeSingle();
  if (!data?.stripe_customer)
    return { none: "They have never paid for a plan by card." };
  try {
    const list = await chargesOf(data.stripe_customer);
    return list.length
      ? { list }
      : { none: "Stripe has no payments for them." };
  } catch {
    return { error: "Stripe didn't answer. Try again in a minute." };
  }
}
