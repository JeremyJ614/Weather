import { brew, type Order } from "./brew";
import { GlobeMaker } from "./draw";
import { engrave, engravers } from "./plate";

/**
 * Paints globes away from the page: single pictures (sent back as a file), or one storm running
 * live on a canvas the page has handed over.
 */
export type PaintJob = {
  id: number;
  kind: "paint";
  order: Order;
  name: string;
  tier: string;
  size: number;
  steps: number;
  over: number;
  tile: number;
};
export type LiveJob = {
  id: number;
  kind: "live";
  canvas: OffscreenCanvas;
  order: Order;
  size: number;
  steps: number;
  /** Keeps going however slow it is (checks on machines without a graphics chip). */
  patient?: boolean;
};
export type GlobeAsk =
  | PaintJob
  | LiveJob
  | { id: number; kind: "turn"; turn: number }
  /** Somebody is scrolling: no painting for a moment. */
  | { id: number; kind: "hush" }
  | { id: number; kind: "stop" };
export type GlobeSay =
  | { id: number; ready: true }
  | { id: number; pic: Blob }
  | { id: number; running: true }
  /** Lightning, so the room around the globe can light up with it. */
  | { id: number; strike: true }
  /** Too slow here to be smooth: it has stopped. */
  | { id: number; tired: true }
  | { id: number; error: string };

let fonts: Promise<void> | null = null;
let maker: GlobeMaker | null = null;
let cv: OffscreenCanvas | null = null;
let live: { stop: AbortController; hand: { turn: number } } | null = null;
let line = Promise.resolve();
let hush = 0;
const say = (m: GlobeSay) => self.postMessage(m);
const letters = () =>
  (fonts ??= engravers(
    (self as unknown as { fonts: FontFaceSet }).fonts,
    `${self.location.origin}/badges/`,
  ).catch(() => {
    // The engraving falls back to the device's own letters.
  }));

async function paint(j: PaintJob) {
  await letters();
  if (!maker) {
    cv = new OffscreenCanvas(8, 8);
    maker = new GlobeMaker(cv);
  }
  const tag = engrave(new OffscreenCanvas(8, 8), j.name, j.tier);
  await maker.draw(brew(j.order), tag, {
    size: j.size,
    steps: j.steps,
    over: j.over,
    tile: j.tile,
    pause: () =>
      hush > performance.now()
        ? new Promise((ok) => setTimeout(ok, hush - performance.now()))
        : null,
  });
  say({
    id: j.id,
    pic: await cv!.convertToBlob({ type: "image/webp", quality: 0.88 }),
  });
}

function run(j: LiveJob) {
  const stop = new AbortController();
  const m = new GlobeMaker(j.canvas);
  stop.signal.addEventListener("abort", () => setTimeout(() => m.close(), 60));
  const hand = m.live(brew(j.order), {
    size: j.size,
    steps: j.steps,
    signal: stop.signal,
    first: () => say({ id: j.id, running: true }),
    strike: () => say({ id: j.id, strike: true }),
    tired: j.patient ? undefined : () => say({ id: j.id, tired: true }),
  });
  live = { stop, hand };
}

self.onmessage = (e: MessageEvent<GlobeAsk>) => {
  const j = e.data;
  const fail = (x: unknown) =>
    say({ id: j.id, error: x instanceof Error ? x.message : String(x) });
  if (j.kind === "hush") hush = performance.now() + 320;
  else if (j.kind === "turn") {
    if (live) live.hand.turn = j.turn;
  } else if (j.kind === "stop") {
    live?.stop.abort();
    live = null;
  } else if (j.kind === "live") {
    try {
      run(j);
    } catch (x) {
      fail(x);
    }
  } else
    line = line.then(() =>
      paint(j).catch((x) => {
        // A lost graphics context is not used again: the next picture starts a new one.
        maker?.close();
        maker = null;
        fail(x);
      }),
    );
};
say({ id: 0, ready: true });
