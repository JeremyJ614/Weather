import { describe, expect, it } from "vitest";
import { nearPicture, ownKey } from "@/features/badges/globe/pick";
import { isMetric, RULES, ruleWords } from "@/lib/badge-rules";
import { METRIC_NAMES } from "@/lib/badges";

describe("badge workshop rules", () => {
  it("offers exactly what the database counts", () => {
    expect(
      Object.keys(RULES)
        .filter((k) => k !== "page")
        .sort(),
    ).toEqual(Object.keys(METRIC_NAMES).sort());
    expect(isMetric("page:radar-model-runs")).toBe(true);
    expect(["page", "page:", "made-up", "toString", ""].some(isMetric)).toBe(
      false,
    );
  });
  it("writes the sentence on the badge", () => {
    expect(ruleWords("trivia", 1000)).toBe(
      "Answered 1,000 trivia questions right.",
    );
    expect(ruleWords("referrals", 1)).toBe("Brought 1 friend to StormSync.");
    expect(ruleWords("page:radar", 3, "Radar")).toBe(
      "Opened Radar on 3 different days.",
    );
  });
});

describe("a published badge's own picture", () => {
  const b = { name: "Derecho Dodger", icon: "Award", rarity: "epic" };
  it("has a name made from its look that the database takes", () => {
    const k = ownKey(b, "#638e9a");
    expect(k).toMatch(/^[a-z0-9-]{1,32}$/);
    expect(ownKey({ ...b, name: "Derecho Dodgers" }, "#638e9a")).not.toBe(k);
    expect(ownKey({ ...b, rarity: "rare" }, "#638e9a")).not.toBe(k);
    expect(ownKey(b, "#638e9b")).not.toBe(k);
    expect(nearPicture({ ...b, auto_key: k }, true)).toContain(
      `/public/badges/${k}-s.webp`,
    );
    expect(nearPicture(b)).toMatch(/^\/badges\/v2\//);
  });
});
