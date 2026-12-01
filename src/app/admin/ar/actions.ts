"use server";

import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type ArSave = {
  id: string;
  name: string;
  radar: string | null;
  scan_at: string | null;
  path: string;
  bytes: number;
  expires_at: string | null;
  created_at: string;
};
export type ArResult = { ok?: string; error?: string } | null;

async function founder() {
  const g = await requireAdmin();
  if (!g.isFounder) notFound();
  return g;
}

/** Timed saves past their time: rows and files go (also run every five minutes by the capture job). */
export async function purgeExpired() {
  const db = supabaseAdmin();
  const { data } = await db
    .from("ar_saves")
    .select("id,path")
    .lt("expires_at", new Date().toISOString())
    .limit(200);
  if (!data?.length) return;
  await db.storage.from("ar-scans").remove(data.map((r) => r.path as string));
  await db
    .from("ar_saves")
    .delete()
    .in(
      "id",
      data.map((r) => r.id as string),
    );
}

/** Records a scan the browser just uploaded (a site save, or a timed one with `expires`). */
export async function recordSave(s: {
  path: string;
  name: string;
  radar: string | null;
  scanAt: string | null;
  bytes: number;
  expires: string | null;
}): Promise<ArResult> {
  const { supabase } = await founder();
  if (!/^[0-9a-f-]{36}\.sswx3d$/.test(s.path))
    return { error: "That upload didn't go through." };
  const expires = s.expires ? new Date(s.expires) : null;
  if (expires && !(expires.getTime() > Date.now() + 60_000))
    return { error: "Pick a time at least a minute from now." };
  const { error } = await supabase.from("ar_saves").insert({
    path: s.path,
    name: s.name.trim().slice(0, 80) || "AR scan",
    radar: s.radar && /^[A-Z0-9]{4}$/.test(s.radar) ? s.radar : null,
    scan_at: s.scanAt,
    bytes: Math.round(s.bytes),
    expires_at: expires?.toISOString() ?? null,
  });
  if (error) {
    await supabase.storage.from("ar-scans").remove([s.path]);
    return { error: "It couldn't be saved. Try again." };
  }
  revalidatePath("/admin/ar");
  return {
    ok: expires
      ? `Saved until ${expires.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" })} CT, then it deletes itself.`
      : "Saved on the site until you delete it.",
  };
}

export async function dropSave(id: string): Promise<ArResult> {
  const { supabase } = await founder();
  const { data } = await supabase
    .from("ar_saves")
    .select("path")
    .eq("id", id)
    .maybeSingle();
  if (!data) return { error: "That scan is already gone." };
  await supabase.storage.from("ar-scans").remove([data.path as string]);
  const { error } = await supabase.from("ar_saves").delete().eq("id", id);
  if (error) return { error: "It couldn't be deleted. Try again." };
  revalidatePath("/admin/ar");
  return { ok: "Deleted." };
}
