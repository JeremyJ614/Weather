import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  broken,
  severity,
  toGauge,
  toInfo,
  type Flow,
  type Gauge,
  type GaugeInfo,
} from "@/lib/rivers/data";
import {
  byRiver,
  byState,
  change,
  heading,
  ladder,
  levelAt,
  nth,
  place,
  trendOf,
  verdict,
  waterline,
} from "@/lib/rivers/read";

const g = (level: Gauge["level"], stage: number): Gauge => ({
  id: "X",
  name: "X",
  river: "",
  state: "",
  level,
  stage,
  units: "ft",
  action: 7,
  flood: 9,
  moderate: 12,
  major: 14,
  observed: null,
  lat: 0,
  lon: 0,
});

describe("river gauges", () => {
  it("ranks by category, then by how far into it", () => {
    expect(severity(g("major", 15))).toBeGreaterThan(
      severity(g("moderate", 13.9)),
    );
    expect(severity(g("minor", 11))).toBeGreaterThan(severity(g("minor", 9.2)));
    expect(severity(g("normal", 5))).toBe(0);
  });

  it("drops thresholds a lake gauge reports on the wrong datum", () => {
    const a = {
      gaugelid: "dvln8",
      status: "major",
      observed: 50.07,
      flood: 0.1,
      moderate: 0.2,
      major: 0.3,
      latitude: 48,
      longitude: -99,
    };
    expect(toGauge(a).flood).toBeNull();
    expect(toGauge({ ...a, observed: 1.2 }).flood).toBe(0.1);
  });
});

const info = (...records: number[]): GaugeInfo => ({
  county: null,
  impacts: [
    { stage: 9, text: "Yards" },
    { stage: 11, text: "Road" },
    { stage: 14, text: "Homes" },
  ],
  records: records.map((stage) => ({ stage, date: "1973-04-05" })),
  kept: records.length,
});

describe("broken river sensors and placeholder levels (bug 468)", () => {
  // Cedar Island, NC: stuck at 20.7 ft against an all-time record of 4.2 ft.
  const stuck: Gauge = {
    ...g("major", 20.69),
    action: 1.5,
    flood: 2,
    moderate: 3,
    major: 4,
  };
  it("leaves out a reading no flood on record comes near", async () => {
    expect(await broken(stuck, async () => info(4.17, 3.9))).toBe(true);
  });
  it("keeps real floods, records included, and anything it can't look up", async () => {
    const ask = vi.fn(async () => info(17, 16));
    expect(await broken(g("major", 15), ask)).toBe(false);
    expect(ask).not.toHaveBeenCalled(); // ordinary major flooding costs no lookup
    expect(await broken(g("major", 22), async () => info(17))).toBe(false);
    expect(
      await broken(stuck, async () => {
        throw new Error("down");
      }),
    ).toBe(false);
  });
  it("doesn't call a lake major on placeholder thresholds", () => {
    const lake = toGauge({
      gaugelid: "dcbn8",
      status: "major",
      observed: 48.6,
      flood: 0.1,
      major: 0.3,
      latitude: 48,
      longitude: -99,
    });
    expect(lake.level).toBe("normal");
    expect(lake.major).toBeNull();
  });
  it("reads names as people write them", () => {
    const x = toGauge({
      gaugelid: "x",
      location: "O&#039;leno State Park (in MLLW)",
      waterbody: "Santa Fe River",
      latitude: 1,
      longitude: 2,
    });
    expect(x.name).toBe("O'leno State Park");
    expect(x.tide).toBe(true);
  });
});

describe("reading the rivers", () => {
  const at = (river: string, lat: number, x: Partial<Flow> = {}): Flow => ({
    ...g("minor", 10),
    river,
    state: "FL",
    lat,
    lon: -81,
    ...x,
  });
  it("counts one long river once, and same-named rivers apart", () => {
    const rivers = byRiver([
      at("St. Johns River", 28.8, { level: "major" }),
      at("St. Johns River", 29.9),
      at("St Johns River", 30.4, { state: "GA" }),
      at("St. Johns River", 46),
    ]);
    expect(rivers.map((r) => r.gauges.length)).toEqual([3, 1]);
    expect(rivers[0].states).toEqual(["FL", "GA"]);
  });
  it("puts the state with the worst flooding first", () => {
    const list = [
      at("A", 1, { state: "GA" }),
      at("B", 2, { state: "GA" }),
      at("C", 3, { state: "AK", level: "moderate" }),
      at("D", 4, { state: "TX", level: "normal" }),
    ];
    expect(byState(list).map((x) => [x.state, x.flooding])).toEqual([
      ["AK", 1],
      ["GA", 2],
    ]);
  });
  it("draws each level at its own mark and never past the picture", () => {
    const x = g("minor", 10);
    expect(waterline(x, 9)).toBeCloseTo(0.48);
    expect(waterline(x, 14)).toBeCloseTo(0.79);
    expect(waterline(x, 11)).toBeGreaterThan(waterline(x, 10));
    expect(waterline(x, 500)).toBe(1);
    expect(waterline(x, -50)).toBeCloseTo(0.1);
    const none = { action: null, flood: null, moderate: null, major: null };
    expect(waterline(none, 3)).toBeCloseTo(0.22);
    expect(levelAt(none, 3)).toBeNull();
    expect(levelAt(x, 12.5)).toBe("moderate");
  });
  it("measures a change only over the hours it covers", () => {
    const t = (h: number) => new Date(Date.UTC(2026, 11, 22, h)).toISOString();
    const obs = [0, 6, 12].map((h) => ({ t: t(h), v: 10 + h / 10 }));
    expect(change(obs, 6)).toBeCloseTo(0.6);
    expect(change(obs, 24)).toBeNull();
    expect(change([], 6)).toBeNull();
    expect(trendOf(0.6)).toBe("rising");
    expect(trendOf(-0.02)).toBe("steady");
    expect(trendOf(null)).toBeNull();
  });
  it("says what this height floods, what is next, and where it would rank", () => {
    const i = info(18, 16, 15, 12, 11, 10);
    expect(ladder(i, 11.4).reached.map((x) => x.text)).toEqual([
      "Road",
      "Yards",
    ]);
    expect(ladder(i, 11.4).next?.text).toBe("Homes");
    expect(ladder(null, 5)).toEqual({ reached: [], next: null });
    expect(place(i, 15.5)).toBe(3);
    expect(place(info(18), 20)).toBeNull(); // too short a record to rank in
    expect([1, 2, 3, 11, 22].map(nth)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "11th",
      "22nd",
    ]);
  });
  it("drops the service's no-data crests and sorts the rest", () => {
    const r = toInfo({
      flood: {
        impacts: [{ stage: -9999, statement: "" }],
        crests: {
          historic: [
            { stage: 4, occurredTime: "1980-01-02T00:00:00Z" },
            { stage: -9999, occurredTime: "1970-01-01T00:00:00Z" },
            { stage: 9, occurredTime: "1973-04-05T00:00:00Z" },
          ],
        },
      },
    });
    expect(r.records.map((x) => x.stage)).toEqual([9, 4]);
    expect(r.impacts).toEqual([]);
  });
  it("sums the country up, floods to come included", () => {
    const list = [
      at("Peace River", 27, { level: "major", stage: 15, name: "Arcadia" }),
      at("Tar River", 35, {
        level: "normal",
        stage: 5,
        crest: { stage: 12, at: null, level: "moderate" },
      }),
    ];
    const v = verdict(list, () => "Florida");
    expect(v.head).toBe("Major flooding at 1 gauge");
    expect(v.body).toContain(
      "The worst is the Peace River at Arcadia, Florida, 6 ft over flood stage.",
    );
    expect(v.ahead).toMatch(/^1 more place is forecast to flood/);
    expect(heading(list[1])).toBe("rising");
    expect(verdict([], () => "").head).toBe("No river is flooding right now");
  });
});
