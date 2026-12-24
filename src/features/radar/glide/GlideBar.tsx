"use client";

import {
  useEffect,
  useRef,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Gauge, Pause, Play, RefreshCw, Waves } from "lucide-react";
import type { Clock } from "./clock";
import s from "./Glide.module.css";

const none = () => 0;
export const clockTime = (t: number) =>
  new Date(t).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });

const agoOf = (min: number) =>
  Math.max(0, Math.round(Date.now() / 60_000 - min));

/** The moment on the map, over its corner: "2:35 PM", and how long ago that was. */
export function GlideStamp({ clock }: { clock: Clock }) {
  const min = useSyncExternalStore(clock.listen, clock.minute, none);
  const ago = agoOf(min);
  return (
    <span className={s.stamp}>
      <b>{min ? clockTime(min * 60_000) : ""}</b>
      <i>
        {ago < 6
          ? "Newest scan"
          : ago < 100
            ? `${ago} min ago`
            : `${Math.floor(ago / 60)} hr ${ago % 60} min ago`}
      </i>
    </span>
  );
}

/** The loop's bar: a dot for every real scan, and a playhead that slides between them. */
export function Track({
  clock,
  times,
  onSeek,
}: {
  clock: Clock;
  times: number[];
  onSeek: (t: number) => void;
}) {
  const head = useRef<HTMLSpanElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const from = times[0];
  const span = Math.max(1, times[times.length - 1] - from);
  useEffect(() => {
    const draw = () => {
      const u = Math.max(0, Math.min(1, (clock.t - from) / span));
      if (head.current)
        head.current.style.transform = `translateX(${(u * 100).toFixed(2)}%)`;
      if (fill.current)
        fill.current.style.transform = `scaleX(${u.toFixed(4)})`;
      if (input.current) input.current.value = String(clock.t);
    };
    draw();
    return clock.listen(draw);
  }, [clock, from, span]);
  return (
    <div className={s.track}>
      <span className={s.rail}>
        <span ref={fill} className={s.fill} />
      </span>
      {times.map((t) => (
        <i
          key={t}
          className={s.dot}
          style={{ left: `${((t - from) / span) * 100}%` }}
        />
      ))}
      <span ref={head} className={s.head}>
        <b />
      </span>
      <input
        ref={input}
        type="range"
        min={from}
        max={from + span}
        step={60_000}
        defaultValue={from + span}
        aria-label="Time on the radar"
        onChange={(e) => {
          e.target.setAttribute("aria-valuetext", clockTime(+e.target.value));
          onSeek(+e.target.value);
        }}
      />
    </div>
  );
}

/** Two or three choices side by side. */
export function Pair<T extends string | number>({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: T;
  options: [T, ReactNode][];
  onPick: (v: T) => void;
}) {
  const at = options.findIndex(([v]) => v === value);
  return (
    <div
      className={s.pair}
      role="group"
      aria-label={label}
      style={{ "--n": options.length, "--at": at } as CSSProperties}
    >
      <span className={s.pill} aria-hidden />
      {options.map(([v, text]) => (
        <button
          key={String(v)}
          type="button"
          aria-pressed={v === value}
          onClick={() => onPick(v)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

const SPEEDS = [0.5, 1, 2];
export function Speed({
  value,
  onPick,
}: {
  value: number;
  onPick: (v: number) => void;
}) {
  return (
    <button
      type="button"
      className={s.speed}
      aria-label={`Speed: ${value} times. Tap to change.`}
      onClick={() => onPick(SPEEDS[(SPEEDS.indexOf(value) + 1) % 3])}
    >
      <Gauge aria-hidden />
      {value === 0.5 ? "½×" : `${value}×`}
    </button>
  );
}

/** The live loop's controls: play, the bar, how far back, how it moves and how fast. */
export function GlideBar({
  playing,
  up,
  told,
  clock,
  times,
  hint,
  span,
  onSpan,
  smooth,
  onSmooth,
  speed,
  onSpeed,
  onPlay,
  onSeek,
  onRefresh,
}: {
  playing: boolean;
  up: boolean;
  told: { have: number; need: number } | null;
  clock: Clock;
  times: number[];
  /** What Play would bring, before it has. */
  hint: string;
  /** How far back the loop reaches, in minutes; 0 when the map decides that itself. */
  span: number;
  onSpan: (v: number) => void;
  smooth: boolean;
  onSmooth: (v: boolean) => void;
  speed: number;
  onSpeed: (v: number) => void;
  onPlay: () => void;
  onSeek: (t: number) => void;
  onRefresh: () => void;
}) {
  const share = told?.need ? told.have / told.need : 0;
  return (
    <div className={s.bar}>
      <div className={s.line}>
        <button
          type="button"
          className={s.play}
          aria-label={playing ? "Pause" : "Play"}
          onClick={onPlay}
        >
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
        </button>
        {up && times.length > 1 ? (
          <Track clock={clock} times={times} onSeek={onSeek} />
        ) : playing ? (
          <span className={s.load} role="status">
            <span className={s.rail}>
              <span
                className={s.fill}
                style={{ transform: `scaleX(${share.toFixed(3)})` }}
              />
            </span>
            {told?.need
              ? `Loading the loop: ${told.have} of ${told.need} scans`
              : "Loading the loop"}
          </span>
        ) : (
          <span className={s.hint}>{hint}</span>
        )}
        <button
          type="button"
          className={s.key}
          aria-label="Refresh"
          onClick={onRefresh}
        >
          <RefreshCw aria-hidden />
        </button>
      </div>
      <div className={s.chips}>
        {span > 0 && (
          <Pair
            label="How far back"
            value={span}
            options={[
              [60, "1 hr"],
              [120, "2 hr"],
            ]}
            onPick={onSpan}
          />
        )}
        <Pair
          label="How it moves"
          value={smooth ? "smooth" : "scans"}
          options={[
            [
              "smooth",
              <>
                <Waves aria-hidden />
                Smooth
              </>,
            ],
            ["scans", "Real scans"],
          ]}
          onPick={(v) => onSmooth(v === "smooth")}
        />
        <Speed value={speed} onPick={onSpeed} />
      </div>
    </div>
  );
}
