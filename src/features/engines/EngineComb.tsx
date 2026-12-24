"use client";

import type { ReactNode } from "react";
import { HexCell, HexFace, Honeycomb } from "@/components/ui/Honeycomb";
import s from "./EngineComb.module.css";

type Cell = {
  id: string;
  name: string;
  sub: string;
  icon: ReactNode;
  off: boolean;
};

/**
 * Every engine in one honeycomb (Admin → Designs, "Weather Engines"). A cell in the owner's
 * color names each section; the engine you are on is pushed in and lit.
 */
export function EngineComb({
  sections,
  engine,
  onPick,
}: {
  sections: { name: string; list: Cell[] }[];
  engine: string;
  onPick: (id: string) => void;
}) {
  const on = sections.flatMap((x) => x.list).find((e) => e.id === engine);
  return (
    <div>
      <Honeycomb role="tablist" aria-label="Weather engines">
        {sections.flatMap((x) => [
          <HexCell key={x.name} className={s.title} role="presentation">
            <HexFace />
            <span aria-hidden>{x.name}</span>
          </HexCell>,
          ...x.list.map((e) => (
            <HexCell key={e.id} role="presentation">
              <button
                type="button"
                role="tab"
                className={s.hex}
                aria-selected={engine === e.id}
                aria-label={`${e.name}. ${e.off ? "Off for now" : e.sub}`}
                disabled={e.off}
                onClick={() => onPick(e.id)}
              >
                <HexFace />
                <span className={s.glow} aria-hidden />
                <span className={s.icon} aria-hidden>
                  {e.icon}
                </span>
                <b>{e.name}</b>
              </button>
            </HexCell>
          )),
        ])}
      </Honeycomb>
      {on && (
        <p className={s.on} aria-live="polite">
          <b>{on.name}</b> {on.sub}
        </p>
      )}
    </div>
  );
}
