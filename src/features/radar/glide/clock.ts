/**
 * The loop's own time, told to the few things that show it (the stamp, the bar, the strip)
 * without the whole page drawing itself again ten times a second.
 */
export class Clock {
  t = 0;
  private hear = new Set<() => void>();
  private due: ReturnType<typeof setTimeout> | null = null;
  constructor(private every = 80) {}
  /** `now`: tell them at once (a tap), not at the next beat. */
  set = (t: number, now = false) => {
    if (t === this.t && !now) return;
    this.t = t;
    if (now) return this.tell();
    this.due ??= setTimeout(this.tell, this.every);
  };
  private tell = () => {
    if (this.due) clearTimeout(this.due);
    this.due = null;
    for (const f of this.hear) f();
  };
  listen = (f: () => void) => {
    this.hear.add(f);
    return () => {
      this.hear.delete(f);
    };
  };
  /** The minute, for words that only change with it. */
  minute = () => Math.floor(this.t / 60_000);
  now = () => this.t;
}
