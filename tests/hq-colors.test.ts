import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { hqColors } from "@/lib/share/hq-colors";

describe("high-quality share colors", () => {
  it("scripts/share/colors.json matches the registry (npx tsx scripts/share/export-colors.ts)", () => {
    const file = JSON.parse(
      readFileSync(join(__dirname, "../scripts/share/colors.json"), "utf8"),
    );
    expect(file).toEqual(hqColors());
  });
});
