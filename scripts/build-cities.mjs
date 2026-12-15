// Builds src/lib/geo/cities.json: the 1,000 most populous US places from the Census place list
// (src/lib/geo/places.data.ts), each with the slug of its forecast page (W10-8).
// Usage: node scripts/build-cities.mjs
import { readFileSync, writeFileSync } from "node:fs";

const src = readFileSync("src/lib/geo/places.data.ts", "utf8");
const body = src
  .match(/PLACES = "([^"]*)"/)[1]
  .split("\\n")
  .filter(Boolean);
const slug = (s) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const seen = new Set();
const out = [];
for (const line of body) {
  const [n, st, la, lo, p] = line.split("|");
  if (st === "PR") continue;
  const s = `${slug(n)}-${st.toLowerCase()}`;
  if (seen.has(s)) continue;
  seen.add(s);
  out.push([s, n, st, +la, +lo, +p]);
  if (out.length === 1000) break;
}
writeFileSync("src/lib/geo/cities.json", JSON.stringify(out) + "\n");
console.log(out.length, "cities");
