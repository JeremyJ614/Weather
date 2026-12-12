// Draws one Social Corner clip in a headless Chrome and returns the numbered frames' folder.
// The page (/tv-render) runs the same frame loop as the admin page; this side only catches each
// frame it posts and writes it to disk (render.mjs encodes and uploads them).
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { frameName, parseFrameUrl, renderUrl } from "./lib.mjs";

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
];
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/**
 * @param {{site: string, job: object, dir: string, onProgress: (p: number, note: string) => void,
 *   channel?: string, stallMs?: number, limitMs?: number}} o
 * @returns {Promise<{w: number, h: number, frames: number, fps: number, ext: string}>}
 */
export async function capture({
  site,
  job,
  dir,
  onProgress,
  channel = "chrome",
  stallMs = 300_000,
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
    const res = await page.goto(renderUrl(site, job), {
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
