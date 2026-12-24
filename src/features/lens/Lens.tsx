"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import { MapPin, Search, X } from "lucide-react";
import { FROM, Loupe, R, TURN, type Hour, type LensMap } from "./loupe";
import type { Probe, Touch } from "./probe";
import s from "./Lens.module.css";

const SEEN = "wx:lens";
const seen = (now?: boolean) => {
  try {
    if (now) localStorage.setItem(SEEN, "1");
    return !!localStorage.getItem(SEEN);
  } catch {
    /* private window: the tip isn't worth repeating there */
    return true;
  }
};
const KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * The inspector lens (owner's pick zzw2a:6, upgrade 7.4). Press and hold the map and a glass
 * magnifier rises over the finger, its bezel is the map's own color key, and it says the exact
 * value there, what that means, where it is and how it went through the last hour. Let go and it
 * stays; tap the map to put it away.
 */
export function Lens({
  map,
  ready,
  probe,
  touch,
  onOpen,
  low = false,
  ask = 0,
}: {
  map: RefObject<unknown>;
  ready: boolean;
  /** Reads the map; none where a map is only a picture: then it just magnifies. */
  probe: Probe | null;
  touch: Touch;
  onOpen?: (on: boolean) => void;
  /** The button sits lower, under another one. */
  low?: boolean;
  /** Goes up by one each time something else on the page asks for the lens. */
  ask?: number;
}) {
  const [on, setOn] = useState(false);
  const [held, setHeld] = useState(false);
  const [tip, setTip] = useState(false);
  const [place, setPlace] = useState("");
  const [high, setHigh] = useState(false);
  const [hour, setHour] = useState<Hour | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const loupe = useRef<Loupe | null>(null);
  const look = probe?.look ?? null;

  useEffect(() => {
    const m = map.current as LensMap | null;
    if (!ready || !m) return;
    const l = new Loupe(m, root, touch, {
      on: (is) => {
        setOn(is);
        if (is) {
          seen(true);
          setTip(false);
        }
        onOpen?.(is);
      },
      held: setHeld,
      high: setHigh,
      place: setPlace,
      hour: (h) =>
        setHour((was) =>
          was && h && was.a === h.a && was.b === h.b && was.peak === h.peak
            ? was
            : h,
        ),
    });
    loupe.current = l;
    return () => {
      l.end();
      loupe.current = null;
    };
  }, [map, ready, touch, onOpen]);
  useEffect(() => {
    const t = setTimeout(() => loupe.current?.use(probe), 0);
    return () => clearTimeout(t);
  }, [probe, ready]);
  // The glass is on the page now: fill it.
  useEffect(() => {
    if (on) loupe.current?.moved();
  }, [on]);
  useEffect(() => loupe.current?.hour(), [hour]);
  useEffect(() => {
    if (!ask) return;
    const t = setTimeout(() => loupe.current?.open(), 0);
    return () => clearTimeout(t);
  }, [ask]);
  useEffect(() => {
    if (!on) return;
    const esc = (e: KeyboardEvent) =>
      e.key === "Escape" && loupe.current?.close();
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [on]);

  // Told once, the first time someone sees a map.
  useEffect(() => {
    if (!ready || seen()) return;
    const a = setTimeout(() => setTip(true), 3500);
    const b = setTimeout(() => setTip(false), 11500);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [ready]);

  const step = 100 / Math.max(1, (look?.colors.length ?? 1) - 1);
  return (
    <>
      <button
        type="button"
        className={s.start}
        data-low={low || undefined}
        aria-pressed={on}
        aria-label="Inspector lens: read any spot on the map"
        onClick={() => (on ? loupe.current?.close() : loupe.current?.open())}
      >
        <Search aria-hidden />
      </button>
      {tip && !on && (
        <span className={s.tip} data-low={low || undefined} role="status">
          Press and hold the map to read any spot
        </span>
      )}
      {on && (
        <div
          ref={root}
          className={s.root}
          data-held={held || undefined}
          style={
            {
              "--ramp": look
                ? `conic-gradient(from ${FROM}deg, ${look.colors.map((c, i) => `${c} ${((i * step * TURN) / 100).toFixed(1)}deg`).join(", ")}, transparent ${TURN}deg)`
                : "none",
            } as CSSProperties
          }
        >
          <i data-p="stalk" className={s.stalk} aria-hidden />
          <div
            data-p="glass"
            className={s.glass}
            role="application"
            tabIndex={0}
            aria-label="Inspector lens. Arrow keys move it, Escape puts it away."
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              loupe.current?.grab(e);
            }}
            onPointerMove={(e) => loupe.current?.slide(e)}
            onPointerUp={() => loupe.current?.drop()}
            onPointerCancel={() => loupe.current?.drop()}
            onKeyDown={(e) => {
              const go = KEYS[e.key];
              if (!go) return;
              e.preventDefault();
              const by = e.shiftKey ? 30 : 8;
              loupe.current?.nudge(go[0] * by, go[1] * by);
            }}
          >
            <div className={s.pop}>
              <canvas
                data-p="eye"
                className={s.eye}
                width={R * 4}
                height={R * 4}
              />
              <i className={s.shine} aria-hidden />
              <i className={s.cross} aria-hidden />
              {look && (
                <>
                  <i className={s.bezel} aria-hidden />
                  <i data-p="hand" className={s.hand} aria-hidden />
                  <b data-p="plate" className={s.plate} aria-hidden />
                </>
              )}
            </div>
          </div>
          <div className={s.info} data-high={high || undefined}>
            <span className={s.text}>
              {look ? (
                <b data-p="words" />
              ) : (
                <b>
                  This map comes as a finished picture, with no numbers to read
                </b>
              )}
              <small>
                <MapPin aria-hidden />
                {place || "Finding the place…"}
              </small>
            </span>
            {look && (
              <span className={s.hour} data-none={!hour || undefined}>
                <canvas data-p="hour" aria-hidden />
                {hour ? (
                  <small>
                    <i>{hour.a}</i>
                    {hour.peak && <em>High {hour.peak}</em>}
                    <i>{hour.b}</i>
                  </small>
                ) : (
                  <em>{probe?.hint ?? "Reading the last hour…"}</em>
                )}
              </span>
            )}
            <button
              type="button"
              aria-label="Put the lens away"
              onClick={() => loupe.current?.close()}
            >
              <X aria-hidden />
            </button>
          </div>
          <p data-p="said" className="sr-only" role="status" />
        </div>
      )}
    </>
  );
}
