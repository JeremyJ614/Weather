import { describe, expect, it } from "vitest";
import { combine, far, lead, pod, span, summarize } from "@/lib/cow/core";

const ev = (wfo: string, verify: boolean) => ({
  properties: { wfo, verify, lat0: 35, lon0: -97 },
});
const rp = (wfo: string, warned: boolean, leadtime: number) => ({
  properties: {
    wfo,
    warned,
    leadtime,
    county: "Cleveland",
    state: "OK",
    city: "Moore",
    valid: "2024-05-06T23:00Z",
    lat0: 35.3,
    lon0: -97.5,
  },
});

describe("warning scorecard", () => {
  it("sums POD, FAR and lead by office and county", () => {
    const y = summarize(
      2024,
      [ev("OUN", true), ev("OUN", false), ev("TSA", true)],
      [rp("OUN", true, 20), rp("OUN", false, 0), rp("OUN", true, 40)],
    );
    const o = y.offices.OUN;
    expect(pod(o)).toBeCloseTo(2 / 3);
    expect(far(o)).toBeCloseTo(0.5);
    expect(lead(o)).toBe(30);
    expect(y.counties["Cleveland|OK"].n).toBe(3);
    expect(y.saves).toHaveLength(1);
    expect(y.saves[0].lead).toBe(40);
    const sc = combine([y, { ...y, year: 2023 }]);
    expect(sc.first).toBe(2023);
    expect(span(sc.offices.OUN.years, 2023, 2024)[2]).toBe(6);
    expect(sc.counties["Cleveland|OK"][0]).toBe(6);
  });
});
