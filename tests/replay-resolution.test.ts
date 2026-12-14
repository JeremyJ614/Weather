import { describe, expect, it } from "vitest";
import {
  ResolutionGovernor,
  ceilingFor,
  changingDensity,
  setDensity,
} from "@/features/replay/map/resolution";

const run = (
  g: ResolutionGovernor,
  from: number,
  frames: number,
  dt: number,
) => {
  const out: number[] = [];
  let t = from;
  for (let i = 0; i < frames; i += 1) {
    t += dt;
    const v = g.frame(t);
    if (v !== null) out.push(v);
  }
  return { t, out };
};

describe("replay drawing density", () => {
  it("caps dense phone screens and leaves ordinary desktops alone", () => {
    expect(ceilingFor(3, "high")).toBe(2);
    expect(ceilingFor(2.75, "low")).toBe(1.5);
    expect(ceilingFor(1, "high")).toBe(1);
    expect(ceilingFor(2, "mid")).toBe(2);
  });

  it("steps down while frames run slow, never below 1x", () => {
    const g = new ResolutionGovernor(3, "high");
    const { out } = run(g, 0, 600, 50);
    expect(out[0]).toBe(1.75);
    expect(g.ratio).toBe(1);
    expect(Math.min(...out)).toBe(1);
  });

  it("stays put on a fast device", () => {
    const g = new ResolutionGovernor(2, "high");
    expect(run(g, 0, 600, 16.7).out).toEqual([]);
    expect(g.ratio).toBe(2);
  });

  it("goes sharp when settled and straight back to the moving density on resume", () => {
    const g = new ResolutionGovernor(3, "high");
    let { t } = run(g, 0, 30, 50);
    expect(g.ratio).toBe(1.75);
    expect(g.settle()).toBe(2);
    expect(g.settle()).toBeNull();
    t += 2000;
    expect(g.frame(t)).toBeNull(); // the first tick after a pause only marks the time
    expect(g.frame(t + 16)).toBe(1.75);
  });

  it("does not retry a density that was too slow for a while", () => {
    const g = new ResolutionGovernor(2, "high");
    let { t } = run(g, 0, 30, 40);
    expect(g.ratio).toBe(1.75);
    // Fast at the lower density, but 2x just failed: no flip-flop.
    ({ t } = run(g, t, 300, 16));
    expect(g.ratio).toBe(1.75);
    // Twenty seconds on, it tries again.
    ({ t } = run(g, t, 1400, 16));
    expect(g.ratio).toBe(2);
  });

  it("treats two calls in one frame as one", () => {
    const g = new ResolutionGovernor(3, "high");
    let t = 0;
    for (let i = 0; i < 200; i += 1) {
      t += 16;
      g.frame(t);
      g.frame(t + 0.5);
    }
    expect(g.ratio).toBe(2);
  });

  it("marks a density change so move listeners can ignore it", () => {
    const seen: boolean[] = [];
    let r = 2;
    const map = {
      getPixelRatio: () => r,
      setPixelRatio(v: number) {
        seen.push(changingDensity(map));
        r = v;
      },
    };
    setDensity(map, 1.5);
    setDensity(map, 1.5);
    expect(seen).toEqual([true]);
    expect(changingDensity(map)).toBe(false);
  });
});

describe("slow device report", () => {
  it("tells once when the lowest density is still under 25 fps", () => {
    const told: number[] = [];
    const g = new ResolutionGovernor(2, "high", (fps) => told.push(fps));
    run(g, 0, 400, 60);
    expect(g.ratio).toBe(1);
    expect(told).toEqual([17]);
  });
});
