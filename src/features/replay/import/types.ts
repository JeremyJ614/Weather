/** A single GPS fix: epoch seconds, latitude, longitude. */
export type Fix = [number, number, number];

export interface ParsedTrack {
  fixes: Fix[];
  /** The date the chaser filed it under, when they picked one (YYYY-MM-DD). */
  day?: string;
  /** The first sight of a tornado, when one was marked on the route. */
  intercept?: import("./intercept").Intercept;
  /** The stops it was drawn from, when it was drawn by hand. */
  drawn?: import("./route").DrawnRoute;
  /** What the file called this, where it said. */
  name?: string;
  /** Which parser handled it, for the error message when something looks wrong. */
  format: string;
  /** Anything the parser wants the user to know — dropped points, guessed columns. */
  notes: string[];
}

export interface ColumnMap {
  time: string;
  lat: string;
  lon: string;
}

export class ImportError extends Error {
  constructor(
    message: string,
    readonly hint?: string,
  ) {
    super(message);
    this.name = "ImportError";
  }
}
