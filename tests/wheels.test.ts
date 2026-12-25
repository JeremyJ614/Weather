import { describe, expect, it } from "vitest";
import {
  columnsFor,
  dayName,
  dayNo,
  daysIn,
  read,
  say,
  within,
  write,
  type Kind,
  type When,
} from "@/features/wheels/core";

const now: When = { y: 2026, mo: 11, d: 25, h: 15, mi: 40 };
const o = { min: "", max: "", step: 60, birthday: false, now };

describe("the date and time wheels", () => {
  it("reads and writes every kind of field without moving a day", () => {
    for (const [kind, v] of [
      ["date", "2026-12-25"],
      ["time", "00:05"],
      ["datetime-local", "2028-02-29T23:59"],
      ["month", "2011-04"],
    ] as [Kind, string][])
      expect(write(kind, read(kind, v)!)).toBe(v);
    expect(read("date", "")).toBeNull();
    expect(daysIn(2028, 1)).toBe(29);
    expect(dayName(dayNo(now))).toBe("Fri Dec 25");
  });
  it("shows twelve-hour time", () => {
    expect(say("time", { ...now, h: 0, mi: 5 })[0]).toBe("12:05 AM");
    expect(say("datetime-local", now)).toEqual([
      "Friday, December 25",
      "2026 · 3:40 PM",
    ]);
  });
  it("puts every date back on the rows it came from", () => {
    for (const kind of ["date", "time", "datetime-local", "month"] as Kind[]) {
      const cols = columnsFor(kind, now, o);
      let w: When = { y: 2026, mo: 0, d: 1, h: 0, mi: 0 };
      if (kind === "time") w = { ...now, h: 0, mi: 0 };
      const rows = cols.map((c) => c.find(now));
      cols.forEach((c, i) => {
        expect(c.rows[rows[i]]).toBeDefined();
        w = c.put(w, rows[i]);
      });
      expect(write(kind, w)).toBe(write(kind, now));
    }
    // One row down on the day wheel is the next day, and it stays there.
    const [day] = columnsFor("datetime-local", now, o);
    const next = day.put(now, day.find(now) + 1);
    expect([next.mo, next.d, day.find(next)]).toEqual([
      11,
      26,
      day.find(now) + 1,
    ]);
  });
  it("keeps noon and midnight straight when AM and PM turn", () => {
    const [, hour, , half] = columnsFor("datetime-local", now, o);
    expect(half.put({ ...now, h: 12 }, 0).h).toBe(0);
    expect(half.put({ ...now, h: 0 }, 1).h).toBe(12);
    expect(hour.put({ ...now, h: 12 }, 1).h).toBe(13);
    expect(hour.rows[0]).toBe("12");
  });
  it("holds to a field's limits and the month's last day", () => {
    const max = "2026-12-25";
    expect(within("date", { ...now, d: 31 }, "", max)).toMatchObject({
      why: "max",
      w: { d: 25 },
    });
    expect(
      within("date", { ...now, y: 2010 }, "2011-01-01", max),
    ).toMatchObject({
      why: "min",
      w: { y: 2011, mo: 0, d: 1 },
    });
    expect(within("date", { ...now, mo: 1, d: 31 }, "", max)).toMatchObject({
      why: null,
      w: { d: 28 },
    });
    const [, , year] = columnsFor("date", now, {
      ...o,
      min: "2011-01-01",
      max,
    });
    expect([year.rows[0], year.rows.at(-1)]).toEqual(["2011", "2026"]);
  });
  it("offers a birthday's years up to this one, and a field's own minutes", () => {
    const [, , year] = columnsFor(
      "date",
      { ...now, y: 1990 },
      { ...o, birthday: true },
    );
    expect(Number(year.rows[0])).toBeLessThan(1920);
    expect(year.rows.at(-1)).toBe("2026");
    const [, min] = columnsFor("time", now, { ...o, step: 900 });
    expect(min.rows).toEqual(["00", "15", "30", "45"]);
  });
});
