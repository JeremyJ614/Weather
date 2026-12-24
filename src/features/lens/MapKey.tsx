"use client";

import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import {
  BINS,
  drawn,
  inkAlong,
  type Look,
  type Probe,
  type Touch,
} from "./probe";
import s from "./MapKey.module.css";

const TALL = 46;
type Mp = {
  on: (e: "moveend", f: () => void) => void;
  off: (e: "moveend", f: () => void) => void;
};

/** The skyline: a bar for every step of the key, as tall as there is of it on the map. */
function draw(
  el: HTMLCanvasElement,
  have: number[],
  ink: (at: number) => string,
  touched: number | null,
) {
  const W = el.clientWidth;
  if (!W) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  if (el.width !== Math.round(W * dpr)) {
    el.width = Math.round(W * dpr);
    el.height = TALL * dpr;
  }
  const g = el.getContext("2d");
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, TALL);
  const w = W / BINS;
  for (let i = 0; i < BINS; i++) {
    const h = have[i] * (TALL - 7);
    if (h < 0.4) continue;
    const near =
      touched === null
        ? 1
        : Math.max(0.2, 1 - Math.abs((i + 0.5) / BINS - touched) * 11);
    const c = ink((i + 0.5) / BINS);
    g.globalAlpha = 0.92 * near;
    g.fillStyle = c;
    g.beginPath();
    g.roundRect(i * w + 0.7, TALL - h, w - 1.4, h + 3, [2, 2, 0, 0]);
    g.fill();
    // Its lit top.
    g.globalAlpha = 0.85 * near;
    g.fillStyle = "#fff";
    g.fillRect(i * w + 1.2, TALL - h, w - 2.4, 1.2);
  }
  g.globalAlpha = 1;
}

/**
 * The live color key (owner's pick zzw11:20, upgrade 7.4): a slim tube of lit color with a
 * skyline standing on it that shows how much of each value is on the screen right now. Touch the
 * map with the lens and a glass bead runs to the exact value. The key it replaced is one tap away
 * in Admin → Designs → Map keys.
 */
export function MapKey({
  look,
  probe,
  touch,
  map,
  ready,
  pins = [],
  reads = true,
}: {
  look: Look;
  probe: Probe | null;
  touch: Touch;
  map: RefObject<unknown>;
  ready: boolean;
  /** The strongest value anywhere (a needle) and your own place (a ring). */
  pins?: { at: number; kind: "top" | "here" }[];
  /** The lens is on this map, so the key can say how to use it. */
  reads?: boolean;
}) {
  const sky = useRef<HTMLCanvasElement>(null);
  const bead = useRef<HTMLSpanElement>(null);
  const flag = useRef<HTMLElement>(null);
  const root = useRef<HTMLElement>(null);
  const [none, setNone] = useState(false);
  const [some, setSome] = useState(false);
  const ink = useMemo(
    () => (ready ? inkAlong(look.colors) : null),
    [look, ready],
  );
  // The bars as they stand, on their way to where they should be.
  const bars = useRef({
    now: new Array<number>(BINS).fill(0),
    to: new Array<number>(BINS).fill(0),
    raf: 0,
  });
  const at = useRef<number | null>(null);
  const calm = useRef(false);
  const run = useEffectEvent(() => {
    const b = bars.current;
    cancelAnimationFrame(b.raf);
    const step = () => {
      let far = 0;
      for (let i = 0; i < BINS; i++) {
        const d = b.to[i] - b.now[i];
        b.now[i] += calm.current ? d : d * 0.2;
        far = Math.max(far, Math.abs(d));
      }
      if (sky.current && ink) draw(sky.current, b.now, ink, at.current);
      if (far > 0.004) b.raf = requestAnimationFrame(step);
    };
    step();
  });

  // What's on the screen: again when the map moves, when the picture does, and as a loop plays.
  const asked = useRef({ busy: false, last: 0 });
  const measure = useEffectEvent(async () => {
    const a = asked.current;
    if (a.busy || !probe?.spread) return;
    a.busy = true;
    a.last = performance.now();
    const got = await Promise.resolve(probe.spread()).catch(() => undefined);
    a.busy = false;
    bars.current.to = got
      ? got.map((x) => Math.sqrt(x))
      : new Array(BINS).fill(0);
    setNone(got === null);
    setSome(!!got);
    run();
  });
  useEffect(() => {
    const m = map.current as Mp | null;
    if (!ready || !m || !probe?.spread) return;
    calm.current =
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.dataset.tier === "low";
    let t = setTimeout(measure, 300);
    const soon = () => {
      clearTimeout(t);
      t = setTimeout(measure, 260);
    };
    // A playing loop is measured about three times a second, and once more when it stops.
    let last: ReturnType<typeof setTimeout> | undefined;
    const beat = () => {
      const gap = calm.current ? 1500 : 330;
      const wait = asked.current.last + gap - performance.now();
      clearTimeout(last);
      if (wait <= 0) void measure();
      else last = setTimeout(measure, wait);
    };
    m.on("moveend", soon);
    const off = probe.listen?.(beat);
    const b = bars.current;
    return () => {
      clearTimeout(t);
      clearTimeout(last);
      m.off("moveend", soon);
      off?.();
      cancelAnimationFrame(b.raf);
    };
  }, [map, ready, probe]);
  useEffect(() => {
    const el = sky.current;
    if (!el) return;
    const ro = new ResizeObserver(() => run());
    ro.observe(el);
    return () => ro.disconnect();
  }, [ink]);

  // The bead: moved straight, sixty times a second if need be.
  const place = useEffectEvent(() => {
    const v = touch.v;
    const el = bead.current;
    const box = root.current;
    if (!el || !box || !ink) return;
    const on = v !== undefined && drawn(look, v ?? null);
    box.dataset.touched = v === undefined ? "" : on ? "on" : "none";
    at.current = on ? look.at(v as number) : v === undefined ? null : -1;
    if (on) {
      const a = at.current as number;
      el.style.transform = `translate3d(${(a * (sky.current?.clientWidth ?? 0)).toFixed(1)}px,0,0)`;
      box.style.setProperty("--c", ink(a));
      if (flag.current) {
        flag.current.textContent = look.text(v as number);
        flag.current.style.transform = `translateX(${(-a * 100).toFixed(1)}%)`;
      }
    }
    if (sky.current) draw(sky.current, bars.current.now, ink, at.current);
  });
  useEffect(() => {
    place();
    return touch.listen(place);
  }, [touch, look, ink]);

  const ramp = `linear-gradient(90deg, ${look.colors.join(", ")})`;
  return (
    <figure
      ref={root}
      className={s.key}
      data-touched=""
      aria-label={`${look.label} color key: ${look.ticks[0]?.text} to ${look.ticks.at(-1)?.text} ${look.unit}`}
      style={{ "--ramp": ramp } as CSSProperties}
    >
      <figcaption>
        <b>{look.label}</b>
        <small>{look.unit}</small>
      </figcaption>
      <div className={s.stage}>
        <canvas ref={sky} className={s.sky} aria-hidden />
        {none && <em className={s.none}>None of it on this part of the map</em>}
        <div className={s.tube} aria-hidden>
          <i className={s.glow} />
          <i className={s.bar} />
        </div>
        {pins.map((p) => (
          <i
            key={p.kind}
            className={p.kind === "top" ? s.top : s.here}
            style={{ left: `${p.at * 100}%` }}
            aria-hidden
          />
        ))}
        <span ref={bead} className={s.bead} aria-hidden>
          <i />
          <b ref={flag} />
        </span>
      </div>
      <div className={s.ticks} aria-hidden>
        {look.ticks.map((t) => (
          <span
            key={t.at}
            style={{
              left: `${t.at * 100}%`,
              transform: `translateX(${-t.at * 100}%)`,
            }}
          >
            {t.text}
          </span>
        ))}
      </div>
      <p className={s.how}>
        {some && <span>Tall bars: the most of it on screen.</span>}
        {pins.some((p) => p.kind === "top") && (
          <span>
            <i className={s.isTop} /> Strongest now
          </span>
        )}
        {pins.some((p) => p.kind === "here") && (
          <span>
            <i className={s.isHere} /> Your place
          </span>
        )}
        {reads && <span>Press and hold the map to read it.</span>}
      </p>
    </figure>
  );
}
