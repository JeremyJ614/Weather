"use client";

import type { FilmEngine } from "@/features/chasefilm/engine";
import { StormEngine } from "@/features/chasefilm/StormEngine";
import { ChaseFilm } from "./video/ChaseFilm";

/**
 * Storm Chase Replay 3D (W16): the storms stand over the map as tall as the radar measured them,
 * in the light of that minute, and the camera comes down behind the car as they close in.
 */
const storm = (o: ConstructorParameters<typeof FilmEngine>[0]) =>
  new StormEngine(o);

export default function ChaseStorm() {
  return <ChaseFilm make={storm} open={5} />;
}
