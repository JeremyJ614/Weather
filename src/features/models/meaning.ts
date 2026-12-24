import { echoSays, rainSays } from "@/lib/radar/noaa";

/**
 * What a model map's number means, in a few plain words, for the inspector lens (upgrade 7.4).
 * The first line that fits a map's name and unit speaks for it; where none does, the map's own
 * name stands in.
 */
type Step = [from: number, words: string];
const steps =
  (list: Step[], by = (v: number) => v) =>
  (v: number) => {
    const x = by(v);
    let out = list[0][1];
    for (const [from, words] of list) if (x >= from) out = words;
    return out;
  };

const chance = steps([
  [0, "Very unlikely"],
  [10, "A slight chance"],
  [30, "A fair chance"],
  [50, "More likely than not"],
  [70, "Likely"],
  [90, "Almost certain"],
]);
const FAMILIES: [
  name: RegExp,
  unit: RegExp,
  says: (v: number, label: string) => string,
][] = [
  [/reflectivity|radar|rain, snow or ice/i, /^dBZ/, echoSays],
  [
    /rain, snow or ice/i,
    /^in\/h/,
    steps([
      [0, "Very light"],
      [0.02, "Light"],
      [0.1, "Moderate"],
      [0.3, "Heavy"],
      [0.6, "Very heavy"],
    ]),
  ],
  [
    /members disagree/i,
    /./,
    steps([
      [0, "The model runs agree"],
      [20, "Some disagreement"],
      [50, "The model runs disagree: low confidence"],
    ]),
  ],
  [
    /cloud cover/i,
    /^%/,
    steps([
      [0, "Clear"],
      [10, "A few clouds"],
      [40, "Partly cloudy"],
      [70, "Mostly cloudy"],
      [90, "Overcast"],
    ]),
  ],
  [
    /humidity/i,
    /^%/,
    steps([
      [0, "Very dry air up there"],
      [30, "Dry air up there"],
      [55, "Some moisture up there"],
      [80, "Moist: clouds are likely"],
      [95, "Soaked: clouds and rain are likely"],
    ]),
  ],
  [
    /snow cover/i,
    /^%/,
    steps([
      [0, "Hardly any snow on the ground"],
      [25, "Patches of snow"],
      [60, "Mostly snow covered"],
      [90, "Snow covered"],
    ]),
  ],
  [
    /frozen/i,
    /^%/,
    steps([
      [0, "Falling as rain"],
      [15, "Mostly rain"],
      [50, "Mostly snow or ice"],
      [85, "Falling as snow or ice"],
    ]),
  ],
  [/./, /^%/, chance],
  [
    /downdraft cape/i,
    /./,
    steps([
      [0, "Little push for downbursts"],
      [600, "Gusty storms are possible"],
      [1000, "Strong downbursts are possible"],
      [1500, "Damaging downbursts are possible"],
    ]),
  ],
  [
    /cape/i,
    /^J/,
    steps([
      [0, "Hardly any fuel for storms"],
      [250, "A little fuel for storms"],
      [1000, "Enough fuel for strong storms"],
      [2500, "A lot of fuel for severe storms"],
      [4000, "Extreme fuel for storms"],
    ]),
  ],
  [
    /\bcin\b/i,
    /^J/,
    steps(
      [
        [0, "No lid: storms can go up"],
        [25, "A weak lid: storms can break it"],
        [75, "A lid: storms need a push"],
        [150, "A strong lid: storms are unlikely"],
      ],
      Math.abs,
    ),
  ],
  [
    /0-1 km storm-relative/i,
    /./,
    steps([
      [0, "Little turning near the ground"],
      [100, "Enough turning for spinning storms"],
      [200, "Strong turning: tornadoes are possible"],
      [350, "Extreme turning near the ground"],
    ]),
  ],
  [
    /storm-relative helicity/i,
    /./,
    steps([
      [0, "Little turning"],
      [150, "Enough turning for supercells"],
      [300, "Strong turning"],
      [450, "Extreme turning"],
    ]),
  ],
  [
    /updraft helicity/i,
    /./,
    steps([
      [0, "Hardly any spin"],
      [25, "A storm that may spin"],
      [75, "A spinning storm"],
      [150, "A strong supercell"],
      [250, "An intense supercell"],
    ]),
  ],
  [
    /^stp/i,
    /./,
    steps([
      [0, "Strong tornadoes are unlikely"],
      [1, "Strong tornadoes are possible"],
      [4, "A dangerous setup for tornadoes"],
      [8, "An extreme setup for tornadoes"],
    ]),
  ],
  [
    /supercell composite/i,
    /./,
    steps([
      [0, "Supercells are unlikely"],
      [1, "Supercells are possible"],
      [4, "Supercells are favored"],
      [10, "Strong supercells are favored"],
    ]),
  ],
  [
    /energy-helicity/i,
    /./,
    steps([
      [0, "Little for storms to spin with"],
      [1, "Spinning storms are possible"],
      [2.5, "Tornadoes are possible"],
      [5, "A dangerous mix of fuel and spin"],
    ]),
  ],
  [
    /ship/i,
    /./,
    steps([
      [0, "Large hail is unlikely"],
      [0.5, "Large hail is possible"],
      [1, "Hail of 2 inches is possible"],
      [2, "Very large hail is possible"],
    ]),
  ],
  [
    /hail size/i,
    /^in/,
    steps([
      [0, "Pea size or smaller"],
      [0.5, "Marble size"],
      [1, "Quarter size: dents cars"],
      [1.75, "Golf ball size"],
      [2.5, "Tennis ball size"],
    ]),
  ],
  [
    /shear/i,
    /^kt/,
    steps([
      [0, "Weak: storms stay disorganized"],
      [20, "Enough for lines of storms"],
      [40, "Enough for supercells"],
      [60, "Very strong"],
    ]),
  ],
  [
    /dew point/i,
    /°F/,
    steps([
      [-99, "Very dry air"],
      [40, "Dry and comfortable"],
      [55, "A little humid"],
      [60, "Sticky"],
      [65, "Muggy"],
      [70, "Very muggy"],
      [75, "Tropical"],
    ]),
  ],
  [
    /./,
    /^°F/,
    steps([
      [-199, "Dangerously cold"],
      [0, "Bitter cold"],
      [15, "Very cold"],
      [32.5, "Just above freezing"],
      [40, "Chilly"],
      [55, "Cool"],
      [65, "Mild"],
      [75, "Warm"],
      [85, "Hot"],
      [95, "Very hot"],
      [105, "Dangerous heat"],
    ]),
  ],
  [
    /freezing rain/i,
    /^in/,
    steps([
      [0, "A glaze: slick roads"],
      [0.1, "Ice on trees and wires"],
      [0.25, "Ice storm: power cuts are likely"],
      [0.5, "Crippling ice"],
    ]),
  ],
  [
    /snow/i,
    /^in/,
    steps([
      [0, "A dusting"],
      [1, "Enough to cover the grass"],
      [3, "Enough to plow"],
      [6, "Heavy snow"],
      [12, "A major snowstorm"],
      [20, "Crippling snow"],
    ]),
  ],
  [
    /precipitable/i,
    /^in/,
    steps([
      [0, "Very dry air"],
      [0.5, "Fairly dry air"],
      [1, "Moist air"],
      [1.5, "Very moist: heavy rain is possible"],
      [2, "Tropical: flooding rain is possible"],
    ]),
  ],
  [/rain|precipitation/i, /^in$/, rainSays],
  [
    /precipitation rate/i,
    /^mm/,
    steps([
      [0, "Very light"],
      [0.5, "Light"],
      [2.5, "Moderate"],
      [10, "Heavy"],
      [30, "Torrential"],
    ]),
  ],
  [
    /wind|gust/i,
    /^mph/,
    steps([
      [0, "Calm to light"],
      [10, "A light breeze"],
      [20, "Breezy"],
      [32, "Windy"],
      [47, "Strong: branches can break"],
      [58, "Damaging wind"],
      [75, "Hurricane-force wind"],
    ]),
  ],
  [
    /250 mb/i,
    /^kt/,
    steps([
      [0, "Outside the jet stream"],
      [70, "The edge of the jet stream"],
      [100, "The jet stream"],
      [140, "A powerful jet stream"],
    ]),
  ],
  [
    /850 mb/i,
    /^kt/,
    steps([
      [0, "Light wind a mile up"],
      [25, "A steady flow a mile up"],
      [40, "A strong low-level jet"],
      [60, "A very strong low-level jet"],
    ]),
  ],
  [
    /visibility/i,
    /^mi/,
    steps([
      [0, "Dense fog or heavy snow"],
      [0.5, "Thick fog or snow"],
      [1, "Fog, rain or snow"],
      [3, "Hazy"],
      [6, "Clear"],
    ]),
  ],
  [
    /lapse rate/i,
    /./,
    steps([
      [0, "Stable air"],
      [6, "Air that lets storms grow"],
      [7, "Steep: storms can grow fast"],
      [8, "Very steep: big hail is possible"],
    ]),
  ],
  [
    /lifted index/i,
    /./,
    (v) =>
      v > 0
        ? "Stable air"
        : v > -3
          ? "Storms are possible"
          : v > -6
            ? "Unstable: strong storms are possible"
            : "Very unstable: severe storms are possible",
  ],
  [
    /k-index/i,
    /./,
    steps([
      [0, "Storms are unlikely"],
      [20, "A few storms are possible"],
      [30, "Scattered storms are likely"],
      [40, "Many storms are likely"],
    ]),
  ],
  [
    /smoke/i,
    /./,
    steps([
      [0, "Clean air"],
      [10, "Light haze"],
      [35, "Unhealthy for sensitive people"],
      [55, "Unhealthy smoke"],
      [150, "Very unhealthy smoke"],
      [225, "Hazardous smoke"],
    ]),
  ],
  [
    /sea-level pressure/i,
    /^mb/,
    steps([
      [0, "A very deep storm"],
      [990, "A strong storm"],
      [1004, "Low pressure: unsettled"],
      [1013, "About average"],
      [1020, "High pressure: often quiet"],
      [1034, "Strong high pressure"],
    ]),
  ],
  [
    /thickness/i,
    /./,
    steps([
      [0, "Cold enough for snow"],
      [540, "Near the rain or snow line"],
      [546, "Too warm for snow"],
    ]),
  ],
  [
    /echo top/i,
    /./,
    steps([
      [0, "Low rain clouds"],
      [20, "A shower"],
      [30, "A thunderstorm"],
      [45, "A tall, strong storm"],
      [55, "A towering storm"],
    ]),
  ],
  [
    /updraft speed/i,
    /./,
    steps([
      [0, "Gentle rising air"],
      [10, "A thunderstorm's updraft"],
      [20, "A strong updraft"],
      [30, "Strong enough to hold up big hail"],
    ]),
  ],
  [
    /future satellite/i,
    /./,
    (v) =>
      v > 5
        ? "Clear or low clouds"
        : v > -20
          ? "Clouds"
          : v > -50
            ? "High clouds or storm tops"
            : "Tall storm tops",
  ],
];

export function meaningOf(label: string, unit: string) {
  const f = FAMILIES.find(([n, u]) => n.test(label) && u.test(unit));
  return f ? (v: number) => f[2](v, label) : undefined;
}
