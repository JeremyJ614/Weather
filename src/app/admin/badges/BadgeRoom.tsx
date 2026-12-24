"use client";

import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Globe, tierColor } from "@/features/badges/Globe";
import { RARITIES, type Badge } from "@/lib/badges";
import type { Colors } from "@/lib/colors/pick";
import { Workshop, type Page } from "./Workshop";
import s from "./Workshop.module.css";

/** Admin → Badges: every badge on its shelf, and the workshop where they are made. */
export function BadgeRoom({
  list,
  held,
  members,
  colors,
  pages,
}: {
  list: Badge[];
  held: Record<string, number>;
  members: number;
  colors: Colors;
  pages: Page[];
}) {
  const [on, setOn] = useState<Badge | "new" | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const open = (b: Badge | "new" | null) => {
    setOn(b);
    requestAnimationFrame(() =>
      top.current?.scrollIntoView({ block: "start" }),
    );
  };
  return (
    <div ref={top} className={s.room}>
      {on ? (
        <Workshop
          key={on === "new" ? "new" : on.id}
          badge={on === "new" ? undefined : on}
          list={list}
          members={members}
          colors={colors}
          pages={pages}
          onClose={() => open(null)}
        />
      ) : (
        <>
          <button type="button" className={s.make} onClick={() => open("new")}>
            <Plus aria-hidden />
            <span>
              <b>Make a new badge</b>
              <small>Its storm, its tier, and what earns it</small>
            </span>
          </button>
          {[...RARITIES].reverse().map((r) => {
            const of = list.filter((b) => b.rarity === r);
            if (!of.length) return null;
            return (
              <section
                key={r}
                style={
                  { "--tier": tierColor(r, colors) } as React.CSSProperties
                }
              >
                <h2 className={s.tier}>
                  <i aria-hidden /> {r[0].toUpperCase() + r.slice(1)}
                  <small>{of.length}</small>
                </h2>
                <ul className={s.shelf}>
                  {of.map((b) => (
                    <li key={b.id}>
                      <button type="button" onClick={() => open(b)}>
                        <Globe badge={b} colors={colors} small />
                        <b>{b.name.replace(/-/g, "\u2011")}</b>
                        <small>
                          {held[b.id]
                            ? `${held[b.id]} of ${members} have it`
                            : "Nobody yet"}
                        </small>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
