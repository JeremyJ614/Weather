import { describe, expect, it } from "vitest";
import {
  EMPTY,
  advance,
  fresh,
  type Check,
  type Health,
} from "@/lib/ops/feedwatch";
import { tileVerdict } from "@/lib/radar/health";

const c = (id: string, ok: boolean): Check => ({
  id,
  label: id,
  ok,
  ms: 10,
  detail: ok ? "fine" : "down",
});
const T = (min: number) => new Date(Date.UTC(2026, 11, 8, 0, min));

describe("feed watch alerts", () => {
  it("stays quiet for one or two failures, speaks on the third", () => {
    let h: Health = EMPTY;
    const alerts: number[] = [];
    for (let k = 0; k < 4; k++) {
      const r = advance(h, [c("iem", false), c("gfs", true)], T(k * 10));
      alerts.push(r.alertNow.length);
      h = r.next;
    }
    expect(alerts).toEqual([0, 0, 1, 0]);
    expect(h.fails.iem).toBe(4);
    expect(h.fails.gfs).toBe(0);
  });

  it("reminds after six hours of staying down, not before", () => {
    let h: Health = EMPTY;
    for (let k = 0; k < 3; k++)
      h = advance(h, [c("iem", false)], T(k * 10)).next;
    expect(Object.keys(h.alerted)).toEqual(["iem"]);
    const soon = advance(h, [c("iem", false)], T(5 * 60));
    expect(soon.alertNow).toHaveLength(0);
    const late = advance(h, [c("iem", false)], T(6 * 60 + 30));
    expect(late.alertNow).toHaveLength(1);
  });

  it("says it's back, once", () => {
    let h: Health = EMPTY;
    for (let k = 0; k < 3; k++)
      h = advance(h, [c("iem", false)], T(k * 10)).next;
    const up = advance(h, [c("iem", true)], T(40));
    expect(up.recovered.map((x) => x.id)).toEqual(["iem"]);
    expect(advance(up.next, [c("iem", true)], T(50)).recovered).toHaveLength(0);
  });

  it("keeps a bounded history and knows when a verdict is fresh", () => {
    let h: Health = EMPTY;
    for (let k = 0; k < 400; k++) h = advance(h, [c("a", true)], T(k)).next;
    expect(h.history.length).toBe(300);
    expect(fresh(h, Date.parse(h.at) + 60_000)).toBe(true);
    expect(fresh(h, Date.parse(h.at) + 10 * 60_000)).toBe(false);
    expect(fresh(null, 0)).toBe(false);
  });
});

describe("radar tile verdict", () => {
  it("calls a feed good once tiles arrive, bad when none do", () => {
    expect(tileVerdict(3, 1, 2000)).toBe("ok");
    expect(tileVerdict(0, 0, 3000)).toBe("wait");
    expect(tileVerdict(0, 4, 3000)).toBe("bad");
    expect(tileVerdict(0, 0, 11_000)).toBe("bad");
    expect(tileVerdict(2, 14, 12_000)).toBe("bad");
    expect(tileVerdict(5, 3, 12_000)).toBe("ok");
  });
});
