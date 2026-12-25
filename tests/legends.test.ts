import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/gyro", () => ({
  askTilt: vi.fn(),
  listenTilt: vi.fn(),
}));

import { span } from "@/components/ui/Paged";
import { ofTheDay } from "@/features/legends/Deck";
import { fit, light } from "@/features/legends/look";
import { along, lengths } from "@/features/legends/spirit";
import type { Legend } from "@/features/legends/types";
import { ratingLabel } from "@/features/replay/archive/types";

const read = <T>(f: string) => JSON.parse(readFileSync(f, "utf8")) as T;
const list = read<Legend[]>("public/legends/legends.json");
type Entry = {
  id: string;
  name: string;
  count: number;
  strongest: string;
  fatalities: number;
  surveyed?: boolean;
};

describe("Storm Legends", () => {
  it("has a card for every historic event, with the archive's own figures", () => {
    const index = read<Entry[]>("public/archive/index.json").filter(
      (e) => !e.surveyed,
    );
    // Out of step: run node scripts/build-legends.mjs
    expect(list.map((e) => [e.id, e.name, e.count, e.ef, e.lost])).toEqual(
      index.map((e) => [e.id, e.name, e.count, e.strongest, e.fatalities]),
    );
    for (const e of list) {
      expect(e.tracks[0].length).toBeGreaterThanOrEqual(4);
      expect(e.text.length).toBeGreaterThan(60);
      expect(e.path.mi).toBeGreaterThan(0);
    }
  });
  it("names the tornado each event is known for", () => {
    const path = (id: string) => list.find((e) => e.id.includes(id))!.path;
    expect(path("mulhall")).toMatchObject({ name: "Mulhall, OK", ef: "EF4" });
    expect(path("elkhorn").name).toMatch(/Elkhorn/);
    expect(path("1925-03-18").built).toBe(true);
    expect(ratingLabel("EF5", "F")).toBe("F5");
  });
  it("picks an anniversary first, then goes through the whole deck", () => {
    // May 22: Saragosa 1987, Bowdle 2010 and Joplin 2011. The deadliest leads.
    const [i, same] = ofTheDay(list, new Date(2027, 4, 22, 9));
    expect([list[i].id, same]).toEqual(["2011-05-22-joplin", true]);
  });
  it("shows a different legend each day until all have been seen", () => {
    const plain = list.map((e, i) => ({ ...e, id: `2000-13-${10 + i}` }));
    const days = Array.from(
      { length: list.length },
      (_, d) => ofTheDay(plain, new Date(2027, 0, 1 + d, 12))[0],
    );
    expect(new Set(days).size).toBe(list.length);
  });
  it("fits a real path into the square with every direction true", () => {
    // A mile east and a mile north at 35 degrees come out the same length.
    const k = Math.cos((35 * Math.PI) / 180);
    const { tracks, miles } = fit([[-97, 35, -97 + 0.1 / k, 35.1]]);
    const [x0, y0, x1, y1] = tracks[0];
    expect(x1 - x0).toBeCloseTo(y1 - y0, 3);
    expect(Math.min(x0, y0)).toBeCloseTo(0.14, 5);
    expect((x1 - x0) * miles).toBeCloseTo(6.905, 1);
    const far = lengths([0, 0, 1, 0, 1, 1]);
    expect(along([0, 0, 1, 0, 1, 1], far, 0.75)).toEqual([1, 0.5]);
    expect(along([0, 0, 1, 0, 1, 1], far, 2)).toEqual([1, 1]);
  });
  it("lights a spirit from its rating's color", () => {
    for (const c of ["#8b46d9", "#e2373c", "#e8bb4d", "#89cff0"])
      for (const v of Object.values(light(c, "#c0c4cc")).flat()) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
  });
});

describe("paged cards", () => {
  it("keeps the page near the middle of the number bar", () => {
    expect(span(0, 14, 5)).toEqual([0, 1, 2, 3, 4]);
    expect(span(6, 14, 5)).toEqual([4, 5, 6, 7, 8]);
    expect(span(13, 14, 5)).toEqual([9, 10, 11, 12, 13]);
    expect(span(1, 3, 5)).toEqual([0, 1, 2]);
  });
});
