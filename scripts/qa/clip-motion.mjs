#!/usr/bin/env node
/**
 * Regression check for bug 309 (Jet Stream Globe clips came out frozen): opens each globe screen
 * as Social Corner does (`?clean=1`, the clip clock), records 3 seconds the way `makeFile` does and
 * fails when the last frame matches the first. Software GL, like the server render.
 *   BASE_URL=http://localhost:3000 node scripts/qa/clip-motion.mjs
 */
import { chromium } from "playwright";

const BASE = (process.env.BASE_URL || "http://localhost:3000").replace(
  /\/$/,
  "",
);
const CASES = [
  ["globe-jet", "o.level=jet"],
  ["globe-jet", "o.level=mid"],
  ["globe-jet", "o.level=low"],
  ["globe-jet", "o.level=sfc"],
  ["globe-pulse", ""],
];
const browser = await chromium.launch({
  args: [
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
  ],
});
let bad = 0;
for (const [scene, q] of CASES) {
  const page = await browser.newPage({ viewport: { width: 540, height: 960 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${BASE}/tv?scene=${scene}&clean=1&${q}`, {
    timeout: 90_000,
  });
  await page.waitForFunction(() => window.__sswxTv?.ready(), null, {
    timeout: 90_000,
  });
  await page.waitForTimeout(1500);
  const r = await page.evaluate(async () => {
    const h = window.__sswxTv;
    const mo = await h.begin(1, false, { fps: 12.5 });
    const thumb = (c) => {
      const t = document.createElement("canvas");
      t.width = t.height = 32;
      const g = t.getContext("2d");
      g.drawImage(c, 0, 0, 32, 32);
      return g.getImageData(0, 0, 32, 32).data;
    };
    const first = thumb(await mo.frame());
    let last = first;
    for (let i = 1; i < 37; i++) last = thumb(await mo.frame());
    let diff = 0;
    for (let i = 0; i < first.length; i += 4)
      diff +=
        Math.abs(first[i] - last[i]) + Math.abs(first[i + 1] - last[i + 1]);
    const b = mo.blank();
    mo.end();
    return { diff, ...b };
  });
  const ok = r.diff > 200 && r.moved > 0 && !errors.length;
  if (!ok) bad++;
  console.log(
    `${ok ? "ok  " : "FAIL"} ${scene} ${q || ""} diff=${r.diff} live=${r.live} moved=${r.moved}${errors.length ? " errors=" + errors.join("; ") : ""}`,
  );
  await page.close();
}
await browser.close();
process.exit(bad ? 1 : 0);
