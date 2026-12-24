"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import type { Badge } from "@/lib/badges";
import type { Colors } from "@/lib/colors/pick";
import { Globe, tierColor } from "./Globe";
import { skyWords } from "./globe/words";
import { useSeals } from "./useSeals";
import s from "./badges.module.css";

// The big live globe loads with the first badge that is opened.
const Stage = dynamic(() => import("./Stage").then((m) => m.Stage), {
  ssr: false,
});

export type EarnedBadge = Badge & { at: string; storm?: unknown };

/** Everything a member has earned, standing on lit glass shelves. Tap one to open it. */
export function Shelf({
  badges,
  fresh,
  colors,
  home,
  own,
}: {
  badges: EarnedBadge[];
  /** Given on this visit. */
  fresh: string[];
  colors?: Colors;
  /** "Dayton, OH" */
  home: string | null;
  /** It is their own profile, not one an admin is looking at. */
  own: boolean;
}) {
  const seals = useSeals(badges, { home, fresh, on: own });
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      <ul className={s.shelf}>
        {badges.map((b, i) => {
          const w = seals[b.id];
          const isNew = fresh.includes(b.id);
          return (
            <li
              key={b.id}
              data-new={isNew || undefined}
              style={
                { "--tier": tierColor(b.rarity, colors) } as React.CSSProperties
              }
            >
              <button
                type="button"
                className={s.spot}
                onClick={() => setOpen(i)}
                aria-label={`${b.name}, ${b.rarity} badge${isNew ? ", new" : ""}. Open it`}
              >
                <Globe badge={b} sealed={w} colors={colors} small />
                <span className={s.edge} aria-hidden />
                {/* "Thirty-Day" stays in one piece. */}
                <b>{b.name.replace(/-/g, "\u2011")}</b>
                <small>
                  {w
                    ? `${w.temp}° · ${skyWords(w)}`
                    : b.rarity[0].toUpperCase() + b.rarity.slice(1)}
                </small>
              </button>
              {isNew && (
                <i className={s.tag} aria-hidden>
                  New
                </i>
              )}
            </li>
          );
        })}
      </ul>
      {open !== null && badges[open] && (
        <Stage
          key={badges[open].id}
          badges={badges}
          at={open}
          seals={seals}
          colors={colors}
          onMove={setOpen}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}
