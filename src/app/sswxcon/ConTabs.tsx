"use client";

import { Down } from "@/features/down/Down";
import { Wait } from "@/components/ui/Wait";
import type { ReactNode } from "react";
import { BookOpen, Gauge, LineChart } from "lucide-react";
import { LivePill, useLive } from "@/features/live/Live";
import { HomeTabs } from "@/features/news/HomeTabs";
import type { LiveCopy } from "@/lib/pages/copy";
import type { National } from "@/lib/sswxcon/live";
import { ConView } from "./ConView";
import { LocalCard } from "./Local";
import { Ladder, Trend, type Snap } from "./Trend";

/** The score, its 48-hour trend and how it works; the page's copy first, then the score right now. */
export function ConTabs({
  copy,
  how,
}: {
  copy: LiveCopy<{ national: National; snaps: Snap[] }>;
  how: ReactNode;
}) {
  const { data, at, state } = useLive(copy);
  if (!data)
    return state === "late" ? (
      <Down
        who="The National Weather Service alert feed"
        note="There is no honest score to show without it."
        path="/api/sswxcon"
      />
    ) : (
      <Wait
        as="chart"
        h={420}
        say="Counting every active alert in the country…"
      />
    );
  const { national, snaps } = data;
  return (
    <>
      <LivePill state={state} at={at} />
      <HomeTabs
        variant="segment"
        label="SSWXCon"
        tabs={[
          {
            id: "con-now",
            label: "Now",
            icon: <Gauge aria-hidden />,
            panel: (
              <div className="grid gap-5">
                <ConView initial={national} />
                <LocalCard />
              </div>
            ),
          },
          {
            id: "con-trend",
            label: "Trend",
            icon: <LineChart aria-hidden />,
            panel: (
              <div className="grid gap-5">
                <Trend
                  snaps={snaps}
                  now={national.total}
                  bands={national.bands}
                />
                <Ladder total={national.total} bands={national.bands} />
              </div>
            ),
          },
          {
            id: "con-how",
            label: "How",
            icon: <BookOpen aria-hidden />,
            panel: how,
          },
        ]}
      />
    </>
  );
}
