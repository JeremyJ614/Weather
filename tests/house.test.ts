import { describe, expect, it } from "vitest";
import { STEPS, windAt, windsOf } from "@/lib/tornado/house";
describe("the EF scale house", () => {
  it("covers the scale without gaps", () => {
    STEPS.forEach((s, i) => i && expect(s.from).toBe(STEPS[i - 1].to! + 1));
    expect(windsOf(STEPS[2])).toBe("111 to 135 mph");
    expect(windsOf(STEPS[5])).toBe("Over 200 mph");
  });
  it("stays inside each step's own winds", () => {
    for (let k = 0; k < 6; k += 0.05) {
      const s = STEPS[Math.min(5, Math.floor(k + 1e-9))];
      expect(windAt(k + 1e-9)).toBeGreaterThanOrEqual(s.from);
      if (s.to) expect(windAt(k + 1e-9)).toBeLessThanOrEqual(s.to);
    }
  });
});
