import { describe, expect, it } from "vitest";
import { bandAt, spiralPoints } from "@/features/soundings/Hodo3D";
import type { Analysis } from "@/lib/soundings/thermo";

describe("3D wind spiral", () => {
  it("puts height up and the wind out from the post", () => {
    const a = {
      wind: [
        { z: 0, u: 0, v: 10 },
        { z: 6000, u: 40, v: 10 },
        { z: 12000, u: 60, v: 0 },
        { z: 14000, u: 90, v: 0 },
      ],
      rm: { u: 20, v: -5 },
    } as unknown as Analysis;
    const { ring, pts } = spiralPoints(a);
    expect(ring).toBe(60);
    expect(pts).toHaveLength(3);
    expect(pts[0].y).toBe(0);
    expect(pts[2].y).toBeCloseTo(2.6);
    expect(pts[0].z).toBeLessThan(0); // a south wind blows toward the north (-z)
  });
  it("colors by height band", () => {
    const c = (k: string) => k;
    expect(bandAt(500, c)).toBe("0-1");
    expect(bandAt(2500, c)).toBe("1-3");
    expect(bandAt(11000, c)).toBe("9-12");
  });
});
