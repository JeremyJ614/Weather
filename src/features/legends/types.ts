/** One card of the Storm Legends deck (made by scripts/build-legends.mjs from public/archive). */
export type Legend = {
  id: string;
  name: string;
  region: string;
  scale: "F" | "EF";
  /** The day's strongest rating, stored on the EF scale. */
  ef: string;
  count: number;
  lost: number;
  /** The tornado the event is named after. `yd` is 0 where the old record's width can't be right. */
  path: { name: string; ef: string; mi: number; yd: number; built: boolean };
  /** Every track of the event as longitude, latitude pairs; the named one first. */
  tracks: number[][];
  text: string;
  facts: [string, string][];
};
