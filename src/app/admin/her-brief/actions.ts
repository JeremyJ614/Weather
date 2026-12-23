"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/admin-guard";
import type { HerConfig } from "@/lib/brief/her";

export type HerSaved = { date: string; text: string; saved_at: string };

async function founder() {
  const g = await requireAdmin();
  if (!g.isFounder) notFound();
  return g.supabase;
}

const put = async (
  sb: Awaited<ReturnType<typeof founder>>,
  key: string,
  value: unknown,
) => {
  const { error } = await sb
    .from("app_config")
    .update({ value, updated_at: new Date().toISOString() })
    .eq("key", key);
  if (error) throw new Error(error.message);
};

/** Her name, her place and how the message is signed. */
export async function saveHerSettings(cfg: HerConfig) {
  const sb = await founder();
  const clean: HerConfig = {
    name: String(cfg.name ?? "")
      .trim()
      .slice(0, 40),
    place: String(cfg.place ?? "")
      .trim()
      .slice(0, 80),
    lat:
      Number.isFinite(cfg.lat) && Math.abs(cfg.lat!) <= 90
        ? Number(cfg.lat)
        : null,
    lon:
      Number.isFinite(cfg.lon) && Math.abs(cfg.lon!) <= 180
        ? Number(cfg.lon)
        : null,
    signoff: String(cfg.signoff ?? "")
      .trim()
      .slice(0, 40),
  };
  await put(sb, "her_brief", clean);
  revalidatePath("/admin/her-brief");
}

/** Keep today's message (edited or not); one per day, the last 30 days. */
export async function saveHerMessage(date: string, text: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  const sb = await founder();
  const { data } = await sb
    .from("app_config")
    .select("value")
    .eq("key", "her_brief_log")
    .maybeSingle();
  const log = ((data?.value as HerSaved[] | null) ?? []).filter(
    (x) => x.date !== date,
  );
  log.unshift({
    date,
    text: text.slice(0, 4000),
    saved_at: new Date().toISOString(),
  });
  await put(sb, "her_brief_log", log.slice(0, 30));
  revalidatePath("/admin/her-brief");
}

export async function deleteHerMessage(date: string) {
  const sb = await founder();
  const { data } = await sb
    .from("app_config")
    .select("value")
    .eq("key", "her_brief_log")
    .maybeSingle();
  await put(
    sb,
    "her_brief_log",
    ((data?.value as HerSaved[] | null) ?? []).filter((x) => x.date !== date),
  );
  revalidatePath("/admin/her-brief");
}
