import { readdirSync, readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { brew } from "@/features/badges/globe/brew";
import {
  isScene,
  sceneFor,
  STOCK,
  stockPicture,
} from "@/features/badges/globe/pick";
import { SCENES, type SceneId } from "@/features/badges/globe/scene";
import { inArchive, sealFrom, weatherUrl } from "@/features/badges/globe/seal";
import { tidy, type Sealed } from "@/features/badges/globe/sealed";
import { lightWords, skyWords, windWords } from "@/features/badges/globe/words";
import { BADGE_ICON_NAMES } from "@/lib/badge-icons";

const clear: Sealed = {
  v: 1,
  at: "2026-10-16T17:12:07Z",
  place: "Dayton, OH",
  sun: 38,
  moon: [-18, 210, 0.2],
  code: 0,
  temp: 66,
  cloud: 4,
  rain: 0,
  snow: 0,
  wind: 5,
  gust: 9,
  dir: 190,
};
const make = (scene: SceneId, sealed?: Sealed | null, seed = "a") =>
  brew({ scene, tier: STOCK[scene][0], seed, sealed });

describe("Storm in Glass", () => {
  it("gives every badge in the database a globe, and every globe both of its pictures", () => {
    const sql = readdirSync("supabase/migrations")
      .map((f) => readFileSync(`supabase/migrations/${f}`, "utf8"))
      .join("\n");
    const seeds = [
      ...sql.matchAll(/\('([a-z]+(?:-[a-z]+)*)',\s*'[^']+',\s*'[^']/g),
    ]
      .map((m) => m[1])
      .filter((k) => isScene(k));
    expect(seeds.length).toBeGreaterThan(20);
    for (const id of Object.keys(SCENES) as SceneId[]) {
      expect(STOCK[id], id).toBeTruthy();
      expect(existsSync(`public/badges/v1/${id}.webp`), id).toBe(true);
      expect(existsSync(`public/badges/v1/${id}-s.webp`), id).toBe(true);
    }
  });

  it("finds a globe for any badge the owner makes, by its icon", () => {
    for (const icon of BADGE_ICON_NAMES)
      expect(isScene(sceneFor({ name: "x", icon, rarity: "rare" })), icon).toBe(
        true,
      );
    // His own pick wins over the badge's own, which wins over the icon.
    const b = { name: "x", icon: "Radar", rarity: "rare" };
    expect(sceneFor(b)).toBe("pocket-radar");
    expect(sceneFor({ ...b, auto_key: "champion" })).toBe("champion");
    expect(sceneFor({ ...b, auto_key: "champion", scene: "ironman" })).toBe(
      "ironman",
    );
    expect(sceneFor({ ...b, scene: "not-a-scene" })).toBe("pocket-radar");
  });

  it("uses the picture that came with the app only while name and tier still fit it", () => {
    const b = { name: "Champion", icon: "Crown", rarity: "legendary" };
    expect(stockPicture(b)).toBe("/badges/v1/champion.webp");
    expect(stockPicture(b, true)).toBe("/badges/v1/champion-s.webp");
    expect(stockPicture({ ...b, name: "King" })).toBeNull();
    expect(stockPicture({ ...b, rarity: "epic" })).toBeNull();
  });

  it("brews the same storm for the same award, and another for another", () => {
    const a = make("storm-chaser", clear, "one");
    expect(make("storm-chaser", clear, "one")).toEqual(a);
    expect(make("storm-chaser", clear, "two").u.uS).not.toEqual(a.u.uS);
  });

  it("keeps every scene inside what a phone's shader can hold", () => {
    for (const id of Object.keys(SCENES) as SceneId[])
      for (const w of [null, clear, { ...clear, code: 99, rain: 20 }]) {
        const b = make(id, w);
        const n = Object.values(b.lists).reduce((s, l) => s + l.length / 4, 0);
        expect(n, id).toBeLessThan(190);
        for (const l of Object.values(b.lists))
          expect(l.every(Number.isFinite), id).toBe(true);
        for (const [k, v] of Object.entries(b.u))
          expect([v].flat().every(Number.isFinite), `${id} ${k}`).toBe(true);
      }
  });

  it("puts the real sky into the globe", () => {
    const dry = make("first-look", clear);
    expect(dry.on.RAINY ?? 0).toBe(0);
    expect(dry.on.SNOWY ?? 0).toBe(0);
    const rain = make("first-look", { ...clear, code: 63, rain: 4, cloud: 98 });
    expect(rain.on.RAINY).toBe(1);
    const snow = make("first-look", {
      ...clear,
      code: 73,
      snow: 1.5,
      temp: 25,
      cloud: 98,
    });
    expect(snow.on.SNOWY).toBe(1);
    const storm = make("first-look", {
      ...clear,
      code: 95,
      rain: 6,
      cloud: 95,
    });
    expect(storm.bolts.length).toBeGreaterThan(dry.bolts.length);
    const night = make("first-look", { ...clear, sun: -40 });
    expect(night.on.NIGHT).toBe(1);
  });
});

describe("the weather sealed with an award", () => {
  const p = { label: "Dayton, OH", lat: 39.76, lon: -84.19 };
  const hours = {
    time: ["2026-10-16T16:00", "2026-10-16T17:00"],
    weather_code: [3, 61],
    temperature_2m: [60.2, 61.6],
    cloud_cover: [90, 100],
    precipitation: [0, 1.24],
    snowfall: [0, 0],
    wind_speed_10m: [4, 8.6],
    wind_gusts_10m: [9, 17.2],
    wind_direction_10m: [180, 359.7],
  };

  it("takes the hour it was earned in, and is the same after a trip through the database", () => {
    const s = sealFrom(hours, "2026-10-16T17:12:07.482Z", p)!;
    expect(s).toMatchObject({
      at: "2026-10-16T17:12:07Z",
      code: 61,
      temp: 62,
      cloud: 100,
      rain: 1.24,
      wind: 9,
      gust: 17,
      dir: 360,
      place: "Dayton, OH",
    });
    // Early afternoon in October: the sun is well up.
    expect(s.sun).toBeGreaterThan(30);
    const back = JSON.parse(JSON.stringify(s, Object.keys(s).sort()));
    expect(JSON.stringify(tidy(back))).toBe(JSON.stringify(s));
  });

  it("waits when that hour isn't there yet", () => {
    expect(sealFrom(hours, "2026-10-16T18:02:00Z", p)).toBeNull();
    expect(
      sealFrom(
        { ...hours, temperature_2m: [60, null] },
        "2026-10-16T17:12:07Z",
        p,
      ),
    ).toBeNull();
  });

  it("turns away anything that isn't weather", () => {
    expect(tidy(null)).toBeNull();
    expect(tidy({ ...clear, sun: 400 })).toBeNull();
    expect(tidy({ ...clear, moon: "full" })).toBeNull();
    expect(tidy({ ...clear, at: "yesterday" })).toBeNull();
    expect(tidy({ ...clear, extra: "x" })).toEqual(clear);
  });

  it("asks the archive for old days and the forecast for new ones", () => {
    const now = Date.parse("2026-12-24T12:00:00Z");
    expect(inArchive("2026-10-16", now)).toBe(true);
    expect(inArchive("2026-12-23", now)).toBe(false);
    expect(weatherUrl("2026-10-16", p, true)).toContain(
      "https://archive-api.open-meteo.com/v1/archive?latitude=39.76&longitude=-84.19",
    );
    expect(weatherUrl("2026-12-23", p, false)).toContain(
      "https://api.open-meteo.com/v1/forecast?",
    );
  });

  it("says it in words", () => {
    expect(skyWords(clear)).toBe("Clear sky");
    expect(windWords(clear)).toBe("S 5 mph");
    expect(windWords({ wind: 1, dir: 20 })).toBe("Calm");
    expect(lightWords(clear)).toBe("Sun 38° up");
    expect(lightWords({ sun: -30, moon: [40, 180, 0.5] })).toBe("Full moon up");
    expect(lightWords({ sun: -30, moon: [-10, 180, 0.5] })).toBe("Dark night");
  });
});
