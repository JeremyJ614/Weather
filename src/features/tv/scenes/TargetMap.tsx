"use client";

import { MapFilm } from "@/features/targetfilm/MapFilm";
import { TargetFilm, type TargetMake } from "./video/TargetFilm";

/**
 * How Close Was It? The Map (ZW5): the day's own radar under the outlook's targets, the camera
 * following every retarget from place to place, the storm reports landing as they came in, and
 * a tape measure from each target to the storm that came closest.
 */
const onMap: TargetMake = (o) => new MapFilm({ ...o, map: o.map! });

export default function TargetMap() {
  return <TargetFilm kind="map" make={onMap} />;
}
