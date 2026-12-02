"use server";

import { getRealViewer } from "@/lib/auth/viewer";
import { supabaseServer } from "@/lib/supabase/server";
import type { Track, WarnPoly } from "@/lib/history/data";

/**
 * Severe Weather History campaigns (Fix list #44, 3rd, item 2): the founder's saved collections of
 * tracks and warnings. Founder only (the table's policies say the same).
 */
export type CampaignRow = {
  id: string;
  name: string;
  tracks: Track[];
  warnings: WarnPoly[];
  updated_at: string;
};
export type CampaignInfo = {
  id: string;
  name: string;
  n: number;
  updated_at: string;
};

async function founder() {
  const v = await getRealViewer();
  if (!v.roles.includes("founder"))
    throw new Error("Campaigns are for the founder only.");
  return supabaseServer();
}

const okTrack = (t: Track) =>
  typeof t?.d === "string" &&
  t.d.length < 200_000 &&
  typeof t.date === "string";
const okWarn = (w: WarnPoly) =>
  typeof w?.d === "string" &&
  w.d.length < 200_000 &&
  ["TO", "SV", "FF"].includes(w.kind);

export async function listCampaigns(): Promise<CampaignInfo[]> {
  const db = await founder();
  const { data } = await db
    .from("history_campaigns")
    .select("id,name,tracks,warnings,updated_at")
    .order("updated_at", { ascending: false })
    .limit(100);
  return (data ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    n: (r.tracks?.length ?? 0) + (r.warnings?.length ?? 0),
    updated_at: r.updated_at,
  }));
}

export async function loadCampaign(id: string): Promise<CampaignRow | null> {
  const db = await founder();
  const { data } = await db
    .from("history_campaigns")
    .select("id,name,tracks,warnings,updated_at")
    .eq("id", id)
    .maybeSingle();
  return (data as CampaignRow | null) ?? null;
}

/** Saves a campaign (a new one when `id` is null) and returns its id. */
export async function saveCampaign(c: {
  id: string | null;
  name: string;
  tracks: Track[];
  warnings: WarnPoly[];
}): Promise<{ id?: string; error?: string }> {
  try {
    const db = await founder();
    const row = {
      name: c.name.trim().slice(0, 80) || "Campaign",
      tracks: c.tracks.filter(okTrack).slice(0, 2000),
      warnings: c.warnings.filter(okWarn).slice(0, 2000),
      updated_at: new Date().toISOString(),
    };
    if (c.id) {
      const { error } = await db
        .from("history_campaigns")
        .update(row)
        .eq("id", c.id);
      return error
        ? { error: "It couldn't be saved. It'll try again on your next pick." }
        : { id: c.id };
    }
    const { data, error } = await db
      .from("history_campaigns")
      .insert(row)
      .select("id")
      .single();
    return error
      ? { error: "It couldn't be saved. Try again." }
      : { id: data.id };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "It couldn't be saved." };
  }
}

export async function deleteCampaign(id: string) {
  const db = await founder();
  await db.from("history_campaigns").delete().eq("id", id);
}
