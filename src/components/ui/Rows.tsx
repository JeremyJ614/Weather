"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { onScreen } from "@/lib/motion/screen";

type Group = {
  /** Where this group's numbering starts. */
  start: number;
  count: number;
  className?: string;
  first: boolean;
  guess: number;
  draw: () => ReactNode;
};

/** Thirty rows or so: drawn while near the screen, an empty block of the same height otherwise. */
function Block({ start, count, className, first, guess, draw }: Group) {
  const el = useRef<HTMLOListElement>(null);
  const [near, setNear] = useState(first);
  const [tall, setTall] = useState(0);
  useEffect(() => {
    const at = el.current;
    if (!at) return;
    return onScreen(
      at,
      (on) => {
        if (!on && at.childElementCount) setTall(at.offsetHeight);
        setNear(on);
      },
      "far",
    );
  }, []);
  return (
    <ol
      ref={el}
      start={start}
      className={className}
      aria-hidden={near ? undefined : true}
      style={near ? undefined : { height: tall || guess * count }}
    >
      {near && draw()}
    </ol>
  );
}

/**
 * A list of any length that only draws the rows near the screen (upgrade 8.2, owner's pick
 * zzw5:16), so a day with 4,000 storm reports scrolls like a short one. Rows can be any height: a
 * group's real height is kept once it has been seen.
 */
export function Rows<T>({
  items,
  row,
  className,
  group = 30,
  guess = 72,
}: {
  items: T[];
  /** One `<li>`, with its key. */
  row: (item: T, i: number) => ReactNode;
  className?: string;
  group?: number;
  /** About how tall a row is, for the ones nobody has seen yet. */
  guess?: number;
}) {
  const groups = Array.from(
    { length: Math.ceil(items.length / group) },
    (_, g) => items.slice(g * group, (g + 1) * group),
  );
  return (
    <>
      {groups.map((some, g) => (
        <Block
          key={g}
          start={g * group + 1}
          count={some.length}
          className={className}
          first={g === 0}
          guess={guess}
          draw={() => some.map((x, k) => row(x, g * group + k))}
        />
      ))}
    </>
  );
}
