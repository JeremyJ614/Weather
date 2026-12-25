import { describe, expect, it } from "vitest";
import type { Pen } from "@/features/weather/ink/brush";
import { SCENES } from "@/features/weather/ink/scenes";
import { KINDS, kindFor } from "@/features/weather/kinds";
import { dayShort } from "@/lib/weather/days";

describe("moving weather icons", () => {
  it("reads NWS wording", () => {
    expect(kindFor("Partly Cloudy", false)).toBe("partly-night");
    expect(kindFor("Partly Sunny", true)).toBe("partly-day");
    expect(kindFor("Mostly Cloudy", true)).toBe("mostly-cloudy-day");
    expect(kindFor("Cloudy", true)).toBe("cloudy");
    expect(kindFor("Chance Showers And Thunderstorms", true)).toBe(
      "tstorm-day",
    );
    expect(kindFor("Showers And Thunderstorms", false)).toBe("tstorm");
    expect(kindFor("Severe Thunderstorms", true)).toBe("severe");
    expect(kindFor("Rain And Snow Likely", true)).toBe("mix");
    expect(kindFor("Freezing Rain", true)).toBe("freezing-rain");
    expect(kindFor("Slight Chance Snow Showers", false)).toBe(
      "chance-snow-night",
    );
    expect(kindFor("Patchy Fog", true)).toBe("fog");
    expect(kindFor("Areas Of Smoke", true)).toBe("smoke");
    expect(kindFor("Breezy", true)).toBe("wind");
    expect(kindFor("Mostly Clear", false)).toBe("mostly-clear");
    expect(kindFor("Sunny", true)).toBe("clear-day");
    expect(kindFor("Clear", false)).toBe("clear-night");
  });
  it("names a holiday by its weekday", () => {
    expect(dayShort("2026-12-25T06:00:00-05:00")).toBe("Fri");
    expect(dayShort("2026-12-27T00:00:00-08:00")).toBe("Sun");
  });
  it("has at least 30 scenes", () => {
    expect(KINDS.length).toBeGreaterThanOrEqual(30);
  });
});

/** A canvas that only checks what it is told to draw. */
function paper() {
  let marks = 0;
  const check = (name: string, args: unknown[]) => {
    for (const a of args)
      if (typeof a === "number" && !Number.isFinite(a))
        throw new Error(`${name} was given ${a}`);
    if (name === "fill" || name === "fillRect") marks++;
  };
  const shade = { addColorStop: (k: number) => check("stop", [k]) };
  const g = new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) =>
      k in o
        ? o[k]
        : (...a: unknown[]) => {
            check(k, a);
            return k.startsWith("create") ? shade : undefined;
          },
    set: (o, k: string, v) => {
      o[k] = v;
      return true;
    },
  });
  return { g: g as unknown as Pen["g"], marks: () => marks };
}
describe("the hand-drawn set", () => {
  const c = Object.fromEntries(
    "sun hot moon cloud dark rain snow ice bolt fog wind smoke dust"
      .split(" ")
      .map((k) => [k, "#8899aa"]),
  ) as Pen["c"];
  it("draws every condition, at every size, all the way around its loop", () => {
    for (const k of KINDS)
      for (const fine of [true, false])
        for (let i = 0; i < 48; i += fine ? 1 : 7) {
          const p = paper();
          SCENES[k]({ g: p.g, t: i / 48, fine, w: 2.5, c });
          expect(p.marks(), k).toBeGreaterThan(3);
        }
  });
});
