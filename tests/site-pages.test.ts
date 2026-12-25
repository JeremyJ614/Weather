import { describe, expect, it } from "vitest";
import {
  KINDS,
  MAX_BLOCKS,
  SLUG,
  SPEC,
  STARTS,
  blank,
  clean,
  filled,
  links,
  slugOf,
  words,
  type Block,
} from "@/lib/pages/blocks";

const MINE = "https://x.supabase.co/storage/v1/object/public/news/1/a.webp";
const can = {
  pic: (s: string) => s === MINE,
  icon: (n: string) => n === "Zap",
};

describe("the page builder's blocks", () => {
  it("keeps only known blocks and known fields", () => {
    const out = clean(
      [
        { t: "hero", id: "a1", title: "Hi", evil: "<script>", look: "nope" },
        { t: "script", id: "a2" },
        { t: "constructor" },
        "text",
        null,
      ],
      can,
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ t: "hero", id: "a1", title: "Hi" });
    expect(out[0]).not.toHaveProperty("evil");
    expect(out[0].look).toBe("glow");
  });
  it("refuses pictures from elsewhere, unsafe links and unknown icons", () => {
    const [b, c, d] = clean(
      [
        {
          t: "hero",
          pic: { src: "https://evil.example/a.png", alt: "" },
          links: [
            { label: "Bad", href: "javascript:alert(1)" },
            { label: "Good", href: "/radar" },
          ],
        },
        {
          t: "cards",
          items: [{ icon: "Bomb", title: "x", href: "data:text/html,x" }],
        },
        { t: "gallery", pics: [{ src: MINE, alt: "ok" }, { src: "x" }] },
      ],
      can,
    );
    expect(b.pic).toBeNull();
    expect(links(b.links)).toEqual([{ label: "Good", href: "/radar" }]);
    expect((c.items as { icon: string; href: string }[])[0]).toMatchObject({
      icon: "",
      href: "",
    });
    expect(d.pics).toEqual([{ src: MINE, alt: "ok" }]);
  });
  it("takes a YouTube link in any of its shapes, and nothing else", () => {
    const id = (v: string) => clean([{ t: "video", video: v }], can)[0].video;
    expect(id("https://youtu.be/dQw4w9WgXcQ?t=4")).toBe("dQw4w9WgXcQ");
    expect(id("https://vimeo.com/123")).toBe("");
  });
  it("holds the limits on length and number", () => {
    const many = Array.from({ length: 90 }, () => ({ t: "line" }));
    const out = clean(many, can);
    expect(out).toHaveLength(MAX_BLOCKS);
    expect(new Set(out.map((b) => b.id)).size).toBe(MAX_BLOCKS);
    const [n] = clean(
      [{ t: "numbers", items: Array(20).fill({ value: "9".repeat(99) }) }],
      can,
    );
    expect(n.items).toHaveLength(6);
    expect((n.items as { value: string }[])[0].value).toHaveLength(12);
  });
  it("comes out the same when cleaned twice", () => {
    const once = clean(
      KINDS.map((t) => blank(t)),
      can,
    );
    expect(once).toHaveLength(KINDS.length);
    expect(clean(once, can)).toEqual(once);
  });
  it("knows an empty block from one worth showing", () => {
    for (const t of KINDS) expect(filled(blank(t))).toBe(t === "line");
    const b = { ...blank("buttons"), links: [{ label: "Go", href: "" }] };
    expect(filled(b as Block)).toBe(false);
    expect(filled({ ...blank("quote"), text: "So it was." } as Block)).toBe(
      true,
    );
  });
  it("makes an address from any title", () => {
    expect(slugOf("  Storm School: Spring '27!  ")).toBe(
      "storm-school-spring-27",
    );
    expect(slugOf("Ñandú")).toBe("nandu");
    expect(slugOf("!!!")).toBe("");
    for (const t of ["A", "Tornado drill", "x".repeat(90)])
      expect(slugOf(t)).toMatch(SLUG);
  });
  it("finds a page's own words for its description", () => {
    expect(
      words([
        blank("line"),
        { ...blank("text"), md: "## Hi\nSee [the **map**](/radar)." } as Block,
      ]),
    ).toBe("Hi See the map.");
  });
  it("starts only with blocks that exist", () => {
    for (const s of STARTS) for (const t of s.of) expect(SPEC[t]).toBeTruthy();
  });
});
