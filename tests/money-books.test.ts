import { describe, expect, it } from "vitest";
import { books, monthOf, plusMonths, type Sub } from "@/lib/billing/books";

const now = Date.parse("2026-12-24T18:00:00Z");
const t = (d: string) => Date.parse(`${d}T18:00:00Z`);
const sub = (o: Partial<Sub>): Sub => ({
  from: t("2026-06-10"),
  to: null,
  live: true,
  cents: 800,
  every: "month",
  gift: false,
  renews: t("2027-01-10"),
  ...o,
});

describe("the Money room's books", () => {
  it("splits a month into plans, gifts and the rest, and takes off refunds and fees", () => {
    const b = books(
      {
        moves: [
          { at: t("2026-12-02"), cents: 800, fee: 53 },
          { at: t("2026-12-03"), cents: 2500, fee: 103 },
          { at: t("2026-12-05"), cents: 300, fee: 39 },
          { at: t("2026-12-06"), cents: -300, fee: 0 },
        ],
        paid: [{ at: t("2026-12-02"), cents: 800, gift: false }],
        gifts: [{ at: t("2026-12-03"), cents: 2500 }],
        subs: [sub({ from: t("2026-12-02") })],
      },
      now,
    );
    const m = b.months.at(-1)!;
    expect(b.months).toHaveLength(12);
    expect(m).toMatchObject({
      key: "2026-12",
      plans: 800,
      gifts: 2500,
      other: 300,
      back: 300,
      fee: 195,
      net: 3105,
      gained: 1,
      lost: 0,
      total: 1,
    });
  });
  it("counts supporters back from today, those from before the first month included", () => {
    const b = books(
      {
        moves: [],
        paid: [],
        gifts: [],
        subs: [
          sub({ from: t("2024-01-05") }),
          sub({ from: t("2026-10-05") }),
          sub({ from: t("2026-10-06"), live: false, to: t("2026-11-20") }),
        ],
      },
      now,
    );
    const at = (k: string) => b.months.find((m) => m.key === k)!;
    expect(at("2026-09").total).toBe(1);
    expect(at("2026-10")).toMatchObject({ gained: 2, lost: 0, total: 3 });
    expect(at("2026-11")).toMatchObject({ gained: 0, lost: 1, total: 2 });
    expect(b.supporters).toBe(2);
  });
  it("puts a yearly plan's money in the month it renews, and spreads it in the monthly figure", () => {
    const b = books(
      {
        moves: [],
        paid: [],
        gifts: [],
        subs: [
          sub({}),
          sub({ every: "year", cents: 9600, renews: t("2027-03-15") }),
        ],
      },
      now,
    );
    expect(b.monthly).toBe(1600);
    expect(b.ahead.map((a) => [a.key, a.sure])).toEqual([
      ["2027-01", 800],
      ["2027-02", 800],
      ["2027-03", 10400],
      ["2027-04", 800],
      ["2027-05", 800],
      ["2027-06", 800],
    ]);
  });
  it("carries the last three months' joining on, once there are two to go by", () => {
    const subs = ["2026-09-05", "2026-10-05", "2026-11-05"].map((d) =>
      sub({ from: t(d) }),
    );
    const b = books({ moves: [], paid: [], gifts: [], subs }, now);
    expect(b.trend).toBe(1);
    expect(b.ahead[0]).toMatchObject({ sure: 2400, likely: 3200 });
    expect(b.ahead[5].likely).toBe(2400 + 6 * 800);
    const one = books(
      {
        moves: [],
        paid: [],
        gifts: [],
        subs: [sub({ from: t("2026-12-20") })],
      },
      now,
    );
    expect(one.trend).toBeNull();
    expect(one.ahead[0].likely).toBe(one.ahead[0].sure);
  });
  it("is empty before the first payment", () => {
    const b = books({ moves: [], paid: [], gifts: [], subs: [] }, now);
    expect(b.empty).toBe(true);
    expect(b.monthly).toBe(0);
  });
  it("keeps months in Central time", () => {
    expect(monthOf(Date.parse("2027-01-01T03:00:00Z"))).toBe("2026-12");
    expect(plusMonths("2026-11", 3)).toBe("2027-02");
  });
});
