"use client";

import Link from "@/components/IntentLink";
import { useEffect, useRef } from "react";
import {
  ChevronRight,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { NavIcon } from "@/components/NavIcon";
import { href } from "@/lib/nav/registry";
import { groupOf, single } from "./Items";
import s from "./Rail.module.css";
import type { MenuProps } from "./types";
import { useMenuNav } from "./useMenuNav";

/**
 * Rail to Drawer (Z2-5): a slim icon rail that opens into a full drawer. A lit pill springs to the
 * page you are on, labels slide in a beat after the width, and sections with several pages unfold
 * in place. Wide screens keep the rail beside the page; on a phone it is a drawer behind a button.
 * Width, transform and opacity only.
 */
export function Rail({ groups, role }: MenuProps) {
  const { open, setOpen, path, sub, setSub } = useMenuNav(role);
  const list = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const items = useRef(new Map<string, HTMLElement>());
  const here = groupOf(groups, path)?.id ?? null;

  // The pill follows the active item, and keeps following while the drawer or a section animates.
  useEffect(() => {
    const move = () => {
      const el = here ? items.current.get(here) : null;
      const p = pill.current;
      if (!p) return;
      if (!el) {
        p.style.opacity = "0";
        return;
      }
      p.style.opacity = "1";
      p.style.height = `${el.offsetHeight}px`;
      p.style.transform = `translateY(${el.offsetTop}px)`;
    };
    move();
    let raf = 0;
    const t0 = performance.now();
    const tick = () => {
      move();
      if (performance.now() - t0 < 520) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [here, open, sub, groups]);

  // Wide screens leave room for the rail so it never covers a page.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.rail = "";
    return () => {
      delete root.dataset.rail;
    };
  }, []);

  const tab = (g: string) => (el: HTMLElement | null) => {
    if (el) items.current.set(g, el);
    else items.current.delete(g);
  };

  return (
    <>
      <button
        type="button"
        className={s.fab}
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Menu aria-hidden />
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
      <nav
        className={s.rail}
        data-wide={open ? "" : undefined}
        aria-label={role === "main" ? "Main menu" : "Quick menu"}
      >
        <div className={s.list} ref={list}>
          <span className={s.pill} ref={pill} aria-hidden />
          {groups.map((g) => {
            const one = single(g);
            const body = (
              <>
                <NavIcon name={one?.icon ?? g.icon} className={s.ic} />
                <span className={s.lb}>{one?.label ?? g.label}</span>
                {!one && (
                  <ChevronRight
                    className={`${s.lb} ${s.ch}`}
                    data-open={sub === g.id ? "" : undefined}
                    aria-hidden
                  />
                )}
              </>
            );
            return (
              <div key={g.id} className={s.group}>
                {one ? (
                  <Link
                    href={href(one)}
                    ref={tab(g.id)}
                    className={s.it}
                    aria-label={one.label}
                    aria-current={path === href(one) ? "page" : undefined}
                  >
                    {body}
                  </Link>
                ) : (
                  <button
                    type="button"
                    ref={tab(g.id)}
                    className={s.it}
                    aria-label={g.label}
                    aria-expanded={sub === g.id}
                    onClick={() => {
                      if (!open) {
                        setOpen(true);
                        setSub(g.id);
                      } else setSub(sub === g.id ? null : g.id);
                    }}
                  >
                    {body}
                  </button>
                )}
                {!one && (
                  <div
                    className={s.sub}
                    data-open={sub === g.id ? "" : undefined}
                  >
                    <div>
                      {g.pages.map((pg) => (
                        <Link
                          key={pg.slug}
                          href={href(pg)}
                          className={s.subit}
                          tabIndex={sub === g.id ? 0 : -1}
                          aria-current={path === href(pg) ? "page" : undefined}
                        >
                          {pg.label}
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <button
          type="button"
          className={`${s.it} ${s.toggle}`}
          aria-label={open ? "Collapse the menu" : "Expand the menu"}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? (
            <PanelLeftClose className={s.ic} aria-hidden />
          ) : (
            <PanelLeftOpen className={s.ic} aria-hidden />
          )}
          <span className={s.lb}>Collapse</span>
        </button>
      </nav>
    </>
  );
}
