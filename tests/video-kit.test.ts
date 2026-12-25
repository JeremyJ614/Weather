import { describe, expect, it } from "vitest";
import { skyOf } from "@/features/tv/scenes/video/icons";

describe("skyOf", () => {
  it("names a symbol for a forecast phrase", () => {
    expect(skyOf("Sunny")).toBe("clear");
    expect(skyOf("Clear", false)).toBe("night");
    expect(skyOf("Mostly Sunny")).toBe("partly");
    expect(skyOf("Partly Cloudy", false)).toBe("night");
    expect(skyOf("Cloudy")).toBe("cloudy");
    expect(skyOf("Showers And Thunderstorms Likely")).toBe("storm");
    expect(skyOf("Chance Rain Showers")).toBe("rain");
    expect(skyOf("Light Snow")).toBe("snow");
    expect(skyOf("Freezing Rain")).toBe("mix");
    expect(skyOf("Patchy Fog")).toBe("fog");
    expect(skyOf("Breezy")).toBe("wind");
  });
});

import { SCENES } from "@/features/tv/scenes";

describe("social-only scenes", () => {
  it("are Social videos, off by default and clips with a length", () => {
    const list = SCENES.filter((d) => d.social);
    expect(list.map((d) => d.id)).toEqual(
      expect.arrayContaining([
        "vid-yesterday",
        "vid-week-ahead",
        "vid-three-day-risk",
      ]),
    );
    for (const d of list) {
      expect(["Social videos", "Social posters", "Social 3D films"]).toContain(
        d.group,
      );
      expect(d.off).toBe(true);
      expect(d.clip).toBeTruthy();
    }
  });
});
