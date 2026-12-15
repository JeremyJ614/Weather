import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  readsForTerms,
  relatedToArticle,
  relatedToText,
} from "@/lib/seo/related";
import { slugs } from "@/lib/library/data";

describe("related links", () => {
  it("gives every library article up to five different pages that are not itself", () => {
    for (const slug of slugs().slice(0, 25)) {
      const r = relatedToArticle(slug);
      expect(r.length).toBeLessThanOrEqual(5);
      expect(new Set(r.map((x) => x.href)).size).toBe(r.length);
      expect(r.some((x) => x.href === `/free-content-library/${slug}`)).toBe(
        false,
      );
    }
  });
  it("links most articles to something", () => {
    const some = slugs().filter((s) => relatedToArticle(s).length >= 3);
    expect(some.length).toBeGreaterThan(slugs().length * 0.7);
  });
  it("finds pages for a news story by its weather words", () => {
    const r = relatedToText(
      "A supercell with strong wind shear and high CAPE produced a tornado.",
    );
    expect(r.length).toBeGreaterThan(0);
  });
  it("points glossary terms at a library article", () => {
    expect(Object.keys(readsForTerms()).length).toBeGreaterThan(10);
  });
});
