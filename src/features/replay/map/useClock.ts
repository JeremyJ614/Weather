import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

/**
 * The replay clock (Z2 #08).
 *
 * Advancing by the wall-clock delta means a dropped frame advances the storm
 * by the whole gap, so on a struggling device the replay genuinely runs fast
 * and a chase that took four hours finishes in three (B-006). Elapsed time is
 * accumulated instead and spent in fixed steps, so the simulation advances by
 * the same amount per step whatever the frame rate.
 *
 * A long stall — a backgrounded tab, a garbage collection pause — is clamped
 * rather than replayed in one jump, because catching up sixty seconds in one
 * frame teleports every tornado across the map.
 */
const STEP = 1 / 60;
const MAX_CATCHUP = 0.25;

/**
 * Playback speeds, as the owner specified them.
 *
 * The spread is wide on purpose: 1x is what the chase actually felt like, and
 * 750x puts a fifteen-hour drive into about a minute. The gaps between the
 * fast steps are large because at those rates a factor of two is barely
 * perceptible — what matters is being able to reach "the whole day quickly"
 * without stepping through six intermediate speeds to get there.
 *
 * They live here rather than in the page because the clock's starting speed
 * has to be one of them. It was not: the clock opened at 8x, which is on
 * nobody's button, so the transport showed no speed selected and there was no
 * way back to 8x once you left it.
 */
export const SPEEDS = [1, 10, 60, 150, 300, 500, 750] as const;

/** Where the clock starts. Fast enough that something is happening. */
export const DEFAULT_SPEED: (typeof SPEEDS)[number] = 10;

/**
 * How often the page itself (React state) hears the time while playing. Everything that
 * must move every frame (the map, the playhead, the digits) reads `now` instead, so
 * sixty re-renders of the whole replay page a second become five (Z4 c01).
 */
const COARSE_MS = 200;

/** The clock's exact time: read it with `get`, hear every frame with `subscribe`. No React state. */
export interface ClockNow {
  get: () => number;
  subscribe: (fn: () => void) => () => void;
}

const NO_SKIPS: readonly (readonly [number, number])[] = [];

/** The exact time, re-rendering only the component that asks for it. */
export function useNow(now: ClockNow): number {
  return useSyncExternalStore(now.subscribe, now.get, now.get);
}

/**
 * The exact time, at most every `ms` of wall time (the last move always lands).
 *
 * Digits and a playhead redrawn sixty times a second cost a phone layout and
 * Intl work on every frame for changes nobody can read that fast; the map
 * still moves every frame (Upgrade A7: archive lag).
 */
export function useNowEvery(now: ClockNow, ms: number): number {
  const shown = useRef(now.get());
  const subscribe = useCallback(
    (cb: () => void) => {
      let last = 0;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const fire = () => {
        timer = null;
        last = performance.now();
        shown.current = now.get();
        cb();
      };
      shown.current = now.get();
      const off = now.subscribe(() => {
        const since = performance.now() - last;
        if (since >= ms) {
          if (timer) clearTimeout(timer);
          fire();
        } else if (!timer) timer = setTimeout(fire, ms - since);
      });
      return () => {
        off();
        if (timer) clearTimeout(timer);
      };
    },
    [now, ms],
  );
  const get = () => shown.current;
  return useSyncExternalStore(subscribe, get, get);
}

export interface ReplayClock {
  /** Seconds from T0. Updated about five times a second while playing, at once on a seek or a pause. */
  at: number;
  /** The same time, exact and per frame, outside React state. */
  now: ClockNow;
  playing: boolean;
  speed: number;
  seek: (to: number) => void;
  /** Where playback last jumped to after skipping a night, or null. */
  jumped: number | null;
  toggle: () => void;
  play: () => void;
  pause: () => void;
  restart: () => void;
  setSpeed: (s: number) => void;
}

export function useClock(
  window_: [number, number],
  initialSpeed: number = DEFAULT_SPEED,
  /** Spans playback leaps over (the overnight stops of a chase over several days). */
  skips: readonly (readonly [number, number])[] = NO_SKIPS,
): ReplayClock {
  const [from, to] = window_;
  const [at, setAt] = useState(from);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(initialSpeed);
  const [jumped, setJumped] = useState<number | null>(null);
  const leaps = useRef(skips);
  useEffect(() => {
    leaps.current = skips;
  }, [skips]);

  const raf = useRef<number | null>(null);
  const last = useRef(0);
  const debt = useRef(0);
  const store = useRef({ t: from, subs: new Set<() => void>() });
  const now = useMemo<ClockNow>(
    () => ({
      get: () => store.current.t,
      subscribe: (fn) => {
        store.current.subs.add(fn);
        return () => {
          store.current.subs.delete(fn);
        };
      },
    }),
    [],
  );
  const emit = useCallback((t: number) => {
    store.current.t = t;
    for (const fn of [...store.current.subs]) fn();
  }, []);

  // A new day starts at its own beginning, not at the last one's offset.
  // A new window (another event) starts over, paused.
  const [win, setWin] = useState(`${from}:${to}`);
  if (win !== `${from}:${to}`) {
    setWin(`${from}:${to}`);
    setAt(from);
    setPlaying(false);
    setJumped(null);
  }
  useLayoutEffect(() => {
    emit(from);
  }, [from, to, emit]);

  useEffect(() => {
    if (!playing) return undefined;
    last.current = performance.now();
    debt.current = 0;
    let coarse = last.current;

    const tick = (ts: number) => {
      const elapsed = Math.min(MAX_CATCHUP, (ts - last.current) / 1000);
      last.current = ts;
      debt.current += elapsed;

      let advance = 0;
      while (debt.current >= STEP) {
        debt.current -= STEP;
        advance += STEP * speed;
      }

      if (advance > 0) {
        let next = store.current.t + advance;
        const leap = leaps.current.find(([a, b]) => next > a && next < b);
        if (leap) {
          next = leap[1];
          setJumped(next);
          setAt(next);
        }
        if (next >= to) {
          emit(to);
          setAt(to);
          setPlaying(false);
          return;
        }
        emit(next);
        if (ts - coarse >= COARSE_MS) {
          coarse = ts;
          setAt(next);
        }
      }
      raf.current = requestAnimationFrame(tick);
    };

    raf.current = requestAnimationFrame(tick);
    const live = store.current;
    return () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
      // Paused or re-timed: the page hears the exact time, not the last coarse one.
      setAt(live.t);
    };
  }, [playing, speed, to, emit]);

  const seek = useCallback(
    (next: number) => {
      const t = Math.min(to, Math.max(from, next));
      emit(t);
      setAt(t);
    },
    [from, to, emit],
  );

  return {
    at,
    now,
    playing,
    speed,
    seek,
    jumped,
    toggle: useCallback(() => setPlaying((p) => !p), []),
    play: useCallback(() => setPlaying(true), []),
    pause: useCallback(() => setPlaying(false), []),
    restart: useCallback(() => {
      emit(from);
      setAt(from);
      setPlaying(true);
    }, [from, emit]),
    setSpeed,
  };
}
