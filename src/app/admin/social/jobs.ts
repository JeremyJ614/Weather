"use server";

import { requireAdmin } from "@/lib/auth/admin-guard";
import { dispatch } from "@/lib/jobs/dispatch";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  JOB_COLUMNS,
  KEEP_MS,
  MAX_ACTIVE,
  STALL_MS,
  cleanSpec,
  type RenderJob,
} from "@/lib/social/jobs";

const BUCKET = "social-renders";

/**
 * Social Corner server renders (A5). The admin queues a GIF or video; GitHub Actions draws it
 * (scripts/social/render.mjs) and keeps the file two hours. Reads and writes use the service key
 * after the admin check, since the table has no write policies.
 */
async function me() {
  const { viewer } = await requireAdmin("tv");
  return viewer.id;
}

/** Removes files whose two hours ran out, and gives up on a job that stopped answering. */
async function tidy() {
  const db = supabaseAdmin();
  const now = new Date().toISOString();
  const { data: old } = await db
    .from("social_jobs")
    .select("id, path")
    .eq("status", "done")
    .lt("expires_at", now);
  if (old?.length) {
    const paths = old.map((j) => j.path).filter((p): p is string => !!p);
    if (paths.length) await db.storage.from(BUCKET).remove(paths);
    await db
      .from("social_jobs")
      .update({ status: "expired", path: null, note: "" })
      .in(
        "id",
        old.map((j) => j.id),
      );
  }
  await db
    .from("social_jobs")
    .update({
      status: "failed",
      error: "The render stopped before it finished. Try again.",
    })
    .eq("status", "working")
    .lt("started_at", new Date(Date.now() - STALL_MS).toISOString());
}

export async function queueRender(
  raw: unknown,
): Promise<{ id?: string; now?: boolean; error?: string }> {
  const user = await me();
  // The scene registry is not imported here: its screens are client modules, and a server import
  // of it would ship every one of them with this page. The address check below (scene must match
  // the /tv address) is enough for an admin-only action.
  const c = cleanSpec(raw);
  if ("error" in c) return { error: c.error };
  const { spec } = c;
  const db = supabaseAdmin();
  await tidy();
  const { count } = await db
    .from("social_jobs")
    .select("id", { count: "exact", head: true })
    .in("status", ["queued", "working"]);
  if ((count ?? 0) >= MAX_ACTIVE)
    return {
      error: `${MAX_ACTIVE} are already waiting or being made. Wait for one to finish.`,
    };
  const { data, error } = await db
    .from("social_jobs")
    .insert({
      user_id: user,
      scene: spec.scene,
      label: spec.label,
      src: spec.src,
      fit: spec.fit,
      fit_w: spec.fitW,
      fit_h: spec.fitH,
      style: spec.style,
      kind: spec.kind,
      max_quality: spec.max,
      secs: spec.secs,
      brand: spec.brand,
      view: spec.view,
    })
    .select("id")
    .single();
  if (error || !data) return { error: "It couldn't be queued. Try again." };
  const now = await dispatch("social-render");
  return { id: data.id, now };
}

export async function listRenders(): Promise<RenderJob[]> {
  await me();
  await tidy();
  const { data } = await supabaseAdmin()
    .from("social_jobs")
    .select(JOB_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(20);
  return (data ?? []) as RenderJob[];
}

/** A link that works until the file's two hours are up. */
export async function renderUrl(
  id: string,
): Promise<{ url?: string; name?: string; error?: string }> {
  await me();
  const { data } = await supabaseAdmin()
    .from("social_jobs")
    .select("path, ext, scene, fit, w, h, status, expires_at")
    .eq("id", id)
    .maybeSingle();
  if (!data || data.status !== "done" || !data.path)
    return { error: "That file is no longer kept. Make it again." };
  const left = Math.floor((Date.parse(data.expires_at) - Date.now()) / 1000);
  if (left < 30) return { error: "That file just expired. Make it again." };
  const name = `sswx-${data.scene}-${data.fit}-${data.w}x${data.h}.${data.ext}`;
  const { data: s } = await supabaseAdmin()
    .storage.from(BUCKET)
    .createSignedUrl(data.path, Math.min(left, KEEP_MS / 1000), {
      download: name,
    });
  return s?.signedUrl
    ? { url: s.signedUrl, name }
    : { error: "The link couldn't be made. Try again." };
}

/** Puts a failed or expired job back in line. */
export async function retryRender(
  id: string,
): Promise<{ now?: boolean; error?: string }> {
  await me();
  const db = supabaseAdmin();
  const { error } = await db
    .from("social_jobs")
    .update({
      status: "queued",
      progress: 0,
      note: "",
      error: null,
      started_at: null,
      done_at: null,
      expires_at: null,
      path: null,
    })
    .eq("id", id)
    .in("status", ["failed", "expired"]);
  if (error) return { error: "It couldn't be queued. Try again." };
  return { now: await dispatch("social-render") };
}

export async function removeRender(id: string) {
  await me();
  const db = supabaseAdmin();
  const { data } = await db
    .from("social_jobs")
    .select("path")
    .eq("id", id)
    .maybeSingle();
  if (data?.path) await db.storage.from(BUCKET).remove([data.path]);
  // A job being drawn right now is left to finish; the worker writes to a row that is gone harmlessly.
  await db.from("social_jobs").delete().eq("id", id);
  return { ok: true };
}
