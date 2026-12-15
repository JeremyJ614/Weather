// Real "last modified" dates for the sitemap (W10-4): for each page folder under src/app, the
// date of the last commit that touched it. Written to src/lib/seo/route-dates.json. On a clone
// without that history (a shallow CI checkout) the committed file is kept as it is.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";

const root = join(import.meta.dirname, "..");
const app = join(root, "src", "app");
const out = join(root, "src", "lib", "seo", "route-dates.json");

const git = (...paths) => {
  try {
    return execFileSync("git", ["log", "-1", "--format=%cI", "--", ...paths], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
};

const routes = [];
const walk = (dir) => {
  if (existsSync(join(dir, "page.tsx"))) {
    const r = "/" + relative(app, dir).split("\\").join("/");
    if (!/[[(]/.test(r)) routes.push(r === "/" ? "/" : r);
  }
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p);
  }
};
walk(app);

const prev = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : {};
const next = { ...prev };
for (const r of routes) {
  const d = git(join("src", "app", r === "/" ? "page.tsx" : r));
  if (d) next[r] = d;
}
// Library articles come from the library data, not a page folder.
const lib = git(join("src", "lib", "library"));
if (lib) next["/free-content-library/*"] = lib;

const sorted = Object.fromEntries(
  Object.entries(next).sort(([a], [b]) => a.localeCompare(b)),
);
writeFileSync(out, JSON.stringify(sorted, null, 1) + "\n");
console.log(`Route dates: ${Object.keys(sorted).length} routes`);
