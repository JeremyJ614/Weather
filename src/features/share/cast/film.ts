import { gifSink, mp4Sink, pickFrames, recordSink, type Sink } from "../motion";
import { deckBox, getLook, Painter, type Look, type Shot } from "./paint";
import { mapCredit, takeStage, type Stage } from "./stage";
import { boxOf, inView } from "./view";
import {
  PLAIN_PAD,
  SPEEDS,
  shapeOf,
  type Cast,
  type CastFormat,
  type Reading,
  type ShapeId,
  type Speed,
  type Warn,
} from "./types";

export type Order = {
  format: CastFormat;
  shape: ShapeId;
  /** Only the map, its time and its key (W18). */
  plain: boolean;
  speed: Speed;
  warnings: boolean;
};
export type Hooks = {
  /** The canvas being drawn, to show while the file is made. */
  screen: (c: HTMLCanvasElement) => void;
  progress: (done: number, total: number) => void;
  signal: AbortSignal;
};
export type Studio = {
  make: (o: Order, h: Hooks) => Promise<Blob>;
  /** Seconds a GIF or video will run. */
  runs: (o: Order) => number;
  /** Storm-based warnings inside the view last filmed; null until known. */
  inView: () => number | null;
  close: () => void;
};

const FPS = 30;
const INTRO = 1100;
const TAIL = 2200;
const NONE: Reading = { stats: [], marks: [] };
/** Two decimals of a beat that shows the pulses at their best on a still. */
const STILL_SEC = 0.31;

/** A video frame this slow to draw and encode means minutes: the film steps down a size. */
const SLOW_MS = 130;

const even = (n: number) => Math.round(n / 2) * 2;
const sheet = (w: number, h: number) =>
  Object.assign(document.createElement("canvas"), { width: w, height: h });
const png = (c: HTMLCanvasElement) =>
  new Promise<Blob>((ok, no) =>
    c.toBlob((b) => (b ? ok(b) : no(new Error("empty picture"))), "image/png"),
  );
const breathe = () => new Promise<void>((ok) => setTimeout(ok));

/** "1 tornado · 4 severe", from what is in force at the frame's time. */
function tally(ws: Warn[]) {
  const n = (r: RegExp) => ws.filter((w) => r.test(w.event)).length;
  return (
    [
      [n(/Tornado/), "tornado"],
      [n(/Severe|Extreme/), "severe"],
      [n(/Flash/), "flash flood"],
      [n(/Squall/), "snow squall"],
    ] as [number, string][]
  )
    .filter(([c]) => c)
    .map(([c, name]) => `${c} ${name}`)
    .join(" · ");
}

/**
 * The room a loop is filmed in, open while the share sheet is: pictures, GIFs and videos of the
 * live map in any shape. Every frame is captured, drawn and encoded one at a time.
 */
export async function openStudio(cast: Cast): Promise<Studio> {
  const look: Look = await getLook();
  const best = document.documentElement.dataset.tier === "low" ? 1 : 2;
  let stage: Stage | null = null;
  let staged = "";
  let closed = false;
  let warns: Promise<Warn[]> | null = null;
  let seen: number | null = null;

  const setUp = async (o: Order, scale: number) => {
    const key = `${o.shape}:${o.plain}:${scale}`;
    if (stage && staged === key) return stage;
    stage?.release();
    stage = null;
    const shape = shapeOf(o.shape);
    const next = await takeStage(
      cast.map,
      shape,
      o.plain
        ? PLAIN_PAD
        : {
            ...shape.pad,
            bottom: shape.pad.bottom - (deckBox(shape, cast).y - shape.deck.y),
          },
      scale,
      cast.focus,
    );
    if (closed) {
      next.release();
      throw new DOMException("closed", "AbortError");
    }
    stage = next;
    staged = key;
    return next;
  };

  /** Warnings touching the picture, newest feed first asked for once. */
  const near = async (s: Stage, on: boolean) => {
    warns ??= (cast.warnings?.() ?? Promise.resolve([])).catch(() => {
      warns = null;
      return [];
    });
    const hit = (await warns).filter((x) =>
      x.rings.some((r) => r.some(([lon, lat]) => inView(s.view, lon, lat))),
    );
    seen = hit.length;
    return on ? hit : [];
  };

  const reading = async (k: number, s: Stage, ws: Warn[]) => {
    const r = (await cast.read?.(k, s.view).catch(() => NONE)) ?? NONE;
    const at = cast.time(k).getTime();
    const now = ws.filter((x) => x.from <= at + 60_000 && (!x.to || x.to > at));
    if (!now.length) return r;
    return {
      ...r,
      stats: [
        ...r.stats.slice(0, 1),
        {
          k: now.length === 1 ? "Warning in view" : "Warnings in view",
          v: String(now.length),
          sub: tally(now),
        },
      ],
    };
  };

  /** Frame `k` on the map, drawn, and copied into `c`. */
  const film = async (
    k: number,
    s: Stage,
    c: HTMLCanvasElement,
    asked: Promise<boolean>,
    ms: number,
  ) => {
    if (!(await asked)) return false;
    await cast.ready(k);
    await s.settle(ms);
    return (await s.shoot(c)) || (await s.shoot(c));
  };

  const order = (o: Order) => {
    const ks = pickFrames(cast.count, o.format === "gif" ? 30 : 48);
    const dwell = cast.dwell * SPEEDS.find((x) => x.id === o.speed)!.k;
    return { ks, dwell };
  };
  const place = (k: number, ks: number[]) => {
    const [a, b, t] = [ks[0], ks[ks.length - 1], k].map((x) =>
      cast.time(x).getTime(),
    );
    return b > a ? (t - a) / (b - a) : 1;
  };

  /** One file at one size; null when this device can't make it at that size in good time. */
  const attempt = async (
    o: Order,
    h: Hooks,
    scale: number,
    last: boolean,
  ): Promise<Blob | null> => {
    const stop = () => {
      if (closed || h.signal.aborted)
        throw new DOMException("closed", "AbortError");
    };
    const shape = shapeOf(o.shape);
    const s = await setUp(o, scale);
    stop();
    const { ks, dwell } = order(o);
    const W = even(shape.w * scale);
    const H = even(shape.h * scale);
    const ws = await near(s, o.warnings);
    const box = boxOf(s.view);
    const credit = [cast.source, mapCredit(cast.map)]
      .filter(Boolean)
      .join("  ·  ");
    const brush = new Painter(
      look,
      shape,
      cast,
      ks,
      scale,
      o.plain,
      credit,
      ws,
      Math.max(0.42, Math.min(1, 9 / (box[2] - box[0]))),
      s.at,
    );
    stop();
    let cur = sheet(W, H);

    if (o.format === "image") {
      const k = Math.min(cast.at, cast.count - 1);
      if (!(await film(k, s, cur, cast.show(k), 14_000)))
        throw new Error("the map didn't draw");
      stop();
      const read = o.plain ? NONE : await reading(k, s, ws);
      stop();
      const c = brush.paint({
        map: cur,
        mix: 1,
        k,
        was: k,
        read,
        readWas: read,
        pos: place(k, ks),
        intro: 1,
        sec: STILL_SEC,
      });
      h.screen(c);
      return png(c);
    }

    let prev = sheet(W, H);
    let sink: Sink | null = null;
    let was = ks[0];
    let readWas: Reading = NONE;
    const still = (k: number, read: Reading): Shot => ({
      map: cur,
      mix: 1,
      k,
      was: k,
      read,
      readWas: read,
      pos: place(k, ks),
      intro: 1,
      sec: STILL_SEC,
    });

    if (o.format === "gif") {
      // One palette for the whole loop, from its first, middle and last frames.
      const sample: ImageData[] = [];
      const pick = [...new Set([ks[0], ks[ks.length >> 1], ks[ks.length - 1]])];
      const reads = new Map<number, Reading>();
      const say = async (k: number) => {
        const hit = reads.get(k);
        if (hit) return hit;
        const r = o.plain ? NONE : await reading(k, s, ws);
        reads.set(k, r);
        return r;
      };
      const total = ks.length + pick.length;
      for (const [i, k] of pick.entries()) {
        h.progress(i, total);
        if (!(await film(k, s, cur, cast.show(k), 9000))) continue;
        stop();
        const c = brush.paint(still(k, await say(k)));
        h.screen(c);
        sample.push(c.getContext("2d")!.getImageData(0, 0, c.width, c.height));
      }
      stop();
      sink = await gifSink(W, H, true, sample);
      sample.length = 0;
      for (const [i, k] of ks.entries()) {
        h.progress(pick.length + i, total);
        if (!(await film(k, s, cur, cast.show(k), 9000))) continue;
        stop();
        const c = brush.paint(still(k, await say(k)));
        await sink.add(c, i === ks.length - 1 ? dwell * 3 : dwell);
        await breathe();
      }
      h.progress(total, total);
      return sink.done();
    }

    // Video: 30 frames a second, the design landing first, each hour melting into the next.
    sink = await mp4Sink(W, H, FPS, scale > 1.6 ? 0.13 : 0.24);
    if (!sink && !last) return null;
    sink ??= recordSink(W, H);
    if (!sink) throw new Error("no encoder");
    let clock = 0;
    let n = 0;
    let shown = 0;
    let asked = cast.show(ks[0]);
    let read = o.plain ? Promise.resolve(NONE) : reading(ks[0], s, ws);
    for (const [i, k] of ks.entries()) {
      h.progress(i, ks.length);
      [prev, cur] = [cur, prev];
      const ok = await film(k, s, cur, asked, i ? 9000 : 14_000);
      stop();
      const said = await read;
      const next = ks[i + 1];
      // The next hour loads while this one is drawn and encoded.
      if (next !== undefined) {
        asked = cast.show(next);
        read = o.plain ? Promise.resolve(NONE) : reading(next, s, ws);
      }
      if (!ok) {
        [prev, cur] = [cur, prev];
        continue;
      }
      const first = !shown++;
      const last = i === ks.length - 1;
      const ms = dwell + (first ? INTRO : 0) + (last ? TAIL : 0);
      const fade = first ? 0 : Math.min(dwell * 0.6, 420);
      const count = Math.max(2, Math.round((ms / 1000) * FPS));
      const from = place(was, ks);
      const to = place(k, ks);
      for (let f = 0; f < count; f++) {
        const t = (f * 1000) / FPS;
        const mix = fade ? Math.min(1, t / fade) : 1;
        const c = brush.paint({
          map: cur,
          from: fade ? prev : undefined,
          mix,
          k,
          was,
          read: said,
          readWas: first ? said : readWas,
          pos: from + (to - from) * Math.min(1, t / (dwell * 0.92)),
          intro: first ? Math.min(1, t / INTRO) : 1,
          sec: n / FPS,
        });
        if (!f) h.screen(c);
        await sink.add(c, 1000 / FPS);
        n++;
        // The first few warm everything up; the next eight say how long the rest will take.
        if (n === 4) clock = performance.now();
        if (!last && n === 12 && performance.now() - clock > SLOW_MS * 8) {
          await sink.done().catch(() => {});
          return null;
        }
        if (f % 3 === 2) {
          await breathe();
          stop();
          h.progress(i + (f + 1) / count, ks.length);
        }
      }
      was = k;
      readWas = said;
    }
    if (!n) throw new Error("no frames");
    h.progress(ks.length, ks.length);
    return sink.done();
  };

  const make = async (o: Order, h: Hooks): Promise<Blob> => {
    // A GIF's 256 colors gain nothing past 1080 across but megabytes.
    const sizes =
      o.format === "gif" || best === 1
        ? [1]
        : o.format === "video"
          ? [best, 1.5, 1]
          : [best];
    for (const [i, x] of sizes.entries()) {
      const done = await attempt(o, h, x, i === sizes.length - 1);
      if (done) return done;
    }
    throw new Error("no encoder");
  };

  return {
    make,
    runs: (o) => {
      const { ks, dwell } = order(o);
      return (
        (ks.length * dwell + (o.format === "gif" ? dwell * 2 : INTRO + TAIL)) /
        1000
      );
    },
    inView: () => seen,
    close: () => {
      if (closed) return;
      closed = true;
      stage?.release();
      cast.restore();
    },
  };
}
