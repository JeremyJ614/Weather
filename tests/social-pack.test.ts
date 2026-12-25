import { describe, expect, it } from "vitest";
import { calm, captionOf, plain, statesIn } from "@/lib/social/caption";
import { DEFAULT_KIT, cleanKit, cleanTags, endOf } from "@/lib/social/kit";
import {
  cleanRecipe,
  endIn,
  hashOf,
  tvSrc,
  withEnd,
  type Recipe,
} from "@/lib/social/recipe";
import { cleanSpec } from "@/lib/social/jobs";

const base: Recipe = {
  scene: "hail-swath",
  fit: "facebook",
  kind: "video",
  max: true,
  secs: 10,
  brand: true,
  end: true,
  style: "",
  look: "",
  opts: { speed: "1", day: "2026-12-24" },
  place: null,
  days: 30,
  state: "US",
  view: null,
  server: true,
  pack: [],
  cover: false,
};

describe("brand kit", () => {
  it("falls back to the StormSync kit, piece by piece", () => {
    expect(cleanKit(null)).toEqual(DEFAULT_KIT);
    const k = cleanKit({
      accent: "red",
      corner: "middle",
      handle: "@Storm",
      end: { style: "bolt", secs: 99 },
      logo: "javascript:alert(1)",
    });
    expect(k.accent).toBe(DEFAULT_KIT.accent);
    expect(k.corner).toBe(DEFAULT_KIT.corner);
    expect(k.handle).toBe("@Storm");
    expect(k.end.style).toBe("bolt");
    expect(k.end.secs).toBe(DEFAULT_KIT.end.secs);
    expect(k.logo).toBe("");
  });
  it("adds the end card to videos only, and only when it is wanted", () => {
    expect(endOf(DEFAULT_KIT, "video")).toBe(DEFAULT_KIT.end.secs);
    expect(endOf(DEFAULT_KIT, "gif")).toBe(0);
    expect(endOf(DEFAULT_KIT, "video", false)).toBe(0);
  });
  it("tidies hashtags", () => {
    expect(cleanTags("storm, #NCwx  storm")).toBe("#storm #NCwx");
  });
});

describe("recipes", () => {
  it("come back from the database as they went in", () => {
    const r = {
      ...base,
      pack: ["story", "wide"] as Recipe["pack"],
      cover: true,
    };
    expect(cleanRecipe(JSON.parse(JSON.stringify(r)))).toEqual(r);
    expect(cleanRecipe({ scene: "../etc", fit: "facebook" })).toBeNull();
  });
  it("have one fingerprint whatever order the options were picked in", () => {
    const other = { ...base, opts: { day: "2026-12-24", speed: "1" } };
    expect(hashOf(other)).toBe(hashOf(base));
    expect(hashOf({ ...base, fit: "story" })).not.toBe(hashOf(base));
    expect(hashOf({ ...base, pack: ["story"] })).not.toBe(hashOf(base));
    expect(hashOf(base)).toMatch(/^[a-z0-9]{6,20}$/);
  });
  it("carry the end card to the server inside the page's address", () => {
    const src = withEnd(tvSrc(base), 2.5);
    expect(endIn(src)).toBe(2.5);
    expect(endIn(tvSrc(base))).toBe(0);
    const c = cleanSpec({
      ...base,
      src,
      secs: 20.5,
      label: "Hail",
      pack: crypto.randomUUID(),
      caption: "Words",
    });
    expect("spec" in c && [c.spec.secs, c.spec.caption]).toEqual([
      20.5,
      "Words",
    ]);
  });
});

describe("captions", () => {
  it("stop shouting but leave names alone", () => {
    expect(calm("THURSDAY to WEDNESDAY, DEC 24 · GFS model")).toBe(
      "Thursday to Wednesday, Dec 24 · GFS model",
    );
    expect(calm("TODAY'S SEVERE RISK IN TX")).toBe("Today's Severe Risk IN TX");
  });
  it("find the states on the page", () => {
    expect(statesIn("2.75 inch hail near Tulsa, OK and in Kansas")).toEqual([
      "OK",
      "KS",
    ]);
    expect(statesIn("Charleston, West Virginia")).toEqual(["WV"]);
    expect(statesIn("New York City")).toEqual([]);
  });
  it("say what the page says, ask something, and point home", () => {
    const c = captionOf({
      scene: {
        id: "hail-swath",
        name: "Hail Swath (video)",
        group: "Social videos",
        title: "Hail today",
      },
      words: {
        kick: "MRMS",
        title: "HAIL TODAY",
        sub: "Biggest: 2.75 inches near Tulsa, OK",
        lines: [],
      },
      kit: DEFAULT_KIT,
    });
    expect(c.texts).toHaveLength(3);
    expect(c.texts[0]).toContain("Biggest: 2.75 inches near Tulsa, OK");
    expect(c.texts[0]).toContain("weather.sswx.space");
    expect(c.tags).toEqual(
      expect.arrayContaining(["Hail", "OKwx", "StormSync"]),
    );
    expect(plain(c)).toMatch(/#Hail/);
  });
});
