import { describe, expect, it } from "vitest";
import { TITLE_MAX, fitTitle, fullTitle, pageMeta } from "@/lib/seo/site";

describe("search titles", () => {
  it("lets the layout template add the brand to a short title", () => {
    expect(fitTitle("Plans and Pricing")).toBe("Plans and Pricing");
    expect(fullTitle("Plans and Pricing")).toBe(
      "Plans and Pricing · StormSync Weather",
    );
  });
  it("never says the brand twice", () => {
    expect(fitTitle("StormSync Weather Plans and Pricing")).toEqual({
      absolute: "StormSync Weather Plans and Pricing",
    });
  });
  it("keeps every title within 60 characters when it can", () => {
    const t = "Layers of the Atmosphere · Weather School";
    const f = fitTitle(t);
    const shown =
      typeof f === "string" ? `${f} · StormSync Weather` : f.absolute;
    expect(shown.length).toBeLessThanOrEqual(TITLE_MAX);
    const m = pageMeta("/x", t, "d");
    expect(m.title).toEqual({ absolute: `${t} · SSWX` });
  });
});
