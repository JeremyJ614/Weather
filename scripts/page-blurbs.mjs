// Collects each members' page's own search title and description (its seoMeta call) into
// src/lib/nav/blurbs.json, so the guest teaser at the same URL (W8-3) can show the page's own
// words without importing the page. Run after adding or renaming a page: node scripts/page-blurbs.mjs
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";

const out = {};
for (const slug of readdirSync("src/app")) {
  const f = `src/app/${slug}/page.tsx`;
  if (!existsSync(f)) continue;
  const src = readFileSync(f, "utf8");
  const m = src.match(
    /(?:seoMeta|pageMeta)\(\s*"\/([\w-]+)",\s*((?:"[^"]*"\s*\+?\s*)+),\s*((?:"[^"]*"\s*\+?\s*)+)/,
  );
  if (!m || m[1] !== slug) continue;
  const join = (s) => [...s.matchAll(/"([^"]*)"/g)].map((x) => x[1]).join("");
  out[slug] = { title: join(m[2]), description: join(m[3]) };
}
writeFileSync("src/lib/nav/blurbs.json", JSON.stringify(out, null, 1) + "\n");
console.log(Object.keys(out).length, "pages");
