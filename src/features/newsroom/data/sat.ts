import { gibsTiles } from "@/lib/sat/bands";

/** NASA's address for one square of the GOES-East picture made at `time`. */
export function pictureUrlFor(time: string) {
  const tpl = gibsTiles("GOES-East_ABI_GeoColor", 7, time);
  return (z: number, x: number, y: number) =>
    tpl
      .replace("{z}", String(z))
      .replace("{y}", String(y))
      .replace("{x}", String(x));
}
