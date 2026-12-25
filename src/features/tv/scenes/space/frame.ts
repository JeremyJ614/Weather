/** Degrees to a flat world in kilometers around one point: x runs east, z runs south. */
const EARTH = 40_075.016686;
const mercX = (lon: number) => lon / 360 + 0.5;
const mercY = (lat: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};
export function framing(lon: number, lat: number) {
  const k = EARTH * Math.cos((lat * Math.PI) / 180);
  const mx = mercX(lon);
  const my = mercY(lat);
  return {
    /** The whole world's width at this latitude, km. */
    k,
    mx,
    my,
    to: (o: number, a: number): [number, number] => [
      (mercX(o) - mx) * k,
      (mercY(a) - my) * k,
    ],
  };
}
