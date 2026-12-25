"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** The monthly goal line in the Money room. Zero takes it away. */
export async function saveGoal(form: FormData) {
  const { supabase } = await requireAdmin("billing");
  const dollars = Number(String(form.get("goal") ?? "").replace(/[^\d.]/g, ""));
  const cents = Number.isFinite(dollars)
    ? Math.min(1e8, Math.max(0, Math.round(dollars * 100)))
    : 0;
  await supabaseAdmin()
    .from("app_config")
    .upsert({ key: "money_goal", value: { cents } });
  await supabase.rpc("log_admin", {
    p_action: "money_goal",
    p_target: "revenue",
    p_detail: { cents },
  });
  revalidatePath("/admin/revenue");
}
