import type { Analysis } from "./thermo";
import { hodoShape, type HodoShape } from "./hodoShape";

/**
 * What storms this sounding's hodograph and fuel point to (fix list 10): far finer than the shape
 * alone. It reads the hodograph's shape, length and low level curl (the first 500 m, the
 * critical angle between that shear and the inflow), how the shear sits against the mean wind,
 * the fuel and where it sits (surface or elevated, capped, how high the cloud base), moisture,
 * lapse rates and the upper storm relative wind that decides precipitation. Every type names
 * the reasons it was picked. Pure, so it is tested and shared.
 */
export type StormType = {
  id: string;
  title: string;
  /** What to expect, in plain words. */
  favors: string;
  /** The family the type sits in, for the badge. */
  family:
    | "none"
    | "pulse"
    | "multicell"
    | "line"
    | "supercell"
    | "tornado"
    | "hail"
    | "rain";
  why: string[];
};

type W = { z: number; u: number; v: number };
const at = (w: W[], z: number): { u: number; v: number } | null => {
  if (!w.length) return null;
  const s = [...w].sort((a, b) => a.z - b.z);
  if (z <= s[0].z) return s[0];
  for (let i = 1; i < s.length; i++)
    if (s[i].z >= z) {
      const k = (z - s[i - 1].z) / (s[i].z - s[i - 1].z || 1);
      return {
        u: s[i - 1].u + (s[i].u - s[i - 1].u) * k,
        v: s[i - 1].v + (s[i].v - s[i - 1].v) * k,
      };
    }
  return null;
};
const len = (x: { u: number; v: number }) => Math.hypot(x.u, x.v);
const sub = (a: { u: number; v: number }, b: { u: number; v: number }) => ({
  u: a.u - b.u,
  v: a.v - b.v,
});

/** The extra low level reads the classifier uses (knots, degrees). */
export function lowLevel(a: Analysis) {
  const w = a.wind as W[];
  const s0 = at(w, 0);
  const s5 = at(w, 500);
  const s9 = at(w, 9000);
  const shear05 = s0 && s5 ? len(sub(s5, s0)) : null;
  let critical: number | null = null;
  if (s0 && s5 && a.rm) {
    const sh = sub(s5, s0);
    const inflow = sub(s0, a.rm);
    const n = len(sh) * len(inflow);
    if (n > 1)
      critical =
        (Math.acos(
          Math.max(-1, Math.min(1, (sh.u * inflow.u + sh.v * inflow.v) / n)),
        ) *
          180) /
        Math.PI;
  }
  const upperSr = s9 && a.rm ? len(sub(s9, a.rm)) : null;
  const meanSpd = a.mean ? len(a.mean) : null;
  return { shear05, critical, upperSr, meanSpd };
}

export function stormType(a: Analysis, h?: HodoShape | null): StormType {
  const shape = h ?? hodoShape(a.wind, { srh1: a.srh1, mean: a.mean });
  const { shear05, critical, upperSr, meanSpd } = lowLevel(a);
  const sh6 = a.shear6 ?? 0;
  const sh3 = a.shear3 ?? 0;
  const srh1 = a.srh1 ?? 0;
  const srh3 = a.srh3 ?? 0;
  const stp = a.stp ?? 0;
  const ml = a.ml.cape;
  const mu = a.mu.cape;
  const lcl = a.ml.lclM ?? 1500;
  const pw = a.pwatIn;
  const lr03 = a.lapse03 ?? 6;
  const lr75 = a.lapse75 ?? 6.5;
  const elevated = a.mu.fromM >= 600 || (a.sb.cin <= -100 && mu > 300);
  const kind = shape?.kind ?? "short";
  const why: string[] = [];
  const kt = (n: number) => `${Math.round(n)} kt`;
  const T = (
    id: string,
    family: StormType["family"],
    title: string,
    favors: string,
  ): StormType => ({ id, family, title, favors, why });

  // No fuel, or a lid nothing gets through.
  if (mu < 100) {
    why.push(`Only ${mu} J/kg of fuel`);
    return T(
      "none",
      "none",
      "No storms: not enough fuel",
      "The air is too stable for thunderstorms. The hodograph only describes the wind.",
    );
  }
  if (a.ml.cin <= -200 && !elevated) {
    why.push(`Cap of ${a.ml.cin} J/kg`);
    return T(
      "capped",
      "none",
      "Capped: storms only if the lid breaks",
      "A strong warm layer aloft holds storms down. If a front or outflow forces a storm through, the shear below decides what it becomes.",
    );
  }
  // Elevated storms rooted above a cool layer: hail, rarely tornadoes.
  if (elevated) {
    why.push(`Fuel starts ${a.mu.fromM} m up`);
    if (sh6 >= 35) {
      why.push(`${kt(sh6)} of deep shear`);
      return T(
        "elevated-supercell",
        "hail",
        "Elevated supercells: hail makers",
        "Rotating storms riding above a cool layer at the ground: large hail is the main threat, damaging wind and tornadoes much less likely.",
      );
    }
    return T(
      "elevated",
      "hail",
      "Elevated storms with small hail",
      "Storms rooted above the surface layer: small hail and lightning, little wind at the ground.",
    );
  }
  // Weak shear: the fuel and the moisture decide.
  if (sh6 < 20) {
    why.push(`Weak shear (${kt(sh6)})`);
    if (lr03 >= 8.5 && a.ml.cape3 >= 100 && srh1 < 100) {
      why.push("Steep low level lapse rates");
      return T(
        "landspout",
        "tornado",
        "Landspouts along boundaries",
        "Storms that grow fast over a boundary can stretch its spin into brief, weak landspout tornadoes. No supercells.",
      );
    }
    if (lcl >= 1800 && lr03 >= 8) {
      why.push(`High cloud bases (${Math.round(lcl)} m)`);
      return T(
        "dry-microburst",
        "pulse",
        "High based storms: dry microbursts",
        "Little rain reaches the ground, but evaporating rain drives sudden, strong downbursts and dust.",
      );
    }
    if (pw >= 1.6) {
      why.push(`${pw} in of water in the air`);
      return T(
        "heavy-rain-cells",
        "rain",
        "Slow heavy rain cells",
        "Storms barely move and wring out a deep, moist atmosphere: flash flooding where they sit, weak wind.",
      );
    }
    if (ml >= 2500 && lr75 >= 7) {
      why.push(`Big fuel (${ml} J/kg)`);
      return T(
        "pulse-severe",
        "pulse",
        "Strong pulse storms",
        "Tall storms that grow and collapse in under an hour: brief hail and wet downbursts when they fall apart.",
      );
    }
    return T(
      "pulse",
      "pulse",
      "Pulse storms",
      "Short lived storms that rain themselves out: lightning, brief downpours and gusty outflow.",
    );
  }
  // Loops: slow, erratic, interacting storms.
  if (kind === "looped") {
    why.push("The wind turns all the way around with height");
    if (pw >= 1.6) {
      why.push(`${pw} in of water in the air`);
      return T(
        "loop-rain",
        "rain",
        "Erratic storms with flooding rain",
        "Storms wander and redevelop over the same ground: flash flooding more than severe wind.",
      );
    }
    return T(
      "loop",
      "multicell",
      "Slow, erratic storms",
      "Outflow keeps undercutting storms, so they wander and pulse: brief hail, wind and short spin ups where one organizes.",
    );
  }
  // Moderate shear: multicells, or lines when the shear runs along the mean wind.
  const w0 = at(a.wind as W[], 0);
  const w6 = at(a.wind as W[], 6000);
  const along =
    a.mean && meanSpd && meanSpd > 5 && w0 && w6
      ? Math.abs(
          (a.mean.u * (w6.u - w0.u) + a.mean.v * (w6.v - w0.v)) /
            (meanSpd * Math.max(1, sh6)),
        )
      : 0;
  const lineish = kind === "linear" || (along > 0.9 && sh3 >= 25);
  if (lineish) {
    why.push("Shear runs along the storm motion");
    if (sh3 >= 30 && srh1 >= 150) {
      why.push(`${kt(sh3)} of 0 to 3 km shear, ${srh1} SRH`);
      return T(
        "qlcs-tor",
        "tornado",
        "Squall line with spin up tornadoes",
        "A fast line with kinks and bows where brief, rain wrapped QLCS tornadoes spin up along its leading edge, with damaging wind between them.",
      );
    }
    if (sh6 >= 35 && (meanSpd ?? 0) >= 30 && ml >= 2000) {
      why.push(`Fast mean wind (${kt(meanSpd ?? 0)}) and ${ml} J/kg`);
      return T(
        "derecho",
        "line",
        "Derecho or long lived bow echo",
        "A fast, long lived bowing line that can carry hurricane force gusts hundreds of miles.",
      );
    }
    if (sh3 >= 20) {
      why.push(`${kt(sh3)} of 0 to 3 km shear`);
      return T(
        "bow",
        "line",
        "Bowing squall line",
        "Storms merge into a line that bulges forward: widespread damaging wind, brief hail.",
      );
    }
    if (pw >= 1.7) {
      why.push(`${pw} in of water in the air`);
      return T(
        "training",
        "rain",
        "Training lines: flash flooding",
        "Storms form and move along the same path, one after another, piling up rain.",
      );
    }
    return T(
      "line",
      "line",
      "Lines and bands of storms",
      "Storms fill in along boundaries and move as lines: gusty wind and heavy rain.",
    );
  }
  // High shear, little fuel (the cool season and night setups).
  if (ml < 500 && sh6 >= 45 && srh1 >= 150) {
    why.push(`${kt(sh6)} of shear with only ${ml} J/kg`);
    return T(
      "hslc",
      "tornado",
      "High shear, low fuel: fast spin ups",
      "Shallow, fast moving storms and lines in strong wind: brief tornadoes and damaging wind that come with little warning, often at night or in the cool season.",
    );
  }
  // Tropical style mini supercells: low tops, low bases, lots of low level spin.
  if (ml < 1200 && lcl < 800 && srh1 >= 150 && pw >= 1.8 && sh6 < 45) {
    why.push(`Low cloud bases, ${srh1} SRH, ${pw} in of water`);
    return T(
      "mini",
      "tornado",
      "Mini supercells",
      "Small, low topped rotating storms in a very moist air mass (like a landfalling tropical system): brief tornadoes that are hard to see.",
    );
  }
  if (sh6 < 35) {
    why.push(`Moderate shear (${kt(sh6)})`);
    if (ml >= 2000 && lr75 >= 7) {
      why.push(`${ml} J/kg and steep lapse rates`);
      return T(
        "multicell-severe",
        "multicell",
        "Organized multicells with hail",
        "Clusters that keep making new storms on their leading flank: large hail and damaging wind, sometimes a brief supercell.",
      );
    }
    if (kind === "curved" || kind === "tornado") {
      why.push("A curved hodograph");
      return T(
        "marginal-supercell",
        "supercell",
        "Marginal supercells",
        "Enough shear for brief rotating storms where they anchor on a boundary: hail and wind, a short tornado near the boundary.",
      );
    }
    return T(
      "multicell",
      "multicell",
      "Multicell clusters",
      "Storms grow in clusters, new cells forming as old ones rain out: hail and gusty wind.",
    );
  }

  // Supercell shear from here on.
  why.push(`${kt(sh6)} of deep shear`);
  const lowCurl = (shear05 ?? 0) >= 15 && critical != null && critical >= 65;
  const tornadic = srh1 >= 100 && lcl < 1300 && stp >= 1 && kind !== "straight";
  if (tornadic) {
    why.push(`${srh1} m²/s² of 0 to 1 km SRH`);
    why.push(`Cloud bases near ${Math.round(lcl)} m`);
    if (lowCurl)
      why.push(
        `Streamwise inflow (critical angle ${Math.round(critical!)}°, ${kt(shear05!)} in the lowest 500 m)`,
      );
    if (stp >= 8 && srh1 >= 300 && lcl < 1000 && ml >= 1500) {
      why.push(`Significant tornado parameter ${stp.toFixed(1)}`);
      return T(
        "violent",
        "tornado",
        "Violent, long track tornado setup",
        "Discrete supercells in this air can produce long tracked, violent tornadoes. Among the most dangerous soundings there are.",
      );
    }
    if (stp >= 4 || (stp >= 2.5 && lowCurl)) {
      why.push(`Significant tornado parameter ${stp.toFixed(1)}`);
      return T(
        "strong-tor",
        "tornado",
        "Supercells with strong tornadoes",
        "Right moving supercells with tight low level rotation: strong (EF2 or more) tornadoes possible, plus large hail.",
      );
    }
    if (pw >= 1.7 && (upperSr ?? 99) < 40) {
      why.push("Weak storm relative wind aloft, a moist air mass");
      return T(
        "hp-tor",
        "tornado",
        "Rain wrapped tornadic supercells",
        "High precipitation supercells whose tornadoes hide in heavy rain: dangerous because they are hard to see.",
      );
    }
    return T(
      "tornadic",
      "tornado",
      "Tornadic supercells",
      "Right moving supercells with enough low level spin and low cloud bases for tornadoes, plus hail and wind.",
    );
  }
  if (kind === "left") {
    why.push("The hodograph curves counterclockwise");
    return T(
      "left",
      "hail",
      "Left moving supercells",
      "Storms that turn left of the wind thrive here: rare, long lived hail makers. Tornadoes unlikely.",
    );
  }
  if (kind === "straight") {
    why.push("A long, straight hodograph");
    if (mu >= 2000 && lr75 >= 7.5) {
      why.push(`${mu} J/kg and steep lapse rates aloft`);
      return T(
        "split-giant",
        "hail",
        "Splitting supercells with giant hail",
        "Storms split into right and left movers of equal strength, both able to drop hail bigger than baseballs.",
      );
    }
    return T(
      "split",
      "supercell",
      "Splitting supercells",
      "Each storm splits into a right and a left mover: large hail more than tornadoes.",
    );
  }
  if (lcl >= 1600 && pw < 1.0) {
    why.push(`High bases (${Math.round(lcl)} m) and dry air`);
    return T(
      "lp",
      "supercell",
      "Low precipitation supercells",
      "Striking, sculpted storms with little rain: large hail falls from a nearly dry updraft, and tornadoes are rare.",
    );
  }
  if (pw >= 1.6 && (upperSr ?? 99) < 40) {
    why.push("Weak storm relative wind aloft, a moist air mass");
    return T(
      "hp",
      "supercell",
      "High precipitation supercells",
      "Heavy rain wraps around the rotation: flash flooding, damaging wind and hail, with any tornado hidden in the rain.",
    );
  }
  if (mu >= 2000 && lr75 >= 7) {
    why.push(`${mu} J/kg and steep lapse rates aloft`);
    return T(
      "classic-hail",
      "hail",
      "Classic supercells with large hail",
      "Right moving supercells with strong updrafts: very large hail first, then damaging wind. Tornadoes need more low level spin.",
    );
  }
  if (srh3 >= 250) {
    why.push(`${srh3} m²/s² of 0 to 3 km SRH`);
    return T(
      "classic-rotating",
      "supercell",
      "Classic supercells, strongly rotating",
      "Long lived right moving supercells with deep rotation: hail and wind, and a tornado if the low levels tighten later.",
    );
  }
  return T(
    "classic",
    "supercell",
    "Classic right moving supercells",
    "Rotating storms that turn right of the wind and last for hours: hail and wind, a tornado chance where boundaries add spin.",
  );
}
