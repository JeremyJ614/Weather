import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FLIGHTS, flightOf, type FlyFile } from "@/lib/tornado/fly";

const dir = "public/data/fly";
const read = (id: string) =>
  JSON.parse(readFileSync(`${dir}/${id}.json`, "utf8")) as FlyFile;

describe("tornado fly-along surveys", () => {
  it("offers exactly the surveys that ship", () => {
    expect(FLIGHTS.map(([id]) => `${id}.json`).sort()).toEqual(
      readdirSync(dir).sort(),
    );
  });
  it("flies forward the whole way, inside the surveyed track", () => {
    for (const [id] of FLIGHTS) {
      const f = flightOf(read(id));
      expect(f.at(0)).toBeCloseTo(f.from, 3);
      expect(f.at(1)).toBeCloseTo(f.to, 3);
      expect(f.to - f.from).toBeLessThanOrEqual(30.001);
      expect(f.to).toBeLessThanOrEqual(f.file.km + 0.01);
      for (let i = 1; i <= 50; i++)
        expect(f.at(i / 50)).toBeGreaterThan(f.at((i - 1) / 50));
    }
  });
});
