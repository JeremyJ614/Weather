import { describe, expect, it } from "vitest";
import { turnRows } from "@/lib/models/grib2";
import {
  between,
  frame,
  project,
  sees,
  spot,
  spanOf,
  unproject,
} from "@/features/newsroom/map/camera";
import { kept, tidy, timed } from "@/features/newsroom/kit/marks";
import { autoLayout } from "@/features/newsroom/studio/layouts";
import { rawAt } from "@/features/newsroom/studio/take";
import { alertKind, kindOf } from "@/lib/newsroom/story";
import { inchesSaid } from "@/lib/newsroom/words";
import {
  faster,
  fitted,
  fromLines,
  lengthOf,
  mmss,
  moved,
  planFor,
  PRESETS,
  readShow,
  trim,
} from "@/lib/newsroom/show";
import { boardOf } from "@/features/newsroom/boards";

describe("Newsroom", () => {
  it("turns every other row of an NBM grid the right way round", () => {
    const v = new Float32Array([1, 2, 3, 6, 5, 4, 7, 8, 9]);
    turnRows(v, 3);
    expect([...v]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("puts the place a camera looks at where the picture wants it", () => {
    const [x, y] = spot(-82.46, 35.32);
    const span = spanOf(300, 35.32);
    const flat = { x, y, span, tilt: 0, turn: 0 };
    expect(project(flat, x, y, 1920, 1080)).toEqual([960, 540, 1]);
    const [ax] = project({ ...flat, ox: 0.2, tilt: 30 }, x, y, 1920, 1080);
    expect(ax).toBeCloseTo(960 + 384);
    const [w, n, e, s] = sees(flat, 16 / 9);
    expect(w < x && e > x && n < y && s > y).toBe(true);
    const mid = between(flat, { ...flat, span: span * 4 }, 0.5);
    expect(mid.span).toBeGreaterThan(span);
    expect(mid.span).toBeLessThan(span * 4);
    expect(typeof frame).toBe("function");
  });

  it("knows what kind of weather a forecast or an alert is", () => {
    expect(kindOf("Chance Snow Showers")).toBe("snow");
    expect(kindOf("Slight Chance T-storms")).toBe("storm");
    expect(alertKind("Flood Advisory")).toBe("rain");
    expect(alertKind("Winter Storm Warning")).toBe("snow");
  });

  it("says amounts the way a person would", () => {
    expect(inchesSaid(0.5, "rain")).toMatch(/half an inch/);
    expect(inchesSaid(1, "snow")).toMatch(/an inch|one inch/);
  });

  it("only ever plans boards that exist", () => {
    const facts = [{ id: "wet", kind: "rain", weight: 90 }];
    for (const risk of [-1, 3])
      for (const snow of [false, true])
        for (const [b] of planFor({
          facts,
          alerts: 2,
          risk,
          low: 12,
          high: 97,
          snow,
        }))
          expect(boardOf(b), b).toBeTruthy();
    for (const p of PRESETS)
      for (const [b] of p.lines)
        expect(boardOf(b), `${p.id} ${b}`).toBeTruthy();
  });

  it("cuts a show to its time and keeps what matters", () => {
    const list = [
      "open",
      "headline",
      "now",
      "radar",
      "temps",
      "week",
      "almanac",
      "close",
    ].map((board) => ({ key: board, board, secs: 10 }));
    const off = trim(list, 60).map((x) => x.board);
    expect(off).toContain("almanac");
    expect(off).not.toContain("radar");
    expect(off).not.toContain("week");
    expect(80 - off.length * 10).toBeLessThanOrEqual(62);
    const plan = fromLines(list.map((x) => [x.board]));
    expect(fitted(plan, 0)).toHaveLength(plan.length);
    expect(fitted(plan, 30).map((x) => x.board)).toEqual(
      expect.arrayContaining(["radar", "week"]),
    );
  });

  it("offers a faster read only when that is enough", () => {
    expect(faster(64, 60, 150)).toBe(160);
    expect(faster(60, 60, 150)).toBe(0);
    expect(faster(90, 60, 150)).toBe(0);
  });

  it("gives a board the time its words need", () => {
    const [x] = fromLines([["radar"]]);
    const long = lengthOf(x, Array(50).fill("word").join(" "), 8, 150);
    expect(long).toBeGreaterThanOrEqual(20);
    expect(lengthOf({ ...x, secs: 6 }, "Any words at all.", 8, 150)).toBe(6);
    expect(mmss(75)).toBe("1:15");
    expect(moved(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
  });

  it("reads a kept show back and refuses anything else", () => {
    expect(readShow("nonsense")).toBeNull();
    const kept = readShow(
      JSON.stringify({ items: [{ board: "radar" }, { bad: 1 }], who: "Jay" }),
    );
    expect(kept?.items).toHaveLength(1);
    expect(kept?.who).toBe("Jay");
  });

  it("keeps what is drawn on a map on its spot, from any angle", () => {
    for (const cam of [
      { x: 0.27, y: 0.4, span: 0.03, tilt: 0 },
      { x: 0.27, y: 0.4, span: 0.03, tilt: 34 },
    ]) {
      const full = { turn: 0, ...cam } as Parameters<typeof unproject>[0];
      for (const [X, Y] of [
        [960, 540],
        [300, 800],
        [1500, 420],
      ]) {
        const at = unproject(full, X, Y, 1920, 1080);
        const [x, y] = project(full, at[0], at[1], 1920, 1080);
        expect(Math.abs(x - X)).toBeLessThan(0.5);
        expect(Math.abs(y - Y)).toBeLessThan(0.5);
      }
    }
    expect(kept([[960, 270]], undefined, 1920, 1080)).toEqual([[0.5, 0.25]]);
  });

  it("smooths a shaky line without moving its ends", () => {
    const line = Array.from({ length: 900 }, (_, i): [number, number] => [
      i * 2,
      300 + (i % 2 ? 3 : -3),
    ]);
    const out = tidy(line, 16);
    expect(out.length).toBeLessThan(80);
    expect(out[0]).toEqual(line[0]);
    expect(out[out.length - 1]).toEqual(line[899]);
  });

  it("gives marks with no time of their own one, in turn", () => {
    const m = { kind: "ring", map: false, ink: 0, pts: [] } as const;
    const at = timed([
      { ...m, pts: [], at: null },
      { ...m, pts: [], at: null },
    ]).map((x) => x.at);
    expect(at[0]).toBeGreaterThan(0);
    expect(at[1]!).toBeGreaterThan(at[0]!);
  });

  it("only stands the presenter in front of a map when the room is gone", () => {
    expect(autoLayout("temps", "green")).toBe("front");
    expect(autoLayout("temps", "room")).toBe("window");
    expect(autoLayout("week", "green")).toBe("two");
    expect(autoLayout("talk", "person")).toBe("full");
    expect(autoLayout("close", "green")).toBe("off");
  });

  it("finds the camera picture for any moment after boards were redone", () => {
    const c = { board: "temps", opt: {}, words: "" };
    const clips = [
      { ...c, key: "a", a: 1, b: 4 },
      { ...c, key: "b", a: 9, b: 12 },
    ];
    expect(rawAt({ clips }, 0)).toBe(1);
    expect(rawAt({ clips }, 2.5)).toBe(3.5);
    expect(rawAt({ clips }, 3.5)).toBe(9.5);
    expect(rawAt({ clips }, 99)).toBeGreaterThan(12);
  });
});
