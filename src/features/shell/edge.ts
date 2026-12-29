import s from "./Edge.module.css";

/**
 * Lit-edge cards (upgrade 10.2, owner's pick zzw11:5): a thin light runs around the edge of the
 * card under a finger or the mouse. One ring for the whole site, laid over whichever card is
 * touched, so no card carries any extra weight and none had to change.
 */
const LEAVE =
  "[data-map],dialog,[role=dialog],[data-menu-role],#app-header,canvas,[data-no-edge]";
const cards = new WeakMap<Element, HTMLElement | null>();

function isCard(el: HTMLElement) {
  const [w, h] = [el.offsetWidth, el.offsetHeight];
  if (w < 130 || h < 72 || h > 2600) return false;
  const c = getComputedStyle(el);
  const r = parseFloat(c.borderTopLeftRadius);
  if (!(r >= 9) || r > h / 2.4) return false;
  return parseFloat(c.borderTopWidth) > 0 || c.boxShadow !== "none";
}
/** The nearest card around what was touched. */
function cardOf(t: EventTarget | null): HTMLElement | null {
  if (!(t instanceof Element) || t.closest(LEAVE)) return null;
  const known = cards.get(t);
  if (known !== undefined) return known;
  let hit: HTMLElement | null = null;
  let el: Element | null = t;
  for (let n = 0; el && n < 10 && el !== document.body; n++) {
    if (el instanceof HTMLElement && isCard(el)) {
      hit = el;
      break;
    }
    el = el.parentElement;
  }
  cards.set(t, hit);
  return hit;
}

/** How far along the edge (clockwise from the top left) a finger points, seen from the middle. */
export function along(x: number, y: number, w: number, h: number) {
  const [dx, dy] = [x - w / 2 || 0.01, y - h / 2 || 0.01];
  const k = Math.min(w / 2 / Math.abs(dx), h / 2 / Math.abs(dy));
  const [ex, ey] = [w / 2 + dx * k, h / 2 + dy * k];
  if (ey <= 0.5) return ex;
  if (ex >= w - 0.5) return w + ey;
  if (ey >= h - 0.5) return w + h + (w - ex);
  return 2 * w + h + (h - ey);
}
/** And back: the spot that far along the edge. */
export function spot(at: number, w: number, h: number): [number, number] {
  const all = 2 * (w + h);
  let d = ((at % all) + all) % all;
  if (d <= w) return [d, 0];
  if ((d -= w) <= h) return [w, d];
  if ((d -= h) <= w) return [w - d, h];
  return [0, h - (d - w)];
}

export function litEdges(): () => void {
  const ring = document.createElement("div");
  ring.className = s.ring;
  ring.setAttribute("aria-hidden", "true");
  const [thread, spark, spill] = ["div", "i", "i"].map((t) =>
    document.createElement(t),
  );
  thread.className = s.thread;
  spark.className = s.spark;
  spill.className = s.spill;
  thread.append(spark);
  ring.append(spill, thread);
  document.body.append(ring);

  let card: HTMLElement | null = null;
  let [w, h, left, top] = [0, 0, 0, 0];
  let [want, now, last, raf, off] = [0, 0, 0, 0, 0];

  const step = (t: number) => {
    raf = 0;
    const all = 2 * (w + h);
    let gap = want - now;
    gap -= Math.round(gap / all) * all;
    now += gap * (1 - Math.exp(-Math.min(50, t - last || 16) / 85));
    last = t;
    const [x, y] = spot(now, w, h);
    const move = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    spark.style.transform = move;
    spill.style.transform = move;
    if (Math.abs(gap) > 0.6 && card) raf = requestAnimationFrame(step);
  };
  const leave = (soon = 0) => {
    clearTimeout(off);
    off = window.setTimeout(() => {
      card = null;
      ring.dataset.on = "";
      delete ring.dataset.on;
    }, soon);
  };
  const point = (t: EventTarget | null, x: number, y: number) => {
    const c = cardOf(t);
    if (!c) return leave();
    clearTimeout(off);
    const fresh = c !== card;
    if (fresh) {
      const r = c.getBoundingClientRect();
      [w, h, left, top] = [
        r.width,
        r.height,
        r.left + scrollX,
        r.top + scrollY,
      ];
      card = c;
      Object.assign(ring.style, {
        width: `${w}px`,
        height: `${h}px`,
        transform: `translate3d(${left}px, ${top}px, 0)`,
        borderRadius: getComputedStyle(c).borderRadius,
      });
      ring.dataset.on = "";
    }
    want = along(x + scrollX - left, y + scrollY - top, w, h);
    if (fresh) now = want;
    if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(step);
    }
  };

  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const idle = () =>
    calm.matches || document.documentElement.dataset.tier === "low";
  const down = (e: PointerEvent) =>
    idle() || point(e.target, e.clientX, e.clientY);
  const hover = (e: PointerEvent) =>
    e.pointerType === "mouse" &&
    !idle() &&
    point(e.target, e.clientX, e.clientY);
  // Touch keeps telling where the finger is even while the page scrolls under it.
  const drag = (e: TouchEvent) => {
    const t = e.touches[0];
    if (t && card && !idle()) point(e.target, t.clientX, t.clientY);
  };
  const up = (e: Event) =>
    (e as PointerEvent).pointerType === "mouse" || leave(420);
  // Something inside the page scrolled: the card moved away from its ring.
  const slid = (e: Event) => {
    if (e.target !== document && card) leave();
  };
  // A tap that changed the page (a new step, a closed offer) may have moved the card or taken it
  // away: the ring never stays behind where the card used to be.
  const tapped = () =>
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (!card) return;
        const r = card.getBoundingClientRect();
        if (
          !card.isConnected ||
          Math.abs(r.top + scrollY - top) > 2 ||
          Math.abs(r.height - h) > 2
        )
          leave();
      }),
    );
  const o = { passive: true } as const;
  addEventListener("pointerdown", down, o);
  addEventListener("pointermove", hover, o);
  addEventListener("touchmove", drag, o);
  addEventListener("touchend", up, o);
  addEventListener("pointerup", up, o);
  addEventListener("click", tapped, o);
  addEventListener("scroll", slid, { passive: true, capture: true });
  document.documentElement.addEventListener("pointerleave", () => leave(), o);
  return () => {
    removeEventListener("pointerdown", down);
    removeEventListener("pointermove", hover);
    removeEventListener("touchmove", drag);
    removeEventListener("touchend", up);
    removeEventListener("pointerup", up);
    removeEventListener("click", tapped);
    removeEventListener("scroll", slid, { capture: true });
    clearTimeout(off);
    cancelAnimationFrame(raf);
    ring.remove();
  };
}
