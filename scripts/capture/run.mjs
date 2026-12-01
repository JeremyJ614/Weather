/**
 * Admin → Page capture (Fix it List #44), run by .github/workflows/capture.yml on GitHub Actions.
 *   node run.mjs check  → prints n=<queued count> to $GITHUB_OUTPUT
 *   node run.mjs run    → records every queued request in Chromium and stores the files
 * Reads and writes go through the site's OIDC-checked relay (/api/jobs/sb), so no key lives here.
 * Pages are opened with the same OIDC token in an `x-sswx-capture` header, which lets the
 * capture browser past the sign-in and plan gates.
 */
import { appendFileSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SITE = "https://weather.sswx.space";
const SB = process.env.SUPABASE_URL || "https://katgjzkvscexswsqqooi.supabase.co";

async function oidc() {
  const u = `${process.env.ACTIONS_ID_TOKEN_REQUEST_URL}&audience=weather.sswx.space`;
  const r = await fetch(u, { headers: { authorization: `bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` } });
  if (!r.ok) throw new Error(`oidc ${r.status}`);
  return (await r.json()).value;
}
async function relay(path, init = {}) {
  const token = await oidc();
  const r = await fetch(`${SITE}/api/jobs/sb/${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers || {}) },
  });
  if (!r.ok) throw new Error(`${path} ${r.status} ${(await r.text()).slice(0, 200)}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
const patch = (id, body) =>
  relay(`rest/v1/page_captures?id=eq.${id}`, { method: "PATCH", body: JSON.stringify(body), headers: { prefer: "return=minimal" } });

/** Admin → AR timed saves past their time: files, then rows (Fix list #44 Weather 8). */
async function arExpiry() {
  const now = new Date().toISOString();
  const rows = (await relay(`rest/v1/ar_saves?select=id,path&expires_at=lt.${now}`)) || [];
  if (!rows.length) return;
  await relay("storage/v1/object/ar-scans", {
    method: "DELETE",
    body: JSON.stringify({ prefixes: rows.map((r) => r.path) }),
  }).catch(() => {});
  await relay(`rest/v1/ar_saves?id=in.(${rows.map((r) => r.id).join(",")})`, { method: "DELETE", headers: { prefer: "return=minimal" } });
}

async function cleanup() {
  await arExpiry().catch((e) => console.log("ar expiry:", String(e)));
  const old = new Date(Date.now() - 2 * 864e5).toISOString();
  const rows = (await relay(`rest/v1/page_captures?select=id,kind&created_at=lt.${old}`)) || [];
  if (!rows.length) return;
  await relay("storage/v1/object/captures", {
    method: "DELETE",
    body: JSON.stringify({ prefixes: rows.map((r) => `${r.id}.${r.kind}`) }),
  }).catch(() => {});
  await relay(`rest/v1/page_captures?created_at=lt.${old}`, { method: "DELETE", headers: { prefer: "return=minimal" } });
}

/** The page size the browser uses for a file of w×h pixels: phone-shaped pages stay phone-wide. */
function view(w, h) {
  if (w === h) return { width: 600, height: 600 };
  if (w > h) return { width: 1280, height: Math.round((1280 * h) / w) };
  const width = h / w > 2 ? 412 : 432;
  return { width, height: Math.round((width * h) / w) };
}

async function upload(id, kind, file) {
  const type = { png: "image/png", gif: "image/gif", mp4: "video/mp4" }[kind];
  const name = `${id}.${kind}`;
  const signed = await relay(`storage/v1/object/upload/sign/captures/${name}`, { method: "POST", body: "{}", headers: { "x-upsert": "true" } });
  const r = await fetch(`${SB}/storage/v1${signed.url}`, { method: "PUT", body: readFileSync(file), headers: { "content-type": type, "x-upsert": "true" } });
  if (!r.ok) throw new Error(`upload ${r.status} ${(await r.text()).slice(0, 200)}`);
  return `${SB}/storage/v1/object/public/captures/${name}`;
}

async function capture(chromium, row) {
  const v = view(row.w, row.h);
  const dir = mkdtempSync(join(tmpdir(), "cap-"));
  const moving = row.kind !== "png";
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"] });
  try {
    const ctx = await browser.newContext({
      viewport: v,
      deviceScaleFactor: moving ? 1 : row.w / v.width,
      // Playwright records at the page's own size (it never scales up); ffmpeg scales to the file size.
      ...(moving ? { recordVideo: { dir, size: v } } : {}),
    });
    // The pass goes to this site only: a custom header on map or tile requests would fail their CORS checks.
    const pass = await oidc();
    await ctx.route(`${SITE}/**`, (route) =>
      route.continue({ headers: { ...route.request().headers(), "x-sswx-capture": pass } }),
    );
    await ctx.addInitScript(() => {
      try {
        for (const [k, val] of [
          ["sswx-tour", "done"],
          ["sswx-showcase-last", String(Date.now())],
          ["sswx-news", "2026-10-27"],
          ["sswx-gate-seen", "1"],
          ["sswx-intro", "off"],
        ])
          localStorage.setItem(k, val);
      } catch {}
    });
    const page = await ctx.newPage();
    const t0 = Date.now();
    await page.goto(SITE + row.path, { waitUntil: "domcontentloaded", timeout: 60000 });
    // Maps, globes and charts finish drawing after the page loads.
    await page.waitForTimeout(10000);
    const settle = (Date.now() - t0) / 1000;
    const out = join(dir, `out.${row.kind}`);
    if (!moving) {
      await page.screenshot({ path: out, type: "png" });
      await ctx.close();
    } else {
      await page.waitForTimeout(row.secs * 1000 + 500);
      await ctx.close();
      const webm = join(dir, readdirSync(dir).find((f) => f.endsWith(".webm")));
      const ff = (args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" });
      if (row.kind === "mp4")
        ff([
          "-ss", String(settle), "-i", webm, "-t", String(row.secs),
          "-vf", `scale=${row.w - (row.w % 2)}:${row.h - (row.h % 2)}:flags=lanczos`,
          "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-preset", "veryfast", "-movflags", "+faststart", "-an", out,
        ]);
      else
        ff([
          "-ss", String(settle), "-t", String(row.secs), "-i", webm,
          "-vf", `fps=12,scale=${Math.min(720, row.w)}:-2:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`,
          out,
        ]);
    }
    return await upload(row.id, row.kind, out);
  } finally {
    await browser.close();
  }
}

const mode = process.argv[2];
if (mode === "check") {
  const rows = (await relay("rest/v1/page_captures?select=id&status=eq.queued&limit=20")) || [];
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `n=${rows.length}\n`);
  console.log(`queued: ${rows.length}`);
  await cleanup().catch((e) => console.log("cleanup:", String(e)));
} else if (mode === "run") {
  const { chromium } = await import("playwright");
  const rows = (await relay("rest/v1/page_captures?select=*&status=eq.queued&order=created_at&limit=8")) || [];
  for (const row of rows) {
    console.log("capture", row.id, row.path, row.kind, row.w, row.h);
    await patch(row.id, { status: "working" });
    try {
      const url = await capture(chromium, row);
      await patch(row.id, { status: "done", url, done_at: new Date().toISOString() });
    } catch (e) {
      console.log("failed", String(e));
      await patch(row.id, { status: "failed", error: String(e).slice(0, 300) });
    }
  }
}
