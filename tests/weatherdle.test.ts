import { describe, expect, it } from "vitest";
import {
  briefFor,
  checkWord,
  joinHints,
  splitHints,
  WORDS,
} from "@/lib/weatherdle/words";

describe("Weatherdle words", () => {
  it("every listed word is playable and its hint doesn't give it away", () => {
    for (const w of WORDS) {
      expect(checkWord(w.word, w.hint, w.brief), w.word).toEqual(w);
      // The free hint is brief, and never the better one again.
      expect(w.brief.length, w.word).toBeLessThanOrEqual(34);
      expect(w.hint, w.word).not.toBe(w.brief);
    }
    expect(new Set(WORDS.map((w) => w.word)).size).toBe(WORDS.length);
  });

  it("cleans a suggested word and refuses bad ones", () => {
    expect(checkWord("Wall-Cloud", "A lowering under the base.")).toEqual({
      word: "WALLCLOUD",
      brief: "A cloud chasers look for",
      hint: "A lowering under the base.",
    });
    expect(checkWord("ab", "Too short a word.")).toBeNull();
    expect(checkWord("TORNADO", "A rotating column: a torn ado.")).toBeNull();
    expect(checkWord("HAIL", "")).toBeNull();
  });

  it("keeps the free hint apart from the better one", () => {
    // A free hint that names the word is replaced, never shown.
    const w = checkWord("BREEZE", "A light, gentle wind.", "A sea breeze")!;
    expect(w.brief).toBe("Something to do with wind");
    const stored = joinHints(w);
    // The database keeps hints of up to 200 characters.
    expect(
      joinHints(checkWord("FOG", "x".repeat(400), "y".repeat(90))!).length,
    ).toBeLessThanOrEqual(200);
    expect(splitHints(stored)).toEqual({ brief: w.brief, hint: w.hint });
    // A word stored before free hints existed still gets one.
    expect(splitHints("Balls of ice.", "HAIL")).toEqual({
      brief: "It can dent a car",
      hint: "Balls of ice.",
    });
    expect(briefFor("ZEPHYR", "Something light.")).toBe(
      "A word forecasters know well",
    );
  });
});
