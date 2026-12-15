import { describe, expect, it } from "vitest";
import { drawnTerms } from "@/features/library/diagrams/Diagrams";
import { DIAGRAM_TERMS } from "@/features/library/diagrams/list";
import { TERMS } from "@/lib/glossary/terms";

describe("glossary diagrams", () => {
  it("list.ts names exactly the drawn terms, and each is a real term", () => {
    expect([...DIAGRAM_TERMS].sort()).toEqual(drawnTerms().sort());
    const real = new Set(TERMS.map((t) => t.term));
    for (const t of DIAGRAM_TERMS) expect(real.has(t), t).toBe(true);
    expect(DIAGRAM_TERMS.size).toBeGreaterThanOrEqual(40);
  });
});
