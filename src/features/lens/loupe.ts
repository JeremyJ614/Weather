import type { RefObject } from "react";
import {
  drawn,
  inkAlong,
  valueAt,
  type Past,
  type Probe,
  type Spot,
  type Touch,
} from "./probe";

/** Half the glass, how much it magnifies, and how far above the finger it floats. */
export const R = 74;
const POWER = 2.5;
const LIFT = R + 52;
/** The bezel is the map's own color key, bent round from lower left to lower right. */
export const FROM = 225;
export const TURN = 270;
const HOLD = 330;
const SLACK = 9;

type Handler = {
  isEnabled: () => boolean;
  enable: () => void;
  disable: () => void;
};
export type LensMap = {
  getCanvas: () => HTMLCanvasElement;
  getCanvasContainer: () => HTMLElement;
  project: (at: [number, number]) => { x: number; y: number };
  unproject: (at: [number, number]) => { lng: number; lat: number };
  triggerRepaint: () => void;
  dragPan: Handler;
  on: (e: "render" | "click", f: () => void) => void;
  off: (e: "render" | "click", f: () => void) => void;
};
const clock = (t: number) =>
  new Date(t).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });

/** The place's hour as a small landscape in the map's own colors. */
function drawHour(
  el: HTMLCanvasElement,
  past: Past,
  probe: Probe,
  ink: (at: number) => string,
) {
  const [W, H] = [el.clientWidth, el.clientHeight];
  if (!W) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  if (el.width !== Math.round(W * dpr)) {
    el.width = Math.round(W * dpr);
    el.height = Math.round(H * dpr);
  }
  const g = el.getContext("2d");
  if (!g) return;
  const { look } = probe;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const zero = look.zero ?? 0;
  const [a, b] = [past[0].t, past[past.length - 1].t];
  const y = (at: number) => H - 3 - at * (H - 9);
  const high = look.high ?? look.at;
  const base = y(zero);
  g.fillStyle = "rgba(255,255,255,.2)";
  g.fillRect(0, Math.round(base), W, 1);
  let old = base;
  for (let x = 0; x < W; x++) {
    const v = valueAt(past, a + ((x + 0.5) / W) * (b - a), look.whole);
    const at = drawn(look, v) ? look.at(v) : zero;
    const top = drawn(look, v) ? y(high(v)) : base;
    if (Math.abs(top - base) > 0.7) {
      g.fillStyle = ink(at);
      g.globalAlpha = 0.34;
      g.fillRect(x, Math.min(top, base), 1, Math.abs(base - top));
      g.globalAlpha = 1;
      // The line joins the last column's height, so steep climbs stay whole.
      g.fillRect(
        x,
        Math.min(top, old) - 1,
        1.2,
        Math.max(2, Math.abs(old - top) + 2),
      );
    }
    old = top;
  }
  const t = probe.when();
  const v = valueAt(past, t, look.whole);
  const x = Math.max(4, Math.min(W - 4, ((t - a) / (b - a || 1)) * W));
  const at = drawn(look, v) ? look.at(v) : zero;
  g.fillStyle = "rgba(255,255,255,.3)";
  g.fillRect(x - 0.5, 0, 1, H);
  g.beginPath();
  g.arc(x, drawn(look, v) ? y(high(v)) : base, 4, 0, 7);
  g.fillStyle = drawn(look, v) ? ink(at) : "#8b8ca0";
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = "#fff";
  g.stroke();
}

/** The graph's two ends and its highest point, in words. */
export type Hour = { a: string; b: string; peak: string };
/** What the page itself has to know about. */
export type Tell = {
  on: (on: boolean) => void;
  held: (held: boolean) => void;
  /** The words move to the top while the finger is low on the map. */
  high: (high: boolean) => void;
  place: (name: string) => void;
  hour: (h: Hour | null) => void;
};
const keyOf = (p: Spot) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;
const px = (n: number) => `${n.toFixed(1)}px`;

/**
 * The inspector lens at work (upgrade 7.4): everything that moves with the finger, sixty times a
 * second, written straight to the page so nothing has to be drawn again around it.
 */
export class Loupe {
  isOn = false;
  private spot: Spot = [0, 0];
  private probe: Probe | null = null;
  private ink: ((at: number) => string) | null = null;
  private kept: { key: string; list: Past } | null = null;
  private busy = false;
  private again = false;
  private rest: ReturnType<typeof setTimeout> | undefined;
  private wait: ReturnType<typeof setTimeout> | undefined;
  private deaf: (() => void) | undefined;
  // The finger on the map, where it came down, and whether it is holding the lens.
  private finger = -1;
  private from = [0, 0];
  private holding = false;
  private left = 0;
  private panned = false;
  private grip: { x: number; y: number } | null = null;
  /** The map's own box, kept: a map taken off the page has forgotten it by the time this ends. */
  private box: HTMLElement;

  constructor(
    private map: LensMap,
    private root: RefObject<HTMLElement | null>,
    private touch: Touch,
    private tell: Tell,
  ) {
    const box = (this.box = map.getCanvasContainer());
    box.addEventListener("pointerdown", this.down);
    addEventListener("pointermove", this.move);
    addEventListener("pointerup", this.up);
    addEventListener("pointercancel", this.up);
    box.addEventListener("touchmove", this.still, { passive: false });
    box.addEventListener("contextmenu", this.still);
    map.on("click", this.tap);
    map.on("render", this.paint);
  }
  end() {
    this.letGo();
    this.deaf?.();
    clearTimeout(this.rest);
    this.isOn = false;
    this.touch.set(undefined);
    const { box } = this;
    box.removeEventListener("pointerdown", this.down);
    removeEventListener("pointermove", this.move);
    removeEventListener("pointerup", this.up);
    removeEventListener("pointercancel", this.up);
    box.removeEventListener("touchmove", this.still);
    box.removeEventListener("contextmenu", this.still);
    this.map.off("click", this.tap);
    this.map.off("render", this.paint);
  }
  private part<T extends HTMLElement>(name: string) {
    return this.root.current?.querySelector<T>(`[data-p="${name}"]`) ?? null;
  }

  /** Another map, or the same one at another moment: it reads again where it stands. */
  use(probe: Probe | null) {
    const other = probe?.look !== this.probe?.look;
    this.deaf?.();
    this.probe = probe;
    if (other) {
      this.ink = probe ? inkAlong(probe.look.colors) : null;
      this.tell.hour(null);
    }
    this.kept = null;
    this.deaf = probe?.listen?.(() => {
      if (!this.isOn) return;
      void this.read();
      this.hour();
    });
    if (this.isOn) this.moved();
  }

  /** At a point of the map (in its own pixels), or a little under its middle. */
  open(x?: number, y?: number) {
    const c = this.map.getCanvas();
    this.isOn = true;
    this.kept = null;
    this.tell.hour(null);
    this.tell.place("");
    this.tell.on(true);
    this.to(x ?? c.clientWidth / 2, y ?? c.clientHeight * 0.55);
  }
  close() {
    this.isOn = false;
    clearTimeout(this.rest);
    this.tell.on(false);
    this.tell.held(false);
    this.touch.set(undefined);
  }
  private to(x: number, y: number) {
    const c = this.map.getCanvas();
    const at = this.map.unproject([
      Math.max(1, Math.min(c.clientWidth - 1, x)),
      Math.max(1, Math.min(c.clientHeight - 1, y)),
    ]);
    this.spot = [at.lat, at.lng];
    this.tell.high(y > c.clientHeight * 0.56);
    this.moved();
  }
  private where() {
    return this.map.project([this.spot[1], this.spot[0]]);
  }
  nudge(dx: number, dy: number) {
    const p = this.where();
    this.to(p.x + dx, p.y + dy);
  }
  /** The glass itself, taken hold of and slid. */
  grab(e: { clientX: number; clientY: number }) {
    const p = this.where();
    this.grip = { x: e.clientX - p.x, y: e.clientY - p.y };
    this.tell.held(true);
  }
  slide(e: { clientX: number; clientY: number }) {
    if (this.grip) this.to(e.clientX - this.grip.x, e.clientY - this.grip.y);
  }
  drop() {
    this.grip = null;
    this.tell.held(false);
  }
  /** Read here; and once the finger rests, the place's name and its hour. */
  moved() {
    this.map.triggerRepaint();
    void this.read();
    clearTimeout(this.rest);
    this.rest = setTimeout(() => void this.settle(), 240);
  }

  /** The glass over its spot, with the map as it is this very frame. */
  private paint = () => {
    if (!this.isOn) return;
    const box = this.part("glass");
    const c = this.part<HTMLCanvasElement>("eye");
    if (!box || !c) return;
    const src = this.map.getCanvas();
    const [W, H] = [src.clientWidth, src.clientHeight];
    const { x, y } = this.where();
    const below = y - LIFT - R < 6;
    const cx = Math.max(R + 8, Math.min(W - R - 8, x));
    const cy = Math.max(
      R + 8,
      Math.min(H - R - 8, below ? y + LIFT : y - LIFT),
    );
    box.style.transform = `translate3d(${px(cx)},${px(cy)},0)`;
    const st = this.part("stalk");
    if (st) {
      const turn = (Math.atan2(cy - y, cx - x) * 180) / Math.PI;
      const long = Math.max(0, Math.hypot(x - cx, y - cy) - R);
      st.style.transform = `translate3d(${px(x)},${px(y)},0) rotate(${turn.toFixed(1)}deg)`;
      st.style.setProperty("--long", px(long));
      st.style.opacity = x < 0 || y < 0 || x > W || y > H ? "0" : "1";
    }
    const g = c.getContext("2d");
    if (!g) return;
    const k = src.width / (W || 1);
    const half = R / POWER;
    g.fillStyle = "#06070c";
    g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = "high";
    try {
      g.drawImage(
        src,
        (x - half) * k,
        (y - half) * k,
        2 * half * k,
        2 * half * k,
        0,
        0,
        c.width,
        c.height,
      );
    } catch {
      /* the map is between two contexts */
    }
  };

  /** The value everywhere it shows: the bezel's hand, the plate, the words, the key under the map. */
  private show(v: number | null) {
    const { probe, ink } = this;
    if (!probe || !ink || !this.isOn) return;
    const { look } = probe;
    const some = drawn(look, v);
    const at = some ? look.at(v) : (look.zero ?? 0);
    this.root.current?.style.setProperty("--c", some ? ink(at) : "#8b8ca0");
    const hand = this.part("hand");
    if (hand)
      hand.style.transform = `rotate(${(FROM + at * TURN).toFixed(1)}deg)`;
    const plate = this.part("plate");
    if (plate) plate.textContent = some ? look.text(v) : "Nothing";
    const words = this.part("words");
    if (words)
      words.textContent = some
        ? (look.says?.(v) ?? look.label)
        : "Nothing on this map right here";
    this.touch.set(some ? v : null);
  }

  /** Reads the spot now; while one read is out, only the newest ask waits. */
  private async read(): Promise<void> {
    const { probe } = this;
    if (!probe || !this.isOn) return;
    if (this.busy) return void (this.again = true);
    this.busy = true;
    const here = this.spot;
    try {
      const t = probe.when();
      const list = this.kept?.key === keyOf(here) ? this.kept.list : null;
      // A replay that ran past the hour it had reads on.
      const good =
        list && t > list[0].t - 6e5 && t < list[list.length - 1].t + 12e4;
      if (!good) {
        // Scans already in memory: the hour follows the finger.
        const h = probe.past?.(here, false);
        if (h && !(h instanceof Promise)) this.keep(here, h);
        else if (list) {
          this.kept = null;
          clearTimeout(this.rest);
          this.rest = setTimeout(() => void this.settle(), 60);
        }
      }
      const at =
        good && !probe.rough
          ? valueAt(list, t, probe.look.whole)
          : (await probe.at([here]))[0];
      if (probe === this.probe) this.show(at ?? null);
    } catch {
      this.show(null);
    }
    this.busy = false;
    if (this.again) {
      this.again = false;
      void this.read();
    }
  }
  private keep(here: Spot, list: Past) {
    const { probe } = this;
    if (!probe) return;
    if (list.length < 3) {
      this.kept = null;
      return this.tell.hour(null);
    }
    const { look } = probe;
    const far = (v: number) =>
      Math.abs((look.high ?? look.at)(v) - (look.zero ?? 0));
    const say = probe.clock ?? clock;
    this.kept = { key: keyOf(here), list };
    let top: { t: number; v: number } | null = null;
    for (const { t, v } of list)
      if (drawn(look, v) && (!top || far(v) > far(top.v))) top = { t, v };
    this.tell.hour({
      a: say(list[0].t),
      b: say(list[list.length - 1].t),
      peak: top ? `${look.text(top.v)} at ${say(top.t)}` : "",
    });
    this.hour();
  }
  /** The hour's picture, with the moment on it. */
  hour() {
    const el = this.part<HTMLCanvasElement>("hour");
    if (el && this.kept && this.probe && this.ink)
      drawHour(el, this.kept.list, this.probe, this.ink);
  }
  private async settle() {
    const here = this.spot;
    const { probe } = this;
    const same = () =>
      this.isOn && probe === this.probe && keyOf(this.spot) === keyOf(here);
    void import("@/features/share/cast/read")
      .then((r) => r.nameSpot(here[0], here[1]))
      .then((n) => {
        if (!same()) return;
        this.tell.place(n.text);
        const said = this.part("said");
        if (said)
          said.textContent = [
            this.part("plate")?.textContent,
            this.part("words")?.textContent,
            n.text,
          ]
            .filter(Boolean)
            .join(", ");
      })
      .catch(() => {});
    if (this.kept?.key === keyOf(here) || !probe?.past) return;
    const list = await Promise.resolve(probe.past(here, true)).catch(
      () => null,
    );
    if (same()) this.keep(here, list ?? []);
  }

  // Press and hold, on the map itself. Moving first is a pan, a second finger a pinch.
  private at(e: PointerEvent) {
    const b = this.box.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top] as const;
  }
  private letGo = () => {
    clearTimeout(this.wait);
    this.finger = -1;
    if (!this.holding) return;
    this.holding = false;
    this.left = performance.now();
    this.tell.held(false);
    if (this.panned) this.map.dragPan.enable();
  };
  private down = (e: PointerEvent) => {
    if (this.finger >= 0 || !e.isPrimary || e.button > 0) return this.letGo();
    if ((e.target as Element).closest?.("button,a,input")) return;
    this.finger = e.pointerId;
    this.from = [e.clientX, e.clientY];
    const [x, y] = this.at(e);
    this.wait = setTimeout(() => {
      this.holding = true;
      this.panned = this.map.dragPan.isEnabled();
      if (this.panned) this.map.dragPan.disable();
      navigator.vibrate?.(12);
      this.tell.held(true);
      this.open(x, y);
    }, HOLD);
  };
  private move = (e: PointerEvent) => {
    if (e.pointerId !== this.finger) return;
    if (this.holding) return this.to(...this.at(e));
    const [x, y] = this.from;
    if (Math.hypot(e.clientX - x, e.clientY - y) > SLACK) this.letGo();
  };
  private up = (e: PointerEvent) => {
    if (e.pointerId === this.finger) this.letGo();
  };
  private still = (e: Event) => {
    if (this.holding) e.preventDefault();
  };
  private tap = () => {
    if (this.isOn && performance.now() - this.left > 420) this.close();
  };
}
