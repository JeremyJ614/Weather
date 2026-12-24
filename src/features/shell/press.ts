import { DATA } from "./first";

/**
 * The page someone is about to open starts loading while the finger is still down (upgrade 8.2,
 * owner's pick zzw5:12): its code, and for the busiest pages the first thing they ask for, side by
 * side. One pair of ears for every link on the site. A finger that starts to scroll isn't a press:
 * it moves first or the browser takes the gesture over, and then nothing is loaded.
 */
const HOLD_MS = 35;
const HOVER_MS = 70;
const NOT_PAGES =
  /^\/(api|auth|tv|embed|_next)(\/|$)|\.(apk|pdf|zip|png|jpe?g|webp|mp4|xml|txt)$/i;

function target(e: Event): string | null {
  const el = e.target;
  const a = el instanceof Element ? el.closest("a[href]") : null;
  if (!(a instanceof HTMLAnchorElement)) return null;
  if (a.origin !== location.origin || a.hasAttribute("download")) return null;
  if (a.target && a.target !== "_self") return null;
  if (a.pathname === location.pathname || NOT_PAGES.test(a.pathname))
    return null;
  return a.pathname + a.search;
}

const asked = new Set<string>();
/** The first request a page makes, held ready by the browser for the moment it asks. */
function warmData(path: string) {
  for (const url of DATA[path.split("?")[0]] ?? []) {
    if (asked.has(url)) continue;
    asked.add(url);
    const l = document.createElement("link");
    l.rel = "preload";
    l.as = "fetch";
    l.crossOrigin = "anonymous";
    l.href = url;
    document.head.append(l);
    // Long enough to be used once; after that a fresh one is worth asking for.
    setTimeout(() => {
      l.remove();
      asked.delete(url);
    }, 20_000);
  }
}

export function warmOnPress(prefetch: (href: string) => void): () => void {
  let timer = 0;
  let x = 0;
  let y = 0;
  const drop = () => {
    clearTimeout(timer);
    timer = 0;
  };
  const soon = (to: string, ms: number, data: boolean) => {
    drop();
    timer = window.setTimeout(() => {
      timer = 0;
      prefetch(to);
      if (data) warmData(to);
    }, ms);
  };
  const down = (e: PointerEvent) => {
    if (!e.isPrimary || e.button) return;
    const to = target(e);
    if (!to) return;
    x = e.clientX;
    y = e.clientY;
    soon(to, e.pointerType === "mouse" ? 0 : HOLD_MS, true);
  };
  const move = (e: PointerEvent) => {
    if (timer && Math.hypot(e.clientX - x, e.clientY - y) > 8) drop();
  };
  const over = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || e.buttons) return;
    const to = target(e);
    if (!to) return;
    x = e.clientX;
    y = e.clientY;
    soon(to, HOVER_MS, false);
  };
  const focus = (e: FocusEvent) => {
    const to =
      e.target instanceof Element && e.target.matches(":focus-visible")
        ? target(e)
        : null;
    if (to) soon(to, HOVER_MS, false);
  };
  const on = { capture: true, passive: true };
  document.addEventListener("pointerdown", down, on);
  document.addEventListener("pointermove", move, on);
  document.addEventListener("pointercancel", drop, on);
  document.addEventListener("pointerover", over, on);
  document.addEventListener("focusin", focus, on);
  return () => {
    drop();
    document.removeEventListener("pointerdown", down, on);
    document.removeEventListener("pointermove", move, on);
    document.removeEventListener("pointercancel", drop, on);
    document.removeEventListener("pointerover", over, on);
    document.removeEventListener("focusin", focus, on);
  };
}
