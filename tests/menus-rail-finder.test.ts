import { describe, expect, it } from "vitest";
import { filterGroups } from "@/features/menus/Finder";
import { OFFERED, pickMenus } from "@/features/menus/catalog";
import { MENU_STYLES } from "@/features/menus/styles";
import type { NavGroup } from "@/lib/nav/registry";

const g = (id: string, ...labels: string[]): NavGroup => ({
  id,
  label: id,
  icon: "Home",
  pages: labels.map((label) => ({
    slug: label.toLowerCase().replace(/\W+/g, "-"),
    label,
    icon: "Home",
    phase: "1",
  })),
});
const NAV = [
  g("Tools", "Radar & Model Runs", "Soundings"),
  g("Learn", "Radar basics", "Glossary"),
];

describe("Filter Sidebar", () => {
  it("keeps everything for an empty or blank search", () => {
    expect(filterGroups(NAV, "")).toBe(NAV);
    expect(filterGroups(NAV, "   ")).toBe(NAV);
  });
  it("narrows each section to matching pages, ignoring case", () => {
    const r = filterGroups(NAV, "RADAR");
    expect(r.map((x) => x.pages.map((p) => p.label))).toEqual([
      ["Radar & Model Runs"],
      ["Radar basics"],
    ]);
  });
  it("drops sections left empty and says nothing matches", () => {
    const r = filterGroups(NAV, "gloss");
    expect(r).toHaveLength(1);
    expect(r[0].id).toBe("Learn");
    expect(filterGroups(NAV, "zzz")).toEqual([]);
  });
});

describe("Rail to Drawer and Filter Sidebar menus", () => {
  it("are offered for the main menu and registered with an edge placement", () => {
    for (const id of ["rail", "finder"]) {
      expect(OFFERED.main).toContain(id);
      expect(MENU_STYLES[id].placements.every((p) => /edge/.test(p.id))).toBe(
        true,
      );
      expect(pickMenus({ main: id }).main).toBe(id);
    }
  });
});

describe("Living Icons", () => {
  it("is offered and registered as a bottom bar style", async () => {
    const { moveFor, shortName } = await import("@/features/menus/LivingTabs");
    expect(OFFERED.main).toContain("living");
    expect(MENU_STYLES.living.placements[0].id).toBe("bottom-bar");
    expect(moveFor("Radar")).toBe("sweep");
    expect(moveFor("Folder")).toBe("pop");
    expect(shortName("edu", "Educational")).toBe("Learn");
    expect(shortName("x", "Forecasting tools")).toBe("Forecast");
  });
});
