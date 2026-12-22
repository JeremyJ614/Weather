import type { AnyMap } from "./WeatherMap";

/** The live map canvas, read inside a render pass. */
export function grab(map: AnyMap) {
  return new Promise<HTMLCanvasElement>((ok) => {
    (map as { once: (e: string, f: () => void) => void }).once("render", () => {
      const src = map.getCanvas();
      const c = document.createElement("canvas");
      c.width = src.width;
      c.height = src.height;
      c.getContext("2d")!.drawImage(src, 0, 0);
      ok(c);
    });
    map.triggerRepaint();
  });
}

/**
 * The live map drawn straight into `draw` inside a render pass (no spare full-size canvas per
 * frame, which is what made long clips crawl on phones). Resolves false when the map does not
 * render within `ms` (hidden, lost its graphics context) instead of waiting forever.
 */
export function grabInto(
  map: AnyMap,
  draw: (src: HTMLCanvasElement) => void,
  ms = 4000,
) {
  return new Promise<boolean>((ok) => {
    const m = map as {
      once: (e: string, f: () => void) => void;
      off?: (e: string, f: () => void) => void;
    };
    const t = setTimeout(() => {
      m.off?.("render", on);
      ok(false);
    }, ms);
    const on = () => {
      clearTimeout(t);
      try {
        draw(map.getCanvas());
        ok(true);
      } catch {
        ok(false);
      }
    };
    m.once("render", on);
    map.triggerRepaint();
  });
}

/** True when a canvas is one flat color all over (a map that never drew, or lost its context). */
export function flat(c: HTMLCanvasElement) {
  if (!c.width || !c.height) return true;
  const p = document.createElement("canvas");
  p.width = p.height = 24;
  const g = p.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(c, 0, 0, 24, 24);
  const d = g.getImageData(0, 0, 24, 24).data;
  for (let i = 4; i < d.length; i += 4)
    if (
      Math.abs(d[i] - d[0]) > 3 ||
      Math.abs(d[i + 1] - d[1]) > 3 ||
      Math.abs(d[i + 2] - d[2]) > 3 ||
      Math.abs(d[i + 3] - d[3]) > 3
    )
      return false;
  return true;
}

/**
 * Waits for the map's tiles (at most `ms`). A map with something always moving on it never goes
 * "idle" (Earth Watch's spinning storms made every picture wait out the whole limit), so tiles
 * that have stayed loaded for a second count as settled too.
 */
export function settled(map: AnyMap, ms = 8000) {
  return new Promise<void>((ok) => {
    const m = map as unknown as {
      once: (e: string, f: () => void) => void;
      areTilesLoaded?: () => boolean;
    };
    let calm = 0;
    const end = () => {
      clearTimeout(t);
      clearInterval(look);
      ok();
    };
    const t = setTimeout(end, ms);
    const look = setInterval(() => {
      calm = m.areTilesLoaded?.() ? calm + 1 : 0;
      if (calm >= 5) end();
    }, 200);
    m.once("idle", end);
    map.triggerRepaint();
  });
}

/**
 * The live map as a canvas sharp enough for a 2160-pixel-wide picture, once its tiles have
 * settled (at most 14 seconds), and the map goes back as it was. Share cards frame this.
 */
export async function mapShot(map: AnyMap): Promise<HTMLCanvasElement> {
  const undo = sharpen(map);
  try {
    await settled(map, 14_000);
    return await grab(map);
  } finally {
    undo();
  }
}

/**
 * Renders the map sharper while a share is made (Fix list #44 item 5): enough pixels for the
 * map to fill a 2160-pixel-wide picture. MapLibre has a setting for it; Mapbox reads the
 * screen's pixel ratio when it resizes, so that is raised for the moment. Returns the undo.
 */
export function sharpen(
  map: AnyMap,
  width = 2160,
  /** Set the map to exactly `width` pixels across, down as well as up (clips on dense phone screens). */
  exact = false,
): () => void {
  const m = map as unknown as {
    getCanvas: () => HTMLCanvasElement;
    getContainer?: () => HTMLElement;
    resize: () => void;
    setPixelRatio?: (r: number) => void;
    getPixelRatio?: () => number;
    painter?: { context?: { gl?: WebGLRenderingContext } };
  };
  const box = m.getContainer?.() ?? m.getCanvas();
  const css = Math.max(1, box.clientWidth, box.clientHeight * 0.8);
  const gl =
    m.getCanvas().getContext("webgl2") ?? m.getCanvas().getContext("webgl");
  const maxTex = gl?.getParameter(gl.MAX_TEXTURE_SIZE) ?? 4096;
  const ratio = Math.min(
    width / (exact ? Math.max(1, box.clientWidth) : css),
    (maxTex * 0.95) / Math.max(box.clientWidth, box.clientHeight, 1),
    8,
  );
  if (!exact && ratio <= devicePixelRatio) return () => {};
  if (exact && Math.abs(ratio - devicePixelRatio) < 0.02) return () => {};
  if (m.setPixelRatio && m.getPixelRatio) {
    const was = m.getPixelRatio();
    m.setPixelRatio(ratio);
    return () => m.setPixelRatio!(was);
  }
  const own = Object.getOwnPropertyDescriptor(window, "devicePixelRatio");
  Object.defineProperty(window, "devicePixelRatio", {
    configurable: true,
    get: () => ratio,
  });
  m.resize();
  return () => {
    if (own) Object.defineProperty(window, "devicePixelRatio", own);
    else delete (window as { devicePixelRatio?: number }).devicePixelRatio;
    m.resize();
  };
}

/** A name or a mark a page lays over its map in HTML, which the map's own picture lacks. */
export type Pin = {
  lon: number;
  lat: number;
  text: string;
  color: string;
  /** A big letter with its number under it (an H or an L). */
  letter?: string;
  /** Words alone, centered on the spot (a chance of formation). */
  bare?: boolean;
};

/** Draws the page's names and marks onto the map's picture, where they sit on screen. */
export function drawPins(map: AnyMap, shot: HTMLCanvasElement, pins: Pin[]) {
  const m = map as unknown as {
    project: (p: [number, number]) => { x: number; y: number };
    getCenter: () => { lng: number; lat: number };
    getContainer: () => HTMLElement;
    getProjection?: () => { type?: unknown; name?: string } | undefined;
    getZoom: () => number;
  };
  const box = m.getContainer();
  const k = shot.width / Math.max(1, box.clientWidth);
  const g = shot.getContext("2d")!;
  const sans =
    getComputedStyle(document.documentElement)
      .getPropertyValue("--font-body")
      .trim() || "system-ui, sans-serif";
  const kind = m.getProjection?.();
  const globe =
    (kind?.type === "globe" || kind?.name === "globe") && m.getZoom() < 5;
  const rad = Math.PI / 180;
  const mid = m.getCenter();
  g.save();
  g.scale(k, k);
  g.lineJoin = "round";
  const words = (t: string, x: number, y: number, color: string) => {
    g.lineWidth = 3.5;
    g.strokeStyle = "rgba(4,6,12,0.85)";
    g.strokeText(t, x, y);
    g.fillStyle = color;
    g.fillText(t, x, y);
  };
  for (const p of pins) {
    // The far side of a globe has a place on screen too: leave it out.
    if (
      globe &&
      Math.sin(mid.lat * rad) * Math.sin(p.lat * rad) +
        Math.cos(mid.lat * rad) *
          Math.cos(p.lat * rad) *
          Math.cos((p.lon - mid.lng) * rad) <
        0.12
    )
      continue;
    const { x, y } = m.project([p.lon, p.lat]);
    if (x < 0 || y < 0 || x > box.clientWidth || y > box.clientHeight) continue;
    if (p.letter) {
      g.textAlign = "center";
      g.font = `800 20px ${sans}`;
      words(p.letter, x, y + 6, p.color);
      g.font = `700 10px ${sans}`;
      words(p.text, x, y + 19, "#ffffff");
    } else if (p.bare) {
      g.textAlign = "center";
      g.font = `800 14px ${sans}`;
      words(p.text, x, y + 5, p.color || "#ffffff");
    } else {
      g.fillStyle = p.color;
      g.strokeStyle = "rgba(4,6,12,0.85)";
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, 6, 0, Math.PI * 2);
      g.stroke();
      g.fill();
      g.font = `800 12px ${sans}`;
      // Names near the right edge read leftward, so none is cut off.
      const right = x + 12 + g.measureText(p.text).width < box.clientWidth;
      g.textAlign = right ? "left" : "right";
      words(p.text, right ? x + 11 : x - 11, y + 4, "#ffffff");
    }
  }
  g.restore();
}
