import type {
  AskJob,
  DiffJob,
  FrameJob,
  FrameOut,
  MaxJob,
  RadarJob,
  RawJob,
  SeriesJob,
} from "./frame.worker";

/**
 * A couple of workers that draw model frames on the device (frame.worker.ts). A field and its
 * zoomed redraws go to the same worker, which keeps the field it just read.
 */
let pool: Hand[] | null = null;
type Hand = {
  post: (job: object) => void;
  close: () => void;
};
let seq = 0;
type Answer = Exclude<FrameOut, { error: string }>;
const waiting = new Map<
  number,
  { ok: (o: Answer) => void; no: (e: Error) => void }
>();

/** A phone or tablet: its memory is shared with everything else on the screen. */
export const onPhone = () => matchMedia("(pointer: coarse)").matches;

/** Can this browser draw frames itself? */
const BROKEN_KEY = "sswx-model-worker-broken";
/** This device draws model frames itself unless its worker stalled here in the last week. */
export const canDraw = () => {
  if (typeof window === "undefined" || typeof Worker !== "function")
    return false;
  return !recentlyBroken();
};
/** The worker stalled on this device in the last week (frames are then drawn on the page). */
function recentlyBroken() {
  try {
    const t = Number(localStorage.getItem(BROKEN_KEY) || 0);
    return Date.now() - t < 7 * 86400_000;
  } catch {
    return false;
  }
}
function markBroken() {
  try {
    localStorage.setItem(BROKEN_KEY, String(Date.now()));
  } catch {
    /* private mode */
  }
}

/** The shared kind wouldn't start here: this page uses its own. */
let sharedFailed = false;

function workers() {
  if (!pool) {
    // A phone gets one: each worker keeps its own fields and graphics memory, and two of them
    // beside the map were enough for a phone to close the app (2026-12-26).
    const n = onPhone()
      ? 1
      : Math.max(1, Math.min(2, (navigator.hardwareConcurrency || 2) - 1));
    // A worker that can't start (script blocked, older webview) fails every job it holds,
    // and the next frame tries a fresh one.
    const failed = () => {
      for (const [id, p] of waiting) {
        waiting.delete(id);
        p.no(new Error("worker failed to start"));
      }
      pool = null;
    };
    const heard = (e: MessageEvent<FrameOut>) => {
      const d = e.data;
      const p = waiting.get(d.id);
      if (!p) return;
      waiting.delete(d.id);
      if ("error" in d) p.no(new Error(d.error));
      else p.ok(d);
    };
    // Tabs on a computer share the workers and what they have read; a phone rests its hidden
    // tabs, and each page keeps its own.
    const shared =
      typeof SharedWorker === "function" &&
      !sharedFailed &&
      matchMedia("(hover: hover) and (pointer: fine)").matches;
    pool = Array.from({ length: n }, (_, i): Hand => {
      if (shared) {
        const w = new SharedWorker(
          new URL("./frame.worker.ts", import.meta.url),
          { type: "module", name: `sswx-maps-${i}` },
        );
        w.onerror = () => {
          sharedFailed = true;
          failed();
        };
        w.port.onmessage = heard;
        return {
          post: (job) => w.port.postMessage(job),
          close: () => w.port.close(),
        };
      }
      const w = new Worker(new URL("./frame.worker.ts", import.meta.url), {
        type: "module",
      });
      w.onerror = failed;
      w.onmessage = heard;
      return {
        post: (job) => w.postMessage(job),
        close: () => w.terminate(),
      };
    });
  }
  return pool;
}

type Drawn = {
  png: Blob;
  cities: (number | null)[] | null;
  values?: (number | null)[] | null;
};
let reported = false;
/** Reports a frame that failed every way, once per visit, to admin → Errors. */
export function reportFrameFailure(e: unknown) {
  if (reported) return;
  reported = true;
  setTimeout(() => {
    throw new Error(`Model frame failed: ${String(e).slice(0, 200)}`);
  });
}

/**
 * Draws a frame in a worker, or on the page itself where the worker can't (an older phone or
 * app webview). A frame that fails both ways is reported to admin → Errors once per visit.
 */
export async function drawFrame(
  job: Omit<FrameJob, "id">,
  /** The caller has another way to get the frame, so a failure here is not yet an error. */
  quiet = false,
): Promise<Drawn> {
  try {
    return await inWorker<Drawn>(job, job.url + job.recipe.key, WORKER_MS);
  } catch (e) {
    // With the server as the other way, a phone whose worker failed is not made to draw on
    // the page (that freezes it); the server draws the frame instead.
    if (quiet) throw e;
    try {
      const { drawJob } = await import("./draw");
      return await within(drawJob(job), PAGE_MS, "drawing on the page");
    } catch (e) {
      if (!quiet) reportFrameFailure(e);
      throw e;
    }
  }
}

/** A frame this long in the worker with no answer is stuck (a heavy one on a slow link still has the server racing it, see ModelViewer). */
const WORKER_MS = 40000;
/** The page draws too, with the same limit, so no frame waits forever. */
const PAGE_MS = 60000;
let workerAnswered = false;
let workerBroken = false;
let reportedWorker = false;

/** Reports once per visit that the worker never answered, so admin → Errors shows what a device is doing. */
function reportWorker(why: string) {
  if (reportedWorker) return;
  reportedWorker = true;
  setTimeout(() => {
    throw new Error(`Model worker: ${why}`);
  });
}

function inWorker<T>(
  job:
    | Omit<FrameJob, "id">
    | Omit<SeriesJob, "id">
    | Omit<DiffJob, "id">
    | Omit<MaxJob, "id">
    | Omit<RadarJob, "id">
    | Omit<RawJob, "id">
    | Omit<AskJob, "id">,
  /** What picks the worker: a field and its redraws share one. */
  key: string,
  limit: number,
) {
  // A worker that never answered a single job on this device is not used again this visit
  // (or this week): the callers then draw on the page.
  if (workerBroken || typeof Worker !== "function" || recentlyBroken())
    return Promise.reject(new Error("worker unavailable"));
  const id = ++seq;
  const ws = workers();
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return new Promise<T>((ok, no) => {
    const timer = setTimeout(() => {
      waiting.delete(id);
      // Only a single frame's silence proves the worker is stuck: a long run of
      // steps can simply be slow on a busy link (W8: that marked phones broken for a week).
      if (!workerAnswered && limit <= WORKER_MS) {
        workerBroken = true;
        markBroken();
        reportWorker("never answered");
        for (const w of ws) w.close();
        pool = null;
        for (const [k, p] of waiting) {
          waiting.delete(k);
          p.no(new Error("worker never answered"));
        }
      }
      no(new Error("worker timed out"));
    }, limit);
    waiting.set(id, {
      ok: (o) => {
        clearTimeout(timer);
        workerAnswered = true;
        ok(o as T);
      },
      no: (e) => {
        clearTimeout(timer);
        no(e);
      },
    });
    ws[Math.abs(h) % ws.length].post({ ...job, id });
  });
}

/** An MRMS radar map drawn from NOAA's own file (see `drawRadar`), in a worker or on the page. */
export async function drawMrms(job: Omit<RadarJob, "id">) {
  type Out = Awaited<ReturnType<typeof import("./draw").drawRadar>>;
  try {
    return await inWorker<Out>(job, job.mrms, WORKER_MS);
  } catch {
    const { drawRadar } = await import("./draw");
    return await within(drawRadar(job), PAGE_MS, "drawing the radar map");
  }
}

/** An MRMS map's own measurements for the smooth loop (see `rawRadar`), in a worker or on the page. */
export async function readRaw(job: Omit<RawJob, "id" | "raw">) {
  type Out = Awaited<ReturnType<typeof import("./draw").rawRadar>>;
  const j = { ...job, raw: true as const };
  try {
    return await inWorker<Out>(j, j.mrms, WORKER_MS);
  } catch {
    const { rawRadar } = await import("./draw");
    return await within(rawRadar(j), PAGE_MS, "reading the radar map");
  }
}

/** What a map says at some places (see `askField`): the field is already with the worker. */
export async function askMap(
  job: Parameters<typeof import("./draw").askField>[0],
) {
  type Out = Awaited<ReturnType<typeof import("./draw").askField>>;
  const key = "mrms" in job ? job.mrms : job.url + job.recipe.key;
  try {
    return (await inWorker<Out>(job as Omit<AskJob, "id">, key, WORKER_MS))
      .read;
  } catch {
    const { askField } = await import("./draw");
    return (await within(askField(job), PAGE_MS, "reading the map")).read;
  }
}

/**
 * Fields added up, a picture after each step (see `drawSeries`), in a worker or on the page. The
 * pictures that came out before a step NOAA doesn't have are kept.
 */
export async function drawTotals(job: Omit<SeriesJob, "id">) {
  type Out = { png: Blob; values: (number | null)[] | null }[];
  const ms = 30000 + job.steps.length * 6000;
  try {
    return (await inWorker<{ steps: Out }>(job, job.steps[0].url, ms)).steps;
  } catch {
    const { drawSeries } = await import("./draw");
    return await within(drawSeries(job), ms, "adding up the forecast");
  }
}

/**
 * Change from a base field, a pair of pictures per step (see `drawDiffs`), in a worker or on the
 * page. The pictures that came out before a step NOAA doesn't have are kept.
 */
export async function drawChanges(job: Omit<DiffJob, "id">) {
  type Out = Awaited<ReturnType<typeof import("./draw").drawDiffs>>;
  const ms = 40000 + (job.steps.length + job.bases.length) * 5000;
  try {
    return (await inWorker<{ diffs: Out }>(job, job.steps[0].url, ms)).diffs;
  } catch {
    const { drawDiffs } = await import("./draw");
    return await within(drawDiffs(job), ms, "measuring the change");
  }
}

/** Rejects if `p` hasn't settled in `ms`. */
function within<T>(p: Promise<T>, ms: number, what: string) {
  return new Promise<T>((ok, no) => {
    const t = setTimeout(() => no(new Error(`${what} timed out`)), ms);
    p.then(
      (v) => (clearTimeout(t), ok(v)),
      (e) => (clearTimeout(t), no(e)),
    );
  });
}

/**
 * Each day's highest (and lowest) value over its fields, a picture per day (see `drawMaxima`), in
 * a worker or on the page: the week's forecast highs.
 */
export async function drawHighs(job: Omit<MaxJob, "id">) {
  type Out = Awaited<ReturnType<typeof import("./draw").drawMaxima>>;
  const n = job.days.reduce((a, d) => a + d.steps.length, 0);
  const ms = 40000 + n * 2500;
  try {
    return (await inWorker<{ maxima: Out }>(job, job.days[0].steps[0].url, ms))
      .maxima;
  } catch {
    const { drawMaxima } = await import("./draw");
    return await within(drawMaxima(job), ms, "finding each day's high");
  }
}
