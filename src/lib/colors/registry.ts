/**
 * Every data color an admin can change, with its default. Keys are stable:
 * an override is stored by key in app_config "color_overrides" and applied
 * wherever the color is drawn. Theme colors are not here (a theme is a token
 * swap); these are the meanings painted on maps and charts.
 */
import { EARTH_KINDS, EARTH_LEVELS } from "@/lib/earth/colors";
import { DROUGHT, ERO_COLORS, QPF_SCALE, RAMP } from "@/lib/map/products";
import { PASTEL } from "@/lib/ingredients/calc";
import { HAZ, HAZARDS, RISK } from "@/lib/timing/calc";
import { KIND } from "@/lib/warnings/reports";
import type { Colors } from "./pick";
import { HER_COLORS } from "@/lib/brief/herColors";
import { TV_GROUPS } from "@/lib/tv/colors";
import { LOOKS, PARTS } from "@/lib/newsroom/looks";
import { LIVING_COLORS } from "@/features/living/scales";
import { BANDS } from "@/lib/sswxcon/score";
import { WORDLE_COLORS } from "@/lib/weatherdle/colors";
import { EXTREME_COLORS } from "@/lib/extremes/colors";
import {
  COLOR as WARN,
  TAG_COLOR,
  TAG_LABEL,
  WARN_TAGS,
} from "@/lib/warnings/style";
import { RARITY } from "@/lib/badges";
import { KINDS as WARN_FX } from "@/lib/warnfx";
import { GAUGE_LEVELS } from "@/lib/rivers/style";
import { SHELTER_COLORS } from "@/lib/disaster/style";
import { SND_BANDS, SND_LINES } from "@/lib/soundings/style";
import { SKY_BANDS, SKY_APERTURE } from "@/lib/sky/score";
import { SCALES } from "@/lib/models/params";
import { PAT_COLORS } from "@/lib/patterns/style";
import { ASTRO_LINES } from "@/lib/sky/style";
import { SAT_COLORS } from "@/lib/sky/satStyle";
import { FARM_COLORS } from "@/lib/farm/style";
import { AURORA_LINES, AURORA_RAMP, KP_SCALE } from "@/lib/aurora/style";
import { LT_BANDS } from "@/lib/lightning/style";
import { CLIMO_LIGHT, CLIMO_LINES, CLIMO_RAMP } from "@/lib/climo/style";
import { COMPARE } from "@/lib/radar/compare";
import { NOAA_SCALES } from "@/lib/radar/noaa";
import { STORM_RAMP } from "@/lib/radar/storms";
import { BANDS as CHASE_BANDS, CHASE_ALT } from "@/lib/chase/score";
import {
  BLIND_BANDS,
  BLIND_LOST,
  COAST_BANDS,
  OUTBREAK_BANDS,
  RI_BANDS,
  TOA_BANDS,
  FIELD_BANDS,
  BOUND_POINTS,
  FIRST_TIME_BANDS,
  PROB_BANDS,
  OUTDOOR_BANDS,
  OUTMAP_BANDS,
  PYRO_BINS,
  SURGE_BANDS,
  TOR_BINS,
} from "@/lib/engines/colors";
import {
  OBS_BANDS as WINTER_OBS,
  PROB as WINTER_PROB,
} from "@/lib/winter/style";
import {
  CC_STOPS,
  DEFAULTS as REPLAY,
  FOLD,
  RADAR_STOPS,
  VEL_STOPS,
} from "@/features/replay/palette";
import { CONTAIN, FIRE_LOOK, FIRE_RISK } from "@/lib/fire/style";
import { HAZ_KINDS, USDM } from "@/lib/hazards/style";
import { ROSTER } from "@/lib/tropical/atcf";
import { SYSTEM_COLORS } from "@/lib/systems/style";
import { COW_COLORS } from "@/lib/cow/style";
import { CARD_COLORS } from "@/lib/stormcard/style";
import { SD_COLORS } from "@/lib/models/showdown-style";
import { THERMAL_COLORS } from "@/lib/thermal/style";
import { HAIL_COLORS } from "@/lib/hail/style";
import { ALLEY_COLORS } from "@/lib/tornado/alleyStyle";
import { EARTH24_COLORS } from "@/lib/earth24/style";
import { LAKEFX_COLORS } from "@/lib/lakefx/style";
import { SPAG_COLORS } from "@/lib/spaghetti/style";
import { FIREGROW_COLORS } from "@/lib/firegrow/style";
import { CHASER_COLORS } from "@/lib/chasereplay/style";
import { PROB_RAMP, SPAG_FAMS } from "@/lib/tropical/spaghetti-colors";
import {
  CONE,
  INTENSITY,
  RISK as TROP_RISK,
  WATCH,
} from "@/lib/tropical/style";
import { KIND_TITLE, PROB_STEPS, SPC_PALETTES, type Kind } from "./spc";
import { MAP_GROUPS } from "@/features/map/styles/groups";
import { PULSE } from "@/lib/map/globes";
import { OUT_BANDS } from "@/lib/hazards/outages";
import { GLOFAS } from "@/lib/flood/glofas";

export type Entry = { key: string; label: string; def: string };
export type Group = {
  id: string;
  label: string;
  note?: string;
  entries: Entry[];
};

export { EF_COLORS } from "./ef";
import { EF_COLORS } from "./ef";

export const SSWX_PARTS: Record<string, string> = {
  tornado: "#ef4444",
  severe: "#f97316",
  tropical: "#a855f7",
  flood: "#38bdf8",
  winter: "#67e8f9",
  setup: "#4ade80",
  fire: "#fbbf24",
};

export const GROUPS: Group[] = [
  ...(Object.keys(SPC_PALETTES) as Kind[]).map((k) => ({
    id: `spc-${k}`,
    label: `SPC · ${KIND_TITLE[k]}`,
    entries: SPC_PALETTES[k].map((l, i) => ({
      key: `spc:${k}:${i}`,
      label: l.label,
      def: l.color,
    })),
  })),
  {
    id: "prob",
    label: "Severe probability scale",
    entries: PROB_STEPS.map((s) => ({
      key: `prob:${s.level}`,
      label: `${s.level} · ${s.label}`,
      def: s.color,
    })),
  },
  {
    id: "ef",
    label: "Tornado paths (EF scale)",
    note: "Severe Weather History",
    entries: Object.entries(EF_COLORS).map(([k, v]) => ({
      key: `ef:${k}`,
      label: k === "EFU" ? "Unrated" : k,
      def: v,
    })),
  },
  {
    id: "qpf",
    label: "WPC rainfall",
    entries: QPF_SCALE.map((s, i) => ({
      key: `qpf:${i}`,
      label: `${s.at}"`,
      def: s.color,
    })),
  },
  {
    id: "ero",
    label: "WPC excessive rainfall risk",
    entries: ERO_COLORS.map((s, i) => ({
      key: `ero:${i}`,
      label: s.label,
      def: s.color,
    })),
  },
  {
    id: "cpc",
    label: "CPC outlooks",
    entries: [
      ...(["above", "below", "wet", "dry"] as const).flatMap((n) =>
        RAMP[n].map((c, i) => ({
          key: `cpc:${n}:${i}`,
          label: `${{ above: "Warmer", below: "Colder", wet: "Wetter", dry: "Drier" }[n]} · step ${i + 1}`,
          def: c,
        })),
      ),
      { key: "cpc:normal", label: "Near normal", def: "#adb5bd" },
    ],
  },
  {
    id: "drought",
    label: "CPC drought outlook",
    entries: Object.entries(DROUGHT).map(([k, s]) => ({
      key: `drought:${k}`,
      label: s.label,
      def: s.color,
    })),
  },
  {
    id: "warnings",
    label: "Warnings map",
    note: "NWS standard colors by default",
    entries: Object.entries(WARN).map(([k, v]) => ({
      key: `warn:${k}`,
      label: k,
      def: v,
    })),
  },
  {
    id: "warnfx",
    label: "Warning map effects",
    note: "The glow inside tornado, severe thunderstorm and flash flood warnings. Pace, strength and the on and off switches are in the card below.",
    entries: WARN_FX.map((k) => ({
      key: `warnfx:${k.id}`,
      label: k.label,
      def: k.def,
    })),
  },
  {
    id: "warntags",
    label: "Warning outlines (impact tags)",
    note: "Severe Weather History · the strongest wording on each warning",
    entries: WARN_TAGS.map((t) => ({
      key: `warntag:${t}`,
      label: TAG_LABEL[t],
      def: TAG_COLOR[t],
    })),
  },
  {
    id: "reports",
    label: "Storm reports",
    entries: Object.entries(KIND).map(([k, v]) => ({
      key: `report:${k}`,
      label: v.label,
      def: v.color,
    })),
  },
  {
    id: "ingredients",
    label: "Storm ingredients & timing",
    note: "VIP's pastel ramp, benign to violent, plus wind and rotation",
    entries: Object.entries(PASTEL).map(([k, v]) => ({
      key: `ing:${k}`,
      label: k[0].toUpperCase() + k.slice(1),
      def: v,
    })),
  },
  {
    id: "timing",
    label: "Storm Timing Index",
    note: "Hazard lines and the six threat words",
    entries: [
      ...HAZARDS.map((k) => ({
        key: `timing:${k}`,
        label: HAZ[k].label,
        def: HAZ[k].color as string,
      })),
      ...RISK.map((r, i) => ({
        key: `timing:risk:${i}`,
        label: `Threat · ${r.label}`,
        def: r.color as string,
      })),
    ],
  },
  {
    id: "sswxcon",
    label: "SSWXCon",
    entries: [
      ...BANDS.map((b, i) => ({
        key: `sswx:band:${i}`,
        label: `Band · ${b.label}`,
        def: b.color,
      })),
      ...Object.entries(SSWX_PARTS).map(([k, v]) => ({
        key: `sswx:part:${k}`,
        label: `Part · ${k[0].toUpperCase()}${k.slice(1)}`,
        def: v,
      })),
    ],
  },
  {
    id: "tropical",
    label: "Tropical Outlook",
    note: "Storm strength, the forecast cone, outlook chances and coastal watches.",
    entries: [
      ...INTENSITY.map((t) => ({
        key: `trop:${t.key}`,
        label: t.label,
        def: t.color,
      })),
      { key: "trop:cone", label: "Forecast cone", def: CONE },
      ...Object.entries(TROP_RISK).map(([k, v]) => ({
        key: `trop:risk:${k}`,
        label: `Outlook chance · ${k[0].toUpperCase()}${k.slice(1)}`,
        def: v,
      })),
      ...Object.entries(WATCH).map(([k, v]) => ({
        key: `trop:ww:${k}`,
        label: v.label,
        def: v.color,
      })),
    ],
  },
  {
    id: "sevenday-rain",
    label: "7-day rain",
    note: "Flooding Outlook → Last 7 Days: the week's rain totals from light to extreme, the flood reports and the biggest total's ring.",
    entries: [
      ...["0.01″", "0.5″", "1″", "2″", "4″", "8″", "12″", "16″", "24″"].map(
        (l, i) => ({
          key: `seven:rain:${i}`,
          label: `Rain ${l}`,
          def: [
            "#0b3d5c",
            "#0f7ea3",
            "#19b3b0",
            "#3ccf74",
            "#e9dc4c",
            "#f7953a",
            "#ef4a4f",
            "#de46b8",
            "#f6c2ff",
          ][i],
        }),
      ),
      { key: "seven:report:flood", label: "Flood reports", def: "#58e1ff" },
      { key: "seven:max", label: "Biggest total ring", def: "#ffe08a" },
    ],
  },
  {
    id: "sevenday-snow",
    label: "7-day snow",
    note: "Winter Center → Last 7 Days: the week's snowfall from a dusting to deep mountain totals, and the snow reports.",
    entries: [
      ...["0.1″", "1″", "3″", "6″", "12″", "18″", "24″", "36″", "48″"].map(
        (l, i) => ({
          key: `seven:snow:${i}`,
          label: `Snow ${l}`,
          def: [
            "#22416f",
            "#2f78cf",
            "#57abf7",
            "#8b85f2",
            "#b65ce6",
            "#e04fb5",
            "#ff7fa9",
            "#ffd3ec",
            "#ffffff",
          ][i],
        }),
      ),
      { key: "seven:report:snow", label: "Snow reports", def: "#f4f8ff" },
    ],
  },
  {
    id: "trop-globe",
    label: "Hurricane history globe",
    note: "Tropical Outlook → History Globe: tracks by hemisphere, the picked storm, the Earth and its glow, the Places layer and Storm View. Strength uses the Tropical Outlook colors.",
    entries: [
      {
        key: "trop:globe:north",
        label: "Tracks · Northern Hemisphere",
        def: "#ff9a5a",
      },
      {
        key: "trop:globe:south",
        label: "Tracks · Southern Hemisphere",
        def: "#6cb6ff",
      },
      { key: "trop:globe:pick", label: "Picked storm glow", def: "#ffe08a" },
      { key: "trop:globe:land", label: "Land", def: "#1d2230" },
      { key: "trop:globe:ocean", label: "Ocean", def: "#090c14" },
      { key: "trop:globe:coast", label: "Coastlines and grid", def: "#4a5370" },
      { key: "trop:globe:glow", label: "Atmosphere glow", def: "#3d6bd6" },
      { key: "trop:globe:equator", label: "Equator", def: "#8fb3ff" },
      {
        key: "trop:globe:border",
        label: "Places · country borders",
        def: "#9fb1d9",
      },
      {
        key: "trop:globe:state-line",
        label: "Places · state and province lines",
        def: "#6f7fa6",
      },
      {
        key: "trop:globe:place-country",
        label: "Places · country names",
        def: "#d7e0f5",
      },
      {
        key: "trop:globe:place-state",
        label: "Places · state and province names",
        def: "#9eabcb",
      },
      {
        key: "trop:globe:place-town",
        label: "Places · city names",
        def: "#f4f6ff",
      },
      {
        key: "trop:globe:wind",
        label: "Storm View · wind field",
        def: "#7fd8ff",
      },
      {
        key: "trop:globe:impact",
        label: "Storm View · land the winds touched",
        def: "#4fe0ff",
      },
    ],
  },
  {
    id: "chaser",
    label: "Storm Chase Replay",
    note: "The route and car, the tornado tracks and the intercept rings on the Storm Chase Replay videos.",
    entries: CHASER_COLORS.map((c) => ({
      key: c.key,
      label: c.label,
      def: c.def,
    })),
  },
  {
    id: "firegrow",
    label: "Wildfire Growth Map",
    note: "The active front, the burn scar and the official perimeter on the Wildfire Growth Map video.",
    entries: FIREGROW_COLORS.map((c) => ({
      key: c.key,
      label: c.label,
      def: c.def,
    })),
  },
  {
    id: "spag",
    label: "Spaghetti Storm Track",
    note: "The member line colors, the consensus track and its ribbon on the Spaghetti Storm Track video.",
    entries: SPAG_COLORS.map((c) => ({
      key: c.key,
      label: c.label,
      def: c.def,
    })),
  },
  {
    id: "lakefx",
    label: "Lake Effect From Space",
    note: "The snow total bars and the lake and air temperature card on the Lake Effect From Space video.",
    entries: LAKEFX_COLORS.map((c) => ({
      key: c.key,
      label: c.label,
      def: c.def,
    })),
  },
  {
    id: "earth24",
    label: "Earth in 24 Hours",
    note: "The night side shade, the glowing day and night line and the lightning dots on the Earth in 24 Hours globe.",
    entries: EARTH24_COLORS.map((c) => ({
      key: c.key,
      label: c.label,
      def: c.def,
    })),
  },
  {
    id: "talley",
    label: "Tornado Alley Through the Year",
    note: 'The weekly tornado odds ramp, the hot zone, your state\'s outline and the "we are here" marker on the Tornado Alley Through the Year video.',
    entries: ALLEY_COLORS.map((c) => ({
      key: c.key,
      label: c.label,
      def: c.def,
    })),
  },
  {
    id: "hail",
    label: "Hail Swath Reveal",
    note: "The swath colors by hail size, the report pins and the glow of each new hour on the Hail Swath Reveal video.",
    entries: HAIL_COLORS.map((c) => ({
      key: c.key,
      label: c.label,
      def: c.def,
    })),
  },
  {
    id: "thermal",
    label: "Polar Plunge and Heat Dome",
    note: "The cold air colors and streamlines on the Polar Plunge globe and the heat colors of the Heat Dome.",
    entries: THERMAL_COLORS.map((c) => ({
      key: c.key,
      label: c.label,
      def: c.def,
    })),
  },
  {
    id: "showdown",
    label: "Model Showdown",
    note: "The rain and snow levels every model panel shares, the corner colors and the state lines.",
    entries: SD_COLORS.map((c) => ({ key: c.key, label: c.label, def: c.def })),
  },
  {
    id: "stormcard",
    label: "Storm of the Day Card",
    note: "Card frames by rarity, the report dots and the storm track.",
    entries: CARD_COLORS.map((c) => ({
      key: c.key,
      label: c.label,
      def: c.def,
    })),
  },
  {
    id: "cow",
    label: "Warning Scorecard",
    note: "Office dots by tornado warning lead time and the POD, FAR and lead charts.",
    entries: COW_COLORS.map((c) => ({
      key: c.key,
      label: c.label,
      def: c.def,
    })),
  },
  {
    id: "systems",
    label: "Storm Systems",
    note: "Fronts, highs and lows, model tracks and the bomb flag on the Storm Systems Tracker.",
    entries: SYSTEM_COLORS.map((c) => ({
      key: c.key,
      label: c.label,
      def: c.def,
    })),
  },
  {
    id: "models",
    label: "Tropical models",
    note: "Each model's track on Tropical Outlook's Model Tracks.",
    entries: ROSTER.map((m) => ({
      key: `model:${m.tech}`,
      label: m.name,
      def: m.color,
    })),
  },
  {
    id: "spaghetti",
    label: "Model spaghetti",
    note: "Tropical Outlook → Model Tracks → Spaghetti: ensemble member lines and the chance the center passes within 75 miles.",
    entries: [
      ...SPAG_FAMS.map((f) => ({ key: f.key, label: f.long, def: f.def })),
      ...PROB_RAMP.map((r) => ({
        key: r.key,
        label: `${r.v}% chance`,
        def: r.def,
      })),
    ],
  },
  {
    id: "usdm",
    label: "US Drought Monitor",
    note: "The weekly drought categories on Hazards & Droughts.",
    entries: USDM.map((d, i) => ({
      key: `usdm:${i}`,
      label: `${d.code} · ${d.label}`,
      def: d.color,
    })),
  },
  {
    id: "hazards",
    label: "Hazards outlook",
    note: "CPC's 3–7 and 8–14 day hazards on Hazards & Droughts.",
    entries: Object.entries(HAZ_KINDS).map(([k, v]) => ({
      key: `haz:${k}`,
      label: v.label,
      def: v.color,
    })),
  },
  {
    id: "fire",
    label: "Fire Weather",
    note: "SPC fire outlook areas and wildfire dots by containment.",
    entries: [
      ...Object.entries(FIRE_RISK).map(([k, v]) => ({
        key: `fire:${k}`,
        label: v.label,
        def: v.color,
      })),
      ...CONTAIN.map((c) => ({
        key: `fire:contain:${c.key}`,
        label: c.label,
        def: c.color,
      })),
      ...FIRE_LOOK.map((c) => ({
        key: `fire:look:${c.key}`,
        label: c.label,
        def: c.color,
      })),
    ],
  },
  {
    id: "her-brief",
    label: "Her Daily Brief",
    note: "Andrea's morning picture and clip in Admin → Her Daily Brief.",
    entries: HER_COLORS.map((c) => ({
      key: `her:${c.key}`,
      label: c.label,
      def: c.color,
    })),
  },
  {
    id: "winter",
    label: "Winter odds",
    note: "WPC's odds of heavy snow or ice on the Winter Center.",
    entries: [
      ...WINTER_PROB.map((p, i) => ({
        key: `winter:prob:${i + 1}`,
        label: p.label,
        def: p.color,
      })),
      ...WINTER_OBS.map((b, i) => ({
        key: `winter:obs:${i}`,
        label: `Observed ${b.label}`,
        def: b.color,
      })),
    ],
  },
  {
    id: "chase",
    label: "Chase score",
    note: "The Storm Chasing Outlook's score bands.",
    entries: [
      ...CHASE_BANDS.map((b, i) => ({
        key: `chase:band:${i}`,
        label: `${b.min}+ · ${b.label}`,
        def: b.color,
      })),
      { key: "chase:alt", label: "Second target", def: CHASE_ALT },
    ],
  },
  {
    id: "engine-tor",
    label: "ProbTor",
    note: "Extras → Weather Engines: tornado chance cones by probability.",
    entries: TOR_BINS.map((b, i) => ({
      key: `engine:tor:${i}`,
      label: b.label,
      def: b.color,
    })),
  },
  {
    id: "engine-surge",
    label: "Lightning Surge Detector",
    note: "Extras → Weather Engines: storm outlines by lightning trend.",
    entries: SURGE_BANDS.map((b, i) => ({
      key: `engine:surge:${i}`,
      label: b.label,
      def: b.color,
    })),
  },
  {
    id: "earth-watch",
    label: "Earth Watch",
    note: "The globe's event types and severity levels.",
    entries: [
      ...EARTH_KINDS.map((k) => ({
        key: `earth:kind:${k.id}`,
        label: k.label,
        def: k.color,
      })),
      ...EARTH_LEVELS.map((l, i) => ({
        key: `earth:level:${i + 1}`,
        label: `Level ${i + 1}: ${l.label}`,
        def: l.color,
      })),
    ],
  },
  {
    id: "engine-outbreak",
    label: "Outbreak Size Forecast",
    note: "Extras → Weather Engines: SPC tornado chance areas and the outcome bars.",
    entries: OUTBREAK_BANDS.map((b, i) => ({
      key: `engine:outbreak:${i}`,
      label: b.label,
      def: b.color,
    })),
  },
  {
    id: "engine-ri",
    label: "Rapid Intensification",
    note: "Extras → Weather Engines: RI levels and how favorable the track ahead is.",
    entries: RI_BANDS.map((b, i) => ({
      key: `engine:ri:${i}`,
      label: b.label,
      def: b.color,
    })),
  },
  {
    id: "engine-coast",
    label: "Coastal Impact",
    note: "Extras → Weather Engines: storm surge odds and tropical-storm wind arrival.",
    entries: [
      ...COAST_BANDS.map((b, i) => ({
        key: `engine:coast:${i}`,
        label: `Surge chance ${b.label}`,
        def: b.color,
      })),
      ...TOA_BANDS.map((b, i) => ({
        key: `engine:toa:${i}`,
        label: `Winds arrive ${b.label}`,
        def: b.color,
      })),
    ],
  },
  {
    id: "engine-blind",
    label: "Radar Blind Spot",
    note: "Extras → Weather Engines: height of the lowest radar beam.",
    entries: [
      ...BLIND_BANDS.map((b, i) => ({
        key: `engine:blind:${i}`,
        label: b.label,
        def: b.color,
      })),
      {
        key: "engine:blind:lost",
        label: BLIND_LOST.label,
        def: BLIND_LOST.color,
      },
    ],
  },
  ...(
    [
      ["llj", "Nocturnal LLJ Ramp-Up"],
      ["nst", "Landspout & Waterspout (NST)"],
      ["pyro", "Hot-Dry-Windy Index (PyroCb)"],
      ["tctor", "Landfalling Hurricane Tornado Risk"],
      ["stp", "Significant Tornado Parameter"],
      ["scp", "Supercell Composite Parameter"],
      ["dcp", "Derecho Composite Parameter"],
      ["ltg", "Lightning Threat"],
      ["rwrap", "Rain-Wrap Index"],
      ["blizz", "Blizzard Composite (hours of whiteout)"],
      ["ice", "Black Ice Risk"],
      ["mode", "Storm Mode Forecast (most likely mode)"],
      ["hodo", "Hodograph Shape Classifier"],
      ["lake", "Lake Effect Snow Bands (inches)"],
      ["first", "First Storms (chance)"],
      ["sunset", "Sunset & Sunrise Quality"],
      ["bound", "Boundary Collision Analyzer (boundaries)"],
      ["longtrack", "Long Track Tornadoes (path length)"],
      ["night", "Night Tornado Danger (impact)"],
      ["structure", "Storm Structure Score"],
    ] as const
  ).map(([id, label]) => ({
    id: `engine-${id}`,
    label,
    note: "Extras → Weather Engines map bands.",
    entries: [
      ...FIELD_BANDS[id].labels.map((l, i) => ({
        key: `engine:${id}:${i}`,
        label: l,
        def: FIELD_BANDS[id].colors[i],
      })),
      // The Blizzard map also brightens the interstates crossing its areas.
      ...(id === "blizz"
        ? [{ key: "engine:roads", label: "Interstates", def: "#e2e8f0" }]
        : []),
    ],
  })),
  ...(
    [
      ["rainbow", "Rainbow Chance"],
      ["deer", "Deer Activity"],
      ["fish", "Fishing Bite"],
    ] as const
  ).map(([id, label]) => ({
    id: `engine-${id}`,
    label,
    note:
      id === "rainbow"
        ? "Extras → Weather Engines map bands and charts."
        : "Extras → Weather Engines: a place's hour-by-hour bars.",
    entries: OUTDOOR_BANDS[id].labels.map((l, i) => ({
      key: `engine:${id}:${i}`,
      label: l,
      def: OUTDOOR_BANDS[id].colors[i],
    })),
  })),
  {
    id: "engine-outmap",
    label: "Deer & Fishing outlooks",
    note: "Extras → Weather Engines: the Day 1–3 maps of the lower 48, drawn like SPC's outlooks.",
    entries: OUTMAP_BANDS.labels.map((l, i) => ({
      key: `engine:outmap:${i}`,
      label: l,
      def: OUTMAP_BANDS.colors[i],
    })),
  },
  {
    id: "engine-boundpt",
    label: "Boundary collisions (points)",
    note: "Extras → Weather Engines → Boundary Collisions: where boundaries meet, by score.",
    entries: BOUND_POINTS.map((b, i) => ({
      key: `engine:boundpt:${i}`,
      label: b.label,
      def: b.color,
    })),
  },
  {
    id: "engine-firstT",
    label: "First Storms (timing)",
    note: "Extras → Weather Engines → First Storms: when the first storms start.",
    entries: FIRST_TIME_BANDS.map((b, i) => ({
      key: `engine:firstT:${i}`,
      label: b.label,
      def: b.color,
    })),
  },
  {
    id: "engine-prob",
    label: "Engine chance maps",
    note: "Extras → Weather Engines → Significant Tornado and Supercell Composite: the Chance of 1+ view.",
    entries: PROB_BANDS.levels.map((_, i) => ({
      key: `engine:prob:${i}`,
      label: PROB_BANDS.labels[i],
      def: PROB_BANDS.colors[i],
    })),
  },
  {
    id: "engine-pyrocb",
    label: "PyroCb chance per fire",
    note: "Extras → Weather Engines: each large fire's dot.",
    entries: PYRO_BINS.map((b, i) => ({
      key: `engine:pyrocb:${i}`,
      label: b.label,
      def: b.color,
    })),
  },
  {
    id: "replay",
    label: "Tornado Archive & Chase Log",
    note: "Replay map: warnings, hail, your track and the proximity ring (paths use the EF colors).",
    entries: [
      {
        key: "replay:warn:tornado",
        label: "Tornado warning",
        def: REPLAY.warn.tornado,
      },
      {
        key: "replay:warn:severe",
        label: "Severe warning",
        def: REPLAY.warn.severe,
      },
      {
        key: "replay:warn:emergency",
        label: "Tornado emergency",
        def: REPLAY.warn.emergency,
      },
      { key: "replay:hail:small", label: 'Hail ¾"', def: REPLAY.hail.small },
      { key: "replay:hail:mid", label: 'Hail 2"', def: REPLAY.hail.mid },
      { key: "replay:hail:big", label: 'Hail 4"+', def: REPLAY.hail.big },
      {
        key: "replay:prox:safe",
        label: "Proximity: far",
        def: REPLAY.prox.safe,
      },
      {
        key: "replay:prox:near",
        label: "Proximity: near",
        def: REPLAY.prox.near,
      },
      {
        key: "replay:prox:close",
        label: "Proximity: close",
        def: REPLAY.prox.close,
      },
      {
        key: "replay:prox:imminent",
        label: "Proximity: imminent",
        def: REPLAY.prox.imminent,
      },
      {
        key: "replay:track:done",
        label: "Track driven",
        def: REPLAY.track.done,
      },
      {
        key: "replay:track:rest",
        label: "Track ahead",
        def: REPLAY.track.rest,
      },
      {
        key: "replay:track:trail",
        label: "Track trail",
        def: REPLAY.track.trail,
      },
      {
        key: "replay:track:chaser",
        label: "Chaser marker",
        def: REPLAY.track.chaser,
      },
    ],
  },
  {
    id: "replay-radar",
    label: "Replay radar",
    note: "Tornado Archive & Chase Log radar reflectivity.",
    entries: RADAR_STOPS.map(([dbz, c]) => ({
      key: `replay:radar:${dbz}`,
      label: `${dbz} dBZ`,
      def: c,
    })),
  },
  {
    id: "replay-velocity",
    label: "Replay radar velocity",
    note: "Each radar's own scans in the Tornado Archive and Chase Log: radial and storm-relative velocity (m/s; negative is toward the radar).",
    entries: [
      ...VEL_STOPS.map(([v, c]) => ({
        key: `replay:vel:${v}`,
        label: `${v} m/s`,
        def: c,
      })),
      { key: "replay:folded", label: "Range folded", def: FOLD.default },
    ],
  },
  {
    id: "replay-cc",
    label: "Replay radar correlation",
    note: "Correlation coefficient: rain near 1, hail and edges in the 0.9s, tornado debris below about 0.8.",
    entries: CC_STOPS.map(([v, c]) => ({
      key: `replay:cc:${v}`,
      label: `CC ${v}`,
      def: c,
    })),
  },
  {
    id: "runs",
    label: "Model comparison",
    note: "Each model's line on Radar & Model Runs.",
    entries: COMPARE.map((m) => ({
      key: `runs:${m.key}`,
      label: m.label,
      def: m.color,
    })),
  },
  {
    id: "soundings",
    label: "Soundings",
    note: "Skew-T lines, hodograph and 3D wind bands on 3D Soundings.",
    entries: [...SND_LINES, ...SND_BANDS].map((g) => ({
      key: `snd:${g.key}`,
      label: g.label,
      def: g.color,
    })),
  },
  {
    id: "climo",
    label: "Climatology",
    note: "Density ramps on the tornado, hurricane and lightning maps, season and EF2+ lines on Climatology.",
    entries: [...CLIMO_RAMP, ...CLIMO_LIGHT, ...CLIMO_LINES].map((x, i) => ({
      key: `climo:${x.key}`,
      label: x.label || `Ramp step ${i + 1}`,
      def: x.color,
    })),
  },
  {
    id: "lightning",
    label: "Lightning",
    note: "Strike-density bands in Lightning Monitoring's scope and hotspot list (the map tiles are NOAA's).",
    entries: LT_BANDS.map((b) => ({
      key: `lt:${b.key}`,
      label: b.label,
      def: b.color,
    })),
  },
  {
    id: "aurora",
    label: "Aurora",
    note: "Oval chance ramp, oval edge and view line on Aurora Center.",
    entries: [...AURORA_RAMP, ...AURORA_LINES].map((x) => ({
      key: `aurora:${x.key}`,
      label: x.label,
      def: x.color,
    })),
  },
  {
    id: "kp",
    label: "Kp / G-scale",
    note: "Kp bars and storm levels on Aurora Center.",
    entries: KP_SCALE.map((x) => ({
      key: `kp:${x.key}`,
      label: `Kp ${x.min}+ ${x.label}`,
      def: x.color,
    })),
  },
  {
    id: "astro",
    label: "Astronomy",
    note: "Sun and moon lines and planet colors on Astronomy.",
    entries: ASTRO_LINES.map((l) => ({
      key: `astro:${l.key}`,
      label: l.label,
      def: l.color,
    })),
  },
  {
    id: "farm",
    label: "Farm & Garden Weather",
    note: "Growing degree day curve and crop stages, spray window and field ratings, frost nights, soil temperature and moisture, and the water balance.",
    entries: FARM_COLORS.map((c) => ({
      key: `farm:${c.key}`,
      label: c.label,
      def: c.color,
    })),
  },
  {
    id: "sat",
    label: "Space Station & Satellite Passes",
    note: "The live globe (land, night side, ground track, the circle it can be seen from), the sky dome of a pass and the pass scores.",
    entries: SAT_COLORS.map((c) => ({
      key: `sat:${c.key}`,
      label: c.label,
      def: c.color,
    })),
  },
  {
    id: "sky",
    label: "Stargazing",
    note: "Score bands on Star Gazing Forecast (map, chart, numbers) and the target dots on its sky chart.",
    entries: [...SKY_BANDS, ...SKY_APERTURE].map((b) => ({
      key: `sky:${b.key}`,
      label:
        b.key in { eye: 1, binoculars: 1, telescope: 1 }
          ? `Targets: ${b.label}`
          : b.label,
      def: b.color,
    })),
  },
  {
    id: "rotation",
    label: "Rotation tracks",
    note: "Radar & Model Runs → Radar → Rotation tracks (NOAA MRMS), weakest to strongest.",
    entries: [
      { key: "rotation:4", label: "0.004 s⁻¹ (fades in)", def: "#3b1a5a" },
      { key: "rotation:6", label: "0.006 s⁻¹", def: "#8b2fc9" },
      { key: "rotation:8", label: "0.008 s⁻¹", def: "#e040a0" },
      { key: "rotation:10", label: "0.010 s⁻¹", def: "#ff7a50" },
      { key: "rotation:14", label: "0.014 s⁻¹", def: "#ffe08a" },
      { key: "rotation:20", label: "0.020 s⁻¹", def: "#ffffff" },
    ],
  },
  {
    id: "storms",
    label: "Storm tracker",
    note: "Radar & Model Runs → Radar → Storms: the ring, tag and path of each storm, by how much it needs watching.",
    entries: STORM_RAMP.map(({ key, label, def }) => ({ key, label, def })),
  },
  {
    id: "noaa",
    label: "Radar maps",
    note: "Radar & Model Runs → Radar: the maps drawn from NOAA's own files, low to high. Rotation uses Rotation tracks' colors, and rain the model maps' qpf scale.",
    entries: Object.entries(NOAA_SCALES).flatMap(([id, s]) =>
      s.colors.map((def, i) => ({
        key: `noaa:${id}:${i}`,
        label: `${s.name}, step ${i + 1}`,
        def,
      })),
    ),
  },
  {
    id: "engines-forecast",
    label: "Forecast engines report card",
    note: "Extras and Weather Engines → Forecast engines: one color per forecast engine.",
    entries: [
      {
        key: "engines-forecast:pirate",
        label: "Pirate Weather",
        def: "#c27bff",
      },
      {
        key: "engines-forecast:openmeteo",
        label: "Open-Meteo",
        def: "#f5c86b",
      },
      {
        key: "engines-forecast:nws",
        label: "National Weather Service",
        def: "#5ac8fa",
      },
    ],
  },
  {
    id: "nowcast",
    label: "Nowcast (models side by side)",
    note: "Radar & Model Runs → Model Runs → Nowcast: one color per model, and the confidence meter.",
    entries: [
      { key: "nowcast:hrrr", label: "HRRR", def: "#ff7a45" },
      { key: "nowcast:nbm", label: "NBM (NWS blend)", def: "#59e0c2" },
      { key: "nowcast:gfs", label: "GFS", def: "#5ac8fa" },
      { key: "nowcast:ecmwf", label: "ECMWF", def: "#f5c86b" },
      { key: "nowcast:low", label: "Confidence: low", def: "#ff5a5f" },
      { key: "nowcast:mid", label: "Confidence: medium", def: "#ffcc00" },
      { key: "nowcast:high", label: "Confidence: high", def: "#4cd964" },
    ],
  },
  {
    id: "plume",
    label: "Forecast confidence (ensemble plumes)",
    note: "Dashboard → Forecast confidence and the bottom of Nowcast: every ensemble member, the middle 80% band and the mean.",
    entries: [
      { key: "plume:ecmwf", label: "ECMWF members", def: "#f5c86b" },
      { key: "plume:gfs", label: "GFS members", def: "#5ac8fa" },
      { key: "plume:control", label: "Control runs", def: "#ffffff" },
      { key: "plume:mean", label: "Mean", def: "#ff7a45" },
      { key: "plume:band", label: "Middle 80% band", def: "#8b9cff" },
    ],
  },
  {
    id: "gauges",
    label: "River gauges",
    note: "Flood categories on River & Flood Gauges.",
    entries: GAUGE_LEVELS.map((g) => ({
      key: `gauge:${g.key}`,
      label: g.label,
      def: g.color,
    })),
  },
  {
    id: "shelters",
    label: "Storm shelters",
    note: "The Storm Shelter map on Disaster Response.",
    entries: SHELTER_COLORS.map((c) => ({
      key: `shelter:${c.key}`,
      label: c.label,
      def: c.color,
    })),
  },
  {
    id: "extremes",
    label: "Climate Extremes",
    note: "The extremes now, their map dots, and this week's records.",
    entries: EXTREME_COLORS.map((c) => ({
      key: `extreme:${c.key}`,
      label: c.label,
      def: c.color,
    })),
  },
  {
    id: "weatherdle",
    label: "Weatherdle",
    note: "The tiles and keys in WX Games → Weatherdle.",
    entries: WORDLE_COLORS.map((c) => ({
      key: `weatherdle:${c.key}`,
      label: c.label,
      def: c.color,
    })),
  },
  {
    id: "badges",
    label: "Badge rarity",
    entries: Object.entries(RARITY).map(([k, v]) => ({
      key: `badge:${k}`,
      label: `${k[0].toUpperCase()}${k.slice(1)}`,
      def: v,
    })),
  },
  {
    id: "model-maps",
    label: "Model maps",
    note: "Color scales on the HRRR, RRFS, GFS, Euro and RRFS Ensemble maps in Radar & Model Runs. Each scale's stops spread across that field's levels, and the map shades smoothly between them. Rain, Snow or Ice uses the four type scales; Future Satellite uses clouds.",
    entries: Object.entries(SCALES).flatMap(([scale, stops]) =>
      stops.map((c, i) => ({
        key: `model:${scale}:${i}`,
        label: `${scale} scale, stop ${i + 1}`,
        def: c,
      })),
    ),
  },
  {
    id: "patterns",
    label: "Weather Patterns",
    note: "Pattern index, the Day 4–7 probabilities and the report bars on Weather Patterns.",
    entries: PAT_COLORS.map((x) => ({
      key: `pat:${x.key}`,
      label: x.label,
      def: x.color,
    })),
  },
  ...MAP_GROUPS,
  {
    id: "glofas",
    label: "River Outlook (GloFAS)",
    note: "The Flooding Outlook river chart.",
    entries: GLOFAS.map((g) => ({ key: g.key, label: g.label, def: g.def })),
  },
  {
    id: "outage",
    label: "Power Outages",
    note: "Hazards & Droughts → Power Outages: each area by how many customers are without power.",
    entries: OUT_BANDS.map((b) => ({
      key: `outage:${b.key}`,
      label: b.label,
      def: b.def,
    })),
  },
  {
    id: "globe-pulse",
    label: "Globe · Planet Pulse",
    note: "One pulse color per hazard type on the Planet Pulse globe.",
    entries: PULSE.map((p) => ({
      key: `globe:pulse:${p.k}`,
      label: p.label,
      def: p.def,
    })),
  },
];

// The Weather Center TV's own colors (Fix list #44, 3rd round), also under Admin → Weather Center TV.
GROUPS.push({
  id: "living",
  label: "Storm Dial, Wind Table, Ridge Week",
  note: "The dashboard's dial and wind table, the Daily Brief's mountain week, and the pressure lines behind the Forecast Discussion header.",
  entries: LIVING_COLORS,
});
// The Newsroom's three graphics packages (upgrade 9.1), one group each.
GROUPS.push(
  ...LOOKS.map((l) => ({
    id: `newsroom-${l.id}`,
    label: `Newsroom: ${l.name}`,
    note: "Every Newsroom board, map and picture in this look.",
    entries: PARTS.map(([k, label]) => ({
      key: `newsroom:${l.id}:${k}`,
      label,
      def: l.c[k],
    })),
  })),
);
GROUPS.push(
  ...TV_GROUPS.map((g) => ({
    id: g.id,
    label: g.label,
    note: g.note,
    entries: g.entries.map(([key, label, def]) => ({ key, label, def })),
  })),
);

export const ALL_KEYS = new Set(
  GROUPS.flatMap((g) => g.entries.map((e) => e.key)),
);
export const HEX = /^#[0-9a-f]{6}$/i;

export { pick, type Colors } from "./pick";

/** Keeps only known keys with valid hex values. */
export function cleanColors(raw: unknown): Colors {
  if (!raw || typeof raw !== "object") return {};
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>).filter(
      (e): e is [string, string] =>
        ALL_KEYS.has(e[0]) && typeof e[1] === "string" && HEX.test(e[1]),
    ),
  );
}
