"use client";

import { Down } from "@/features/down/Down";
import { Wait } from "@/components/ui/Wait";
import { useState } from "react";
import { LivePill, useLive } from "@/features/live/Live";
import { useToday } from "@/lib/client/useToday";
import type { Colors } from "@/lib/colors/pick";
import type { LiveCopy } from "@/lib/pages/copy";
import type { ChaseDay } from "@/lib/chase/engine";
import { ChaseView, type Ledger } from "./ChaseView";

/**
 * Today's outlook as soon as it arrives; yesterday's is never shown as today's. Just after
 * midnight the edge can still hold yesterday's answer, so the day's own is asked for by date.
 */
export function ChaseLive({
  copy,
  colors,
}: {
  copy: LiveCopy<{ day: ChaseDay; ledger: Ledger }>;
  colors: Colors;
}) {
  const [url, setUrl] = useState(copy.url);
  const { data, at, state, from } = useLive({ ...copy, url });
  const today = useToday("", "America/Chicago");
  const dated = `${copy.url}?day=${today}`;
  const old = Boolean(data && today && data.day.day < today);
  if (old && url !== dated) setUrl(dated);
  // A phone whose own date is ahead still gets the newest there is.
  if (data && (!old || from === dated))
    return (
      <>
        <LivePill state={state} at={at} />
        <ChaseView day={data.day} ledger={data.ledger} colors={colors} />
      </>
    );
  if (state === "late")
    return (
      <Down
        who="Today's chase scan"
        note="The weather models it reads didn't load. It fills in as soon as they do."
        path={copy.url.split("?")[0]}
      />
    );
  return (
    <Wait
      as="map"
      h={440}
      say="Scanning the country for today's two best places to chase. The first look of the day can take up to a minute."
    />
  );
}
