import { describe, expect, it } from "vitest";
import { between, chain, COASTS, LONGEST } from "@/lib/tornado/longest";

describe("longest tracks", () => {
  it("takes fourteen to cross the country", () => {
    const line = between(COASTS.from, COASTS.to);
    expect(line.miles).toBeGreaterThan(2400);
    expect(line.miles).toBeLessThan(2480);
    const c = chain(line.miles);
    expect(c).toHaveLength(14);
    expect(c.at(-1)!.b).toBeGreaterThan(line.miles);
    expect(line.at(0)[0]).toBeCloseTo(COASTS.from[0], 5);
    expect(line.at(1)[1]).toBeCloseTo(COASTS.to[1], 5);
  });
  it("runs longest first and joins end to start", () => {
    const c = chain(1e9);
    expect(LONGEST.every((t, i) => !i || t.miles <= LONGEST[i - 1].miles)).toBe(
      true,
    );
    expect(c.every((t, i) => !i || t.a === c[i - 1].b)).toBe(true);
  });
});
