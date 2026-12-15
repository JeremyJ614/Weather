import { describe, expect, it } from "vitest";
import { DECKS, photoIndexFor } from "@/features/randoms/PhotoDay";
import { SLIDES } from "@/features/randoms/slides";

describe("photo of the day", () => {
  it("is the same all day and steps to the next photo at midnight UTC", () => {
    const a = photoIndexFor(new Date("2026-12-15T00:01:00Z"));
    expect(photoIndexFor(new Date("2026-12-15T23:59:00Z"))).toBe(a);
    expect(photoIndexFor(new Date("2026-12-16T00:01:00Z"))).toBe(
      (a + 1) % SLIDES.length,
    );
  });
  it("always lands inside the album", () => {
    for (let d = 0; d < 400; d++) {
      const i = photoIndexFor(new Date(Date.UTC(2026, 0, 1 + d)));
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(SLIDES.length);
    }
  });
  it("splits the album into two decks that cover every photo once", () => {
    expect(DECKS[0].from).toBe(0);
    expect(DECKS[0].to).toBe(DECKS[1].from);
    expect(DECKS[1].to).toBe(SLIDES.length);
  });
});
