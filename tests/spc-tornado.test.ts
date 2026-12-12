import { describe, expect, it } from "vitest";
import {
  kmToTrack,
  mergeFinal,
  mergePrelim,
  pairUp,
  parsePrelim,
  parseWcm,
  type SpcRow,
} from "@/lib/history/spc";
import type { Surveyed, Track } from "@/lib/history/data";

const HEAD =
  "om,yr,mo,dy,date,time,tz,st,stf,stn,mag,inj,fat,loss,closs,slat,slon,elat,elon,len,wid,ns,sn,sg,f1,f2,f3,f4,fc,edat,etime";
const wcm = (r: {
  yr: number;
  date: string;
  st: string;
  mag: number;
  inj?: number;
  fat?: number;
  slat: number;
  slon: number;
  elat?: number;
  elon?: number;
  len?: number;
  wid?: number;
  sg?: number;
}) =>
  [
    "1",
    r.yr,
    "1",
    "1",
    r.date,
    "12:00:00",
    "3",
    r.st,
    "0",
    "0",
    r.mag,
    r.inj ?? 0,
    r.fat ?? 0,
    "0",
    "0",
    r.slat,
    r.slon,
    r.elat ?? 0,
    r.elon ?? 0,
    r.len ?? 1,
    r.wid ?? 10,
    "1",
    "1",
    r.sg ?? 1,
    "0",
    "0",
    "0",
    "0",
    "0",
    "",
    "",
  ].join(",");

const row = (o: Partial<SpcRow>): SpcRow => ({
  date: "2024-05-06",
  st: "OK",
  mag: 1,
  deaths: 0,
  hurt: 0,
  slat: 35,
  slon: -97,
  elat: 35.1,
  elon: -96.9,
  miles: 5,
  yards: 100,
  ...o,
});

const track = (o: Partial<Track>): Track => ({
  d: "M10.0 10.0L12.0 11.0",
  ef: "EF1",
  date: "2024-05-06",
  st: "OK",
  miles: 5,
  yards: 100,
  deaths: 0,
  hurt: 0,
  wfo: "OUN",
  ...o,
});

describe("parseWcm", () => {
  const text = [
    HEAD,
    wcm({
      yr: 2023,
      date: "2023-04-01",
      st: "IL",
      mag: 2,
      slat: 40,
      slon: -89,
    }),
    wcm({
      yr: 2024,
      date: "2024-05-06",
      st: "OK",
      mag: 4,
      inj: 12,
      fat: 3,
      slat: 35.4,
      slon: -97.6,
      elat: 35.6,
      elon: -97.2,
      len: 12.34,
      wid: 880,
    }),
    wcm({
      yr: 2024,
      date: "2024-05-07",
      st: "TX",
      mag: -9,
      slat: 31,
      slon: -99,
    }),
    // A later state's piece of a multi-state tornado is not a tornado of its own.
    wcm({
      yr: 2024,
      date: "2024-05-07",
      st: "AR",
      mag: 2,
      slat: 34,
      slon: -93,
      sg: 2,
    }),
  ].join("\n");

  it("reads only the asked year, one row per tornado", () => {
    const rows = parseWcm(text, 2024);
    expect(rows.map((r) => r.st)).toEqual(["OK", "TX"]);
    expect(parseWcm(text, 2023)).toHaveLength(1);
    expect(parseWcm(text, 2030)).toHaveLength(0);
  });

  it("keeps rating, toll, size and ends", () => {
    const [a, b] = parseWcm(text, 2024);
    expect(a).toMatchObject({
      date: "2024-05-06",
      mag: 4,
      hurt: 12,
      deaths: 3,
      miles: 12.3,
      yards: 880,
      slat: 35.4,
      elon: -97.2,
    });
    expect(b.mag).toBe(-9);
  });

  it("returns nothing for a file without the expected columns", () => {
    expect(parseWcm("<html>not found</html>", 2024)).toEqual([]);
  });
});

describe("parsePrelim", () => {
  const head = "Time,F_Scale,Location,County,State,Lat,Lon,Comments";
  const text = [
    head,
    "1344,UNK,Millett,Allendale,SC,33.08,-81.54,NWS storm survey confirmed a EF-0 tornado, path 3.8 miles",
    "0215,UNK,Somewhere,Cty,TX,31.5,-97.1,Tornado reported by trained spotter",
    "0830,UNK,Elsewhere,Cty,OK,35.2,-97.4,an EF2 tornado touched down",
    "1500,UNK,Offshore,,,29.0,-90.0,no state",
  ].join("\n");

  it("dates each report by Central calendar day and reads the rating from its text", () => {
    const r = parsePrelim(text, "2026-03-12");
    expect(r).toHaveLength(3);
    expect(r[0]).toMatchObject({ date: "2026-03-12", st: "SC", mag: 0 });
    // 02:15Z is still the evening of the 12th in Central time.
    expect(r[1]).toMatchObject({ date: "2026-03-12", st: "TX", mag: -9 });
    // 08:30Z on the 13th is 2:30 am Central on the 13th.
    expect(r[2]).toMatchObject({ date: "2026-03-13", st: "OK", mag: 2 });
  });
});

describe("kmToTrack", () => {
  const line: [number, number][] = [
    [-97, 35],
    [-96, 35],
  ];
  it("is zero on the path and a degree of latitude (111 km) off it", () => {
    expect(kmToTrack(35, -96.5, line)).toBeLessThan(0.01);
    expect(kmToTrack(36, -96.5, line)).toBeGreaterThan(110);
    expect(kmToTrack(36, -96.5, line)).toBeLessThan(113);
  });
});

describe("merging SPC rows with the damage survey", () => {
  const survey: Surveyed[] = [
    {
      track: track({ d: "M1.0 1.0L2.0 2.0" }),
      pts: [
        [-97.2, 35],
        [-96.8, 35.2],
      ],
    },
  ];

  it("pairs a tornado with the survey that covers it, once", () => {
    const rows = [
      row({ slat: 35, slon: -97.2 }),
      row({ slat: 35, slon: -97.19 }),
    ];
    const p = pairUp(rows, survey);
    expect(p.filter((i) => i === 0)).toHaveLength(1);
    expect(p.filter((i) => i === -1)).toHaveLength(1);
    // A report is allowed to share (several reports of one long track).
    expect(pairUp(rows, survey, true).every((i) => i === 0)).toBe(true);
  });

  it("does not pair across days or distance", () => {
    expect(
      pairUp([row({ date: "2024-05-09", slat: 35, slon: -97.2 })], survey),
    ).toEqual([-1]);
    expect(pairUp([row({ slat: 36.5, slon: -97.2 })], survey)).toEqual([-1]);
  });

  it("counts a finished year from SPC's rows, not from the survey", () => {
    // Illinois was surveyed in full (3 of 3); Oklahoma had 4 tornadoes and 1 survey.
    const il = [0, 1, 2].map((i) => row({ st: "IL", slat: 40 + i, slon: -89 }));
    const ok = [0, 1, 2, 3].map((i) =>
      row({ st: "OK", slat: 35 + i * 0.5, slon: -97.2 }),
    );
    const surveys: Surveyed[] = [
      ...il.map((r) => ({
        track: track({ st: "IL", d: "M5.0 5.0L6.0 6.0" }),
        pts: [[r.slon, r.slat]] as [number, number][],
      })),
      survey[0],
    ];
    const tracks = mergeFinal([...il, ...ok], surveys);
    const by = (st: string) => tracks.filter((t) => t.st === st).length;
    expect(tracks).toHaveLength(7);
    expect(by("OK")).toBe(4);
    expect(by("IL")).toBe(3);
    // The unsurveyed tornadoes are straight lines, the surveyed one keeps its path.
    expect(tracks.filter((t) => t.d === "M1.0 1.0L2.0 2.0")).toHaveLength(1);
    expect(tracks.every((t) => t.d.startsWith("M"))).toBe(true);
  });

  it("adds only the reports no survey covers to the year in progress", () => {
    const reports = [
      row({ slat: 35, slon: -97.2, mag: -9 }),
      // A second report along the same surveyed track is the same tornado.
      row({ slat: 35.1, slon: -97.0, mag: -9 }),
      row({ date: "2024-05-05", st: "KS", slat: 38, slon: -98, mag: 2 }),
    ];
    const out = mergePrelim(survey, reports);
    expect(out).toHaveLength(2);
    expect(out.map((t) => t.date)).toEqual(["2024-05-05", "2024-05-06"]);
    expect(out[0]).toMatchObject({ st: "KS", ef: "EF2" });
  });
});
