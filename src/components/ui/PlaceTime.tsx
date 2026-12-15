"use client";

import { useSyncExternalStore } from "react";
import { inZone, yourTime } from "@/lib/time/zones";

const none = () => () => {};
/** The viewer's own zone; empty on the server so the first paint matches. */
const viewerZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const useViewerZone = () => useSyncExternalStore(none, viewerZone, () => "");

/**
 * A time in the place's own zone with the zone's name (W5-32), and, when the viewer is somewhere
 * else, their own time in a small second line so nobody reads a Central time as their own.
 */
export function PlaceTime({
  iso,
  zone,
  weekday = false,
  yours = true,
  className,
}: {
  iso: string;
  zone: string;
  weekday?: boolean;
  /** Add "your time" when the viewer's zone shows a different clock. */
  yours?: boolean;
  className?: string;
}) {
  const mine = useViewerZone();
  const here = inZone(iso, zone, { weekday });
  if (!here) return null;
  const other = yours ? yourTime(iso, zone, mine, { weekday }) : "";
  return (
    <time dateTime={iso} className={className}>
      {here.text} {here.abbr}
      {other && (
        <small
          style={{
            display: "block",
            fontSize: "0.85em",
            opacity: 0.75,
            fontWeight: 400,
          }}
        >
          {other} your time
        </small>
      )}
    </time>
  );
}

/** A span of time in one zone: "Wed, 3:45 PM – 5:30 PM CDT", with the viewer's span when it differs. */
export function PlaceTimeRange({
  from,
  to,
  zone,
  weekday = true,
  className,
}: {
  from: string;
  to: string;
  zone: string;
  weekday?: boolean;
  className?: string;
}) {
  const mine = useViewerZone();
  const a = inZone(from, zone, { weekday });
  const b = inZone(to, zone, { weekday });
  if (!a || !b) return null;
  const x = yourTime(from, zone, mine, { weekday });
  const y = yourTime(to, zone, mine, { weekday });
  return (
    <span className={className}>
      <time dateTime={from}>{a.text}</time> –{" "}
      <time dateTime={to}>{b.text}</time> {b.abbr}
      {x && y && (
        <small
          style={{
            display: "block",
            fontSize: "0.85em",
            opacity: 0.75,
            fontWeight: 400,
          }}
        >
          {x} – {y} your time
        </small>
      )}
    </span>
  );
}
