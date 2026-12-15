"use client";

import { useEffect, useState } from "react";
import Link from "@/components/IntentLink";
import {
  Check,
  Maximize2,
  Minimize2,
  Pencil,
  RotateCcw,
  X,
} from "lucide-react";
import { NavIcon } from "@/components/NavIcon";
import { href } from "@/lib/nav/registry";
import s from "./BentoBoard.module.css";
import { Burger } from "./Burger";
import { Items, single } from "./Items";
import { placeStyle } from "./place";
import type { MenuProps } from "./types";
import { useMenuNav } from "./useMenuNav";
import {
  cleanLayout,
  useBentoEdit,
  type BentoLayout,
  type TileSize,
} from "./bentoEdit";

/** The default pattern of tile sizes, by position. */
const PATTERN: TileSize[] = ["W", "S", "S", "L", "S", "S", "W", "S", "S"];
const SIZE_CLASS: Record<TileSize, string> = {
  S: "",
  W: s.w2,
  L: `${s.w2} ${s.h2}`,
};
const KEY = "sswx-bento-board";

/** The member's own arrangement of the board (Build Your Own Bento, Z2-4), kept on this device. */
function useSavedLayout() {
  const [saved, setSaved] = useState<unknown>(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      // Read once after mount: the board is drawn the default way on the server.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setSaved(JSON.parse(raw));
    } catch {}
  }, []);
  const save = (l: BentoLayout) => {
    setSaved(l);
    try {
      localStorage.setItem(KEY, JSON.stringify(l));
    } catch {}
  };
  return [saved, save] as const;
}

/** Bento Board: sections as tiles of different sizes; a tile's pages rise in a sheet. */
export function BentoBoard({ groups, placement, role }: MenuProps) {
  const { open, setOpen, path, sub: sel, setSub: setSel } = useMenuNav(role);
  const g = groups.find((x) => x.id === sel);
  const [saved, save] = useSavedLayout();
  const keys = groups.map((x) => x.id);
  const def: Record<string, TileSize> = Object.fromEntries(
    keys.map((k, i) => [k, PATTERN[i % PATTERN.length]]),
  );
  const b = useBentoEdit(cleanLayout(saved, keys, def), save);
  const byId = new Map(groups.map((x) => [x.id, x]));
  const toggle = () => {
    if (b.editing) b.done();
    setSel(null);
    setOpen(!open);
  };
  return (
    <div className={open ? s.on : undefined} data-menu-role={role}>
      <nav
        className={`${s.board} fx-blur`}
        data-edit={b.editing || undefined}
        aria-label={role === "main" ? "Main menu" : "Second menu"}
        aria-hidden={!open}
      >
        <div className={s.bar} data-edit={b.editing || undefined}>
          <span>
            <b>{b.editing ? "Arrange your menu" : "Your menu"}</b>
            <small>
              {b.editing
                ? "Drag to swap · tap the corner to resize"
                : "Hold a tile to arrange"}
            </small>
          </span>
          {b.editing && (
            <button
              type="button"
              tabIndex={open ? 0 : -1}
              onClick={() => b.reset(cleanLayout(null, keys, def))}
            >
              <RotateCcw aria-hidden /> Reset
            </button>
          )}
          <button
            type="button"
            className={s.main}
            aria-pressed={b.editing}
            tabIndex={open ? 0 : -1}
            onClick={() => (b.editing ? b.done() : b.start())}
          >
            {b.editing ? (
              <>
                <Check aria-hidden /> Done
              </>
            ) : (
              <>
                <Pencil aria-hidden /> Edit
              </>
            )}
          </button>
        </div>
        {b.layout.order.map((id, i) => {
          const x = byId.get(id);
          if (!x) return null;
          const sz = b.layout.sizes[id] ?? "S";
          const one = single(x);
          const body = (
            <>
              <NavIcon name={x.icon} className={s.ic} />
              <em>{x.pages.length}</em>
              <b>{x.label}</b>
            </>
          );
          const cls = `${s.t} ${sz === "L" ? s.h2 : ""}`;
          const st = { ["--i" as string]: i };
          const tab = open && !b.editing ? 0 : -1;
          return (
            <div
              key={id}
              className={`${s.cell} ${SIZE_CLASS[sz]}`}
              style={{ ["--wd" as string]: `${(i % 3) * -0.11}s` }}
              {...b.tile(id)}
            >
              {one ? (
                <Link
                  href={href(one)}
                  className={cls}
                  style={st}
                  tabIndex={tab}
                >
                  {body}
                </Link>
              ) : (
                <button
                  className={cls}
                  style={st}
                  tabIndex={tab}
                  onClick={() => setSel(x.id)}
                >
                  {body}
                </button>
              )}
              {b.editing && (
                <button
                  type="button"
                  className={s.size}
                  data-bento-size
                  aria-label={`Resize ${x.label} (now ${sz === "S" ? "small" : sz === "W" ? "wide" : "large"})`}
                  onClick={() => b.cycle(id)}
                >
                  {sz === "L" ? (
                    <Minimize2 aria-hidden />
                  ) : (
                    <Maximize2 aria-hidden />
                  )}
                </button>
              )}
            </div>
          );
        })}
      </nav>
      <div className={s.sheet} data-open={!!g}>
        {/* The sheet's backdrop: drifting aurora light, radar rings and the section's emblem. */}
        <div className={s.fx} aria-hidden>
          <i className={s.a1} />
          <i className={s.a2} />
          <i className={s.a3} />
          <svg viewBox="0 0 200 200" className={s.rings}>
            {[90, 66, 42, 18].map((r) => (
              <circle key={r} cx="100" cy="100" r={r} />
            ))}
          </svg>
          <span className={s.sweep} />
          {g && <NavIcon name={g.icon} className={s.mark} />}
        </div>
        {g && (
          <div className={s.body} key={g.id}>
            <span className={s.grab} />
            <p className={s.h}>
              <span>
                <small>
                  {g.pages.length} page{g.pages.length === 1 ? "" : "s"}
                </small>
                {g.label}
              </span>
              <button
                aria-label="Back to sections"
                onClick={() => setSel(null)}
              >
                <X className="size-5" aria-hidden />
              </button>
            </p>
            <div className={s.list}>
              <Items
                group={g}
                path={path}
                className={s.mi}
                iconClass="size-5"
              />
            </div>
          </div>
        )}
      </div>
      <Burger open={open} onClick={toggle} style={placeStyle(placement.id)} />
    </div>
  );
}
