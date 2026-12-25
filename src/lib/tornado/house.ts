/**
 * What each step of the EF scale does to a well-built one-family house. Winds are the scale's own;
 * the damage follows its table for one- and two-family homes (NWS/Texas Tech "FR12": shingles from
 * about 79 mph, windows and garage doors 96 to 97, large parts of the roof 122, most walls 152, all
 * walls 170, a clean slab 200).
 */
export type Step = {
  ef: number;
  from: number;
  to: number | null;
  title: string;
  line: string;
};
export const STEPS: Step[] = [
  {
    ef: 0,
    from: 65,
    to: 85,
    title: "SHINGLES GO",
    line: "Gutters and some shingles peel off. Branches snap.",
  },
  {
    ef: 1,
    from: 86,
    to: 110,
    title: "WINDOWS BREAK",
    line: "The garage door caves in, and wind gets inside.",
  },
  {
    ef: 2,
    from: 111,
    to: 135,
    title: "THE ROOF LIFTS",
    line: "Large parts of the roof tear away. Trees snap.",
  },
  {
    ef: 3,
    from: 136,
    to: 165,
    title: "WALLS FALL",
    line: "Most walls collapse. The small inside room still stands.",
  },
  {
    ef: 4,
    from: 166,
    to: 200,
    title: "EVERY WALL DOWN",
    line: "The whole house is leveled. Cars are thrown.",
  },
  {
    ef: 5,
    from: 201,
    to: null,
    title: "A CLEAN SLAB",
    line: "The house is swept off its foundation.",
  },
];
export const windsOf = (s: Step) =>
  s.to ? `${s.from} to ${s.to} mph` : "Over 200 mph";
/** The wind at a moment of the film: it climbs through each step's own range. */
export function windAt(k: number) {
  const i = Math.max(0, Math.min(STEPS.length - 1, Math.floor(k)));
  const s = STEPS[i];
  const f = Math.max(0, Math.min(1, k - i));
  return Math.round(s.from + ((s.to ?? 230) - s.from) * Math.min(1, f * 1.15));
}
