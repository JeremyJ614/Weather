/**
 * Every switch slides the new panel in through the Web Animations API, so it runs on
 * every phone (CSS animations are zeroed under reduced motion). Reduced motion gets
 * an opacity-only fade, which is safe for motion sensitivity.
 */
export function slideIn(el: Element | null | undefined, dir: number) {
  if (!el || typeof el.animate !== "function") return;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.animate(
    calm
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [
          {
            opacity: 0,
            transform: `translate3d(${dir * 28}px, 0, 0) scale(.985)`,
          },
          { opacity: 1, transform: "none" },
        ],
    {
      duration: calm ? 240 : 420,
      easing: "cubic-bezier(.2,.8,.2,1)",
    },
  );
}
