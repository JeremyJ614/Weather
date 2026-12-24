import type { Moment } from "@/features/replay/radar/level2/format";
import type { Sweep } from "@/features/replay/radar/level2/sweep";
import { polarTo, spotAt } from "@/lib/radar/live2";
import type { SiteMap } from "@/lib/radar/site";
import type { Turn } from "./feed";

type At = { lat: number; lon: number };
const KM = 1.609344;
const RAD = Math.PI / 180;

/** The number a sweep measured in one of its cells; none where nothing came back. */
const cell = (s: Sweep, row: number, gate: number) => {
  if (gate < 0 || gate >= s.gates) return null;
  const c = s.data[((row + s.rows) % s.rows) * s.gates + gate];
  return c < 2 ? null : (c - s.offset) / s.scale;
};

/** What a turn measured at a spot, how far out that is, and which way. */
export function readTurn(
  turn: Turn,
  moment: Moment,
  radar: At,
  spot: At,
): { v: number | null; miles: number; az: number } {
  const { miles, az } = polarTo(radar, spot);
  const s = turn.sweeps[moment];
  if (!s) return { v: null, miles, az };
  const range = (miles * KM * 1000) / Math.cos(turn.angle * RAD);
  const v = cell(
    s,
    Math.floor((az / 360) * s.rows),
    Math.round((range - s.first) / s.spacing),
  );
  return { v, miles, az };
}

export type Peak = { v: number; lat: number; lon: number; miles: number };
/**
 * The strongest reading of a turn (`sign` -1 finds the lowest). One wild cell doesn't count: at
 * least five of the eight around it have to be nearly as strong. The ground close to the radar
 * and its far, wide cells are left out.
 */
export function peakOf(
  turn: Turn,
  m: SiteMap,
  radar: At,
  sign: 1 | -1 = 1,
): Peak | null {
  const s = turn.sweeps[m.moment];
  if (!s) return null;
  const near = m.moment === "VEL" ? 0.6 : 0.8;
  const from = Math.max(1, Math.round((9000 - s.first) / s.spacing));
  const to = Math.min(s.gates - 1, Math.round((190_000 - s.first) / s.spacing));
  let best = sign > 0 ? 0 : 256;
  let at: [number, number] | null = null;
  for (let r = 0; r < s.rows; r++)
    for (let g = from; g < to; g++) {
      const c = s.data[r * s.gates + g];
      if (c < 2 || (sign > 0 ? c <= best : c >= best)) continue;
      const v = (c - s.offset) / s.scale;
      if (v * sign <= 0) continue;
      let like = 0;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const w = i || j ? cell(s, r + i, g + j) : null;
          if (w !== null && w * sign >= v * sign * near) like++;
        }
      if (like < 5) continue;
      best = c;
      at = [r, g];
    }
  if (!at) return null;
  const miles =
    ((s.first + at[1] * s.spacing) * Math.cos(turn.angle * RAD)) / 1000 / KM;
  return {
    v: (best - s.offset) / s.scale,
    miles,
    ...spotAt(radar, miles, ((at[0] + 0.5) / s.rows) * 360),
  };
}
