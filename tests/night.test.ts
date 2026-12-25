import { describe, expect, it } from "vitest";
import {
  middle,
  nightOf,
  overCities,
  stepOf,
  stepsOf,
  strong,
} from "@/lib/radar/night";

const at = (t: number) => new Date(t).toISOString().slice(0, 16);
describe("last night", () => {
  it("runs 10 PM to 7 AM Eastern, winter and summer", () => {
    const w = nightOf(Date.parse("2026-12-25T18:00:00Z"));
    expect([at(w[0]), at(w.at(-1)!)]).toEqual([
      "2026-12-25T03:00",
      "2026-12-25T12:00",
    ]);
    const s = nightOf(Date.parse("2026-07-04T18:00:00Z"));
    expect(at(s.at(-1)!)).toBe("2026-07-04T11:00");
    // Before seven it is still the night before.
    expect(at(nightOf(Date.parse("2026-12-25T08:00:00Z")).at(-1)!)).toBe(
      "2026-12-24T12:00",
    );
    // Across the November clock change.
    expect(at(nightOf(Date.parse("2026-11-02T18:00:00Z"), 2).at(-1)!)).toBe(
      "2026-10-31T11:00",
    );
  });
  it("takes the steps out of the worker's pairs", () => {
    expect([...stepsOf({ w: 2, h: 1, px: [100, 255, 0, 0] }).px]).toEqual([
      100, 0,
    ]);
    expect(() => stepsOf({ w: 2, h: 1, px: [1, 2] })).toThrow();
  });
  it("reads cities, strong cells and the middle", () => {
    const px = new Uint8Array(64 * 32);
    for (let y = 8; y < 16; y++)
      for (let x = 40; x < 48; x++) px[y * 64 + x] = stepOf(50);
    const f = { w: 64, h: 32, px };
    const r = overCities(
      [f, { ...f, px: new Uint8Array(64 * 32) }],
      [
        { name: "Wet", x: 44 / 64, y: 12 / 32 },
        { name: "Dry", x: 0.1, y: 0.1 },
      ],
    );
    expect(r.each).toEqual([["Wet"], []]);
    expect(r.longest).toEqual({ name: "Wet", share: 0.5 });
    expect(strong(f)).toHaveLength(1);
    expect(middle({ ...f, px: new Uint8Array(64 * 32) })).toBeNull();
  });
});
