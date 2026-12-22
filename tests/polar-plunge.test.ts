import { describe, expect, it } from "vitest";
import {
  aim,
  between,
  camera,
  close,
  measure,
  whole,
} from "@/features/tv/scenes/plunge/globe";
import { room, seats, type Sheet } from "@/features/tv/scenes/plunge/draw";

const SHAPES = {
  post: [1080, 1350],
  square: [1080, 1080],
  story: [1080, 1920],
  wide: [1920, 1080],
  link: [1200, 628],
  phone: [330, 412],
} as const;
const HOME: [number, number][] = [
  [48.4, -124.7],
  [34.5, -120.6],
  [25.8, -97.2],
  [24.6, -81.2],
  [44.8, -67],
];
const look = (w: number, h: number) => ({
  lat: 50,
  lon: -97,
  pitch: room(w, h).pitch,
  bearing: 0,
});

describe("Polar Plunge camera", () => {
  it("puts the place it looks at where the pose says, north above it", () => {
    const p = {
      lat: 48,
      lon: -97,
      r: 800,
      pitch: 30,
      bearing: 0,
      x: 540,
      y: 600,
    };
    const c = camera(p, 1350);
    expect(c.at(48, -97).x).toBeCloseTo(540, 6);
    expect(c.at(48, -97).y).toBeCloseTo(600, 6);
    expect(c.at(55, -97).y).toBeLessThan(600);
    expect(c.at(48, -90).x).toBeGreaterThan(540);
    expect(c.at(48, -97).front).toBe(true);
    expect(c.at(-48, 83).front).toBe(false);
  });

  it("measures the map's globe the way MapLibre sizes it", () => {
    // MapLibre: 512 px of world at zoom 0, the globe growing by 1/cos(latitude).
    const h = 900;
    let at = { lat: 0, zoom: 0 };
    const map = {
      jumpTo: (o: object) => {
        const q = o as { center: [number, number]; zoom: number };
        at = { lat: q.center[1], zoom: q.zoom };
      },
      project: ([lon, lat]: [number, number]) => {
        const r =
          (512 * 2 ** at.zoom) /
          (2 * Math.PI) /
          Math.cos((at.lat * Math.PI) / 180);
        return camera(
          { lat: at.lat, lon: -96, r, pitch: 0, bearing: 0, x: 0, y: 0 },
          h,
        ).at(lat, lon);
      },
    };
    const s = measure(map, h);
    expect(s.r0).toBeCloseTo(512 / (2 * Math.PI), 2);
    expect(s.grow).toBeCloseTo(1, 3);
    const a = aim(
      {
        lat: 60,
        lon: -97,
        r: 512 / Math.PI,
        pitch: 0,
        bearing: 0,
        x: 300,
        y: 200,
      },
      s,
      800,
      900,
    );
    expect(a.zoom).toBeCloseTo(0, 3);
    expect((a.padding.left + 800 - a.padding.right) / 2).toBe(300);
    expect((a.padding.top + 900 - a.padding.bottom) / 2).toBe(200);
  });

  it.each(Object.entries(SHAPES))("frames the globe in a %s", (_, [w, h]) => {
    const r = room(w, h);
    const far = whole(
      { lat: 74, lon: -122, pitch: 0, bearing: -26 },
      r.globe,
      h,
    );
    for (const q of camera(far, h).edge()) {
      expect(q.x).toBeGreaterThan(r.globe.x0 - 1);
      expect(q.x).toBeLessThan(r.globe.x1 + 1);
      expect(q.y).toBeGreaterThan(r.globe.y0 - 1);
      expect(q.y).toBeLessThan(r.globe.y1 + 1);
    }
    const c = camera(close(look(w, h), HOME, r.map, h), h);
    for (const [lat, lon] of HOME) {
      const q = c.at(lat, lon);
      expect(q.front).toBe(true);
      expect(q.x).toBeGreaterThan(r.map.x0 - 1);
      expect(q.x).toBeLessThan(r.map.x1 + 1);
      expect(q.y).toBeLessThan(r.map.y1 + 1);
    }
    expect(Math.min(...c.edge().map((q) => q.y))).toBeGreaterThan(r.map.y0 - 1);
  });

  it.each(Object.entries(SHAPES))(
    "never lets two cities' numbers run together in a %s",
    (_, [w, h]) => {
      const towns = [
        ["Minneapolis", 44.98, -93.27],
        ["Chicago", 41.88, -87.63],
        ["Kansas City", 39.1, -94.58],
        ["Omaha", 41.26, -95.94],
        ["Denver", 39.74, -104.99],
        ["Dallas", 32.78, -96.8],
        ["Houston", 29.76, -95.37],
        ["Atlanta", 33.75, -84.39],
        ["New York", 40.71, -74.01],
        ["Boston", 42.36, -71.06],
        ["Seattle", 47.61, -122.33],
        ["Portland", 45.52, -122.68],
        ["Los Angeles", 34.05, -118.24],
        ["Miami", 25.76, -80.19],
      ].map(([name, lat, lon]) => ({
        name: String(name),
        lat: Number(lat),
        lon: Number(lon),
        hi: [40, 20],
        low: 20,
        lowDay: 1,
      }));
      const r = room(w, h);
      const from = whole(
        { lat: 74, lon: -122, pitch: 0, bearing: -26 },
        r.globe,
        h,
      );
      const down = close(look(w, h), HOME, r.map, h);
      const path = Array.from({ length: 40 }, (_, i) => ({
        sec: i,
        cam: camera(between(from, down, Math.min(1, i / 8)), h),
      }));
      const list = seats(
        { cities: towns, city: towns[0] } as unknown as Sheet,
        path,
        w,
        h,
      );
      expect(list.length).toBeGreaterThan(3);
      for (const { sec, cam } of path) {
        const up = list
          .filter((q) => q.from <= sec)
          .map((q) => cam.at(q.town.lat, q.town.lon));
        up.forEach((a, i) =>
          up
            .slice(i + 1)
            .forEach((b) =>
              expect(
                Math.hypot((a.x - b.x) / (126 * r.u), (a.y - b.y) / (88 * r.u)),
              ).toBeGreaterThan(1),
            ),
        );
        for (const a of up) expect(a.y).toBeLessThan(r.dock);
      }
    },
  );
});
