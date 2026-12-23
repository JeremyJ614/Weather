#!/usr/bin/env node
/**
 * Does a live drawing show on 3D ground? (bug 529) MapLibre bakes what lies on its 3D ground and
 * never hears that a canvas changed, so `features/map/basemap.ts` has to tell it. Opens Jet Stream
 * Ribbon on each open basemap as a strong phone, tilts the map, turns every drawing it sends to the map
 * pink once the ground has settled, and looks for the pink. Then it fades a layer in on that ground
 * and looks for the layer at full strength: a fade used to stop at its first instant (bug 534).
 *   BASE_URL=http://localhost:3000 node scripts/qa/live-ground.mjs [style ...]
 */
import { chromium } from "playwright";

const BASE = process.env.BASE_URL || "http://localhost:3000";
const named = process.argv.slice(2);
const styles = named.length
  ? named
  : ["storm-gray", "titanium", "true-earth", "paper-relief", "golden-hour"];
const browser = await chromium.launch({
  args: [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
  ],
});
let bad = 0;
for (const style of styles) {
  const ctx = await browser.newContext({
    viewport: { width: 360, height: 450 },
  });
  await ctx.addInitScript(() => {
    // A strong phone: the page only turns 3D ground on for one.
    for (const k of ["hardwareConcurrency", "deviceMemory"])
      Object.defineProperty(navigator, k, { get: () => 8 });
    // From `__pink` on, every canvas the page hands to its map is painted pink on the way in.
    for (const name of ["texImage2D", "texSubImage2D"]) {
      const send = WebGL2RenderingContext.prototype[name];
      WebGL2RenderingContext.prototype[name] = function (...a) {
        const c = a[a.length - 1];
        if (
          window.__pink &&
          c instanceof HTMLCanvasElement &&
          !c.isConnected &&
          c.width >= 200
        ) {
          const g = c.getContext("2d");
          if (g) {
            g.save();
            g.setTransform(1, 0, 0, 1, 0, 0);
            g.globalAlpha = 1;
            g.globalCompositeOperation = "source-over";
            g.fillStyle = "#ff00ff";
            g.fillRect(0, 0, c.width, c.height);
            g.restore();
            window.__sent = (window.__sent ?? 0) + 1;
          }
        }
        return send.apply(this, a);
      };
    }
  });
  const page = await ctx.newPage();
  await page.goto(
    `${BASE}/tv?scene=vid-jet-ribbon&clean=1&fit=facebook&base=${style}`,
  );
  await page.waitForFunction(() => window.__sswxTv?.ready(), null, {
    timeout: 45_000,
  });
  await page.evaluate(() => window.__sswxTv.jump({ pitch: 45 }));
  await page.waitForTimeout(3000);
  const pink = () =>
    page.evaluate(async () => {
      const c = await window.__sswxTv.snap(1, false);
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4)
        if (d[i] > 190 && d[i + 1] < 110 && d[i + 2] > 190) n++;
      return +((400 * n) / d.length).toFixed(1);
    });
  const before = await pink();
  await page.evaluate(() => (window.__pink = true));
  await page.waitForTimeout(4000);
  const after = await pink();
  const fade = await page.evaluate(async () => {
    // The map is found where React keeps it: no page hands it out.
    let node = document.querySelector(".maplibregl-map");
    let fiber = null;
    for (; node && !fiber; node = node.parentElement) {
      const key = Object.keys(node).find((k) => k.startsWith("__reactFiber$"));
      if (key) fiber = node[key];
    }
    let map = null;
    for (; fiber && !map; fiber = fiber.return)
      for (let h = fiber.memoizedState, i = 0; h && i < 90; h = h.next, i++)
        if (typeof h.memoizedState?.current?.getStyle === "function") {
          map = h.memoizedState.current;
          break;
        }
    if (!map?.getTerrain?.()) return null;
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const c = map.getCenter();
    const box = [
      [c.lng - 8, c.lat - 5],
      [c.lng + 8, c.lat - 5],
      [c.lng + 8, c.lat + 5],
      [c.lng - 8, c.lat + 5],
      [c.lng - 8, c.lat - 5],
    ];
    map.addSource("qa-fade", {
      type: "geojson",
      data: { type: "Polygon", coordinates: [box] },
    });
    map.addLayer({
      id: "qa-fade",
      type: "fill",
      source: "qa-fade",
      paint: { "fill-color": "#00ff00", "fill-opacity": 0 },
    });
    await wait(1200);
    map.setPaintProperty("qa-fade", "fill-opacity", 1);
    await wait(2500);
    return new Promise((ok) => {
      map.once("render", () => {
        const g = Object.assign(document.createElement("canvas"), {
          width: 1,
          height: 1,
        }).getContext("2d");
        const p = map.project(c);
        const k = map.getCanvas().width / map.getContainer().clientWidth;
        g.drawImage(map.getCanvas(), p.x * k, p.y * k, 1, 1, 0, 0, 1, 1);
        const d = g.getImageData(0, 0, 1, 1).data;
        ok(d[1] > 200 && d[0] < 90 && d[2] < 90);
      });
      map.triggerRepaint();
    });
  });
  const ok = after > before + 3 && fade !== false;
  if (!ok) bad++;
  const [sent, tilt] = await page.evaluate(() => [
    window.__sent ?? 0,
    Math.round(window.__sswxTv.view()?.pitch ?? 0),
  ]);
  console.log(
    `${ok ? "ok  " : "FAIL"} ${style}: pink ${before}% -> ${after}% (${sent} drawings sent, tilt ${tilt}), fade ${fade === null ? "not on 3D ground" : fade ? "finished" : "STUCK"}`,
  );
  await ctx.close();
}
await browser.close();
process.exit(bad ? 1 : 0);
