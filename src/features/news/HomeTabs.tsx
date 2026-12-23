"use client";

import { useLive } from "@/features/maps/warnfxStore";
import { useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRenameMode, useTabNames } from "@/features/ui/TabNames";
import { flushSync } from "react-dom";
import { Beam } from "@/components/ui/Beam";
import s from "./HomeTabs.module.css";

type Tab = {
  id: string;
  label: string;
  panel: ReactNode;
  icon?: ReactNode;
  /** One-line caption under the label (arcade cards). */
  sub?: string;
};

/**
 * The noise dissolve between tabs is a WebGL effect that only a tap needs, so it is fetched once
 * the page is idle. A tab opened before that slides in, as it does under reduced motion.
 */
let morph: typeof import("@/features/motion/morph") | null = null;
const loadMorph = () => {
  import("@/features/motion/morph").then(
    (m) => {
      morph = m;
    },
    () => {},
  );
};

const nextFrame = () =>
  new Promise<void>((r) =>
    requestAnimationFrame(() => requestAnimationFrame(() => r())),
  );

export { slideIn } from "@/features/motion/slide";
import { slideIn } from "@/features/motion/slide";

/**
 * Subtabs. Switching morphs the panel through a noise dissolve (the shared
 * WebGL overlay). Panels render on first open and stay mounted (maps keep state).
 * `underline`: a fixed multicolor rule that keeps its colors in every theme.
 * `segment`: a dark segmented control whose active pill carries the beam.
 * `vortex`: a dark bar whose glowing pill springs between tabs and spins up like a vortex
 * while it moves (for the few top level tabs of a page).
 * `pills`: a sideways-scrolling row of dark pills (second-level tabs).
 * `arcade`: big cards; the active one wears a spinning multicolor rim.
 * `deck`: every tab in view at once as icon tiles (no sideways scroll); the active one wears
 * the multicolor ring and the "Xerox scan" (a dimmed fill rising and a sheen sweeping
 * across, after Nodws's Aura Button Effects #18, MIT). Fix list 2026-10-30 follow-up #1.
 */
// Admin rename mode only (Admin → Subtab names): loaded on the devices that turned it on.
const RenameTabs = dynamic(() => import("@/features/ui/RenameTabs"), {
  ssr: false,
});
// The 3D themed buttons (Fix list #44): their own chunk, only on the pages that use them.
const CosmicBar = dynamic(() => import("./CosmicBar"));

export function HomeTabs({
  tabs: given,
  label = "Sections",
  variant: asked = "underline",
  active: want,
  onChange,
  theme = "snow",
}: {
  /** `cosmic` only: the scene inside the buttons. */
  theme?: "snow" | "ocean" | "fire" | "leaf";
  /** Switch to this tab from outside (a button elsewhere on the page). */
  active?: string;
  /** Hears every switch. */
  onChange?: (id: string) => void;
  tabs: Tab[];
  label?: string;
  variant?:
    "underline" | "segment" | "vortex" | "pills" | "arcade" | "deck" | "cosmic";
}) {
  // The vortex bar is a live component: plain segments when the owner switches it off.
  const vortex = useLive("vortexTabs");
  const variant = asked === "vortex" && !vortex ? "segment" : asked;
  // The owner's names for these subtabs, where they renamed any.
  const { path, name } = useTabNames();
  const renaming = useRenameMode();
  const tabs = given.map((t) => ({ ...t, label: name(t.id, t.label) }));
  const [active, setActive] = useState(tabs[0]?.id);
  const [seen, setSeen] = useState(() => new Set([tabs[0]?.id]));
  const wrap = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const index = Math.max(
    0,
    tabs.findIndex((t) => t.id === active),
  );

  useEffect(() => {
    if (morph) return;
    const t = setTimeout(
      () =>
        "requestIdleCallback" in window
          ? requestIdleCallback(loadMorph)
          : loadMorph(),
      1200,
    );
    return () => clearTimeout(t);
  }, []);

  const select = async (id: string) => {
    if (id === active || busy.current) return;
    const to = tabs.findIndex((t) => t.id === id);
    const dir = to > index ? 1 : -1;
    const show = () => {
      flushSync(() => {
        setActive(id);
        setSeen((x) => new Set(x).add(id));
      });
      onChange?.(id);
      slideIn(wrap.current?.querySelector(`#panel-${id}`), dir);
    };
    if (!wrap.current || !morph?.morphEnabled()) return show();
    const { morphCover, morphReveal, visible } = morph;
    busy.current = true;
    const before = visible(wrap.current);
    await morphCover(before, dir);
    show();
    await nextFrame();
    // The panel may have been swapped out meanwhile (a tab that loads its code on open).
    if (!wrap.current) {
      await morphReveal(before, dir);
      busy.current = false;
      return;
    }
    const after = visible(wrap.current);
    const top = Math.min(before.top, after.top);
    const bottom = Math.max(before.bottom, after.bottom);
    await morphReveal(
      new DOMRect(after.left, top, after.width, bottom - top),
      dir,
    );
    busy.current = false;
  };

  useEffect(() => {
    if (!want || want === active) return;
    // A task of its own: the switch flushes React's work, which it can't do from inside an effect.
    const t = setTimeout(() => void select(want), 0);
    return () => clearTimeout(t);
    // Only a new wanted tab switches.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want]);

  // The vortex shine spins only while the pill travels.
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    if (variant !== "vortex") return;
    const on = setTimeout(() => setMoving(true), 0);
    const off = setTimeout(() => setMoving(false), 650);
    return () => {
      clearTimeout(on);
      clearTimeout(off);
    };
  }, [index, variant]);
  const w = `${100 / tabs.length}%`;
  const shift = `translateX(${index * 100}%)`;
  return (
    <div className="grid gap-4">
      {renaming && (
        <RenameTabs
          path={path}
          tabs={given.map((t) => ({ id: t.id, label: name(t.id, t.label) }))}
        />
      )}
      {variant === "cosmic" ? (
        <CosmicBar
          label={label}
          tabs={tabs}
          active={active}
          onSelect={select}
          theme={theme}
        />
      ) : (
        <div
          role="tablist"
          aria-label={label}
          className={
            variant === "segment"
              ? s.segment
              : variant === "vortex"
                ? `${s.segment} ${s.vortexBar} ${moving ? s.moving : ""}`
                : variant === "pills"
                  ? s.pills
                  : variant === "deck"
                    ? s.deck
                    : variant === "arcade"
                      ? s.arcade
                      : s.underline
          }
          style={
            variant === "pills" || variant === "arcade" || variant === "deck"
              ? undefined
              : { gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }
          }
        >
          {variant === "pills" ||
          variant === "arcade" ||
          variant === "deck" ? null : variant === "vortex" ? (
            <span
              aria-hidden
              className={s.vortex}
              style={{ width: `calc(${w} - 6px)`, transform: shift }}
            >
              <span className={s.vortexShine} />
            </span>
          ) : variant === "segment" ? (
            <Beam
              still="fade"
              className={s.pill}
              style={{
                position: "absolute",
                top: 3,
                bottom: 3,
                left: 3,
                width: `calc(${w} - 6px)`,
                transform: shift,
              }}
              strength={0.9}
            >
              <span className={s.pillFill} />
            </Beam>
          ) : (
            <span
              aria-hidden
              className={s.rule}
              style={{ width: w, transform: shift }}
            />
          )}
          {tabs.map((t) =>
            variant === "arcade" ? (
              <button
                key={t.id}
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={t.id === active}
                aria-controls={`panel-${t.id}`}
                onClick={() => select(t.id)}
                className={s.card}
              >
                <span className={s.cardSpin} aria-hidden />
                <span className={s.cardBody}>
                  <span className={s.cardIcon}>{t.icon}</span>
                  <b>{t.label}</b>
                  {t.sub && <small>{t.sub}</small>}
                </span>
              </button>
            ) : variant === "deck" ? (
              t.id === active ? (
                <Beam key={t.id} className={s.deckBeam} still="ring">
                  <button
                    role="tab"
                    id={`tab-${t.id}`}
                    aria-selected
                    aria-controls={`panel-${t.id}`}
                    className={`${s.tile} ${s.scan}`}
                  >
                    <i className={s.scanFill} aria-hidden />
                    <i className={s.scanSheen} aria-hidden />
                    {t.icon}
                    <span>{t.label}</span>
                  </button>
                </Beam>
              ) : (
                <button
                  key={t.id}
                  role="tab"
                  id={`tab-${t.id}`}
                  aria-selected={false}
                  aria-controls={`panel-${t.id}`}
                  onClick={() => select(t.id)}
                  className={s.tile}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              )
            ) : variant === "pills" && t.id === active ? (
              <Beam key={t.id} className={s.pillBeam} still="ring">
                <button
                  role="tab"
                  id={`tab-${t.id}`}
                  aria-selected
                  aria-controls={`panel-${t.id}`}
                  className={s.tab}
                >
                  {t.icon}
                  {t.label}
                </button>
              </Beam>
            ) : (
              <button
                key={t.id}
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={t.id === active}
                aria-controls={`panel-${t.id}`}
                onClick={() => select(t.id)}
                className={s.tab}
              >
                {t.icon}
                {t.label}
              </button>
            ),
          )}
        </div>
      )}
      <div ref={wrap}>
        {tabs.map((t) => (
          <div
            key={t.id}
            role="tabpanel"
            id={`panel-${t.id}`}
            aria-labelledby={`tab-${t.id}`}
            hidden={t.id !== active}
          >
            {seen.has(t.id) ? t.panel : null}
          </div>
        ))}
      </div>
    </div>
  );
}
