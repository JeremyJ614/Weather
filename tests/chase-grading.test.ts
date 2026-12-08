import { describe, expect, it } from "vitest";
import {
  chaseWindow,
  gradeDay,
  hotspots,
  isFinal,
  letter,
  outcomeOf,
  summarize,
  weight,
} from "@/lib/chase/grading";
import type { ChaseDay, Target } from "@/lib/chase/engine";
import type { Report } from "@/lib/warnings/reports";

const target = (
  rank: number,
  lat: number,
  lon: number,
  over: Partial<Target> = {},
): Target =>
  ({
    rank,
    lat,
    lon,
    place: `near Town ${rank}, OK`,
    score: 70,
    spc: { cat: 4, torn: 10, hail: 30, wind: 30 },
    peak: "2026-05-14T22:00:00Z",
    sunset: null,
    hoursToSunset: 3,
    hour: {},
    mode: {
      mode: "Discrete supercells",
      flavor: "Classic",
      hailIn: 2,
      notes: [],
    },
    bust: { pct: 20, reasons: [] },
    why: [],
    ...over,
  }) as Target;
const day = (targets: Target[], over: Partial<ChaseDay> = {}): ChaseDay => ({
  day: "2026-05-14",
  generated: "2026-05-14T16:40:00Z",
  quiet: false,
  spcTop: 4,
  candidates: 30,
  targets,
  ...over,
});
const rep = (
  kind: Report["kind"],
  lat: number,
  lon: number,
  mag: number | null = null,
  hour = 22,
  type = kind === "tornado"
    ? "TORNADO"
    : kind === "hail"
      ? "HAIL"
      : "TSTM WND GST",
): Report => ({
  kind,
  type,
  mag,
  unit: kind === "hail" ? "INCH" : "MPH",
  city: "Somewhere",
  county: "Some",
  st: "OK",
  lat,
  lon,
  valid: new Date(Date.UTC(2026, 4, 14, hour)).toISOString(),
  remark: "",
  source: "",
});

describe("report weights", () => {
  it("ranks a tornado over big hail over small hail", () => {
    expect(weight({ kind: "tornado", mag: null })).toBeGreaterThan(
      weight({ kind: "hail", mag: 3 }),
    );
    expect(weight({ kind: "hail", mag: 3 })).toBeGreaterThan(
      weight({ kind: "hail", mag: 1 }),
    );
    expect(weight({ kind: "hail", mag: 0.75 })).toBeLessThan(1.5);
    expect(weight({ kind: "wind", mag: null })).toBe(1.5);
    expect(weight({ kind: "flood", mag: null })).toBe(0);
  });
  it("names the worst thing within reach", () => {
    const c = (o: object) => ({
      tor: 0,
      funnel: 0,
      hail: 0,
      bigHail: 0,
      wind: 0,
      hiWind: 0,
      severe: 0,
      weight: 0,
      maxHail: 0,
      maxWind: 0,
      ...o,
    });
    expect(outcomeOf(c({ tor: 1, severe: 1 }))).toBe("tornado");
    expect(outcomeOf(c({ bigHail: 1, severe: 1 }))).toBe("big");
    expect(outcomeOf(c({ severe: 2 }))).toBe("severe");
    expect(outcomeOf(c({ hail: 1 }))).toBe("sub");
    expect(outcomeOf(c({}))).toBe("none");
  });
});

describe("grading a day", () => {
  it("rewards tornadoes at the first target", () => {
    const reports = [
      rep("tornado", 35.5, -97.5),
      rep("tornado", 35.6, -97.6, null, 23),
      rep("hail", 35.4, -97.4, 2.5),
      // far away, small
      rep("hail", 44, -100, 1),
    ];
    const g = gradeDay(
      day([target(1, 35.5, -97.5), target(2, 40, -100)]),
      reports,
      true,
    );
    expect(g.targets[0].outcome).toBe("tornado");
    expect(g.targets[0].r50.tor).toBe(2);
    expect(g.targets[0].nationalRank).toBe(1);
    expect(g.grade).toBeGreaterThanOrEqual(80);
    expect(g.tag).toBe("Tornadoes on target");
    expect(g.final).toBe(true);
  });

  it("ignores non-thunderstorm wind", () => {
    const g = gradeDay(
      day([target(1, 35.5, -97.5), target(2, 40, -100)]),
      [rep("wind", 35.5, -97.5, 70, 22, "NON-TSTM WND GST")],
      true,
    );
    expect(g.targets[0].outcome).toBe("none");
    expect(g.nation.reports).toBe(1);
    expect(g.nation.severe).toBe(0);
  });

  it("punishes a miss when the action was elsewhere", () => {
    const far = Array.from({ length: 12 }, (_, i) =>
      rep("tornado", 41 + i * 0.05, -96 + i * 0.05),
    );
    const g = gradeDay(
      day([target(1, 33, -101), target(2, 34, -99)]),
      far,
      true,
    );
    expect(g.targets[0].outcome).toBe("none");
    expect(g.targets[0].bust).toBe(true);
    expect(g.targets[0].nationalRank).toBeNull();
    expect(g.targets[0].toBestMi).toBeGreaterThan(300);
    expect(g.grade).toBeLessThan(40);
    expect(letter(g.grade)).toBe("F");
    expect(g.tag).toBe("Missed the action");
  });

  it("praises a quiet day called quiet and scolds one oversold", () => {
    const calm = gradeDay(
      day([
        target(1, 35, -97, { score: 20, bust: { pct: 85, reasons: [] } }),
        target(2, 40, -100, { score: 15, bust: { pct: 90, reasons: [] } }),
      ]),
      [],
      true,
    );
    expect(calm.nation.quiet).toBe(true);
    expect(calm.grade).toBeGreaterThanOrEqual(85);
    expect(calm.tag).toBe("Quiet day called right");
    const sold = gradeDay(
      day([
        target(1, 35, -97, { score: 80 }),
        target(2, 40, -100, { score: 70 }),
      ]),
      [],
      true,
    );
    expect(sold.tag).toBe("Oversold a quiet day");
    expect(sold.grade).toBeLessThan(calm.grade);
  });

  it("scores timing against the peak hour we named", () => {
    const early = gradeDay(
      day([target(1, 35.5, -97.5), target(2, 40, -100)]),
      [rep("tornado", 35.5, -97.5, null, 22), rep("hail", 35.5, -97.5, 2, 23)],
      true,
    );
    expect(early.targets[0].timing).toBe(1);
    const late = gradeDay(
      day([target(1, 35.5, -97.5), target(2, 40, -100)]),
      [rep("tornado", 35.5, -97.5, null, 22 + 9)],
      true,
    );
    expect(late.targets[0].timing).toBe(0);
  });

  it("keeps the two targets in the order the engine gave them", () => {
    const g = gradeDay(
      day([target(1, 35, -97), target(2, 40, -100)]),
      [rep("tornado", 40, -100)],
      true,
    );
    expect(g.targets.map((t) => t.rank)).toEqual([1, 2]);
    const order = g.parts.find((p) => p.id === "order")!;
    expect(order.score).toBe(0);
  });

  it("builds a valid, compact record", () => {
    const g = gradeDay(
      day([target(1, 35.5, -97.5), target(2, 40, -100)]),
      Array.from({ length: 400 }, (_, i) =>
        rep("tornado", 30 + (i % 20), -100 + (i % 17)),
      ),
      true,
    );
    expect(g.dots.length).toBeLessThanOrEqual(230);
    expect(JSON.stringify(g).length).toBeLessThan(40000);
    expect(g.parts.reduce((s, p) => s + p.weight, 0)).toBe(100);
  });
});

describe("country clusters", () => {
  it("finds separate clusters and orders them by weight", () => {
    const base = {
      w: 0,
      ms: 0,
    };
    const mk = (r: Report) => ({ ...base, ...r, w: weight(r) });
    const list = [
      ...Array.from({ length: 5 }, (_, i) =>
        mk(rep("tornado", 35 + i * 0.02, -97)),
      ),
      ...Array.from({ length: 3 }, (_, i) =>
        mk(rep("hail", 42 + i * 0.02, -90, 2.5)),
      ),
      mk(rep("hail", 35.1, -97, 1.75)),
    ];
    const h = hotspots(list);
    expect(h).toHaveLength(2);
    expect(h[0].tor).toBe(5);
    expect(h[0].score).toBeGreaterThan(h[1].score);
  });
});

describe("the SPC day", () => {
  it("runs 12Z to 12Z and settles half a day after", () => {
    const w = chaseWindow("2026-05-14");
    expect(w.start.toISOString()).toBe("2026-05-14T12:00:00.000Z");
    expect(w.end.toISOString()).toBe("2026-05-15T12:00:00.000Z");
    expect(isFinal("2026-05-14", Date.parse("2026-05-15T20:00:00Z"))).toBe(
      false,
    );
    expect(isFinal("2026-05-14", Date.parse("2026-05-16T01:00:00Z"))).toBe(
      true,
    );
  });
});

describe("the season", () => {
  it("summarises many days without dividing by zero", () => {
    expect(summarize([]).overall).toBeNull();
    const days = Array.from({ length: 12 }, (_, i) => {
      const hit = i % 2 === 0;
      return gradeDay(
        {
          ...day([
            target(1, 35.5, -97.5, { score: 40 + i * 4 }),
            target(2, 40, -100),
          ]),
          day: `2026-05-${String(i + 1).padStart(2, "0")}`,
        },
        hit
          ? [
              rep("tornado", 35.5, -97.5),
              rep("tornado", 35.4, -97.4),
              rep("tornado", 35.6, -97.6),
            ]
          : [rep("hail", 44, -90, 2)],
        true,
      );
    });
    const s = summarize(days);
    expect(s.days).toBe(12);
    expect(s.hit.t1[1]).toBe(50);
    expect(s.score.reduce((n, b) => n + b.n, 0)).toBe(12);
    expect(s.outcomes.t1.reduce((n, o) => n + o.n, 0)).toBe(12);
    expect(s.torDays).toBe(6);
    expect(s.torCaught).toBe(6);
    expect(s.card.find((c) => c.id === "tornado")?.score).toBe(100);
    expect(s.best[0].grade).toBeGreaterThanOrEqual(s.worst[0].grade);
    expect(s.dist.reduce((n, d) => n + d.sev, 0)).toBeGreaterThan(0);
  });
});
