import { Engine, type Scene } from "../engine";
import type { Tape } from "../tape";
import type { Camera } from "./cam";
import type { Mic } from "./mic";
import type { Presenter, Who } from "./presenter";
import type { Clip, Take } from "./take";

type Said = Scene & { words: string };
/**
 * Runs a recording (Newsroom 9.2). The teleprompter's tape moves the show along; this notes when
 * each board really began, so the finished show is cut to the performance. A board can be done
 * again on the spot: the bad stretch is simply not used.
 */
export class Booth {
  state: "idle" | "count" | "live" = "idle";
  /** The number on screen before the first word. */
  left = 0;
  clips: Clip[] = [];
  private list: Said[] = [];
  private cur = -1;
  private from = 0;
  private t0 = 0;
  private timer = 0;
  private ears = new Set<() => void>();
  private undo: () => void;
  /** When each waiting mark was called for: in the recording, and on the tape. */
  private cued: { real: number; tape: number }[] = [];
  private frames = 0;
  private seen: Who | null = null;

  constructor(
    private tape: Tape,
    readonly mic: Mic | null,
    readonly cam: Camera | null = null,
    private presenter: Presenter | null = null,
  ) {
    this.undo = tape.listen(() => this.follow());
  }
  listen = (f: () => void) => {
    this.ears.add(f);
    return () => void this.ears.delete(f);
  };
  private tell() {
    this.ears.forEach((f) => f());
  }
  /** Seconds since the raw recording began. */
  private get at() {
    return (performance.now() - this.t0) / 1000;
  }
  /** How long the show is so far. */
  get long() {
    const kept = this.clips.reduce((n, c) => n + c.b - c.a, 0);
    return (
      kept + (this.state === "live" && this.cur >= 0 ? this.at - this.from : 0)
    );
  }
  private startOf(i: number) {
    let t = 0;
    for (let q = 0; q < i; q++) t += this.list[q].secs;
    return t + 0.001;
  }
  private open(i: number) {
    [this.cur, this.from, this.cued] = [i, this.at, []];
  }
  /** The marks on this board that wait for the presenter, in order. */
  private get asked() {
    return (this.list[this.cur]?.marks ?? []).filter((m) => m.at === null);
  }
  /** How many of them are still to come. */
  get waiting() {
    return this.state === "live" ? this.asked.length - this.cued.length : 0;
  }
  /** Draws the next waiting mark, now. */
  cue() {
    if (this.waiting < 1) return;
    this.cued.push({
      real: this.at - this.from,
      tape: this.tape.T - this.startOf(this.cur),
    });
    this.tell();
  }
  private marksOf(x: Said, clock: "real" | "tape") {
    let n = 0;
    return x.marks
      ?.map((m) =>
        m.at === null ? { ...m, at: this.cued[n++]?.[clock] ?? Infinity } : m,
      )
      .filter((m) => m.at !== Infinity);
  }
  /** The show as it is right now, with only the marks that were called for. */
  view(list: Scene[]) {
    if (this.state === "idle") return list;
    return list.map((x, i) =>
      i === this.cur && this.asked.length
        ? { ...x, marks: this.marksOf(this.list[i], "tape") }
        : x,
    );
  }
  /** The presenter in the newest camera picture, for a monitor `tall` dots high. */
  who(tall: number): Who | null {
    const v = this.cam?.video;
    if (!v?.videoWidth || !this.presenter) return null;
    // The monitor is small: every other picture is plenty, and the phone has a film to keep.
    if (this.frames++ % 2 && this.seen) return this.seen;
    return (this.seen = this.presenter.of(
      v,
      v.videoWidth,
      v.videoHeight,
      tall,
    ));
  }
  private shut() {
    const x = this.list[this.cur];
    // A board only brushed past while dragging the words isn't part of the show.
    if (x && this.at - this.from > 0.4)
      this.clips.push({
        key: x.key,
        board: x.board,
        opt: x.opt,
        words: x.words,
        a: this.from,
        b: this.at,
        marks: this.marksOf(x, "real"),
        cam: x.cam,
      });
    this.cur = -1;
  }
  private count(n: number, then: () => void) {
    this.state = "count";
    this.left = n;
    this.tell();
    this.timer = window.setTimeout(
      () => (n > 1 ? this.count(n - 1, then) : then()),
      800,
    );
  }
  private go(i: number) {
    this.state = "live";
    this.tape.seek(this.startOf(i));
    this.open(i);
    this.tape.play();
    this.tell();
  }
  begin(list: Said[]) {
    if (!list.length) return;
    this.list = list;
    [this.clips, this.cur] = [[], -1];
    this.tape.pause();
    this.tape.seek(0);
    this.mic?.begin();
    this.cam?.begin();
    this.t0 = performance.now();
    this.count(3, () => this.go(0));
  }
  private follow() {
    if (this.state !== "live") return;
    const { i } = Engine.at(this.list, this.tape.T);
    if (i === this.cur) return;
    this.shut();
    this.open(i);
    this.tell();
  }
  get last() {
    return this.cur >= this.list.length - 1;
  }
  next() {
    if (this.state !== "live" || this.last) return;
    this.tape.seek(this.startOf(this.cur + 1));
    this.tape.play();
  }
  /** This board again, from its first word. Everything before it stays. */
  redo() {
    if (this.state !== "live") return;
    const i = Math.max(0, this.cur);
    this.cur = -1;
    this.tape.pause();
    this.tape.seek(this.startOf(i));
    this.count(3, () => this.go(i));
  }
  /** Ends the recording and hands back the take. */
  async end(place: string): Promise<Take | null> {
    clearTimeout(this.timer);
    if (this.state === "live") this.shut();
    this.state = "idle";
    this.tape.pause();
    const got = this.mic?.end();
    const clips = this.clips;
    this.clips = [];
    this.tell();
    const film = (await this.cam?.end(this.t0)) ?? null;
    if (!clips.length) return null;
    return {
      made: Date.now(),
      place,
      clips,
      film,
      voice:
        got && got.pcm.size && Number.isFinite(got.zero)
          ? { pcm: got.pcm, lead: (this.t0 - got.zero) / 1000 }
          : null,
    };
  }
  close() {
    clearTimeout(this.timer);
    this.undo();
    this.tape.pause();
    this.tape.held = false;
    this.mic?.close();
    this.cam?.close();
    this.presenter?.close();
    this.ears.clear();
  }
}
