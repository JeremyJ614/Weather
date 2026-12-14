/**
 * Hodograph Shape Classifier (Upgrade A8, pick z03-02): reads a wind profile's hodograph as
 * short, straight, curved or looped, which way it turns, and what that favors: splitting
 * supercells, right or left movers, linear storms, tornadoes or hail. Pure, so the 3D Soundings
 * page (a real sounding) and the Weather Engine (the HRRR at every point) share it.
 */
export type HodoPoint = { z: number; u: number; v: number }; // m above ground, knots

export type HodoKind =
  "short" | "looped" | "linear" | "straight" | "left" | "curved" | "tornado";

/** Map order (weakest first); the engine's band value is the index + 1. */
export const HODO_KINDS: HodoKind[] = [
  "short",
  "looped",
  "linear",
  "straight",
  "left",
  "curved",
  "tornado",
];

export const HODO_TEXT: Record<
  HodoKind,
  { title: string; shape: string; favors: string }
> = {
  short: {
    title: "Short hodograph",
    shape: "Short",
    favors:
      "Weak shear: pulse storms and multicell clusters that rain themselves out. Brief downbursts and small hail.",
  },
  looped: {
    title: "Looped hodograph",
    shape: "Looped",
    favors:
      "The wind turns all the way around with height. Storms tend to be slow and erratic, with outflow undercutting them; brief spin-ups where a storm briefly organizes.",
  },
  linear: {
    title: "Straight, storms moving along it",
    shape: "Straight",
    favors:
      "Storms move along the shear, so they line up into bands and squall lines: damaging wind more than tornadoes.",
  },
  straight: {
    title: "Straight hodograph",
    shape: "Straight",
    favors:
      "Splitting supercells: right and left movers about equally strong. Large hail more than tornadoes.",
  },
  left: {
    title: "Curved counterclockwise",
    shape: "Curved",
    favors:
      "Left moving supercells are favored (rarer, often big hail makers). Right movers struggle.",
  },
  curved: {
    title: "Curved clockwise",
    shape: "Curved",
    favors:
      "Right moving supercells are favored and last longer. Hail and wind; tornadoes if the low level turning tightens.",
  },
  tornado: {
    title: "Curved low down",
    shape: "Curved",
    favors:
      "Strong clockwise turning in the lowest kilometers with plenty of low level spin: right moving supercells with a real tornado threat.",
  },
};

export type HodoShape = {
  kind: HodoKind;
  /** Turning of the hodograph's path, degrees; positive is clockwise. */
  turn6: number;
  turn3: number;
  /** Largest bow away from the straight surface to 6 km line, as a share of that line. */
  bow: number;
  /** Surface to 6 km shear, knots. */
  shear6: number;
};

const segs = (p: HodoPoint[]) => {
  const out: [number, number][] = [];
  for (let i = 1; i < p.length; i++) {
    const du = p[i].u - p[i - 1].u;
    const dv = p[i].v - p[i - 1].v;
    // Tiny steps carry no direction worth reading.
    if (Math.hypot(du, dv) >= 0.5) out.push([du, dv]);
  }
  return out;
};
/** Total turning (degrees, clockwise positive) along the path's segments. */
function turning(p: HodoPoint[]) {
  const s = segs(p);
  let t = 0;
  for (let i = 1; i < s.length; i++) {
    const [a, b] = s[i - 1];
    const [c, d] = s[i];
    // u east and v north: a clockwise turn is a negative cross product.
    t -= (Math.atan2(a * d - b * c, a * c + b * d) * 180) / Math.PI;
  }
  return t;
}
/** Whether any two segments that don't touch cross: the path loops back over itself. */
function crosses(p: HodoPoint[]) {
  const side = (
    ax: number,
    ay: number,
    bx: number,
    by: number,
    cx: number,
    cy: number,
  ) => Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
  for (let i = 1; i < p.length; i++)
    for (let j = i + 2; j < p.length; j++) {
      const [a, b, c, d] = [p[i - 1], p[i], p[j - 1], p[j]];
      if (
        side(a.u, a.v, b.u, b.v, c.u, c.v) *
          side(a.u, a.v, b.u, b.v, d.u, d.v) <
          0 &&
        side(c.u, c.v, d.u, d.v, a.u, a.v) *
          side(c.u, c.v, d.u, d.v, b.u, b.v) <
          0
      )
        return true;
    }
  return false;
}

/**
 * The shape of the surface to 6 km hodograph. `srh1` (0 to 1 km storm relative helicity, m²/s²)
 * and `mean` (the 0 to 6 km mean wind, knots) refine what it favors when known.
 */
export function hodoShape(
  pts: HodoPoint[],
  opt: { srh1?: number | null; mean?: { u: number; v: number } | null } = {},
): HodoShape | null {
  const raw = pts.filter((x) => x.z <= 6000).sort((a, b) => a.z - b.z);
  // A balloon's wind wobbles from one reading to the next; dense profiles are averaged to one
  // point every 500 m so small zigzags don't read as turning or loops.
  const p =
    raw.length > 14
      ? raw
          .filter((x) => x.z % 500 < 1 || x === raw[0])
          .map((x) => {
            const near = raw.filter((y) => Math.abs(y.z - x.z) <= 250);
            return {
              z: x.z,
              u: near.reduce((a, y) => a + y.u, 0) / near.length,
              v: near.reduce((a, y) => a + y.v, 0) / near.length,
            };
          })
      : raw;
  if (p.length < 3) return null;
  const first = p[0];
  const last = p[p.length - 1];
  const cu = last.u - first.u;
  const cv = last.v - first.v;
  const shear6 = Math.hypot(cu, cv);
  let far = 0;
  for (const x of p)
    far = Math.max(
      far,
      Math.abs(((x.u - first.u) * cv - (x.v - first.v) * cu) / (shear6 || 1)),
    );
  const bow = shear6 > 1 ? far / shear6 : 1;
  const turn6 = turning(p);
  const turn3 = turning(p.filter((x) => x.z <= 3000));
  let kind: HodoKind;
  let len = 0;
  for (let i = 1; i < p.length; i++)
    len += Math.hypot(p[i].u - p[i - 1].u, p[i].v - p[i - 1].v);
  // Weak shear is a short path (a loop ends near where it starts, so the line alone can't tell).
  if (len < 25) kind = "short";
  else if (Math.abs(turn6) >= 300 || (Math.abs(turn6) >= 200 && crosses(p)))
    kind = "looped";
  else if (bow < 0.15 && Math.abs(turn6) < 50) {
    // Storms ride the mean wind: when it runs along the shear they follow each other into lines.
    const m = opt.mean;
    const along =
      m && Math.hypot(m.u, m.v) > 5
        ? Math.abs(m.u * cu + m.v * cv) / (Math.hypot(m.u, m.v) * shear6)
        : 0;
    kind = along > 0.94 ? "linear" : "straight";
  } else if (turn6 < 0) kind = "left";
  else kind = turn3 >= 60 && (opt.srh1 ?? 0) >= 150 ? "tornado" : "curved";
  return { kind, turn6, turn3, bow, shear6 };
}
