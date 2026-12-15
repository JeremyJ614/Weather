import { describe, expect, it } from "vitest";
import { cleanLightning, DEFAULT_LIGHTNING } from "@/lib/lightning";
import { cleanDefaults } from "@/lib/settings";
import { EXTRAS_ITEMS } from "@/lib/extras/items";

describe("lightning backdrop setting", () => {
  it("starts with no pages", () => {
    expect(cleanLightning(undefined)).toEqual(DEFAULT_LIGHTNING);
    expect(DEFAULT_LIGHTNING.pages).toEqual([]);
  });
  it("keeps only valid slugs and clamps the look", () => {
    const c = cleanLightning({
      pages: ["radar", "radar", "../x", 5, "tornado-risk"],
      hue: 999,
      intensity: -3,
      speed: "fast",
    });
    expect(c.pages).toEqual(["radar", "tornado-risk"]);
    expect(c.hue).toBe(360);
    expect(c.intensity).toBe(0.2);
    expect(c.speed).toBe(DEFAULT_LIGHTNING.speed);
  });
  it("rides along with the Extras switches", () => {
    const d = cleanDefaults([
      {
        key: "extras_items",
        value: { slider: "off", _lightning: { pages: ["radar"] } },
      },
    ]);
    expect(d.lightning.pages).toEqual(["radar"]);
    expect(d.extras.slider).toBe("off");
  });
  it("lists the Lightning Storm as a Random, on by default", () => {
    const item = EXTRAS_ITEMS.find((i) => i.id === "lightning");
    expect(item?.group).toBe("randoms");
    expect(item?.slug).toBe("lightning-storm");
  });
});
