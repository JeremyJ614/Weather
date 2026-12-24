import { onScreen } from "@/lib/motion/screen";

/**
 * Endless animations rest while they are off screen (upgrade 8.2, owner's picks zzw4:4 and zzw5:6).
 * The page has over 200 of them (weather icons, glows, sweeps, clouds) and a phone pays for each one
 * even when nobody can see it. The browser says when an animation starts; an endless one is noted
 * together with the box around it, and while that box is off screen the animation stands still where
 * it is (`[data-off]` in globals.css) and goes on from there when it comes back.
 *
 * The box is watched, not the moving thing: a shine or a cloud leaves its box by itself, and a
 * paused one would never come back.
 */
const OFF = "data-off";
type Kind = "ends" | "endless" | "fixed";

const kinds = new Map<string, Kind>();
const moving = new WeakSet<Element>();
/** The box that stays put → what moves in it. */
const boxes = new Map<
  Element,
  { all: Set<Element>; on: boolean; leave: () => void }
>();

function kindOf(el: Element, name: string, pseudo: string): Kind {
  const key = `${name}|${pseudo}|${el.getAttribute("class") ?? ""}`;
  let k = kinds.get(key);
  if (!k) {
    const cs = getComputedStyle(el, pseudo || null);
    k = !cs.animationIterationCount.includes("infinite")
      ? "ends"
      : !pseudo && cs.position === "fixed"
        ? "fixed"
        : "endless";
    if (kinds.size > 600) kinds.clear();
    kinds.set(key, k);
  }
  return k;
}

function boxOf(el: Element, pseudo: string): Element | null {
  let b: Element | null = pseudo ? el : el.parentElement;
  while (b) {
    // Shapes in a drawing: the drawing is what is on or off the screen.
    const svg: SVGSVGElement | null = (b as SVGElement).ownerSVGElement;
    if (svg) b = svg;
    else if (moving.has(b) || getComputedStyle(b).display === "contents")
      b = b.parentElement;
    else return b === document.body ? null : b;
  }
  return null;
}

function note(el: Element, name: string, pseudo: string) {
  if (!el.isConnected || kindOf(el, name, pseudo) !== "endless") return;
  moving.add(el);
  const at = boxOf(el, pseudo);
  if (!at) return;
  let box = boxes.get(at);
  if (!box) {
    const made = { all: new Set<Element>(), on: true, leave: () => {} };
    boxes.set(at, (box = made));
    made.leave = onScreen(at, (on) => {
      made.on = on;
      made.all.forEach((x) => x.toggleAttribute(OFF, !on));
    });
  }
  box.all.add(el);
  if (!box.on) el.toggleAttribute(OFF, true);
}

/** Lets go of boxes that left the page (another page was opened, a list was redrawn). */
function tidy() {
  for (const [at, box] of boxes) {
    for (const x of box.all) if (!x.isConnected) box.all.delete(x);
    if (at.isConnected && box.all.size) continue;
    box.leave();
    boxes.delete(at);
  }
}

/** Starts watching. The TV and the video maker show whole screens, so nothing rests there. */
export function restOffScreen(): () => void {
  if (/^\/tv(-|\/|$)/.test(location.pathname)) return () => {};
  let waiting: [Element, string, string][] = [];
  let timer = 0;
  const work = () => {
    timer = 0;
    const now = waiting;
    waiting = [];
    for (const [el, name, pseudo] of now) note(el, name, pseudo);
    if (boxes.size > 40) tidy();
  };
  const add = (el: Element, name: string, pseudo: string) => {
    waiting.push([el, name, pseudo]);
    // Never in the frames where things are just appearing.
    if (!timer) timer = window.setTimeout(work, 240);
  };
  const started = (e: AnimationEvent) => {
    if (e.target instanceof Element)
      add(e.target, e.animationName, e.pseudoElement);
  };
  document.addEventListener("animationstart", started, true);
  // Those that were already going before this loaded.
  for (const a of document.getAnimations()) {
    const fx = a.effect as KeyframeEffect | null;
    if (a instanceof CSSAnimation && fx?.target)
      add(fx.target, a.animationName, fx.pseudoElement ?? "");
  }
  return () => {
    document.removeEventListener("animationstart", started, true);
    clearTimeout(timer);
    for (const box of boxes.values()) {
      box.leave();
      box.all.forEach((x) => x.removeAttribute(OFF));
    }
    boxes.clear();
  };
}
