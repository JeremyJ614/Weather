// Pure helpers for the Social Corner server render (render.mjs, capture.mjs). Kept free of any
// network or process work so tests/social-render.test.ts can cover them.

/** Frames are numbered from zero and padded so ffmpeg reads them in order. */
export const frameName = (n, ext) =>
  `${String(Math.max(0, Math.floor(n))).padStart(6, "0")}.${ext}`;

/** The frame the page posted: `/__sswx/frame?n=12&ms=40`. */
export function parseFrameUrl(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.pathname !== "/__sswx/frame") return null;
  const n = Number(u.searchParams.get("n"));
  const ms = Number(u.searchParams.get("ms"));
  if (!Number.isInteger(n) || n < 0 || n > 100_000) return null;
  return { n, ms: Number.isFinite(ms) ? ms : 0 };
}

/** The address the headless browser opens: the render page with the job's settings. */
export function renderUrl(site, job) {
  const q = new URLSearchParams({
    src: job.src,
    kind: job.kind,
    max: job.max_quality ? "1" : "0",
    secs: String(job.secs),
    brand: job.brand ? "1" : "0",
    w: String(job.fit_w),
    h: String(job.fit_h),
  });
  if (job.style) q.set("style", job.style);
  if (job.view) q.set("view", JSON.stringify(job.view));
  return `${String(site).replace(/\/$/, "")}/tv-render?${q.toString()}`;
}

/**
 * ffmpeg arguments that turn the numbered frames in `dir` into the file.
 * A GIF gets its own palette (diff mode keeps the moving parts clean); an MP4 is H.264 at a
 * visually lossless rate with even sides, BT.709 color and the index up front so it starts
 * playing at once and every social app takes it.
 */
export function ffmpegArgs({ kind, fps, dir, ext, out }) {
  const input = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-framerate",
    String(fps),
    "-i",
    `${dir}/%06d.${ext}`,
  ];
  if (kind === "gif")
    return [
      ...input,
      "-vf",
      "split[a][b];[a]palettegen=max_colors=256:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle",
      "-loop",
      "0",
      out,
    ];
  return [
    ...input,
    "-vf",
    "scale=trunc(iw/2)*2:trunc(ih/2)*2:flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p",
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "16",
    "-profile:v",
    "high",
    "-colorspace",
    "bt709",
    "-color_primaries",
    "bt709",
    "-color_trc",
    "bt709",
    "-color_range",
    "tv",
    "-movflags",
    "+faststart",
    "-an",
    out,
  ];
}

/** What the job's file is called in the bucket, and what it is. */
export const fileOf = (id, kind) => ({
  name: `${id}.${kind === "gif" ? "gif" : "mp4"}`,
  ext: kind === "gif" ? "gif" : "mp4",
  type: kind === "gif" ? "image/gif" : "video/mp4",
});

/** The finished file stays this long (matches src/lib/social/jobs.ts KEEP_MS). */
export const KEEP_MS = 2 * 60 * 60 * 1000;

/** Share of the bar the frames take; the encode and upload fill the rest. */
export const FRAME_SHARE = 0.88;
export const barOf = (p) =>
  Math.round(Math.min(1, Math.max(0, p)) * FRAME_SHARE * 1000) / 1000;
