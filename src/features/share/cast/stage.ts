import { grab, grabInto, settled, sharpen } from "@/features/map/snapshot";
import type { AnyMap } from "@/features/map/WeatherMap";
import type { Pad, Shape } from "./types";
import type { View } from "./view";

type Cam = {
  getContainer: () => HTMLElement;
  getCenter: () => { lng: number; lat: number };
  getZoom: () => number;
  getBearing: () => number;
  getPitch: () => number;
  getPadding: () => Pad;
  getBounds: () => {
    getWest: () => number;
    getSouth: () => number;
    getEast: () => number;
    getNorth: () => number;
  } | null;
  project: (p: [number, number]) => { x: number; y: number };
  unproject: (p: [number, number]) => { lng: number; lat: number };
  jumpTo: (o: unknown) => void;
  cameraForBounds: (
    b: [[number, number], [number, number]],
    o: unknown,
  ) => { center: unknown; zoom: number } | undefined;
  resize: () => void;
  getStyle: () => {
    sources?: Record<string, { attribution?: string }>;
  } | null;
  getSource: (id: string) => { attribution?: string } | undefined;
};

/** The page's live map while it is being filmed. */
export type Stage = {
  /** A place's spot, in the shape's units. */
  at: (lon: number, lat: number) => [number, number];
  /** What the clear part of the picture shows. */
  view: View;
  settle: (ms?: number) => Promise<void>;
  /** The map as it stands, drawn into `c` at its size. */
  shoot: (c: HTMLCanvasElement) => Promise<boolean>;
  /** Puts the page's map back exactly as it was. */
  release: () => void;
};

const ZERO: Pad = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * Films whatever map the viewer has on screen, any basemap, engine, tilt or layers: its box is
 * given the share's shape out of sight for a moment (a still of the map covers the gap on the
 * page), and what they were looking at is framed in the part the design leaves clear. No second
 * map is started, so it costs no Mapbox load.
 */
export async function takeStage(
  map: AnyMap,
  shape: Shape,
  pad: Pad,
  scale: number,
  focus?: number[],
): Promise<Stage> {
  const m = map as unknown as Cam;
  const box = m.getContainer();
  const w0 = Math.max(1, box.clientWidth);
  const h0 = Math.max(1, box.clientHeight);
  const cam = {
    center: m.getCenter(),
    zoom: m.getZoom(),
    bearing: m.getBearing(),
    pitch: m.getPitch(),
    padding: { ...ZERO, ...m.getPadding() },
  };
  const seen = m.getBounds();
  const css = box.style.cssText;
  const cover = await grab(map);
  cover.style.cssText =
    "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  box.parentElement?.append(cover);
  let undo = () => {};
  let out = false;
  const release = () => {
    if (out) return;
    out = true;
    undo();
    box.style.cssText = css;
    m.resize();
    m.jumpTo(cam);
    // The still goes once the real map has drawn under it again.
    void settled(map, 1500).then(() => cover.remove());
  };
  try {
    const W = shape.css;
    const k = W / shape.w;
    const H = Math.round(shape.h * k);
    box.style.cssText = `${css};position:fixed;left:0;top:0;width:${W}px;height:${H}px;transform:translateX(-200vw);pointer-events:none`;
    m.resize();
    undo = sharpen(map, shape.w * scale, true);
    const edge = {
      top: pad.top * k,
      right: pad.right * k,
      bottom: pad.bottom * k,
      left: pad.left * k,
    };
    // Someone looking at most of the region gets all of it, whatever the share's shape cuts.
    const wide = focus ? focus[2] - focus[0] : 1;
    const span = seen ? seen.getEast() - seen.getWest() : 0;
    const whole =
      !!focus &&
      !!seen &&
      span < wide * 1.9 &&
      Math.min(seen.getEast(), focus[2]) - Math.max(seen.getWest(), focus[0]) >
        wide * 0.74;
    m.jumpTo({ ...cam, padding: ZERO });
    const fit = whole
      ? m.cameraForBounds(
          [
            [focus![0], focus![1]],
            [focus![2], focus![3]],
          ],
          { padding: edge, bearing: cam.bearing, pitch: cam.pitch },
        )
      : null;
    if (fit)
      m.jumpTo({
        center: fit.center,
        zoom: fit.zoom,
        bearing: cam.bearing,
        pitch: cam.pitch,
        padding: ZERO,
      });
    else {
      // The same place at the same scale, sized so the width they saw stays in and the middle
      // of their view is the middle of the clear part.
      const grow = Math.min(W / w0, (H * 0.84) / h0);
      m.jumpTo({ ...cam, zoom: cam.zoom + Math.log2(grow), padding: edge });
    }
    const right = W - edge.right;
    const low = H - edge.bottom;
    return {
      at: (lon, lat) => {
        const p = m.project([lon, lat]);
        return [p.x / k, p.y / k];
      },
      view: (
        [
          [edge.left, edge.top],
          [right, edge.top],
          [right, low],
          [edge.left, low],
        ] as [number, number][]
      ).map((p) => {
        const g = m.unproject(p);
        return [g.lng, g.lat];
      }),
      settle: (ms = 12_000) => settled(map, ms),
      shoot: (c) =>
        grabInto(map, (src) => {
          const g = c.getContext("2d")!;
          g.imageSmoothingQuality = "high";
          g.drawImage(src, 0, 0, c.width, c.height);
        }),
      release,
    };
  } catch (e) {
    release();
    throw e;
  }
}

/** Who made the basemap on screen, in a few words, read from the map itself. */
export function mapCredit(map: AnyMap): string {
  const m = map as unknown as Cam;
  const found: string[] = [];
  const sources = m.getStyle()?.sources ?? {};
  for (const id of Object.keys(sources)) {
    const raw = m.getSource(id)?.attribution ?? sources[id].attribution;
    if (!raw) continue;
    const text = raw
      .replace(/<[^>]*>/g, " ")
      .replace(/&copy;|&#169;/g, "©")
      .replace(/&amp;/g, "&")
      .replace(/Improve this map/i, "");
    for (const part of text.split(/·|\||(?=©)|\bData from\b/i)) {
      const t = part
        .replace(/©/g, "")
        .replace(/^\s*Elevation:/i, "")
        .replace(/\(AWS Open Data\)/i, "")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/ contributors?$/i, "");
      if (t && !found.some((f) => f.toLowerCase() === t.toLowerCase()))
        found.push(t);
    }
  }
  return found.length ? `Map © ${found.slice(0, 4).join(", ")}` : "";
}
