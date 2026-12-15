import { describe, expect, it } from "vitest";
import { PAGES, SITE_DEFAULT, cleanSite, effectOn, kindOf } from "@/lib/warnfx";
import { LIVE_DEFAULT, cleanLive } from "@/lib/fx/live";
import { LIVE } from "@/lib/fx/liveInfo";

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
      live: LIVE_DEFAULT,
    });
    expect(cleanSite({ speed: "fast" }).speed).toBe(SITE_DEFAULT.speed);
    // A saved row from before the live switches (it had a page front switch) reads cleanly.
    expect(cleanSite({ fronts: false })).toEqual(SITE_DEFAULT);
  });
  it("keeps every live component on unless the owner switched it off", () => {
    expect(Object.values(LIVE_DEFAULT).every(Boolean)).toBe(true);
    expect(cleanLive(undefined)).toEqual(LIVE_DEFAULT);
    const off = cleanLive({ spcMeter: false, snowPile: "no", nope: false });
    expect(off.spcMeter).toBe(false);
    expect(off.snowPile).toBe(true);
    expect(Object.keys(off).sort()).toEqual(LIVE.map((l) => l.id).sort());
    expect(cleanSite({ live: { moon3d: false } }).live.moon3d).toBe(false);
    // Every switch has the owner's name and note in admin.
    expect(Object.keys(LIVE_DEFAULT).sort()).toEqual(
      LIVE.map((l) => l.id).sort(),
    );
  });
  it("moves only on the pages the owner allows", () => {
    expect(effectOn(SITE_DEFAULT, "warnings")).toBe(true);
    expect(effectOn({ ...SITE_DEFAULT, on: false }, "warnings")).toBe(false);
    expect(
      effectOn({ ...SITE_DEFAULT, offPages: ["hazards"] }, "hazards"),
    ).toBe(false);
    expect(
      effectOn({ ...SITE_DEFAULT, offPages: ["hazards"] }, "warnings"),
    ).toBe(true);
  });
  it("names a page for every warning map", () => {
    expect(PAGES.map((p) => p.id)).toEqual(["warnings", "hazards", "flooding"]);
  });
});
