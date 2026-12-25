import { describe, expect, it } from "vitest";
import { seasonNames } from "@/lib/tropical/names";
import { quotes } from "@/lib/tv/quotes";
import { draws, weekOf } from "@/lib/tv/tarot";
import type { Period } from "@/lib/weather/types";

const day = (
  i: number,
  hi: number,
  lo: number,
  short: string,
  o: Partial<Period> = {},
): Period[] => {
  const at = new Date(Date.UTC(2026, 5, 1 + i, 12)).toISOString();
  const base = { name: "", pop: 0, wind: "5 mph", detail: "", ...o };
  return [
    { ...base, start: at, isDay: true, temp: hi, short },
    {
      ...base,
      start: at,
      isDay: false,
      temp: lo,
      short: /sunny/i.test(short) ? "Clear" : short,
    },
  ];
};

describe("The Weather Tarot", () => {
  const week = (f: (i: number) => Period[]) =>
    draws(weekOf(Array.from({ length: 7 }, (_, i) => f(i)).flat(), "UTC"));
  it("draws the card the week's weather asks for", () => {
    expect(week((i) => day(i, 72, 55, "Sunny"))[0].id).toBe("sun");
    expect(
      week((i) =>
        day(i, 80, 66, i < 3 ? "Severe Thunderstorms" : "Mostly Cloudy", {
          pop: 70,
        }),
      )[0].id,
    ).toBe("tower");
    expect(week((i) => day(i, 30, 18, "Snow Likely", { pop: 80 }))[0].id).toBe(
      "priestess",
    );
    expect(week((i) => day(i, 101, 79, "Sunny"))[0].id).toBe("strength");
    expect(
      week((i) => day(i, i < 3 ? 78 : 31, 40, "Partly Cloudy"))[0].id,
    ).toBe("wheel");
    expect(week((i) => day(i, 60, 48, "Partly Cloudy"))[0].id).toBe(
      "temperance",
    );
  });
  it("reads with the week's own numbers", () => {
    expect(
      week((i) => day(i, i === 2 ? 104 : 99, 79, "Sunny"))[0].text,
    ).toContain("104° on Wednesday");
  });
});

describe("Hurricane names", () => {
  const s = (name: string) => ({ name });
  it("marks a name missing from its later list as retired", () => {
    const r = seasonNames(
      "al",
      2024,
      ["Alberto", "Beryl", "Helene", "Milton"].map(s),
    );
    expect(r).toHaveLength(21);
    expect(r[1]).toMatchObject({ name: "Beryl", next: "Brianna" });
    expect(r.filter((x) => x.next).map((x) => x.name)).toEqual([
      "Beryl",
      "Helene",
      "Milton",
    ]);
    expect(r[2]).toEqual({ name: "Chris", storm: null });
  });
  it("uses this season's own list as it stands", () => {
    const r = seasonNames("al", 2026, [s("Arthur")]);
    expect(r[0].storm).toBeTruthy();
    expect(r[1]).toEqual({ name: "Bertha", storm: null });
    expect(seasonNames("ep", 2025, [])).toHaveLength(24);
  });
});

describe("Forecaster quotes", () => {
  const text = `000
FXUS01 KWBC 250800
PMDSPD

...Heavy snow will bury the high passes of the Cascades tonight...

A powerful storm will bring dangerous blizzard conditions to the 
northern Plains this weekend. 500 MB heights fall as a shortwave trough ejects with PWAT near 1.2 inches. This will be
brief.

&&

.AVIATION /12Z SATURDAY THROUGH WEDNESDAY/...
Strong gusty winds and heavy snow will close in on every airport by dawn.
$$
`;
  it("prefers whole, plain, strong sentences", () => {
    const q = quotes(text);
    expect(q).toContain(
      "A powerful storm will bring dangerous blizzard conditions to the northern Plains this weekend.",
    );
    expect(q).toContain(
      "Heavy snow will bury the high passes of the Cascades tonight.",
    );
    expect(q.join(" ")).not.toMatch(/airport|This will be/);
  });
});
