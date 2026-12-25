import { drawOnce } from "./drawOnce";
import type { AnyMap, MapCtl } from "@/features/map/WeatherMap";
import { flat, grab, grabInto, sharpen } from "@/features/map/snapshot";
import type { StyleId } from "@/features/map/styles/types";
import type { TvMap } from "./core";
import "@/features/chasefilm/desk";
import { drawStrip, kitLogo } from "@/features/social/mark";
import type { BrandKit } from "@/lib/social/kit";
import { armClock } from "./vclock";

/**
 * Picture, GIF and video of a Weather Center TV screen, made on the device (Jay's Social Corner).
 * The page that shows a screen alone (`/tv?scene=…&clean=1`) puts this handle on `window` so the
 * Social Corner, which frames that page, can ask for pixels. Nothing is queued or uploaded.
 *
 * The map is read off the GPU inside a render pass (as every share card does) at the picture's
 * full size. Everything else, the title, legend, boards and glow, is the page's own HTML drawn by
 * html-to-image with the real fonts, so the file matches the screen. For motion the overlay is
 * drawn once and the live map is laid under it frame after frame.
 */
export type TvMotion = {
  w: number;
  h: number;
  /**
   * True when the page's clock is ours: every `frame()` moves the page on by exactly 1/fps and
   * the file is that many frames at a fixed rate, however long drawing takes. False means frames
   * are taken as fast as the device allows (time follows the wall clock).
   */
  fixed: boolean;
  /** Next frame: the map as it is now under the page's overlay. */
  frame: () => Promise<HTMLCanvasElement>;
  /** Draw the overlay again (counters and clocks change). */
  refresh: () => Promise<void>;
  /**
   * Jumps the page's clock to just before frame `n` without drawing the frames in between, with
   * the overlay as it would be after the refresh every `every` frames (a parallel render of part
   * of a clip). Only where the clock is ours (`fixed`).
   */
  seek: (n: number, every: number) => Promise<void>;
  /**
   * Frames so far where the map came out one flat color (it never drew, or the device ran out of
   * graphics memory); and for screens with a moving canvas (a globe), how many frames were drawn and
   * how many of them differed from the first (`moved`), so a frozen clip is caught (bug 309).
   */
  blank: () => { frames: number; flat: number; live: number; moved: number };
  end: () => void;
};

export type TvHandle = {
  /** The screen has drawn at least once. */
  ready: () => boolean;
  /** The picture's size in CSS pixels. */
  size: () => { w: number; h: number };
  snap: (scale: number, brand: boolean) => Promise<HTMLCanvasElement>;
  begin: (
    scale: number,
    brand: boolean,
    opt?: {
      fps?: number;
      /** A look before the real file: start without waiting for the last tiles. */
      quick?: boolean;
    },
  ) => Promise<TvMotion>;
  /** The brand kit files carry; given one, uses it from now on (the owner is editing it). */
  kit: (next?: BrandKit) => BrandKit;
  /** What the page says, biggest words first, for a caption. */
  words: () => PageWords;
  /** Hides the page's own headline (a cover has a bigger one); false when it has none to hide. */
  bare: (on: boolean) => boolean;
  basemap: (style: StyleId) => Promise<void>;
  view: () => {
    center: [number, number];
    zoom: number;
    pitch: number;
    bearing: number;
  };
  jump: (v: Partial<ReturnType<TvHandle["view"]>>) => void;
  /** Slide the map by a fraction of the picture's width and height. */
  pan: (dx: number, dy: number) => void;
  /** True where the page has a map under it. */
  hasMap: () => boolean;
  /** Shows or hides one of the screen's own map layers (the basemap regression check compares the
   * picture with and without the data); false when the map has no such layer. */
  show: (layer: string, on: boolean) => boolean;
  /** Every layer on the map, bottom to top (the basemap sweep tells the screen's own apart). */
  layers: () => string[];
};

export type PageWords = {
  kick: string;
  title: string;
  sub: string;
  lines: string[];
  /** The page is a poster: it draws its own headline, so it needs no cover. */
  own?: boolean;
};

declare global {
  interface Window {
    __sswxTv?: TvHandle;
    /**
     * The owner's view while a screen moves the camera itself (the chase check's "Glide to each
     * target"): `view`, `jump` and `pan` read and move this instead of the camera of the moment,
     * so what the owner sets is what the clip starts from and comes back to.
     */
    __sswxHome?: {
      center: [number, number];
      zoom: number;
      pitch: number;
      bearing: number;
    };
  }
}

// One fully transparent pixel (alpha 0; the old one was half-opaque blue): the page's map canvas stands in as nothing while the overlay is drawn.
const CLEAR =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=";

/**
 * Clean share pages keep every WebGL canvas readable (globes, particle layers and the map),
 * which a canvas normally is not once the frame has been shown. Called before the page's own
 * canvases are made; costs a little speed, so it only runs on `?clean=1` pages.
 */

/** Place names laid over a moving canvas (a globe's), drawn from their live spots each frame. */
function liveLabels(
  g: CanvasRenderingContext2D,
  box: HTMLElement,
  b: DOMRect,
  scale: number,
) {
  for (const d of box.children) {
    const e = d as HTMLElement;
    if (e.style.display === "none" || !e.textContent) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 1) continue;
    const cs = getComputedStyle(e);
    const a = Number(e.style.opacity || cs.opacity || 1);
    if (a <= 0.02) continue;
    const dot = e.firstElementChild as HTMLElement | null;
    const dr = dot?.getBoundingClientRect();
    g.save();
    g.globalAlpha = a;
    g.font = `${cs.fontWeight} ${parseFloat(cs.fontSize) * scale}px ${cs.fontFamily}`;
    // `letter-spacing` where the browser's canvas has it (the state names are spaced out).
    (g as unknown as { letterSpacing?: string }).letterSpacing =
      `${(parseFloat(cs.letterSpacing) || 0) * scale}px`;
    g.textBaseline = "middle";
    g.shadowColor = "#000";
    g.shadowBlur = 5 * scale;
    g.fillStyle = cs.color;
    const y = (r.top + r.height / 2 - b.top) * scale;
    let x = (r.left - b.left) * scale;
    if (dot && dr && dr.width > 0) {
      g.beginPath();
      g.arc(
        (dr.left + dr.width / 2 - b.left) * scale,
        (dr.top + dr.height / 2 - b.top) * scale,
        (dr.width / 2 + 1.5) * scale,
        0,
        Math.PI * 2,
      );
      g.fillStyle = "#000";
      g.fill();
      g.beginPath();
      g.arc(
        (dr.left + dr.width / 2 - b.left) * scale,
        (dr.top + dr.height / 2 - b.top) * scale,
        (dr.width / 2) * scale,
        0,
        Math.PI * 2,
      );
      g.fillStyle = "#fff";
      g.fill();
      g.fillStyle = cs.color;
      x = (dr.right + 4 - b.left) * scale;
    }
    for (let i = 0; i < 2; i++) g.fillText(e.textContent.trim(), x, y);
    g.restore();
  }
}

/** Watches moving canvases for a clip that stopped moving: a tiny thumbnail of each frame. */
function stillness() {
  const t = document.createElement("canvas");
  t.width = t.height = 24;
  const tg = t.getContext("2d", { willReadFrequently: true });
  let first: Uint8ClampedArray | null = null;
  let live = 0;
  let moved = 0;
  return {
    see(cs: HTMLCanvasElement[]) {
      if (!tg) return;
      tg.clearRect(0, 0, 24, 24);
      for (const c of cs) tg.drawImage(c, 0, 0, 24, 24);
      const d = tg.getImageData(0, 0, 24, 24).data;
      live++;
      if (!first) {
        first = d.slice();
        return;
      }
      let diff = 0;
      for (let i = 0; i < d.length; i += 4)
        diff += Math.abs(d[i] - first[i]) + Math.abs(d[i + 1] - first[i + 1]);
      if (diff > 24) moved++;
    },
    read: () => ({ live, moved }),
  };
}

export function armCapture() {
  if (typeof window === "undefined" || !/[?&]clean=1/.test(location.search))
    return;
  const proto = HTMLCanvasElement.prototype as unknown as {
    getContext: (t: string, a?: object) => unknown;
    __armed?: boolean;
  };
  if (proto.__armed) return;
  proto.__armed = true;
  const get = proto.getContext;
  proto.getContext = function (this: HTMLCanvasElement, t: string, a?: object) {
    if (t === "webgl" || t === "webgl2" || t === "experimental-webgl")
      a = { ...(a ?? {}), preserveDrawingBuffer: true };
    return get.call(this, t, a);
  };
}
armCapture();
// Before any map code loads, so every timer and animation frame it asks for can be driven by hand.
armClock();

/** The page lays itself out for a screen with this pixel density while `fn` runs. */
async function dense<T>(scale: number, fn: () => Promise<T>): Promise<T> {
  if (window.devicePixelRatio >= scale) return fn();
  const own = Object.getOwnPropertyDescriptor(window, "devicePixelRatio");
  Object.defineProperty(window, "devicePixelRatio", {
    configurable: true,
    get: () => scale,
  });
  window.dispatchEvent(new Event("resize"));
  await new Promise((ok) => setTimeout(ok, 900));
  try {
    return await fn();
  } finally {
    if (own) Object.defineProperty(window, "devicePixelRatio", own);
    else
      delete (window as unknown as { devicePixelRatio?: number })
        .devicePixelRatio;
    window.dispatchEvent(new Event("resize"));
  }
}

export function installCapture(o: {
  root: HTMLElement;
  picture: () => HTMLElement | null;
  map: TvMap;
  ctl: MapCtl;
  drawn: () => boolean;
  kit: BrandKit;
}) {
  let fonts: string | undefined;
  const pic = () => o.picture() ?? o.root;
  const m = o.map as unknown as AnyMap;
  const cv = o.map.getCanvas();

  // A still waits for every tile: satellite tiles on a slow connection can take a while, and a
  // half-drawn picture is worse than a slow one.
  const idle = (ms = 20_000) =>
    new Promise<void>((ok) => {
      const t = setTimeout(ok, ms);
      (m as unknown as { once: (e: string, f: () => void) => void }).once(
        "idle",
        () => {
          clearTimeout(t);
          ok();
        },
      );
      m.triggerRepaint();
    });

  const tilesLoaded = (ms: number) =>
    new Promise<void>((ok) => {
      const t0 = performance.now();
      const done = (m as unknown as { areTilesLoaded?: () => boolean })
        .areTilesLoaded;
      const tick = () =>
        !done || done.call(m) || performance.now() - t0 > ms
          ? ok()
          : setTimeout(tick, 150);
      tick();
    });

  const hasMap = () => {
    const r = cv.getBoundingClientRect();
    return (
      r.width > 8 && r.height > 8 && getComputedStyle(cv).display !== "none"
    );
  };

  const SVG_PAINT = [
    "fill",
    "stroke",
    "stroke-width",
    "stroke-linecap",
    "stroke-linejoin",
    "stroke-dasharray",
    "stroke-dashoffset",
    "stroke-opacity",
    "fill-opacity",
    "opacity",
    "filter",
  ] as const;

  /**
   * html-to-image drops the paint a stylesheet gives SVG shapes (rings and charts drawn with classes
   * came out as black discs). Write the computed paint onto each shape for the length of the draw.
   */
  function inlineSvg(root: HTMLElement) {
    const done: [SVGElement, string | null][] = [];
    root.querySelectorAll<SVGElement>("svg *").forEach((e) => {
      const c = getComputedStyle(e);
      done.push([e, e.getAttribute("style")]);
      for (const k of SVG_PAINT) e.style.setProperty(k, c.getPropertyValue(k));
    });
    return () =>
      done.forEach(([e, was]) =>
        was == null ? e.removeAttribute("style") : e.setAttribute("style", was),
      );
  }

  /**
   * Clips lay the live map UNDER the page's overlay, so for the overlay every background from the
   * page down to the map has to be see-through (they are solid near-black, which hid the map).
   */
  function seeThrough(root: HTMLElement, under = false) {
    const done: [HTMLElement, string | null][] = [];
    const seen = new Set<HTMLElement>();
    // The map, and (`under`) any canvas the clip lays under the cards itself (a globe).
    const from: HTMLElement[] = [
      cv,
      ...(under
        ? root.querySelectorAll<HTMLElement>('canvas[data-live="under"]')
        : []),
    ];
    for (const start of from)
      for (let e = start.parentElement; e; e = e.parentElement) {
        if (seen.has(e)) break;
        seen.add(e);
        done.push([e, e.getAttribute("style")]);
        // `!important`: the page's surface colors are set that way and a plain inline value lost.
        e.style.setProperty("background-color", "transparent", "important");
        e.style.setProperty("background-image", "none", "important");
        if (e === root) break;
      }
    return () =>
      done.forEach(([e, was]) =>
        was == null ? e.removeAttribute("style") : e.setAttribute("style", was),
      );
  }

  /**
   * The page's HTML on a canvas, the map canvas swapped for `mapUrl` (`over`: only the overlay, map
   * and its backgrounds left out). Screens with a canvas that moves under the cards (a globe,
   * `data-live="under"`) are drawn in two parts around it: `back` is only the backgrounds on the
   * way down to that canvas (the globe's dark sky), `front` is everything else, see-through there.
   */
  async function dom(
    scale: number,
    mapUrl: string,
    over = false,
    part: "all" | "back" | "front" = "all",
  ) {
    const { toCanvas, getFontEmbedCSS } = await import("html-to-image");
    const el = pic();
    fonts ??= await getFontEmbedCSS(el).catch(() => "");
    const own = cv as unknown as { toDataURL: () => string };
    own.toDataURL = () => mapUrl;
    const undoSvg = inlineSvg(el);
    const undoBg = over ? seeThrough(el, part === "front") : () => {};
    // Canvases the page draws itself and keeps moving (`data-live`) are laid on every frame by
    // `begin`, so the overlay leaves them out.
    const live = over
      ? [...el.querySelectorAll<HTMLCanvasElement>("canvas[data-live]")]
      : [];
    for (const c of live)
      (c as unknown as { toDataURL: () => string }).toDataURL = () => CLEAR;
    const boxes = [
      ...el.querySelectorAll<HTMLElement>('canvas[data-live="under"]'),
    ].map((c) => c.parentElement!);
    const inBox = (n: Node) => boxes.some((b) => b.contains(n));
    const onPath = (n: Node) => boxes.some((b) => n.contains(b));
    try {
      return await toCanvas(el, {
        pixelRatio: scale,
        fontEmbedCSS: fonts,
        cacheBust: false,
        width: el.clientWidth,
        height: el.clientHeight,
        filter: (n) => {
          // The tiny "i" credit is replaced by the footer line the file carries.
          if (
            n instanceof Element &&
            /maplibregl-ctrl|mapboxgl-ctrl/.test(n.getAttribute("class") ?? "")
          )
            return false;
          // Labels that follow a moving canvas (`data-live-labels`) are drawn on each frame instead.
          if (
            over &&
            n instanceof Element &&
            n.hasAttribute("data-live-labels")
          )
            return false;
          if (part === "back") return onPath(n) || inBox(n);
          if (part === "front") return !inBox(n) || onPath(n);
          return true;
        },
      });
    } finally {
      for (const c of live)
        delete (c as unknown as { toDataURL?: unknown }).toDataURL;
      undoBg();
      undoSvg();
      delete (cv as unknown as { toDataURL?: unknown }).toDataURL;
    }
  }

  // Fetched with the page, so the first file made has it.
  let kit = o.kit;
  let logo: HTMLImageElement | null = null;
  const getLogo = () => {
    const mine = kit;
    void kitLogo(mine).then((l) => {
      if (kit === mine) logo = l;
    });
  };
  getLogo();

  /** The strip: the kit's logo and names in its corner, and the map credits along the bottom. */
  const brand = (c: HTMLCanvasElement, scale: number) =>
    drawStrip(c, kit, logo, {
      // A screen that shows the logo itself needs no second one.
      own: !!pic().querySelector('img[src*="sswx-logo"]'),
      // A screen that hides the map (the one-city line) has no map to credit.
      credits: scale >= 1 && getComputedStyle(cv).visibility !== "hidden",
    });

  /** Entrances still playing jump to their end: a picture made right away has everything in it. */
  function arrive() {
    pic()
      .querySelectorAll("[data-settle], [data-tv-title]")
      .forEach((e) =>
        e.getAnimations({ subtree: true }).forEach((a) => {
          try {
            a.finish();
          } catch {
            /* one that never ends keeps going */
          }
        }),
      );
  }

  async function mapPixels(scale: number) {
    const undo = sharpen(m, Math.round(pic().clientWidth * scale));
    try {
      // Tiles in, then a short settle. Waiting for "idle" alone hung 20 s on screens that never
      // stop moving (a pulsing outline, a fading label), which is most of them now.
      await tilesLoaded(8000);
      await idle(1200);
      return await grab(m);
    } finally {
      undo();
    }
  }

  /** Every line a person can read on the page, biggest first. Words drawn on a canvas aren't seen. */
  function words(): PageWords {
    const tidy = (t: string | null | undefined) =>
      (t ?? "").replace(/\s+/g, " ").trim();
    // A headline is one box per word, spaced by margins, not by spaces.
    const say = (e: Element) =>
      e.children.length > 1 &&
      [...e.children].every((c) => c.tagName === "SPAN") &&
      parseFloat(getComputedStyle(e.children[0]).marginRight) > 1
        ? tidy([...e.children].map((c) => c.textContent).join(" "))
        : tidy((e as HTMLElement).innerText);
    const el = pic();
    const told = el.querySelector<HTMLElement>("[data-words]")?.dataset.words;
    if (told) return { ...(JSON.parse(told) as PageWords), own: true };
    const hd = el.querySelector("[data-tv-title]");
    const found: { t: string; size: number }[] = [];
    const walk = (e: Element) => {
      if (
        e === hd ||
        e.matches(
          "svg, canvas, [aria-hidden='true'], .maplibregl-map, .mapboxgl-map",
        )
      )
        return;
      const inline = [...e.children].every((c) =>
        getComputedStyle(c).display.startsWith("inline"),
      );
      const t = inline ? say(e) : "";
      if (t) {
        const cs = getComputedStyle(e);
        const size = Math.max(
          parseFloat(cs.fontSize),
          ...[...e.children].map((c) =>
            parseFloat(getComputedStyle(c).fontSize),
          ),
        );
        if (t.length > 2 && t.length < 160 && Number(cs.opacity) > 0.2)
          found.push({ t, size });
      } else [...e.children].forEach(walk);
    };
    walk(el);
    const seen = new Set<string>();
    const lines = found
      .sort((a, b) => b.size - a.size)
      .map((x) => x.t)
      .filter((t) => !seen.has(t) && seen.add(t))
      .slice(0, 14);
    return {
      kick: hd?.firstElementChild ? say(hd.firstElementChild) : "",
      title: hd?.querySelector("h2") ? say(hd.querySelector("h2")!) : "",
      sub: tidy(hd?.querySelector("p")?.textContent),
      lines,
    };
  }

  const handle: TvHandle = {
    ready: () => o.drawn(),
    words,
    bare: (on) => {
      const hd = pic().querySelector<HTMLElement>("[data-tv-title]");
      if (hd) hd.style.visibility = on ? "hidden" : "";
      return !!hd;
    },
    kit: (next) => {
      if (next) {
        kit = next;
        getLogo();
      }
      return kit;
    },
    size: () => ({ w: pic().clientWidth, h: pic().clientHeight }),
    hasMap,
    snap: async (scale, withBrand) => {
      // A film holds the moment on it until both its map and its writing are taken.
      const go = await window.__sswxHold?.("still");
      try {
        return await dense(scale, async () => {
          arrive();
          const url = hasMap()
            ? (await mapPixels(scale)).toDataURL("image/jpeg", 0.95)
            : CLEAR;
          const out = await dom(scale, url);
          if (withBrand) brand(out, scale);
          return out;
        });
      } finally {
        go?.();
      }
    },
    begin: async (scale, withBrand, opt) => {
      // A film waits for all of its radar: a file is never made with scans still on their way.
      await window.__sswxHold?.("clip");
      const el = pic();
      const clock = opt?.fps ? (window.__sswxClock ?? null) : null;
      const step = opt?.fps ? 1000 / opt.fps : 0;
      const w = Math.round(el.clientWidth * scale);
      const h = Math.round(el.clientHeight * scale);
      const undoMap = hasMap() ? sharpen(m, w, true) : () => {};
      let restore = () => {};
      const held = new Promise<void>((ok) => (restore = ok));
      let begun!: () => void;
      const started = new Promise<void>((ok) => (begun = ok));
      // The page stays at the file's density until `end`.
      const holder = dense(scale, async () => {
        begun();
        await held;
      });
      await started;
      await new Promise((ok) => setTimeout(ok, opt?.quick ? 120 : 900));
      // The map was just re-sized: let its tiles come back before the first frame (the globe keeps
      // turning, so it never goes fully idle).
      if (hasMap()) await tilesLoaded(opt?.quick ? 500 : 4500);
      const undo = () => {
        undoMap();
        restore();
      };
      const layered = !!el.querySelector('canvas[data-live="under"]');
      // The page's words are laid on once for many frames: never while they are still fading in.
      arrive();
      let over = await dom(scale, CLEAR, true, layered ? "front" : "all");
      let back = layered ? await dom(scale, CLEAR, true, "back") : null;
      // From here the page's time only moves when a frame is asked for.
      clock?.start();
      // Screens that play a story (a rain build-up, a warning count) start it over, so frame one is second zero.
      window.dispatchEvent(new Event("sswx:clip"));
      const out = document.createElement("canvas");
      out.width = w;
      out.height = h;
      const g = out.getContext("2d")!;
      const bg = getComputedStyle(o.root).backgroundColor || "#04060c";
      let frames = 0;
      let flats = 0;
      const motion = stillness();
      // With the page's clock held, every map render is kept as it draws (a WebGL picture only
      // lasts until the next one), so a frame reads the last picture instead of forcing a fresh
      // software repaint: a still map costs nothing and a moving one draws once a frame, not twice.
      const ev = m as unknown as {
        on: (e: string, f: (x?: { dataType?: string }) => void) => void;
        off: (e: string, f: (x?: { dataType?: string }) => void) => void;
        _frame?: unknown;
        _frameRequest?: unknown;
      };
      const keep = clock ? document.createElement("canvas") : null;
      const kg = keep?.getContext("2d");
      let kept = 0;
      let news = false; // tiles came in after the last kept picture
      let flatAt = -1;
      let wasFlat = false;
      const onRender = () => {
        if (!keep || !kg) return;
        const src = m.getCanvas();
        if (keep.width !== src.width || keep.height !== src.height) {
          keep.width = src.width;
          keep.height = src.height;
        }
        kg.drawImage(src, 0, 0);
        kept++;
        news = false;
      };
      const onData = (x?: { dataType?: string }) => {
        if (x?.dataType === "source") news = true;
      };
      if (keep) {
        ev.on("render", onRender);
        ev.on("data", onData);
      }
      const once = keep ? drawOnce(m, () => ({ kept, news })) : null;
      const queued = () => !!(ev._frame || ev._frameRequest);
      /** Waits for the map's next render (asking for one), false when none comes in `ms`. */
      const nextRender = (ms: number) =>
        new Promise<boolean>((ok) => {
          const on = () => {
            clearTimeout(t);
            ev.off("render", on);
            ok(true);
          };
          const t = setTimeout(() => {
            ev.off("render", on);
            ok(false);
          }, ms);
          ev.on("render", on);
          m.triggerRepaint();
        });
      const paint = async (seen = kept) => {
        g.fillStyle = bg;
        g.fillRect(0, 0, w, h);
        if (hasMap() && keep) {
          const a = cv.getBoundingClientRect();
          const b = el.getBoundingClientRect();
          frames++;
          // A render still owed (nothing drawn since the clock moved, or tiles that came in after
          // the last picture) is waited for; otherwise the last picture is the map as it stands.
          let drew = kept > 0;
          if (!drew || (queued() && (kept === seen || news)))
            drew = (await nextRender(4000)) || kept > 0;
          if (drew) {
            if (flatAt !== kept) {
              flatAt = kept;
              wasFlat = flat(keep);
            }
            if (wasFlat) flats++;
            g.drawImage(
              keep,
              (a.left - b.left) * scale,
              (a.top - b.top) * scale,
              a.width * scale,
              a.height * scale,
            );
          } else flats++;
        } else if (hasMap()) {
          const a = cv.getBoundingClientRect();
          const b = el.getBoundingClientRect();
          frames++;
          // Straight from the map into the file's canvas: no spare full-size copy per frame.
          const drew = await grabInto(m, (src) => {
            if (flat(src)) flats++;
            g.drawImage(
              src,
              (a.left - b.left) * scale,
              (a.top - b.top) * scale,
              a.width * scale,
              a.height * scale,
            );
          });
          if (!drew) flats++;
        }
        const b = el.getBoundingClientRect();
        const lay = (c: HTMLCanvasElement) => {
          const r = c.getBoundingClientRect();
          if (r.width > 1 && c.width > 1)
            g.drawImage(
              c,
              (r.left - b.left) * scale,
              (r.top - b.top) * scale,
              r.width * scale,
              r.height * scale,
            );
        };
        // A globe and its place names move every frame under the page's cards (bug 309).
        if (back) g.drawImage(back, 0, 0, w, h);
        const under = [
          ...el.querySelectorAll<HTMLCanvasElement>(
            'canvas[data-live="under"]',
          ),
        ];
        under.forEach(lay);
        for (const box of el.querySelectorAll<HTMLElement>(
          "[data-live-labels]",
        ))
          liveLabels(g, box, b, scale);
        g.drawImage(over, 0, 0, w, h);
        for (const c of el.querySelectorAll<HTMLCanvasElement>(
          'canvas[data-live]:not([data-live="under"])',
        ))
          lay(c);
        if (under.length) motion.see(under);
        if (withBrand) brand(out, scale);
        return out;
      };
      const redraw = async () => {
        arrive();
        over = await dom(scale, CLEAR, true, layered ? "front" : "all");
        if (layered) back = await dom(scale, CLEAR, true, "back");
      };
      // A moved map asks for new tiles as it draws: this frame's drawing first, then a moment for
      // them (the page's clock is held still) so the frame is never half-drawn.
      const settle = async (c: NonNullable<typeof clock>) => {
        const done = (m as unknown as { areTilesLoaded?: () => boolean })
          .areTilesLoaded;
        if (once && queued()) await nextRender(4000);
        else await c.wait(10);
        for (let t = 0; t < 900 && done && !done.call(m); t += 30)
          await c.wait(30);
        once?.settled();
      };
      return {
        w,
        h,
        fixed: !!clock,
        frame: async () => {
          once?.step();
          clock?.advance(step);
          once?.open();
          const seen = kept;
          const draw = async () => {
            if (clock && hasMap()) await settle(clock);
            return paint(seen);
          };
          return clock ? clock.hold(draw) : draw();
        },
        refresh: async () => (clock ? clock.hold(redraw) : redraw()),
        seek: async (n, every) => {
          if (!clock || n <= 0) return;
          const base = Math.floor(n / every) * every;
          clock.advance(step * base);
          if (base > 0) await clock.hold(redraw);
          clock.advance(step * (n - base));
        },
        blank: () => ({ frames, flat: flats, ...motion.read() }),
        end: () => {
          once?.end();
          if (keep) {
            ev.off("render", onRender);
            ev.off("data", onData);
            keep.width = keep.height = 0;
          }
          clock?.stop();
          undo();
          void holder;
        },
      };
    },
    show: (layer, on) => {
      const mm = o.map as unknown as {
        getLayer: (id: string) => unknown;
        setLayoutProperty: (id: string, k: string, v: string) => void;
        triggerRepaint: () => void;
      };
      if (!mm.getLayer(layer)) return false;
      mm.setLayoutProperty(layer, "visibility", on ? "visible" : "none");
      mm.triggerRepaint();
      return true;
    },
    layers: () => {
      const st = (o.map as unknown as { style?: { _order?: string[] } }).style;
      return [...(st?._order ?? [])];
    },
    basemap: async (style) => {
      await o.ctl.swap(style);
      // The new style's tiles, not "idle": a moving screen never goes idle (bug 423).
      await tilesLoaded(8000);
    },
    view: () => {
      const home = window.__sswxHome;
      if (home) return { ...home, center: [home.center[0], home.center[1]] };
      const c = o.map.getCenter();
      return {
        center: [c.lng, c.lat],
        zoom: o.map.getZoom(),
        pitch: o.map.getPitch(),
        bearing: o.map.getBearing(),
      };
    },
    pan: (dx, dy) => {
      const v = handle.view();
      const { w, h } = handle.size();
      const deg = 360 / (512 * 2 ** v.zoom);
      const lat = v.center[1];
      const center: [number, number] = [
        v.center[0] + dx * w * deg,
        Math.max(
          -84,
          Math.min(84, lat - dy * h * deg * Math.cos((lat * Math.PI) / 180)),
        ),
      ];
      if (window.__sswxHome)
        window.__sswxHome = { ...window.__sswxHome, center };
      o.map.stop();
      o.map.jumpTo({ center });
    },
    jump: (v) => {
      const home = window.__sswxHome;
      if (home)
        window.__sswxHome = {
          center: v.center ?? home.center,
          zoom: v.zoom ?? home.zoom,
          pitch: v.pitch ?? home.pitch,
          bearing: v.bearing ?? home.bearing,
        };
      o.map.stop();
      o.map.jumpTo({
        ...(v.center ? { center: v.center } : {}),
        ...(v.zoom != null ? { zoom: v.zoom } : {}),
        ...(v.pitch != null ? { pitch: v.pitch } : {}),
        ...(v.bearing != null ? { bearing: v.bearing } : {}),
      });
    },
  };
  window.__sswxTv = handle;
  return () => {
    if (window.__sswxTv === handle) delete window.__sswxTv;
  };
}
