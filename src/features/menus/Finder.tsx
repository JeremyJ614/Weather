"use client";

import Link from "@/components/IntentLink";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { NavIcon } from "@/components/NavIcon";
import { href, type NavGroup } from "@/lib/nav/registry";
import s from "./Finder.module.css";
import type { MenuProps } from "./types";
import { useMenuNav } from "./useMenuNav";

/** The label with the letters you typed lit up (React text nodes, so nothing needs escaping). */
export function Lit({ text, q }: { text: string; q: string }) {
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

/** Groups narrowed to the pages whose label holds the query; groups left empty drop out. */
export function filterGroups(groups: NavGroup[], q: string): NavGroup[] {
  const n = q.trim().toLowerCase();
  if (!n) return groups;
  return groups
    .map((g) => ({
      ...g,
      pages: g.pages.filter((pg) => pg.label.toLowerCase().includes(n)),
    }))
    .filter((g) => g.pages.length);
}

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return (
    !!el &&
    (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
  );
};

/**
 * Filter Sidebar (Z2-6): a side drawer with a search box on top. Every keystroke narrows every
 * section, empty sections hide, the typed letters light up, Enter opens the first match and the
 * slash key jumps into the box from anywhere. All in memory, no server call.
 */
export function Finder({ groups, role }: MenuProps) {
  const { open, setOpen, path } = useMenuNav(role);
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const shown = useMemo(() => filterGroups(groups, q), [groups, q]);
  const first = shown[0]?.pages[0];

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.key !== "/" ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        typing(e.target)
      )
        return;
      e.preventDefault();
      setOpen(true);
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [setOpen]);

  // Opening the drawer (button or slash) puts the cursor in the box once it has slid in.
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => input.current?.focus(), 120);
    return () => clearTimeout(t);
  }, [open]);

  // The search starts over each time the drawer closes.
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    if (!open) setQ("");
  }

  return (
    <>
      <button
        type="button"
        className={s.fab}
        aria-label="Find a page"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Search aria-hidden />
      </button>
      {open && (
        <button
          type="button"
          className={s.scrim}
          aria-label="Close menu"
          tabIndex={-1}
          onClick={() => setOpen(false)}
        />
      )}
      <aside
        className={s.side}
        data-open={open ? "" : undefined}
        aria-hidden={!open}
        aria-label={role === "main" ? "Find a page" : "Find a quick page"}
      >
        <label className={s.find}>
          <Search aria-hidden />
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && first) {
                router.push(href(first));
                setOpen(false);
              }
            }}
            placeholder="Find a page"
            aria-label="Find a page"
            tabIndex={open ? 0 : -1}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
          />
          {q ? (
            <button
              type="button"
              className={s.clear}
              aria-label="Clear the search"
              tabIndex={open ? 0 : -1}
              onClick={() => {
                setQ("");
                input.current?.focus();
              }}
            >
              <X aria-hidden />
            </button>
          ) : (
            <kbd>/</kbd>
          )}
        </label>
        <nav className={s.scroll} aria-label="Pages">
          {shown.map((g) => (
            <section key={g.id} className={s.grp}>
              <h2>
                {g.label}
                <em>{g.pages.length}</em>
              </h2>
              {g.pages.map((pg) => (
                <Link
                  key={pg.slug}
                  href={href(pg)}
                  className={s.row}
                  data-first={q && pg === first ? "" : undefined}
                  tabIndex={open ? 0 : -1}
                  aria-current={path === href(pg) ? "page" : undefined}
                >
                  <span className={s.ti}>
                    <NavIcon name={pg.icon} />
                  </span>
                  <span className={s.tx}>
                    <Lit text={pg.label} q={q.trim()} />
                  </span>
                  <span className={s.ent}>Enter</span>
                </Link>
              ))}
            </section>
          ))}
          {!shown.length && (
            <p className={s.empty} role="status">
              Nothing matches &ldquo;{q.trim()}&rdquo;. Try a shorter word, like
              &ldquo;radar&rdquo;.
            </p>
          )}
        </nav>
      </aside>
    </>
  );
}
