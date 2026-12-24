import { describe, expect, it } from "vitest";
import { cleanDesigns, designById, DESIGNS, startOf } from "@/lib/designs";
import { designIn } from "@/lib/designStarts";
import { dbzColor, dbzOf, dbzRamp } from "@/lib/radar/n0q";
import { levelAt } from "@/features/share/cast/casts";
import { areaName, nameSpot } from "@/features/share/cast/read";
import { deckBox, ease, glide, keyColor } from "@/features/share/cast/paint";
import { SHAPES, SPEEDS, type Cast } from "@/features/share/cast/types";
import { across, boxOf, inView, type View } from "@/features/share/cast/view";

describe("the radar mosaic's colors", () => {
  const rgb = (hex: string) =>
    [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [
      number,
      number,
      number,
    ];
  it("read back as the reflectivity that made them", () => {
    for (const d of [5, 20, 35, 40.5, 50, 55, 62.5, 70])
      expect(dbzOf(...rgb(dbzColor(d)))).toBeCloseTo(d, 0);
  });
  it("say nothing about a color the mosaic never uses", () => {
    expect(dbzOf(13, 37, 199)).toBeNull();
  });
  it("make a ramp from one end to the other", () => {
    const r = dbzRamp(5, 75, 71);
    expect(r).toHaveLength(71);
    expect(r[0]).toBe(dbzColor(5));
    expect(r[70]).toBe(dbzColor(75));
  });
});

describe("a value's place on a key", () => {
  it("runs evenly between uneven levels", () => {
    expect(levelAt([0, 10, 100], 0)).toBe(0);
    expect(levelAt([0, 10, 100], 5)).toBe(0.25);
    expect(levelAt([0, 10, 100], 55)).toBe(0.75);
    expect(levelAt([0, 10, 100], 400)).toBe(1);
  });
  it("has none on a key of words", () => {
    expect(levelAt(["Rain", "Snow"], 3)).toBeUndefined();
  });
  it("takes its color from there", () => {
    expect(keyColor(["#000000", "#ffffff"], 0.5)).toBe("rgb(128,128,128)");
    expect(keyColor(["#112233"], 0.5)).toBe("#112233");
  });
});

describe("what a tilted map shows", () => {
  // Wider at the top, as the ground looks from a tilted camera.
  const v: View = [
    [-100, 45],
    [-80, 45],
    [-84, 30],
    [-96, 30],
  ];
  it("is the leaning shape, not the box around it", () => {
    expect(boxOf(v)).toEqual([-100, 30, -80, 45]);
    expect(inView(v, -90, 31)).toBe(true);
    expect(inView(v, -99, 44.5)).toBe(true);
    expect(inView(v, -99, 31)).toBe(false);
    expect(inView(v, -90, 50)).toBe(false);
  });
  it("crosses each row once", () => {
    expect(across(v, 30)).toEqual([-96, -84]);
    expect(across(v, 46)).toBeNull();
  });
});

describe("naming a spot", () => {
  it("uses the nearest place people know", async () => {
    expect((await nameSpot(36.15, -95.99)).text).toBe("near Tulsa, OK");
    expect((await nameSpot(32.1, -81.95)).text).toMatch(
      /^\d+ mi W of Savannah, GA$/,
    );
  });
  it("says nothing far out at sea", async () => {
    expect((await nameSpot(30, -60)).text).toBe("");
  });
  it("calls the whole country by its name", () => {
    expect(areaName([-125, 24, -67, 50])).toBe("United States");
  });
});

describe("the shares' design", () => {
  it("gives the map the room a missing key would take", () => {
    for (const s of SHAPES) {
      const box = deckBox(s, { key: null } as Cast);
      expect(box.y + box.h).toBe(s.deck.y + s.deck.h);
      expect(box.h).toBeLessThanOrEqual(s.deck.h);
      expect(box.y + box.h).toBeLessThan(s.h);
    }
  });
  it("offers three speeds, slow to fast", () => {
    expect(SPEEDS.map((x) => x.id)).toEqual(["slow", "normal", "fast"]);
    expect(SPEEDS[0].k).toBeGreaterThan(SPEEDS[2].k);
  });
  it("eases from 0 to 1 and never past", () => {
    for (const f of [ease, glide]) {
      expect(f(-1)).toBe(0);
      expect(f(0)).toBe(0);
      expect(f(1)).toBe(1);
      expect(f(3)).toBe(1);
    }
  });
});

describe("the owner's design switches", () => {
  it("start each design on a choice it really has", () => {
    for (const d of DESIGNS) {
      expect(d.choices.length).toBeGreaterThan(1);
      expect(d.choices.map((c) => c.id)).toContain(startOf(d));
    }
  });
  it("drop anything the site doesn't know", () => {
    expect(
      cleanDesigns({ "map-share": "classic", gone: "x", other: 4 }),
    ).toEqual({ "map-share": "classic" });
    expect(cleanDesigns({ "map-share": "nope" })).toEqual({});
    expect(cleanDesigns(null)).toEqual({});
  });
  it("answer with the owner's pick, or the start", () => {
    const d = designById("map-share")!;
    expect(designIn({ "map-share": "classic" }, "map-share")).toBe("classic");
    expect(designIn({}, "map-share")).toBe(startOf(d));
  });
});
