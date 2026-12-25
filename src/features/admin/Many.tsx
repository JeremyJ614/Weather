"use client";

import { useState, type ReactNode } from "react";
import { Check, X } from "lucide-react";
import s from "./Admin.module.css";

/** Picking several rows to change at once (upgrade 11.1, zzw7a:5). */
export function useMany(ids: string[]) {
  const [on, setOn] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  // A row that left the list isn't picked any more.
  const here = ids.filter((id) => picked.has(id));
  return {
    on,
    ids: here,
    has: (id: string) => picked.has(id),
    toggle: (id: string) =>
      setPicked((p) => {
        const n = new Set(p);
        if (!n.delete(id)) n.add(id);
        return n;
      }),
    start: (id?: string) => {
      setOn(true);
      setPicked(new Set(id ? [id] : []));
    },
    stop: () => {
      setOn(false);
      setPicked(new Set());
    },
    all: () => setPicked(new Set(here.length === ids.length ? [] : ids)),
    full: ids.length > 0 && here.length === ids.length,
  };
}
export type Many = ReturnType<typeof useMany>;

export const Tick = ({ on }: { on: boolean }) => (
  <span className={s.tick} data-on={on || undefined} aria-hidden>
    <Check />
  </span>
);

/** "Select" above a list. */
export const SelectButton = ({ many }: { many: Many }) =>
  many.on ? (
    <button type="button" className={s.select} onClick={many.all}>
      {many.full ? "Clear all" : "Select all"}
    </button>
  ) : (
    <button type="button" className={s.select} onClick={() => many.start()}>
      Select
    </button>
  );

/** What to do with the picked rows: rides along the bottom, in reach of a thumb. */
export function ManyBar({
  many,
  one,
  more = `${one}s`,
  busy,
  children,
}: {
  many: Many;
  one: string;
  /** Its plural, when an s won't do. */
  more?: string;
  busy?: boolean;
  children: ReactNode;
}) {
  if (!many.on) return null;
  const n = many.ids.length;
  return (
    <div className={s.many} role="toolbar" aria-label={`${n} selected`}>
      <p aria-live="polite">
        <b>{n}</b> {n === 1 ? one : more}
      </p>
      <div inert={!n || busy || undefined} data-off={!n || busy || undefined}>
        {children}
      </div>
      <button type="button" aria-label="Stop selecting" onClick={many.stop}>
        <X aria-hidden />
      </button>
    </div>
  );
}
