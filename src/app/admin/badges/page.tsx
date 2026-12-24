import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin-guard";
import type { Badge } from "@/lib/badges";
import { getColors } from "@/lib/colors/server";
import { MAIN_NAV } from "@/lib/nav/registry";
import { BadgeRoom } from "./BadgeRoom";

export const metadata: Metadata = { title: "Badges · Admin · StormSync Media" };

const PAGES = MAIN_NAV.flatMap((g) => g.pages)
  .filter((p) => p.slug && !p.adminOnly)
  .map((p) => ({ slug: p.slug, label: p.label }));

/** The badge library and the workshop (VIP #23, badge workshop 4.3). */
export default async function Badges() {
  const { supabase } = await requireAdmin("badges");
  const [{ data }, { data: awards }, { count }, colors] = await Promise.all([
    supabase
      .from("badges")
      .select(
        "id, name, description, icon, rarity, grp, rule_metric, rule_goal, auto_key, scene",
      )
      .order("rule_goal")
      .order("name"),
    supabase.from("member_badges").select("badge_id"),
    supabase.from("profiles").select("id", { count: "exact", head: true }),
    getColors(),
  ]);
  const held: Record<string, number> = {};
  for (const a of awards ?? []) held[a.badge_id] = (held[a.badge_id] ?? 0) + 1;
  return (
    <main className="mx-auto grid max-w-2xl gap-5 px-4 pt-6 pb-28">
      <div>
        <h1 className="display text-3xl text-accent">Badges</h1>
        <p className="mt-1 text-sm text-muted">
          Tap a badge to change it, or make your own. Badges with a goal give
          themselves out; the tier colors are in Map &amp; data colors.
        </p>
      </div>
      <BadgeRoom
        list={(data ?? []) as Badge[]}
        held={held}
        members={count ?? 0}
        colors={colors}
        pages={PAGES}
      />
    </main>
  );
}
