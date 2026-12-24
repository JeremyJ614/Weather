"use client";

import { useEffect, useMemo, useRef } from "react";
import { MapPin } from "lucide-react";
import {
  clock,
  inMinutes,
  layFlags,
  type Stop,
  type Storm,
} from "@/lib/radar/storms";
import s from "./Storms.module.css";

/** Points on the board for every minute. */
const PX = 9;

/**
 * The storm's next hour as a line with a stop for each town, like the board in a train car.
 * Slide it and the storm on the map moves to where it will be at that minute.
 */
export function Board({
  storm,
  at,
  stops,
  until,
  start,
  color,
  onTime,
  onTown,
}: {
  storm: Storm;
  /** The clock time the storm is drawn at. */
  at: number;
  stops: Stop[];
  until: number;
  /** The minute the board opens at. */
  start: number;
  color: string;
  onTime: (min: number) => void;
  onTown: (stop: Stop) => void;
}) {
  const rail = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLOutputElement>(null);
  const flags = useMemo(() => layFlags(stops, PX), [stops]);
  const tell = useRef(onTime);
  useEffect(() => {
    tell.current = onTime;
  });

  // Follow the finger, once a frame.
  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    let due = 0;
    const read = () => {
      due = 0;
      const slid = Math.max(0, Math.min(until, el.scrollLeft / PX));
      // Resting on a stop, it reads that stop's own time.
      const min = flags.find((f) => Math.abs(f.min - slid) < 0.5)?.min ?? slid;
      if (head.current)
        head.current.textContent =
          min < 0.5 ? "Now" : `${clock(at + min * 60_000)} · ${inMinutes(min)}`;
      tell.current(min);
    };
    const onScroll = () => {
      due ||= requestAnimationFrame(read);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    read();
    return () => {
      el.removeEventListener("scroll", onScroll);
      if (due) cancelAnimationFrame(due);
    };
  }, [at, until, storm.id, flags]);

  // It opens by gliding to the first stop, so it is plain that the board moves.
  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    const to = start * PX;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.scrollLeft = to;
      return;
    }
    let raf = 0;
    const t0 = performance.now() + 350;
    el.scrollLeft = 0;
    const step = (t: number) => {
      const k = Math.max(0, Math.min(1, (t - t0) / 1500));
      el.scrollLeft = to * (1 - (1 - k) ** 3);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    const stop = () => cancelAnimationFrame(raf);
    const by = ["pointerdown", "touchstart", "wheel"] as const;
    by.forEach((e) => el.addEventListener(e, stop, { passive: true }));
    return () => {
      stop();
      by.forEach((e) => el.removeEventListener(e, stop));
    };
    // Only a different storm or place starts it over, not a fresh scan of the same one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storm.id, Math.round(start / 3)]);

  return (
    <div className={s.board} style={{ "--c": color } as React.CSSProperties}>
      <output ref={head} className={s.when}>
        Now
      </output>
      <div className={s.rail} ref={rail} tabIndex={0} aria-label="Next hour">
        <div className={s.strip} style={{ width: until * PX }}>
          {Array.from({ length: until / 5 + 1 }, (_, i) => (
            <i
              key={i}
              data-big={i % 3 === 0 || undefined}
              style={{ left: i * 5 * PX }}
            >
              {i % 3 === 0 && i > 0 ? clock(at + i * 300_000) : ""}
            </i>
          ))}
          {flags.map((f) => (
            <button
              key={`${f.town.name}${f.town.st}`}
              type="button"
              className={s.flag}
              data-row={f.row}
              data-own={f.own || undefined}
              style={{ left: f.min * PX }}
              aria-label={`${f.town.name}, ${f.town.st}: ${f.min < 1 ? "now" : clock(at + f.min * 60_000)}, passes ${f.miss < 1 ? "right over it" : `${Math.round(f.miss)} miles ${f.side}`}`}
              onClick={() => {
                rail.current?.scrollTo({
                  left: f.min * PX,
                  behavior: "smooth",
                });
                onTown(f);
              }}
            >
              <span>
                {f.own && <MapPin aria-hidden />}
                <b>{f.town.name}</b>
                {f.min < 1
                  ? "now"
                  : clock(at + f.min * 60_000).replace(/\s?[AP]M$/i, "")}
              </span>
            </button>
          ))}
        </div>
      </div>
      <span className={s.head} aria-hidden />
      <span className={s.puck} aria-hidden>
        <svg viewBox="0 0 28 28">
          <circle cx="14" cy="14" r="11" />
          <path
            d="M14 7l5.2 12.6-5.2-3-5.2 3z"
            transform={`rotate(${storm.to} 14 14)`}
          />
        </svg>
      </span>
    </div>
  );
}
