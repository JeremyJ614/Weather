import { beforeEach, describe, expect, it } from "vitest";
import { MOST, openTo, pin, pinned, sectionAt } from "@/features/admin/pins";
import {
  days,
  folded,
  pageName,
  say,
  type Row,
} from "@/features/admin/member/story";
import { shelfOf } from "@/app/admin/colors/shelf";

const now = Date.parse("2026-12-25T03:00:00Z");
const row = (o: Partial<Row>): Row => ({
  at: "2026-12-25T01:00:00Z",
  day_only: false,
  kind: "message",
  what: "alert",
  title: "Wind Advisory",
  detail: null,
  n: 1,
  ...o,
});

describe("the admin's tabs", () => {
  beforeEach(() => localStorage.clear());
  it("starts with two tabs and keeps the newest picks", () => {
    expect(pinned()).toHaveLength(MOST);
    pin("inbox");
    expect(pinned()).toContain("inbox");
    expect(pinned()).toHaveLength(MOST);
  });
  it("offers a helper only the sections they were given", () => {
    const some = openTo(["inbox", "news"]);
    expect(some.map((x) => x.id)).toContain("inbox");
    expect(some.some((x) => x.founderOnly || x.id === "members")).toBe(false);
    expect(openTo(null).length).toBeGreaterThan(20);
  });
  it("knows the section of a page inside it", () => {
    expect(sectionAt("/admin/members/abc")?.id).toBe("members");
    expect(sectionAt("/admin")).toBeFalsy();
  });
});

describe("a member's story", () => {
  it("says each kind of thing in plain words", () => {
    const words = (r: Partial<Row>) => {
      const w = say(row(r), { storm: "Storm Chaser" });
      expect(w.title, JSON.stringify(r)).toBeTruthy();
      expect(w.title).not.toMatch(/undefined|null|_/);
      return w.title;
    };
    expect(
      words({ kind: "badge", what: "epic", title: "Ground Truth" }),
    ).toMatch(/Ground Truth/);
    expect(
      words({ kind: "money", what: "gift", title: null, n: 1500 }),
    ).toMatch(/\$15/);
    expect(
      words({ kind: "visit", what: "pages", title: null, detail: ":3", n: 3 }),
    ).toMatch(/3 pages/);
    words({ kind: "account", what: "joined", title: "Joined" });
    words({ kind: "admin", what: "set_plan", title: "Jay", detail: "storm" });
    words({ kind: "admin", what: "something_new", title: "x" });
  });
  it("puts rows under their day and folds a run of the same thing", () => {
    const rows = [
      row({ at: "2026-12-25T02:00:00Z" }),
      row({ at: "2026-12-25T01:00:00Z" }),
      row({ at: "2026-12-25T00:30:00Z" }),
      row({ at: "2026-12-23T18:00:00Z", kind: "badge", what: "common" }),
      row({ at: "2026-12-20T18:00:00Z", kind: "badge", what: "common" }),
    ];
    const d = days(rows, true, now);
    expect(d.map((x) => x.label)).toEqual([
      "Today",
      "Yesterday",
      "Sunday, December 20",
    ]);
    expect(d[0].groups).toHaveLength(1);
    expect(d[0].groups[0].rows).toHaveLength(3);
    expect(folded(d[0].groups[0])).toMatch(/3 alerts/);
  });
  it("names a page the way the menu does", () => {
    expect(pageName("")).toBe("Homepage");
    expect(pageName("wx-games")).toBe("WX Games");
  });
});

describe("the color list", () => {
  it("carries only what a closed group shows", () => {
    const g = {
      id: "a",
      label: "A map",
      entries: [
        { key: "a:1", label: "Low", def: "#111111" },
        { key: "a:2", label: "High", def: "#222222" },
      ],
    };
    expect(shelfOf([g], { "a:2": "#ff0000" })).toEqual([
      { id: "a", label: "A map", strip: ["#111111", "#ff0000"], custom: 1 },
    ]);
  });
});
