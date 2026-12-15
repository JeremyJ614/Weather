import { describe, expect, it } from "vitest";
import { cleanEdition, onlyFactNumbers } from "@/lib/times/check";

const page = (headline: string, body = "Hail to 2.75 inches.") =>
  JSON.stringify({
    headline,
    deck: "340 reports in all.",
    stories: [
      { kicker: "Storms", title: "12 tornado reports", body },
      {
        kicker: "Cold",
        title: "Bitter north",
        body: "It fell to -14 at Butte.",
      },
      { kicker: "Next", title: "Calmer today", body: "Quieter." },
    ],
  });
const facts = [12, 340, 2.75, -14];

describe("The SSWX Times", () => {
  it("prints a page whose numbers all come from the facts", () => {
    expect(
      cleanEdition(page("Hail rakes the Plains"), facts)?.stories,
    ).toHaveLength(3);
  });
  it("refuses an invented number", () => {
    expect(
      cleanEdition(page("Hail rakes the Plains", "Hail to 3.5 inches."), facts),
    ).toBeNull();
  });
  it("refuses words joined by dashes", () => {
    expect(cleanEdition(page("Hail-swept Plains"), facts)).toBeNull();
  });
  it("lets years and small counting words through", () => {
    expect(onlyFactNumbers("The 2 biggest since 2011", [])).toBe(true);
  });
});
