/** Motion for pinning: a copy of an icon flies in an arc to its slot; unpinning bursts it into sparks. */
const calm = () =>
  typeof matchMedia !== "undefined" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Fly a copy of `from` along an arc to `to` (both elements stay put; the copy is removed at the end). */
export function flyIcon(from: Element, to: Element) {
  if (calm()) return;
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const ghost = to.cloneNode(true) as SVGElement;
  ghost.style.cssText = `position:fixed;left:${b.left}px;top:${b.top}px;width:${b.width}px;height:${b.height}px;z-index:90;pointer-events:none;margin:0;color:var(--accent);filter:drop-shadow(0 0 8px var(--accent))`;
  document.body.append(ghost);
  const dx = a.left + a.width / 2 - b.left - b.width / 2;
  const dy = a.top + a.height / 2 - b.top - b.height / 2;
  (to as HTMLElement).style.opacity = "0";
  ghost
    .animate(
      [
        { transform: `translate(${dx}px,${dy}px) scale(.6)`, opacity: 0.5 },
        {
          transform: `translate(${dx * 0.45}px,${dy * 0.45 - 60}px) scale(1.5) rotate(-8deg)`,
          opacity: 1,
          offset: 0.55,
        },
        { transform: "none", opacity: 1 },
      ],
      { duration: 620, easing: "cubic-bezier(.4,0,.2,1)" },
    )
    .finished.catch(() => {})
    .then(() => {
      ghost.remove();
      (to as HTMLElement).style.opacity = "";
      to.animate([{ transform: "scale(1.4)" }, { transform: "none" }], {
        duration: 300,
        easing: "cubic-bezier(.3,1.4,.5,1)",
      });
    });
}

/** Eight glowing sparks burst from an element's center. */
export function sparks(el: Element) {
  if (calm()) return;
  const r = el.getBoundingClientRect();
  for (let k = 0; k < 8; k++) {
    const b = document.createElement("span");
    b.style.cssText = `position:fixed;left:${r.left + r.width / 2 - 3}px;top:${r.top + r.height / 2 - 3}px;width:6px;height:6px;border-radius:50%;background:var(--accent);box-shadow:0 0 8px var(--accent);pointer-events:none;z-index:90`;
    document.body.append(b);
    const a = (k / 8) * Math.PI * 2;
    b.animate(
      [
        { transform: "none", opacity: 1 },
        {
          transform: `translate(${Math.cos(a) * 34}px,${Math.sin(a) * 34}px) scale(.3)`,
          opacity: 0,
        },
      ],
      { duration: 450, easing: "ease-out" },
    )
      .finished.catch(() => {})
      .then(() => b.remove());
  }
}
