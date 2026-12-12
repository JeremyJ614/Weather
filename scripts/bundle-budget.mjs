// Free-limit guard for Vercel's Functions Storage (docs/11-FREE-TIER-AUDIT.md).
// Every retained deployment keeps its function bundles, and Hobby gives the whole team 10 GB of
// deployment storage. Run after `next build`: it reads each route's file trace (what Vercel packs
// into the function) and fails when a bundle grows past its budget, so a heavy dependency cannot
// slip into every function unnoticed.
//   node scripts/bundle-budget.mjs [dir]      (default .next/server)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const root = resolve(process.argv[2] ?? ".next/server");
/** Largest single route's traced files, and all routes' unique files, in MB. */
const ROUTE_MB = 30;
const TOTAL_MB = 70;
/** Native image libraries Vercel's own image service replaces: never ship them in a function. */
const BANNED = [
  /node_modules[\\/]@img[\\/]/,
  /node_modules[\\/]sharp[\\/]/,
  /node_modules[\\/]@next[\\/]swc-/,
  /node_modules[\\/]typescript[\\/]/,
  /node_modules[\\/]@esbuild[\\/]/,
];

const rows = [];
const unique = new Map();
const banned = new Map();
(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith(".nft.json")) {
      const files = JSON.parse(readFileSync(p, "utf8")).files ?? [];
      const seen = new Set();
      let bytes = 0;
      for (const f of files) {
        const abs = resolve(dirname(p), f);
        if (seen.has(abs)) continue;
        seen.add(abs);
        let size = 0;
        try {
          const st = statSync(abs);
          if (!st.isFile()) continue;
          size = st.size;
        } catch {
          continue;
        }
        bytes += size;
        unique.set(abs, size);
        if (BANNED.some((re) => re.test(abs)))
          banned.set(relative(process.cwd(), abs), size);
      }
      rows.push({
        route: relative(root, p).replace(/\.nft\.json$/, ""),
        bytes,
      });
    }
  }
})(root);

const mb = (n) => n / 1048576;
rows.sort((a, b) => b.bytes - a.bytes);
const total = [...unique.values()].reduce((s, n) => s + n, 0);
console.log(
  `${rows.length} traced routes; unique traced files ${mb(total).toFixed(1)} MB (budget ${TOTAL_MB}); largest route ${mb(rows[0]?.bytes ?? 0).toFixed(1)} MB (budget ${ROUTE_MB}).`,
);
const bad = [];
if (mb(total) > TOTAL_MB)
  bad.push(`unique traced files ${mb(total).toFixed(1)} MB > ${TOTAL_MB} MB`);
for (const r of rows.filter((r) => mb(r.bytes) > ROUTE_MB).slice(0, 8))
  bad.push(`${r.route} traces ${mb(r.bytes).toFixed(1)} MB > ${ROUTE_MB} MB`);
if (banned.size)
  bad.push(
    `banned packages in a function bundle: ${[...banned.keys()].slice(0, 5).join(", ")}${banned.size > 5 ? ` (+${banned.size - 5} more)` : ""}`,
  );
if (bad.length) {
  console.error("Functions Storage budget failed:\n- " + bad.join("\n- "));
  console.error(
    "Find the import that pulled it in, or exclude it with outputFileTracingExcludes in next.config.ts.",
  );
  process.exit(1);
}
console.log("Functions Storage budget ok.");
