import { describe, expect, it } from "vitest";
import {
  countyCells,
  countyName,
  H,
  peakGrid,
  strikesOf,
  tally,
  W,
} from "@/lib/lightning/board";

const blank = () => new Int8Array(W * H).fill(-1);
/** The pixel at a lon/lat on the frames' own grid. */
const px = (lon: number, lat: number) =>
  Math.floor((50 - lat) / 0.1) * W + Math.floor((lon + 125) / 0.1);

describe("lightning leaderboard", () => {
  it("looks up counties on the frame grid", () => {
    const c = countyCells();
    const a = countyName(c[px(-97.5, 35.5)]);
    expect(a.st).toBe("OK");
    expect(a.name).toBe("Oklahoma");
    expect(countyName(c[px(-87.65, 41.85)])).toEqual({
      name: "Cook",
      st: "IL",
    });
    expect(c[px(-90, 26)]).toBe(-1);
  });
  it("adds a band's rate over the frame for the cell's area", () => {
    // Class 6 is 5 per 1000 per km² per minute: 15 minutes over about 100 km² is several strikes.
    const s = strikesOf(6, 100);
    expect(s).toBeGreaterThan(5);
    expect(s).toBeLessThan(15);
    expect(strikesOf(-1, 100)).toBe(0);
  });
  it("ranks counties and states, finds the wildest cell and the hourly shape", () => {
    const a = blank();
    const b = blank();
    for (let dx = 0; dx < 4; dx++) a[px(-97.5 + dx * 0.1, 35.5)] = 8;
    a[px(-87.65, 41.85)] = 3;
    b[px(-87.65, 41.85)] = 14;
    const t = tally(
      [
        { t: "2026-12-15T20:00:00Z", cls: a },
        { t: "2026-12-15T20:15:00Z", cls: b },
      ],
      3,
    )!;
    expect(t.counties[0].st).toBe("IL");
    expect(t.counties[0].name).toBe("Cook");
    expect(t.states[0].st).toBe("IL");
    expect(t.wild).toMatchObject({ cls: 14, rate: 200 });
    expect(t.series).toHaveLength(2);
    expect(t.total).toBe(t.series[0].strikes + t.series[1].strikes);
    expect(t.from).toBe("2026-12-15T20:00:00Z");
    expect(tally([])).toBeNull();
  });
  it("keeps the strongest class of each cell", () => {
    const a = blank();
    const b = blank();
    a[5] = 2;
    b[5] = 7;
    b[6] = 1;
    const p = peakGrid([{ cls: a }, { cls: b }]);
    expect(p[5]).toBe(7);
    expect(p[6]).toBe(1);
    expect(p[7]).toBe(-1);
  });
});
