"use client";

import { useState } from "react";
import { LivePill, useLive } from "@/features/live/Live";
import { useToday } from "@/lib/client/useToday";
import type { Colors } from "@/lib/colors/pick";
import type { LiveCopy } from "@/lib/pages/copy";
import type { ChaseDay } from "@/lib/chase/engine";
import { ChaseView, type Ledger } from "./ChaseView";
import s from "./Chase.module.css";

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
      <p className="text-muted" role="status">
        Today&apos;s chase scan couldn&apos;t run right now. Try again in a few
        minutes.
      </p>
    );
  return (
    <div className="grid gap-4" role="status">
      <div className="h-96 animate-pulse rounded-2xl border border-line bg-surface" />
      <p className={s.scanning}>
        Scanning the country for today&apos;s two best places to chase. The
        first look of the day can take up to a minute.
      </p>
      <div className="h-72 animate-pulse rounded-2xl border border-line bg-surface" />
    </div>
  );
}
