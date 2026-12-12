import { describe, expect, it } from "vitest";
import { cstDate, cstWhere } from "@/lib/history/cst";

describe("SPC dates", () => {
  it("dates a tornado by Central Standard Time, as SPC's database does", () => {
    // Rolling Fork EF4: 00:57 UTC March 25, 2023 is 6:57 PM CST on March 24.
    expect(cstDate(Date.UTC(2023, 2, 25, 0, 57))).toBe("2023-03-24");
    expect(cstDate(Date.UTC(2023, 2, 25, 6, 0))).toBe("2023-03-25");
    expect(cstDate(Date.UTC(2023, 2, 25, 5, 59))).toBe("2023-03-24");
    expect(cstDate(Date.UTC(2024, 0, 1, 3, 0))).toBe("2023-12-31");
  });
  it("asks the survey for the same window", () => {
    expect(cstWhere("2025-04-01", "2025-05-01")).toBe(
      "stormdate >= timestamp '2025-04-01 06:00:00' AND stormdate < timestamp '2025-05-01 06:00:00'",
    );
  });
});
