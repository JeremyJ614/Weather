import type { Analysis } from "./thermo";

/** A plain-language read of a sounding, two or three sentences. */
export function explain(a: Analysis): string {
  const out: string[] = [];
  const cape = a.ml.cape;
  const inst =
    cape < 100
      ? "Little instability"
      : cape < 1000
        ? "Modest instability"
        : cape < 2500
          ? "Strong instability"
          : "Extreme instability";
  const cap =
    cape >= 100 && a.ml.cin <= -100
      ? ", held under a strong cap"
      : cape >= 100 && a.ml.cin <= -25
        ? ", under a cap that has to break first"
        : "";
  out.push(`${inst} (mixed-layer CAPE ${cape} J/kg)${cap}.`);
  const s6 = a.shear6;
  if (s6 != null)
    out.push(
      s6 >= 35
        ? `Strong deep-layer shear (${s6} kt) supports supercells${cape < 100 ? " if storms can form" : ""}.`
        : s6 >= 20
          ? `Moderate shear (${s6} kt) organizes storms into lines and clusters.`
          : `Weak shear (${s6} kt): storms that form pulse up and rain out.`,
    );
  if ((a.stp ?? 0) >= 1)
    out.push(
      `Low-level spin (0–1 km SRH ${a.srh1}) with low cloud bases favors tornadoes (STP ${a.stp}).`,
    );
  else if ((a.srh1 ?? 0) >= 150 && cape >= 250)
    out.push(`Strong low-level spin (0–1 km SRH ${a.srh1} m²/s²).`);
  if (a.pwatIn >= 1.75)
    out.push(
      `Very moist column (${a.pwatIn} in of precipitable water): heavy rain where storms train.`,
    );
  return out.join(" ");
}

export type Hazard =
  "storms" | "tornado" | "hail" | "wind" | "flood" | "winter" | "fog";
export type Risk = 0 | 1 | 2 | 3;
export type Expect = {
  /** One sentence: the weather this profile points to. */
  headline: string;
  items: { hazard: Hazard; risk: Risk; label: string; text: string }[];
  /** Where storms would head, when there would be storms. */
  motion: string | null;
};

const COMPASS = [
  "north",
  "northeast",
  "east",
  "southeast",
  "south",
  "southwest",
  "west",
  "northwest",
];
/** "toward the northeast at 35 mph" from a motion vector in knots. */
export function heading(m: { u: number; v: number } | null) {
  if (!m) return null;
  const kt = Math.hypot(m.u, m.v);
  if (kt < 3) return "nearly stationary";
  const deg = ((Math.atan2(m.u, m.v) * 180) / Math.PI + 360) % 360;
  return `toward the ${COMPASS[Math.round(deg / 45) % 8]} at ${Math.round(kt * 1.15)} mph`;
}

/**
 * What weather to expect from a sounding (Fix list #44 B2): not the numbers again but what
 * they mean on the ground: will storms form, what kind, which hazards and how bad, flooding,
 * winter precipitation type and fog. Rules of thumb used by SPC and storm chasers; the
 * thresholds are listed beside each check.
 */
export function whatToExpect(a: Analysis): Expect {
  const L = a.levels;
  const sfc = L[0];
  const t0 = sfc[2];
  const td0 = sfc[3] ?? t0 - 20;
  const ml = a.ml.cape;
  const mu = a.mu.cape;
  const cin = a.ml.cin;
  const s6 = a.shear6 ?? 0;
  const srh1 = a.srh1 ?? 0;
  const lcl = a.ml.lclM;
  const lapse = a.lapse75 ?? 6;
  const items: Expect["items"] = [];
  const storms = mu >= 100;
  const elevated = storms && ml < 100;
  const capped = cin <= -100;

  // Thunderstorms and how they'd organize.
  if (storms) {
    const mode =
      s6 >= 40
        ? "discrete supercells (long-lived rotating storms)"
        : s6 >= 30
          ? "supercells mixed with clusters"
          : s6 >= 20
            ? "lines and clusters of storms (multicells)"
            : "short-lived pulse storms that rain themselves out";
    const start = elevated
      ? "Storms would be rooted above the ground (elevated): "
      : capped
        ? `A strong cap (CIN ${cin}) holds storms down; a front, dryline or outflow has to force them. If one breaks it, expect `
        : cin <= -25
          ? "Storms need daytime heating or a boundary to start, then "
          : "Little stands in the way of storms: ";
    items.push({
      hazard: "storms",
      risk: ml >= 2500 && s6 >= 35 ? 3 : ml >= 1000 && s6 >= 25 ? 2 : 1,
      label: "Storms",
      text: `${start}${mode}. ${ml >= 2500 ? "Updrafts would be explosive" : ml >= 1000 ? "Updrafts would be strong" : "Updrafts would be modest"} (CAPE ${Math.max(ml, mu)} J/kg).`,
    });
  }

  // Tornadoes: STP, low-level spin, cloud base height.
  if (storms && !elevated) {
    const stp = a.stp ?? 0;
    const risk: Risk =
      stp >= 3
        ? 3
        : stp >= 1 || (srh1 >= 150 && lcl < 1200 && s6 >= 35)
          ? 2
          : srh1 >= 100 && s6 >= 30
            ? 1
            : 0;
    if (risk)
      items.push({
        hazard: "tornado",
        risk,
        label: "Tornadoes",
        text:
          risk === 3
            ? `A significant tornado setup: strong low-level spin (0–1 km SRH ${srh1}) with low cloud bases (${lcl} m). Any supercell that roots at the surface could produce a strong tornado.`
            : risk === 2
              ? `Tornadoes possible with supercells: 0–1 km SRH ${srh1} m²/s² and cloud bases near ${lcl} m${lcl > 1500 ? " (high bases cut the odds)" : ""}.`
              : `A brief tornado can't be ruled out, but the low-level spin (SRH ${srh1}) is marginal${lcl > 1500 ? " and cloud bases are high" : ""}.`,
      });
  }

  // Hail: buoyancy where hail grows, steep mid-level lapse rates, shear, freezing level.
  if (storms) {
    const frz = a.frzFt ?? 10000;
    const size =
      mu >= 2000 && lapse >= 7.5 && s6 >= 35
        ? "very large hail, 2 inches or more"
        : mu >= 1500 && s6 >= 30
          ? "large hail, 1 to 2 inches"
          : mu >= 800 && s6 >= 25
            ? "hail near 1 inch"
            : "small hail";
    const risk: Risk = size.startsWith("very")
      ? 3
      : size.startsWith("large")
        ? 2
        : size.startsWith("hail")
          ? 1
          : 0;
    if (risk || mu >= 500)
      items.push({
        hazard: "hail",
        risk,
        label: "Hail",
        text: `${size[0].toUpperCase()}${size.slice(1)} is the ceiling here (MUCAPE ${mu}, 700–500 mb lapse rate ${lapse} °C/km).${frz >= 13000 ? ` A high freezing level (${frz.toLocaleString("en-US")} ft) melts smaller stones on the way down.` : ""}`,
      });
  }

  // Damaging wind: dry, steep low levels mix wind down; fast storms and lines push it out.
  if (storms && !elevated) {
    const lapse03 = a.lapse03 ?? 6;
    const meanKt = a.mean ? Math.hypot(a.mean.u, a.mean.v) : 0;
    const dry = t0 - td0 >= 12;
    const risk: Risk =
      (lapse03 >= 8.5 && dry && ml >= 500) || (meanKt >= 40 && ml >= 500)
        ? 2
        : lapse03 >= 8 || (s6 >= 20 && s6 < 35 && ml >= 1000)
          ? 1
          : 0;
    if (risk)
      items.push({
        hazard: "wind",
        risk,
        label: "Damaging wind",
        text:
          lapse03 >= 8
            ? `Steep low-level lapse rates (${lapse03} °C/km)${dry ? " and dry air under the cloud base" : ""} favor downbursts: gusts of 60 mph or more where storms collapse.`
            : meanKt >= 40
              ? `Fast steering winds (${Math.round(meanKt * 1.15)} mph) would carry storms quickly and drag strong gusts down with them.`
              : "Storms organizing into lines would push out damaging gusts along their leading edge.",
      });
  }

  // Flooding: deep moisture and slow storms.
  const meanKt = a.mean ? Math.hypot(a.mean.u, a.mean.v) : 99;
  if (a.pwatIn >= 1.5 && (storms || a.pwatIn >= 2))
    items.push({
      hazard: "flood",
      risk:
        a.pwatIn >= 2 && meanKt < 20
          ? 3
          : a.pwatIn >= 1.75 || meanKt < 15
            ? 2
            : 1,
      label: "Flooding rain",
      text: `${a.pwatIn} in of precipitable water${a.pwatIn >= 2 ? " is tropical moisture" : " is a moist column"}: rates of 2 or more inches an hour are possible${meanKt < 15 ? ", and slow storm motion lets storms sit and train over the same places" : ""}.`,
    });

  // Winter: a warm layer aloft over sub-freezing ground means sleet or freezing rain.
  const above = L.slice(1).filter((l) => l[0] >= 500);
  const warmNose = above.find((l) => l[2] > 0.5);
  const moist = above.some(
    (l) => l[3] != null && l[2] - (l[3] as number) <= 2.5,
  );
  if (t0 <= 2 && moist) {
    const text =
      warmNose && t0 <= 0
        ? `A warm layer aloft (${Math.round(warmNose[2])} °C near ${Math.round(warmNose[0])} mb) over freezing ground: rain that refreezes into ${warmNose[2] > 3 ? "freezing rain and ice glaze" : "sleet and freezing rain"}.`
        : !warmNose && t0 <= 1
          ? "The whole column is below freezing and saturated aloft: snow is the precipitation type if anything falls."
          : warmNose
            ? "A warm layer aloft with ground near freezing: rain, sleet or a cold rain depending on the surface."
            : "Near-freezing surface under a cold column: wet snow mixing with rain.";
    items.push({
      hazard: "winter",
      risk: warmNose && t0 <= 0 ? 2 : 1,
      label: "Winter weather",
      text,
    });
  }

  // Fog and low clouds: saturated, light-wind ground layer.
  if (t0 - td0 <= 1.5 && (sfc[5] ?? 99) <= 8)
    items.push({
      hazard: "fog",
      risk: 1,
      label: "Fog or low clouds",
      text: `The ground layer is saturated (temperature ${Math.round(t0)} °C, dew point ${Math.round(td0)} °C) with light wind: fog or low clouds are likely.`,
    });

  const worst = [...items].sort((x, y) => y.risk - x.risk)[0];
  const headline = !items.length
    ? "Quiet weather: the air is stable or too dry for storms, and nothing in this profile points to hazards."
    : !storms && worst
      ? `${worst.label} is the story here; the air is too stable for thunderstorms.`
      : worst && worst.risk >= 3
        ? `A dangerous severe setup if storms form: ${
            items
              .filter((i) => i.risk >= 2 && i.hazard !== "storms")
              .map((i) => i.label.toLowerCase())
              .join(", ") || "intense storms"
          }.`
        : worst && worst.risk === 2
          ? `Severe storms are possible: ${
              items
                .filter((i) => i.risk >= 2 && i.hazard !== "storms")
                .map((i) => i.label.toLowerCase())
                .join(", ") || "strong, organized storms"
            } the main threats.`
          : elevated
            ? "Elevated thunderstorms possible, mostly lightning and small hail."
            : "Thunderstorms possible, mainly lightning, gusty wind and brief heavy rain.";
  return { headline, items, motion: storms ? heading(a.rm) : null };
}

/* ---------- The explainer video's tour (N2): one plain sentence per part, from the numbers. */

const ft = (m: number) => Math.round((m * 3.281) / 100) * 100;
const thousands = (n: number) => n.toLocaleString("en-US");

export type SkewStop = {
  key: "cape" | "cin" | "base" | "frz" | "pw";
  /** The chip on the chart. */
  chip: string;
  /** What it means today, in one sentence. */
  text: string;
};

/** The Skew-T tour: fuel, the cap, cloud base and the level of free convection, freezing, moisture. */
export function skewTour(a: Analysis): SkewStop[] {
  const p = a.ml;
  const cape = Math.round(p.cape);
  const cin = Math.round(p.cin);
  const out: SkewStop[] = [];
  out.push({
    key: "cape",
    chip: `CAPE ${thousands(cape)} J/kg`,
    text:
      cape < 100
        ? "Little instability: rising air barely outpaces its surroundings, so storms struggle to grow."
        : cape < 1000
          ? "Modest instability: storms can grow, but their updrafts stay moderate."
          : cape < 2500
            ? "Strong instability: rising air can surge upward fast enough for strong storms."
            : "Extreme instability: updrafts could be explosive.",
  });
  out.push({
    key: "cin",
    chip: `CIN ${cin} J/kg`,
    text:
      cin <= -100
        ? "A strong cap, a lid of warm air aloft, holds storms down unless a front, dryline or outflow forces air up."
        : cin <= -25
          ? "A weaker cap that daytime heating or a boundary can break."
          : "Almost no cap: nothing stops air from rising once it gets going.",
  });
  const lcl = ft(p.lclM);
  out.push({
    key: "base",
    chip:
      p.lfcM != null
        ? `LCL ${thousands(lcl)} ft · LFC ${thousands(ft(p.lfcM))} ft`
        : `LCL ${thousands(lcl)} ft`,
    text: `Clouds form about ${thousands(lcl)} ft up${p.lclM < 1000 ? ", low bases that help tornadoes" : p.lclM > 2000 ? ", high bases that make tornadoes less likely" : ""}. ${
      p.lfcM != null
        ? `From about ${thousands(ft(p.lfcM))} ft the air rises on its own.`
        : "The rising air never gets warmer than its surroundings, so it never takes off on its own."
    }`,
  });
  const frz = a.frzFt;
  out.push({
    key: "frz",
    chip:
      frz == null
        ? "Below freezing"
        : `Freezing ${thousands(Math.round(frz / 100) * 100)} ft`,
    text:
      frz == null || frz < 1500
        ? "Freezing air reaches nearly to the ground, so precipitation can fall as snow or ice."
        : cape >= 1000 && frz < 12000
          ? `Ice forms above about ${thousands(Math.round(frz / 100) * 100)} ft, low enough that hail can survive the fall.`
          : `Ice forms above about ${thousands(Math.round(frz / 100) * 100)} ft; small hail melts on the way down.`,
  });
  const pw = Math.round(a.pwatIn * 100) / 100;
  out.push({
    key: "pw",
    chip: `Precipitable water ${pw} in`,
    text:
      pw >= 1.75
        ? "A very moist column: heavy rain and flooding where storms repeat."
        : pw >= 1.25
          ? "A moist column: storms can drop heavy downpours."
          : pw >= 0.75
            ? "About average moisture for storms."
            : "Dry air: little rain even where storms form.",
  });
  return out;
}

export type HodoTour = { shear: string; spin: string; motion: string };

/** The hodograph tour: how much the wind changes with height, how it curls, where storms go. */
export function hodoTour(a: Analysis): HodoTour {
  const s6 = Math.round(a.shear6 ?? 0);
  const srh = Math.round(a.srh1 ?? 0);
  const go = heading(a.rm);
  return {
    shear: `The wind changes ${s6} kt from the ground to 6 km: ${
      s6 >= 40
        ? "plenty to keep storms rotating for hours"
        : s6 >= 30
          ? "enough for rotating storms"
          : s6 >= 20
            ? "enough to organize storms into lines and clusters"
            : "too little to organize storms"
    }.`,
    spin: `0 to 1 km helicity is ${srh} m²/s²: ${
      srh >= 150
        ? "strong spin near the ground, a tornado ingredient"
        : srh >= 100
          ? "some spin near the ground"
          : "little spin near the ground"
    }.`,
    motion: go
      ? `Storms would move ${go}.`
      : "Storm motion can't be worked out.",
  };
}

export type Mode = { name: string; why: string[] };

/** The storm mode the numbers point to (the same thresholds as `whatToExpect`) and why. */
export function stormMode(a: Analysis): Mode {
  const cape = Math.round(Math.max(a.ml.cape, a.mu.cape));
  const s6 = Math.round(a.shear6 ?? 0);
  const srh = Math.round(a.srh1 ?? 0);
  const cin = Math.round(a.ml.cin);
  if (a.mu.cape < 100)
    return {
      name: "Storms unlikely",
      why: [
        `CAPE only ${cape} J/kg: too little fuel`,
        `Shear ${s6} kt has nothing to organize`,
      ],
    };
  const name =
    s6 >= 40
      ? "Supercells"
      : s6 >= 30
        ? "Supercells and clusters"
        : s6 >= 20
          ? "Lines and clusters"
          : "Pulse storms";
  const why = [
    `Shear ${s6} kt ${s6 >= 30 ? "tilts updrafts so they can rotate" : s6 >= 20 ? "keeps new cells forming along outflow" : "is too weak, so storms rain into their own updraft"}`,
    `CAPE ${thousands(cape)} J/kg ${cape >= 2500 ? "for explosive updrafts" : cape >= 1000 ? "for strong updrafts" : "for modest updrafts"}`,
  ];
  if (s6 >= 30 && srh >= 100)
    why.push(`0 to 1 km helicity ${srh} for low level spin`);
  else if (cin <= -100)
    why.push(`A cap of ${cin} J/kg that has to break first`);
  return { name, why };
}
