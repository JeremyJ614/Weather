import { beforeEach, describe, expect, it } from "vitest";
import postcss from "postcss";
import textSize, { dial } from "../scripts/css/text-size.mjs";
import {
  chooseText,
  readText,
  TEXT_KEY,
  textBootScript,
} from "@/lib/device/text";

const run = async (css: string, from = "/x/src/app/a.module.css") =>
  (await postcss([textSize()]).process(css, { from })).css;

describe("text size dials", () => {
  it("raises small text to the floor and lets the member's size through", () => {
    expect(dial("9.5px")).toBe(
      "calc(max(9.5px, var(--tmin, 0px)) * var(--ts, 1))",
    );
    expect(dial("12px")).toBe("calc(12px * var(--ts, 1))");
    expect(dial("0.875rem")).toBe("calc(0.875rem * var(--ts, 1))");
    expect(dial("var(--text-xs)")).toBe("calc(var(--text-xs) * var(--ts, 1))");
  });

  it("leaves headings, inherited and flexible sizes alone", () => {
    for (const v of ["32px", "0", "0.8em", "inherit", "clamp(26px, 7vw, 40px)"])
      expect(dial(v)).toBeNull();
  });

  it("reads the short form, and never touches the video scenes", async () => {
    expect(await run(".a{font: 700 12px/1.2 var(--font-mono)}")).toContain(
      "font: 700 calc(12px * var(--ts, 1))/1.2 var(--font-mono)",
    );
    const css = ".a{font-size: 9px}";
    expect(await run(css, "/x/src/features/tv/Tv.module.css")).toBe(css);
  });

  describe("the member's choice", () => {
    beforeEach(() => {
      localStorage.clear();
      delete document.documentElement.dataset.text;
    });
    it("is on the page before anything is drawn", () => {
      chooseText("xl");
      delete document.documentElement.dataset.text;
      new Function(textBootScript)();
      expect(document.documentElement.dataset.text).toBe("xl");
      chooseText("std");
      expect(localStorage.getItem(TEXT_KEY)).toBeNull();
      expect(document.documentElement.dataset.text).toBeUndefined();
      expect(readText()).toBe("std");
    });
  });
});
