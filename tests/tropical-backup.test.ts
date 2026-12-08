import { describe, expect, it } from "vitest";
import {
  isActive,
  kindOf,
  listDecks,
  mergeWorld,
  parseBdeck,
  seasonYears,
  toWorldStorm,
} from "@/lib/tropical/bestworld";
import type { WorldStorm } from "@/lib/tropical/jtwc";

const line = (
  b: string,
  n: string,
  dtg: string,
  lat: string,
  lon: string,
  kt: number,
  name = "BERTRAND",
) =>
  `${b}, ${n}, ${dtg}, , BEST, 0, ${lat}, ${lon}, ${kt}, 950, XX, 34, NEQ, 0, 0, 0, 0, 1008, 150, 15, 0, 0, S, 0, X, 120, 8, ${name}, M,\n`;

describe("best-track files", () => {
  it("parses one fix per time, oldest first, dropping unreal positions", () => {
    const text =
      line("SH", "05", "2026120800", "063S", "0823E", 120) +
      line("SH", "05", "2026120800", "063S", "0823E", 120) +
      line("SH", "05", "2026120718", "0N", "0W", 100) +
      line("SH", "05", "2026120712", "060S", "0830E", 110);
    const f = parseBdeck(text);
    expect(f.map((x) => x.dtg)).toEqual(["2026120712", "2026120800"]);
    expect(f[1]).toMatchObject({
      lat: -6.3,
      lon: 82.3,
      kt: 120,
      name: "BERTRAND",
    });
  });
  it("calls a storm active only while its newest fix is recent", () => {
    const f = parseBdeck(
      line("WP", "31", "2026111112", "302N", "1541E", 65, "CEMPAKA"),
    );
    expect(isActive(f, Date.UTC(2026, 10, 11, 20))).toBe(true);
    expect(isActive(f, Date.UTC(2026, 11, 8, 2))).toBe(false);
  });
  it("lists numbered storms, newest first, without invests", () => {
    const html =
      '<a href="bsh012027.dat"> <a href="bsh062027.dat"> <a href="bsh902027.dat"> <a href="bsh052027.dat"> <a href="bwp012027.dat">';
    expect(listDecks(html, "sh", 2027)).toEqual([6, 5, 1]);
  });
  it("names the Southern season by the year it ends", () => {
    expect(seasonYears(new Date(Date.UTC(2026, 11, 8))).sh).toEqual([2027]);
    expect(seasonYears(new Date(Date.UTC(2027, 2, 8))).sh).toEqual([2027]);
    expect(seasonYears(new Date(Date.UTC(2027, 0, 3))).wp).toEqual([
      2027, 2026,
    ]);
  });
  it("labels strength by basin", () => {
    expect(kindOf("wp", 140)).toBe("Super Typhoon");
    expect(kindOf("wp", 70)).toBe("Typhoon");
    expect(kindOf("sh", 120)).toBe("Tropical Cyclone");
    expect(kindOf("io", 40)).toBe("Tropical Storm");
  });
  it("builds a storm with JTWC's code so the two lists line up", () => {
    const fixes = parseBdeck(
      line("SH", "05", "2026120718", "060S", "0830E", 110) +
        line("SH", "05", "2026120800", "063S", "0823E", 120),
    );
    const s = toWorldStorm("sh", 2027, 5, fixes);
    expect(s).toMatchObject({
      code: "sh0527",
      title: "Tropical Cyclone Bertrand",
      source: "best-track",
      kt: 120,
    });
    expect(s.past).toHaveLength(1);
    expect(s.forecast).toHaveLength(1);
  });
});

describe("mergeWorld", () => {
  const w = (code: string, kt: number, source: WorldStorm["source"]) =>
    ({ code, kt, source }) as WorldStorm;
  it("keeps the warnings and adds a missing hurricane-strength storm only", () => {
    const m = mergeWorld(
      [w("wp2926", 100, "jtwc")],
      [
        w("wp2926", 100, "best-track"),
        w("sh0527", 120, "best-track"),
        w("io0526", 40, "best-track"),
      ],
    );
    expect(m?.source).toBe("live");
    expect(m?.storms.map((s) => s.code)).toEqual(["wp2926", "sh0527"]);
  });
  it("stands the best tracks in when the warnings are down", () => {
    const m = mergeWorld(null, [
      w("sh0527", 120, "best-track"),
      w("io0526", 20, "best-track"),
    ]);
    expect(m?.source).toBe("backup");
    expect(m?.storms.map((s) => s.code)).toEqual(["sh0527"]);
  });
  it("is null when nothing answered", () => {
    expect(mergeWorld(null, null)).toBeNull();
  });
  it("lets a quiet world be a quiet world", () => {
    expect(mergeWorld([], [])).toEqual({ storms: [], source: "live" });
  });
});
