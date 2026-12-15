import { describe, expect, it } from "vitest";
import { addSample, countPeople, hourAgo, popCells } from "@/lib/people/count";

const box = (w: number, s: number, e: number, n: number) => ({
  type: "Polygon" as const,
  coordinates: [
    [
      [w, s],
      [e, s],
      [e, n],
      [w, n],
      [w, s],
    ],
  ],
});

describe("people under warnings", () => {
  it("holds the whole 2020 Census population", () => {
    let t = 0;
    for (const p of popCells().pop) t += p;
    expect(t).toBeGreaterThan(330_000_000);
  });
  it("counts a city once even under two warnings of one kind", () => {
    const g = box(-97.7, 35.3, -97.3, 35.65) as never;
    const one = countPeople([
      { id: "a", event: "Tornado Warning", geometry: g },
    ]);
    const two = countPeople([
      { id: "a", event: "Tornado Warning", geometry: g },
      { id: "b", event: "Tornado Warning", geometry: g },
    ]);
    expect(one.total).toBeGreaterThan(500_000);
    expect(two.kinds.tor.people).toBe(one.kinds.tor.people);
    expect(two.cities[0].name).toBe("Oklahoma City");
  });
  it("keeps a sample every 10 minutes and finds the one an hour ago", () => {
    let h: ReturnType<typeof addSample> = [];
    const t0 = 1_000_000_000_000;
    for (let m = 0; m <= 90; m += 5)
      h = addSample(h, {
        t: t0 + m * 60_000,
        total: m,
        tor: 0,
        svr: 0,
        ffw: 0,
      });
    expect(h.length).toBe(10);
    expect(hourAgo(h, t0 + 90 * 60_000)?.total).toBe(30);
  });
});
