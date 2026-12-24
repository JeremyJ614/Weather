import { describe, expect, it, vi } from "vitest";
import {
  arrival,
  comingTo,
  layFlags,
  milesTo,
  placeIn,
  readStorms,
  stopsOf,
  type Storm,
  type StormFeed,
  type Town,
} from "@/lib/radar/storms";
import { GET } from "@/app/api/maps/cities/route";

vi.mock("server-only", () => ({}));

const NOW = Date.parse("2026-04-27T22:00:00Z");
const row = (
  id: string,
  lon: number,
  lat: number,
  more: Partial<NonNullable<StormFeed["features"]>[number]["properties"]> = {},
) => ({
  geometry: { coordinates: [lon, lat] as [number, number] },
  properties: {
    nexrad: "TLX",
    storm_id: id,
    range: 40,
    tvs: "NONE",
    meso: "NONE",
    posh: 0,
    max_size: 0,
    vil: 12,
    max_dbz: 52,
    top: 30,
    // From the southwest at 40 knots: it is going northeast.
    drct: 225,
    sknt: 40,
    valid: new Date(NOW).toISOString(),
    ...more,
  },
});
const storm = (more: Partial<Storm> = {}): Storm => ({
  id: "TLX-A1",
  lat: 35,
  lon: -98,
  seen: NOW,
  to: 90,
  mph: 60,
  guess: false,
  dbz: 60,
  top: 40,
  vil: 40,
  hail: 1,
  spin: 0,
  level: 3,
  score: 300,
  ...more,
});
const east = (miles: number, north = 0) => ({
  lat: 35 + north / 69.17,
  lon: -98 + miles / (69.17 * Math.cos((35 * Math.PI) / 180)),
});
const town = (name: string, miles: number, north = 0, pop = 1000): Town => ({
  name,
  st: "OK",
  pop,
  ...east(miles, north),
});

describe("reading the radars' storm list", () => {
  it("sends each storm the way it is going, not where it came from", () => {
    const [s] = readStorms({ features: [row("A1", -98, 35)] }, NOW);
    expect(s.to).toBeCloseTo(45, 3);
    expect(s.mph).toBeCloseTo(46, 0);
    const later = placeIn(s, 30);
    expect(later.lat).toBeGreaterThan(35.2);
    expect(later.lon).toBeGreaterThan(-97.8);
  });

  it("carries a storm forward from its last scan, and drops one no radar has seen lately", () => {
    const old = new Date(NOW - 6 * 60_000).toISOString();
    const [s] = readStorms(
      { features: [row("A1", -98, 35, { valid: old })] },
      NOW,
    );
    expect(milesTo({ lat: 35, lon: -98 }, s)).toBeCloseTo(4.6, 1);
    const gone = new Date(NOW - 40 * 60_000).toISOString();
    expect(
      readStorms({ features: [row("A1", -98, 35, { valid: gone })] }, NOW),
    ).toEqual([]);
  });

  it("lists a storm two radars see once, with the most either saw", () => {
    const list = readStorms(
      {
        features: [
          row("K7", -98.02, 35.01, {
            nexrad: "VNX",
            range: 150,
            max_size: 1.75,
            meso: "8",
          }),
          row("A1", -98, 35),
          row("B2", -97, 35),
        ],
      },
      NOW,
    );
    expect(list.map((s) => s.id)).toEqual(["TLX-A1", "TLX-B2"]);
    expect(list[0]).toMatchObject({ hail: 1.75, spin: 2, level: 4 });
  });

  it("gives a brand-new storm the path of the storms around it, and says so", () => {
    const list = readStorms(
      {
        features: [
          row("N1", -98, 35, { drct: 0, sknt: 0 }),
          row("B2", -97.6, 35.1),
          row("C3", -98.4, 35.2),
          row("D4", -98.1, 34.6),
        ],
      },
      NOW,
    );
    const fresh = list.find((s) => s.id === "TLX-N1")!;
    expect(fresh.guess).toBe(true);
    expect(fresh.to).toBeCloseTo(45, 0);
    const alone = readStorms(
      { features: [row("N1", -98, 35, { drct: 0, sknt: 0 })] },
      NOW,
    );
    expect(alone[0].mph).toBe(0);
  });

  it("doesn't call weak spin in plain rain a rotating storm", () => {
    const [s] = readStorms(
      { features: [row("A1", -98, 35, { meso: "3" })] },
      NOW,
    );
    expect(s.spin).toBe(0);
    const [t] = readStorms(
      { features: [row("A1", -98, 35, { tvs: "TVS" })] },
      NOW,
    );
    expect(t).toMatchObject({ spin: 3, level: 4 });
    // A volcano's echo, listed with a tornado signature on the night this was built.
    const [v] = readStorms(
      {
        features: [row("B4", -98, 35, { tvs: "TVS", top: 8.4, sknt: 0 })],
      },
      NOW,
    );
    expect(v.spin).toBe(0);
  });
});

describe("arrival times", () => {
  it("are when the storm's edge gets there", () => {
    // 34 miles off at a mile a minute, less the 4 miles from its middle to its edge.
    const a = arrival(storm(), east(34))!;
    expect(a.min).toBeCloseTo(30, 1);
    expect(a).toMatchObject({ sure: true });
  });
  it("say which side it passes on, and when it only might", () => {
    const a = arrival(storm(), east(40, -8))!;
    expect(a.side).toBe("north");
    expect(a.miss).toBeCloseTo(8, 1);
    expect(a.sure).toBe(false);
  });
  it("are never given for a storm that is leaving, far to one side or hours away", () => {
    expect(arrival(storm(), east(-20))).toBeNull();
    expect(arrival(storm(), east(20, 25))).toBeNull();
    expect(arrival(storm(), east(120))).toBeNull();
    expect(arrival(storm({ mph: 0 }), east(20))).toBeNull();
    expect(arrival(storm({ mph: 0 }), east(2))?.min).toBe(0);
  });
  it("come soonest first, one for each wave of storms", () => {
    const at = (miles: number, id: string) =>
      storm({ id, ...east(-miles), score: 300 });
    const list = comingTo([at(50, "far"), at(20, "near"), at(23, "same")], {
      lat: 35,
      lon: -98,
    });
    expect(list.map((x) => x.s.id)).toEqual(["near", "far"]);
  });
  it("list the towns on the way in order, the viewer's own among them", () => {
    const stops = stopsOf(
      storm(),
      [
        town("Second", 40),
        town("First", 15, 1),
        town("Off to the side", 20, 14),
        town("Home", 30),
      ],
      town("Home", 30),
      60,
    );
    expect(stops.map((x) => x.town.name)).toEqual(["First", "Home", "Second"]);
    expect(stops.filter((x) => x.own)).toHaveLength(1);
  });
});

describe("the arrival board", () => {
  it("keeps the viewer's place and the bigger towns, and never overlaps two flags", () => {
    const stops = stopsOf(
      storm(),
      Array.from({ length: 40 }, (_, i) =>
        town(`Town number ${i}`, 6 + i * 1.4, 0, i * 100),
      ),
      town("Home", 21),
      60,
    );
    const flags = layFlags(stops, 9);
    expect(flags.some((f) => f.own)).toBe(true);
    expect(flags.some((f) => f.town.name === "Town number 39")).toBe(true);
    expect(flags.length).toBeGreaterThan(8);
    for (const a of flags)
      for (const b of flags)
        if (a !== b && a.row === b.row)
          expect(
            a.min * 9 + a.width <= b.min * 9 ||
              b.min * 9 + b.width <= a.min * 9,
          ).toBe(true);
  });
});

describe("the town squares", () => {
  const ask = (sq: string) =>
    GET(new Request(`https://x/api/maps/cities?sq=${sq}`));
  it("hold every town in them, and nothing else is answered", async () => {
    const r = await ask("34,-98");
    const rows = (await r.json()) as [string, string, number, number, number][];
    expect(rows[0][0]).toBe("Oklahoma City");
    expect(rows.length).toBeGreaterThan(80);
    expect(
      rows.every(([, , a, o]) => a >= 34 && a < 36 && o >= -98 && o < -96),
    ).toBe(true);
    for (const bad of ["33,-98", "34,98", "0,-98", "34", "34,-98,1", ""])
      expect((await ask(bad)).status, bad).toBe(400);
  });
});
