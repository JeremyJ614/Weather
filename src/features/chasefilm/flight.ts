import type { Cam } from "@/lib/chasefilm/camera";
import type { GMap } from "./engine";

/**
 * Loads the map for a whole film before it plays. The camera goes through every tenth of a second
 * of the film once, behind the loading screen, and every piece of the map it meets is asked for (a
 * few dozen at a time), drawn once and kept: nothing is fetched, or missing, while the film runs.
 */
type Tile = { state?: string };
type Tiles = {
  update?: (transform: unknown, terrain?: unknown) => void;
  _cleanUpVectorTiles?: (keep: unknown) => void;
  _cleanUpRasterTiles?: (keep: unknown) => void;
  _inViewTiles?: {
    getAllIds: () => string[];
    getTileById: (id: string) => Tile | undefined;
  };
  _reloadTile?: (id: string, state: string) => unknown;
  /** Set once the source has said what it holds: before that it is asked for nothing. */
  _sourceLoaded?: boolean;
  _sourceErrored?: boolean;
  used?: boolean;
  _maxTileCacheSize?: number | null;
  _maxTileCacheZoomLevels?: number | null;
};
type Styled = {
  style?: { tileManagers?: Record<string, Tiles> };
  _camera?: { transform?: unknown };
  transform?: unknown;
};

/**
 * How many pieces each map source may keep. The map's own answer is five screens full, so on a phone
 * it let go of what the film had just loaded, and asked for it again while it played.
 */
const KEEP = { low: 500, mid: 800, high: 1200 };
/** Pieces of the map asked for at once. */
const BATCH = { low: 14, mid: 24, high: 32 };
/** One batch never holds the film longer than this, ms. */
const PATIENCE = 14_000;
/** How much of a frame it may take, ms: the loading screen keeps moving. */
const SLICE = 9;
/** A piece whose request failed is asked for again this often, this many ms apart. */
const TRIES = 3;
const AGAIN = 700;

export class Flight {
  private cams: Cam[] = [];
  /** The first camera of the batch on its way, and the one it has got to. */
  private from = 0;
  private i = 0;
  private last = 0;
  private again: Cam[] = [];
  /** When this batch was asked for, and at which drawing of the map all of it was in. */
  private at = 0;
  private inAt = -1;
  private retry = 0;
  private asked = 0;
  private renders = 0;
  private tries = new Map<string, number>();
  private kept = new Map<Tiles, () => void>();
  done = false;

  constructor(
    private m: GMap,
    private tier: "low" | "mid" | "high",
  ) {}

  /** The film's cameras in order, a tenth of a second apart, and where it starts when all is in. */
  plan(cams: Cam[], first: Cam) {
    this.cams = [...cams, first];
    this.last = this.cams.length;
    this.from = this.i = 0;
    this.again = [];
    this.at = 0;
    this.inAt = -1;
    this.retry = 0;
    this.asked = 0;
    this.tries.clear();
    this.done = false;
  }

  get p() {
    return this.done ? 1 : Math.min(1, this.from / Math.max(1, this.last));
  }

  /** The map drew a picture. */
  drew() {
    this.renders++;
  }

  private get all(): [string, Tiles][] {
    return Object.entries(
      (this.m as unknown as Styled).style?.tileManagers ?? {},
    );
  }

  /** Lets each source keep every tile the film meets. */
  private keep() {
    for (const [, t] of this.all) {
      if (this.kept.has(t)) continue;
      const { _maxTileCacheSize: size, _maxTileCacheZoomLevels: zooms } = t;
      t._maxTileCacheSize = KEEP[this.tier];
      t._maxTileCacheZoomLevels = KEEP[this.tier];
      this.kept.set(t, () => {
        t._maxTileCacheSize = size;
        t._maxTileCacheZoomLevels = zooms;
        delete t._cleanUpVectorTiles;
        delete t._cleanUpRasterTiles;
      });
    }
  }

  /** The map goes back to keeping what it kept before. */
  release() {
    for (const back of this.kept.values()) back();
    this.kept.clear();
  }

  /** While a batch comes in, what the camera has already passed stays (it would be called off). */
  private hold(on: boolean) {
    for (const [, t] of this.all)
      if (on) t._cleanUpVectorTiles = t._cleanUpRasterTiles = () => {};
      else {
        delete t._cleanUpVectorTiles;
        delete t._cleanUpRasterTiles;
      }
  }

  /** Every source has said what it holds (or cannot be reached). */
  private known(now: number) {
    this.asked ||= now;
    return (
      now - this.asked > 2 * PATIENCE ||
      this.all.every(
        ([, t]) => t._sourceLoaded || t._sourceErrored || t.used === false,
      )
    );
  }

  /** Asks for the map under the camera now, without waiting for a drawing. */
  private ask() {
    const m = this.m as unknown as Styled;
    const view = m._camera?.transform ?? m.transform;
    if (view) for (const [, t] of this.all) t.update?.(view);
  }

  /** How many pieces are still on their way. Those whose request failed are asked for again. */
  private missing(now: number): number {
    const off = typeof navigator !== "undefined" && navigator.onLine === false;
    let n = 0;
    let bad = false;
    for (const [name, t] of this.all)
      for (const id of t._inViewTiles?.getAllIds() ?? []) {
        const state = t._inViewTiles!.getTileById(id)?.state;
        if (state === "loaded") continue;
        if (state === "errored") {
          const key = `${name}/${id}`;
          const tried = this.tries.get(key) ?? 0;
          // One the map's own server keeps refusing is not there.
          if (tried >= TRIES) continue;
          bad = true;
          if (now >= this.retry && !off) {
            this.tries.set(key, tried + 1);
            void t._reloadTile?.(id, "loading");
          }
        }
        n++;
      }
    if (bad && now >= this.retry) this.retry = now + AGAIN;
    return n;
  }

  /** One frame of loading. True once all of it is in. */
  step(aim: (c: Cam) => void): boolean {
    if (this.done) return true;
    this.keep();
    const t0 = performance.now();
    if (!this.known(t0)) return false;
    if (!this.at) {
      // On along the way until enough has been asked for.
      this.hold(true);
      while (this.i < this.cams.length) {
        aim(this.cams[this.i++]);
        this.ask();
        if (this.missing(t0) >= BATCH[this.tier]) break;
        if (this.i < this.cams.length && performance.now() - t0 > SLICE)
          return false;
      }
      this.at = t0;
      this.inAt = -1;
    } else aim(this.cams[this.i - 1]);
    if (this.missing(t0)) {
      this.inAt = -1;
      if (t0 - this.at < PATIENCE) return false;
      // Too slow here: the rest first, then this stretch once more.
      if (this.i <= this.last)
        this.again.push(...this.cams.slice(this.from, this.i));
    } else {
      // Drawn once, so the graphics card has it all too and the film never waits for that.
      if (this.inAt < 0) this.inAt = this.renders;
      if (this.renders < this.inAt + 2) return false;
    }
    this.hold(false);
    this.ask();
    this.from = this.i;
    this.at = 0;
    if (this.i === this.last && this.again.length) {
      this.cams.push(...this.again, this.cams[this.last - 1]);
      this.again = [];
    }
    this.done = this.i >= this.cams.length;
    return this.done;
  }
}
