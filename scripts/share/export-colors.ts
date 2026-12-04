// Writes scripts/share/colors.json from the color registry: npx tsx scripts/share/export-colors.ts
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { hqColors } from "../../src/lib/share/hq-colors";

writeFileSync(
  join(__dirname, "colors.json"),
  JSON.stringify(hqColors(), null, 1) + "\n",
);
console.log("wrote scripts/share/colors.json");
