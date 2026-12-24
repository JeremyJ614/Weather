import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { crooked, grow } from "@/features/badges/news/bolt";
import { isBig, shareWords } from "@/features/badges/news/types";
import { tiersOf } from "@/features/badges/news/tint";
import { DESIGNS } from "@/lib/designs";
import { designIn } from "@/lib/designStarts";

describe("a new badge", () => {
  it("fills the screen only when it is epic or legendary", () => {
    expect(
      ["common", "rare", "epic", "legendary"].map((rarity) =>
        isBig({ rarity }),
      ),
    ).toEqual([false, false, true, true]);
  });
  it("says how rare it is, and nothing when most members have it", () => {
    expect(shareWords({ held: 1, members: 21 })).toBe(
      "You're the first to earn it",
    );
    expect(shareWords({ held: 2, members: 21 })).toBe("Held by 10% of members");
    expect(shareWords({ held: 3, members: 1000 })).toBe(
      "Held by under 1% of members",
    );
    expect(shareWords({ held: 15, members: 21 })).toBeNull();
    expect(shareWords({ held: 0, members: 0 })).toBe(
      "You're the first to earn it",
    );
  });
  it("strikes from the sky down to the globe, with branches that start on the channel", () => {
    for (let i = 0; i < 40; i++) {
      const all = grow([300, -12], [200, 210]);
      const [main, ...boughs] = all;
      expect(main.pts[0]).toEqual([300, -12]);
      expect(main.pts.at(-1)).toEqual([200, 210]);
      boughs.forEach((b, k) => {
        expect(b.from).toBeGreaterThanOrEqual(0);
        expect(b.from).toBeLessThanOrEqual(1);
        // On the channel itself, or a twig on a branch drawn before it.
        expect(all.slice(0, k + 1).flatMap((x) => x.pts)).toContainEqual(
          b.pts[0],
        );
        expect(b.w).toBeLessThan(main.w);
      });
    }
  });
  it("keeps both ends of a crooked line and doubles its joints each time", () => {
    const l = crooked([0, 0], [100, 0], 0.2, 4);
    expect(l).toHaveLength(17);
    expect([l[0], l.at(-1)]).toEqual([
      [0, 0],
      [100, 0],
    ]);
  });
});

describe("tier colors for a badge shown outside its page", () => {
  it("takes the owner's badge colors and nothing else that is stored", () => {
    expect(
      tiersOf({
        "badge:epic": "#112233",
        "badge:rare": "red",
        "badge:made-up": "#ffffff",
        "map:road": "#000000",
      }),
    ).toEqual({ "badge:epic": "#112233" });
    expect(tiersOf(null)).toEqual({});
  });
});

describe("the honeycomb walls", () => {
  it("are choices the owner turns on, never the default", () => {
    for (const id of ["badge-wall", "engines"] as const) {
      const d = DESIGNS.find((x) => x.id === id)!;
      expect(d.choices.map((c) => c.id)).toContain("honeycomb");
      expect(designIn({}, id)).not.toBe("honeycomb");
      expect(designIn({ [id]: "honeycomb" }, id)).toBe("honeycomb");
    }
  });
  it("start every row in the right column at every width", () => {
    const css = readFileSync("src/components/ui/Honeycomb.module.css", "utf8");
    const rules = [
      ...css.matchAll(
        /nth-child\((\d+)n \+ (\d+)\) \{\s*grid-column-start: (\d);/g,
      ),
    ];
    const n = [
      7,
      ...[...css.matchAll(/--n: (\d+);/g)]
        .map((m) => +m[1])
        .filter((x) => x !== 7),
    ];
    expect(rules).toHaveLength(n.length * 2);
    n.forEach((cols, i) => {
      // Two columns to a hexagon, one column left over: that is the half step.
      const row = (cols - 1) / 2;
      const [a, b] = rules
        .slice(i * 2, i * 2 + 2)
        .map((m) => m.slice(1).map(Number));
      expect(a).toEqual([row * 2, 1, 1]);
      expect(b).toEqual([row * 2, row + 1, 2]);
    });
  });
});
