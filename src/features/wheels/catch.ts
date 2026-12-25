import { KINDS } from "./core";

/**
 * Every date and time field on the site, now and later, opens the scroll wheels instead of the
 * browser's own picker (upgrade 10.4, owner's pick zzg:3). The fields themselves are untouched:
 * forms, limits and typing on a keyboard work as before. `data-native` opts one out.
 */
export function catchPickers() {
  const field = (e: Event) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t || t.closest("button, a")) return null;
    const i = t.closest("input") ?? t.closest("label")?.control;
    return i instanceof HTMLInputElement &&
      KINDS.includes(i.type) &&
      !i.disabled &&
      !i.readOnly &&
      !("native" in i.dataset)
      ? i
      : null;
  };
  const open = (e: Event, i: HTMLInputElement) => {
    e.preventDefault();
    void import("./sheet").then((m) => m.openWheels(i));
  };
  const click = (e: Event) => {
    const i = field(e);
    if (i) open(e, i);
  };
  addEventListener("click", click, true);
  // iPhones open theirs on focus, before any click: the tap has to be taken earlier.
  let from: { x: number; y: number } | null = null;
  const down = (e: TouchEvent) => {
    const t = e.touches[0];
    from = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
  };
  const up = (e: TouchEvent) => {
    const t = e.changedTouches[0];
    const i = from && field(e);
    if (i && Math.hypot(t.clientX - from!.x, t.clientY - from!.y) < 10)
      open(e, i);
  };
  const apple = CSS.supports("-webkit-touch-callout", "none");
  if (apple) {
    addEventListener("touchstart", down, { capture: true, passive: true });
    addEventListener("touchend", up, { capture: true, passive: false });
  }
  return () => {
    removeEventListener("click", click, true);
    removeEventListener("touchstart", down, true);
    removeEventListener("touchend", up, true);
  };
}
