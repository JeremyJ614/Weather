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
    const weak = { cat: 1, torn: 0, hail: 5, wind: 5 };
    const sold = gradeDay(
      day([
        target(1, 35, -97, { score: 80, spc: weak }),
        target(2, 40, -100, { score: 70, spc: weak }),
      ]),
      [],
      true,
    );
    expect(sold.tag).toBe("Oversold a quiet day");
    expect(sold.grade).toBeLessThan(calm.grade);
    // With SPC at Enhanced too, the whole day underperformed: not the targets' fault.
    const flat = gradeDay(
      day([
        target(1, 35, -97, { score: 80 }),
        target(2, 40, -100, { score: 70 }),
      ]),
      [],
      true,
    );
    expect(flat.underperformed).toBe(true);
    expect(flat.tag).toBe("The atmosphere underperformed");
    expect(flat.grade).toBeGreaterThan(sold.grade);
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
    expect(order.score).toBe(40);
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

describe("A4 audit fixes", () => {
  it("puts cities in the right region", async () => {
    const { regionOf } = await import("@/lib/chase/grading");
    const at: [string, number, number, string][] = [
      ["Columbus OH", 39.96, -83.0, "mw"],
      ["Cincinnati OH", 39.1, -84.5, "mw"],
      ["Chicago", 41.88, -87.63, "mw"],
      ["St. Louis", 38.63, -90.2, "mw"],
      ["Minneapolis", 44.98, -93.27, "mw"],
      ["Pittsburgh", 40.44, -80.0, "ne"],
      ["Philadelphia", 39.95, -75.17, "ne"],
      ["Washington", 38.9, -77.04, "ne"],
      ["Richmond", 37.54, -77.43, "se"],
      ["Atlanta", 33.75, -84.39, "se"],
      ["Nashville", 36.16, -86.78, "ms"],
      ["Memphis", 35.15, -90.05, "ms"],
      ["Little Rock", 34.75, -92.29, "ms"],
      ["Dallas", 32.78, -96.8, "sp"],
      ["Kansas City", 39.1, -94.58, "cp"],
      ["Fargo", 46.88, -96.79, "np"],
      ["Denver", 39.74, -104.99, "west"],
    ];
    for (const [name, lat, lon, want] of at)
      expect(regionOf(lat, lon), name).toBe(want);
  });

  it("reads hail and wind in the right units", async () => {
    const { magnitude, weight } = await import("@/lib/chase/grading");
    expect(magnitude({ kind: "hail", mag: 50, unit: "MM" })).toBeCloseTo(
      1.97,
      2,
    );
    expect(magnitude({ kind: "hail", mag: 1.75, unit: "Inch" })).toBe(1.75);
    expect(magnitude({ kind: "wind", mag: 60, unit: "KTS" })).toBeCloseTo(
      69.05,
      1,
    );
    expect(magnitude({ kind: "wind", mag: 70, unit: "MPH" })).toBe(70);
    expect(magnitude({ kind: "wind", mag: null, unit: "" })).toBeNull();
    // 60 knots is a 69 mph gust (2.5), not a 60 mph one (1.5).
    expect(
      weight({
        kind: "wind",
        mag: magnitude({ kind: "wind", mag: 60, unit: "KTS" }),
      }),
    ).toBeGreaterThan(weight({ kind: "wind", mag: 60 }));
  });

  it("fades full credit for the country's best cluster instead of cutting it at 60 miles", () => {
    const rep = (lat: number, lon: number): Report =>
      ({
        kind: "tornado",
        type: "TORNADO",
        mag: null,
        unit: "",
        city: "",
        county: "",
        st: "OK",
        lat,
        lon,
        valid: "2026-05-14T22:30:00Z",
        remark: "",
        source: "",
      }) as Report;
    // A busy cluster near (35.5, -97.5); one target far from it (about 80 mi), one on it.
    const busy = Array.from({ length: 8 }, (_, i) =>
      rep(35.5 + i * 0.01, -97.5),
    );
    const cd = (lat: number): ChaseDay =>
      ({
        day: "2026-05-14",
        generated: "2026-05-14T16:40:00Z",
        quiet: false,
        spcTop: 4,
        candidates: 10,
        targets: [target(1, lat, -97.5), target(2, 29, -90)],
      }) as ChaseDay;
    const part = (g: ReturnType<typeof gradeDay>) =>
      g.parts.find((p) => p.id === "best")!.score!;
    const on = part(gradeDay(cd(35.5), busy, true));
    const mid = part(gradeDay(cd(36.65), busy, true)); // about 79 mi north
    const far = part(gradeDay(cd(38.5), busy, true)); // about 207 mi north
    expect(on).toBe(100);
    expect(mid).toBeLessThan(on);
    expect(mid).toBeGreaterThan(far);
  });

  it("holds the mode call to the same 50 miles as the score", () => {
    const rep = (
      lat: number,
      lon: number,
      kind: "hail" | "wind",
      mag: number,
    ): Report =>
      ({
        kind,
        type: kind === "hail" ? "HAIL" : "TSTM WND GST",
        mag,
        unit: kind === "hail" ? "Inch" : "MPH",
        city: "",
        county: "",
        st: "OK",
        lat,
        lon,
        valid: "2026-05-14T22:30:00Z",
        remark: "",
        source: "",
      }) as Report;
    const t = target(1, 35.5, -97.5, {
      mode: { mode: "Supercell", flavor: "Classic", hailIn: 2, notes: [] },
    });
    const day = {
      day: "2026-05-14",
      generated: "2026-05-14T16:40:00Z",
      quiet: false,
      spcTop: 4,
      candidates: 10,
      targets: [t, target(2, 29, -90)],
    } as ChaseDay;
    // 2 inch hail about 80 miles away used to count as a supercell hit (100 mile test).
    const far = gradeDay(day, [rep(36.65, -97.5, "hail", 2)], true);
    expect(far.targets[0].modeHit).toBe(false);
    const near = gradeDay(day, [rep(35.55, -97.5, "hail", 2)], true);
    expect(near.targets[0].modeHit).toBe(true);
  });

  it("judges the whole path of the day, not only the first targets against the last", () => {
    const look = (at: string, places: [string, number, number][]) => ({
      at,
      picks: places.map(([place, lat, lon]) => ({
        place,
        lat,
        lon,
        score: 60,
        cat: 4,
        torn: 5,
        cape: 2000,
        srh: 200,
        shear: 45,
        storms: 50,
        peak: "2026-05-14T22:00:00Z",
        dew: 66,
        stp: 2,
        bust: 20,
        mode: "Discrete supercells",
      })),
      moves: [] as {
        from: number;
        mi: number;
        dir: string;
        moved: boolean;
        left: null;
        why: string;
      }[],
    });
    const move = (from: number, moved: boolean) => ({
      from,
      mi: moved ? 150 : 0,
      dir: "E",
      moved,
      left: null,
      why: "",
    });
    const a = look("2026-05-14T13:00:00Z", [["near Enid, OK", 36, -98]]);
    const b = look("2026-05-14T17:10:00Z", [["near Tulsa, OK", 36, -95]]);
    b.moves = [move(0, true)];
    const c = look("2026-05-14T20:10:00Z", [["near Enid, OK", 36, -98]]);
    c.moves = [move(0, true)];
    const t = target(1, 36, -98, { place: "near Enid, OK" });
    const note = (reports: Report[], scans: (typeof a)[]) =>
      gradeDay(day([t], { scans }), reports, true).parts.find(
        (p) => p.id === "adjust",
      )!;
    // Away and back in time for the tornado: the trip out cost nothing, the one back caught it.
    const back = note([rep("tornado", 36.1, -98)], [a, b, c]);
    expect(back.note).toBe(
      "Retargeted twice (12:10 PM and 3:10 PM CT): 1 paid off, 1 made no difference.",
    );
    expect(back.score).toBeGreaterThanOrEqual(80);
    // The midday target was the one with the tornado: leaving it is what the day pays for.
    const left = note([rep("tornado", 36.1, -95)], [a, b, c]);
    expect(left.note).toBe(
      "Retargeted twice (12:10 PM and 3:10 PM CT): 1 made no difference, 1 would have been better left alone.",
    );
    expect(left.score).toBeLessThan(80);
    // One move, to the tornado.
    const paid = gradeDay(
      day([target(1, 36, -95, { place: "near Tulsa, OK" })], {
        scans: [a, b],
      }),
      [rep("tornado", 36.1, -95)],
      true,
    ).parts.find((p) => p.id === "adjust")!;
    expect(paid.note).toBe(
      "Retargeted at 12:10 PM CT (Enid, OK to Tulsa, OK): the move paid off.",
    );
    expect(paid.score).toBe(100);
  });
});
