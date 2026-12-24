"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { HexCell, HexFace, Honeycomb } from "@/components/ui/Honeycomb";
import { progressText, type Badge } from "@/lib/badges";
import type { Colors } from "@/lib/colors/pick";
import { Globe, tierColor } from "./Globe";
import type { EarnedBadge } from "./Shelf";
import { useSeals } from "./useSeals";
import s from "./Comb.module.css";

const Stage = dynamic(() => import("./Stage").then((m) => m.Stage), {
  ssr: false,
});
export type ToEarn = Badge & { value: number; goal: number };

/** "Thirty-Day" stays in one piece. */
const whole = (x: string) => x.replace(/-/g, "\u2011");

/**
 * The badge wall as a honeycomb: what is earned is lit in its tier's color and opens on the
 * stage; what isn't stands dark with the member's progress running around its edge, and says
 * what it takes when it is tapped.
 */
export function Comb({
  badges,
  toEarn,
  fresh,
  colors,
  home,
  own,
}: {
  badges: EarnedBadge[];
  toEarn: ToEarn[];
  fresh: string[];
  colors?: Colors;
  home: string | null;
  own: boolean;
}) {
  const seals = useSeals(badges, { home, fresh, on: own });
  const [open, setOpen] = useState<number | null>(null);
  const [asked, setAsked] = useState<string | null>(null);
  const q = toEarn.find((b) => b.id === asked) ?? toEarn[0];
  const said = q && progressText(q.rule_metric!, q.value, q.goal);
  const tier = (b: { rarity: string }) =>
    ({ "--tier": tierColor(b.rarity, colors) }) as React.CSSProperties;
  return (
    <>
      <Honeycomb as="ul" className={s.wall}>
        {badges.map((b, i) => (
          <HexCell key={b.id} as="li" className={s.lit} style={tier(b)}>
            <button
              type="button"
              className={s.hex}
              onClick={() => setOpen(i)}
              aria-label={`${b.name}, ${b.rarity} badge${fresh.includes(b.id) ? ", new" : ""}. Open it`}
            >
              <HexFace />
              <span className={s.lamp} aria-hidden />
              <Globe
                badge={b}
                sealed={seals[b.id]}
                colors={colors}
                small
                className={s.globe}
              />
              <b>{whole(b.name)}</b>
              {fresh.includes(b.id) && (
                <i className={s.new} aria-hidden>
                  New
                </i>
              )}
            </button>
          </HexCell>
        ))}
        {toEarn.map((b) => (
          <HexCell key={b.id} as="li" className={s.dark} style={tier(b)}>
            <button
              type="button"
              className={s.hex}
              data-on={b.id === q?.id || undefined}
              aria-pressed={b.id === q?.id}
              onClick={() => setAsked(b.id)}
              aria-label={`${b.name}, ${b.rarity} badge, not earned yet`}
            >
              <HexFace run={b.value / b.goal} />
              <Globe badge={b} colors={colors} small dim className={s.globe} />
              <b>{whole(b.name)}</b>
            </button>
          </HexCell>
        ))}
      </Honeycomb>
      {q && (
        <p className={s.ask} style={tier(q)} aria-live="polite">
          <b>{q.name}</b>
          <span>{q.description}</span>
          {said && <small>{said}</small>}
        </p>
      )}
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
