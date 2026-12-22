import { afterEach, beforeEach, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/colors/server", () => ({ getColors: async () => ({}) }));

type Row = { id: string; ev: string; at?: number };
/** NOAA's layer as a list of rows; `null` while it rebuilds. */
let layer: Row[] | null = [];
let asked: Record<string, string>[] = [];

const square = (at: number) => ({
  type: "Polygon",
  coordinates: [
    [
      [-98 + at, 35],
      [-96 + at, 35],
      [-96 + at, 37],
      [-98 + at, 37],
      [-98 + at, 35],
    ],
  ],
});
const answer = (q: Record<string, string>) => {
  const rows = layer ?? [];
  if (q.returnCountOnly) return { count: rows.length };
  const ids = /cap_id IN \((.*)\)/.exec(q.where)?.[1];
  const hit = rows.filter((r) =>
    ids
      ? ids.includes(`'${r.id}'`)
      : q.where.includes("Flood")
        ? r.ev.includes("Flood")
        : !q.where.includes(`'${r.ev}'`),
  );
  const page = hit.slice(+q.resultOffset, +q.resultOffset + 3);
  return {
    features: page.map((r) => ({
      properties: { cap_id: r.id, prod_type: r.ev },
      geometry: q.returnGeometry === "true" ? square(r.at ?? 0) : null,
    })),
    ...(hit.length > +q.resultOffset + 3 && { exceededTransferLimit: true }),
  };
};

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse("2026-12-22T14:00:00Z") });
  vi.resetModules();
  layer = [];
  asked = [];
  vi.stubGlobal("fetch", async (_: string, o: { body: URLSearchParams }) => {
    const q = Object.fromEntries(o.body);
    asked.push(q);
    return Response.json(answer(q));
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const drawnNow = () => asked.filter((q) => q.returnGeometry === "true");

test("a quiet layer is told apart from one being rebuilt", async () => {
  const { zones, Rebuilding } = await import("@/lib/warnings/layer");
  layer = [{ id: "a", ev: "Wind Advisory" }];
  await expect(zones("prod_type LIKE '%Flood%'")).resolves.toEqual([]);
  layer = null;
  await expect(zones("prod_type LIKE '%Flood%'")).rejects.toThrow(Rebuilding);
});

test("a feed with nothing older to show sits the rebuild out", async () => {
  const { zones, PATIENT } = await import("@/lib/warnings/layer");
  layer = null;
  setTimeout(() => (layer = [{ id: "a", ev: "Flood Watch" }]), 21_000);
  const got = zones("prod_type LIKE '%Flood%'", { wait: PATIENT });
  await vi.advanceTimersByTimeAsync(24_000);
  expect((await got).map((z) => z.properties.cap_id)).toEqual(["a"]);
});

test("every page of a long list is read", async () => {
  const { zones, ON_LAND } = await import("@/lib/warnings/layer");
  layer = Array.from({ length: 8 }, (_, i) => ({ id: `a${i}`, ev: "Watch" }));
  expect(await zones(ON_LAND)).toHaveLength(8);
});

test("a refresh draws only new alerts and drops ended ones", async () => {
  const { warningMap } = await import("@/lib/warnings/feed");
  layer = [
    { id: "a", ev: "Winter Storm Warning" },
    { id: "a", ev: "Winter Storm Warning", at: 3 },
    { id: "b", ev: "Tornado Warning", at: 6 },
    { id: "sea", ev: "Gale Warning" },
  ];
  const first = await warningMap();
  expect(first.polys).toHaveLength(3);
  // The most dangerous is drawn last, on top.
  expect(first.polys.at(-1)!.k).toBe("tor");
  expect(first.legend.map((l) => l.label)).toEqual([
    "Tornado Warning",
    "Winter Storm Warning",
  ]);

  asked = [];
  vi.advanceTimersByTime(120_000);
  layer = [layer[0], layer[1], { id: "c", ev: "Flood Watch", at: 9 }];
  const next = await warningMap();
  expect(next.polys).toHaveLength(3);
  expect(next.legend.map((l) => l.label)).not.toContain("Tornado Warning");
  expect(drawnNow().map((q) => q.where)).toEqual(["cap_id IN ('c')"]);
});

test("while NOAA rebuilds, the last map stays up", async () => {
  const { warningMap } = await import("@/lib/warnings/feed");
  layer = [{ id: "a", ev: "Tornado Warning" }];
  const first = await warningMap();
  vi.advanceTimersByTime(120_000);
  layer = null;
  expect(await warningMap()).toEqual(first);
  // It asks again as soon as someone needs it, not in two minutes.
  layer = [{ id: "b", ev: "Flood Warning", at: 4 }];
  expect((await warningMap()).legend.map((l) => l.label)).toEqual([
    "Flood Warning",
  ]);
});
