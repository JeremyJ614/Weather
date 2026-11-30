"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";

export type ScanState = { ok?: string; error?: string } | null;

/** Starts the StormScope workflow at once when Vercel has GITHUB_DISPATCH_TOKEN. */
async function kick() {
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  if (!token) return false;
  const r = await fetch(
    "https://api.github.com/repos/JeremyJ614/Weather/dispatches",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
      },
      body: JSON.stringify({ event_type: "stormscope" }),
      signal: AbortSignal.timeout(8000),
    },
  ).catch(() => null);
  return !!r?.ok;
}

/** Queues a 3D scan: any place, its nearest radar (or a chosen one), the newest or any past scan. */
export async function queueScan(
  _: ScanState,
  fd: FormData,
): Promise<ScanState> {
  const { supabase } = await requireAdmin("stormscope");
  const lat = Number(fd.get("lat"));
  const lon = Number(fd.get("lon"));
  const radar = String(fd.get("radar") ?? "")
    .trim()
    .toUpperCase();
  const at = String(fd.get("at") ?? "latest");
  const name = String(fd.get("name") ?? "")
    .trim()
    .slice(0, 80);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < 10 ||
    lat > 72 ||
    lon < -180 ||
    lon > -60
  )
    return { error: "Pick the storm's place first." };
  if (radar && !/^[A-Z]{4}$/.test(radar))
    return { error: "A radar is four letters, like KTLX." };
  if (at !== "latest" && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at))
    return { error: "Pick the scan's date and time." };
  if (at !== "latest" && Date.parse(`${at}Z`) < Date.UTC(1991, 5, 1))
    return { error: "NOAA's Level II archive starts in June 1991." };
  const { error } = await supabase.from("scope_requests").insert({
    lat: Math.round(lat * 1e4) / 1e4,
    lon: Math.round(lon * 1e4) / 1e4,
    radar: radar || null,
    at,
    name: name || null,
    keep: fd.get("keep") === "on",
  });
  if (error) return { error: "It couldn't be queued. Try again." };
  revalidatePath("/admin/stormscope");
  return {
    ok: (await kick())
      ? "Queued. Building now: about two minutes."
      : "Queued. It starts within ten minutes and takes about two.",
  };
}

/** Takes a kept scan back out of History (and off the site). */
export async function dropScan(volume: string): Promise<ScanState> {
  const { supabase } = await requireAdmin("stormscope");
  if (!/^[A-Z0-9-]{4,40}$/.test(volume)) return { error: "Unknown scan." };
  const { error } = await supabase
    .from("scope_requests")
    .insert({ action: "drop", volume });
  if (error) return { error: "It couldn't be removed. Try again." };
  revalidatePath("/admin/stormscope");
  return {
    ok: (await kick()) ? "Removing it now." : "It goes within ten minutes.",
  };
}
