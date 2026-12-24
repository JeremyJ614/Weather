import { everyFrame } from "@/lib/motion/clock";

/** The show's clock. Everything that plays reads it; only one thing ever moves it. */
export class Tape {
  T = 0;
  total = 0;
  playing = false;
  /** Holds the clock still while it plays (the teleprompter waiting for a voice). */
  held = false;
  private ears = new Set<() => void>();
  private stop: (() => void) | null = null;

  listen = (fn: () => void) => {
    this.ears.add(fn);
    return () => void this.ears.delete(fn);
  };
  private tell() {
    this.ears.forEach((f) => f());
  }
  play() {
    if (this.playing || !this.total) return;
    if (this.T >= this.total - 0.05) this.T = 0;
    this.playing = true;
    this.stop = everyFrame(document.body, (_, ms) => {
      if (this.held) return;
      this.T = Math.min(this.total, this.T + ms / 1000);
      if (this.T >= this.total) this.pause();
      else this.tell();
    });
    this.tell();
  }
  pause() {
    this.stop?.();
    this.stop = null;
    if (!this.playing) return;
    this.playing = false;
    this.tell();
  }
  toggle = () => (this.playing ? this.pause() : this.play());
  seek(t: number) {
    this.T = Math.max(0, Math.min(this.total, t));
    this.tell();
  }
  /** The show got longer or shorter. */
  fit(total: number) {
    this.total = total;
    if (this.T > total) this.T = total;
    this.tell();
  }
}
