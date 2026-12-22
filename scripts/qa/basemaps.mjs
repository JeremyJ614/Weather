#!/usr/bin/env node
/**
 * Regression check for N4 (7-day rain and snow lost or misplaced on basemaps other than the
 * default): opens each map screen as Social Corner does (`?clean=1`), swaps through every basemap,
 * flat and tilted 60°, and compares the picture with and without the screen's data layer. Fails
 * when the data adds (almost) nothing, or when it lands somewhere else than on the first basemap.
 *   BASE_URL=http://localhost:3000 node scripts/qa/basemaps.mjs [scene:layer ...]
 */
import { chromium } from "playwright";

const BASE = (process.env.BASE_URL || "http://localhost:3000").replace(
  /\/$/,
  "",
);
const STYLES = (
  process.env.STYLES ||
  "vip-gold,golden-slate,data-glass,satellite-3d,satellite-night,dot-matrix,night-lights,goes,storm-gray,titanium,true-earth,paper-relief,golden-hour"
).split(",");
const CASES = (
  process.argv.slice(2).length
    ? process.argv.slice(2)
    : ["rain-7d:sd7", "snow-7d:sd7"]
).map((s) => s.split(":"));

const browser = await chromium.launch({
  args: [
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
  ],
});
let bad = 0;
for (const [scene, layer] of CASES) {
  const page = await browser.newPage({ viewport: { width: 540, height: 760 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  await page.goto(`${BASE}/tv?scene=${scene}&clean=1&calm=1`, {
    timeout: 90_000,
  });
  await page.waitForFunction(() => window.__sswxTv?.ready(), null, {
    timeout: 120_000,
  });
  await page.waitForTimeout(2500);
  let ref = null;
  for (const pitch of [0, 60])
    for (const style of STYLES) {
      const r = await page.evaluate(
        async ({ style, pitch, layer }) => {
          const h = window.__sswxTv;
          await h.basemap(style);
          h.jump({
            center: [-96, 38.5],
            zoom: 3.1,
            pitch,
            bearing: pitch ? -12 : 0,
          });
          const grab = async () => {
            const c = await h.snap(0.5, false);
            const g = c.getContext("2d");
            return {
              d: g.getImageData(0, 0, c.width, c.height).data,
              w: c.width,
              h: c.height,
            };
          };
          const on = await grab();
          if (!h.show(layer, false)) return { missing: true };
          const off = await grab();
          h.show(layer, true);
          let n = 0,
            sx = 0,
            sy = 0;
          for (let i = 0; i < on.d.length; i += 4) {
            const dd =
              Math.abs(on.d[i] - off.d[i]) +
              Math.abs(on.d[i + 1] - off.d[i + 1]) +
              Math.abs(on.d[i + 2] - off.d[i + 2]);
            if (dd > 40) {
              n++;
              const p = i / 4;
              sx += p % on.w;
              sy += Math.floor(p / on.w);
            }
          }
          return {
            share: n / (on.w * on.h),
            cx: n ? sx / n / on.w : 0,
            cy: n ? sy / n / on.h : 0,
          };
        },
        { style, pitch, layer },
      );
      const key = pitch;
      if (!r.missing && style === STYLES[0]) ref = { ...ref, [key]: r };
      const base = ref?.[key];
      const off =
        base && !r.missing ? Math.hypot(r.cx - base.cx, r.cy - base.cy) : 0;
      const ok = !r.missing && r.share > 0.01 && off < 0.08;
      if (!ok) bad++;
      console.log(
        `${ok ? "ok  " : "FAIL"} ${scene} ${style.padEnd(16)} pitch ${String(pitch).padEnd(2)} ` +
          (r.missing
            ? "layer missing"
            : `data ${(r.share * 100).toFixed(1)}% of picture, center (${r.cx.toFixed(2)}, ${r.cy.toFixed(2)}) moved ${off.toFixed(3)}`),
      );
    }
  if (errors.length) {
    bad++;
    console.log("page errors:", errors.join(" | "));
  }
  await page.close();
}
await browser.close();
process.exit(bad ? 1 : 0);
