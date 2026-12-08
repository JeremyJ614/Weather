/**
 * A clock a clip can drive by hand (Jay's Social Corner). A clip recorded in real time plays back
 * as slowly as the device could draw it (a few frames a second on a phone at full size, the
 * stutter owners saw). With this clock the page's time stands still between frames: each frame the
 * recorder moves it forward by exactly 1/fps, runs what was due (timers, animation frames: the
 * map's camera glide, a globe's spin, a radar loop's step), and reads the picture. However long
 * drawing takes, the file plays at a fixed, even rate.
 *
 * It is installed on `?clean=1` pages only (see `armCapture`), before any map code loads, and
 * passes everything straight through until a recording starts. Pages that read `performance.now`,
 * `Date.now`, `setTimeout`, `setInterval` or `requestAnimationFrame` are moved by it with no
 * change of their own.
 */
type Fn = (...a: unknown[]) => void;
type Timer = {
  fn: Fn;
  args: unknown[];
  every: number; // 0 = once
  at: number; // due time (virtual) while the clock is ours
  handle: number | null; // real timer while it is not
  since: number; // real time it was set (to turn it virtual)
  ms: number;
};
type Frame = { cb: FrameRequestCallback; handle: number | null };

export type VClock = {
  /** Take the clock: from now the page's time only moves by `advance`. */
  start: () => void;
  /** Hand it back: timers and frames run in real time again, time continuing from where it was. */
  stop: () => void;
  /** Move time forward `ms`, running timers then animation frames due. */
  advance: (ms: number) => void;
  /** Run the animation frames asked for since, without moving time (a render after a repaint). */
  flush: () => void;
  /** Run `fn` with real timers and frames but the clock still (drawing the page's HTML needs them). */
  hold: <T>(fn: () => Promise<T>) => Promise<T>;
  /** True while a recording has the clock. */
  running: () => boolean;
  /** A real pause (the clock does not move), for waiting on tiles and the network. */
  wait: (ms: number) => Promise<void>;
};

declare global {
  interface Window {
    __sswxClock?: VClock;
  }
}

export function armClock(): VClock | null {
  if (typeof window === "undefined" || !/[?&]clean=1/.test(location.search))
    return null;
  if (window.__sswxClock) return window.__sswxClock;

  const real = {
    now: performance.now.bind(performance),
    date: Date.now.bind(Date),
    st: window.setTimeout.bind(window),
    ct: window.clearTimeout.bind(window),
    si: window.setInterval.bind(window),
    ci: window.clearInterval.bind(window),
    raf: window.requestAnimationFrame.bind(window),
    caf: window.cancelAnimationFrame.bind(window),
  };

  let ours = false; // a recording owns the clock
  let holding = 0; // depth of `hold`: real timers and frames, time still
  let vnow = 0;
  let dateAt = 0; // Date.now() when the recording took over, and vnow then
  let vAt = 0;
  /** Real clock minus the page's: kept so time carries on from where a recording left it. */
  let offset = 0;
  let next = 1;
  const timers = new Map<number, Timer>();
  const frames = new Map<number, Frame>();

  const now = () => (ours || holding ? vnow : real.now() - offset);
  const stamp = () => (ours || holding ? dateAt + (vnow - vAt) : real.date());

  function arm(id: number, t: Timer) {
    t.since = real.now();
    t.handle = (t.every ? real.si : real.st)(
      () => {
        if (!t.every) timers.delete(id);
        t.fn(...t.args);
      },
      Math.max(0, t.ms),
    );
  }

  /** Give a queued animation frame a real one to run on (it still reads the page's time). */
  function realFrame(id: number, f: Frame) {
    f.handle = real.raf(() => {
      frames.delete(id);
      f.cb(now());
    });
  }

  function setT(every: boolean) {
    return (fn: TimerHandler, ms = 0, ...args: unknown[]) => {
      const id = next++;
      // Only function handlers (nothing here uses the old string form).
      if (typeof fn !== "function") return 0;
      const cb = fn as Fn;
      const t: Timer = {
        fn: cb,
        args,
        every: every ? Math.max(1, ms) : 0,
        at: 0,
        handle: null,
        since: 0,
        ms,
      };
      timers.set(id, t);
      if (ours && !holding) t.at = vnow + Math.max(0, ms);
      else arm(id, t);
      return id;
    };
  }
  function clearT(id?: number) {
    const t = id == null ? undefined : timers.get(id);
    if (!t) return;
    if (t.handle != null) (t.every ? real.ci : real.ct)(t.handle);
    timers.delete(id!);
  }

  window.setTimeout = setT(false) as unknown as typeof setTimeout;
  window.setInterval = setT(true) as unknown as typeof setInterval;
  window.clearTimeout = clearT as unknown as typeof clearTimeout;
  window.clearInterval = clearT as unknown as typeof clearInterval;
  window.requestAnimationFrame = (cb) => {
    const id = next++;
    const f: Frame = { cb, handle: null };
    frames.set(id, f);
    if (!ours || holding) realFrame(id, f);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    const f = frames.get(id);
    if (!f) return;
    if (f.handle != null) real.caf(f.handle);
    frames.delete(id);
  };
  performance.now = now;
  Date.now = stamp;

  function runFrames() {
    const due = [...frames.entries()].filter(([, f]) => f.handle == null);
    for (const [id] of due) frames.delete(id);
    for (const [, f] of due) {
      try {
        f.cb(vnow);
      } catch (e) {
        // One page's error must not stop the clip.
        console.error(e);
      }
    }
  }

  const clock: VClock = {
    running: () => ours,
    wait: (ms) => new Promise((ok) => void real.st(ok, ms)),
    start() {
      if (ours) return;
      vnow = real.now() - offset;
      vAt = vnow;
      dateAt = real.date();
      ours = true;
      // What was waiting in real time now waits in ours, with the time it had left.
      for (const t of timers.values()) {
        if (t.handle == null) continue;
        (t.every ? real.ci : real.ct)(t.handle);
        const left = t.every
          ? t.every - ((real.now() - t.since) % t.every)
          : Math.max(0, t.ms - (real.now() - t.since));
        t.handle = null;
        t.at = vnow + left;
      }
      for (const f of frames.values())
        if (f.handle != null) {
          real.caf(f.handle);
          f.handle = null;
        }
    },
    stop() {
      if (!ours) return;
      ours = false;
      offset = real.now() - vnow;
      for (const [id, t] of timers) {
        const left = Math.max(0, t.at - vnow);
        if (t.every) {
          // The wait left in this period, then the interval carries on at its own pace.
          const { every, fn, args } = t;
          t.since = real.now();
          t.handle = real.st(() => {
            t.handle = real.si(() => fn(...args), every);
            t.since = real.now();
            fn(...args);
          }, left);
        } else {
          t.ms = left;
          arm(id, t);
        }
      }
      for (const [id, f] of frames) if (f.handle == null) realFrame(id, f);
    },
    advance(ms) {
      if (!ours) return;
      const to = vnow + ms;
      for (let guard = 0; guard < 10_000; guard++) {
        let pick: [number, Timer] | null = null;
        for (const e of timers) {
          if (e[1].handle != null || e[1].at > to) continue;
          if (!pick || e[1].at < pick[1].at) pick = e;
        }
        if (!pick) break;
        const [id, t] = pick;
        vnow = Math.max(vnow, t.at);
        if (t.every) t.at += t.every;
        else timers.delete(id);
        try {
          t.fn(...t.args);
        } catch (e) {
          console.error(e);
        }
      }
      vnow = to;
      runFrames();
    },
    flush() {
      if (ours) runFrames();
    },
    async hold(fn) {
      if (!ours) return fn();
      // Frames the page queued for the next step run now, in real time, at the time it is; a map
      // that is mid-glide has one queued, and asking it to repaint does nothing until that runs.
      if (!holding++)
        for (const [id, f] of frames) if (f.handle == null) realFrame(id, f);
      try {
        return await fn();
      } finally {
        if (!--holding)
          for (const f of frames.values())
            if (f.handle != null) {
              real.caf(f.handle);
              f.handle = null;
            }
      }
    },
  };
  window.__sswxClock = clock;
  return clock;
}
