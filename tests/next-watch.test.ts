import { describe, expect, it } from "vitest";
import { nextWatch, seasonOf } from "@/lib/ui/nextWatch";

describe("next thing to watch", () => {
  it("follows the calendar", () => {
    expect(seasonOf(3)).toBe("spring");
    expect(seasonOf(5)).toBe("summer");
    expect(seasonOf(8)).toBe("tropics");
    expect(seasonOf(0)).toBe("winter");
    expect(seasonOf(11)).toBe("winter");
  });
  it("always has somewhere to go, and every link is a site page", () => {
    for (const kind of ["warnings", "mds", "tropical", "lightning"] as const)
      for (let m = 0; m < 12; m += 1) {
        const n = nextWatch(kind, m);
        expect(n.links.length).toBeGreaterThan(0);
        for (const l of n.links) expect(l.href).toMatch(/^\/[a-z-]+$/);
      }
  });
  it("sends spring to the risk outlook and fall to the tropics", () => {
    expect(nextWatch("warnings", 3).links[0]!.href).toBe("/spc-probability");
    expect(nextWatch("warnings", 8).links[0]!.href).toBe("/tropical-outlook");
    expect(nextWatch("warnings", 0).links[0]!.href).toBe("/winter-center");
  });
});
