import { describe, expect, it } from "vitest";
import {
  after,
  beamFeet,
  before,
  cutsFor,
  endsOf,
  polarTo,
  readPieces,
  readPlan,
  spotAt,
  thin,
  tiltNear,
  tiltsOf,
  waitFor,
} from "@/lib/radar/live2";
import {
  SITE_MAPS,
  inkAt,
  inkRow,
  siteKeyAt,
  siteMap,
  siteStops,
  siteValue,
} from "@/lib/radar/site";

const file = (key: string, size = 70_000) =>
  `<Contents><Key>${key}</Key><LastModified>2026-12-24T07:09:20.000Z</LastModified><Size>${size}</Size></Contents>`;

/** A plan as message 5 lays it out: [angle, waveform, half-degree rays, degrees a second]. */
function plan(vcp: number, cuts: [number, number, boolean, number][]) {
  const raw = new Uint8Array(2432 * 2);
  const v = new DataView(raw.buffer);
  const at = 2432;
  raw[15] = 2;
  raw[at + 15] = 5;
  v.setUint16(at + 28 + 4, vcp);
  v.setUint16(at + 28 + 6, cuts.length);
  cuts.forEach(([angle, wave, fine, rate], i) => {
    const c = at + 28 + 22 + i * 46;
    v.setUint16(c, Math.round((angle * 32768) / 180));
    raw[c + 3] = wave;
    raw[c + 4] = fine ? 1 : 0;
    v.setUint16(c + 8, Math.round((rate * 16384) / 22.5));
  });
  return raw;
}
const STORM = plan(212, [
  [0.48, 1, true, 21],
  [0.48, 2, true, 21],
  [0.88, 1, true, 21],
  [0.88, 2, true, 21],
  [2.4, 4, false, 24],
  [0.48, 1, true, 21],
  [0.48, 2, true, 21],
  [4, 4, false, 24],
]);

describe("one radar, live", () => {
  it("reads the pieces of a scan in order", () => {
    const p = readPieces(
      file("KTLH/679/20261224-070857-010-E") +
        file("KTLH/679/20261224-070857-002-I") +
        file("KTLH/readme.txt"),
    );
    expect(p.map((x) => x.n)).toEqual([2, 10]);
    expect(p[1].last).toBe(true);
    expect(p[0]).toMatchObject({
      vol: 679,
      size: 70_000,
      at: Date.UTC(2026, 11, 24, 7, 8, 57),
    });
  });
  it("finds the newest scans across gaps and the 999 to 1 turn", () => {
    const list = (v: number[]) =>
      v
        .map(
          (n) => `<CommonPrefixes><Prefix>KTLH/${n}/</Prefix></CommonPrefixes>`,
        )
        .join("");
    expect(endsOf(list([997, 998, 999, 1, 2]))).toEqual([2]);
    expect(endsOf(list([10, 11, 12, 40, 41])).sort((a, b) => a - b)).toEqual([
      12, 41,
    ]);
    expect([after(999), before(1), after(5)]).toEqual([1, 999, 6]);
  });
  it("reads the antenna's plan and which pieces hold each turn", () => {
    const p = readPlan(STORM)!;
    expect(p.vcp).toBe(212);
    expect(p.cuts.map((c) => [c.angle, c.kind, c.from, c.to])).toEqual([
      [0.5, "long", 2, 7],
      [0.5, "wind", 8, 13],
      [0.9, "long", 14, 19],
      [0.9, "wind", 20, 25],
      [2.4, "both", 26, 28],
      [0.5, "long", 29, 34],
      [0.5, "wind", 35, 40],
      [4, "both", 41, 43],
    ]);
    expect(p.cuts[0].rate).toBeCloseTo(21, 1);
    expect(readPlan(new Uint8Array(2432))).toBeNull();
  });
  it("picks the turns that carry a map's own measurement", () => {
    const { cuts } = readPlan(STORM)!;
    expect(tiltsOf(cuts)).toEqual([0.5, 0.9, 2.4, 4]);
    expect(tiltNear(cuts, 0.7)).toBe(tiltNear(cuts, 0.7));
    const at = (tilt: number, want: "long" | "wind") =>
      cutsFor(cuts, { tilt, want }).map((c) => c.elev);
    expect(at(0.5, "long")).toEqual([1, 6]);
    expect(at(0.5, "wind")).toEqual([2, 7]);
    // Higher up, one turn measures everything.
    expect(at(2.4, "wind")).toEqual([5]);
  });
  it("knows how long until the antenna is back on a tilt", () => {
    const { cuts } = readPlan(STORM)!;
    const look = { tilt: 0.5, want: "long" as const };
    // Right after the first turn: the wind turn, both 0.9s and the 2.4 come before 0.5 again.
    const soon = waitFor(cuts, 7, look);
    expect(soon).toBeGreaterThan(55);
    expect(soon).toBeLessThan(80);
    // The closer it gets, the shorter the wait.
    expect(waitFor(cuts, 25, look)).toBeLessThan(soon);
    // After the last one of this volume it is the next volume's first.
    expect(waitFor(cuts, 40, look)).toBeLessThan(30);
  });
  it("thins a long loop evenly and keeps the newest frame", () => {
    const list = Array.from({ length: 41 }, (_, i) => i);
    const kept = thin(list, 5, (x) => x);
    expect(kept).toEqual([0, 10, 20, 30, 40]);
    expect(thin([1, 2], 5, (x) => x)).toEqual([1, 2]);
  });
  it("knows how high the beam is", () => {
    // The usual rule of thumb: the 0.5 degree beam is near 1 1/2 to 2 miles up 100 miles out.
    expect(beamFeet(100, 0.5)).toBeGreaterThan(9_000);
    expect(beamFeet(100, 0.5)).toBeLessThan(12_000);
    expect(beamFeet(0, 0.5)).toBeLessThan(200);
    expect(beamFeet(60, 4)).toBeGreaterThan(beamFeet(60, 0.5));
  });
  it("goes from a place to the radar's own miles and direction and back", () => {
    const radar = { lat: 30.398, lon: -84.329 };
    const town = { lat: 30.8327, lon: -83.2785 };
    const { miles, az } = polarTo(radar, town);
    expect(miles).toBeGreaterThan(66);
    expect(miles).toBeLessThan(72);
    expect(az).toBeGreaterThan(60);
    expect(az).toBeLessThan(68);
    const back = spotAt(radar, miles, az);
    expect(back.lat).toBeCloseTo(town.lat, 2);
    expect(back.lon).toBeCloseTo(town.lon, 2);
  });
});

describe("its four maps", () => {
  it("each have a scale that runs the whole way", () => {
    expect(SITE_MAPS.map((m) => m.id)).toEqual([
      "site-ref",
      "site-vel",
      "site-srv",
      "site-cc",
    ]);
    for (const m of SITE_MAPS) {
      const stops = siteStops(m);
      expect(stops.length).toBeGreaterThan(3);
      expect(inkRow(m, stops)).toHaveLength(512 * 4);
      expect(siteKeyAt(m, m.lo)).toBeCloseTo(0);
      expect(siteKeyAt(m, m.hi)).toBeCloseTo(1);
      for (const t of m.ticks) {
        expect(siteKeyAt(m, t / m.by)).toBeGreaterThanOrEqual(-0.001);
        expect(siteKeyAt(m, t / m.by)).toBeLessThanOrEqual(1.001);
      }
    }
  });
  it("paint wind toward the radar green and away from it red", () => {
    const m = siteMap("site-vel")!;
    const stops = siteStops(m);
    const [toward, away] = [inkAt(stops, -30), inkAt(stops, 30)];
    expect(toward[1]).toBeGreaterThan(toward[0]);
    expect(away[0]).toBeGreaterThan(away[1]);
  });
  it("say their readings in the units people use", () => {
    expect(siteValue(siteMap("site-ref")!, 55.4)).toMatch(/55/);
    expect(siteValue(siteMap("site-vel")!, -30)).toMatch(/67/);
  });
});
