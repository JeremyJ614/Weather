"use client";

import {
  Children,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import s from "./Paged.module.css";

const WIDE = ["(min-width: 900px)", "(min-width: 600px)"];
const watch = (tell: () => void) => {
  const all = WIDE.map((q) => matchMedia(q));
  all.forEach((m) => m.addEventListener("change", tell));
  return () => all.forEach((m) => m.removeEventListener("change", tell));
};
const across = () =>
  matchMedia(WIDE[0]).matches ? 4 : matchMedia(WIDE[1]).matches ? 3 : 2;

/** The page numbers to show: always `n` of them when there are that many, `page` near the middle. */
export function span(page: number, pages: number, n: number) {
  const from = Math.max(0, Math.min(page - (n >> 1), pages - n));
  return Array.from({ length: Math.min(n, pages) }, (_, i) => from + i);
}

/**
 * Cards in clean pages (upgrade 10.4, owner's pick zzg:0): each page is dealt like a hand of
 * cards from the foot of the table, a swipe or the number bar turns it, and the old hand is
 * gathered up first. Every card is in the page's HTML, so links and search engines see them all.
 */
export function Paged({
  label,
  rows = 2,
  children,
}: {
  /** What is being paged, for screen readers and to remember the page on the way back. */
  label: string;
  rows?: number;
  children: ReactNode;
}) {
  const cards = Children.toArray(children);
  const cols = useSyncExternalStore(watch, across, () => 2);
  const per = cols * rows;
  const pages = Math.ceil(cards.length / per);
  // The first card shown, so turning the phone keeps your place.
  const [first, setFirst] = useState(0);
  const [going, setGoing] = useState(0);
  const page = Math.min(pages - 1, Math.floor(first / per));
  const grid = useRef<HTMLOListElement>(null);
  const timer = useRef(0);
  const key = `paged:${label}`;

  useEffect(() => {
    // Back from a card: the page you left. After the first paint, so the server's page matches.
    const t = setTimeout(() => {
      try {
        const was = Number(sessionStorage.getItem(key));
        if (was) setFirst(was);
      } catch {}
    });
    return () => clearTimeout(t);
  }, [key]);
  useEffect(() => {
    // The next hand's pictures come in before it is dealt.
    const t = setTimeout(() => {
      grid.current
        ?.querySelectorAll<HTMLImageElement>("[data-soon] img")
        .forEach((i) => (i.loading = "eager"));
    }, 900);
    return () => clearTimeout(t);
  }, [page, per]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const go = (to: number) => {
    const p = Math.max(0, Math.min(pages - 1, to));
    if (p === page || going) return;
    try {
      sessionStorage.setItem(key, String(p * per));
    } catch {}
    if (matchMedia("(prefers-reduced-motion: reduce)").matches)
      return setFirst(p * per);
    setGoing(Math.sign(p - page));
    timer.current = window.setTimeout(() => {
      setFirst(p * per);
      setGoing(0);
    }, 210);
  };

  // A swipe drags the whole hand, and lets it spring back if it wasn't meant.
  const drag = useRef<{ x: number; y: number; t: number; by: number } | null>(
    null,
  );
  const pull = (by: number) => {
    grid.current?.style.setProperty("--pull", `${by}px`);
    grid.current?.style.setProperty("--turn", `${by * 0.035}deg`);
    grid.current?.toggleAttribute("data-held", by !== 0);
  };
  const moved = useRef(false);
  const end = () => {
    const d = drag.current;
    drag.current = null;
    pull(0);
    if (!d) return;
    moved.current = d.by !== 0;
    const fast = Math.abs(d.by) / (performance.now() - d.t) > 0.45;
    if (Math.abs(d.by) > 90 || (fast && Math.abs(d.by) > 24))
      go(page - Math.sign(d.by));
  };

  const nums = span(page, pages, cols === 2 ? 5 : 7);
  const from = page * per;
  return (
    <section
      aria-label={label}
      className={s.paged}
      style={{ "--cols": cols } as CSSProperties}
    >
      <ol
        ref={grid}
        className={s.hand}
        data-going={going || undefined}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button) return;
          drag.current = {
            x: e.clientX,
            y: e.clientY,
            t: performance.now(),
            by: 0,
          };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const by = e.clientX - d.x;
          if (!d.by && Math.abs(by) < 9) return;
          if (!d.by) {
            try {
              grid.current?.setPointerCapture(e.pointerId);
            } catch {}
          }
          // Past either end it gives a little and no more.
          const edge = (by > 0 && !page) || (by < 0 && page === pages - 1);
          d.by = edge ? 0.01 * Math.sign(by) : by;
          pull(edge ? by * 0.18 : by * 0.7);
        }}
        onPointerUp={end}
        onPointerCancel={end}
        // A drag that ends on a card isn't a tap on it.
        onClickCapture={(e) => {
          if (moved.current) e.preventDefault();
          moved.current = false;
        }}
        onDragStart={(e) => e.preventDefault()}
      >
        {cards.map((c, i) => {
          const n = i - from;
          const on = n >= 0 && n < per;
          return (
            <li
              // Dealt again each time its page comes up.
              key={on ? `${i}-on` : i}
              hidden={!on}
              data-soon={
                (n >= per && n < per * 2) || (n < 0 && n >= -per)
                  ? ""
                  : undefined
              }
              style={
                on
                  ? ({
                      "--n": n,
                      "--c": (cols - 1) / 2 - (n % cols),
                      "--r": rows - Math.floor(n / cols),
                      "--a": `${((n % cols) - (cols - 1) / 2) * 13}deg`,
                    } as CSSProperties)
                  : undefined
              }
            >
              {c}
            </li>
          );
        })}
        {/* A short last page keeps the bar where it was. */}
        {Array.from(
          { length: Math.max(0, from + per - cards.length) },
          (_, i) => (
            <li key={`gap${i}`} className={s.gap} aria-hidden />
          ),
        )}
      </ol>
      {pages > 1 && (
        <nav className={s.bar} aria-label={`${label} pages`}>
          <button
            type="button"
            aria-label="First page"
            disabled={!page}
            onClick={() => go(0)}
          >
            <ChevronFirst aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Previous page"
            disabled={!page}
            onClick={() => go(page - 1)}
          >
            <ChevronLeft aria-hidden />
          </button>
          <span
            className={s.nums}
            style={{ "--at": nums.indexOf(page) } as CSSProperties}
          >
            <i aria-hidden />
            {nums.map((p) => (
              <button
                key={p}
                type="button"
                aria-label={`Page ${p + 1}`}
                aria-current={p === page ? "page" : undefined}
                onClick={() => go(p)}
              >
                {p + 1}
              </button>
            ))}
          </span>
          <button
            type="button"
            aria-label="Next page"
            disabled={page === pages - 1}
            onClick={() => go(page + 1)}
          >
            <ChevronRight aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Last page"
            disabled={page === pages - 1}
            onClick={() => go(pages - 1)}
          >
            <ChevronLast aria-hidden />
          </button>
        </nav>
      )}
      <p className="sr-only" role="status">
        Page {page + 1} of {pages}
      </p>
    </section>
  );
}
