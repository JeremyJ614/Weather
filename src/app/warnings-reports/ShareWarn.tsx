"use client";

import { ShareStrip } from "@/features/share/ShareStrip";
import type { ReportKind } from "@/lib/warnings/reports";

/** One share card for the whole page: warnings and reports together, whichever tab is open. */
export function ShareWarn({ kinds }: { kinds: Record<ReportKind, string> }) {
  return (
    <div className="mb-3">
      <ShareStrip
        title="Warnings & Reports"
        file="sswx-warnings-reports"
        hint="Every active alert and the last 24 hours of storm reports on one map, with the counts, as a 2160-pixel picture."
        make={async (plain) =>
          (await import("@/features/share/pageCards")).warnReportsCard(
            {
              kindColor: kinds,
            },
            plain,
          )
        }
      />
    </div>
  );
}
