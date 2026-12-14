import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { modeOdds, dcapeOf } = await import("@/lib/engines/mode");
const top = (p: number[]) => p.indexOf(Math.max(...p));
const base = { cape: 2000, dcape: 600, cover: 0.1, srh1: 100, uh: 0 };

describe("storm mode odds", () => {
  it("sum to one", () => {
    const p = modeOdds({ ...base, shear: 15, across: 0.5 });
    expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });
  it("weak shear means pulse storms", () => {
    expect(top(modeOdds({ ...base, shear: 4, across: 0.5 }))).toBe(0);
  });
  it("moderate shear means multicells", () => {
    expect(top(modeOdds({ ...base, shear: 12, across: 0.55 }))).toBe(1);
  });
  it("strong shear along the boundary with strong downdrafts lines storms up", () => {
    expect(
      top(
        modeOdds({ ...base, shear: 25, across: 0.1, dcape: 1200, cover: 0.35 }),
      ),
    ).toBe(2);
  });
  it("strong shear across the boundary favors discrete supercells", () => {
    expect(
      top(modeOdds({ ...base, shear: 25, across: 0.95, srh1: 250, uh: 100 })),
    ).toBe(3);
  });
  it("estimates DCAPE from dryness and lapse rate", () => {
    expect(dcapeOf(3, 14, 3)).toBeLessThan(300);
    expect(dcapeOf(12, 19, 15)).toBeGreaterThan(900);
  });
});
