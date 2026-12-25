import { describe, expect, it } from "vitest";
import { standings, type Miss } from "@/lib/models/battle";
import { FIGHTERS } from "@/lib/models/showdown-core";

const TOWNS = "SEA PDX SFO LAX PHX LAS SLC DEN ABQ DFW IAH OKC".split(" ");
const day = (d: string, err: (m: number, t: number) => number): Miss[] =>
  TOWNS.flatMap((town, t) =>
    FIGHTERS.map((f, m) => ({
      day: d,
      model: f.key as string,
      town,
      hi: 60 + err(m, t),
      hi_err: err(m, t),
    })),
  );

describe("model battle", () => {
  it("ranks by average miss and keeps the measured high", () => {
    const r = standings(
      day("2026-12-24", (m) => (m % 2 ? -m : m)),
      1,
    )!;
    expect(r.order).toEqual(["gfs", "ecmwf", "aifs", "icon", "gem"]);
    expect(r.models.gem.avg).toBe(4);
    expect(r.models.gfs.wins).toBe(12);
    expect(r.towns.get("DEN")!.real).toBe(60);
    expect(r.models.icon.bust.miss).toBe(-3);
  });
  it("skips a day most cities are missing, and a city one model sat out", () => {
    const half = day("2026-12-25", () => 0).slice(0, 15);
    const full = day("2026-12-24", (m) => m).filter(
      (r) => !(r.town === "SEA" && r.model === "gem"),
    );
    const r = standings([...half, ...full], 1)!;
    expect(r.days).toEqual(["2026-12-24"]);
    expect(r.towns.has("SEA")).toBe(false);
    expect(standings([], 1)).toBeNull();
  });
});
