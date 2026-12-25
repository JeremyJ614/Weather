// The Storm Legends deck's data: one small file made from the famous storms in public/archive.
// Usage: node scripts/build-legends.mjs   (rerun after adding or changing an event)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const read = (f) =>
  JSON.parse(readFileSync(`public/archive/${f}.json`, "utf8"));
const RANK = { EF5: 5, EF4: 4, EF3: 3, EF2: 2, EF1: 1, EF0: 0 };
/** Where the deadliest tornado of the day is not the one the event is named after. */
const NAMED = JSON.parse(process.env.NAMED ?? "null") ?? {
  "1999-05-03-mulhall": /mulhall/i,
  "2019-05-27-dayton": /dayton|trotwood/i,
  "2024-04-26-elkhorn": /elkhorn/i,
};

/** Douglas and Peucker's way to drop the points a line doesn't need. */
function thin(pts, most) {
  const keep = new Set([0, pts.length - 1]);
  while (keep.size < Math.min(most, pts.length)) {
    const at = [...keep].sort((a, b) => a - b);
    let far = 0.0004;
    let who = -1;
    for (let s = 1; s < at.length; s++) {
      const [a, b] = [pts[at[s - 1]], pts[at[s]]];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const l = Math.hypot(dx, dy) || 1e-9;
      for (let i = at[s - 1] + 1; i < at[s]; i++) {
        const d =
          Math.abs((pts[i][0] - a[0]) * dy - (pts[i][1] - a[1]) * dx) / l;
        if (d > far) [far, who] = [d, i];
      }
    }
    if (who < 0) break;
    keep.add(who);
  }
  return [...keep].sort((a, b) => a - b).map((i) => pts[i]);
}
const flat = (pts, most) =>
  thin(pts, most).flatMap((p) => p.map((v) => Math.round(v * 1000) / 1000));

const out = read("index")
  .filter((e) => !e.surveyed)
  .map((e) => {
    const x = read(e.id);
    const torn = x.torn.filter((t) => t.coords.length > 1);
    const rate = (t) =>
      (NAMED[e.id]?.test(t.name) ? 1e9 : 0) +
      (t.fat ?? 0) * 1e4 +
      (RANK[t.ef] ?? -1) * 1e3 +
      (t.lengthMi ?? 0);
    const [main, ...rest] = torn.sort((a, b) => rate(b) - rate(a));
    const long = rest.sort((a, b) => b.lengthMi - a.lengthMi).slice(0, 60);
    return {
      id: e.id,
      name: e.name,
      region: e.region,
      scale: e.scale,
      ef: e.strongest,
      count: e.count,
      lost: e.fatalities,
      path: {
        name: main.name,
        ef: main.ef,
        mi: Math.round(main.lengthMi * 10) / 10,
        // A few old records carry a width no violent tornado ever had.
        yd: main.widthYd >= 100 ? Math.round(main.widthYd) : 0,
        built: main.geometry === "reconstructed",
      },
      tracks: [flat(main.coords, 16), ...long.map((t) => flat(t.coords, 4))],
      text: x.story?.[0] ?? e.blurb,
      facts: (x.facts ?? []).slice(0, 4).map((f) => [f.label, f.value]),
    };
  });
mkdirSync("public/legends", { recursive: true });
const text = JSON.stringify(out);
writeFileSync("public/legends/legends.json", text);
console.log(`${out.length} legends, ${(text.length / 1024).toFixed(0)} kB`);
if (process.argv[2])
  for (const e of out)
    console.log(
      e.id,
      "|",
      e.name,
      "|",
      e.path.name,
      e.path.ef,
      e.path.mi,
      e.path.yd,
      e.tracks.length,
      e.tracks[0].slice(0, 4).join(","),
    );
