"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { dispatch } from "@/lib/jobs/dispatch";

export type ScanState = { ok?: string; error?: string } | null;

/** Starts the StormScope workflow at once when Vercel has GITHUB_DISPATCH_TOKEN. */
const kick = () => dispatch("stormscope");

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

export type LoopAsk = {
  radar: string;
  at: string;
  until: string;
  scans: number;
  lat: number;
  lon: number;
  km: number;
  area: [number, number][] | null;
  name: string;
  keep: boolean;
};

/** Queues a 3D loop (Fix list #44 item 6): 1 to 24 scans over a time range inside a drawn area. */
export async function queueLoop(a: LoopAsk): Promise<ScanState> {
  const { supabase } = await requireAdmin("stormscope");
  const t = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
  if (!/^[A-Z]{4}$/.test(a.radar)) return { error: "Pick a radar." };
  if (!t.test(a.at) || !t.test(a.until))
    return { error: "Pick the time range." };
  const span = Date.parse(`${a.until}Z`) - Date.parse(`${a.at}Z`);
  if (!(span > 0 && span <= 6.5 * 3600_000))
    return { error: "Keep the range between a minute and 6 hours." };
  if (Date.parse(`${a.at}Z`) < Date.UTC(1991, 5, 1))
    return { error: "NOAA's Level II archive starts in June 1991." };
  const scans = Math.round(a.scans);
  if (!(scans >= 1 && scans <= 24)) return { error: "Pick 1 to 24 scans." };
  if (!(a.lat >= 10 && a.lat <= 72 && a.lon >= -180 && a.lon <= -60))
    return { error: "Pick the place first." };
  const area =
    Array.isArray(a.area) && a.area.length >= 3 && a.area.length <= 12
      ? a.area
          .filter((p) => p.every(Number.isFinite))
          .map((p) => [
            Math.round(p[0] * 1e4) / 1e4,
            Math.round(p[1] * 1e4) / 1e4,
          ])
      : null;
  const { error } = await supabase.from("scope_requests").insert({
    radar: a.radar,
    at: a.at,
    until: a.until,
    scans,
    lat: Math.round(a.lat * 1e4) / 1e4,
    lon: Math.round(a.lon * 1e4) / 1e4,
    km: Math.max(10, Math.min(160, Math.round(a.km))),
    area,
    name: a.name.trim().slice(0, 80) || null,
    keep: !!a.keep,
  });
  if (error) return { error: "It couldn't be queued. Try again." };
  revalidatePath("/admin/stormscope");
  const mins = `${Math.ceil(scans * 0.75)} to ${Math.ceil(scans * 1.5)} minutes`;
  return {
    ok: (await kick())
      ? `Queued. Building ${scans} scan${scans === 1 ? "" : "s"} now: about ${mins}.`
      : `Queued. It starts within ten minutes and takes about ${mins}.`,
  };
}
