import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { COLOR_FEEDS } from "@/lib/colors/cv";
import { catColors, SPC_PALETTES } from "@/lib/colors/spc";
import { edgeOf } from "@/features/maps/RiskArea";

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const files = walk("src").filter((f) => /\.tsx?$/.test(f));
const read = (f: string) => readFileSync(f, "utf8");

/** What adds the fingerprint: `inColors` itself, or a shared loader that calls it. */
const LOADERS = /inColors\(|useFeed[<(]|\bfeed[<(]|<GeoMap|cv=\$\{/;
/** Lists of addresses, each handed to the TV's `useFeed`. */
const LISTS = ["features/tv/scenes/index.ts", "video/outlookViews.ts"];

/** Feeds the owner's colors go into: a saved color must be a new address, or an old copy shows. */
describe("a saved color shows on the next load (bug 463)", () => {
  const routes = files
    .filter((f) => f.startsWith("src/app/api") && f.endsWith("route.ts"))
    .filter((f) => read(f).includes('colors/server"'))
    .map((f) => `/${relative("src/app", f).replace(/\/route\.ts$/, "")}`);

  it("knows every feed that answers in the saved colors", () => {
    expect(routes.length).toBeGreaterThan(15);
    expect(routes.filter((r) => !COLOR_FEEDS.test(r))).toEqual([]);
  });
  it("asks for each of them with the colors' fingerprint", () => {
    const bad = files
      .filter((f) => !f.startsWith("src/app/api") && !f.endsWith("cv.ts"))
      .filter((f) => !LISTS.some((l) => f.endsWith(l)))
      .flatMap((f) => {
        const s = read(f).replace(/\/\*[\s\S]*?\*\//g, "");
        const used = routes.filter((r) =>
          new RegExp(`["'\`]${r}(?=[?"'\`$])`).test(s),
        );
        return used.length && !LOADERS.test(s)
          ? [`${f}: ${used.join(", ")}`]
          : [];
      });
    expect(bad).toEqual([]);
  });
});

describe("SPC colors", () => {
  it("gives gauges and badges the outlook's own colors, as saved", () => {
    expect(catColors(undefined)).toEqual(SPC_PALETTES.cat.map((l) => l.color));
    expect(catColors({ "spc:cat:2": "#123456" })[2]).toBe("#123456");
  });
  it("edges an area in a stronger shade: light colors deepen, dark ones brighten", () => {
    const sum = (rgb: string) =>
      rgb.match(/\d+/g)!.reduce((t, n) => t + Number(n), 0);
    expect(sum(edgeOf("#fde047"))).toBeLessThan(0xfd + 0xe0 + 0x47);
    expect(sum(edgeOf("#191970"))).toBeGreaterThan(0x19 + 0x19 + 0x70);
  });
});
