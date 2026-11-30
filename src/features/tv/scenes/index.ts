import type { SceneDef } from "../core";

/**
 * Every Weather Center TV screen. The owner turns each on or off, orders them and sets how long
 * they stay up in Admin → Weather Center TV; new screens join the rotation on by default.
 */
const spc = (
  day: 1 | 2,
  hazard: "cat" | "torn" | "hail" | "wind",
  intensity: boolean,
): SceneDef => {
  const when = day === 1 ? "Today" : "Tomorrow";
  const name =
    hazard === "cat"
      ? "Severe Risk"
      : `${hazard === "torn" ? "Tornado" : hazard === "hail" ? "Hail" : "Wind"} ${intensity ? "Intensity" : "Likelihood"}`;
  return {
    id: `spc-d${day}-${hazard}${intensity ? "-i" : ""}`,
    group: "SPC & Probability",
    name: `Day ${day} ${hazard === "cat" ? "Overview" : name}`,
    kick: "Storm Prediction Center",
    title: `${when}'s ${name}`,
    sub: `SPC Day ${day} ${hazard === "cat" ? "categorical outlook" : intensity ? "conditional intensity" : "probabilistic outlook"}`,
    secs: 12,
    map: "full",
    load: () => import("./Spc"),
  };
};

export const SCENES: SceneDef[] = [
  {
    id: "radar",
    group: "Radar",
    name: "National Radar",
    kick: "Live",
    title: "National Radar",
    sub: "NEXRAD base reflectivity, the last 50 minutes",
    secs: 14,
    map: "full",
    load: () => import("./Radar"),
  },
  spc(1, "cat", false),
  {
    id: "warnings",
    group: "Warnings",
    name: "Active Warnings",
    kick: "National Weather Service",
    title: "Active Warnings",
    sub: "Every land warning in effect right now",
    secs: 14,
    map: "full",
    load: () => import("./Warnings"),
  },
  {
    id: "score",
    group: "SSWXCon",
    name: "SSWXCon Score",
    kick: "StormSync",
    title: "SSWXCon Score",
    sub: "The country's weather threat, right now",
    secs: 14,
    map: "none",
    load: () => import("./Score"),
  },
  spc(1, "torn", false),
  spc(1, "torn", true),
  spc(1, "hail", false),
  spc(1, "hail", true),
  spc(1, "wind", false),
  spc(1, "wind", true),
  spc(2, "cat", false),
  spc(2, "torn", false),
  spc(2, "torn", true),
  spc(2, "hail", false),
  spc(2, "hail", true),
  spc(2, "wind", false),
  spc(2, "wind", true),
  ...([1, 2] as const).map((day): SceneDef => ({
    id: `prob-d${day}`,
    group: "SPC & Probability",
    name: `Day ${day} Probability`,
    kick: "Severe Probability",
    title: `${day === 1 ? "Today" : "Tomorrow"}: How Likely Is Severe Weather?`,
    sub: `Day ${day} severe chances, from the SPC outlook`,
    secs: 12,
    map: "full",
    load: () => import("./Spc"),
  })),
];

/** Options a scene reads (set per scene id; the admin can override them). */
export function sceneOpt(
  id: string,
): Record<string, string | number | boolean> {
  const m = /^spc-d([12])-(cat|torn|hail|wind)(-i)?$/.exec(id);
  if (m) return { day: Number(m[1]), hazard: m[2], intensity: !!m[3] };
  const p = /^prob-d([12])$/.exec(id);
  if (p) return { day: Number(p[1]), prob: true };
  return {};
}

export const SCENE_BY_ID = new Map(SCENES.map((x) => [x.id, x]));
