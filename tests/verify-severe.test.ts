import { describe, expect, it } from "vitest";
import {
  catAt,
  completeDays,
  dayWeight,
  maxPct,
  parseReports,
  pctAt,
  scoreSevere,
  topCat,
  type OutlookFeat,
  type Placed,
} from "@/lib/verify/severe";

const CSV = `Time,F_Scale,Location,County,State,Lat,Lon,Comments
2138,UNK,2 NW Grover,Cleveland,NC,35.18,-81.48,An EF-2 tornado touched down, tracked southeast. (GSP)
0105,UNK,5 S Town,Some,TX,32.1,-97.2,EF1 damage after midnight (FWD)
Time,Speed,Location,County,State,Lat,Lon,Comments
2143,UNK,Grover,Cleveland,NC,35.17,-81.45,Trees down. (GSP)
1530,72,Dallas,Dallas,TX,32.8,-96.8,Measured gust (FWD)
Time,Size,Location,County,State,Lat,Lon,Comments
2150,125,3 NW Kings Mountain Sta,Cherokee,SC,35.16,-81.41,(GSP)
bad row
`;

const square = (x0: number, y0: number, x1: number, y1: number) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
  [x0, y0],
];
const feat = (label: string, coords: number[][][]): OutlookFeat => ({
  properties: { LABEL: label },
  geometry: { type: "Polygon", coordinates: coords },
});

describe("parseReports", () => {
  const rs = parseReports(CSV, "2026-12-10");
  it("reads all three tables and skips bad rows", () => {
    expect(rs.map((r) => r.k).sort()).toEqual([
      "hail",
      "tornado",
      "tornado",
      "wind",
      "wind",
    ]);
  });
  it("puts times before 12Z on the next calendar day and sorts by time", () => {
    const after = rs.find((r) => r.place === "5 S Town")!;
    expect(new Date(after.t).toISOString()).toBe("2026-12-11T01:05:00.000Z");
    expect(rs[0].t).toBeLessThan(rs[rs.length - 1].t);
    expect(rs[0].place).toBe("Dallas");
  });
  it("reads magnitudes: EF from the text, mph, inches", () => {
    expect(rs.find((r) => r.place === "2 NW Grover")!.mag).toBe(2);
    expect(rs.find((r) => r.place === "Dallas")!.mag).toBe(72);
    expect(rs.find((r) => r.place === "Grover")!.mag).toBeNull();
    expect(rs.find((r) => r.k === "hail")!.mag).toBe(1.25);
  });
  it("keeps commas in the comment out of the columns", () => {
    expect(rs.find((r) => r.place === "2 NW Grover")!.lat).toBe(35.18);
  });
});

describe("outlook lookups", () => {
  const feats = [
    feat("MRGL", [square(-100, 30, -80, 40)]),
    feat("SLGT", [square(-95, 33, -85, 38), square(-93, 34, -90, 36)]),
    feat("TSTM", [square(-110, 20, -70, 50)]),
  ];
  it("takes the highest category over a point, holes excluded", () => {
    expect(catAt(-82, 35, feats)).toBe(1);
    expect(catAt(-87, 36, feats)).toBe(2);
    expect(catAt(-91, 35, feats)).toBe(1); // inside the SLGT hole, still MRGL
    expect(catAt(-105, 45, feats)).toBe(0);
    expect(catAt(-120, 45, feats)).toBe(-1);
  });
  it("finds the top category and probability", () => {
    expect(topCat(feats)).toBe(2);
    const prob = [
      feat("0.05", [square(-100, 30, -80, 40)]),
      feat("0.15", [square(-95, 33, -85, 38)]),
    ];
    expect(maxPct(prob)).toBe(15);
    expect(pctAt(-90, 35, prob)).toBe(15);
    expect(pctAt(-82, 35, prob)).toBe(5);
    expect(pctAt(-120, 35, prob)).toBe(0);
  });
  it("treats an empty collection as no area", () => {
    const none: OutlookFeat[] = [
      {
        properties: { LABEL: "Less Than 2% All Areas" },
        geometry: { type: "GeometryCollection", geometries: [] },
      },
    ];
    expect(maxPct(none)).toBe(0);
    expect(topCat(none)).toBe(-1);
  });
});

describe("scoreSevere", () => {
  const rep = (k: Placed["k"], cat: number, pct: number): Placed => ({
    k,
    t: 0,
    lat: 0,
    lon: 0,
    mag: null,
    place: "",
    st: "",
    cat,
    pct,
  });
  const max = { tornado: 5, wind: 15, hail: 15 };
  it("grades by the share of reports inside a risk area", () => {
    const mk = (inside: number, out: number) =>
      scoreSevere(
        [
          ...Array.from({ length: inside }, () => rep("wind", 2, 15)),
          ...Array.from({ length: out }, () => rep("wind", -1, 0)),
        ],
        2,
        max,
      );
    expect(mk(10, 0).word).toBe("NAILED IT");
    expect(mk(8, 2).word).toBe("SOLID CALL");
    expect(mk(6, 4).word).toBe("PARTLY CAUGHT");
    expect(mk(2, 8).word).toBe("MOSTLY MISSED");
    // A handful of reports from outside every area is a surprise, not a failed day.
    expect(mk(0, 3).word).toBe("A SURPRISE");
  });
  it("counts general thunder as outside a risk area", () => {
    const v = scoreSevere([rep("hail", 0, 0), rep("hail", 1, 5)], 1, max);
    expect(v.inside).toBe(1);
    expect(v.outside).toBe(1);
  });
  it("calls a quiet day right and an empty risk a bust", () => {
    expect(scoreSevere([], 1, max).tone).toBe("quiet");
    expect(scoreSevere([], 3, max).word).toBe("NOTHING HAPPENED");
  });
  it("names a tornado that came where the outlook had none", () => {
    const v = scoreSevere([rep("tornado", 0, 0), rep("wind", 1, 5)], 1, {
      tornado: 0,
      wind: 5,
      hail: 0,
    });
    expect(v.note).toContain("tornado was reported");
    expect(v.hazards.tornado.inside).toBe(0);
  });
});

describe("days", () => {
  it("weights a tornado as ten reports", () => {
    expect(dayWeight([{ k: "tornado" }, { k: "wind" }])).toBe(11);
  });
  it("starts at the newest day that closed over an hour ago", () => {
    // Dec 12 14:00Z: the Dec 11 day closed at 12Z.
    expect(completeDays(Date.UTC(2026, 11, 12, 14), 3)).toEqual([
      "2026-12-11",
      "2026-12-10",
      "2026-12-09",
    ]);
    // Dec 12 05:00Z: Dec 11's day is still open.
    expect(completeDays(Date.UTC(2026, 11, 12, 5), 1)).toEqual(["2026-12-10"]);
  });
});
