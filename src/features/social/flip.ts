import type { TvHandle } from "@/features/tv/capture";

/**
 * A look before the real file (upgrade 12.1, zzw8:11): about a dozen small frames from start to end,
 * end card included, in about two seconds. The same clock, overlay and brand strip as the file, so
 * what moves, when, and where the logo sits are all true; only the sharpness is not.
 */
/** The page's clock moves in tenths of a second here, in bigger steps on a long story. */
const stepOf = (secs: number) => (secs > 30 ? 3 : secs > 12 ? 5 : 10);
const WANT = 14;
const BUDGET = 1500;
/** Never fewer than this, however slow the device: two pictures don't tell a story. */
const LEAST = 5;

export type Flip = { frames: HTMLCanvasElement[]; story: number };

export async function flip(
  h: TvHandle,
  o: {
    /** Seconds of story, and of end card after it. */
    secs: number;
    end: number;
    brand: boolean;
    each: (f: Flip) => void;
    cancelled: () => boolean;
  },
): Promise<Flip> {
  const STEP = stepOf(o.secs);
  const { w, h: ht } = h.size();
  const mo = await h.begin(Math.min(1, 420 / Math.min(w, ht)), o.brand, {
    fps: STEP,
    quick: true,
  });
  const out: Flip = { frames: [], story: 0 };
  const copy = (c: HTMLCanvasElement) => {
    const k = document.createElement("canvas");
    k.width = c.width;
    k.height = c.height;
    k.getContext("2d")!.drawImage(c, 0, 0);
    out.frames.push(k);
    o.each({ ...out, frames: [...out.frames] });
    return k;
  };
  const steps = Math.max(1, Math.round(o.secs * STEP));
  const t0 = performance.now();
  let at = 0;
  let last: HTMLCanvasElement | null = null;
  try {
    while (at < steps && !o.cancelled()) {
      // Evenly spaced, and fewer of them on a device that is slow to draw.
      const spent = performance.now() - t0;
      const each = out.frames.length ? spent / out.frames.length : 90;
      const room = Math.min(
        WANT - out.frames.length,
        Math.max(
          LEAST - out.frames.length,
          Math.floor((BUDGET - spent) / each),
        ),
      );
      const jump = Math.max(1, Math.ceil((steps - at) / Math.max(1, room)));
      if (mo.fixed && jump > 1) await mo.seek(jump - 1, 1e9);
      const next = at + jump;
      // The page's clocks and counters are redrawn every ten seconds of the clip, as in the file.
      if (Math.floor(next / (STEP * 10)) > Math.floor(at / (STEP * 10)))
        await mo.refresh();
      last = copy(await mo.frame());
      at = next;
    }
    out.story = out.frames.length;
    if (o.end > 0 && last && !o.cancelled()) {
      const { endCard } = await import("./endcard");
      const card = await endCard(h.kit(), last.width, last.height, last);
      for (const p of [0.08, 0.2, 0.34, 0.5, 0.75, 1])
        copy(card.draw(o.end * p, o.end));
    }
  } finally {
    mo.end();
  }
  return out;
}
