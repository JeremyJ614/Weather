import {
  columnsFor,
  read,
  say,
  within,
  write,
  type Column,
  type Kind,
  type When,
} from "./core";
import s from "./Wheels.module.css";

/**
 * The scroll wheels (the owner's own picker): native scrolling that snaps to the middle row,
 * in a brushed metal frame with a lit center and a gentle click for every row that passes.
 * Plain page code, so any app can use it.
 */
const QUIET = "sswx-wheel-quiet";
const make = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = "",
  text = "",
) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};
const icon = (d: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const LOUD =
  '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a9 9 0 0 1 0 12"/>';
const MUTE = '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9 5 6M21 9l-5 6"/>';

const quiet = () => {
  try {
    return localStorage.getItem(QUIET) === "1";
  } catch {
    return true;
  }
};
let sound: { ctx: AudioContext; tap: AudioBuffer } | null = null;
let last = 0;
/** One tooth of the wheel going by: a tap you feel, and hear if sound is on. */
function tick(hushed: boolean) {
  const now = performance.now();
  if (now - last < 28) return;
  last = now;
  navigator.vibrate?.(3);
  if (hushed) return;
  if (!sound) {
    const ctx = new AudioContext();
    const n = Math.round(ctx.sampleRate * 0.012);
    const tap = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = tap.getChannelData(0);
    for (let i = 0; i < n; i++) {
      const t = i / ctx.sampleRate;
      d[i] =
        Math.sin(2 * Math.PI * 2100 * t) * Math.exp(-t * 900) +
        0.5 * Math.sin(2 * Math.PI * 620 * t) * Math.exp(-t * 420);
    }
    sound = { ctx, tap };
  }
  const { ctx, tap } = sound;
  const src = ctx.createBufferSource();
  const g = ctx.createGain();
  src.buffer = tap;
  g.gain.value = 0.05;
  src.connect(g).connect(ctx.destination);
  src.start();
}

class Wheel {
  readonly el = make("div", s.wheel);
  private rows: HTMLElement[];
  private shown = new Set<number>();
  private frame = 0;
  private timer = 0;
  private drag: { y: number; top: number; far: number } | null = null;
  private typed = "";
  private typing = 0;
  i: number;
  constructor(
    readonly col: Column,
    /** A row\'s height, in whole pixels: a fraction would drift over hundreds of days. */
    private h: number,
    at: number,
    /** `done` is false while it still turns. */
    private turned: (done: boolean) => void,
    private click: () => void,
  ) {
    this.i = at;
    const { el } = this;
    el.tabIndex = 0;
    el.setAttribute("role", "spinbutton");
    el.setAttribute("aria-label", col.label || "AM or PM");
    el.setAttribute("aria-valuemin", "0");
    el.setAttribute("aria-valuemax", String(col.rows.length - 1));
    this.rows = col.rows.map((t) => make("div", s.row, t));
    el.append(...this.rows);
    el.addEventListener("scroll", () => {
      this.frame ||= requestAnimationFrame(() => {
        this.frame = 0;
        this.bend();
      });
      clearTimeout(this.timer);
      if (!this.drag) this.timer = window.setTimeout(() => this.rest(), 130);
    });
    el.addEventListener("keydown", (e) => this.key(e));
    // A mouse has no finger to flick with, so it can drag the wheel.
    el.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse") return;
      this.drag = { y: e.clientY, top: el.scrollTop, far: 0 };
      el.setPointerCapture(e.pointerId);
      el.style.scrollSnapType = "none";
    });
    el.addEventListener("pointermove", (e) => {
      if (!this.drag) return;
      const by = this.drag.y - e.clientY;
      this.drag.far = Math.max(this.drag.far, Math.abs(by));
      el.scrollTop = this.drag.top + by;
    });
    const end = (e: PointerEvent) => {
      if (!this.drag) return;
      const { far } = this.drag;
      this.drag = null;
      if (far < 5) {
        const r = el.getBoundingClientRect();
        this.go(
          this.i + Math.round((e.clientY - r.top - r.height / 2) / this.h),
        );
      } else this.go(this.i);
      setTimeout(() => (el.style.scrollSnapType = ""), 320);
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("click", (e) => {
      const k = this.rows.indexOf(e.target as HTMLElement);
      if (k >= 0 && k !== this.i) this.go(k);
    });
  }
  go(i: number, now = false) {
    const k = Math.min(this.rows.length - 1, Math.max(0, i));
    this.el.scrollTo({
      top: k * this.h,
      behavior: now ? "instant" : "smooth",
    });
    if (now) {
      this.i = k;
      this.bend();
    }
  }
  /** Rolls the rows near the middle around a drum. */
  private bend() {
    const { h } = this;
    const at = this.el.scrollTop / h;
    const mid = Math.min(this.rows.length - 1, Math.max(0, Math.round(at)));
    for (const k of this.shown)
      if (Math.abs(k - at) > 3.2) {
        this.rows[k].style.cssText = "";
        this.shown.delete(k);
      }
    const drum = h / Math.sin(0.4);
    for (let k = mid - 3; k <= mid + 3; k++) {
      const row = this.rows[k];
      if (!row) continue;
      this.shown.add(k);
      const d = k - at;
      const a = Math.max(-1.45, Math.min(1.45, d * 0.4));
      const y = drum * Math.sin(a) - d * h;
      const z = Math.cos(a);
      row.style.transform = `translate3d(0,${y.toFixed(1)}px,0) scaleY(${z.toFixed(3)}) scale(${(0.8 + 0.2 * z).toFixed(3)})`;
      row.style.opacity = String(
        Math.max(0, 1 - Math.abs(d) * 0.34).toFixed(2),
      );
      row.toggleAttribute("data-on", k === mid);
    }
    if (mid !== this.i) {
      this.i = mid;
      this.click();
      this.turned(false);
    }
    this.el.setAttribute("aria-valuenow", String(mid));
    this.el.setAttribute("aria-valuetext", this.col.rows[mid]);
  }
  private rest() {
    if (Math.abs(this.el.scrollTop - this.i * this.h) > 1.5)
      return this.go(this.i);
    this.turned(true);
  }
  private key(e: KeyboardEvent) {
    const by = { ArrowDown: 1, ArrowUp: -1, PageDown: 5, PageUp: -5 }[e.key];
    if (by) this.go(this.i + by);
    else if (e.key === "Home") this.go(0);
    else if (e.key === "End") this.go(this.rows.length - 1);
    else if (/^[\da-z]$/i.test(e.key)) {
      // Typing "12" or "ma" finds its row.
      clearTimeout(this.typing);
      this.typed += e.key.toLowerCase();
      this.typing = window.setTimeout(() => (this.typed = ""), 900);
      const k = this.col.rows.findIndex((t) =>
        t
          .toLowerCase()
          .replace(/^0/, "")
          .startsWith(this.typed.replace(/^0/, "")),
      );
      if (k >= 0) this.go(k);
    } else return;
    e.preventDefault();
  }
}

let open: HTMLDialogElement | null = null;

export function openWheels(input: HTMLInputElement) {
  if (open) return;
  const kind = input.type as Kind;
  const t = new Date();
  const now: When = {
    y: t.getFullYear(),
    mo: t.getMonth(),
    d: t.getDate(),
    h: t.getHours(),
    mi: t.getMinutes(),
  };
  const birthday =
    input.getAttribute("autocomplete") === "bday" ||
    /birth|dob/i.test(input.name + input.id);
  const { min, max } = input;
  const start =
    read(kind, input.value) ??
    (birthday ? { ...now, y: 1990, mo: 0, d: 1 } : now);
  let w = within(kind, start, min, max).w;
  const cols = columnsFor(kind, w, {
    min,
    max,
    step: Number(input.step) || 60,
    birthday,
    now,
  });

  const box = make("dialog", s.sheet);
  const row = Math.round(
    Math.min(46, Math.max(38, Math.min(innerWidth, innerHeight) * 0.094)),
  );
  box.style.setProperty("--row", `${row}px`);
  const name =
    input.getAttribute("aria-label") ||
    input.labels?.[0]?.textContent?.trim().slice(0, 60) ||
    (kind === "time" ? "Pick a time" : "Pick a date");
  box.setAttribute("aria-label", name);
  const top = make("header", s.top);
  const words = make("div");
  const big = make("b");
  const small = make("small");
  words.append(make("p", s.name, name), big, small);
  words.setAttribute("aria-live", "polite");
  const mute = make("button", s.round);
  mute.type = "button";
  let hushed = quiet();
  const hush = () => {
    mute.innerHTML = icon(hushed ? MUTE : LOUD);
    mute.setAttribute(
      "aria-label",
      hushed ? "Turn the click on" : "Turn the click off",
    );
  };
  hush();
  mute.onclick = () => {
    hushed = !hushed;
    try {
      if (hushed) localStorage.setItem(QUIET, "1");
      else localStorage.removeItem(QUIET);
    } catch {}
    hush();
  };
  const shut = make("button", s.round);
  shut.type = "button";
  shut.innerHTML = icon('<path d="M6 6l12 12M18 6 6 18"/>');
  shut.setAttribute("aria-label", "Close");
  shut.onclick = () => box.close();
  top.append(words, mute, shut);

  const frame = make("div", s.frame);
  const names = make("div", s.names);
  const glass = make("div", s.glass);
  frame.dataset.kind = kind;
  const note = make("p", s.note);
  note.setAttribute("role", "status");
  let touched = false;
  const tell = () => {
    const [a, b] = say(kind, w);
    big.textContent = a;
    small.textContent = b;
  };
  const wheels: Wheel[] = [];
  let late = 0;
  const glide = (to: When) =>
    wheels.forEach((x) => {
      const k = x.col.find(to);
      if (k !== x.i) x.go(k);
    });
  const turned = (done: boolean) => {
    clearTimeout(late);
    w = { ...w };
    wheels.forEach((x) => (w = x.col.put(w, x.i)));
    tell();
    if (!done) return;
    const { w: ok, why } = within(kind, w, min, max);
    note.textContent = why
      ? `The ${why === "min" ? "earliest" : "latest"} is ${say(
          kind,
          read(kind, why === "min" ? min : max)!,
        )
          .filter(Boolean)
          .join(", ")}.`
      : "";
    // Past this field's limits, or the month's last day: glide back, unless another wheel is next.
    if (write(kind, ok) !== write(kind, w) || ok.d !== w.d)
      late = window.setTimeout(() => glide(ok), 1100);
  };
  for (const c of cols) {
    names.append(make("span", "", c.label));
    wheels.push(
      new Wheel(c, row, c.find(w), turned, () => touched && tick(hushed)),
    );
  }
  glass.append(
    ...wheels.map((x) => x.el),
    make("i", s.lens),
    make("i", s.gloss),
  );
  frame.append(names, glass);
  for (const e of ["pointerdown", "wheel", "keydown"] as const)
    glass.addEventListener(e, () => (touched = true), { passive: true });

  const foot = make("footer", s.foot);
  const chip = (text: string, act: () => void) => {
    const b = make("button", s.chip, text);
    b.type = "button";
    b.onclick = act;
    foot.append(b);
  };
  if (!birthday)
    chip(
      kind === "date" ? "Today" : kind === "month" ? "This month" : "Now",
      () => {
        touched = true;
        glide(within(kind, now, min, max).w);
      },
    );
  const put = (v: string) => {
    // Set the way typing would, so the page's own code hears it.
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input, v);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    box.close();
  };
  if (input.value && !input.required) chip("Clear", () => put(""));
  const set = make("button", s.set, "Set");
  set.type = "button";
  set.onclick = () => {
    let next = w;
    wheels.forEach((x) => (next = x.col.put(next, x.i)));
    put(write(kind, within(kind, next, min, max).w));
  };
  foot.append(set);
  box.append(top, frame, note, foot);
  box.onclick = (e) => {
    const r = box.getBoundingClientRect();
    if (
      e.target === box &&
      (e.clientY < r.top ||
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY > r.bottom)
    )
      box.close();
  };
  // Enter sets, as it would in a form.
  box.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      set.click();
    }
  });
  box.onclose = () => {
    open = null;
    setTimeout(() => box.remove(), 400);
  };
  document.body.append(box);
  open = box;
  tell();
  box.showModal();
  wheels.forEach((x) => x.go(x.i, true));
  wheels[0].el.focus({ preventScroll: true });
}
