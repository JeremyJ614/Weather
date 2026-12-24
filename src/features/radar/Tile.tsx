"use client";

import { useEffect, useRef, useState } from "react";
import type { Colors } from "@/lib/colors/pick";
import { NOAA_MAPS, noaaColors, noaaMap, type NoaaMap } from "@/lib/radar/noaa";
import { inkSteps, siteMap, siteStops } from "@/lib/radar/site";
import s from "./MapPicker.module.css";

/**
 * The picker's pictures. One evening of real storms (May 16, 2025, 5:20 PM CDT, from NOAA's MRMS
 * archive) on every map: public/radar/storm.webp holds a gray cell per map, 24 to 255 along its
 * scale, and four cells of state lines. They're colored here with the map's own colors, so a
 * picture always matches its map. Satellite and precipitation type are plain pictures. One
 * radar's own maps are Paducah's scan of the same evening (site.webp, five cells).
 */
const W = 192;
const H = 128;
const SHEETS = {
  storm: { src: "/radar/storm.webp", cols: 8 },
  site: { src: "/radar/site.webp", cols: 5 },
};
type SheetId = keyof typeof SHEETS;
/** Map → [its cell, the state lines under it, the map whose colors it wears]. */
const CELL: Record<string, [number, number, string]> = {
  "spin-low": [0, 28, "spin-low"],
  "spin-mid": [1, 28, "spin-mid"],
  "tracks-24": [2, 29, "tracks-24"],
  "tracks-mid": [3, 30, "tracks-mid"],
  "hail-24": [4, 29, "hail-24"],
  "hail-chance": [5, 28, "hail-chance"],
  "hail-index": [6, 28, "hail-index"],
  "top-18": [7, 28, "top-18"],
  "top-30": [8, 28, "top-30"],
  "top-50": [9, 28, "top-50"],
  vil: [10, 28, "vil"],
  "vil-density": [11, 28, "vil-density"],
  ice: [12, 28, "ice"],
  "strike-30": [13, 30, "strike-30"],
  "strike-60": [14, 30, "strike-60"],
  "echo-hour": [15, 30, "echo-hour"],
  "echo-low": [16, 30, "echo-low"],
  "rain-24": [17, 31, "rain-24"],
  "rain-72": [18, 31, "rain-72"],
  "rain-rare": [19, 31, "rain-rare"],
  "rain-flash": [20, 31, "rain-flash"],
  n0q: [21, 28, "echo-low"],
  nexrcomp: [22, 28, "echo-low"],
  nexrdhr: [23, 28, "echo-low"],
  mrmsrot: [24, 28, "spin-low"],
  mrmsmesh: [25, 28, "hail-24"],
  mrmsrate: [26, 28, "vil"],
  nexr1hpcp: [27, 28, "rain-24"],
};
const PLAIN = ["nexrphase", "band13", "truecolor", "wv"];
/** One radar's own maps: their cell on the second sheet. */
const SITE = ["site-ref", "site-vel", "site-srv", "site-cc"];

const read = new Map<SheetId, Promise<Uint8ClampedArray>>();
/** A gray sheet's pixels, read once per visit. */
function gray(id: SheetId) {
  const had = read.get(id);
  if (had) return had;
  const p = (async () => {
    const img = new Image();
    img.src = SHEETS[id].src;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const x = c.getContext("2d", { willReadFrequently: true })!;
    x.drawImage(img, 0, 0);
    return x.getImageData(0, 0, c.width, c.height).data;
  })();
  read.set(id, p);
  p.catch(() => read.delete(id));
  return p;
}

const rgb = (h: string) =>
  [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** 256 colors along a map's scale. */
function ramp(colors: string[]) {
  const c = colors.map(rgb);
  const out = new Uint8ClampedArray(256 * 3);
  for (let g = 0; g < 256; g++) {
    const t = (Math.max(0, g - 24) / 231) * (c.length - 1);
    const k = Math.min(c.length - 2, Math.floor(t));
    for (let q = 0; q < 3; q++)
      out[g * 3 + q] = c[k][q] + (c[k + 1][q] - c[k][q]) * (t - k);
  }
  return out;
}

function draw(
  to: HTMLCanvasElement,
  px: Uint8ClampedArray,
  [cell, lines]: [number, number, string],
  colors: string[],
  cols: number,
) {
  const x = to.getContext("2d")!;
  const out = x.createImageData(W, H);
  const lut = ramp(colors);
  const at = (k: number, i: number, j: number) =>
    px[((Math.floor(k / cols) * H + j) * W * cols + (k % cols) * W + i) * 4];
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const g = at(cell, i, j);
      const l = (at(lines, i, j) / 255) * 0.3;
      // Under the first level a map fades out; the state lines show through and over it.
      const a = Math.min(1, g / 24);
      const o = (j * W + i) * 4;
      for (let q = 0; q < 3; q++) {
        const under = [9, 15, 27][q] * (1 - a) + lut[g * 3 + q] * a;
        out.data[o + q] = under * (1 - l) + 226 * l;
      }
      out.data[o + 3] = 255;
    }
  x.putImageData(out, 0, 0);
}

const ONE = SITE.map((id, i): [number, number, string] => [i, 4, id]);

/** One map's picture. */
export function MapThumb({ id, colors }: { id: string; colors?: Colors }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [on, setOn] = useState(false);
  const own = siteMap(id);
  const from: SheetId = own ? "site" : "storm";
  const cell: [number, number, string] | undefined = own
    ? ONE[SITE.indexOf(id)]
    : CELL[id];
  const like: NoaaMap = (cell && noaaMap(cell[2])) || NOAA_MAPS[0];
  const paint = (
    own ? inkSteps(own, siteStops(own, colors)) : noaaColors(like, colors)
  ).join();
  useEffect(() => {
    const c = ref.current;
    if (!c || !cell) return;
    let live = true;
    gray(from).then(
      (px) => {
        if (!live) return;
        draw(c, px, cell, paint.split(","), SHEETS[from].cols);
        setOn(true);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [cell, from, paint]);
  const plain = PLAIN.indexOf(id);
  return (
    <span className={s.thumb} data-on={on || plain >= 0 || undefined}>
      {plain >= 0 ? (
        <i
          aria-hidden
          style={{
            backgroundPosition: `${(plain / (PLAIN.length - 1)) * 100}% 0`,
          }}
        />
      ) : (
        <canvas ref={ref} width={W} height={H} aria-hidden />
      )}
    </span>
  );
}
