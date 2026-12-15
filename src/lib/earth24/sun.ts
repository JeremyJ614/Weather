/**
 * Earth in 24 Hours (W4-12): where the sun is overhead, the sun's height anywhere, and the
 * day/night line, from the standard low-precision solar formulas (good to a fraction of a degree).
 */
const RAD = Math.PI / 180;

/** The point on Earth with the sun straight overhead: [lat, lon] in degrees. */
export function subsolar(t: number): [number, number] {
  const d = t / 864e5 - 10957.5; // days since J2000.0
  const g = (357.529 + 0.98560028 * d) * RAD;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / RAD;
  const gmst = 280.46061837 + 360.98564736629 * d;
  const lon = ((((ra - gmst) % 360) + 540) % 360) - 180;
  return [dec / RAD, lon];
}

/** The sun's height above the horizon (degrees) at a place, given the subsolar point. */
export function sunHeight(lat: number, lon: number, sun: [number, number]) {
  const a = lat * RAD;
  const b = sun[0] * RAD;
  return (
    Math.asin(
      Math.sin(a) * Math.sin(b) +
        Math.cos(a) * Math.cos(b) * Math.cos((lon - sun[1]) * RAD),
    ) / RAD
  );
}

/** The day/night line as [lon, lat] points from -180 to 180. */
export function terminator(
  sun: [number, number],
  step = 2,
): [number, number][] {
  const dec = Math.abs(sun[0]) < 0.01 ? 0.01 : sun[0];
  const out: [number, number][] = [];
  for (let lon = -180; lon <= 180; lon += step) {
    const lat =
      Math.atan(-Math.cos((lon - sun[1]) * RAD) / Math.tan(dec * RAD)) / RAD;
    out.push([lon, lat]);
  }
  return out;
}
