import { describe, expect, it } from "vitest";
import { evidenceAt, evidenceNote, withEvidence } from "@/lib/chase/evidence";

const counts = {
  tor: 0,
  funnel: 0,
  hail: 0,
  bigHail: 0,
  wind: 0,
  hiWind: 0,
  severe: 0,
  weight: 0,
  maxHail: 0,
  maxWind: 0,
};
const box = (lat: number, lon: number): [number, number][] => [
  [lon - 0.2, lat - 0.2],
  [lon + 0.2, lat - 0.2],
  [lon + 0.2, lat + 0.2],
  [lon - 0.2, lat + 0.2],
];

const here = () => ({ lat: 36, lon: -98 });

describe("evidence beyond reports (A14)", () => {
  const ev = evidenceAt(here, {
    warnings: [
      { ph: "TO", ring: box(36.2, -98.1) },
      { ph: "SV", ring: box(39, -90) },
    ],
    cells: [
      {
        id: "A1",
        radar: "TLX",
        lat: 36.1,
        lon: -98,
        tvs: true,
        meso: 8,
        hail: 1.75,
      },
      {
        id: "A1",
        radar: "TLX",
        lat: 36.15,
        lon: -97.9,
        tvs: true,
        meso: 9,
        hail: 2,
      },
      {
        id: "B2",
        radar: "VNX",
        lat: 40,
        lon: -90,
        tvs: true,
        meso: 9,
        hail: 3,
      },
    ],
    tracks: [[{ lat: 36.3, lon: -98.2, ef: "EF2" }]],
  });

  it("counts only what was within 50 miles, each storm once", () => {
    expect(ev).toMatchObject({
      torWarn: 1,
      svrWarn: 0,
      tvs: 1,
      meso: 1,
      radarHail: 2,
    });
    expect(ev.surveyed).toBe(1);
    expect(ev.topEf).toBe("EF2");
    expect(ev.sources).toEqual(["warnings", "radar", "surveys"]);
  });

  it("turns a surveyed tornado and a warned rotating storm into a verified day", () => {
    const c = withEvidence(counts, ev);
    expect(c.tor).toBe(1);
    expect(c.severe).toBeGreaterThanOrEqual(2);
    expect(evidenceNote(ev, 0)).toContain("1 surveyed tornado (up to EF2)");
  });

  it("never lowers counts and adds nothing without evidence", () => {
    const busy = { ...counts, tor: 3, severe: 9 };
    expect(withEvidence(busy, ev)).toMatchObject({ tor: 3, severe: 9 });
    expect(withEvidence(counts, null)).toBe(counts);
    const missing = evidenceAt(here, {
      warnings: null,
      cells: null,
      tracks: null,
    });
    expect(missing.sources).toEqual([]);
    expect(evidenceNote(missing, 0)).toBeNull();
  });
});
