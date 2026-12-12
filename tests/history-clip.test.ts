import { describe, expect, it } from "vitest";
import {
  clipOf,
  dateName,
  MAX_REPORTS,
  MAX_TRACKS,
  plain,
  thin,
} from "@/lib/history/clip";
import type { OtdData, OtdFeature } from "@/lib/history/onthisday";

const feature = (o: Partial<OtdFeature> = {}): OtdFeature => ({
  kind: "tornado",
  year: 1974,
  label: "Tornadoes across AL, MS",
  facts: ["12 tornadoes", "Most deadly EF4"],
  stats: [
    { k: "Tornadoes", v: "12" },
    { k: "Deaths", v: "30" },
  ],
  tracks: [
    { a: [-90.123, 33.456], b: [-89.5, 33.9], mag: 4 },
    { a: [-95.5, 35.1], b: null, mag: 1 },
    { a: [-92.2, 34.4], b: [-91.9, 34.6], mag: 2 },
  ],
  reports: [
    { k: "torn", p: [-90, 33] },
    { k: "wind", p: [-91, 34] },
    { k: "hail", p: [-92, 35] },
  ],
  storm: null,
  query: [],
  accept: [],
  places: [],
  score: 10,
  ...o,
});
const data = (f: OtdFeature | null): OtdData => ({
  md: "04-03",
  through: 2024,
  tornadoes: {
    total: 40,
    years: 20,
    deaths: 100,
    byMag: {},
    perYear: [
      { year: 1950, n: 1, top: 2 },
      { year: 1974, n: 12, top: 4 },
    ],
    top: [],
    paths: [],
  },
  landfalls: [
    {
      id: "AL011999",
      year: 1999,
      name: "X",
      basin: "Atlantic",
      strength: "Tropical storm",
      mph: 50,
      near: "",
      lat: 0,
      lon: 0,
    },
  ],
  feature: f,
});

describe("On This Day clip payload", () => {
  it("names the date", () => {
    expect(dateName("12-12")).toBe("December 12");
    expect(dateName("01-05")).toBe("January 5");
  });
  it("keeps dashes out of the words", () => {
    expect(plain("A storm — and more – then 5 - 6 dead")).toBe(
      "A storm, and more, then 5, 6 dead",
    );
  });
  it("has nothing without a featured event", () => {
    expect(clipOf({ md: "04-03", data: data(null), story: null })).toBeNull();
  });
  it("orders tracks west to east, rounds them and drops wind and hail reports on a tornado day", () => {
    const c = clipOf({ md: "04-03", data: data(feature()), story: null })!;
    expect(c.tracks.map((t) => t.a[0])).toEqual([-95.5, -92.2, -90.12]);
    expect(c.tracks[2].a).toEqual([-90.12, 33.46]);
    expect(c.reports.map((r) => r.k)).toEqual(["torn"]);
    expect(c.title).toBe("Tornadoes across AL, MS");
    expect(c.line).toBe("12 tornadoes");
    expect(c.series.bars).toHaveLength(2);
  });
  it("uses the written story's title and headline when there is one", () => {
    const story = {
      title: "The Big One",
      headline: "A line of storms.",
      story: [],
      photos: [],
      source: null,
    };
    const c = clipOf({ md: "04-03", data: data(feature()), story })!;
    expect(c.title).toBe("The Big One");
    expect(c.line).toBe("A line of storms.");
  });
  it("counts landfalls by year for a hurricane and uses a plain ruler for wind", () => {
    const h = clipOf({
      md: "09-10",
      data: data(
        feature({
          kind: "hurricane",
          storm: { name: "X", pts: [[-80.123, 25.456, 99.6]], land: [-80, 25] },
        }),
      ),
      story: null,
    })!;
    expect(h.series.bars).toEqual([{ year: 1999, n: 1 }]);
    expect(h.storm!.pts[0]).toEqual([-80.12, 25.46, 100]);
    const w = clipOf({
      md: "06-01",
      data: data(feature({ kind: "wind" })),
      story: null,
    })!;
    expect(w.series.bars).toBeNull();
    expect(w.reports.map((r) => r.k)).toEqual(["torn", "wind"]);
  });
  it("keeps the payload small", () => {
    const many = Array.from({ length: 900 }, (_, i) => ({
      a: [-100 + i * 0.01, 35] as [number, number],
      b: null,
      mag: i % 6,
    }));
    const c = clipOf({
      md: "04-03",
      data: data(feature({ tracks: many })),
      story: null,
    })!;
    expect(c.tracks).toHaveLength(MAX_TRACKS);
    expect(c.tracks.filter((t) => t.mag === 5).length).toBe(150);
    expect(
      thin(
        Array.from({ length: 1000 }, (_, i) => i),
        MAX_REPORTS,
      ),
    ).toHaveLength(MAX_REPORTS);
    expect(thin([1, 2, 3], 5)).toEqual([1, 2, 3]);
  });
});
