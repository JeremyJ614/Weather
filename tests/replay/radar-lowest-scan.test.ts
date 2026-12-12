import { describe, expect, it } from "vitest";
import type { Gates, Radial } from "@/features/replay/radar/level2/format";
import { LowestScan } from "@/features/replay/radar/level2/sweep";

const gates = (n = 40): Gates => ({
  data: new Uint8Array(n).fill(120),
  first: 2000,
  spacing: 250,
  scale: 2,
  offset: 66,
});

/** One ray of a cut. */
const ray = (
  elev: number,
  angle: number,
  az: number,
  moments: Radial["moments"],
): Radial => ({
  time: 1_700_000_000_000 + az,
  az,
  elev,
  angle,
  status: 1,
  width: 0.5,
  moments,
});

/** A full turn of rays at one angle. */
const cut = (
  elev: number,
  angle: number,
  moments: () => Radial["moments"],
  from = 0,
) =>
  Array.from({ length: 720 }, (_, i) =>
    ray(elev, angle, (from + i * 0.5) % 360, moments()),
  );

describe("the lowest scan of a volume", () => {
  it("is found even when the antenna is still climbing for the first rays (bug 287)", () => {
    // KBIS, 21 June 2025: the first rays read 0.29, 0.58, 0.65 degrees and then the antenna
    // settled at 0.44. Taking the first ray as "the lowest" ended the scan after seven rays.
    const ramp = [0.29, 0.58, 0.65, 0.5, 0.46, 0.45, 0.44].map((a, i) =>
      ray(1, a, i * 0.5, { REF: gates(), RHO: gates() }),
    );
    const scan = new LowestScan();
    const feed = [
      ...ramp,
      ...cut(1, 0.44, () => ({ REF: gates(), RHO: gates() }), 3.5),
      ...cut(2, 0.44, () => ({ REF: gates(), VEL: gates() })),
      ...cut(3, 0.88, () => ({ REF: gates(), RHO: gates() })),
    ];
    for (const r of feed) scan.add(r);
    expect(scan.done).toBe(true);
    const sweeps = scan.sweeps();
    expect(Object.keys(sweeps).sort()).toEqual(["REF", "RHO", "VEL"]);
    expect(sweeps.REF!.angle).toBeCloseTo(0.44, 1);
    expect(sweeps.VEL!.elev).toBe(2);
  });

  it("a volume with a settled first ray reads the same as before", () => {
    const scan = new LowestScan();
    for (const r of [
      ...cut(1, 0.5, () => ({ REF: gates() })),
      ...cut(2, 0.5, () => ({ VEL: gates() })),
      ...cut(3, 1.45, () => ({ REF: gates() })),
    ])
      scan.add(r);
    expect(scan.done).toBe(true);
    expect(Object.keys(scan.sweeps()).sort()).toEqual(["REF", "VEL"]);
  });

  it("a file that ends inside the first rays still yields what it has", () => {
    const scan = new LowestScan();
    for (const r of cut(1, 0.5, () => ({ REF: gates() })).slice(0, 5))
      scan.add(r);
    expect(scan.done).toBe(false);
    expect(scan.radials).toBe(5);
    // Too few rays to draw: no sweep, rather than a crash.
    expect(scan.sweeps()).toEqual({});
  });

  it("a stray ray from the last volume's top angle does not set the lowest angle", () => {
    const scan = new LowestScan();
    scan.add(ray(1, 19.5, 0, { REF: gates() }));
    for (const r of [
      ...cut(1, 0.5, () => ({ REF: gates() })),
      ...cut(2, 0.5, () => ({ VEL: gates() })),
      ...cut(3, 1.45, () => ({ REF: gates() })),
    ])
      scan.add(r);
    expect(scan.done).toBe(true);
    expect(scan.sweeps().REF?.angle).toBeCloseTo(0.5, 1);
  });
});
