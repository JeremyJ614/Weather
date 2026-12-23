import { describe, expect, it } from "vitest";
import {
  DEFAULT_MENUS,
  MENU_STYLES,
  OFFERED,
  pickMenus,
} from "@/features/menus/styles";
import { resolvePlacements } from "@/lib/nav/spots";

describe("menu choice", () => {
  it("uses the owner's defaults", () => {
    expect(pickMenus({})).toEqual(DEFAULT_MENUS);
  });
  it("never uses the same menu for both", () => {
    const r = pickMenus({ main: "plates", second: "plates" });
    expect(r.main).toBe("plates");
    expect(r.second).not.toBe("plates");
  });
  it("ignores menus that no longer exist", () => {
    expect(pickMenus({ main: "gone", second: "also-gone" })).toEqual(
      DEFAULT_MENUS,
    );
  });
  it("places the default pair without overlap", () => {
    const r = resolvePlacements(
      MENU_STYLES[DEFAULT_MENUS.main].placements,
      MENU_STYLES[DEFAULT_MENUS.second].placements,
    );
    expect(r.stacked).toBe(false);
  });
  it("has every offered style built", () => {
    expect(OFFERED.main).toHaveLength(22);
    expect(OFFERED.second).toHaveLength(16);
    for (const id of [...OFFERED.main, ...OFFERED.second])
      expect(MENU_STYLES[id], id).toBeDefined();
  });
  it("only allows offered styles in each menu", () => {
    expect(pickMenus({ main: "peek" }).main).toBe(DEFAULT_MENUS.main);
    expect(pickMenus({ second: "notch" }).second).toBe(DEFAULT_MENUS.second);
  });
  it("drops the retired menus (owner's Final Fix-It #15–16, Fix Lists 2026-10-25 and 2026-10-26)", () => {
    for (const id of [
      "split",
      "notch",
      "depth",
      "curtain",
      "railpop",
      "morph",
      "radar",
      "bentolive",
      "fan",
    ]) {
      expect(OFFERED.main).not.toContain(id);
      expect(OFFERED.second).not.toContain(id);
      expect(MENU_STYLES[id]).toBeUndefined();
    }
    expect(OFFERED.second).not.toContain("scrolltabs");
  });
  it("finds a clean or raised placement for every offered pair", () => {
    for (const a of OFFERED.main)
      for (const b of OFFERED.second) {
        if (a === b) continue;
        const r = resolvePlacements(
          MENU_STYLES[a].placements,
          MENU_STYLES[b].placements,
        );
        if (r.stacked)
          expect(r.second.id.endsWith("-raised"), `${a}+${b}`).toBe(true);
      }
  });
});

describe("Hive honeycomb", async () => {
  const { combRows } = await import("@/features/menus/Hive");
  it("interlocks every row, as few rows as possible", () => {
    expect(combRows(7)).toEqual([2, 3, 2]);
    expect(combRows(8)).toEqual([3, 2, 3]);
    expect(combRows(9)).toEqual([1, 2, 3, 2, 1]);
    expect(combRows(10)).toEqual([3, 2, 3, 2]);
    for (let n = 1; n <= 14; n++) {
      const r = combRows(n);
      expect(r.reduce((a, b) => a + b, 0)).toBe(n);
      for (let i = 1; i < r.length; i++)
        expect(Math.abs(r[i] - r[i - 1])).toBe(1);
    }
  });
});

describe("Storm Diamonds", async () => {
  const { namedAt, placeAt, placeOf, R, shownAt, SHOWN, turnTo } =
    await import("@/features/menus/diamondRing");
  const near = (p: number, x: number, y: number, left = false) => {
    const [a, b] = placeAt(p, left);
    expect(a).toBeCloseTo(x, 6);
    expect(b).toBeCloseTo(y, 6);
  };
  it("docks its five pages where the owner's original does, bottom to top", () => {
    near(0, 0, R);
    near(1, -R / 2, R / 2);
    near(2, -R, 0);
    near(3, -R / 2, -R / 2);
    near(4, 0, -R);
  });
  it("mirrors on the left side of the screen", () => {
    near(1, R / 2, R / 2, true);
    near(2, R, 0, true);
  });
  it("gathers fewer pages around the middle and keeps them still", () => {
    expect([0, 1, 2, 3, 4].map((i) => placeOf(i, 5, 3))).toEqual([
      0, 1, 2, 3, 4,
    ]);
    expect([0, 1, 2].map((i) => placeOf(i, 3, 0))).toEqual([1, 2, 3]);
    expect(placeOf(0, 1, 0)).toBe(2);
  });
  it("turns more pages around the button and brings them back", () => {
    const on = (turn: number) =>
      Array.from({ length: 8 }, (_, i) => i).filter(
        (i) => shownAt(placeOf(i, 8, turn)) === 1,
      );
    expect(on(0)).toEqual([0, 1, 2, 3, 4]);
    expect(on(5)).toEqual([0, 1, 5, 6, 7]);
    expect(on(8)).toEqual(on(0));
    expect(on(-3)).toEqual(on(5));
  });
  it("always finds a turn that shows a page, and leaves a shown one alone", () => {
    for (let n = 6; n <= 16; n++)
      for (let turn = -9; turn <= 9; turn++)
        for (let i = 0; i < n; i++) {
          const to = turnTo(i, n, turn);
          const p = placeOf(i, n, to);
          expect(p >= 0 && p <= SHOWN - 1, `${i} of ${n} at ${turn}`).toBe(
            true,
          );
          const was = placeOf(i, n, turn);
          if (was >= 0 && was <= SHOWN - 1) expect(to).toBe(turn);
        }
  });
  it("fades a name before the page it belongs to", () => {
    expect(namedAt(4)).toBe(1);
    expect(namedAt(4.4)).toBe(0);
    expect(shownAt(4.4)).toBeCloseTo(0.6, 6);
  });
});
