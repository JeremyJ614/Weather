import { describe, expect, it } from "vitest";
import {
  DEFAULT_BOARDS,
  cleanBoards,
  reorder,
  stormy,
} from "@/features/dashboard/layout";

describe("dashboard boards", () => {
  it("storm day starts with the severe risk", () => {
    expect(DEFAULT_BOARDS.storm.order[0]).toBe("spc");
    expect(stormy("SLGT")).toBe(true);
    expect(stormy("MRGL")).toBe(false);
  });
  it("cleans junk back to defaults", () => {
    const b = cleanBoards({ mode: "nope", normal: { order: ["x"] } });
    expect(b.mode).toBe("auto");
    expect(b.normal.order.length).toBe(DEFAULT_BOARDS.normal.order.length);
  });
  it("reorders among the visible tiles", () => {
    const l = reorder(DEFAULT_BOARDS.normal, "pollen", 0);
    expect(l.order[0]).toBe("pollen");
    expect(new Set(l.order).size).toBe(l.order.length);
  });
});
