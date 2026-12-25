"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Search } from "lucide-react";
import { Wait } from "@/components/ui/Wait";
import type { Group } from "@/lib/colors/registry";
import { GroupForm } from "./GroupForm";
import type { Shelf } from "./shelf";
import s from "./Colors.module.css";

/**
 * Admin → Map & data colors (upgrade 11.1, zzw7a:4). The list is only names and strips; a group's
 * pickers and its one live map are made when it is opened, and opening another puts them away.
 * Colors changed but not saved wait until the group is opened again.
 */
export function ColorRoom({
  shelf,
  current,
  children,
}: {
  shelf: Shelf[];
  current: Record<string, string>;
  /** The warning effects' own form, under its group. */
  children?: ReactNode;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState<Map<string, Group> | null>(null);
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<Record<string, Record<string, string>>>(
    {},
  );
  const list = useRef<HTMLUListElement>(null);
  const asked = useRef(false);
  const need = () => {
    if (asked.current) return;
    asked.current = true;
    import("@/lib/colors/registry")
      .then((m) => setAll(new Map(m.GROUPS.map((g) => [g.id, g]))))
      .catch(() => {
        asked.current = false;
      });
  };
  const show = (id: string | null) => {
    need();
    setOpen(id);
    if (!id) return;
    // The one that closes may have stood above it.
    requestAnimationFrame(() =>
      list.current
        ?.querySelector(`[data-group="${CSS.escape(id)}"]`)
        ?.scrollIntoView({ block: "start" }),
    );
  };
  // A link can open a group: /admin/colors#living.
  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id || !shelf.some((g) => g.id === id)) return;
    const t = setTimeout(() => show(id), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  }, []);
  const needle = q.trim().toLowerCase();
  /** The group's own colors that match, so "flood" shows where every flood color is. */
  const hits = (id: string) =>
    needle.length < 2
      ? []
      : (all?.get(id)?.entries ?? []).filter((e) =>
          e.label.toLowerCase().includes(needle),
        );
  const found = shelf.filter(
    (g) =>
      !needle ||
      g.label.toLowerCase().includes(needle) ||
      hits(g.id).length > 0,
  );
  return (
    <>
      <label className={s.search}>
        <Search aria-hidden />
        <input
          type="search"
          value={q}
          onFocus={need}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find a map or a color"
          aria-label="Find a map or a color"
        />
      </label>
      <ul ref={list} className={s.groups}>
        {found.map((g) => {
          const on = open === g.id;
          const group = all?.get(g.id);
          return (
            <li key={g.id} data-group={g.id} className={s.group}>
              <button
                type="button"
                aria-expanded={on}
                onPointerDown={need}
                onClick={() => show(on ? null : g.id)}
              >
                <span
                  className={s.strip}
                  aria-hidden
                  style={{ background: strip(g.strip) }}
                />
                <b>
                  {g.label}
                  {hits(g.id).length > 0 && (
                    <small>
                      {hits(g.id)
                        .slice(0, 4)
                        .map((e) => (
                          <span key={e.key}>
                            <i
                              style={{ background: current[e.key] ?? e.def }}
                            />
                            {e.label}
                          </span>
                        ))}
                    </small>
                  )}
                </b>
                {draft[g.id] ? (
                  <em>not saved</em>
                ) : (
                  g.custom > 0 && <em>{g.custom} custom</em>
                )}
                <ChevronDown aria-hidden />
              </button>
              {on &&
                (group ? (
                  <>
                    <GroupForm
                      group={group}
                      current={current}
                      draft={draft[g.id]}
                      onDraft={(v) =>
                        setDraft((was) => {
                          const next = { ...was };
                          if (v) next[g.id] = v;
                          else delete next[g.id];
                          return next;
                        })
                      }
                    />
                    {g.id === "warnfx" && (
                      <div className={s.form}>{children}</div>
                    )}
                  </>
                ) : (
                  <div className={s.form}>
                    <Wait h={320} />
                  </div>
                ))}
            </li>
          );
        })}
      </ul>
      {!found.length && (
        <p className={s.note}>No map or color is called “{q}”.</p>
      )}
    </>
  );
}

/** The group's colors side by side, painted as one picture. */
const strip = (c: string[]) =>
  `linear-gradient(90deg, ${c
    .map(
      (x, i) =>
        `${x} ${((i / c.length) * 100).toFixed(2)}% ${(((i + 1) / c.length) * 100).toFixed(2)}%`,
    )
    .join(", ")})`;
