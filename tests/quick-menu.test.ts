import { describe, expect, it } from "vitest";
import { cleanQuick, quickGroups, QUICK_MAX } from "@/lib/nav/quick";
import { ALL_PAGES, type NavGroup } from "@/lib/nav/registry";
import { SHOWN } from "@/features/menus/diamondRing";
import { cleanPrefs } from "@/lib/prefs";

const slugs = (g: ReturnType<typeof quickGroups>) =>
  g.flatMap((x) => x.pages.map((p) => p.slug));

const group = (id: string, pages: string[]): NavGroup => ({
  id,
  label: id,
  icon: "Folder",
  pages: pages.map((x) => ALL_PAGES.find((p) => p.slug === x)!),
});
/** The owner's own second menu (December 2026): three groups. */
const OWNER = [
  group("community", ["wx-games", "weekly-polls", "leaderboard"]),
  group("education", ["climatology", "weather-glossary", "faq"]),
  group("account", ["profile", "settings", "login"]),
];

describe("Quick Menu", () => {
  it("leads with its two fixed pages, then the owner's groups, then the pins in order", () => {
    const g = quickGroups(OWNER, ["radar-model-runs", "chasing-log"], {
      isAdmin: false,
      locked: [],
    });
    expect(slugs(g)).toEqual([
      "storm-chasing-outlook",
      "tornado-archive",
      ...slugs(OWNER),
      "radar-model-runs",
      "chasing-log",
    ]);
  });

  it("fits Storm Diamonds without turning until a member pins something", () => {
    const g = quickGroups(OWNER, [], { isAdmin: false, locked: [] });
    expect(g).toHaveLength(SHOWN);
    expect(slugs(g)).not.toContain("chasing-log");
  });

  it("drops pages the plan doesn't open and admin pages for members", () => {
    const g = quickGroups([], ["admin", "dashboard"], {
      isAdmin: false,
      locked: ["tornado-archive"],
    });
    expect(slugs(g)).toEqual(["storm-chasing-outlook", "dashboard"]);
  });

  it("keeps only real, pinnable, unique pages, at most eight", () => {
    expect(cleanQuick(["dashboard", "dashboard", "nope", "login", 3])).toEqual([
      "dashboard",
    ]);
    const many = [
      "dashboard",
      "daily-brief",
      "aqi-pollen",
      "mosquito-index",
      "wx-games",
      "leaderboard",
      "weekly-polls",
      "sswxcon",
      "astronomy",
    ];
    expect(cleanQuick(many)).toHaveLength(QUICK_MAX);
    expect(
      cleanPrefs({ quick: ["dashboard", "storm-chasing-outlook"] }),
    ).toEqual({ quick: ["dashboard"] });
  });
});
