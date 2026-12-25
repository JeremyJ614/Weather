import { isStyleId } from "@/features/map/styles/types";
import { fitOf } from "@/lib/tv/fits";

/**
 * Jay's Social Corner, "make it on a server" (upgrade list A5). A GIF or video is queued as a
 * `social_jobs` row, drawn on GitHub Actions (scripts/social/render.mjs) and kept two hours.
 * Shared by the admin actions, the render page and the worker's tests.
 */
export const KEEP_MS = 2 * 3600_000;
/**
 * Files the owner chose to keep for later stay until removed, up to this much in all. Supabase's
 * free plan holds 1 GB of files; this leaves the rest to everything else the site stores there.
 */
export const KEPT_CAP_BYTES = 400 * 1024 * 1024;
/** Queued plus working jobs one admin may have at a time. */
export const MAX_ACTIVE = 8;
/**
 * How long a clip may be "working" before it counts as left behind by a run that died: the worker's
 * own limit for it (scripts/social/lib.mjs `limitOf`) and ten minutes.
 */
export function stallOf(j: {
  kind: string;
  max_quality: boolean;
  secs: number;
}) {
  const fps = j.kind === "gif" ? 12.5 : j.max_quality ? 30 : 24;
  const draw = 10 + (Math.round(j.secs * fps) * (j.max_quality ? 6 : 4)) / 60;
  return (Math.min(230, Math.max(35, draw)) + 10) * 60_000;
}

export type RenderKind = "gif" | "video";
export type RenderStatus = "queued" | "working" | "done" | "failed" | "expired";
export type RenderView = {
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
};
export type RenderSpec = {
  scene: string;
  src: string;
  fit: string;
  fitW: number;
  fitH: number;
  style: string;
  kind: RenderKind;
  max: boolean;
  secs: number;
  brand: boolean;
  label: string;
  view: RenderView | null;
  /** The posting pack it belongs to, and the words that go with it. */
  pack: string | null;
  caption: string;
};
/** What the admin page shows for one job. */
export type RenderJob = {
  id: string;
  scene: string;
  label: string;
  kind: RenderKind;
  max_quality: boolean;
  secs: number;
  brand: boolean;
  status: RenderStatus;
  progress: number;
  note: string;
  ext: string | null;
  bytes: number | null;
  w: number | null;
  h: number | null;
  error: string | null;
  created_at: string;
  started_at: string | null;
  done_at: string | null;
  expires_at: string | null;
  /** Kept for later: no two-hour clock, stays until removed. */
  kept: boolean;
  fit: string;
  pack: string | null;
  caption: string;
};
export const JOB_COLUMNS =
  "id, scene, label, kind, max_quality, secs, brand, status, progress, note, ext, bytes, w, h, error, created_at, started_at, done_at, expires_at, kept, fit, pack, caption";

const num = (v: unknown, lo: number, hi: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null;

/** Checks what the browser sent; nothing outside the Social Corner's own options gets through. */
export function cleanSpec(
  raw: unknown,
  known?: (scene: string) => boolean,
): { spec: RenderSpec } | { error: string } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const scene = typeof r.scene === "string" ? r.scene : "";
  if (!/^[a-z0-9-]{2,40}$/.test(scene) || (known && !known(scene)))
    return { error: "Pick a page first." };
  const src = typeof r.src === "string" ? r.src : "";
  if (
    !src.startsWith("/tv?") ||
    src.length > 700 ||
    !/^\/tv\?[\w=&%.:,+~ -]+$/.test(src)
  )
    return { error: "That page address isn't one the Social Corner makes." };
  const q = new URLSearchParams(src.slice(4));
  if (q.get("scene") !== scene || q.get("clean") !== "1")
    return { error: "That page address doesn't match the page." };
  const fit = fitOf(typeof r.fit === "string" ? r.fit : null);
  if (!fit || q.get("fit") !== fit.id) return { error: "Pick a size." };
  const kind = r.kind === "gif" || r.kind === "video" ? r.kind : null;
  if (!kind) return { error: "Pick GIF or video." };
  const secs = num(r.secs, 2, 120);
  if (secs == null) return { error: "Pick a length from 2 to 120 seconds." };
  const style = typeof r.style === "string" ? r.style : "";
  if (style && !isStyleId(style)) return { error: "Unknown basemap." };
  let view: RenderView | null = null;
  const v = r.view as Partial<RenderView> | null | undefined;
  if (v && Array.isArray(v.center)) {
    const lon = num(v.center[0], -180, 180);
    const lat = num(v.center[1], -90, 90);
    const zoom = num(v.zoom, 0, 24);
    const pitch = num(v.pitch, 0, 85);
    const bearing = num(v.bearing, -360, 360);
    if (
      lon != null &&
      lat != null &&
      zoom != null &&
      pitch != null &&
      bearing != null
    )
      view = { center: [lon, lat], zoom, pitch, bearing };
  }
  const label =
    typeof r.label === "string"
      ? r.label
          .replace(/[\u0000-\u001f]/g, "")
          .trim()
          .slice(0, 120)
      : "";
  return {
    spec: {
      scene,
      src,
      fit: fit.id,
      fitW: fit.w,
      fitH: fit.h,
      style,
      kind,
      max: r.max !== false,
      secs: Math.round(secs * 2) / 2,
      brand: r.brand !== false,
      label,
      view,
      pack:
        typeof r.pack === "string" && /^[0-9a-f-]{36}$/.test(r.pack)
          ? r.pack
          : null,
      caption: typeof r.caption === "string" ? r.caption.slice(0, 2400) : "",
    },
  };
}

/** Minutes left to download a ready file, or null when it isn't ready. */
export function minutesLeft(
  j: Pick<RenderJob, "status" | "expires_at">,
  now = Date.now(),
) {
  if (j.status !== "done" || !j.expires_at) return null;
  return Math.max(0, Math.ceil((Date.parse(j.expires_at) - now) / 60_000));
}

/** Whether one more file fits inside the kept-files allowance. */
export function keepRoom(
  usedBytes: number,
  fileBytes: number,
  cap = KEPT_CAP_BYTES,
) {
  return usedBytes + Math.max(0, fileBytes) <= cap;
}

/** The newest jobs plus every kept one (which may be older than the list's window), newest first. */
export function mergeJobs(latest: RenderJob[], kept: RenderJob[]): RenderJob[] {
  const seen = new Set(latest.map((j) => j.id));
  return [...latest, ...kept.filter((j) => !seen.has(j.id))].sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  );
}
