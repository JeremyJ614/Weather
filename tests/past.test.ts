import { describe, expect, it } from "vitest";
import { FIRST_YEAR, LAST, PEAKS, YEARS } from "@/lib/radar/days";
import { mosaicUrl } from "@/lib/radar/glide";
import {
  DAY,
  HOUR,
  binsOf,
  dayOf,
  fromKey,
  keyOf,
  momentsOf,
  pastLink,
  pastMap,
  peakOf,
  placeCase,
  readLink,
  readReports,
  readWarnings,
} from "@/lib/radar/past";
import { PRODUCTS } from "@/lib/radar/products";

const day = fromKey("2011-04-27");
const lsr = (valid: string, typetext: string, more: object = {}) => ({
  properties: {
    valid,
    typetext,
    lat: "33.2",
    lon: "-87.5",
    city: "2 NNE FORT OGLETHORPE",
    st: "GA",
    magf: null,
    remark: "x",
    ...more,
  },
});

describe("the time machine's days", () => {
  it("runs a storm day noon to noon UTC", () => {
    expect(keyOf(dayOf(Date.parse("2011-04-28T03:00:00Z")))).toBe("2011-04-27");
    expect(keyOf(dayOf(Date.parse("2011-04-28T12:00:00Z")))).toBe("2011-04-28");
    expect(dayOf(day)).toBe(day);
  });
  it("lists a scan every five minutes and stops at now", () => {
    expect(momentsOf(day, day + 30 * DAY)).toHaveLength(289);
    expect(momentsOf(day, day + 2 * HOUR).at(-1)).toBe(day + 115 * 60_000);
  });
  it("counts every storm day since 2011, and its famous storms agree", () => {
    expect(YEARS[0]).toHaveLength(365 * 2);
    expect(YEARS[2012 - FIRST_YEAR]).toHaveLength(366 * 2);
    for (const p of PEAKS) {
      const key = keyOf(dayOf(p.t));
      expect(key <= LAST).toBe(true);
      const y = +key.slice(0, 4);
      const i =
        Math.round(
          (Date.parse(`${key}T00:00:00Z`) - Date.UTC(y, 0, 1)) / 864e5,
        ) * 2;
      expect(parseInt(YEARS[y - FIRST_YEAR].slice(i, i + 2), 36)).toBe(
        p.tornado,
      );
    }
  });
  it("uses the older mosaic for the year the newer one is missing", () => {
    const at = (s: string) => mosaicUrl(Date.parse(s), 5, 8, 12);
    expect(at("2012-03-02T20:12:00Z")).toContain("N0R-201203022010/");
    expect(at("2013-05-20T20:15:00Z")).toContain("N0Q-201305202015/");
  });
});

describe("the time machine's maps", () => {
  const p = (id: string) => PRODUCTS.find((x) => x.id === id)!;
  it("replays NOAA's files once they exist and says so before that", () => {
    const now = fromKey("2025-05-16");
    expect(pastMap(p("mrmsmesh"), now).noaa?.dir).toBe("MESH_00.50");
    expect(pastMap(p("mrmsmesh"), day)).toMatchObject({ kind: "mosaic" });
    expect(pastMap(p("mrmsmesh"), day).note).toContain("October 14, 2020");
    expect(pastMap(p("band13"), now).note).toContain("Infrared");
    expect(pastMap(p("n0q"), day).note).toBe("");
  });
  it("gives every map as many colors as levels", () => {
    for (const id of ["mrmsrate", "nexrcomp", "mrmsrot", "nexr1hpcp"]) {
      const m = pastMap(p(id), fromKey("2025-05-16")).noaa!;
      expect(m.ticks.every((t) => m.levels.includes(t))).toBe(true);
    }
  });
});

describe("the day's reports and warnings", () => {
  const feed = {
    features: [
      lsr("2011-04-27T22:10:00Z", "TORNADO"),
      lsr("2011-04-27T22:20:00Z", "TORNADO", { lat: "33.6", lon: "-86.9" }),
      lsr("2011-04-27T22:25:00Z", "TORNADO", { lat: "33.5", lon: "-87.1" }),
      lsr("2011-04-27T14:00:00Z", "HAIL", { magf: 1.75 }),
      lsr("2011-04-27T15:00:00Z", "TSTM WND GST", { magf: 70 }),
      lsr("2011-04-27T15:00:00Z", "NON-TSTM WND GST", { magf: 50 }),
      lsr("2011-04-29T15:00:00Z", "TORNADO"),
      lsr("2011-04-27T15:00:00Z", "SNOW"),
    ],
  };
  it("keeps the storm reports of that day, in order", () => {
    const r = readReports(feed, day);
    expect(r.map((x) => x.kind)).toEqual([
      "hail",
      "wind",
      "tornado",
      "tornado",
      "tornado",
    ]);
    expect(r[0].size).toBe("1.75 in hail");
    expect(r[1].size).toBe("70 mph");
    expect(r[2].city).toBe("2 NNE Fort Oglethorpe");
    expect(placeCase("ST. LOUIS")).toBe("St. Louis");
    const b = binsOf(r, day);
    expect(b.tornado[61]).toBe(1);
    expect(b.tornado[62]).toBe(2);
    const p = peakOf(r)!;
    expect(p.n).toBe(3);
    expect(p.lat).toBe(33.5);
  });
  it("keeps the shapes that stood that day", () => {
    const box = (from: string, to: string, more: object = {}) => ({
      properties: {
        phenomena: "TO",
        significance: "W",
        wfo: "BMX",
        eventid: 1,
        polygon_begin: from,
        polygon_end: to,
        ...more,
      },
      geometry: {
        type: "MultiPolygon",
        coordinates: [
          [
            [
              [0, 0],
              [1, 0],
              [1, 1],
            ],
          ],
        ],
      },
    });
    const w = readWarnings(
      {
        features: [
          box("2011-04-27T22:00:00Z", "2011-04-27T22:45:00Z", {
            is_emergency: true,
          }),
          box("2011-03-09T01:58:00Z", "2011-03-09T02:26:00Z"),
          box("2011-04-27T22:00:00Z", "2011-04-27T22:45:00Z", {
            significance: "A",
          }),
        ],
      },
      day,
    );
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ event: "Tornado Warning", rank: 2 });
    expect(w[0].rings[0]).toHaveLength(3);
  });
});

describe("a link to a moment", () => {
  it("comes back as it went out", () => {
    const t = Date.parse("2011-04-27T22:10:00Z");
    const link = pastLink({ t, map: "n0q", at: [33.25, -87.45, 6.6] });
    expect(readLink(link.slice(link.indexOf("?")), t + DAY)).toEqual({
      t,
      map: "n0q",
      at: [33.25, -87.45, 6.6],
    });
  });
  it("turns away what isn't one", () => {
    expect(readLink("?when=soon", Date.now())).toBeNull();
    expect(readLink("?when=1999-05-03T23:00Z", Date.now())).toBeNull();
    expect(
      readLink("?when=2013-05-20T20:15Z&at=900,1,2", Date.now())?.at,
    ).toBeNull();
  });
});
