import type { SceneDef } from "../core";
import { AREA_CHOICES } from "@/lib/map/areas";
import { SEA_CHOICES } from "@/lib/map/seas";
import { WARN_DAYS, WARN_SPEEDS, warnClip } from "./warnClip";

/**
 * Every Weather Center TV screen. The owner turns each on or off, orders them and sets how long
 * they stay up in Admin → Weather Center TV; new screens join the rotation on by default.
 */
const spc = (
  day: 1 | 2 | 3,
  hazard: "cat" | "torn" | "hail" | "wind",
  intensity: boolean,
): SceneDef => {
  const when = day === 1 ? "Today" : day === 2 ? "Tomorrow" : "Day 3";
  const name =
    hazard === "cat"
      ? "Severe Risk"
      : `${hazard === "torn" ? "Tornado" : hazard === "hail" ? "Hail" : "Wind"} ${intensity ? "Intensity" : "Likelihood"}`;
  return {
    id: `spc-d${day}-${hazard}${intensity ? "-i" : ""}`,
    group: "SPC & Probability",
    name: `Day ${day} ${hazard === "cat" ? "Overview" : name}`,
    kick: "Storm Prediction Center",
    title: day === 3 ? `Day 3 ${name}` : `${when}'s ${name}`,
    sub: `SPC Day ${day} ${hazard === "cat" ? "categorical outlook" : intensity ? "conditional intensity" : "probabilistic outlook"}`,
    secs: 12,
    map: "full",
    load: () => import("./Spc"),
  };
};

const area = (
  id: string,
  group: string,
  name: string,
  kick: string,
  title: string,
  sub: string,
  opt: Record<string, string>,
): SceneDef => ({
  id,
  group,
  name,
  kick,
  title,
  sub,
  secs: 12,
  map: "full",
  opt,
  load: () => import("./Areas"),
});

const CPC_SCENES: SceneDef[] = (
  [
    ["610t", "6–10 Day Temperature", "Temperature, 6 to 10 Days Out"],
    ["610p", "6–10 Day Precipitation", "Rain and Snow, 6 to 10 Days Out"],
    ["814t", "8–14 Day Temperature", "Temperature, 8 to 14 Days Out"],
    ["814p", "8–14 Day Precipitation", "Rain and Snow, 8 to 14 Days Out"],
    ["mt", "Monthly Temperature", "Next Month's Temperature"],
    ["mp", "Monthly Precipitation", "Next Month's Rain and Snow"],
    ["st", "3-Month Temperature", "The Next Three Months: Temperature"],
    ["sp", "3-Month Precipitation", "The Next Three Months: Rain and Snow"],
    ["dm", "Drought Outlook (Month)", "Drought Outlook, Next Month"],
    ["ds", "Drought Outlook (Season)", "Drought Outlook, Next Season"],
  ] as const
).map(([p, name, title]) =>
  area(
    `cpc-${p}`,
    "CPC Outlooks",
    name,
    "Climate Prediction Center",
    title,
    p.startsWith("d")
      ? "Where drought develops, holds, improves or ends"
      : "Chances of above or below normal",
    {
      src: `layer:${p}`,
      legend: p.startsWith("d")
        ? "Drought outlook"
        : p.endsWith("t")
          ? "Chance of warmer or colder"
          : "Chance of wetter or drier",
    },
  ),
);

/** The season the tornado videos show (the latest finished one unless the owner picks). */
const SEASON_OPTS: NonNullable<SceneDef["opts"]> = [
  {
    key: "year",
    label: "Season",
    type: "select",
    choices: [
      ["auto", "Latest season"],
      ["this", "This year so far"],
      ["last", "Last year"],
      ["y2", "Two years ago"],
      ["y3", "Three years ago"],
      ["y4", "Four years ago"],
      ["y5", "Five years ago"],
    ],
    def: "auto",
  },
];

/** Jay's Social Corner (Fix list #45): WPC rainfall forecasts, off the TV rotation until turned on. */
const QPF_SCENES: SceneDef[] = (
  [
    [
      "d1",
      "Rainfall Forecast, Day 1",
      "Rain in the Next 24 Hours",
      "WPC forecast rainfall, today and tonight",
    ],
    [
      "d2",
      "Rainfall Forecast, Day 2",
      "Rain Tomorrow",
      "WPC forecast rainfall for the second 24 hours",
    ],
    [
      "d3",
      "Rainfall Forecast, Day 3",
      "Rain on Day Three",
      "WPC forecast rainfall for the third 24 hours",
    ],
    [
      "t3",
      "Rainfall Total, 3 Days",
      "Three Days of Rain",
      "Forecast rainfall, the next 72 hours added up",
    ],
    [
      "t5",
      "Rainfall Total, 5 Days",
      "Five Days of Rain",
      "Forecast rainfall, the next five days added up",
    ],
    [
      "t7",
      "Rainfall Total, 7 Days",
      "A Week of Rain",
      "Forecast rainfall, the next seven days added up",
    ],
  ] as const
).map(([p, name, title, sub]) => ({
  ...area(
    `qpf-${p}`,
    "Flooding Outlook",
    name,
    "Weather Prediction Center",
    title,
    sub,
    {
      src: `layer:${p}`,
      legend: "Forecast rainfall",
    },
  ),
  off: true,
}));

/** Jay's Social Corner (Fix list #45): the tropical screens, one component, five modes. */
const TROP_SCENES: SceneDef[] = (
  [
    [
      "trop-active",
      "Active Storms",
      "Tropical Outlook",
      "Every Hurricane, Typhoon and Tropical Storm",
      "Where each one is, where it has been, where it is forecast to go",
      "active",
    ],
    [
      "trop-world",
      "Worldwide Storms",
      "Tropics Worldwide",
      "Storms Around the World",
      "Every ocean basin on Earth, NHC and JTWC together",
      "world",
    ],
    [
      "trop-history",
      "Tropical History",
      "Tropical History",
      "A Hurricane Season, Storm by Storm",
      "Every track of the season, colored by strength",
      "history",
    ],
    [
      "trop-models",
      "Model Tracks",
      "Model Tracks",
      "Every Model Run for One Storm",
      "American and European ensemble members, with their means",
      "models",
    ],
    [
      "trop-ai",
      "Google DeepMind",
      "Google DeepMind",
      "Google DeepMind Against the Hurricane Center",
      "The AI model's track against NHC's official forecast",
      "ai",
    ],
  ] as const
).map(([id, name, kick, title, sub, mode]) => ({
  id,
  group: "Tropical",
  name,
  kick,
  title,
  sub,
  secs: 14,
  map: "full" as const,
  off: true,
  opt: {
    mode,
    ...(mode === "active" || mode === "world" ? { look: "cards" } : {}),
  },
  opts:
    mode === "models" || mode === "ai"
      ? [
          {
            key: "storm",
            label: "Storm id (blank: the strongest active storm)",
            type: "text" as const,
            def: "",
          },
        ]
      : mode === "history"
        ? [{ key: "year", label: "Season", type: "number" as const, def: 0 }]
        : undefined,
  load: () => import("./Tropics"),
}));

/** Jay's Social Corner: the place screens (daily brief, air and pollen, mosquito, astronomy). */
const PLACE_SCENES: SceneDef[] = (
  [
    [
      "place-brief",
      "Daily Brief",
      "Daily Brief",
      "Your Day, in One Look",
      "Today's forecast, rain, severe risk, air and sky for one place",
      "brief",
    ],
    [
      "place-air",
      "AQI & Pollen",
      "Air & Pollen",
      "What You Are Breathing",
      "Air quality now and ahead, with the pollen count",
      "air",
    ],
    [
      "place-mosquito",
      "Mosquito Index",
      "Mosquito Index",
      "How Hungry Are the Mosquitoes?",
      "Activity from warmth, humidity, water, wind and the season",
      "mosquito",
    ],
    [
      "place-afd",
      "Simplified Forecast Discussion",
      "Forecast Discussion",
      "What the Forecasters Are Thinking",
      "The National Weather Service discussion, in plain words",
      "afd",
    ],
    [
      "place-astro",
      "Astronomy",
      "Astronomy",
      "Tonight's Sky",
      "The moon, the sun, the planets and the sky calendar",
      "astro",
    ],
  ] as const
).map(([id, name, kick, title, sub, mode]) => ({
  id,
  group: "Place screens",
  name,
  kick,
  title,
  sub,
  secs: 12,
  map: "none" as const,
  off: true,
  place: true,
  opt: { mode },
  load: () => (mode === "afd" ? import("./Discussion") : import("./Place")),
}));

const TIMING_SCENES: SceneDef[] = [
  {
    id: "place-timing",
    group: "Place screens",
    name: "Storm Timing Index",
    kick: "Storm Timing Index",
    title: "When the Storms Hit",
    sub: "Hour by hour: the worst window, how long it lasts and whether it is after dark",
    secs: 14,
    map: "none",
    off: true,
    place: true,
    opt: { mode: "timing" },
    load: () => import("./Timing"),
  },
];

const RIVER_SCENES: SceneDef[] = [
  {
    id: "place-rivers",
    group: "Place screens",
    name: "River & Flood Gauges",
    kick: "River & Flood Gauges",
    title: "How High Is the River?",
    sub: "The nearest gauge: stage, flood category, the last 3 days and the official forecast",
    secs: 14,
    map: "none",
    off: true,
    place: true,
    opt: { mode: "rivers", pick: "nearest" },
    opts: [
      {
        key: "pick",
        label: "Gauge",
        type: "select",
        choices: [
          ["nearest", "Nearest to the place"],
          ["worst", "Highest nearby"],
        ],
        def: "nearest",
      },
    ],
    load: () => import("./Rivers"),
  },
];

/** The "Area" and "More states" options every spotlight video shares (Jay's Social Corner). */
const AREA_OPTS: NonNullable<SceneDef["opts"]> = [
  {
    key: "area",
    label: "State or region",
    type: "select",
    choices: AREA_CHOICES,
    def: "OH",
  },
  {
    key: "more",
    label: "Add states (codes, e.g. WV,KY)",
    type: "text",
    def: "",
  },
];

/** The warning counters' options: the area (or the whole lower 48), and the days they count. */
const WARN_OPTS: NonNullable<SceneDef["opts"]> = [
  {
    key: "area",
    label: "State or region",
    type: "select",
    choices: [["us", "Whole lower 48"], ...AREA_CHOICES],
    def: "us",
  },
  AREA_OPTS[1],
  {
    key: "days",
    label: "How far back to count (up to 2 years)",
    type: "select",
    choices: WARN_DAYS,
    def: "7",
  },
  {
    key: "speed",
    label: "Speed",
    type: "select",
    choices: WARN_SPEEDS,
    def: "slow",
  },
  {
    key: "from",
    label: "Or start on this local day (YYYY-MM-DD, 2008 on)",
    type: "text",
    def: "",
  },
  {
    key: "to",
    label: "…and end on this local day (YYYY-MM-DD)",
    type: "text",
    def: "",
  },
];

/** Jay's Social Corner videos (the owner's picks, 2026-12-08): stories that play start to finish. */
const VIDEO_SCENES: SceneDef[] = [
  {
    id: "vid-rain-build",
    group: "Social videos",
    name: "Rain Build-Up (video)",
    kick: "Rain forecast",
    title: "Rain Build-Up",
    sub: "A model's running rain total over a state or region, city by city",
    secs: 15.5,
    clip: 15.5,
    map: "full",
    off: true,
    opt: { area: "OH", model: "gfs", span: "72" },
    opts: [
      ...AREA_OPTS,
      {
        key: "model",
        label: "Model",
        type: "select",
        choices: [
          ["gfs", "GFS (up to 10 days)"],
          ["hrrr", "HRRR (up to 18 hours)"],
        ],
        def: "gfs",
      },
      {
        key: "span",
        label: "Hours to show",
        type: "select",
        choices: [
          ["18", "18 hours"],
          ["24", "24 hours"],
          ["48", "48 hours"],
          ["72", "72 hours"],
          ["120", "5 days"],
          ["168", "7 days"],
        ],
        def: "72",
      },
    ],
    load: () => import("./RainBuild"),
  },
  {
    id: "vid-future-radar",
    group: "Social videos",
    name: "Future Radar (video)",
    kick: "Future radar",
    title: "Future Radar",
    sub: "The HRRR model's simulated radar over a state or region",
    secs: 15.5,
    clip: 15.5,
    map: "full",
    off: true,
    opt: { area: "OH", model: "hrrr", span: "18", mode: "radar" },
    opts: AREA_OPTS,
    load: () => import("./RainBuild"),
  },
  {
    id: "vid-snow-build",
    group: "Social videos",
    name: "Snowfall Build-Up (video)",
    kick: "Snow forecast",
    title: "Snowfall Build-Up",
    sub: "A model's running snowfall over a state or region, city by city",
    secs: 15.5,
    clip: 15.5,
    map: "full",
    off: true,
    opt: { area: "NY", model: "gfs", span: "72", mode: "snow" },
    opts: [
      { ...AREA_OPTS[0], def: "NY" },
      AREA_OPTS[1],
      {
        key: "model",
        label: "Model",
        type: "select",
        choices: [
          ["gfs", "GFS (up to 5 days, 10:1 snow-to-liquid)"],
          ["hrrr", "HRRR (up to 18 hours, its own snowfall)"],
        ],
        def: "gfs",
      },
      {
        key: "span",
        label: "Hours to show",
        type: "select",
        choices: [
          ["18", "18 hours"],
          ["24", "24 hours"],
          ["48", "48 hours"],
          ["72", "72 hours"],
          ["96", "4 days"],
          ["120", "5 days"],
        ],
        def: "72",
      },
    ],
    load: () => import("./RainBuild"),
  },
  {
    id: "vid-temp-swing",
    group: "Social videos",
    name: "Temperature Swing (video)",
    kick: "Temperature swing",
    title: "Temperature Swing",
    sub: "How many degrees colder or warmer than the same time on day one, as the front goes by",
    secs: 15.5,
    clip: 15.5,
    map: "full",
    off: true,
    opt: { area: "OH", model: "gfs", span: "96", mode: "swing" },
    opts: [
      ...AREA_OPTS,
      {
        key: "span",
        label: "Days to show",
        type: "select",
        choices: [
          ["48", "2 days (the second day's change)"],
          ["72", "3 days"],
          ["96", "4 days"],
          ["120", "5 days"],
        ],
        def: "96",
      },
    ],
    load: () => import("./RainBuild"),
  },
  {
    id: "vid-aurora",
    group: "Social videos",
    name: "Aurora Tonight (video)",
    kick: "Aurora forecast",
    title: "Northern Lights Tonight",
    sub: "NOAA's aurora oval, the view line and tonight's Kp, with the Kp each city needs",
    secs: 14.5,
    clip: 14.5,
    map: "full",
    off: true,
    opt: { area: "all" },
    opts: [
      {
        key: "area",
        label: "State or region",
        type: "select",
        choices: [["all", "Whole U.S. and Canada"], ...AREA_CHOICES],
        def: "all",
      },
      AREA_OPTS[1],
    ],
    load: () => import("./AuroraTonight"),
  },
  {
    id: "vid-waves",
    group: "Social videos",
    name: "Wave Forecast (video)",
    kick: "Wave forecast",
    title: "Wave Forecast",
    sub: "The WaveWatch III model's wave height over a stretch of ocean, with the way the waves travel",
    secs: 16,
    clip: 16,
    map: "full",
    off: true,
    opt: { sea: "westcoast", span: "48", unit: "ft" },
    opts: [
      {
        key: "sea",
        label: "Ocean area",
        type: "select",
        choices: SEA_CHOICES,
        def: "westcoast",
      },
      {
        key: "box",
        label: "Or type a box: west,south,east,north (e.g. -150,30,-120,55)",
        type: "text",
        def: "",
      },
      {
        key: "span",
        label: "Hours to show",
        type: "select",
        choices: [
          ["24", "24 hours"],
          ["48", "48 hours"],
          ["72", "3 days"],
          ["96", "4 days"],
          ["120", "5 days"],
        ],
        def: "48",
      },
      {
        key: "unit",
        label: "Wave height in",
        type: "select",
        choices: [
          ["ft", "Feet"],
          ["m", "Meters"],
        ],
        def: "ft",
      },
    ],
    load: () => import("./Waves"),
  },
  {
    id: "vid-week-highs",
    group: "Social videos",
    name: "The Week's Highs (video)",
    kick: "Week ahead",
    title: "The Week's Highs",
    sub: "A map of the forecast high for each of the next seven days, with the big cities counting along",
    secs: 16.5,
    clip: 16.5,
    map: "full",
    off: true,
    opt: {},
    load: () => import("./WeekHighs"),
  },
  {
    id: "vid-week-line",
    group: "Social videos",
    name: "The Week Ahead, One City (video)",
    kick: "Temperature line",
    title: "The Week Ahead",
    sub: "One city's hourly temperatures drawn as a glowing line, with each day's high and low",
    secs: 16,
    clip: 16,
    map: "none",
    off: true,
    place: true,
    opt: {},
    load: () => import("./WeekLine"),
  },
  {
    id: "vid-yesterday",
    group: "Social videos",
    name: "Yesterday in 15 Seconds (video)",
    kick: "Storm reports",
    title: "Yesterday|in 15 Seconds",
    sub: "Every storm report of the day popping onto the map hour by hour, with the day's biggest hail and gust",
    secs: 15,
    clip: 15,
    map: "none",
    off: true,
    social: true,
    opt: { day: "yesterday" },
    opts: [
      {
        key: "day",
        label: "Day",
        type: "select",
        choices: [
          ["yesterday", "Yesterday"],
          ["today", "Today so far"],
        ],
        def: "yesterday",
      },
    ],
    load: () => import("./YesterdayClip"),
  },
  {
    id: "vid-week-ahead",
    group: "Social videos",
    name: "The Week Ahead in 20 Seconds (video)",
    kick: "Seven day forecast",
    title: "The Week|Ahead",
    sub: "Seven day cards landing one by one with moving weather symbols, highs, lows and the chance of rain",
    secs: 20,
    clip: 20,
    map: "none",
    off: true,
    social: true,
    place: true,
    opt: {},
    load: () => import("./WeekAhead"),
  },
  {
    id: "vid-three-day-risk",
    group: "Social videos",
    name: "Three Day Severe Risk (video)",
    kick: "Storm Prediction Center",
    title: "Three Day|Severe Risk",
    sub: "The SPC outlook for today, tomorrow and day 3 sweeping across the map, with the highest level and the states under it",
    secs: 16,
    clip: 16,
    map: "none",
    off: true,
    social: true,
    opt: {},
    load: () => import("./ThreeDayRisk"),
  },
  {
    id: "vid-tornado-race",
    group: "Social videos",
    name: "Tornado Season Race (video)",
    kick: "Tornado season",
    title: "Tornado|Season Race",
    sub: "A year of tornadoes landing on the map while the states race for the lead, built by strength",
    secs: 18,
    clip: 18,
    map: "none",
    off: true,
    social: true,
    opt: { year: "auto" },
    opts: SEASON_OPTS,
    load: () => import("./TornadoRace"),
  },
  {
    id: "vid-season-wrapped",
    group: "Social videos",
    name: "Season Wrapped (video)",
    kick: "Season wrapped",
    title: "Tornado|Season Wrapped",
    sub: "The year's tornadoes sweeping onto the map, then the busiest day, strongest tornado, busiest state and toll in five big numbers",
    secs: 22,
    clip: 22,
    map: "none",
    off: true,
    social: true,
    opt: { year: "auto" },
    opts: SEASON_OPTS,
    load: () => import("./SeasonWrapped"),
  },
  {
    id: "vid-warning-card",
    group: "Social videos",
    name: "Breaking Warning Card (video)",
    kick: "Breaking",
    title: "Breaking|Warning",
    sub: "The most dangerous live warning as a news flash: the map drops onto its shape, the cities in its path light up, with the time left and what to do",
    secs: 14,
    clip: 14,
    map: "none",
    off: true,
    social: true,
    opt: { kind: "auto" },
    opts: [
      {
        key: "kind",
        label: "Warning",
        type: "select",
        choices: [
          ["auto", "Most dangerous right now"],
          ["tor", "Tornado Warning"],
          ["svr", "Severe Thunderstorm Warning"],
          ["ff", "Flash Flood Warning"],
          ["storm", "Any storm warning with a shape"],
        ],
        def: "auto",
      },
    ],
    load: () => import("./WarningCard"),
  },
  {
    id: "vid-sunset-score",
    group: "Social videos",
    name: "Tonight's Sunset Score (video)",
    kick: "Tonight's sunset",
    title: "Sunset|Score",
    sub: "A time lapse of the sky the forecast says is coming, painted in the colors its score predicts, with the four things that make a sunset and where to look",
    secs: 14,
    clip: 14,
    map: "none",
    place: true,
    off: true,
    social: true,
    opt: {},
    load: () => import("./SunsetScore"),
  },
  {
    id: "vid-stargazing",
    group: "Social videos",
    name: "Stargazing Tonight (video)",
    kick: "Tonight's sky",
    title: "Stargazing|Tonight",
    sub: "A time lapse of the night sky over a place, with the stars the air can show, the moon in its true phase, the planets that are up and the best hours",
    secs: 16,
    clip: 16,
    map: "none",
    place: true,
    off: true,
    social: true,
    opt: {},
    load: () => import("./Stargazing"),
  },
  ...(
    [
      ["tor", "TO", "Tornado Warnings", "Tornado"],
      ["svr", "SV", "Severe Thunderstorm Warnings", "Severe thunderstorm"],
      ["ff", "FF", "Flash Flood Warnings", "Flash flood"],
    ] as const
  ).map(([id, kind, title, word]): SceneDef => ({
    id: `vid-warn-${id}`,
    group: "Social videos",
    name: `${word} Warning Counter (video)`,
    kick: "Warning counter",
    title,
    sub: `Every ${word.toLowerCase()} warning the NWS issued, pulsing where it was issued with a running count`,
    secs: warnClip({ days: "7" }),
    // The owner picks the speed, so the length follows the days and the speed picked.
    clip: (o) => warnClip(o),
    map: "full",
    off: true,
    opt: { area: "us", days: "7", speed: "slow", kind },
    opts: WARN_OPTS,
    load: () => import("./WarnCount"),
  })),
];

const CLIMO_MAP_SCENES: SceneDef[] = (
  [
    [
      "tornado",
      "Tornado Tracks (map)",
      "Where the Strong Tornadoes Go",
      "Every EF2 or stronger track since 1950",
    ],
    [
      "lightning",
      "Lightning Country (map)",
      "Where Lightning Strikes Most",
      "Flashes per square kilometer, per year",
    ],
  ] as const
).map(([layer, name, title, sub]) => ({
  id: `climo-${layer}-map`,
  group: "Climatology",
  name,
  kick: "Climatology",
  title,
  sub,
  secs: 12,
  map: "full" as const,
  off: true,
  opt: { layer },
  load: () => import("./ClimoMap"),
}));

const FALL_SCENES: SceneDef[] = [
  {
    id: "fall-map",
    group: "Fall color",
    name: "Fall Map + Playback",
    kick: "Fall color",
    title: "The Color Is Moving South",
    sub: "Where observers first saw leaves turn, replayed from August",
    secs: 20,
    map: "full",
    off: true,
    opt: { mode: "map" },
    opts: [
      {
        key: "play",
        label: "Date shown",
        type: "select",
        choices: [
          ["sweep", "Plays the whole season"],
          ["latest", "Latest day only"],
        ],
        def: "sweep",
      },
    ],
    load: () => import("./Fall"),
  },
  {
    id: "fall-stats",
    group: "Fall color",
    name: "Fall Statistics",
    kick: "Fall color",
    title: "Fall Color by the Numbers",
    sub: "This season's first-color reports from across the country",
    secs: 14,
    map: "none",
    off: true,
    opt: { mode: "stats" },
    load: () => import("./Fall"),
  },
];

const ENGINE_LIST: [string, string][] = [
  ["stp", "Significant Tornado"],
  ["scp", "Supercell Composite"],
  ["llj", "Nocturnal Low-Level Jet"],
  ["sunset", "Sunset & Sunrise"],
  ["rainbow", "Rainbow Chance (+60 min)"],
  ["deer:0", "Deer Activity, Day 1"],
  ["deer:1", "Deer Activity, Day 2"],
  ["fish:0", "Fishing Bite, Day 1"],
  ["dcp", "Derecho Composite"],
  ["ltg", "Lightning Surge"],
  ["nst", "Non-Supercell Tornado"],
  ["bound", "Boundary Collisions"],
  ["blizz", "Blizzard"],
  ["first", "First Storms"],
  ["rwrap", "Rain-Wrap"],
  ["tctor", "Hurricane Tornadoes"],
  ["pyro", "PyroCb"],
];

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
    id: "alerts-all",
    group: "Warnings",
    name: "Watches, Warnings & Advisories",
    kick: "National Weather Service",
    title: "Active Alerts",
    sub: "Every watch, warning and advisory in effect, colored as weather.gov colors them",
    secs: 14,
    map: "full",
    off: true,
    opt: { all: 1 },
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
  spc(3, "cat", false),
  ...([1, 2, 3, 4, 5, 6, 7, 8] as const).map((day): SceneDef => ({
    id: `prob-d${day}`,
    group: "SPC & Probability",
    name: `Day ${day} Probability`,
    kick: "Severe Probability",
    title: `${day === 1 ? "Today" : day === 2 ? "Tomorrow" : `Day ${day}`}: How Likely Is Severe Weather?`,
    sub:
      day >= 4
        ? `Day ${day} chance of severe storms within 25 miles (SPC Day 4–8 outlook)`
        : `Day ${day} severe chances, from the SPC outlook`,
    secs: 12,
    map: "full",
    // Days 3–8 join the rotation off; they are mainly for Share pages.
    off: day >= 3 ? true : undefined,
    load: () => import("./Spc"),
  })),
  ...CPC_SCENES,
  ...QPF_SCENES,
  ...TROP_SCENES,
  ...PLACE_SCENES,
  ...TIMING_SCENES,
  ...RIVER_SCENES,
  ...VIDEO_SCENES,
  ...CLIMO_MAP_SCENES,
  ...FALL_SCENES,
  {
    ...area(
      "drought-usdm",
      "Hazards & Droughts",
      "US Drought Monitor",
      "U.S. Drought Monitor",
      "Drought Across the Country",
      "Abnormally dry to exceptional drought, updated every Thursday",
      { src: "usdm", legend: "Drought" },
    ),
    off: true,
  },
  area(
    "hazards-map",
    "Hazards & Droughts",
    "Hazard Outlook",
    "Climate Prediction Center",
    "Hazards in the Days Ahead",
    "Days 3 to 14 heat, cold, wind, rain and flood risks",
    { src: "hazards", legend: "Hazards ahead" },
  ),
  {
    id: "warn-reports",
    group: "Warnings",
    name: "Warnings & Reports",
    kick: "Warnings & Storm Reports",
    title: "Warnings and Storm Reports",
    sub: "Warnings in effect, with the last 24 hours of storm reports",
    secs: 14,
    map: "full",
    // Look A ("map") or B ("board"): Admin → Share pages.
    opt: { look: "map" },
    off: true,
    load: () => import("./WarnReports"),
  },
  {
    id: "mds",
    group: "SPC & Probability",
    name: "Mesoscale Discussions",
    kick: "Storm Prediction Center",
    title: "Mesoscale Discussions",
    sub: "Where SPC is watching for storms in the next few hours",
    secs: 14,
    map: "full",
    // Look A ("map") or B ("cards"): Admin → Share pages.
    opt: { look: "map" },
    off: true,
    load: () => import("./Mds"),
  },
  {
    id: "outages",
    group: "Hazards & Droughts",
    name: "Power Outages",
    kick: "DOE ODIN",
    title: "Power Outages",
    sub: "Customers without power, county by county",
    secs: 12,
    map: "full",
    load: () => import("./Outages"),
  },
  area(
    "ero-d1",
    "Flooding Outlook",
    "Day 1 Flood Risk",
    "Weather Prediction Center",
    "Today's Flood Risk",
    "Excessive rainfall outlook, the whole country",
    { src: "ero:1", legend: "Excessive rainfall · Day 1" },
  ),
  area(
    "ero-d2",
    "Flooding Outlook",
    "Day 2 Flood Risk",
    "Weather Prediction Center",
    "Tomorrow's Flood Risk",
    "Excessive rainfall outlook, the whole country",
    { src: "ero:2", legend: "Excessive rainfall · Day 2" },
  ),
  ...([3, 4, 5] as const).map((d) => ({
    ...area(
      `ero-d${d}`,
      "Flooding Outlook",
      `Day ${d} Flood Risk`,
      "Weather Prediction Center",
      `Day ${d} Flood Risk`,
      "Excessive rainfall outlook, the whole country",
      { src: `ero:${d}`, legend: `Excessive rainfall · Day ${d}` },
    ),
    off: true,
  })),
  ...(["year", "30", "7"] as const).map((span): SceneDef => ({
    id: `tracks-${span}`,
    group: "Severe Weather History",
    name:
      span === "year"
        ? "Tornado Tracks This Year"
        : `Tornado Tracks, Last ${span} Days`,
    kick: "Severe Weather History",
    title:
      span === "year"
        ? "Tornado Tracks This Year"
        : `Tornadoes, Last ${span} Days`,
    sub: "Every surveyed and reported tornado path, by EF rating",
    secs: 12,
    map: "full",
    opt: { span },
    load: () => import("./Tracks"),
  })),
  ...([7, 30, 60, 90, 180] as const).map((days): SceneDef => ({
    id: `warnhist-${days}`,
    group: "Severe Weather History",
    name: `Warnings, Last ${days} Days`,
    kick: "Severe Weather History",
    title: `Warnings, Last ${days} Days`,
    sub: "Tornado, severe thunderstorm and flash flood warnings issued",
    secs: 12,
    map: "full",
    opt: { days },
    load: () => import("./WarnHistory"),
  })),
  {
    id: "tracks-warn",
    group: "Severe Weather History",
    name: "Tornado Tracks + Warnings",
    kick: "Severe Weather History",
    title: "Tornado Tracks and Warnings",
    sub: "Tornado paths over the tornado warnings issued",
    secs: 14,
    map: "full",
    opt: { days: 30, state: "US", zoom: 0, warn: 1 },
    load: () => import("./TracksWarn"),
  },
  {
    id: "fires",
    group: "Fire Weather",
    name: "Wildfire Map",
    kick: "Fire Weather",
    title: "Active Wildfires",
    sub: "Every active fire over 10 acres, sized by acres burned",
    secs: 12,
    map: "full",
    load: () => import("./Fires"),
  },
  {
    id: "fires-top",
    group: "Fire Weather",
    name: "Five Biggest Fires",
    kick: "Fire Weather",
    title: "The Five Biggest Fires",
    sub: "Largest active wildfires and how contained they are",
    secs: 12,
    map: "full",
    opt: { view: "list" },
    load: () => import("./Fires"),
  },
  {
    id: "globe-pulse",
    group: "Globes",
    name: "Planet Pulse Globe",
    kick: "Planet Pulse",
    title: "The Planet Right Now",
    sub: "Earthquakes, fires, floods, storms and volcanoes, live",
    secs: 14,
    map: "none",
    heavy: true,
    opt: { globe: "pulse", look: "merge" },
    load: () => import("./GlobeScene"),
  },
  {
    id: "globe-jet",
    group: "Globes",
    name: "Jet Stream Globe",
    kick: "Jet Stream",
    title: "The Jet Stream",
    sub: "GFS winds around the world",
    secs: 14,
    map: "none",
    heavy: true,
    opt: { globe: "jet", level: "jet" },
    opts: [
      {
        key: "level",
        label: "Wind height",
        type: "select",
        choices: [
          ["jet", "250 mb (jet stream)"],
          ["mid", "500 mb"],
          ["low", "850 mb"],
          ["sfc", "Surface"],
        ],
        def: "jet",
      },
    ],
    load: () => import("./GlobeScene"),
  },
  {
    id: "earth-watch",
    group: "Globes",
    name: "Earth Watch Globe",
    kick: "Earth Watch",
    title: "Earth Watch",
    sub: "Radar, rain and snow, ocean warmth and city lights",
    secs: 16,
    map: "full",
    load: () => import("./EarthGlobe"),
  },
  {
    id: "sat-geocolor",
    group: "Satellite",
    name: "GeoColor + Radar",
    kick: "GOES-19",
    title: "Satellite and Radar",
    sub: "GeoColor, the newest frame, with live radar",
    secs: 12,
    map: "full",
    opt: { band: "geocolor" },
    load: () => import("./Satellite"),
  },
  {
    id: "sat-ir",
    group: "Satellite",
    name: "Infrared + Radar",
    kick: "GOES-19",
    title: "Infrared Satellite",
    sub: "Cloud-top temperatures with live radar",
    secs: 12,
    map: "full",
    opt: { band: "ir" },
    load: () => import("./Satellite"),
  },
  {
    id: "sat-band",
    group: "Satellite",
    name: "Satellite Band",
    kick: "GOES-19",
    title: "Satellite Bands",
    sub: "Pick a band: GeoColor, visible, infrared, air mass, dust or fire temperature",
    secs: 12,
    map: "full",
    off: true,
    opt: { band: "airmass", radar: "off" },
    opts: [
      {
        key: "band",
        label: "Band",
        type: "select",
        choices: [
          ["geocolor", "GeoColor"],
          ["visible", "Visible"],
          ["ir", "Infrared"],
          ["airmass", "Air Mass"],
          ["dust", "Dust"],
          ["fire", "Fire Temperature"],
        ],
        def: "airmass",
      },
      {
        key: "radar",
        label: "Radar on top",
        type: "select",
        choices: [
          ["on", "On"],
          ["off", "Off"],
        ],
        def: "off",
      },
    ],
    load: () => import("./Satellite"),
  },
  {
    id: "engines",
    group: "Weather Engines",
    name: "Weather Engines (cycling)",
    kick: "Weather Engines",
    title: "Weather Engines",
    sub: "Our engines, one after another",
    secs: 32,
    map: "full",
    opt: { e: "stp,scp,llj,sunset,rainbow,deer:0,deer:1,fish:0" },
    load: () => import("./Engines"),
  },
  ...ENGINE_LIST.map(([key, name]): SceneDef => ({
    id: `engine-${key.replace(":", "-d")}`,
    group: "Weather Engines",
    name,
    kick: "Weather Engines",
    title: name,
    secs: 12,
    map: "full",
    off: true,
    opt: { e: key },
    load: () => import("./Engines"),
  })),
  {
    id: "extremes",
    group: "Climate Extremes",
    name: "Climate Extremes",
    kick: "Climate Extremes",
    title: "Extremes Right Now",
    sub: "Hottest, coldest, windiest, most humid, lowest pressure, and the week's biggest records",
    secs: 16,
    map: "none",
    load: () => import("./Extremes"),
  },
  ...(
    [
      ["yesterday", "Yesterday"],
      ["week", "The Past Week"],
      ["month", "The Past Month"],
      ["year", "This Year"],
    ] as const
  ).map(([period, name]): SceneDef => ({
    id: `patterns-${period}`,
    group: "Weather Patterns",
    name: `Recap: ${name}`,
    kick: "Weather Patterns",
    title: `${name} in Weather`,
    sub: "Storm reports and what happened, in plain words",
    secs: 18,
    map: "none",
    opt: { period },
    load: () => import("./Patterns"),
  })),
  {
    id: "season",
    group: "Weather Patterns",
    name: "Season So Far",
    kick: "Weather Patterns",
    title: "The Season So Far",
    sub: "This year's severe and winter season in numbers",
    secs: 15,
    map: "none",
    load: () => import("./Season"),
  },
  {
    id: "climo-split",
    group: "Climatology",
    name: "Tornado Tracks + Lightning (split)",
    kick: "Climatology",
    title: "Tornado and Lightning Country",
    sub: "Where strong tornadoes track, and where lightning strikes most",
    secs: 15,
    map: "none",
    load: () => import("./ClimoSplit"),
  },
  ...(
    [
      [
        "aurora",
        "Aurora Center",
        "Northern Lights Tonight",
        "NOAA's live aurora oval",
      ],
      [
        "stars",
        "Stargazing",
        "Stargazing Tonight",
        "The best two dark hours, clouds, moon and haze together",
      ],
      [
        "both",
        "Aurora + Stargazing",
        "Tonight's Night Sky",
        "The aurora oval and the clearest dark skies, together",
      ],
    ] as const
  ).map(([mode, name, title, sub]): SceneDef => ({
    id: `sky-${mode}`,
    group: "Night Sky",
    name,
    kick: mode === "stars" ? "Star Gazing" : "Aurora Center",
    title,
    sub,
    secs: 12,
    map: "full",
    opt: { mode },
    load: () => import("./Sky"),
  })),
  {
    id: "winter-impact",
    group: "Winter Center",
    name: "Storm Impact",
    kick: "Winter Center",
    title: "Winter Storm Impacts",
    sub: "WPC's Winter Storm Severity Index, the next three days",
    secs: 12,
    map: "full",
    opt: { id: "wssi-overall" },
    load: () => import("./Winter"),
  },
  {
    id: "winter-ground",
    group: "Winter Center",
    name: "On the Ground",
    kick: "Winter Center",
    title: "Snow on the Ground",
    sub: "Snow depth right now, from NOHRSC",
    secs: 12,
    map: "full",
    opt: { id: "snow-depth" },
    load: () => import("./Winter"),
  },
  {
    id: "snow-7d",
    group: "Winter Center",
    name: "Snow, Last 7 Days",
    kick: "Winter Center",
    title: "Snow, the Last 7 Days",
    sub: "Every inch that fell this week",
    secs: 12,
    map: "full",
    opt: { kind: "snow" },
    load: () => import("./SevenDay"),
  },
  {
    id: "rain-7d",
    group: "Flooding Outlook",
    name: "Rain, Last 7 Days",
    kick: "Flooding Outlook",
    title: "Rain, the Last 7 Days",
    sub: "Radar-estimated rainfall this week (MRMS)",
    secs: 12,
    map: "full",
    opt: { kind: "rain" },
    load: () => import("./SevenDay"),
  },
  {
    id: "daylight",
    group: "Daylight Tracker",
    name: "Daylight Tracker",
    kick: "Daylight Tracker",
    title: "Today's Daylight",
    sub: "Sunrise, sunset, the twilights and the year's curve",
    secs: 12,
    map: "none",
    load: () => import("./Daylight"),
  },
  ...(
    [
      ["hrrr", "HRRR", "refc"],
      ["gfs", "GFS", "mslp"],
      ["refs", "RRFS", "pm_refc"],
    ] as const
  ).map(([model, name, p]): SceneDef => ({
    id: `model-${model}`,
    group: "Model Runs",
    name: `${name} Model Run`,
    kick: "Model Runs",
    title: `${name} Model Run`,
    sub: "The newest run, played on fast",
    secs: 14,
    map: "full",
    opt: { model, p, cycle: "" },
    opts: [
      { key: "p", label: "Field", type: "field", model, def: p },
      { key: "cycle", label: "Run", type: "run", model, def: "" },
    ],
    load: () => import("./Models"),
  })),
  {
    id: "sounding-risk",
    group: "3D Soundings",
    name: "Sounding: Today's Highest Risk",
    kick: "3D Soundings",
    title: "Inside Today's Storm Setup",
    sub: "The sounding where SPC's risk is highest, at the hour storms should start",
    secs: 15,
    map: "none",
    heavy: true,
    opt: { mode: "risk", src: "hrrr" },
    opts: [
      {
        key: "src",
        label: "Data",
        type: "select",
        choices: [
          ["hrrr", "HRRR model"],
          ["raob", "Weather balloon"],
        ],
        def: "hrrr",
      },
    ],
    load: () => import("./Soundings"),
  },
  {
    id: "sounding-ad",
    group: "3D Soundings",
    name: "Sounding Ad: Any Place, Whole HRRR Run",
    kick: "SSWX Weather Center",
    title: "Immersive 3D Soundings",
    sub: "Every hour of the newest HRRR run",
    secs: 20,
    map: "none",
    heavy: true,
    opt: { mode: "ad", lat: 35.47, lon: -97.52, label: "Oklahoma City, OK" },
    opts: [
      {
        key: "label",
        label: "Place name",
        type: "text",
        def: "Oklahoma City, OK",
      },
      { key: "lat", label: "Latitude", type: "number", def: 35.47 },
      { key: "lon", label: "Longitude", type: "number", def: -97.52 },
    ],
    load: () => import("./Soundings"),
  },
  {
    id: "chase",
    group: "Storm Chasing",
    name: "Storm Chasing Outlook",
    kick: "Storm Chasing Outlook",
    title: "Today's Chase Targets",
    sub: "Where to go, what storms to expect, and how it could bust",
    secs: 15,
    map: "top",
    load: () => import("./Chase"),
  },
  ...(["weather", "academy", "studio"] as const).flatMap((brand, b) =>
    [0, 1, 2].map((k): SceneDef => ({
      id: `ad-${brand}-${k + 1}`,
      group: "Ads",
      name: `Ad: ${brand === "weather" ? "Weather Center" : brand === "academy" ? "Academy" : "Studio"} ${k + 1}`,
      kick: "Sponsored",
      title:
        brand === "weather"
          ? "SSWX Weather Center"
          : brand === "academy"
            ? "StormSync Academy"
            : "StormSync Studio",
      secs: 14,
      map: "none",
      opt: { ad: b * 3 + k },
      load: () => import("./Ad"),
    })),
  ),
];

/** Options a scene reads (set per scene id; the admin can override them). */
export function sceneOpt(
  id: string,
): Record<string, string | number | boolean> {
  const def = SCENE_BY_ID.get(id);
  if (def?.opt) return def.opt;
  const m = /^spc-d([123])-(cat|torn|hail|wind)(-i)?$/.exec(id);
  if (m) return { day: Number(m[1]), hazard: m[2], intensity: !!m[3] };
  const p = /^prob-d([1-8])$/.exec(id);
  if (p) return { day: Number(p[1]), prob: true };
  return {};
}

export const SCENE_BY_ID = new Map(SCENES.map((x) => [x.id, x]));

/**
 * The data a screen reads, fetched while the screen before it plays so it opens drawn
 * (Climate Extremes took seconds on a cold cache). Each URL must match the screen's own.
 */
export function sceneData(
  id: string,
  opt: Record<string, string | number | boolean>,
): string[] {
  if (/^(spc-d|prob-d)/.test(id))
    return [
      `/api/tv/spc?day=${Number(opt.day ?? 1)}&hazard=${opt.hazard ?? "cat"}&intensity=${opt.intensity ? 1 : 0}&prob=${opt.prob ? 1 : 0}`,
    ];
  if (id.startsWith("tracks-")) {
    const span = String(opt.span ?? "year");
    return [
      span === "year"
        ? `/api/history/tornadoes?year=${new Date().getFullYear()}`
        : `/api/history/tornadoes?days=${span}`,
    ];
  }
  if (id.startsWith("warnhist-"))
    return [
      `/api/history/warnings?days=${Math.min(30, Number(opt.days ?? 7))}`,
    ];
  const fixed: Record<string, string[]> = {
    warnings: ["/api/maps/geo?k=warnings", "/api/warnings"],
    score: ["/api/sswxcon"],
    outages: ["/api/outages"],
    fires: ["/api/fire/map?layer=fires"],
    "fires-top": ["/api/fire/map?layer=fires"],
    extremes: ["/api/tv/extremes"],
    season: ["/api/tv/season"],
    "climo-split": ["/api/climo/lightning?grid"],
    chase: ["/api/tv/chase"],
    "warn-reports": [
      "/api/maps/geo?k=warnings",
      "/api/warnings",
      "/api/reports?hours=24",
    ],
    mds: ["/api/spc/md"],
  };
  return fixed[id] ?? [];
}
