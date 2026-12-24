import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/*
 * Visitors never download admin code (upgrade 8.1, zzw5:8): nothing a public page loads up front may
 * reach the admin's files. A lazy import() that only the owner's session runs is fine, and so is a
 * server action, which reaches the browser as a name only.
 */
const SRC = resolve(__dirname, "../src");
const ADMIN = /\/(app\/admin|components\/admin|lib\/admin)\//;
const ENDS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
const text = new Map<string, string>();
const read = (f: string) => {
  if (!text.has(f)) text.set(f, readFileSync(f, "utf8"));
  return text.get(f)!;
};
const says = (f: string, what: string) =>
  new RegExp(`^(\\s|//.*|/\\*[\\s\\S]*?\\*/)*["']${what}["']`).test(read(f));

/** The files a file imports up front (types and lazy imports left out). */
function imports(f: string): string[] {
  const out: string[] = [];
  const re =
    /(?:^|\n)\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/g;
  for (const [, to] of read(f).matchAll(re)) {
    const base = to.startsWith("@/")
      ? join(SRC, to.slice(2))
      : to.startsWith(".")
        ? resolve(dirname(f), to)
        : null;
    if (!base || /\.(css|json|woff2)$/.test(base)) continue;
    const hit = ENDS.map((e) => base + e).find(
      (p) => /\.tsx?$/.test(p) && existsSync(p),
    );
    if (hit) out.push(hit);
  }
  return out;
}

/** Every admin file the browser would load with these pages, with the way it got there. */
function reached(pages: string[]) {
  const found = new Map<string, string>();
  const seen = new Set<string>();
  const queue = pages.map((f) => ({ f, client: false, way: [] as string[] }));
  while (queue.length) {
    const { f, client, way } = queue.pop()!;
    const now = client || says(f, "use client");
    const key = `${f}|${now}`;
    if (seen.has(key) || says(f, "use server")) continue;
    seen.add(key);
    if (now && ADMIN.test(f))
      found.set(
        f.replace(SRC, ""),
        way
          .slice(-3)
          .map((x) => x.replace(SRC, ""))
          .join(" → "),
      );
    for (const to of imports(f))
      queue.push({ f: to, client: now, way: [...way, f] });
  }
  return found;
}

describe("admin code", () => {
  const pages = walk(join(SRC, "app")).filter(
    (f) =>
      /\/(page|layout|template|error|not-found|loading)\.tsx$/.test(f) &&
      !ADMIN.test(f) &&
      !/\/zz-/.test(f),
  );
  it("finds the public pages", () => expect(pages.length).toBeGreaterThan(80));
  it("never loads with a public page", () =>
    expect(Object.fromEntries(reached(pages))).toEqual({}));
  it("is found when a page does load it", () =>
    expect(
      reached([join(SRC, "app/admin/colors/GroupForm.tsx")]).size,
    ).toBeGreaterThan(0));
});
