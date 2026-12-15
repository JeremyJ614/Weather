/** Pure grading for the Winter Center's "How we did" (W5-6). */
import { inside, type Geometry } from "@/lib/nws/area";

export type ZoneFeature = { dn: number; g: Geometry };
export type Obs = [lon: number, lat: number, inches: number, place: string];
export type Grade = {
  letter: string;
  /** Share of 4"+ reports inside the 4" odds, 0 to 100. */
  caught4: number;
  /** Share of 8"+ reports inside the 8" odds, or null with too few. */
  caught8: number | null;
  reports: number;
  heavy: number;
  top: Obs | null;
  line: string;
};
const inZones = (z: ZoneFeature[], o: Obs) =>
  z.some((f) => inside(f.g, o[0], o[1]));

/** Grade one day's odds against what fell. Pure, so it is tested directly. */
export function gradeDay(
  fc4: ZoneFeature[],
  fc8: ZoneFeature[],
  obs: Obs[],
): Grade | null {
  const four = obs.filter((o) => o[2] >= 4);
  const eight = obs.filter((o) => o[2] >= 8);
  const top = obs.reduce<Obs | null>(
    (a, o) => (!a || o[2] > a[2] ? o : a),
    null,
  );
  if (four.length < 3) return null;
  const caught4 = Math.round(
    (100 * four.filter((o) => inZones(fc4, o)).length) / four.length,
  );
  const caught8 =
    eight.length >= 3
      ? Math.round(
          (100 * eight.filter((o) => inZones(fc8, o)).length) / eight.length,
        )
      : null;
  const score =
    caught8 == null ? caught4 : Math.round(caught4 * 0.7 + caught8 * 0.3);
  const letter =
    score >= 85
      ? "A"
      : score >= 70
        ? "B"
        : score >= 55
          ? "C"
          : score >= 40
            ? "D"
            : "F";
  const line =
    letter === "A" || letter === "B"
      ? `${caught4}% of the 4 inch reports fell inside the odds we showed.`
      : `Only ${caught4}% of the 4 inch reports fell inside the odds. The snow landed outside the forecast area.`;
  return {
    letter,
    caught4,
    caught8,
    reports: obs.length,
    heavy: four.length,
    top,
    line,
  };
}
