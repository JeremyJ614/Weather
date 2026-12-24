"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronsUpDown, Repeat, X } from "lucide-react";
import type { Colors } from "@/lib/colors/pick";
import { MAP_COUNT, RADAR_SHELVES, cardOf, shelfOf } from "./maps";
import { MapThumb } from "./Tile";
import s from "./MapPicker.module.css";

/**
 * Every radar and satellite map at once (upgrade 6.1): a wide button that shows the map you're
 * on, a row of its neighbors, and a sheet where the same storms are drawn on every map, so you
 * can see what each one tells you before you open it.
 */
export function MapPicker({
  id,
  colors,
  onPick,
  ask = 0,
}: {
  id: string;
  colors?: Colors;
  onPick: (id: string) => void;
  /** Goes up by one each time the tool dial asks for the maps. */
  ask?: number;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!ask) return;
    const t = setTimeout(() => setOpen(true), 0);
    return () => clearTimeout(t);
  }, [ask]);
  const card = cardOf(id);
  const shelf = shelfOf(id);
  return (
    <div className={s.picker}>
      <button
        type="button"
        className={s.now}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      >
        <MapThumb id={id} colors={colors} />
        <span className={s.words}>
          <small>{shelf.label}</small>
          <b>{card.label}</b>
          <em>{card.tag}</em>
        </span>
        <span className={s.all}>
          <ChevronsUpDown aria-hidden />
          {MAP_COUNT} maps
        </span>
      </button>
      <div className={s.near} role="group" aria-label={shelf.label}>
        {shelf.cards.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={c.id === id}
            onClick={() => onPick(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>
      {open && (
        <Sheet
          id={id}
          colors={colors}
          onPick={onPick}
          onGone={() => setOpen(false)}
        />
      )}
    </div>
  );
}

function Sheet({
  id,
  colors,
  onPick,
  onGone,
}: {
  id: string;
  colors?: Colors;
  onPick: (id: string) => void;
  onGone: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(shelfOf(id).id);
  useEffect(() => {
    const d = box.current;
    if (!d) return;
    if (!d.open) d.showModal();
    // It opens on the shelf you're on.
    list.current
      ?.querySelector('[aria-pressed="true"]')
      ?.closest("section")
      ?.scrollIntoView({ block: "start" });
  }, []);
  // The chips follow the shelf being looked at.
  useEffect(() => {
    const root = list.current;
    if (!root) return;
    const seen = new IntersectionObserver(
      (es) => {
        for (const e of es)
          if (e.isIntersecting) setNear((e.target as HTMLElement).dataset.id!);
      },
      { root, rootMargin: "-8% 0px -78% 0px" },
    );
    root.querySelectorAll("section").forEach((x) => seen.observe(x));
    return () => seen.disconnect();
  }, []);
  const chips = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = chips.current;
    const on = row?.querySelector<HTMLElement>('[aria-current="true"]');
    if (row && on)
      row.scrollTo({
        left: on.offsetLeft - row.clientWidth / 2 + on.clientWidth / 2,
        behavior: "smooth",
      });
  }, [near]);
  const close = () => {
    const d = box.current;
    if (!d) return onGone();
    d.close();
    // The sheet slides away before it is taken off the page.
    setTimeout(onGone, 420);
  };
  return createPortal(
    <dialog
      ref={box}
      className={s.sheet}
      aria-label="Choose a map"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <div className={s.body}>
        <header className={s.head}>
          <span className={s.grip} aria-hidden />
          <div>
            <h2>Choose a map</h2>
            <p>
              The same storms on every map: one real evening, May 16, 2025.
              Satellite pictures are from December 2026.
            </p>
          </div>
          <button type="button" onClick={close} aria-label="Close">
            <X aria-hidden />
          </button>
        </header>
        <div className={s.chips} ref={chips}>
          {RADAR_SHELVES.map((x) => (
            <button
              key={x.id}
              type="button"
              aria-current={x.id === near}
              onClick={() =>
                list.current
                  ?.querySelector(`[data-id="${x.id}"]`)
                  ?.scrollIntoView({ block: "start", behavior: "smooth" })
              }
            >
              {x.label}
            </button>
          ))}
        </div>
        <div className={s.list} ref={list}>
          {RADAR_SHELVES.map((x) => (
            <section key={x.id} data-id={x.id} aria-label={x.label}>
              <h3>{x.label}</h3>
              <div className={s.grid}>
                {x.cards.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={s.tile}
                    aria-pressed={c.id === id}
                    onClick={() => {
                      onPick(c.id);
                      close();
                    }}
                  >
                    <MapThumb id={c.id} colors={colors} />
                    {c.loops && (
                      <span className={s.loops}>
                        <Repeat aria-hidden />
                        Loops
                      </span>
                    )}
                    <b>{c.label}</b>
                    <em>{c.tag}</em>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
