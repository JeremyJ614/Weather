import { describe, expect, it } from "vitest";
import { hodoTour, skewTour, stormMode } from "@/lib/soundings/explain";
import { soundBeats, soundClip } from "@/lib/tv/beats";
import type { Analysis } from "@/lib/soundings/thermo";

const parcel = (
  cape: number,
  cin: number,
  lclM = 900,
  lfcM: number | null = 1500,
) => ({
  cape,
  cin,
  cape3: 0,
  lclM,
  lfcM,
  elM: 11000,
  li: -5,
  p0: 1000,
  path: [],
});
const day = (o: {
  cape: number;
  cin?: number;
  s6: number;
  srh?: number;
  pw?: number;
  frz?: number | null;
  lcl?: number;
}) =>
  ({
    sb: parcel(o.cape, o.cin ?? 0, o.lcl),
    ml: parcel(o.cape, o.cin ?? 0, o.lcl),
    mu: { ...parcel(o.cape, o.cin ?? 0, o.lcl), fromM: 0 },
    shear6: o.s6,
    srh1: o.srh ?? 0,
    pwatIn: o.pw ?? 1,
    frzFt: o.frz === undefined ? 12000 : o.frz,
    rm: { u: 20, v: 10 },
    levels: [[1000, 0, 25, 20]],
  }) as unknown as Analysis;

describe("sounding explainer tour", () => {
  it("a weak day: storms unlikely, little fuel", () => {
    const a = day({ cape: 50, s6: 15 });
    expect(stormMode(a).name).toBe("Storms unlikely");
    expect(skewTour(a)[0].text).toMatch(/^Little instability/);
  });

  it("a supercell day: strong shear and fuel, spin near the ground", () => {
    const a = day({
      cape: 3000,
      cin: -30,
      s6: 50,
      srh: 220,
      pw: 1.8,
      lcl: 700,
      frz: 10000,
    });
    const m = stormMode(a);
    expect(m.name).toBe("Supercells");
    expect(m.why).toHaveLength(3);
    expect(m.why.join(" ")).toMatch(/50 kt/);
    const t = skewTour(a);
    expect(t.map((x) => x.key)).toEqual(["cape", "cin", "base", "frz", "pw"]);
    expect(t[0].text).toMatch(/^Extreme/);
    expect(t[1].text).toMatch(/weaker cap/);
    expect(t[2].text).toMatch(/low bases/);
    expect(t[3].text).toMatch(/hail can survive/);
    expect(t[4].text).toMatch(/flooding/);
    const h = hodoTour(a);
    expect(h.shear).toMatch(/rotating for hours/);
    expect(h.spin).toMatch(/tornado ingredient/);
    expect(h.motion).toMatch(/^Storms would move toward the/);
  });

  it("a cold season day: freezing air near the ground, lines of storms", () => {
    const a = day({ cape: 300, s6: 25, frz: 800, pw: 0.5 });
    expect(stormMode(a).name).toBe("Lines and clusters");
    const t = skewTour(a);
    expect(t[3].text).toMatch(/snow or ice/);
    expect(t[4].text).toMatch(/^Dry air/);
  });

  it("runs about half a minute at normal speed", () => {
    const n = soundClip("normal");
    expect(n).toBeGreaterThanOrEqual(28);
    expect(n).toBeLessThanOrEqual(36);
    expect(soundBeats("normal").stops).toHaveLength(5);
  });
});
