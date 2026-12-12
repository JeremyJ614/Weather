import { describe, expect, it } from "vitest";
import {
  activityOf,
  areaSqMi,
  pool2,
  sparse,
  unsparse,
} from "@/lib/lightning/loop";

describe("lightning loop helpers", () => {
  it("keeps the strongest class of each 2 by 2 block", () => {
    const g = new Int8Array([
      -1,
      3,
      -1,
      -1, //
      2,
      -1,
      -1,
      7,
    ]);
    const p = pool2(g, 4, 2);
    expect([p.w, p.h]).toEqual([2, 1]);
    expect(Array.from(p.cls)).toEqual([3, 7]);
  });
  it("rounds an odd grid up", () => {
    const g = new Int8Array(5 * 3).fill(-1);
    g[14] = 4; // last cell
    const p = pool2(g, 5, 3);
    expect([p.w, p.h]).toEqual([3, 2]);
    expect(p.cls[p.cls.length - 1]).toBe(4);
  });
  it("packs only the lit cells and unpacks to the same grid", () => {
    const g = new Int8Array(12).fill(-1);
    g[2] = 5;
    g[9] = 0;
    const s = sparse(g);
    expect(s).toEqual([2, 5, 9, 0]);
    expect(Array.from(unsparse(s, 4, 3))).toEqual(Array.from(g));
  });
  it("ignores out of range cells when unpacking", () => {
    expect(unsparse([99, 1], 2, 2).every((v) => v === -1)).toBe(true);
  });
  it("measures lit area from each cell's own size, smaller toward the pole", () => {
    const south = new Int8Array(4).fill(-1);
    south[2] = 1; // a cell in the southern row
    const north = new Int8Array(4).fill(-1);
    north[0] = 1; // the same size cell in the northern row
    const box: [number, number, number, number] = [-100, 30, -98, 50];
    const a = areaSqMi(south, 2, 2, box);
    const b = areaSqMi(north, 2, 2, box);
    expect(a).toBeGreaterThan(b);
    expect(areaSqMi(new Int8Array(4).fill(-1), 2, 2, box)).toBe(0);
  });
  it("rates a night by its largest lit area", () => {
    expect(activityOf(500).word).toBe("QUIET");
    expect(activityOf(10_000).word).toBe("ACTIVE");
    expect(activityOf(60_000).word).toBe("BUSY");
    expect(activityOf(250_000).tone).toBe("electric");
  });
});
