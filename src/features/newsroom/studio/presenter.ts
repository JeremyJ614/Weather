import type { CamLook } from "@/lib/newsroom/show";
import { Matte, wallOf } from "./matte";
import { finder, Person } from "./person";

/** The presenter in one picture: as the camera saw them, and with the background gone. */
export type Who = {
  pic: CanvasImageSource;
  w: number;
  h: number;
  cut: CanvasImageSource | null;
  look: CamLook;
};
/** Turns camera pictures into the presenter, by the way that was chosen (Newsroom 9.2b). */
export class Presenter {
  private matte: Matte | null = null;
  private person: Person | null = null;
  private wall: [number, number, number] | null = null;
  private seen = 0;
  /** No green or blue wall is behind the presenter. */
  lost = false;
  constructor(private o: CamLook) {}
  set(o: CamLook) {
    this.o = o;
  }
  /** Fetches the cut-out helper when it is needed. */
  async ready(onPart?: (k: number) => void) {
    if (this.o.cut === "person" && !this.person)
      this.person = new Person(await finder(onPart));
  }
  of(
    src: CanvasImageSource & TexImageSource,
    w: number,
    h: number,
    tall: number,
    steady = 0.35,
  ): Who {
    const o = this.o;
    const who: Who = { pic: src, w, h, cut: null, look: o };
    if (o.cut === "room" || !w) return who;
    if (o.cut === "person") {
      if (!this.person) return who;
      this.matte ??= new Matte();
      const mask = this.person.look(src, w, h, steady);
      who.cut = this.matte.cut(src, { w, h }, tall, o, [0, 0, 0], mask);
      return who;
    }
    // The wall's light drifts, so its color is looked at again now and then.
    if (!o.key && this.seen++ % 45 === 0) {
      const now = wallOf(src, w, h);
      this.lost = !now && !this.wall;
      if (now)
        this.wall = this.wall
          ? (this.wall.map((v, i) => v * 0.7 + now[i] * 0.3) as typeof now)
          : now;
    }
    const key = o.key ?? this.wall;
    if (!key) return who;
    this.matte ??= new Matte();
    who.cut = this.matte.cut(src, { w, h }, tall, o, key, null);
    return who;
  }
  close() {
    this.matte?.close();
    this.matte = null;
  }
}
