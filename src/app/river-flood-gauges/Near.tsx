"use client";

import { Down } from "@/features/down/Down";
import { Wait } from "@/components/ui/Wait";
import { useEffect, useState } from "react";
import { usePlaces } from "@/features/location/usePlaces";
import { awayFrom, compassWord } from "@/lib/lightning/around";
import type { Gauge } from "@/lib/rivers/data";
import { Detail } from "./Detail";
import { Head } from "./Head";
import { placeOf, type Paint } from "./words";
import s from "./Rivers.module.css";

/** Your rivers: the nearest gauge opened in full, the next ones a tap away. */
export function Near({ c }: { c: Paint }) {
  const { active } = usePlaces();
  const key = active ? `${active.lat},${active.lon}` : "";
  const [res, setRes] = useState<{
    key: string;
    d: (Gauge & { miles: number })[] | "error";
  } | null>(null);
  const [open, setOpen] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!active) return;
    let live = true;
    fetch(`/api/rivers/near?lat=${active.lat}&lon=${active.lon}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((x) => live && setRes({ key, d: x.gauges }))
      .catch(() => live && setRes({ key, d: "error" }));
    return () => {
      live = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- key is the place
  if (!active)
    return (
      <p className={s.card}>
        Set your location at the top of the page to see the rivers nearest you.
      </p>
    );
  const d = res?.key === key ? res.d : null;
  if (!d)
    return (
      <Wait
        as="list"
        h={264}
        say={`Finding the rivers near ${active.label}…`}
      />
    );
  if (d === "error")
    return (
      <Down
        who="The river gauge service"
        note="River levels near you fill in when it does."
      />
    );
  if (!d.length)
    return (
      <p className={s.card}>
        No river gauge within 75 miles of {active.label}.
      </p>
    );
  return (
    <ol className={s.rivers}>
      {d.map((g, i) => {
        const on = open === undefined ? i === 0 : open === g.id;
        const way = awayFrom([active.lat, active.lon], g.lat, g.lon);
        return (
          <li key={g.id}>
            <section
              className={s.river}
              style={{ ["--c" as string]: c(g.level) }}
            >
              <button
                type="button"
                className={s.rowBtn}
                aria-expanded={on}
                onClick={() => setOpen(on ? null : g.id)}
              >
                <Head
                  g={g}
                  c={c}
                  sub={`${placeOf(g)} · ${g.miles < 1 ? "under a mile away" : `${g.miles} mi ${compassWord(way.bearing)}`}`}
                />
              </button>
              {on && <Detail g={g} c={c} />}
            </section>
          </li>
        );
      })}
    </ol>
  );
}
