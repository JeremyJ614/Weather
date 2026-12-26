import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// Vercel puts routes with different time limits into different programs, and each one starts cold.
// With none set, one timer keeps every data route warm (docs/11-FREE-TIER-AUDIT.md, 2026-12-26).
it("no route sets its own time limit", () => {
  const files = execFileSync("git", ["ls-files", "src/app"], {
    encoding: "utf8",
  })
    .split("\n")
    .filter((f) => /(route|page|layout)\.tsx?$/.test(f));
  expect(files.length).toBeGreaterThan(100);
  expect(
    files.filter((f) =>
      /export const maxDuration/.test(readFileSync(f, "utf8")),
    ),
  ).toEqual([]);
});
