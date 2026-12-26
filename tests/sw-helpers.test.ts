import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

/** Runs the real service worker file and says whether it would answer a request itself. */
function answers(path: string, destination: string) {
  const on: Record<string, (e: unknown) => void> = {};
  const ok = Promise.resolve(undefined);
  vm.runInNewContext(readFileSync("public/sw.js", "utf8"), {
    self: {
      addEventListener: (k: string, f: (e: unknown) => void) => (on[k] = f),
    },
    location: { origin: "https://x.test" },
    caches: { match: () => ok, open: () => ok },
    fetch: () => new Promise(() => {}),
    URL,
    setTimeout,
  });
  let took = false;
  on.fetch({
    request: {
      method: "GET",
      mode: "no-cors",
      url: `https://x.test${path}`,
      destination,
    },
    respondWith: () => (took = true),
    waitUntil: () => {},
  });
  return took;
}

describe("the offline cache and background helpers", () => {
  const starter = "/_next/static/immutable/chunks/turbopack-worker-abc.js";
  it("never answers for a helper's shared starter file", () => {
    expect(answers(`${starter}#params=a`, "worker")).toBe(false);
    expect(answers(`${starter}?params=a`, "sharedworker")).toBe(false);
    expect(answers(starter, "")).toBe(false);
  });
  it("still keeps the app's other code files", () => {
    expect(answers("/_next/static/immutable/chunks/1.js", "script")).toBe(true);
  });
});
