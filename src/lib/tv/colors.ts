import { pick, type Colors } from "@/lib/colors/pick";
import { HIGH_STEPS } from "@/lib/map/highs";
import { M_TO_FT, WAVE_RAMP } from "@/lib/map/seas";
import { SWING_COLD, SWING_WARM } from "@/lib/map/swing";

/**
 * Every color the Weather Center TV paints itself (Fix list #44, 3rd round): the frame, the
 * tickers, each screen's own colors, the widgets and the ads. Listed in Map & data colors and in
 * Admin → Weather Center TV → Colors; the TV reads them through `tvc`. Colors that come inside
 * pictures from NWS or NASA (satellite, winter impacts, snow totals, NASA layers) are not here:
 * their legends have to match the pictures.
 */
type E = readonly [key: string, label: string, def: string];
export const TV_GROUPS: {
  id: string;
  label: string;
  note?: string;
  entries: readonly E[];
}[] = [
  {
    id: "tv-frame",
    label: "TV · Frame, titles and tickers",
    note: "The TV's own look: gold accents and glows, the background, text, and the tickers' tags.",
    entries: [
      ["tv:gold", "Gold accent: titles, frames, glows", "#f5c86b"],
      ["tv:gold2", "Soft gold", "#d9b76f"],
      ["tv:ink", "Background", "#04060c"],
      ["tv:text", "Text", "#f4efe2"],
      ["tv:live", "Live dot by the screen's name", "#ff3b30"],
      ["tv:clear", "Ticker: All clear", "#4ade80"],
      ["tv:partners", "Ticker: Partners tag", "#59e0c2"],
      ["tv:breaking", "Ticker: Breaking tag", "#ff3b30"],
      ["tv:alert", "Ticker: a warning with no color of its own", "#f5c86b"],
      ["tv:muted", "Notes like No data right now", "#8a8f99"],
    ],
  },
  {
    id: "tv-extremes",
    label: "TV · Climate Extremes",
    entries: [
      ["tv:ext:hot", "Hottest now", "#ff7a3d"],
      ["tv:ext:cold", "Coldest now", "#7cc4ff"],
      ["tv:ext:gust", "Strongest wind", "#c27bff"],
      ["tv:ext:humid", "Most humid", "#59e0c2"],
      ["tv:ext:pressure", "Lowest pressure", "#f5c86b"],
      ["tv:rec:high", "Record high", "#ff7a3d"],
      ["tv:rec:warmLow", "Record warm low", "#ffb347"],
      ["tv:rec:low", "Record low", "#7cc4ff"],
      ["tv:rec:coldHigh", "Record cold high", "#9ab8ff"],
      ["tv:rec:rain", "Record rain", "#4cc9f0"],
      ["tv:rec:snow", "Record snow", "#e6f0ff"],
    ],
  },
  {
    id: "tv-ace",
    label: "TV · Hurricane season race",
    entries: [
      ["tv:ace:now", "This season", "#ffcc4d"],
      ["tv:ace:past", "Past seasons", "#4fa8ff"],
      ["tv:ace:avg", "Average season", "#9aa3b2"],
    ],
  },
  {
    id: "tv-wall",
    label: "TV · Supporter Wall (one color per plan)",
    entries: [
      ["tv:wall:vip", "VIP stars", "#ffd166"],
      ["tv:wall:advanced", "Advanced stars", "#ff7ab8"],
      ["tv:wall:chasers", "Storm Chasers stars", "#ff9a4d"],
      ["tv:wall:basic", "Basic stars", "#6fd3ff"],
      ["tv:wall:free", "Free stars", "#b8c4ff"],
      ["tv:wall:donors", "Donor stars", "#7dffb0"],
    ],
  },
  {
    id: "tv-flow",
    label: "TV · The Wind Right Now (calm to roaring)",
    entries: [
      ["tv:flow:0", "Calm (under 4 mph)", "#3a63ff"],
      ["tv:flow:1", "Light (4 to 9 mph)", "#27b4ff"],
      ["tv:flow:2", "Breezy (9 to 15 mph)", "#3fe0b4"],
      ["tv:flow:3", "Windy (15 to 22 mph)", "#e9ec55"],
      ["tv:flow:4", "Strong (22 to 30 mph)", "#ffa43a"],
      ["tv:flow:5", "Very strong (30 to 40 mph)", "#ff4a64"],
      ["tv:flow:6", "Roaring (40 mph and up)", "#ff55f0"],
      ["tv:flow:gust", "Strongest gust glow", "#ffcf70"],
    ],
  },
  {
    id: "tv-stripes",
    label: "TV · Warming stripes (coolest to warmest)",
    entries: [
      ["tv:stripes:0", "Step 1 of 16", "#08306b"],
      ["tv:stripes:1", "Step 2 of 16", "#08519c"],
      ["tv:stripes:2", "Step 3 of 16", "#2171b5"],
      ["tv:stripes:3", "Step 4 of 16", "#4292c6"],
      ["tv:stripes:4", "Step 5 of 16", "#6baed6"],
      ["tv:stripes:5", "Step 6 of 16", "#9ecae1"],
      ["tv:stripes:6", "Step 7 of 16", "#c6dbef"],
      ["tv:stripes:7", "Step 8 of 16", "#deebf7"],
      ["tv:stripes:8", "Step 9 of 16", "#fee0d2"],
      ["tv:stripes:9", "Step 10 of 16", "#fcbba1"],
      ["tv:stripes:10", "Step 11 of 16", "#fc9272"],
      ["tv:stripes:11", "Step 12 of 16", "#fb6a4a"],
      ["tv:stripes:12", "Step 13 of 16", "#ef3b2c"],
      ["tv:stripes:13", "Step 14 of 16", "#cb181d"],
      ["tv:stripes:14", "Step 15 of 16", "#a50f15"],
      ["tv:stripes:15", "Step 16 of 16", "#67000d"],
    ],
  },
  {
    id: "tv-season",
    label: "TV · Season so far",
    entries: [
      ["tv:season:neutral", "Near normal", "#f5c86b"],
      ["tv:season:up", "Above normal", "#ff7a3d"],
      ["tv:season:down", "Below normal", "#7cc4ff"],
      ["tv:season:hot", "Far above normal", "#ff3b6b"],
    ],
  },
  {
    id: "tv-daylight",
    label: "TV · Daylight",
    entries: [
      ["tv:sun:rise", "Sunrise", "#f5c86b"],
      ["tv:sun:set", "Sunset", "#ff7a3d"],
      ["tv:sun:noon", "Solar noon", "#fff3c4"],
      ["tv:sun:dawn", "First light", "#7cc4ff"],
      ["tv:sun:dusk", "Last light", "#9a8cff"],
      ["tv:sun:dark", "Dark sky", "#5b4bd6"],
    ],
  },
  {
    id: "tv-screens",
    label: "TV · Globes, chases, outlooks and maps",
    entries: [
      ["tv:wind:1", "Jet stream globe: slowest winds", "#4cc9f0"],
      ["tv:wind:2", "Jet stream globe: light", "#90e0ef"],
      ["tv:wind:3", "Jet stream globe: moderate", "#f5c86b"],
      ["tv:wind:4", "Jet stream globe: strong", "#ff7a3d"],
      ["tv:wind:5", "Jet stream globe: strongest", "#ff3b6b"],
      ["tv:chase:1", "Chase targets: first", "#f5c86b"],
      ["tv:chase:2", "Chase targets: second", "#59e0c2"],
      ["tv:md", "Mesoscale discussions: outline", "#5ac8fa"],
      ["tv:md:watch", "Mesoscale discussions: watch likely", "#ff7a3d"],
      [
        "tv:spc:tstm",
        "SPC outlook: general thunder (brighter on TV)",
        "#9be3a6",
      ],
      ["tv:land", "Drawn U.S. map: land", "#0c1020"],
      ["tv:line", "Seven day chart: line", "#ffffff"],
      ["tv:outline", "Fire dots: outline", "#000000"],
    ],
  },
  {
    id: "tv-climo",
    label: "TV · Lightning per year (climatology screen)",
    note: "Flashes per square kilometer a year, low to high.",
    entries: [
      ["tv:climo:1", "0.5 flashes", "#1b2a6b"],
      ["tv:climo:2", "2 flashes", "#2f6bff"],
      ["tv:climo:3", "5 flashes", "#22d3ee"],
      ["tv:climo:4", "10 flashes", "#a3e635"],
      ["tv:climo:5", "20 flashes", "#facc15"],
      ["tv:climo:6", "35 flashes", "#fb923c"],
      ["tv:climo:7", "50 flashes and up", "#f43f5e"],
    ],
  },
  {
    id: "tv-widgets",
    label: "TV · Widgets",
    entries: [
      ["tv:w:snow", "City snowfall totals", "#bfe3ff"],
      ["tv:w:up", "SSWXCon trend rising", "#ff7a3d"],
      ["tv:w:down", "SSWXCon trend falling", "#4ade80"],
      ["tv:w:cat:0", "Region outlook: thunder", "#6ee7a0"],
      ["tv:w:cat:1", "Region outlook: marginal", "#83ebf2"],
      ["tv:w:cat:2", "Region outlook: slight", "#6395ee"],
      ["tv:w:cat:3", "Region outlook: enhanced", "#3b4fd8"],
      ["tv:w:cat:4", "Region outlook: moderate", "#9b30ff"],
      ["tv:w:cat:5", "Region outlook: high", "#ccccff"],
      ["tv:w:lv:0", "Earth events: level 0", "#64748b"],
      ["tv:w:lv:1", "Earth events: level 1", "#4ade80"],
      ["tv:w:lv:2", "Earth events: level 2", "#facc15"],
      ["tv:w:lv:3", "Earth events: level 3", "#fb923c"],
      ["tv:w:lv:4", "Earth events: level 4", "#ef4444"],
      ["tv:w:lv:5", "Earth events: level 5", "#d946ef"],
      ["tv:w:moon", "Sky calendar: moon phases", "#e6edf7"],
      ["tv:w:meteor", "Sky calendar: meteor showers", "#a78bfa"],
      ["tv:w:season", "Sky calendar: solstices and equinoxes", "#f5c86b"],
    ],
  },
  {
    id: "tv-social",
    label: "TV · Jay's Social Corner screens",
    note: "The tropical, daily brief, air, mosquito, astronomy and fall color screens.",
    entries: [
      ["tv:trop:ai", "Tropical: Google DeepMind track", "#5ee6ff"],
      ["tv:trop:nhc", "Tropical: NHC official forecast track", "#f5c86b"],
      ["tv:trop:best", "Tropical: where the storm really went", "#ffffff"],
      ["tv:trop:mean", "Tropical: ensemble mean", "#ffffff"],
      ["tv:trop:fcst", "Tropical: forecast track", "#e8eefc"],
      ["tv:soc:blue", "Tiles: blue", "#5b9dd9"],
      ["tv:soc:orange", "Tiles: orange", "#e0954e"],
      ["tv:soc:red", "Tiles: red", "#d9454f"],
      ["tv:soc:teal", "Tiles: teal", "#59e0c2"],
      ["tv:soc:violet", "Tiles: violet", "#c13ad9"],
      ["tv:pollen:0", "Pollen: none", "#3a3f55"],
      ["tv:pollen:1", "Pollen: very low", "#5fd36b"],
      ["tv:pollen:2", "Pollen: low", "#a3e635"],
      ["tv:pollen:3", "Pollen: moderate", "#f2e05a"],
      ["tv:pollen:4", "Pollen: high", "#f59b3d"],
      ["tv:pollen:5", "Pollen: very high", "#e8463b"],
      ["tv:brief:rain", "Daily brief: rain", "#4cc9f0"],
      ["tv:brief:hot", "Daily brief: high", "#ff7a3d"],
      ["tv:brief:cold", "Daily brief: low", "#7cc4ff"],
      ["tv:brief:wind", "Daily brief: wind", "#59e0c2"],
      ["tv:fall:fresh", "Fall color: just turned", "#b6d94c"],
      ["tv:fall:mid", "Fall color: a few weeks in", "#f0a030"],
      ["tv:fall:late", "Fall color: six weeks or more", "#c4301c"],
      ["tv:astro:moon", "Astronomy: moon glow", "#cdd6ff"],
      ["tv:astro:sun", "Astronomy: sun", "#f5c86b"],
      ["tv:astro:dark", "Astronomy: dark sky window", "#5b4bd6"],
    ],
  },
  {
    id: "tv-video",
    label: "TV · Social videos",
    note: "Jay's Social Corner videos: the spotlight on a state or region, the timeline chip and the call-outs.",
    entries: [
      ["tv:vid:edge", "Videos: spotlight outline", "#f5c86b"],
      ["tv:vid:dim", "Videos: dimmed ground outside the spotlight", "#03050a"],
      ["tv:vid:county", "Videos: county lines", "#ffffff"],
      ["tv:vid:panel", "Videos: chip and call-out background", "#05080f"],
      ["tv:vid:total", "Videos: storm total highlight", "#ffe27a"],
      [
        "tv:vid:pds",
        "Videos: PDS, destructive and emergency warnings",
        "#ff4fd8",
      ],
    ],
  },
  {
    id: "tv-video-reports",
    label: "TV · Social videos: storm reports",
    note: "The Yesterday video: a dot for each report, by kind.",
    entries: [
      ["tv:vr:tornado", "Reports: tornado", "#ff3b30"],
      ["tv:vr:hail", "Reports: hail", "#3ddc84"],
      ["tv:vr:wind", "Reports: damaging wind", "#4cc9f0"],
      ["tv:vr:flood", "Reports: flooding", "#2dd4bf"],
      ["tv:vr:snow", "Reports: snow and ice", "#cfe6ff"],
      ["tv:vr:other", "Reports: other", "#a3a9b8"],
    ],
  },
  {
    id: "tv-video-season",
    label: "TV · Social videos: tornado season",
    note: "The tornado season videos: each track and bar by strength.",
    entries: [
      ["tv:vs:ef0", "Season: EF0 and unrated", "#4cc9f0"],
      ["tv:vs:ef1", "Season: EF1", "#ffd166"],
      ["tv:vs:ef2", "Season: EF2", "#ff9f1c"],
      ["tv:vs:ef3", "Season: EF3", "#ff453a"],
      ["tv:vs:ef4", "Season: EF4 and EF5", "#ff2bd6"],
    ],
  },
  {
    id: "tv-video-warning",
    label: "TV · Social videos: breaking warning",
    note: "The Breaking Warning Card: the red banner and the call to action.",
    entries: [
      ["tv:vw:breaking", "Warning card: breaking banner", "#e8212b"],
      ["tv:vw:action", "Warning card: call to action", "#ff4d4d"],
    ],
  },
  {
    id: "tv-video-river",
    label: "TV · Social videos: river crest",
    note: "The River Crest Wave video: the water under a gauge that is below flood stage (above it, the flood category colors under Rivers apply).",
    entries: [["tv:vc:water", "River crest: calm water", "#38bdf8"]],
  },
  {
    id: "tv-video-chase",
    label: "TV · Social videos: chase check",
    note: 'The Storm Chasing Outlook "How close was it?" video: each target and its 50 mile ring, the storm reports by kind, the warnings by kind, the damage survey tracks, and the verdict\'s hit and miss colors.',
    entries: [
      ["tv:cv:t1", "Chase check: first target and its ring", "#f5c86b"],
      ["tv:cv:t2", "Chase check: second target and its ring", "#59e0c2"],
      ["tv:cv:tor", "Chase check: tornado reports", "#ef4444"],
      ["tv:cv:wind", "Chase check: wind reports", "#c084fc"],
      ["tv:cv:hail", "Chase check: hail reports", "#e8bb4d"],
      ["tv:cv:wTO", "Chase check: tornado warnings", "#5b5ea6"],
      ["tv:cv:wSV", "Chase check: severe thunderstorm warnings", "#ffa500"],
      ["tv:cv:wFF", "Chase check: flash flood warnings", "#00a860"],
      ["tv:cv:survey", "Chase check: surveyed tornado tracks", "#ff4fd8"],
      ["tv:cv:hit", "Chase check: low bust odds", "#4ade80"],
      ["tv:cv:miss", "Chase check: high bust odds, still coming in", "#f87171"],
    ],
  },
  {
    id: "tv-video-jet",
    label: "TV · Social videos: jet stream ribbon",
    note: "The Jet Stream Ribbon video: the ribbon's color by wind speed (the streaks are a lighter shade of the same) and the \"storms ride here\" call out. The severe areas are SPC's own colors.",
    entries: [
      ["tv:jet:0", "Jet ribbon: 60 kt", "#1d4ed8"],
      ["tv:jet:1", "Jet ribbon: 80 kt", "#0ea5e9"],
      ["tv:jet:2", "Jet ribbon: 100 kt", "#22d3ee"],
      ["tv:jet:3", "Jet ribbon: 120 kt", "#a7f3d0"],
      ["tv:jet:4", "Jet ribbon: 140 kt", "#fff7c2"],
      ["tv:jet:5", "Jet ribbon: 160 kt", "#f9a8d4"],
      ["tv:jet:6", "Jet ribbon: 180 kt", "#e879f9"],
      ["tv:jet:ride", "Jet ribbon: storms ride here", "#ffb020"],
    ],
  },
  {
    id: "tv-video-moist",
    label: "TV · Social videos: Gulf moisture return",
    note: "The Gulf Moisture Return video: the dew point colors from 50 °F up, the glowing 60 °F line, and the call out on a city as the moisture arrives.",
    entries: [
      ["tv:moist:0", "Moisture: 50 °F dew point", "#6b4a2b"],
      ["tv:moist:1", "Moisture: 55 °F dew point", "#b7791f"],
      ["tv:moist:2", "Moisture: 60 °F dew point", "#84cc16"],
      ["tv:moist:3", "Moisture: 65 °F dew point", "#10b981"],
      ["tv:moist:4", "Moisture: 70 °F dew point", "#06b6d4"],
      ["tv:moist:5", "Moisture: 75 °F dew point", "#3b82f6"],
      ["tv:moist:line", "Moisture: the 60 °F line", "#d9ff5a"],
      ["tv:moist:arrive", "Moisture: city call out", "#5eead4"],
    ],
  },
  {
    id: "tv-video-smoke",
    label: "TV · Social videos: wildfire smoke drift",
    note: "The Wildfire Smoke Drift video: the smoke colors from a light haze (2 µg/m³) to thick smoke (200), the fire embers, and the six AQI category colors on the city call outs and the worst air card.",
    entries: [
      ["tv:smoke:0", "Smoke: 2 µg/m³", "#8f8b86"],
      ["tv:smoke:1", "Smoke: 5 µg/m³", "#b9a88c"],
      ["tv:smoke:2", "Smoke: 12 µg/m³", "#d9a441"],
      ["tv:smoke:3", "Smoke: 35 µg/m³", "#ef7d32"],
      ["tv:smoke:4", "Smoke: 80 µg/m³", "#d83a2b"],
      ["tv:smoke:5", "Smoke: 200 µg/m³", "#8e2a8c"],
      ["tv:smoke:fire", "Smoke: fire ember", "#ff7a1a"],
      ["tv:smoke:aqi0", "Smoke AQI: good", "#5fd36b"],
      ["tv:smoke:aqi1", "Smoke AQI: moderate", "#f2e05a"],
      ["tv:smoke:aqi2", "Smoke AQI: unhealthy for sensitive groups", "#f59b3d"],
      ["tv:smoke:aqi3", "Smoke AQI: unhealthy", "#e8463b"],
      ["tv:smoke:aqi4", "Smoke AQI: very unhealthy", "#b46ae0"],
      ["tv:smoke:aqi5", "Smoke AQI: hazardous", "#c2384f"],
    ],
  },
  {
    id: "tv-video-cone",
    label: "TV · Social videos: hurricane track and cone",
    note: "The Hurricane Track and Cone video: the check mark colors for a forecast point that landed inside or outside the cone. The storm and cone colors are the Tropical ones.",
    entries: [
      ["tv:hc:in", "Hurricane cone: forecast point inside", "#3ddc84"],
      ["tv:hc:out", "Hurricane cone: forecast point outside", "#ff6b4a"],
    ],
  },
  {
    id: "tv-video-verify",
    label: "TV · Social videos: forecast vs reality",
    note: "The Forecast vs Reality video: the verdict word's color (how well the outlook caught the day's severe reports) and the ring on a report that fell outside every risk area. Report dots use the Reports colors.",
    entries: [
      ["tv:vf:great", "Forecast vs reality: nailed it", "#3ddc84"],
      ["tv:vf:good", "Forecast vs reality: solid call", "#a3e635"],
      ["tv:vf:mixed", "Forecast vs reality: partly caught", "#ffd166"],
      ["tv:vf:bad", "Forecast vs reality: mostly missed", "#ff6b4a"],
      ["tv:vf:quiet", "Forecast vs reality: quiet, as forecast", "#7dd3fc"],
      [
        "tv:vf:outside",
        "Forecast vs reality: report outside every risk area",
        "#ffffff",
      ],
    ],
  },
  {
    id: "tv-video-lightning",
    label: "TV · Social videos: lightning night",
    note: "The Lightning Night video: the flash of a strike, and the color of the night's rating (quiet, active, busy, electric). The glow of the strikes themselves uses the Lightning colors.",
    entries: [
      ["tv:vl:flash", "Lightning night: strike flash", "#d6ecff"],
      ["tv:vl:quiet", "Lightning night: quiet", "#7dd3fc"],
      ["tv:vl:active", "Lightning night: active", "#ffd166"],
      ["tv:vl:busy", "Lightning night: busy", "#fb923c"],
      ["tv:vl:electric", "Lightning night: electric", "#e879f9"],
    ],
  },
  {
    id: "tv-video-otd",
    label: "TV · Social videos: on this day storm",
    note: "The On This Day Storm video: the year on its timeline once it lands, and the dots for wind and hail reports. Tornado tracks use the Season EF colors, a hurricane's path the Tropical Outlook strength colors.",
    entries: [
      ["tv:vo:year", "On this day: the event's year", "#ffd166"],
      ["tv:vo:wind", "On this day: wind report", "#7dd3fc"],
      ["tv:vo:hail", "On this day: hail report", "#c4b5fd"],
    ],
  },
  {
    id: "tv-video-outbreak",
    label: "TV · Social videos: outbreak day",
    note: "The Outbreak Track Draw-On video: the highlight color of the day's toll. The tracks use the Season EF colors.",
    entries: [["tv:vb:gold", "Outbreak day: toll highlight", "#ffd166"]],
  },
  {
    id: "tv-waves",
    label: "TV · Wave height",
    note: "The wave forecast video: significant wave height, low to high.",
    entries: WAVE_RAMP.map(([m, c], i): E => [
      `tv:wave:${i}`,
      `Waves ${Math.round(m * M_TO_FT)} ft and up`,
      c,
    ]),
  },
  {
    id: "tv-swing",
    label: "TV · Temperature swing",
    note: "The temperature swing video: how many degrees colder or warmer than the same time on the first day.",
    entries: [
      ...SWING_COLD.map(([d, c], i): E => [
        `tv:swing:cold:${i}`,
        `Colder by ${d}° or more`,
        c,
      ]),
      ...SWING_WARM.map(([d, c], i): E => [
        `tv:swing:warm:${i}`,
        `Warmer by ${d}° or more`,
        c,
      ]),
    ],
  },
  {
    id: "tv-highs",
    label: "TV · The week's highs",
    note: "The week's highs video: the forecast high for each day, cold to hot.",
    entries: HIGH_STEPS.map(([f, c], i): E => [
      `tv:highs:${i}`,
      `Highs ${f}° and up`,
      c,
    ]),
  },
  {
    id: "tv-motion",
    label: "TV · Transitions and ads",
    entries: [
      ["tv:fx:1", "Transition color 1", "#c27bff"],
      ["tv:fx:2", "Transition color 2", "#2f9bff"],
      ["tv:fx:3", "Transition color 3", "#59e0c2"],
      ["tv:fx:4", "Transition color 4", "#f5c86b"],
      ["tv:fx:5", "Transition color 5", "#ff9a3d"],
      ["tv:fx:6", "Transition color 6", "#ff3b6b"],
      ["tv:ad:weather", "Weather Center ads: accent", "#f5c86b"],
      ["tv:ad:weather2", "Weather Center ads: second accent", "#4cc9f0"],
      ["tv:ad:academy", "Academy ads: accent", "#f0c14b"],
      ["tv:ad:academy2", "Academy ads: second accent", "#a78bfa"],
      ["tv:ad:studio", "Studio ads: accent", "#e0b45a"],
      ["tv:ad:studio2", "Studio ads: second accent", "#c084fc"],
    ],
  },
];

const DEF = new Map<string, string>(
  TV_GROUPS.flatMap((g) => g.entries.map(([k, , d]) => [k, d] as const)),
);
/** A TV color: the owner's override, or its default. */
export const tvc = (colors: Colors, key: string) =>
  pick(colors, key, DEF.get(key) ?? "#ffffff");

/** The frame's CSS variables from the owner's colors (set on the TV's root). */
export function tvVars(colors: Colors): Record<string, string> {
  return {
    "--gold": tvc(colors, "tv:gold"),
    "--gold2": tvc(colors, "tv:gold2"),
    "--ink": tvc(colors, "tv:ink"),
    "--tv-text": tvc(colors, "tv:text"),
    "--tv-live": tvc(colors, "tv:live"),
    "--tv-clear": tvc(colors, "tv:clear"),
    "--tv-partners": tvc(colors, "tv:partners"),
    "--tv-breaking": tvc(colors, "tv:breaking"),
    "--tv-muted": tvc(colors, "tv:muted"),
    ...Object.fromEntries(
      [1, 2, 3, 4, 5, 6].map((n) => [
        `--tv-fx-${n}`,
        tvc(colors, `tv:fx:${n}`),
      ]),
    ),
  };
}
