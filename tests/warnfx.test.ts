import { describe, expect, it } from "vitest";
import { PAGES, SITE_DEFAULT, cleanSite, effectOn, kindOf } from "@/lib/warnfx";
import { parseViewer } from "@/features/maps/warnfxStore";

describe("warning map effects", () => {
  it("gives the three warnings that matter an effect, and nothing else", () => {
    expect(kindOf("Tornado Warning")).toBe("tor");
    expect(kindOf("Severe Thunderstorm Warning")).toBe("svr");
    expect(kindOf("Flash Flood Warning")).toBe("ffw");
    expect(kindOf("Tornado Watch")).toBeNull();
    expect(kindOf("Flood Advisory")).toBeNull();
  });
  it("reads the owner's setting safely", () => {
    expect(cleanSite(null)).toEqual(SITE_DEFAULT);
    expect(
      cleanSite({
        on: false,
        off_pages: ["hazards", "nope"],
        speed: 99,
        strength: 1,
      }),
    ).toEqual({
      on: false,
      offPages: ["hazards"],
      speed: 12,
      strength: 10,
      fronts: true,
    });
    expect(cleanSite({ speed: "fast" }).speed).toBe(SITE_DEFAULT.speed);
    expect(cleanSite({ fronts: false }).fronts).toBe(false);
    expect(cleanSite({}).fronts).toBe(true);
  });
  it("moves only when the owner and the visitor both allow it", () => {
    const none = { off: false, offPages: [] as string[] };
    expect(effectOn(SITE_DEFAULT, none, "warnings")).toBe(true);
    expect(effectOn({ ...SITE_DEFAULT, on: false }, none, "warnings")).toBe(
      false,
    );
    expect(
      effectOn({ ...SITE_DEFAULT, offPages: ["hazards"] }, none, "hazards"),
    ).toBe(false);
    expect(
      effectOn({ ...SITE_DEFAULT, offPages: ["hazards"] }, none, "warnings"),
    ).toBe(true);
    expect(
      effectOn(SITE_DEFAULT, { off: true, offPages: [] }, "warnings"),
    ).toBe(false);
    expect(
      effectOn(
        SITE_DEFAULT,
        { off: false, offPages: ["flooding"] },
        "flooding",
      ),
    ).toBe(false);
    expect(
      effectOn(
        SITE_DEFAULT,
        { off: false, offPages: ["flooding"] },
        "warnings",
      ),
    ).toBe(true);
  });
  it("reads a visitor's saved choice without trusting it", () => {
    expect(parseViewer(null)).toEqual({ off: false, offPages: [] });
    expect(parseViewer("{bad")).toEqual({ off: false, offPages: [] });
    expect(parseViewer('{"off":true,"offPages":["hazards",3]}')).toEqual({
      off: true,
      offPages: ["hazards"],
    });
  });
  it("names a page for every warning map", () => {
    expect(PAGES.map((p) => p.id)).toEqual(["warnings", "hazards", "flooding"]);
  });
});
