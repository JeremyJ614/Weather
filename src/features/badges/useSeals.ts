"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePlaces } from "@/features/location/usePlaces";
import { rpcDirect } from "@/lib/supabase/direct";
import { tidy, type Sealed } from "./globe/sealed";
import type { SealPlace } from "./globe/seal";

type Award = { id: string; at: string; storm?: unknown };

/**
 * The weather each award was earned in. Awards that have none yet get theirs now, once, and it
 * is kept with the award for good: the ones given on this visit from where the member is, older
 * ones from the city on their profile.
 */
export function useSeals(
  awards: Award[],
  o: {
    /** "Dayton, OH" from the profile. */
    home: string | null;
    fresh: string[];
    /** Off when an admin is looking at somebody else's profile. */
    on: boolean;
  },
) {
  const { active } = usePlaces();
  const [now, setNow] = useState<Record<string, Sealed>>({});
  const kept = useMemo(
    () =>
      Object.fromEntries(
        awards.flatMap((a) => {
          const s = tidy(a.storm);
          return s ? [[a.id, s]] : [];
        }),
      ) as Record<string, Sealed>,
    [awards],
  );
  const done = useRef(false);
  const { home, fresh, on } = o;
  const todo = awards.some((a) => !kept[a.id]);
  const here: SealPlace | null = active && {
    label: active.label,
    lat: active.lat,
    lon: active.lon,
  };
  const spot = here ? JSON.stringify(here) : "";
  useEffect(() => {
    if (!on || !todo || done.current || (!spot && !home)) return;
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      done.current = true;
      try {
        const { sealAll, findPlace } = await import("./globe/seal");
        const at = spot ? (JSON.parse(spot) as SealPlace) : null;
        const city = home ? await findPlace(home, ctl.signal) : null;
        const left = awards.filter((a) => !kept[a.id]);
        const first = left.filter((a) => fresh.includes(a.id));
        const older = left.filter((a) => !fresh.includes(a.id));
        for (const [list, place] of [
          [first, at ?? city],
          [older, city ?? at],
        ] as const) {
          if (!list.length || !place) continue;
          const got = await sealAll(list, place, ctl.signal);
          if (!got.size) continue;
          setNow((x) => ({ ...x, ...Object.fromEntries(got) }));
          // One that doesn't get through is sealed on the next visit, from the same hour.
          await Promise.all(
            [...got].map(([id, storm]) =>
              rpcDirect("seal_badge", { p_badge: id, p_storm: storm }),
            ),
          );
        }
      } catch {
        // Left as they are; the next visit tries again.
        if (ctl.signal.aborted) done.current = false;
      }
    }, 700);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [on, todo, spot, home, fresh, awards, kept]);
  return useMemo(() => ({ ...now, ...kept }), [now, kept]);
}
