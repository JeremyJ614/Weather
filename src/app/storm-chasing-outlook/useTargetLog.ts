import { useEffect, useState } from "react";
import { useViewer } from "@/features/account/useViewer";
import type { ChaseDay } from "@/lib/chase/engine";

/** The day with every look the scanner took, for admins; null for everyone else. */
export function useTargetLog(day: string, generated: string) {
  const { isAdmin } = useViewer();
  const [full, setFull] = useState<ChaseDay | null>(null);
  useEffect(() => {
    if (!isAdmin) return;
    let live = true;
    fetch(`/api/admin/target-log?day=${day}`)
      .then((r) => (r.ok ? (r.json() as Promise<ChaseDay | null>) : null))
      .then((d) => live && setFull(d))
      .catch(() => {});
    return () => {
      live = false;
    };
    // A newer scan of the same day has a new log.
  }, [isAdmin, day, generated]);
  return isAdmin && full?.day === day ? full : null;
}
