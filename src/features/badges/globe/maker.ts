"use client";

import { dice, type Order } from "./brew";
import type { GlobeAsk, GlobeSay } from "./worker";

/**
 * The page's side of the globe maker: one picture at a time from a worker, each kept on the
 * device (IndexedDB), so a globe is painted once and is then just a picture.
 */
export type GlobeOrder = Order & { name: string; tierName: string };

/** Raise this when the shader changes what a globe looks like: every device repaints. */
const LOOK = 1;
const DB = "sswx-globes";

const tierOfDevice = () =>
  typeof document === "undefined"
    ? "mid"
    : (document.documentElement.dataset.tier ?? "mid");
const quality = () => {
  const t = tierOfDevice();
  return t === "low"
    ? { size: 420, steps: 52, over: 1.25, tile: 72 }
    : t === "high"
      ? { size: 720, steps: 88, over: 1.5, tile: 144 }
      : { size: 600, steps: 72, over: 1.4, tile: 104 };
};

export function keyOf(o: GlobeOrder, size: number) {
  const text = JSON.stringify([
    LOOK,
    o.scene,
    o.tier,
    o.seed,
    o.sealed ?? 0,
    o.gem ?? 0,
    o.name,
    o.tierName,
  ]);
  const r = dice(text);
  return `${o.scene}-${[r(), r(), r()].map((x) => Math.floor(x * 2 ** 32).toString(36)).join("")}-${size}`;
}

// ── the device's own shelf ──────────────────────────────────────────────
let shelf: Promise<IDBDatabase | null> | null = null;
const openShelf = () =>
  (shelf ??= new Promise((ok) => {
    try {
      const q = indexedDB.open(DB, 1);
      q.onupgradeneeded = () => q.result.createObjectStore("pics");
      q.onsuccess = () => ok(q.result);
      q.onerror = () => ok(null);
      q.onblocked = () => ok(null);
    } catch {
      ok(null);
    }
  }));
async function fromShelf(key: string): Promise<Blob | null> {
  const db = await openShelf();
  if (!db) return null;
  return new Promise((ok) => {
    const q = db.transaction("pics").objectStore("pics").get(key);
    q.onsuccess = () => ok((q.result as Blob) ?? null);
    q.onerror = () => ok(null);
  });
}
async function toShelf(key: string, pic: Blob) {
  const db = await openShelf();
  if (!db) return;
  try {
    const s = db.transaction("pics", "readwrite").objectStore("pics");
    s.put(pic, key);
    // Room for every badge a few times over; beyond that the shelf starts again.
    const n = s.count();
    n.onsuccess = () => {
      if (n.result > 160) s.clear();
    };
  } catch {
    /* full or private: the picture is painted again next time */
  }
}

// ── the painter ─────────────────────────────────────────────────────────
type Waiting = { ok: (b: Blob) => void; no: (e: Error) => void };
let hand: Worker | null = null;
let seq = 0;
const jobs = new Map<number, Waiting>();
/** Set when this device can't paint globes; it keeps the pictures that came with the app. */
let cant = false;

export const canPaint = () =>
  !cant &&
  typeof Worker === "function" &&
  typeof OffscreenCanvas === "function" &&
  "fonts" in document;

const newWorker = () =>
  new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });

function painter() {
  if (hand) return hand;
  const w = newWorker();
  w.onmessage = (e: MessageEvent<GlobeSay>) => {
    const m = e.data;
    const j = jobs.get(m.id);
    if (!j) return;
    jobs.delete(m.id);
    if ("pic" in m) j.ok(m.pic);
    else if ("error" in m) {
      if (/WebGL|float pictures/.test(m.error)) cant = true;
      j.no(new Error(m.error));
    }
  };
  w.onerror = () => {
    cant = true;
    for (const j of jobs.values()) j.no(new Error("globe worker stopped"));
    jobs.clear();
    w.terminate();
    hand = null;
  };
  return (hand = w);
}

/** While globes are being painted, a scrolling or tapping finger always goes first. */
const MOVES = ["scroll", "touchmove", "wheel", "pointerdown"] as const;
let told = 0;
const hush = () => {
  const now = performance.now();
  if (now - told < 90) return;
  told = now;
  hand?.postMessage({ id: 0, kind: "hush" } satisfies GlobeAsk);
};
const watch = (on: boolean) => {
  for (const m of MOVES)
    if (on) addEventListener(m, hush, { passive: true, capture: true });
    else removeEventListener(m, hush, { capture: true });
};

function paint(o: GlobeOrder, q: ReturnType<typeof quality>): Promise<Blob> {
  const id = ++seq;
  if (!jobs.size) watch(true);
  const over = () => {
    if (!jobs.size) watch(false);
  };
  return new Promise<Blob>((ok, no) => {
    // Pictures stand in line, so the clock is generous: a minute for each one waiting.
    const t = setTimeout(
      () => {
        jobs.delete(id);
        over();
        no(new Error("globe took too long"));
      },
      60_000 * (jobs.size + 1),
    );
    jobs.set(id, {
      ok: (b) => {
        clearTimeout(t);
        over();
        ok(b);
      },
      no: (e) => {
        clearTimeout(t);
        over();
        no(e);
      },
    });
    const { name, tierName, ...order } = o;
    painter().postMessage({
      id,
      kind: "paint",
      order,
      name,
      tier: tierName,
      ...q,
    } satisfies GlobeAsk);
  });
}

/**
 * The finished pictures of a badge being published, in the two sizes every phone will show; null
 * on a device that can't paint (each member's own device then does it).
 */
export async function finishedPictures(
  o: GlobeOrder,
): Promise<[big: Blob, small: Blob] | null> {
  if (!canPaint()) return null;
  const q = { steps: 88, over: 1.5, tile: 104 };
  return [
    await paint(o, { ...q, size: 640 }),
    await paint(o, { ...q, size: 320 }),
  ];
}

const made = new Map<string, Promise<string>>();
/**
 * The picture of one globe as a local address: from this device, or painted now. `draft` pictures
 * (a name still being typed) aren't kept.
 */
export function globePicture(
  o: GlobeOrder,
  { draft = false } = {},
): Promise<string> {
  const q = quality();
  const key = keyOf(o, q.size);
  const had = made.get(key);
  if (had) return had;
  const p = (async () => {
    const kept = await fromShelf(key);
    if (kept) return URL.createObjectURL(kept);
    if (!canPaint()) throw new Error("this device can't paint globes");
    const pic = await paint(o, q);
    if (!draft) void toShelf(key, pic);
    return URL.createObjectURL(pic);
  })();
  made.set(key, p);
  p.catch(() => made.delete(key));
  return p;
}

/** This device could not keep a live storm smooth: two weeks of pictures only. */
const TIRED = "sswx-globe-still";
const tiredHere = () => {
  try {
    return Date.now() - Number(localStorage.getItem(TIRED) || 0) < 14 * 86400e3;
  } catch {
    return false;
  }
};

/**
 * Runs a storm live on a canvas. Returns null when this device shouldn't (low tier, reduced
 * motion, an older browser, too slow last time): the picture stays.
 */
export function runGlobe(
  canvas: HTMLCanvasElement,
  o: GlobeOrder,
  on: { running: () => void; strike: () => void; failed: () => void },
): { turn: (x: number) => void; stop: () => void } | null {
  if (
    !canPaint() ||
    tierOfDevice() === "low" ||
    tiredHere() ||
    !("transferControlToOffscreen" in canvas) ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return null;
  const w = newWorker();
  const off = canvas.transferControlToOffscreen();
  const order: Order = {
    scene: o.scene,
    tier: o.tier,
    seed: o.seed,
    sealed: o.sealed,
    gem: o.gem,
  };
  w.onmessage = (e: MessageEvent<GlobeSay>) => {
    if ("running" in e.data) on.running();
    else if ("strike" in e.data) on.strike();
    else if ("tired" in e.data) {
      try {
        localStorage.setItem(TIRED, String(Date.now()));
      } catch {
        /* private mode: it is asked again next time */
      }
      on.failed();
    } else if ("error" in e.data) on.failed();
  };
  w.onerror = () => on.failed();
  w.postMessage(
    {
      id: 1,
      kind: "live",
      canvas: off,
      order,
      size: tierOfDevice() === "high" ? 720 : 540,
      steps: tierOfDevice() === "high" ? 48 : 38,
      patient: document.documentElement.dataset.globe === "patient",
    } satisfies GlobeAsk,
    [off],
  );
  return {
    turn: (x) => w.postMessage({ id: 1, kind: "turn", turn: x } as GlobeAsk),
    stop: () => {
      w.postMessage({ id: 1, kind: "stop" } as GlobeAsk);
      setTimeout(() => w.terminate(), 400);
    },
  };
}
