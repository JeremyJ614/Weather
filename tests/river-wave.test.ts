import { describe, expect, it } from "vitest";
import {
  buildWave,
  catRank,
  categoryOf,
  crestOrder,
  mergeSeq,
  sampleAt,
  waveDomain,
  worstOf,
} from "@/features/tv/scenes/video/river";
import type { Gauge } from "@/lib/rivers/data";

const H = 3_600_000;
const NOW = Date.parse("2026-12-12T12:00:00Z");
const iso = (t: number) => new Date(t).toISOString();
const gauge = (over: Partial<Gauge> = {}): Gauge => ({
  id: "AAA01",
  name: "Town",
  river: "Big River",
  state: "MO",
  level: "normal",
  stage: 10,
  units: "ft",
  action: 20,
  flood: 25,
  moderate: 30,
  major: 35,
  observed: iso(NOW),
  lat: 39,
  lon: -94,
  ...over,
});
const obs = (vals: number[]) =>
  vals.map((v, i) => ({ t: iso(NOW - (vals.length - 1 - i) * 6 * H), v }));
const fc = (vals: number[], from = 6) =>
  vals.map((v, i) => ({ t: iso(NOW + (from + i * 6) * H), v }));

describe("river wave data", () => {
  it("names the category a stage reaches on a gauge's own marks", () => {
    const g = gauge();
    expect(categoryOf(g, 5)).toBe("normal");
    expect(categoryOf(g, 20)).toBe("action");
    expect(categoryOf(g, 25)).toBe("minor");
    expect(categoryOf(g, 30)).toBe("moderate");
    expect(categoryOf(g, 40)).toBe("major");
    expect(categoryOf({ ...g, action: null, flood: null }, 32)).toBe(
      "moderate",
    );
    expect(catRank("major")).toBeGreaterThan(catRank("minor"));
    expect(catRank("nonsense")).toBe(0);
  });
  it("joins observed and forecast in order without doubling back", () => {
    const seq = mergeSeq(obs([1, 2, 3]), [
      { t: iso(NOW - 6 * H), v: 99 },
      ...fc([4, 5]),
    ]);
    expect(seq.map((p) => p.v)).toEqual([1, 2, 3, 4, 5]);
    for (let i = 1; i < seq.length; i++)
      expect(seq[i].t).toBeGreaterThan(seq[i - 1].t);
    expect(mergeSeq([], []).length).toBe(0);
    expect(mergeSeq([{ t: "nope", v: 1 }], []).length).toBe(0);
  });
  it("reads a line between its readings and nowhere outside it", () => {
    const seq = mergeSeq(obs([10, 20]), []);
    expect(sampleAt(seq, seq[0].t)).toBe(10);
    expect(sampleAt(seq, (seq[0].t + seq[1].t) / 2)).toBe(15);
    expect(sampleAt(seq, seq[0].t - 1)).toBeNull();
    expect(sampleAt(seq, seq[1].t + 1)).toBeNull();
    expect(sampleAt([], 0)).toBeNull();
  });
  it("builds a wave with its crest, category and whether the crest is past", () => {
    const w = buildWave(
      gauge(),
      { observed: obs([12, 14, 16]), forecast: fc([22, 31, 27]), units: "ft" },
      NOW,
    )!;
    expect(w.crest.v).toBe(31);
    expect(w.cat).toBe("moderate");
    expect(w.past).toBe(false);
    expect(w.now).toBe(16);
    const old = buildWave(
      gauge(),
      { observed: obs([12, 28, 16, 14]), forecast: [] },
      NOW,
    )!;
    expect(old.crest.v).toBe(28);
    expect(old.past).toBe(true);
    expect(
      buildWave(
        gauge({ flood: null }),
        { observed: obs([1, 2]), forecast: [] },
        NOW,
      ),
    ).toBeNull();
    expect(
      buildWave(gauge(), { observed: obs([1]), forecast: [] }, NOW),
    ).toBeNull();
  });
  it("keeps the picture's span to four days back and ten ahead, with a forecast side", () => {
    const w = buildWave(
      gauge(),
      { observed: obs([1, 2, 3]), forecast: [] },
      NOW,
    )!;
    const [a, b] = waveDomain([w], NOW);
    expect(b - NOW).toBeGreaterThanOrEqual(86_400_000);
    expect(NOW - a).toBeLessThanOrEqual(4 * 86_400_000);
    const far = buildWave(
      gauge(),
      { observed: obs([1, 2]), forecast: fc([5, 6], 30 * 24) },
      NOW,
    )!;
    expect(waveDomain([far], NOW)[1] - NOW).toBeLessThanOrEqual(
      10 * 86_400_000,
    );
    const none = waveDomain([], NOW);
    expect(none[1]).toBeGreaterThan(none[0]);
  });
  it("orders crests by time and finds the worst category", () => {
    const early = buildWave(
      gauge({ id: "E" }),
      { observed: obs([5, 6]), forecast: fc([26, 10]) },
      NOW,
    )!;
    const late = buildWave(
      gauge({ id: "L" }),
      { observed: obs([5, 6]), forecast: fc([8, 12, 36]) },
      NOW,
    )!;
    expect(crestOrder([late, early]).map((w) => w.id)).toEqual(["E", "L"]);
    expect(worstOf([early, late])).toEqual({ cat: "major", flooding: 2 });
    expect(worstOf([])).toEqual({ cat: "normal", flooding: 0 });
  });
});
