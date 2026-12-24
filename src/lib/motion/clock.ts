import { onScreen } from "./screen";

/**
 * One clock for everything drawn by hand (upgrade 8.2): canvases and globes hand over what they
 * draw, and one frame loop runs the ones on screen. With none on screen it stops altogether, and
 * the browser stops it by itself while the tab is hidden.
 */
type Draw = (now: number, ms: number) => void;
type Job = { draw: Draw; on: boolean; last: number };

const jobs = new Set<Job>();
let raf = 0;

function tick(now: number) {
  raf = 0;
  for (const j of jobs) {
    if (!j.on) continue;
    // The first frame after a rest counts as one ordinary frame, so nothing jumps.
    const ms = j.last ? Math.min(100, now - j.last) : 16;
    j.last = now;
    j.draw(now, ms);
  }
  wake();
}
function wake() {
  if (raf) return;
  for (const j of jobs)
    if (j.on) {
      raf = requestAnimationFrame(tick);
      return;
    }
}

/** Runs `draw` every frame while `el` is on screen. Returns the way to stop it. */
export function everyFrame(el: Element, draw: Draw): () => void {
  const job: Job = { draw, on: false, last: 0 };
  jobs.add(job);
  const leave = onScreen(el, (on) => {
    job.on = on;
    job.last = 0;
    if (on) wake();
  });
  return () => {
    leave();
    jobs.delete(job);
  };
}

/** Steps a loop every `ms` while `el` is on screen and the tab is in front. Returns the way to stop it. */
export function everyMs(el: Element, ms: number, step: () => void) {
  let on = false;
  const t = setInterval(() => {
    if (on && !document.hidden) step();
  }, ms);
  const leave = onScreen(el, (v) => (on = v));
  return () => {
    clearInterval(t);
    leave();
  };
}
