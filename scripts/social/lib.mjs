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

/** How fast a clip plays: the same numbers as FPS_* in src/features/social/make.ts (a test checks). */
export const FPS = { std: 24, high: 30, gif: 12.5 };
export const fpsOf = (job) =>
  job.kind === "gif" ? FPS.gif : job.max_quality ? FPS.high : FPS.std;
export const framesOf = (job) => Math.max(1, Math.round(job.secs * fpsOf(job)));

const MIN = 60_000;
/**
 * How long a clip may take to draw: ten minutes to load, then up to 4 s a frame (6 s at Highest, which
 * is 1.8 times the pixels), never under 35 minutes. The longest stays inside the workflow's own cap
 * (timeout-minutes) even when it starts at the very end of a run (RUN_MS). The admin page keeps the
 * same sums in src/lib/social/jobs.ts.
 */
export const limitOf = (job) =>
  Math.min(
    230 * MIN,
    Math.max(
      35 * MIN,
      10 * MIN + framesOf(job) * (job.max_quality ? 6_000 : 4_000),
    ),
  );
/** A row still "working" after this was left behind by a run that died. */
export const stallOf = (job) => limitOf(job) + 10 * MIN;

/**
 * How many browsers draw a clip at once. The Social Corner videos (scene ids "vid-...") are drawn
 * from the clip's time alone, so any frame can be drawn without the ones before it and the clip
 * splits cleanly; every other screen keeps one browser (its page may keep state from frame to
 * frame). Short clips are not worth the extra page loads. Timed on the runner (4 cores, a 432 frame
 * 1080x1350 video, 2026-12-12): one browser 477 s, two browsers 806 s, three 589 s. The software
 * renderer already uses every core, so the default is one browser; SOCIAL_SHARDS (or the workflow's
 * `shards` input) turns the split on for a bigger machine.
 */
export const SHARD_MIN_FRAMES = 120;
export function shardsOf(job, max = Number(process.env.SOCIAL_SHARDS) || 1) {
  if (!/^vid-/.test(String(job.scene ?? ""))) return 1;
  if (framesOf(job) < SHARD_MIN_FRAMES) return 1;
  return Math.max(1, Math.min(6, Math.floor(max)));
}

/** `frames` split into `k` runs of nearly equal length: [[0, 160], [160, 320], ...]. */
export function rangesOf(frames, k) {
  const out = [];
  for (let i = 0; i < k; i++) {
    const a = Math.floor((frames * i) / k);
    const b = Math.floor((frames * (i + 1)) / k);
    if (b > a) out.push([a, b]);
  }
  return out;
}

/** The address the headless browser opens: the render page with the job's settings (and part of the clip). */
export function renderUrl(site, job, part) {
  const q = new URLSearchParams({
    src: job.src,
    kind: job.kind,
    max: job.max_quality ? "1" : "0",
    secs: String(job.secs),
    brand: job.brand ? "1" : "0",
    w: String(job.fit_w),
    h: String(job.fit_h),
  });
  if (part) {
    q.set("from", String(part[0]));
    q.set("to", String(part[1]));
  }
  if (job.style) q.set("style", job.style);
  if (job.view) q.set("view", JSON.stringify(job.view));
  return `${String(site).replace(/\/$/, "")}/tv-render?${q.toString()}`;
}

/**
 * ffmpeg arguments that turn the numbered frames in `dir` into the file.
 * A GIF gets its own palette (diff mode keeps the moving parts clean); an MP4 is H.264 at a
 * visually lossless rate with even sides, BT.709 color and the index up front so it starts
 * playing at once and every social app takes it.
 * @param {{kind: string, fps: number, dir: string, ext: string, out: string, crf?: number}} o
 */
export function ffmpegArgs({ kind, fps, dir, ext, out, crf = CRF }) {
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
    String(crf),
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

/** Visually lossless, and the tightest a file may be packed. */
export const CRF = 16;
const CRF_MOST = 34;
/** The largest file kept: Supabase's free plan takes 50 MB at a time, whatever the bucket allows. */
export const MAX_BYTES = 50_000_000;
/**
 * The rate to pack a video at that came out too large (six steps halve a file), null when it is as
 * tight as it may be. A long film at Highest is about three times the limit at the first try.
 */
export const tighter = (crf, bytes) => {
  const next = crf + Math.max(1, Math.ceil(6 * Math.log2(bytes / 47_000_000)));
  return crf >= CRF_MOST ? null : Math.min(CRF_MOST, next);
};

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
