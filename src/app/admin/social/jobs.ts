"use server";

import { after } from "next/server";
import { requireAdmin } from "@/lib/auth/admin-guard";
import {
  dispatch,
  dispatchWhy,
  type DispatchResult,
} from "@/lib/jobs/dispatch";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  JOB_COLUMNS,
  KEEP_MS,
  KEPT_CAP_BYTES,
  MAX_ACTIVE,
  cleanSpec,
  keepRoom,
  mergeJobs,
  stallOf,
  type RenderJob,
} from "@/lib/social/jobs";

const BUCKET = "social-renders";
// A server takes a job 5 to 15 seconds after the tap, so half a minute of silence is a lost start.
const KICK_AFTER_MS = 30_000;
const KICK_EVERY_MS = 45_000;

/**
 * Social Corner server renders (A5). The admin queues a GIF or video; GitHub Actions draws it
 * (scripts/social/render.mjs) and keeps the file two hours. Reads and writes use the service key
 * after the admin check, since the table has no write policies.
 */
async function me() {
  const { viewer } = await requireAdmin("tv");
  return viewer.id;
}

/** A job left "working" by a server run that died. */
const left = (
  j: Parameters<typeof stallOf>[0] & { started_at: string | null },
) => !!j.started_at && Date.parse(j.started_at) < Date.now() - stallOf(j);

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
  // What nobody made again within two months isn't a "recent" any more (favorites always stay).
  await db
    .from("social_recipes")
    .delete()
    .eq("star", false)
    .lt("used_at", new Date(Date.now() - 60 * 86_400_000).toISOString());
  const { data: going } = await db
    .from("social_jobs")
    .select("id, kind, max_quality, secs, started_at, tries")
    .eq("status", "working");
  const gone = (going ?? []).filter(left);
  // A server that stopped halfway gets one more go by itself before anyone is asked.
  const once = gone.filter((j) => !j.tries);
  if (once.length) {
    const { data } = await db
      .from("social_jobs")
      .update({
        status: "queued",
        progress: 0,
        note: "",
        started_at: null,
        tries: 1,
        kicked_at: now,
      })
      .eq("status", "working")
      .in(
        "id",
        once.map((j) => j.id),
      )
      .select("id");
    if (data?.length) await dispatch("social-render");
  }
  const dead = gone.filter((j) => j.tries);
  if (dead.length)
    await db
      .from("social_jobs")
      .update({
        status: "failed",
        error: "The render stopped before it finished. Try again.",
      })
      .eq("status", "working")
      .in(
        "id",
        dead.map((j) => j.id),
      );
}

export async function queueRender(raw: unknown): Promise<{
  id?: string;
  now?: boolean;
  /** GitHub's answer when it would not start the job. */
  why?: DispatchResult;
  error?: string;
}> {
  const user = await me();
  // The scene registry is not imported here: its screens are client modules, and a server import
  // of it would ship every one of them with this page. The address check below (scene must match
  // the /tv address) is enough for an admin-only action.
  const c = cleanSpec(raw);
  if ("error" in c) return { error: c.error };
  const { spec } = c;
  const db = supabaseAdmin();
  // Nothing may stand between the tap and the server's start: the clean-up runs after the reply.
  after(tidy);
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
      pack: spec.pack,
      caption: spec.caption,
    })
    .select("id")
    .single();
  if (error || !data) return { error: "It couldn't be queued. Try again." };
  const d = await dispatchWhy("social-render");
  return { id: data.id, now: d.ok, why: d.ok ? undefined : d };
}

/**
 * A job still waiting half a minute after it was queued means the start was lost (GitHub turned the
 * call down or timed out): ask again, at most every 45 seconds. The row's kicked_at is claimed in
 * the same write, so two open pages never ask twice. The hourly schedule is no safety net: GitHub
 * runs it only a few times a day.
 */
async function kick(rows: RenderJob[]) {
  const now = Date.now();
  const late = rows.find(
    (j) =>
      j.status === "queued" &&
      Date.parse(j.created_at) < now - KICK_AFTER_MS &&
      Date.parse(j.created_at) > now - 6 * 3_600_000,
  );
  if (!late) return;
  const since = new Date(now - KICK_EVERY_MS).toISOString();
  const { data } = await supabaseAdmin()
    .from("social_jobs")
    .update({ kicked_at: new Date(now).toISOString() })
    .eq("id", late.id)
    .eq("status", "queued")
    .or(`kicked_at.is.null,kicked_at.lt.${since}`)
    .select("id");
  if (data?.length) await dispatch("social-render");
}

export async function listRenders(): Promise<RenderJob[]> {
  await me();
  const db = supabaseAdmin();
  const read = async () => {
    const [latest, kept] = await Promise.all([
      db
        .from("social_jobs")
        .select(JOB_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(20),
      db
        .from("social_jobs")
        .select(JOB_COLUMNS)
        .eq("kept", true)
        .eq("status", "done")
        .order("created_at", { ascending: false })
        .limit(60),
    ]);
    return mergeJobs(
      (latest.data ?? []) as unknown as RenderJob[],
      (kept.data ?? []) as unknown as RenderJob[],
    );
  };
  const rows = await read();
  await kick(rows);
  // The page asks every few seconds while something is being made, so the clean-up writes run only
  // when a row on the list needs them (each call is a Vercel function run on the free plan).
  const now = Date.now();
  const stale = rows.some(
    (j) =>
      (j.status === "done" &&
        !j.kept &&
        j.expires_at &&
        Date.parse(j.expires_at) < now) ||
      (j.status === "working" && left(j)),
  );
  if (!stale) return rows;
  await tidy();
  return read();
}

/** A link that works until the file's two hours are up (two hours at a time for a kept file). */
export async function renderUrl(
  id: string,
): Promise<{ url?: string; name?: string; error?: string }> {
  await me();
  const { data } = await supabaseAdmin()
    .from("social_jobs")
    .select("path, ext, scene, fit, w, h, status, expires_at, kept")
    .eq("id", id)
    .maybeSingle();
  if (!data || data.status !== "done" || !data.path)
    return { error: "That file is no longer kept. Make it again." };
  const left = data.kept
    ? KEEP_MS / 1000
    : Math.floor((Date.parse(data.expires_at) - Date.now()) / 1000);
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
      kept: false,
      tries: 0,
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

/**
 * Keep a finished file for later (no two-hour clock) or hand it back to the clock. Kept files are
 * capped so Supabase's free 1 GB of file storage stays safe.
 */
export async function keepRender(
  id: string,
  keep: boolean,
): Promise<{ error?: string }> {
  await me();
  const db = supabaseAdmin();
  const { data: j } = await db
    .from("social_jobs")
    .select("status, bytes")
    .eq("id", id)
    .maybeSingle();
  if (!j || j.status !== "done")
    return { error: "Only a finished file can be kept. Make it again first." };
  if (keep) {
    const { data: rows } = await db
      .from("social_jobs")
      .select("bytes")
      .eq("kept", true)
      .eq("status", "done")
      .neq("id", id);
    const used = (rows ?? []).reduce((n, r) => n + Number(r.bytes ?? 0), 0);
    if (!keepRoom(used, Number(j.bytes ?? 0)))
      return {
        error: `Kept files are at their ${Math.round(KEPT_CAP_BYTES / 1048576)} MB limit, which protects the free file storage. Remove one first.`,
      };
  }
  const { error } = await db
    .from("social_jobs")
    .update(
      keep
        ? { kept: true, expires_at: null }
        : {
            kept: false,
            expires_at: new Date(Date.now() + KEEP_MS).toISOString(),
          },
    )
    .eq("id", id)
    .eq("status", "done");
  return error ? { error: "It couldn't be saved. Try again." } : {};
}
