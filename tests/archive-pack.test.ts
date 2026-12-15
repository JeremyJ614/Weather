import { readdirSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { unpackBytes } from "@/features/replay/archive/unpack";

const DIR = "public/archive";
const events = readdirSync(DIR).filter(
  (f) => f.endsWith(".json") && f !== "index.json",
);

/** Same as the JSON, numbers to 1e-5. */
function same(a: unknown, b: unknown, path = ""): void {
  if (typeof a === "number" && typeof b === "number") {
    expect(Math.abs(a - b), path).toBeLessThan(6e-6);
    return;
  }
  if (Array.isArray(a)) {
    expect(Array.isArray(b), path).toBe(true);
    expect((b as unknown[]).length, path).toBe(a.length);
    a.forEach((x, i) => same(x, (b as unknown[])[i], `${path}[${i}]`));
    return;
  }
  if (a && typeof a === "object") {
    expect(Object.keys(b as object).sort(), path).toEqual(
      Object.keys(a).sort(),
    );
    for (const [k, v] of Object.entries(a))
      same(v, (b as Record<string, unknown>)[k], `${path}.${k}`);
    return;
  }
  expect(b, path).toBe(a);
}

describe("packed archive events (W4B-1)", () => {
  it("has a packed file for every event", () => {
    const bins = new Set(readdirSync(DIR).filter((f) => f.endsWith(".bin")));
    for (const f of events)
      expect(bins.has(f.replace(/\.json$/, ".bin")), f).toBe(true);
  });
  it.each(events.slice(0, 55))("%s decodes to its JSON", (f) => {
    const json = JSON.parse(readFileSync(`${DIR}/${f}`, "utf8"));
    const bin = gunzipSync(
      readFileSync(`${DIR}/${f.replace(/\.json$/, ".bin")}`),
    );
    same(json, unpackBytes(new Uint8Array(bin)));
  });
});
