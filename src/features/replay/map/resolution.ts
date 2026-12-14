/**
 * How many pixels the replay map draws, decided by how fast it is drawing.
 *
 * A phone screen runs at two to three and a half device pixels per CSS pixel,
 * and every layer on the replay (basemap, hillshade, sky, radar, the funnel
 * volumes) is paid for per pixel. At 3x that is nine times the work of 1x for
 * a picture that, while it moves, nobody can tell apart from 2x. So:
 *
 * - the map never draws denser than the ceiling (2x on phones, the device's
 *   own density on desktops, less on low-tier phones);
 * - while it is drawing frame after frame (playing, or a finger on the map)
 *   and the frames run slow, the density steps down until they do not;
 * - the moment it settles it goes back to the ceiling, so a paused map is
 *   always the sharp one, and the next run starts at the density that last
 *   kept up rather than learning it again.
 *
 * Pure: the map calls `frame()` on each tick of the replay clock and
 * `settle()` when the clock goes quiet, and applies whatever number comes back.
 */
export type Tier = "high" | "mid" | "low";

const STEP = 0.25;
const WINDOW = 24;
const ENOUGH = 10; // frames before a verdict: a few seconds even on the slowest phone
const SLOW_MS = 25; // below ~40 frames a second
const FAST_MS = 18; // comfortably 55+
const HOLD_MS = 1200; // between changes, so one measurement is not acted on twice
const RETRY_MS = 20_000; // before trying again a density that was too slow

export function ceilingFor(native: number, tier: Tier): number {
  const cap = tier === "low" ? 1.5 : 2;
  // Desktops at 1x or 2x keep their own density; only denser screens are capped.
  return Math.max(1, Math.min(native || 1, cap));
}

export class ResolutionGovernor {
  readonly ceiling: number;
  readonly floor: number;
  /** The density for frames in motion: the last one that kept up. */
  private moving: number;
  private current: number;
  private readonly dts = new Float32Array(WINDOW);
  private n = 0;
  private last = 0;
  private changed = -Infinity;
  /** A density that ran slow, and when, so it is not retried at once. */
  private tooSlow = Infinity;
  private tooSlowAt = -Infinity;

  private told = false;

  /**
   * @param onStruggle told once, with the frame rate, when even the lowest density runs
   *   under 25 fps (Z4 c15: slow devices are logged to admin → Error inbox).
   */
  constructor(
    native: number,
    tier: Tier,
    private readonly onStruggle?: (fps: number) => void,
  ) {
    this.ceiling = ceilingFor(native, tier);
    this.floor = Math.min(this.ceiling, 1);
    this.moving = this.ceiling;
    this.current = this.ceiling;
  }

  get ratio(): number {
    return this.current;
  }

  /** A frame was drawn at `t` (ms). Returns a new density, or null to keep this one. */
  frame(t: number): number | null {
    const dt = t - this.last;
    // Two calls in one frame (a tick and a seek) are one frame.
    if (dt >= 0 && dt < 2) return null;
    this.last = t;
    // A gap of a second or more is a pause, not a slow frame (the slowest phones still manage 3 fps).
    if (!(dt > 0 && dt < 1000)) {
      this.n = 0;
      return null;
    }
    // In motion again after a settle: straight back to the density that kept up.
    if (this.current !== this.moving) {
      this.current = this.moving;
      this.changed = t;
      this.n = 0;
      return this.current;
    }
    this.dts[this.n % WINDOW] = dt;
    this.n += 1;
    if (this.n < ENOUGH || t - this.changed < HOLD_MS) return null;

    const med = median(this.dts.subarray(0, Math.min(this.n, WINDOW)));
    if (med > 40 && this.moving <= this.floor && !this.told) {
      this.told = true;
      this.onStruggle?.(Math.round(1000 / med));
    }
    if (med > SLOW_MS && this.moving > this.floor) {
      this.tooSlow = this.moving;
      this.tooSlowAt = t;
      return this.set(Math.max(this.floor, this.moving - STEP), t);
    }
    if (med < FAST_MS && this.moving < this.ceiling) {
      const up = Math.min(this.ceiling, this.moving + STEP);
      if (up >= this.tooSlow && t - this.tooSlowAt < RETRY_MS) return null;
      return this.set(up, t);
    }
    return null;
  }

  /** The map stopped drawing. Returns the sharp density if it is not already on. */
  settle(): number | null {
    this.n = 0;
    if (this.current === this.ceiling) return null;
    this.current = this.ceiling;
    return this.current;
  }

  private set(v: number, t: number): number {
    this.moving = v;
    this.current = v;
    this.changed = t;
    this.n = 0;
    return v;
  }
}

function median(a: Float32Array): number {
  const s = Array.from(a).sort((x, y) => x - y);
  return s[s.length >> 1]!;
}

/*
 * A density change goes through MapLibre's resize, which announces itself as a
 * camera move (movestart, move, moveend). The view has not changed, so layers
 * that refetch on a move (the radar) ask `changingDensity` and ignore it.
 */
const changing = new WeakSet<object>();

export function setDensity(
  map: { setPixelRatio(v: number): void; getPixelRatio(): number },
  v: number,
): void {
  if (Math.abs(map.getPixelRatio() - v) < 1e-3) return;
  changing.add(map);
  try {
    map.setPixelRatio(v);
  } finally {
    changing.delete(map);
  }
}

export const changingDensity = (map: object): boolean => changing.has(map);
