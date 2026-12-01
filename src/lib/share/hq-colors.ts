import { GROUPS } from "@/lib/colors/registry";

/**
 * The app's ramps the high-quality renderer (`scripts/share/hq.py`) draws with, as written to
 * `scripts/share/colors.json` (`npx tsx scripts/share/export-colors.ts`). tests/hq-colors.test.ts
 * fails when the file falls behind the registry. The owner's saved colors are read at render time
 * and win over these.
 */
export const HQ_GROUPS = ["spc-cat", "sevenday-rain", "sevenday-snow"] as const;

export function hqColors() {
  return Object.fromEntries(
    HQ_GROUPS.map((id) => {
      const g = GROUPS.find((x) => x.id === id);
      if (!g) throw new Error(`no color group ${id}`);
      return [
        id,
        g.entries.map(({ key, label, def }) => ({ key, label, def })),
      ];
    }),
  );
}
