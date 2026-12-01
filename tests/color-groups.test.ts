import { describe, expect, it } from "vitest";
import { GROUPS } from "@/lib/colors/registry";

describe("color registry groups", () => {
  it("every group id is unique (Admin → Map & data colors keys its sections by id)", () => {
    const ids = GROUPS.map((g) => g.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });
});
