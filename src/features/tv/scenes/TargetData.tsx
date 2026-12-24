"use client";

import { DataFilm } from "@/features/targetfilm/DataFilm";
import { TargetFilm, type TargetMake } from "./video/TargetFilm";

/**
 * How Close Was It? The Numbers (ZW5): what the outlook measured at each target, every retarget
 * as a departure board with what changed and why, each storm report flying from its hour to where
 * it fell, what staying put would have seen, and the grade taken apart.
 */
const inNumbers: TargetMake = (o) => new DataFilm(o);

export default function TargetData() {
  return <TargetFilm kind="data" make={inNumbers} />;
}
