import { pick, type Colors } from "@/lib/colors/pick";
import { SCALES } from "@/lib/models/scales";

/**
 * The studio map's colors by measurement (9.1): the same scales the model maps use, so a change in
 * Admin → Map & data colors → Model maps reaches the Newsroom too. 256 steps, 1 to 255 from the
 * low end of a range to the high end; step 0 is "nothing here".
 */
export type Ink = {
  px: Uint8Array;
  range: [number, number];
  marks: { at: number; label: string }[];
};
const rgb = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
/** `stops`: value, color, how solid. */
export function inkOf(
  stops: [number, string, number?][],
  range: [number, number],
  into = new Uint8Array(1024),
  row = 0,
) {
  const [lo, hi] = range;
  let q = 0;
  for (let i = 1; i < 256; i++) {
    const v = lo + ((i - 1) / 254) * (hi - lo);
    while (q < stops.length - 2 && stops[q + 1][0] <= v) q++;
    const [a, ca, oa = 1] = stops[q];
    const [b, cb, ob = 1] = stops[q + 1];
    const k = Math.max(0, Math.min(1, (v - a) / Math.max(1e-6, b - a)));
    const [x, y] = [rgb(ca), rgb(cb)];
    const p = (row * 256 + i) * 4;
    for (let c = 0; c < 3; c++)
      into[p + c] = Math.round(x[c] + (y[c] - x[c]) * k);
    into[p + 3] = Math.round((oa + (ob - oa) * k) * 255);
  }
  return into;
}
const scale = (colors: Colors | undefined, name: string) =>
  (SCALES[name] ?? SCALES.prob).map((c, i) =>
    pick(colors, `model:${name}:${i}`, c),
  );

const DBZ: [number, number] = [-32, 95];
/** The step a mosaic tile's dot has is its strength in half steps from -32 dBZ. */
export function radarInk(colors?: Colors): Ink {
  const px = new Uint8Array(256 * 4 * 3);
  const rows: [string, number, number][] = [
    ["refl", 5, 75],
    ["type-snow", 3, 48],
    ["type-ice", 3, 52],
  ];
  rows.forEach(([name, lo, hi], row) => {
    const c = scale(colors, name);
    inkOf(
      [
        // Drizzle, dust and birds fade away, as on any TV radar.
        [lo - 1, c[0], 0],
        ...c.map((x, i): [number, string, number] => [
          lo + 4 + ((hi - lo - 4) * i) / (c.length - 1),
          x,
          Math.min(1, 0.62 + i * 0.13),
        ]),
      ],
      DBZ,
      px,
      row,
    );
  });
  return {
    px,
    range: DBZ,
    marks: [
      { at: 12, label: "Light" },
      { at: 38, label: "Heavy" },
      { at: 60, label: "Severe" },
    ],
  };
}

const even = (from: number, to: number, step: number, unit = "") => {
  const out: { at: number; label: string }[] = [];
  for (let v = from; v <= to + 1e-9; v += step)
    out.push({ at: v, label: `${Math.round(v * 100) / 100}${unit}` });
  return out;
};
export function tempInk(colors?: Colors): Ink {
  const c = scale(colors, "temp");
  const range: [number, number] = [-30, 120];
  return {
    // The model maps spread this scale from 10 below to 110.
    px: inkOf(
      c.map((x, i) => [-10 + (120 * i) / (c.length - 1), x, 0.82]),
      range,
    ),
    range,
    marks: even(-20, 110, 10, "°"),
  };
}
export function gustInk(colors?: Colors): Ink {
  const c = scale(colors, "wind");
  const range: [number, number] = [0, 100];
  return {
    px: inkOf(
      c.map((x, i) => [
        8 + (82 * i) / (c.length - 1),
        x,
        Math.min(0.82, 0.1 + i * 0.2),
      ]),
      range,
    ),
    range,
    marks: even(10, 80, 10),
  };
}
const RAIN = [0.01, 0.1, 0.25, 0.5, 1, 1.5, 2, 3, 4, 6, 8];
const SNOW = [0.1, 1, 2, 4, 6, 8, 12, 18, 24, 36];
/** Totals bunch up at the low end, so their steps are spread by how much they matter. */
const spread = (steps: number[]) => (v: number) => {
  let i = 0;
  while (i < steps.length - 2 && steps[i + 1] <= v) i++;
  return i + (v - steps[i]) / (steps[i + 1] - steps[i]);
};
export function totalInk(kind: "rain" | "snow", most: number, colors?: Colors) {
  const steps = kind === "rain" ? RAIN : SNOW;
  const at = spread(steps);
  const c = scale(colors, kind === "rain" ? "qpf" : "snow");
  const range: [number, number] = [0, steps.at(-1)!];
  const stops: [number, string, number][] = steps.map((v, i) => {
    const x = (i / (steps.length - 1)) * (c.length - 1);
    return [v, c[Math.round(x)], i ? 0.86 : 0.25];
  });
  const px = inkOf([[0, c[0], 0], ...stops], range);
  const top = steps.find((s) => s >= most) ?? steps.at(-1)!;
  return {
    px,
    range,
    /** The scale's own spacing, for its bar. */
    at,
    steps: steps.filter((s) => s <= Math.max(top, steps[4])),
  };
}
/** The color of a value on a scale. */
export function inkAt(ink: Pick<Ink, "px" | "range">, v: number, row = 0) {
  const s = Math.max(
    1,
    Math.min(
      255,
      Math.round(
        1 + ((v - ink.range[0]) / (ink.range[1] - ink.range[0])) * 254,
      ),
    ),
  );
  const p = (row * 256 + s) * 4;
  return `rgb(${ink.px[p]},${ink.px[p + 1]},${ink.px[p + 2]})`;
}
