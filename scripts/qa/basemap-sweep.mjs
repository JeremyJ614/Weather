#!/usr/bin/env node
/**
 * Every Weather Center TV screen and social video on the given basemaps, flat and tilted: is the
 * screen's data there, and does it stand out? Hides the screen's own map layers, compares the two
 * pictures and flags a screen whose data adds nothing on one basemap but shows on the reference.
 *   npx tsx scripts/qa/basemap-sweep.mjs --out=dir [--shard=0/3] [scene ...]
 *   BASE_URL, STYLES=storm-gray,titanium, REF=vip-gold
 */
import { mkdirSync, appendFileSync } from "node:fs";
import { chromium } from "playwright";
import stylesNs from "../../src/features/map/styles/index.ts";
import scenesNs from "../../src/features/tv/scenes/index.ts";

const BASE = process.env.BASE_URL || "http://localhost:3000";
const STYLES = (process.env.STYLES || "storm-gray,titanium").split(",");
const REF = process.env.REF || "vip-gold";
const args = process.argv.slice(2);
const flag = (k, d) =>
  args.find((a) => a.startsWith(`--${k}=`))?.split("=")[1] ?? d;
const out = flag("out", "/tmp/basemap-sweep");
const [shard, of] = flag("shard", "0/1").split("/").map(Number);
mkdirSync(out, { recursive: true });

const own = new Set();
for (const s of [REF, ...STYLES])
  for (const p of ["maplibre", "mapbox"])
    for (const phone of [true, false])
      for (const terrain of [true, false])
        for (const l of stylesNs.buildStyle(p, s, {}, { phone, terrain })
          .layers)
          own.add(l.id);

const named = args.filter((a) => !a.startsWith("--"));
const all = Object.values(scenesNs)
  .filter(Array.isArray)
  .flat()
  .filter((s) => s?.id && s.map && s.map !== "none");
const ids = named.length ? named : [...new Set(all.map((s) => s.id))];
const mine = ids.filter((_, i) => i % of === shard);

const browser = await chromium.launch({
  args: [
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
  ],
});
for (const id of mine) {
  const page = await browser.newPage({ viewport: { width: 480, height: 600 } });
  const errors = new Set();
  page.on("pageerror", (e) => errors.add(String(e).slice(0, 160)));
  const row = { id, styles: {} };
  try {
    await page.goto(
      `${BASE}/tv?scene=${id}&clean=1&calm=1&maplibre=1&base=${REF}`,
      { timeout: 30_000 },
    );
    await page.waitForFunction(() => window.__sswxTv?.ready(), null, {
      timeout: 30_000,
    });
    await page.waitForTimeout(3000);
    for (const style of [REF, ...STYLES])
      for (const pitch of style === REF ? [0] : [0, 55]) {
        const r = await page.evaluate(
          async ({ style, pitch, own, same }) => {
            const h = window.__sswxTv;
            if (!h.hasMap()) return { noMap: true };
            if (!same) await h.basemap(style);
            h.jump({ pitch });
            await new Promise((ok) => setTimeout(ok, 1200));
            const data = h.layers().filter((l) => !own.includes(l));
            const grab = async () => {
              const c = await h.snap(0.5, false);
              return c.getContext("2d").getImageData(0, 0, c.width, c.height)
                .data;
            };
            const on = await grab();
            data.forEach((l) => h.show(l, false));
            const off = await grab();
            data.forEach((l) => h.show(l, true));
            let n = 0,
              sum = 0;
            for (let i = 0; i < on.length; i += 4) {
              const d =
                Math.abs(on[i] - off[i]) +
                Math.abs(on[i + 1] - off[i + 1]) +
                Math.abs(on[i + 2] - off[i + 2]);
              if (d > 40) {
                n++;
                sum += d;
              }
            }
            return {
              layers: data.length,
              pct: +((400 * n) / on.length).toFixed(2),
              punch: n ? Math.round(sum / n) : 0,
            };
          },
          { style, pitch, own: [...own], same: false },
        );
        row.styles[`${style}@${pitch}`] = r;
        await page.waitForTimeout(400);
        await page.screenshot({
          path: `${out}/${id}--${style}-${pitch}.jpg`,
          type: "jpeg",
          quality: 70,
          timeout: 20_000,
        });
      }
  } catch (e) {
    errors.add(`FAILED ${String(e.message).split("\n")[0].slice(0, 140)}`);
  }
  row.errors = [...errors];
  const ref = row.styles[`${REF}@0`]?.pct ?? 0;
  row.bad = Object.entries(row.styles)
    .filter(([, r]) => ref > 0.3 && r.pct < ref * 0.35)
    .map(([k]) => k);
  appendFileSync(`${out}/result-${shard}.jsonl`, `${JSON.stringify(row)}\n`);
  await page.close();
}
await browser.close();
