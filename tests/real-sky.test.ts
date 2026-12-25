import { describe, expect, it } from "vitest";
import { along, spot } from "@/features/shell/edge";
import { place, sky, skyColors, type Air } from "@/features/sky/air";
import { form } from "@/features/sky/clouds";
import { hourAt } from "@/features/sky/hours";
import { LOOKS } from "@/features/sky/state";
import { KINDS } from "@/features/weather/kinds";
import { contrast } from "@/lib/theme/contrast";
import { PALETTES } from "@/lib/theme/registry";

const clear: Air = { alt: 50, az: 190, cover: 0, heavy: 0, haze: 1 };
const [W, H] = [20, 24];
const hex = (p: ArrayLike<number>, i: number) =>
  `#${[0, 1, 2]
    .map((c) =>
      Math.round(p[i + c])
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

describe("the real sky", () => {
  it("is blue at noon, deep blue at dusk and amber where the sun goes down", () => {
    const noon = sky(W, H, clear);
    expect(noon[2]).toBeGreaterThan(noon[1]);
    expect(noon[1]).toBeGreaterThan(noon[0]);
    const dusk = skyColors(W, H, { ...clear, alt: -3, az: 262 });
    expect(dusk[2]).toBeGreaterThan(dusk[0]);
    const spot = place(1, 262);
    const i =
      (Math.round(spot.y * (H - 1)) * W + Math.round(spot.x * (W - 1))) * 3;
    expect(dusk[i]).toBeGreaterThan(dusk[i + 2]);
  });
  it("is darker at night, and grayer under cloud", () => {
    const sum = (a: Air) => sky(W, H, a).reduce((x, y) => x + y, 0);
    expect(sum({ ...clear, alt: -20 })).toBeLessThan(sum(clear) / 4);
    const spread = (a: Air) => {
      const p = skyColors(W, H, a);
      return p[2] - p[0];
    };
    expect(spread({ ...clear, cover: 1 })).toBeLessThan(spread(clear) / 2);
  });
  it("keeps every theme's words readable on every kind of sky", () => {
    const quiet = PALETTES.map((p) => p.t.muted);
    for (const kind of KINDS)
      for (const alt of [-14, -5, 0, 6, 25, 70]) {
        const p = skyColors(W, H, { alt, az: 200, ...LOOKS[kind] });
        // From where a page's own words begin, under the header.
        for (let y = 6; y < H; y += 3)
          for (let x = 0; x < W; x += 5)
            for (const m of quiet)
              expect(
                contrast(m, hex(p, (y * W + x) * 3)),
                `${kind} at ${alt}, row ${y}, ${m}`,
              ).toBeGreaterThanOrEqual(4);
      }
  });
  it("forms more cloud when the forecast has more", () => {
    const much = (cover: number) => {
      const it = form(120, 60, cover, 0, 0.5, 7);
      for (;;) {
        const s = it.next();
        if (s.done) return s.value.solid.reduce((a, b) => a + b, 0) / 7200;
      }
    };
    expect(much(0.2)).toBeLessThan(much(0.5));
    expect(much(0.5)).toBeLessThan(much(1));
    expect(much(1)).toBeGreaterThan(130);
  });
  it("uses the hour a moment falls in", () => {
    const h = [10, 20, 30].map((at) => ({
      at,
      kind: "rain" as const,
      wind: at,
    }));
    expect(hourAt(h, 25).wind).toBe(20);
    expect(hourAt(h, 5).wind).toBe(10);
  });
});

describe("lit card edges", () => {
  it("finds the edge a finger points at, and the way back", () => {
    expect(along(100, 1, 200, 100)).toBeCloseTo(100, 0);
    expect(along(199, 50, 200, 100)).toBeCloseTo(250, 0);
    expect(along(100, 99, 200, 100)).toBeCloseTo(400, 0);
    expect(along(1, 50, 200, 100)).toBeCloseTo(550, 0);
    for (const d of [10, 230, 310, 480, 590])
      expect(along(...spot(d, 200, 100), 200, 100)).toBeCloseTo(d, 0);
  });
});
