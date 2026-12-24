import type { Tier } from "@/features/tv/core";
import type { HudCtx } from "@/features/tv/scenes/video/clip";
import { layOf, type Lay } from "@/features/chasefilm/hud";
import { clamp01 } from "@/lib/chasefilm/story";

/**
 * The clock and the picture under both "How Close Was It?" films (ZW5): play, pause, scrub, the
 * loading screen, and one canvas for everything written. Every frame is worked out from its second
 * alone, so the preview, a paused picture and a file made from it are the same.
 */
export type PlayState = {
  sec: number;
  playing: boolean;
  /** The loading screen is up. */
  loading: boolean;
  /** 0 to 1 of all it needs. */
  all: number;
};

/** The last picture holds this long, seconds, then it goes around. */
const HOLD = 1.6;
/** How long the loading screen takes to lift, ms. */
const LIFT = 520;

/** Screen pixels one pixel of the page gets, where the page is framed and scaled down too. */
export function seenAt() {
  let k = 1;
  try {
    const f = window.frameElement as HTMLElement | null;
    if (f?.offsetWidth) k = f.getBoundingClientRect().width / f.offsetWidth;
  } catch {
    /* framed by another site: as it is */
  }
  return (window.devicePixelRatio || 1) * (k || 1);
}

export abstract class Player<F extends { secs: number }> {
  film: F | null = null;
  protected sec = 0;
  protected from = 0;
  protected playing = true;
  protected open = false;
  protected resume = 0;
  protected dead = false;
  protected bar = 0;
  protected begun = performance.now();
  protected lifted = -1e9;
  protected rounds = 0;
  protected warm = 0;
  protected lettered = false;
  protected lay: Lay;
  /** A picture or a file is being made: the writing is drawn at its full sharpness. */
  protected fine = 0;
  /** The picture it stopped on, for the loading screen to stand on. */
  protected shot: HTMLCanvasElement | null = null;
  private raf = 0;
  private stepped = -1;
  private fonts: { font: HudCtx["font"]; ink: string } | null = null;

  constructor(
    protected canvas: HTMLCanvasElement,
    protected tier: Tier,
    protected onState: () => void,
  ) {
    this.lay = layOf(canvas.clientWidth || 1080, canvas.clientHeight || 1350);
    this.restart = this.restart.bind(this);
    window.addEventListener("sswx:clip", this.restart);
    void (document.fonts?.ready ?? Promise.resolve()).then(() => {
      this.fonts = null;
      this.lettered = true;
    });
    const loop = () => {
      if (this.dead) return;
      this.raf = requestAnimationFrame(loop);
      this.tick();
    };
    this.raf = requestAnimationFrame(loop);
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("sswx:clip", this.restart);
  }

  /* ---------- What each film does for itself */

  /** One frame of loading: 0 to 1, and 1 only when nothing is missing. */
  protected abstract load(): number;
  /** Everything is in and the picture is of this second. */
  protected abstract show(sec: number): void;
  /** Something it needs has gone missing since (another camera, another size). */
  protected abstract lacks(): boolean;
  /** Draws again without the clock moving. */
  protected abstract again(): void;

  /* ---------- The clock */

  private restart() {
    this.playing = true;
    this.resume = 0;
    this.go(0);
  }
  protected go(sec: number) {
    this.sec = sec;
    this.from = performance.now() - sec * 1000;
  }
  play() {
    if (this.film && this.sec >= this.film.secs) this.sec = 0;
    this.playing = true;
    if (!this.open) this.resume = this.sec;
    this.go(this.sec);
    this.onState();
  }
  pause() {
    this.playing = false;
    this.onState();
  }
  seek(p: number) {
    if (!this.film) return;
    this.go(clamp01(p) * this.film.secs);
    if (!this.open) this.resume = this.sec;
  }
  state(): PlayState {
    return {
      sec: this.sec,
      playing: this.playing,
      loading: !this.open,
      all: this.open ? 1 : this.bar,
    };
  }
  /** Milliseconds until it has been seen once through (the TV's turn waits for that). */
  left() {
    if (!this.film || this.rounds > 0) return 0;
    if (!this.open) return performance.now() - this.begun < 90_000 ? 3_000 : 0;
    return Math.max(0, (this.film.secs + HOLD - this.sec) * 1000);
  }

  /** Brings the loading screen up over the picture it was on. */
  protected shut(shot: HTMLCanvasElement | null) {
    this.shot = shot;
    if (this.open) {
      this.begun = performance.now();
      this.bar = 0;
      this.resume = Math.min(this.sec, this.film?.secs ?? 0);
    }
    this.open = false;
    this.warm = 0;
    this.onState();
  }

  private tick() {
    const f = this.film;
    if (!f || !this.canvas.clientWidth || !this.canvas.clientHeight) return;
    const filming = !!window.__sswxClock?.running();
    // The clip's clock stands still while a frame of a file is taken: that moment is set already.
    const at = performance.now();
    if (filming && this.open && at === this.stepped) return;
    if (this.open && !filming && this.lacks()) this.shut(null);
    if (!this.open) {
      const p = this.lettered ? this.load() : 0;
      this.bar = Math.max(this.bar, Math.min(0.995, p));
      if (p < 1) return this.again();
      // The first picture is drawn behind the screen until the graphics card has all of it.
      this.show(this.resume);
      if (++this.warm < 10) return;
      this.open = true;
      this.lifted = performance.now();
      this.go(this.resume);
      this.onState();
    }
    if (this.playing) {
      this.sec = (performance.now() - this.from) / 1000;
      if (this.sec > f.secs + HOLD) {
        this.rounds++;
        this.go(0);
      }
    }
    this.show(Math.min(f.secs, this.sec));
    this.stepped = filming ? at : -1;
  }

  /** Resolves once the film has everything it shows (true), or `ms` later (false). */
  whole(ms: number): Promise<boolean> {
    const t0 = performance.now();
    return new Promise((ok) => {
      const look = () => {
        if (this.dead) return ok(false);
        // And with the last of the loading screen gone from the picture.
        if (this.film && this.open && !this.lacks() && this.veil() <= 0)
          return ok(true);
        if (performance.now() - t0 > ms) return ok(false);
        setTimeout(look, 120);
      };
      look();
    });
  }
  sharp(on: boolean) {
    this.fine = on ? performance.now() : 0;
    this.again();
  }

  /* ---------- The canvas */

  /** The canvas at its size and cleared, ready to be drawn on. Null while it has none. */
  protected begin(): HudCtx | null {
    const c = this.canvas;
    const W = c.clientWidth;
    const H = c.clientHeight;
    if (this.dead || !W || !H) return null;
    const filming = !!window.__sswxClock?.running();
    // A file that was being made is long done, and nobody said so.
    if (this.fine && !filming && performance.now() - this.fine > 60_000)
      this.fine = 0;
    const dpr = Math.min(
      this.fine || filming
        ? window.devicePixelRatio || 1
        : Math.max(1, seenAt() * 1.25),
      this.tier === "low" ? 1.25 : 2,
    );
    const pw = Math.round(W * dpr);
    const ph = Math.round(H * dpr);
    if (c.width !== pw || c.height !== ph) {
      c.width = pw;
      c.height = ph;
      this.fonts = null;
    }
    const g = c.getContext("2d");
    if (!g) return null;
    if (!this.fonts) {
      const cs = getComputedStyle(c);
      const fam = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
      this.fonts = {
        font: {
          display: fam("--ff-barlowc", "sans-serif"),
          mono: fam("--ff-jetbrains", "monospace"),
          body: fam("--ff-dmsans", "system-ui, sans-serif"),
        },
        ink: fam("--tv-text", "#f4efe2"),
      };
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.globalAlpha = 1;
    g.textBaseline = "alphabetic";
    this.lay = layOf(W, H);
    return {
      g,
      w: W,
      h: H,
      u: this.lay.u,
      portrait: H > W,
      sec: this.sec,
      font: this.fonts.font,
      ink: this.fonts.ink,
    };
  }

  /** How much of the loading screen shows: 1 while it loads, down to 0 once it has lifted. */
  protected veil() {
    if (window.__sswxClock?.running()) return 0;
    const k = this.open ? 1 - (performance.now() - this.lifted) / LIFT : 1;
    if (k <= 0) this.shot = null;
    return clamp01(k);
  }
}
