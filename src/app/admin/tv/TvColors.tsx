"use client";

import { useMemo, useState } from "react";
import type { Group } from "@/lib/colors/registry";
import { GroupForm } from "@/app/admin/colors/GroupForm";
import { input } from "./parts";
import s from "./TvAdmin.module.css";

/**
 * Admin → Weather Center TV → Colors (Fix list #44, 3rd round): every color the TV paints, in
 * one place. The same colors as Map & data colors, so a warning's color matches on the TV and on
 * the site's maps; the TV's own groups change only the TV. Saved colors reach every TV within a
 * few minutes.
 */
export function TvColors({
  groups,
  current,
}: {
  groups: Group[];
  current: Record<string, string>;
}) {
  const [find, setFind] = useState("");
  const hits = useMemo(() => {
    const q = find.trim().toLowerCase();
    if (q.length < 2) return [];
    return groups
      .flatMap((g) =>
        g.entries
          .filter((e) => e.label.toLowerCase().includes(q))
          .map((e) => ({ g, e })),
      )
      .slice(0, 12);
  }, [find, groups]);
  const open = (id: string) => {
    const el = document.getElementById(`grp-${id}`);
    const d = el?.querySelector("details");
    if (d) d.open = true;
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <section className="panel grid grid-cols-[minmax(0,1fr)] gap-3 p-4">
        <p className="text-sm text-muted">
          Every color the TV paints. Warnings are the National Weather
          Service&apos;s standard colors until you change them (a Flash Flood
          Warning is dark red, a Flood Warning green); a warning color you
          change here changes on the site&apos;s maps too. The groups starting
          with TV change only the TV. Pictures from NWS and NASA (satellite,
          winter impacts, snow totals) keep their own colors so their legends
          match.
        </p>
        <input
          className={input}
          placeholder="Find a color (flood, sunrise, ticker…)"
          value={find}
          onChange={(e) => setFind(e.target.value)}
        />
        {hits.length > 0 && (
          <div className={s.hits}>
            {hits.map(({ g, e }) => (
              <button key={e.key} type="button" onClick={() => open(g.id)}>
                <i style={{ background: current[e.key] ?? e.def }} />
                <b>{e.label}</b>
                <small>{g.label}</small>
              </button>
            ))}
          </div>
        )}
        {find.trim().length >= 2 && !hits.length && (
          <p className="text-sm text-muted">No TV color by that name.</p>
        )}
      </section>
      {groups.map((g) => (
        <div key={g.id} id={`grp-${g.id}`} className={s.anchor}>
          <GroupForm group={g} current={current} />
        </div>
      ))}
    </div>
  );
}
