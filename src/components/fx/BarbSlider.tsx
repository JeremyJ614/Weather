"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { barbParts, ktToMph, windWord } from "@/lib/fx/barb";
import s from "./BarbSlider.module.css";

const MAX = 100;

/** The barb for a speed, drawn with the staff pointing up: flags, full and half barbs. */
function Barb({ kt }: { kt: number }) {
  const { flags, full, half } = barbParts(kt);
  const items: React.ReactNode[] = [
    <line key="s" x1="0" y1="0" x2="0" y2="-24" />,
  ];
  let y = -24;
  for (let i = 0; i < flags; i++) {
    items.push(
      <polygon
        key={`f${i}`}
        points={`0,${y} 12,${y + 3} 0,${y + 6}`}
        strokeWidth="1"
      />,
    );
    y += 7;
  }
  for (let i = 0; i < full; i++) {
    items.push(<line key={`b${i}`} x1="0" y1={y} x2="12" y2={y - 4} />);
    y += 4.5;
  }
  if (half) items.push(<line key="h" x1="0" y1={y} x2="6" y2={y - 2} />);
  return <>{items}</>;
}

/**
 * A slider whose thumb is a real wind barb. Drag and the barb grows flags and barbs (a half barb
 * is 5 knots, a full barb 10, a flag 50), the word moves from Light to Hurricane force, and
 * streaks in the track race faster. A real slider for keyboards and screen readers.
 */
export function BarbSlider({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (kt: number) => void;
  label: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(300);
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const set = (v: number) =>
    onChange(Math.max(0, Math.min(MAX, Math.round(v / 5) * 5)));
  const at = (e: PointerEvent) => {
    const r = track.current?.getBoundingClientRect();
    if (r) set(((e.clientX - r.left) / r.width) * MAX);
  };
  const key = (e: KeyboardEvent) => {
    const d = /Right|Up/.test(e.key)
      ? 5
      : /Left|Down/.test(e.key)
        ? -5
        : e.key === "PageUp"
          ? 20
          : e.key === "PageDown"
            ? -20
            : 0;
    if (e.key === "Home") set(0);
    else if (e.key === "End") set(MAX);
    else if (d) set(value + d);
    else return;
    e.preventDefault();
  };
  // Fixed streaks so the track does not reshuffle on every render.
  const streaks = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => ({
        top: 5 + ((i * 37) % 44),
        len: 22 + ((i * 53) % 40),
        k: 0.6 + ((i * 29) % 80) / 100,
        delay: -((i * 0.73) % 6),
      })),
    [],
  );
  const speed = 7 / (0.35 + value / 40); // seconds to cross; faster as the wind rises
  const thumb = Math.max(26, Math.min(w - 26, (value / MAX) * w));
  return (
    <div className={s.box}>
      <div className={s.top}>
        <span>
          <small>Wind alert at</small>
          <b>
            {value} <i>kt</i>
          </b>
        </span>
        <span className={s.word}>
          {windWord(value)}
          <small>{Math.round(ktToMph(value))} mph</small>
        </span>
      </div>
      <div
        ref={track}
        className={s.track}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={MAX}
        aria-valuenow={value}
        aria-valuetext={`${value} knots, ${windWord(value)}`}
        onKeyDown={key}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          at(e);
        }}
        onPointerMove={(e) => e.buttons && at(e)}
      >
        <div
          className={s.fill}
          style={{ transform: `scaleX(${value / MAX})` }}
        />
        {streaks.map((k, i) => (
          <i
            key={i}
            className={s.streak}
            style={{
              top: k.top,
              width: k.len,
              opacity: Math.min(1, value / 35),
              animationDuration: `${(speed / k.k).toFixed(2)}s`,
              animationDelay: `${k.delay}s`,
            }}
          />
        ))}
        <svg
          className={s.thumb}
          viewBox="-26 -26 52 52"
          style={{ transform: `translate(${thumb - 26}px, -50%)` }}
        >
          <g className={s.barb}>
            <Barb kt={value} />
          </g>
          <circle r="4" className={s.dot} />
        </svg>
      </div>
      <p className={s.help}>
        The thumb is a real wind barb: half barb 5, full barb 10, flag 50 knots.
      </p>
    </div>
  );
}
