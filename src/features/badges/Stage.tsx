"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { Colors } from "@/lib/colors/pick";
import { Globe, orderFor, tierColor, type Sealed } from "./Globe";
import { lightWords, skyWords, windWords } from "./globe/words";
import type { EarnedBadge } from "./Shelf";
import s from "./badges.module.css";

/**
 * One badge filling the screen: its storm runs live on phones that can, turns under a finger, and
 * its lightning lights the room. Under it, the sky it was earned under.
 */
export function Stage({
  badges,
  at,
  seals,
  colors,
  onMove,
  onClose,
}: {
  badges: EarnedBadge[];
  at: number;
  seals: Record<string, Sealed>;
  colors?: Colors;
  onMove: (i: number) => void;
  onClose: () => void;
}) {
  const b = badges[at];
  const sealed = seals[b.id] ?? null;
  const box = useRef<HTMLDialogElement>(null);
  const [live, setLive] = useState(false);
  const { hold, room, scene } = useLive(
    JSON.stringify(orderFor(b, sealed, colors).order),
    setLive,
  );

  useEffect(() => {
    const d = box.current!;
    const page = document.documentElement;
    const was = page.style.overflow;
    if (!d.open) d.showModal();
    page.style.overflow = "hidden";
    return () => {
      page.style.overflow = was;
    };
  }, []);

  const when = new Date(b.at);
  return createPortal(
    <dialog
      ref={box}
      className={s.stage}
      aria-label={`${b.name} badge`}
      style={{ "--tier": tierColor(b.rarity, colors) } as React.CSSProperties}
      onClose={onClose}
    >
      <div className={s.inner}>
        <div className={s.bar}>
          <span>
            <button
              type="button"
              aria-label="Previous badge"
              disabled={at === 0}
              onClick={() => onMove(at - 1)}
            >
              <ChevronLeft aria-hidden />
            </button>
            {at + 1} of {badges.length}
            <button
              type="button"
              aria-label="Next badge"
              disabled={at === badges.length - 1}
              onClick={() => onMove(at + 1)}
            >
              <ChevronRight aria-hidden />
            </button>
          </span>
          <button
            type="button"
            aria-label="Close"
            onClick={() => box.current?.close()}
          >
            <X aria-hidden />
          </button>
        </div>
        <div
          ref={scene}
          className={s.scene}
          data-live={live || undefined}
          role="img"
          aria-label={`${b.name}: a ${b.rarity} globe${sealed ? `, ${skyWords(sealed).toLowerCase()} inside` : ""}`}
          tabIndex={live ? 0 : -1}
          {...hold}
        >
          <span ref={room} className={s.flash} aria-hidden />
          <Globe badge={b} sealed={sealed} colors={colors} />
        </div>
        <span className={s.floor} aria-hidden />
        <p className={s.hint} data-on={live || undefined}>
          Drag to turn it
        </p>
        <div className={s.words}>
          <span className={s.tier}>
            <i aria-hidden /> {b.rarity}
          </span>
          <h2>{b.name}</h2>
          {b.description && <p>{b.description}</p>}
        </div>
        <section className={s.sky}>
          <h3>
            {sealed ? "The sky you earned it under" : "When you earned it"}
          </h3>
          <p>
            {when.toLocaleDateString("en-US", {
              weekday: "long",
              month: "long",
              day: "numeric",
              year: "numeric",
            })}{" "}
            at{" "}
            {when.toLocaleTimeString("en-US", {
              hour: "numeric",
              minute: "2-digit",
            })}
            {sealed?.place && <>, {sealed.place}</>}
          </p>
          {sealed ? (
            <dl>
              <div>
                <dt>Sky</dt>
                <dd>{skyWords(sealed)}</dd>
              </div>
              <div>
                <dt>Temperature</dt>
                <dd>{sealed.temp}°</dd>
              </div>
              <div>
                <dt>Wind</dt>
                <dd>{windWords(sealed)}</dd>
              </div>
              <div>
                <dt>Light</dt>
                <dd>{lightWords(sealed)}</dd>
              </div>
            </dl>
          ) : (
            <p>
              Set your location at the top of the app and this globe gets the
              real weather from that minute.
            </p>
          )}
        </section>
      </div>
    </dialog>,
    document.body,
  );
}

/** Runs the storm on its own canvas and hands back what a finger does to it. */
function useLive(order: string, setLive: (x: boolean) => void) {
  const scene = useRef<HTMLDivElement>(null);
  const room = useRef<HTMLSpanElement>(null);
  const run = useRef<{ turn: (x: number) => void } | null>(null);
  const spin = useRef({ at: 0, v: 0, x: 0, t: 0, down: false, raf: 0 });

  useEffect(() => {
    let gone = false;
    let stop = () => {};
    const wrap = document.createElement("div");
    wrap.className = s.live;
    const cv = document.createElement("canvas");
    wrap.append(cv);
    // The page settles first; then the storm starts.
    const t = setTimeout(async () => {
      const { runGlobe } = await import("./globe/maker");
      if (gone || !scene.current) return;
      scene.current.append(wrap);
      const r = runGlobe(cv, JSON.parse(order), {
        running: () => !gone && setLive(true),
        failed: () => !gone && setLive(false),
        strike: () =>
          room.current?.animate(
            [
              { opacity: 0.5 },
              { opacity: 0.12, offset: 0.2 },
              { opacity: 0.4, offset: 0.26 },
              { opacity: 0 },
            ],
            { duration: 700, easing: "ease-out" },
          ),
      });
      if (!r) return wrap.remove();
      run.current = r;
      r.turn(spin.current.at);
      stop = r.stop;
    }, 380);
    return () => {
      gone = true;
      clearTimeout(t);
      stop();
      run.current = null;
      wrap.remove();
      setLive(false);
    };
  }, [order, setLive]);

  useEffect(() => {
    const m = spin.current;
    return () => cancelAnimationFrame(m.raf);
  }, []);

  const glide = () => {
    const m = spin.current;
    m.v *= 0.95;
    m.at += m.v * 16;
    run.current?.turn(m.at);
    if (!m.down && Math.abs(m.v) > 0.00004)
      m.raf = requestAnimationFrame(glide);
  };
  const push = (by: number) => {
    const m = spin.current;
    m.v = by;
    cancelAnimationFrame(m.raf);
    m.raf = requestAnimationFrame(glide);
  };
  const hold = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      const m = spin.current;
      cancelAnimationFrame(m.raf);
      Object.assign(m, { down: true, x: e.clientX, t: e.timeStamp, v: 0 });
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const m = spin.current;
      if (!m.down) return;
      // A finger across the globe is a little over half a turn.
      const d = ((e.clientX - m.x) / e.currentTarget.clientWidth) * 3.4;
      const dt = Math.max(1, e.timeStamp - m.t);
      m.at += d;
      m.v = m.v * 0.6 + (d / dt) * 0.4;
      Object.assign(m, { x: e.clientX, t: e.timeStamp });
      run.current?.turn(m.at);
    },
    onPointerUp: () => {
      spin.current.down = false;
      spin.current.raf = requestAnimationFrame(glide);
    },
    onPointerCancel: () => {
      spin.current.down = false;
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "ArrowLeft") push(-0.002);
      else if (e.key === "ArrowRight") push(0.002);
      else return;
      e.preventDefault();
    },
  };
  return { hold, room, scene };
}
