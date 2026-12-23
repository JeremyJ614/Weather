// Draws one Social Corner clip in a headless Chrome and returns the numbered frames' folder.
// The page (/tv-render) runs the same frame loop as the admin page; this side only catches each
// frame it posts and writes it to disk (render.mjs encodes and uploads them).
import { mkdir, rm, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import {
  frameName,
  framesOf,
  parseFrameUrl,
  rangesOf,
  renderUrl,
  shardsOf,
} from "./lib.mjs";

// SwiftShader: a software WebGL, so the map draws on a runner with no graphics card.
const ARGS = [
  "--no-sandbox",
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
  "--ignore-gpu-blocklist",
  "--enable-webgl",
  "--hide-scrollbars",
  "--mute-audio",
  "--autoplay-policy=no-user-gesture-required",
  // Nobody watches this screen, so nothing waits for its next refresh (a chase film's frame took
  // 1.4 s with the limit and 0.84 s without, on four cores).
  "--disable-gpu-vsync",
  "--disable-frame-rate-limit",
];
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/**
 * One browser drawing `part` (frames from, to) of the clip, or all of it when `part` is absent.
 * @param {{site: string, job: object, dir: string, onProgress: (p: number, note: string) => void,
 *   part?: [number, number], gate?: {stop: boolean}, channel?: string, stallMs?: number, limitMs?: number}} o
 * @returns {Promise<{w: number, h: number, frames: number, fps: number, ext: string}>}
 */
async function captureOne({
  site,
  job,
  dir,
  onProgress,
  part,
  gate = { stop: false },
  channel = "chrome",
  // A film loads all of its radar and map before its first frame, and gives up by itself at five.
  stallMs = 420_000,
  limitMs = 3_600_000,
}) {
  const ext = job.kind === "gif" ? "png" : "jpg";
  await mkdir(dir, { recursive: true });
  const browser = await chromium.launch({ channel, args: ARGS });
  try {
    const ctx = await browser.newContext({
      viewport: { width: job.fit_w, height: job.fit_h },
      deviceScaleFactor: 1,
      colorScheme: "dark",
      serviceWorkers: "block",
    });
    const page = await ctx.newPage();
    let last = Date.now();
    let frames = 0;
    let writing = Promise.resolve();
    await page.route("**/__sswx/**", async (route) => {
      const req = route.request();
      const url = req.url();
      last = Date.now();
      if (url.includes("/__sswx/progress")) {
        const u = new URL(url);
        onProgress(
          Number(u.searchParams.get("p")) || 0,
          (u.searchParams.get("note") ?? "").slice(0, 120),
        );
        return route.fulfill({ status: 204 });
      }
      const f = parseFrameUrl(url);
      const body = req.postDataBuffer();
      if (!f || !body) return route.fulfill({ status: 400 });
      writing = writing.then(() =>
        writeFile(`${dir}/${frameName(f.n, ext)}`, body),
      );
      await writing;
      frames = Math.max(frames, f.n + 1);
      return route.fulfill({ status: 204 });
    });
    page.on("pageerror", (e) =>
      console.log("page error:", String(e).slice(0, 200)),
    );
    const res = await page.goto(renderUrl(site, job, part), {
      waitUntil: "domcontentloaded",
      timeout: 90_000,
    });
    // A redirect to the sign-up gate or an error page means the render page is not open to us.
    if (!res?.ok() || new URL(page.url()).pathname !== "/tv-render")
      throw new Error(
        `The render page could not be opened (${res?.status() ?? "no answer"}).`,
      );
    const t0 = Date.now();
    for (;;) {
      const s = await page
        .evaluate(() => window.__sswxRender ?? null)
        .catch(() => null);
      if (s?.state === "done")
        return { w: s.w, h: s.h, frames: s.frames || frames, fps: s.fps, ext };
      if (s?.state === "failed")
        throw new Error(s.error || "The render failed.");
      if (gate.stop) throw new Error("Another part of the clip failed.");
      if (!s && Date.now() - t0 > 60_000)
        throw new Error("The render page did not start.");
      if (Date.now() - last > stallMs)
        throw new Error("The page stopped drawing, so the clip was not made.");
      if (Date.now() - t0 > limitMs)
        throw new Error("The clip took too long to draw.");
      await sleep(1000);
    }
  } finally {
    await browser.close().catch(() => {});
  }
}

/**
 * Draws the clip and returns the numbered frames' folder. A Social Corner video is split across
 * a few browsers (lib.mjs `shardsOf`), each drawing its own run of frames into the same folder, so
 * it finishes in about a third of the time; anything else is drawn by one browser as before.
 * @param {{site: string, job: object, dir: string, onProgress: (p: number, note: string) => void,
 *   channel?: string, stallMs?: number, limitMs?: number, shards?: number}} o
 * @returns {Promise<{w: number, h: number, frames: number, fps: number, ext: string}>}
 */
export async function capture(o) {
  const total = framesOf(o.job);
  const k = o.shards ?? shardsOf(o.job);
  if (k <= 1) return captureOne(o);
  const parts = rangesOf(total, k);
  try {
    const gate = { stop: false };
    const done = parts.map(() => 0);
    const report =
      (i, [a, b]) =>
      (p) => {
        done[i] = Math.round(Math.min(1, Math.max(0, p)) * (b - a));
        const sum = done.reduce((x, y) => x + y, 0);
        o.onProgress(sum / total, `${sum} of ${total} frames`);
      };
    const runs = await Promise.all(
      parts.map((part, i) =>
        captureOne({ ...o, part, gate, onProgress: report(i, part) }).catch(
          (e) => {
            gate.stop = true;
            throw e;
          },
        ),
      ),
    );
    const frames = runs.reduce((x, r) => x + r.frames, 0);
    if (frames !== total)
      throw new Error(`The parts drew ${frames} of ${total} frames.`);
    return { ...runs[0], frames };
  } catch (e) {
    // A page that does not know parts yet (a deploy still going out) or one part failing: the
    // whole clip in one browser, as before.
    console.log(
      "parts failed, drawing in one browser:",
      String(e).slice(0, 200),
    );
    await rm(o.dir, { recursive: true, force: true }).catch(() => {});
    return captureOne(o);
  }
}
