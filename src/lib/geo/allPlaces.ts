import { PLACES } from "./places.data";
import { parsePlaces } from "./search";

let rows: ReturnType<typeof parsePlaces> | null = null;

/**
 * Every US place, read once per server instance and shared by every feed that names a spot
 * (each used to parse its own copy of the 1 MB list). Server code only.
 */
export const allPlaces = () => (rows ??= parsePlaces(PLACES));
