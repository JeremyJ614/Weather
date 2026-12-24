import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  chooseEffects,
  EFFECTS_KEY,
  effectsBootScript,
  HOLDS,
  readEffects,
  readMeasured,
  saveMeasured,
} from "@/lib/device/effects";
import { tierFromHints } from "@/lib/device/tier";

const NOW = Date.UTC(2026, 11, 24);
const boot = () => new Function(effectsBootScript)();
const tier = () => document.documentElement.dataset.tier;

describe("how much a device draws", () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.tier;
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.useFakeTimers({ now: NOW });
  });

  it("remembers a measurement, a slow one for less time", () => {
    saveMeasured("high", NOW, 118);
    expect(readMeasured(NOW + HOLDS.high - 1)).toMatchObject({
      t: "high",
      fps: 118,
    });
    expect(readMeasured(NOW + HOLDS.high + 1)).toBeNull();
    expect(HOLDS.low).toBeLessThan(HOLDS.mid);
  });

  it("starts the page with the member's choice, then the measurement", () => {
    saveMeasured("mid", NOW);
    boot();
    expect(tier()).toBe("mid");
    chooseEffects("low", NOW);
    delete document.documentElement.dataset.tier;
    boot();
    expect(tier()).toBe("low");
    chooseEffects("auto", NOW);
    expect(tier()).toBe("mid");
    expect(readEffects()).toBe("auto");
  });

  it("follows the same rules as tierFromHints when nothing is saved", () => {
    for (const [memoryGb, cores] of [
      [8, 8],
      [4, 8],
      [8, 4],
      [2, 8],
      [undefined, 8],
      [undefined, undefined],
    ]) {
      vi.stubGlobal("navigator", {
        deviceMemory: memoryGb,
        hardwareConcurrency: cores,
      });
      boot();
      expect(tier()).toBe(tierFromHints({ memoryGb, cores }));
    }
  });

  it("ignores anything else that was saved", () => {
    localStorage.setItem(EFFECTS_KEY, "purple");
    expect(readEffects()).toBe("auto");
    localStorage.setItem("sswx-tier", "{oops");
    expect(readMeasured(NOW)).toBeNull();
    boot();
    expect(["high", "mid", "low"]).toContain(tier());
  });
});
