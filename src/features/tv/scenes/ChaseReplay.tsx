"use client";

import { FilmEngine } from "@/features/chasefilm/engine";
import { ChaseFilm } from "./video/ChaseFilm";

/**
 * Storm Chase Replay (W15): the radar's own scans (reflectivity and storm-relative velocity) are
 * read from NOAA's archive before it plays and move with the clock, the camera leads the car,
 * and the tornadoes stand up where they were.
 */
const road = (o: ConstructorParameters<typeof FilmEngine>[0]) =>
  new FilmEngine(o);

export default function ChaseReplay() {
  return <ChaseFilm make={road} />;
}
