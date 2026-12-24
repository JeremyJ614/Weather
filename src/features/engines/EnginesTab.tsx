"use client";

import { Explainer } from "./Explainer";
import {
  confidenceOf,
  DEFAULT_CONFIDENCE,
  type Confidence,
} from "@/lib/engines/confidence";
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type {
  GeoJSONSource,
  Map as MaplibreMap,
  MapMouseEvent,
} from "maplibre-gl";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CloudLightning,
  Fish,
  Flame,
  FlaskConical,
  GitMerge,
  Radar,
  Rainbow,
  Snowflake,
  CarFront,
  Shapes,
  Spline,
  CloudSnow,
  Sprout,
  Sunset,
  Tornado,
  Trees,
  Umbrella,
  Waves,
  Wind,
  Zap,
  Moon,
  Brain,
  Camera,
  AlarmClock,
} from "lucide-react";
import { WeatherMap, type ReadyMap } from "@/features/map/WeatherMap";
import { RefreshKey } from "@/components/ui/RefreshKey";
import { pick, type Colors } from "@/lib/colors/pick";
import { stateOf, type ExtrasStates } from "@/lib/extras/items";
import {
  BLIND_BANDS,
  BLIND_LOST,
  COAST_BANDS,
  OUTBREAK_BANDS,
  RI_BANDS,
  BOUND_POINTS,
  FIELD_BANDS,
  FIRST_TIME_BANDS,
  PROB_BANDS,
  OUTDOOR_BANDS,
  OUTMAP_BANDS,
  PYRO_BINS,
  SURGE_BANDS,
  TOR_BINS,
  pyroBin,
  torBin,
  type FieldId,
  type OutdoorId,
} from "@/lib/engines/colors";
import type { SpeciesId } from "@/lib/engines/outdoor";
import { unpackAreas } from "@/lib/engines/pack";
import { read as readPlaces } from "@/features/location/store";
import {
  PlacePanel,
  ReportBox,
  useJustSet,
  useRainbowHere,
  ReportSummary,
  SpeciesPicker,
  type PlaceData,
  type Summary,
} from "./OutdoorPanel";
import type { EngineStorm, WrapStorm } from "@/lib/engines/probsevere";
import type { SurgeStorm } from "@/lib/engines/surge";
import type { Areas } from "@/lib/engines/areas";
import {
  NONE,
  bandOf,
  beamAtPixel,
  loadBlind,
  milesTo,
  pixelAt,
  radarsDown,
  type Blind,
} from "@/lib/engines/blindspot";
import s from "./Engines.module.css";
import { useDesign } from "@/features/designs/Designs";
import { EngineComb } from "./EngineComb";
import { HIT_MEANS, HitCard, type HitStats } from "./HitCard";
import { LljNight } from "./LljNight";
const CoastPanel = dynamic(() => import("./CoastPanel"), { ssr: false });
const OutbreakPanel = dynamic(() => import("./OutbreakPanel"), {
  ssr: false,
});
const RiPanel = dynamic(() => import("./RiPanel"), { ssr: false });
const StructureExamples = dynamic(() => import("./StructureExamples"), {
  ssr: false,
});
const MlOutlook = dynamic(
  () => import("./MlOutlook").then((m) => m.MlOutlook),
  { ssr: false },
);
import {
  FineLineFact,
  RadarFlags,
  WrapFlags,
  useFineLines,
  useRadarReads,
  useWrapReads,
  wrapShown,
} from "./RadarCheck";
import { withRadar, type TorOutlook } from "@/lib/engines/project";

type Engine =
  | "tor"
  | "surge"
  | "blind"
  | "coast"
  | "outbreak"
  | "ri"
  | "ml"
  | FieldId
  | OutdoorId;
const FIELDS: FieldId[] = [
  "llj",
  "nst",
  "pyro",
  "tctor",
  "stp",
  "scp",
  "dcp",
  "ltg",
  "rwrap",
  "blizz",
  "ice",
  "lake",
  "mode",
  "hodo",
  "first",
  "sunset",
  "bound",
  "longtrack",
  "night",
  "structure",
];
const isField = (e: Engine): e is FieldId => FIELDS.includes(e as FieldId);
const isPlace = (e: Engine): e is OutdoorId =>
  e === "rainbow" || e === "deer" || e === "fish";
const bandsOf = (e: FieldId | OutdoorId) =>
  isPlace(e) ? OUTDOOR_BANDS[e] : FIELD_BANDS[e];
/** The map's second and third views, by engine. */
const VIEWS: Partial<Record<Engine, string[]>> = {
  first: ["Chance", "Timing"],
  mode: ["Most likely", "Supercell chance"],
  stp: ["Evening peak", "Chance of 1+"],
  longtrack: ["Evening peak", "Chance of 25+ miles"],
  scp: ["Evening peak", "Chance of 1+"],
  sunset: ["Sunset", "Sunrise"],
  rainbow: ["Now", "+30 min", "+60 min"],
  bound: ["Now", "In 3 hours"],
  deer: ["Day 1", "Day 2", "Day 3"],
  fish: ["Day 1", "Day 2", "Day 3"],
};
type Collision = {
  lat: number;
  lon: number;
  place: string;
  at: number;
  spread: number;
  kinds: string;
  score: number;
  /** Maps saved before the storm chance (A6) have only the score. */
  chance?: number;
  storms?: string;
  evidence: string[];
};
type RainbowData = {
  at: string;
  maps: Areas[];
  spots: {
    lat: number;
    lon: number;
    value: number;
    place: string;
    look: string;
    top: number;
  }[][];
  lowSun: boolean[];
  reports: Summary;
};
/** Deer and Fishing: the lower 48's outlook for Days 1–3 (SPC-style areas, best spots). */
type PlaceMap = {
  cycle: string;
  at: string;
  levels: number[];
  days: { date: string; areas: Areas; spots: Spot[]; typical: number }[];
  reports: Summary;
};
type Spot = {
  lat: number;
  lon: number;
  value: number;
  place: string;
  water?: boolean;
  note?: string;
  at?: number;
  /** Deer and Fishing: whether the spot's best window is its dawn or its dusk. */
  window?: "dawn" | "dusk";
};
type Fire = {
  name: string;
  state: string;
  acres: number;
  contained: number | null;
  lat: number;
  lon: number;
  hdwi: number;
  lapse: number;
  chance: number;
  blowup: string;
  /** Satellite fire radiative power (MW): newest pass and the day's peak. */
  frp?: { now: number; peak: number; at: number; sat: string } | null;
  /** PyroCb Firepower Threshold (GW) and the plume's condensation height (km). */
  pft?: { gw: number; zKm: number } | null;
  heatGw?: number | null;
};
type FieldData = {
  cycle: string;
  fh: number;
  valid: string;
  bounds: number[];
  areas: Areas;
  alt?: Areas | null;
  spots: Spot[];
  fires?: Fire[];
  storms?: { name: string; lat: number; lon: number; mph: number }[];
  note: string | null;
  stats?: HitStats;
  altSpots?: Spot[] | null;
  points?: Collision[];
  reports?: Summary;
};
type Data = {
  at: string;
  total: number;
  storms: EngineStorm[];
  tor: GeoJSON.FeatureCollection;
  torAreas: Areas;
  stats?: HitStats;
};
type SurgeData = {
  at: string;
  total: number;
  minutes: number;
  storms: SurgeStorm[];
  polys: GeoJSON.FeatureCollection;
  stats: HitStats;
};
const EMPTY: GeoJSON.FeatureCollection = {
  type: "FeatureCollection",
  features: [],
};

/** The picker's sections, in order. */
const SECTIONS: { name: string; ids: Engine[] }[] = [
  { name: "Storms now", ids: ["tor", "surge", "bound", "first"] },
  {
    name: "Forecast",
    ids: [
      "ml",
      "outbreak",
      "longtrack",
      "night",
      "stp",
      "scp",
      "mode",
      "hodo",
      "rwrap",
      "dcp",
      "ltg",
      "llj",
      "nst",
      "pyro",
    ],
  },
  { name: "Winter", ids: ["blizz", "ice", "lake"] },
  { name: "Tropical", ids: ["ri", "coast", "tctor"] },
  {
    name: "Outdoors",
    ids: ["structure", "sunset", "rainbow", "deer", "fish"],
  },
  { name: "Tools", ids: ["blind"] },
];

const ENGINES: {
  id: Engine;
  name: string;
  sub: string;
  icon: React.ReactNode;
}[] = [
  {
    id: "tor",
    name: "ProbTor",
    sub: "Tornado chance, next hour",
    icon: <Tornado aria-hidden />,
  },
  {
    id: "surge",
    name: "Lightning Surge",
    sub: "Lightning jumps, now",
    icon: <Activity aria-hidden />,
  },
  {
    id: "bound",
    name: "Boundary Collisions",
    sub: "Where boundaries meet, 3 h",
    icon: <GitMerge aria-hidden />,
  },
  {
    id: "first",
    name: "First Storms",
    sub: "Where storms start, 6 h",
    icon: <Sprout aria-hidden />,
  },
  {
    id: "stp",
    name: "Significant Tornado",
    sub: "STP, this evening",
    icon: <Tornado aria-hidden />,
  },
  {
    id: "outbreak",
    name: "Outbreak Size Forecast",
    sub: "How many tornadoes, today or tomorrow",
    icon: <Tornado aria-hidden />,
  },
  {
    id: "longtrack",
    name: "Long Track Tornadoes",
    sub: "Paths of 25 miles or more, this evening",
    icon: <Wind aria-hidden />,
  },
  {
    id: "night",
    name: "Night Tornado Danger",
    sub: "Darkness, sleep and mobile homes, 18 h",
    icon: <Moon aria-hidden />,
  },
  {
    id: "scp",
    name: "Supercell Composite",
    sub: "SCP, this evening",
    icon: <CloudLightning aria-hidden />,
  },
  {
    id: "dcp",
    name: "Derecho Composite",
    sub: "Long-lived wind storms",
    icon: <Wind aria-hidden />,
  },
  {
    id: "ltg",
    name: "Lightning Threat",
    sub: "Next 3 hours",
    icon: <Zap aria-hidden />,
  },
  {
    id: "llj",
    name: "Nocturnal LLJ",
    sub: "Low-level jet ramp-up tonight",
    icon: <Wind aria-hidden />,
  },
  {
    id: "nst",
    name: "Landspouts & Waterspouts",
    sub: "Non-supercell tornadoes",
    icon: <Waves aria-hidden />,
  },
  {
    id: "pyro",
    name: "Wildfire & PyroCb",
    sub: "Blowups and fire storms",
    icon: <Flame aria-hidden />,
  },
  {
    id: "mode",
    name: "Storm Mode Forecast",
    sub: "Supercells, lines or pulses",
    icon: <Shapes aria-hidden />,
  },
  {
    id: "hodo",
    name: "Hodograph Shapes",
    sub: "Straight, curved or looped",
    icon: <Spline aria-hidden />,
  },
  {
    id: "rwrap",
    name: "Rain-Wrap Index",
    sub: "Will tornadoes hide in rain?",
    icon: <Umbrella aria-hidden />,
  },
  {
    id: "blizz",
    name: "Blizzard Composite",
    sub: "Hours of whiteout, 2 days",
    icon: <Snowflake aria-hidden />,
  },
  {
    id: "ice",
    name: "Black Ice Risk",
    sub: "Roads that can glaze, 17 h",
    icon: <CarFront aria-hidden />,
  },
  {
    id: "lake",
    name: "Lake Effect Snow Bands",
    sub: "Inches off the lakes, 17 h",
    icon: <CloudSnow aria-hidden />,
  },
  {
    id: "ml",
    name: "SSWX Probability",
    sub: "Machine learning severe outlook, days 1 to 3",
    icon: <Brain aria-hidden />,
  },
  {
    id: "structure",
    name: "Storm Structure Score",
    sub: "Photogenic storms, this evening",
    icon: <Camera aria-hidden />,
  },
  {
    id: "sunset",
    name: "Sunset & Sunrise",
    sub: "How colorful, tonight",
    icon: <Sunset aria-hidden />,
  },
  {
    id: "rainbow",
    name: "Rainbow Chance",
    sub: "Now and next hour",
    icon: <Rainbow aria-hidden />,
  },
  {
    id: "deer",
    name: "Deer Activity",
    sub: "Lower 48, Days 1–3",
    icon: <Trees aria-hidden />,
  },
  {
    id: "fish",
    name: "Fishing Bite",
    sub: "Lower 48, Days 1–3",
    icon: <Fish aria-hidden />,
  },
  {
    id: "ri",
    name: "Rapid Intensification",
    sub: "Odds a storm jumps 35 mph in 24 h",
    icon: <Tornado aria-hidden />,
  },
  {
    id: "coast",
    name: "Coastal Impact",
    sub: "Surge odds and wind arrival",
    icon: <Waves aria-hidden />,
  },
  {
    id: "tctor",
    name: "Hurricane Tornadoes",
    sub: "Landfalling storm risk",
    icon: <Tornado aria-hidden />,
  },
  {
    id: "blind",
    name: "Radar Blind Spot",
    sub: "How low the radar sees",
    icon: <Radar aria-hidden />,
  },
];

const HOW: Record<Engine, { lead: string; body: string[] }> = {
  tor: {
    lead: "Good for the next 20 minutes, weak beyond 30.",
    body: [
      "Every storm comes from NOAA and the University of Wisconsin's ProbSevere v3, which blends radar, satellite, lightning and the HRRR model into a tornado chance for each storm, updated every two minutes.",
      "ProbTor carries that chance 20 minutes forward and nudges it by what the storm is doing right now: whether its low-level rotation (radar azimuthal shear) has grown or weakened over the last 10 minutes, and whether its lightning has suddenly jumped, which often comes 10 to 20 minutes before severe weather.",
      "Storms in a line (a squall line, where ProbSevere misses many tornadoes) are tested with the Three Ingredients Method forecasters use: 0–3 km shear of 30 knots or more from the HRRR, 30 knots of it running across the line, and a segment surging ahead of the rest. Two or three ingredients raise the chance by half or double it.",
      "For the leading storms (or any storm you tap), your phone reads the nearest Weather Service radar's newest lowest scan straight from NOAA's public archive and measures the rotation itself: the strongest inbound-outbound couplet near the storm, as rotational velocity. The chance moves toward what NWS studies found for that much rotation (about 10% at 20 knots, half at 45, up to 85% past 65). A drop in correlation coefficient right on the rotation is a debris signature and means a tornado is likely on the ground. Rotation more than 10,000 feet up or 90 miles out is too high to read.",
      "Each storm is projected along its own motion for 0–20, 20–40 and 40–60 minutes, and the map draws the chances the way SPC draws an outlook: nested, outlined areas around each path that fade with distance, merging where storms run together. Zoom in to see each storm's own 20-minute cones. The later chances only fade: past half an hour nobody can say much more.",
      "Every storm at 10% or more is checked afterwards against the Weather Service's tornado reports within 15 miles in the next 45 minutes. Reports often arrive hours or a day late, so a storm without one is only counted a miss after 48 hours.",
      "This is an experimental guide, never a warning. Act on National Weather Service warnings.",
    ],
  },
  surge: {
    lead: "A 10 to 20 minute heads-up, with false alarms.",
    body: [
      "A storm's lightning often jumps just before it turns severe, as a strengthening updraft lofts more ice and charges the cloud faster. This engine follows each storm NOAA and the University of Wisconsin's ProbSevere is tracking, reading its total flash rate from every new file (one every 2 minutes) for the last 20 minutes.",
      'It uses the "2σ" lightning jump from research by Schultz and others: the change in flash rate over each 2 minutes is compared with how much it varied over the 10 minutes before. A rise more than two standard deviations above that, in a storm flashing at least 10 times a minute, is a jump, and the storm stays flagged for 10 minutes. A jump of three or more, or one the radar backs up with tightening low-level rotation or a hail core growing by a quarter inch, is a strong jump. The bars show the jump\'s size, 2σ, 3σ or 4σ and up: the bigger the jump, the more often severe weather follows.',
      "Storms are followed from file to file by where they are, not only by their ID: an older storm belongs to a current one when its center, carried forward on the storm's motion, lands inside its outline. When two storms merge their flash rates are added together, and when one splits its rate is shared by size, so neither looks like a jump.",
      "In research with ground-based lightning networks about 4 in 5 severe storms jumped first, with roughly a third of jumps never followed by severe weather. Ordinary storms jump too, and reports are missed where few people live. The hit rate below is this engine's own, checked every hour against the Weather Service's storm reports.",
      "A jump counts as a hit when severe weather follows: a Weather Service report (reports entered up to 48 hours late still count), or the radar itself confirming it, with ProbSevere estimating hail of an inch or more or strong low level rotation in the storm within the window. Night and rural storms with nobody to report them still count that way.",
      "This is an experimental guide, never a warning. Act on National Weather Service warnings.",
    ],
  },
  bound: {
    lead: "Fronts and drylines good; outflow fair; timing ±30–90 minutes.",
    body: [
      "Storms and tornadoes favor the places where two boundaries meet: a front and a dryline (the triple point), an outflow boundary running into a front or a sea breeze. This engine follows your ten-step design.",
      "It reads the newest HRRR run hour by hour for the next three, and marks boundaries where the surface wind converges along a sharp change in temperature (fronts, outflow) or dew point (drylines). Stretches at least 50 km long are followed from hour to hour, which gives their movement; where two join, or a temperature boundary runs into a moisture boundary, is a collision, timed with an uncertainty that grows with lead time.",
      "Each collision is checked against what is there now: airport winds converging (a least-squares fit of every station within 50 miles), dew points or temperatures splitting across it, the Weather Prediction Center's analyzed fronts, and the HRRR's CAPE, inhibition, low-level spin and shear. The score weighs that evidence; the list says which sources agree.",
      "Each collision then gets a storm chance: how sure the meeting is, times the fuel (CAPE) and how much the cap gives way, a little more with deep shear to organize storms, and more again where the HRRR itself starts a storm within 25 miles in that hour. It is calibrated against how past collisions verified, so 60% means storms formed about six times in ten.",
      "For the two leading collisions (or any you tap), your phone reads the nearest Weather Service radar within 70 miles and looks for fine lines: the thin bands of weak echo that insects and dust draw where air is converging, which is how forecasters actually see outflow boundaries, fronts and drylines. It says how far the nearest one is, how long and which way it runs.",
      "Strong collisions are checked afterwards against radar (did storms form within 25 miles?). Station spacing means a boundary can't be placed closer than 15–25 miles.",
    ],
  },
  blind: {
    lead: "Precise: it is geometry.",
    body: [
      "Radar beams travel in a straight line while the Earth curves away underneath, so the farther a spot is from a radar, the higher the lowest beam passes over it.",
      "This shows how high the lowest beam that gets through passes above the ground, from 236 radars: the 159 NWS radars, the 45 FAA airport radars (TDWR, out to 90 km where their Doppler winds work) and Canada's 32 radars near the border, using the standard 4/3-Earth model.",
      "Terrain blocking: every radar's beams are traced outward over elevation data (USGS NED and SRTM, about 2 km). Where the ground rises above a tilt's center line, that tilt is blocked from there on and the next tilt up is used, which is why valleys behind ridges in the West light up as blind.",
      "Lowest real tilt: each U.S. radar's angle comes from its own newest lowest-tilt product (some airport radars scan as low as 0.1°); Canadian radars use 0.4°.",
      "Radars down now: the NWS radar status feed is checked each time this opens. A radar that isn't operating or hasn't sent data for 30 minutes is marked, and the area it covered is striped with the next radar's height.",
      "Where the beam is thousands of feet up, a tornado's rotation near the ground can hide under it. Tap anywhere to see the beam height there.",
    ],
  },
  llj: {
    lead: "Good for tonight's pattern; placement within about 100 miles.",
    body: [
      "After sunset the ground cools, friction drops away and the wind a few thousand feet up speeds into a nocturnal low-level jet, which feeds overnight storms and can turn them severe after dark.",
      "From the latest HRRR run, this finds the real jet at about 1 a.m. Central: the fastest wind on any of six levels between 950 and 750 mb that sits above the ground (the jet's core), compared with six hours earlier, then weighs in 0–1 km storm-relative helicity and most-unstable CAPE. 0–100: the higher, the stronger and faster the ramp-up where storms could use it.",
      "Each spot is rated on Bonner's scale (a core of 25, 32 or 40 knots with the wind dropping off by 12, 16 or 20 knots at 700 mb; broad flow without that drop counts half) and weighted by how much moisture the jet is carrying north (mixing ratio times the 850 mb wind). The detail line says when the jet peaks between 10 p.m. and 4 a.m. Central, how strong, the level of its core, and whether it is a wet or dry jet.",
      "Through the night: below the map, your place (or any spot you tap) hour by hour from 6 p.m. to 9 a.m., with the core speed, its Bonner class and the hours it carries deep moisture.",
      "Mountains are left blank where those pressure levels are underground, and the open ocean is skipped.",
    ],
  },
  nst: {
    lead: "Fair: these tornadoes are hard to forecast.",
    body: [
      "Landspouts and waterspouts don't come from rotating supercells. They form when a growing storm stretches spin that already sits along a wind boundary at the ground.",
      "This is the Storm Prediction Center's Non-Supercell Tornado parameter from the HRRR for the next hour: steep low-level lapse rates, CAPE in the lowest 3 km, little inhibition, weak deep-layer shear and spin in the 10 m wind. 1 and up is favorable.",
      "Two refinements follow how landspouts actually form. The lapse rate through the lowest 3 km (ground to 700 mb) has to be steep too, since that is what stretches the spin upward quickly; and on land the spin counts in full only where it sits on a boundary (surface winds running into each other across a sharp dew point edge), and at 40% elsewhere.",
      "Places along a boundary are weighted up again, and up to 60% more around the meeting points Boundary Collisions expects in the next few hours, since that is where the spin waiting to be stretched lives.",
      "Over water it follows Szilagyi's Waterspout Index instead: how much warmer the water is than the air at 850 mb, how deep the clouds can grow and how light the wind is. The water temperature is measured wherever it can be (NOAA buoys and shore stations, the Great Lakes satellite analysis and lake gauges, blended out to about 40 miles), and the model's elsewhere. It is counted only within about 40 miles of land. A storm still has to form on the boundary for anything to happen.",
      "Top spots are checked against what happens only where two of the last three HRRR runs agree on them and the HRRR actually builds 45 dBZ storms nearby during the evening, then against reports of tornadoes, funnel clouds and waterspouts (allowing 48 hours for late reports).",
    ],
  },
  pyro: {
    lead: "Fair, and experimental.",
    body: [
      "The map is the Hot-Dry-Windy Index at the afternoon peak (about 4 p.m. Central) from the HRRR: how dry the air is (vapor pressure deficit) times the 80 m wind. Around 100 and up, fires can blow up.",
      "Each large active fire (100 acres and up, from the national incident feed) gets a pyrocumulonimbus chance: the HDWI there, a steep 700–500 mb lapse rate, enough mid-level moisture for the smoke plume to build into its own thunderstorm, the fire's size, and how much of it is still uncontained.",
      "Fire power from satellite: NASA FIRMS detections from the VIIRS (NOAA-20, NOAA-21, Suomi NPP) and MODIS passes of the last 24 hours, added up over each fire, give its fire radiative power, the strongest single predictor of a pyroCb. Each fire shows its newest pass and the day's peak.",
      "PyroCb Firepower Threshold (Tory and Kepert, 2021): from a model sounding over the fire at the afternoon peak, how much heat the fire must put out for its plume to rise past the condensation level and keep going on its own. A fire's total heat is taken as about 6.5 times its radiative power. When the fire gives more than the threshold, the chance goes up sharply; a fire the satellites haven't seen burning in a day keeps only 40% of its weather-only chance.",
    ],
  },
  stp: {
    lead: "Good for where the setup is; storms still have to form.",
    body: [
      "The Significant Tornado Parameter is the Storm Prediction Center's go-to ingredient blend for tornadoes rated EF2 and up. This is the effective-layer version SPC prefers, from the HRRR: mixed-layer CAPE, how low the cloud base (LCL) is, effective storm-relative helicity (the HRRR's own), deep-layer shear (0–6 km standing in for the effective layer, which the HRRR doesn't carry) and how much the cap is holding storms back.",
      "Evening peak shows the highest value between 21Z and 03Z (about 4 to 10 p.m. Central) with the hour it peaks. Chance of 1+ is the share of the last three HRRR runs with STP of 1 or more at 00Z, so you can see how sure the model is.",
      "1 and up marks the environments most significant tornadoes form in; values over 4 are rare and come with the big days. A high number with no storms means nothing happens, so pair it with SPC's outlook.",
      "That is why the spots checked against what happens are only those where at least two of the last three HRRR runs agree and the HRRR actually grows a rotating storm nearby (updraft helicity of 75 m²/s² or more somewhere in the evening). Each is then checked against tornado reports, allowing 48 hours for late reports.",
    ],
  },
  outbreak: {
    lead: "About a third closer than climatology in testing; widest on rare, huge days.",
    body: [
      "Instead of a single risk color this gives the number of tornadoes a day could bring. SPC's tornado outlook already holds the day's ingredients: how much instability, shear and low-level spin there is, and where storms will form. How much ground it covers at each tornado chance says how big the day can get.",
      "Every SPC convective day from 2005 to the last year in SPC's finished tornado database is stored with the morning outlook's areas (2, 5, 10, 15, 30, 45 and 60% and the strong tornado area) and the tornadoes that really happened. For Day 2 the afternoon Day 2 outlooks from 2020 on are used, the first years SPC drew Day 2 tornado chances.",
      "Today's outlook is matched to the 40 most similar past days (the highest chances count most, and the time of year a little), each weighted by how alike it is. Their real totals are spread across 13 outcomes, from none to 150 or more, smoothed so neighboring outcomes share a little chance.",
      "Tested by hiding each past day and forecasting it from the rest, the middle answer lands about a third closer to the truth than always guessing the usual day. Huge outbreaks are rare, so on the biggest days the range is wide on purpose. Totals use SPC's finished database, which counts each tornado once, so early storm report counts often run higher.",
    ],
  },
  longtrack: {
    lead: "Research based recipe; path lengths are a guide, not a promise.",
    body: [
      "Long track tornadoes cause most tornado deaths. Studies of them (Garner 2012 and others) find the same recipe: strong deep shear, fast moving storms, low cloud bases, strong spin in the lowest kilometer and storms that ride along a boundary instead of crossing it.",
      "Only where tornadoes are possible at all (the Significant Tornado Parameter at 0.5 or more with real instability), this reads the HRRR's 0 to 6 km shear, its storm motion, the cloud base height, 0 to 1 km helicity and the surface boundaries from the sharpest changes in moisture and temperature. How long a tornado can last grows with the spin, low bases, shear and a storm running along a boundary; times the storm's speed, that gives a path length.",
      "The map shows the longest path the evening allows: Short Lived (3 to 10 miles), Long Lived (10 to 25), Long Track (25 to 50) and Extreme Track (50 or more). Chance of 25+ miles is the share of the last three HRRR runs at Long Track or more at 00Z. Each spot says which way storms will move, how fast, and how many tornadoes of 25 miles or more are on record nearby.",
      "Most tornadoes on any day stay short even where the setup favors long tracks; this says how far one could go, not that one will.",
    ],
  },
  night: {
    lead: "A guide to where warnings matter most, not a tornado forecast of its own.",
    body: [
      "A tornado at 2 in the morning in a county full of mobile homes is far deadlier than one at 4 in the afternoon over open fields. Studies of tornado deaths find tornadoes after dark kill about twice as many people per tornado, and mobile homes hold a large share of deaths though they are a small share of homes.",
      "Every 3 hours over the next 18, this takes the tornado ingredients from the newest HRRR run (the effective-layer Significant Tornado Parameter), multiplies them by a night factor (1 in daylight, 1.5 after dark, 2.2 from 11 PM to 6 AM when most people are asleep) and by the county's vulnerability from the Census (its share of mobile homes and how many people live there), and keeps the worst hour.",
      "Levels run Lower, Elevated, High and Extreme Impact. Each spot says when it peaks, the county's mobile home share and population, and the tornado ingredients there.",
      "If you live in a lit area tonight, have a way to wake up: a NOAA Weather Radio with an alarm, or phone alerts turned on and loud. Mobile homes are not safe in a tornado; know where you will go before storms arrive.",
    ],
  },
  scp: {
    lead: "Good for where supercells could thrive.",
    body: [
      "The Supercell Composite Parameter weighs whether a storm would rotate as a supercell: most-unstable CAPE, effective storm-relative helicity and deep-layer shear (Thompson's effective-layer version), cut down where the cap is strong. Evening peak is the highest value from 21Z to 03Z; Chance of 1+ is the share of the last three HRRR runs at 1 or more at 00Z.",
      "Each top spot carries a storm-mode hint: deep shear crossing the edge of the instability (where storms start) favors discrete supercells; shear running along it tends to line storms up.",
      "1 and up favors supercells, which bring most large hail and strong tornadoes; above 8 is a classic supercell day. Left-moving storms are left off.",
      "The spots checked against what happens are only those where at least two of the last three HRRR runs agree and the HRRR actually grows a rotating storm nearby (updraft helicity of 75 m²/s² or more in the evening); then tornado and inch hail reports decide, allowing 48 hours for late reports.",
    ],
  },
  dcp: {
    lead: "Fair: derechos need storms to organize first.",
    body: [
      "The Derecho Composite Parameter (Evans and Doswell) looks for long-lived, damaging wind storms: downdraft CAPE (how hard cold air can crash down out of a storm), most-unstable CAPE, 0–6 km shear and a fast 0–6 km mean wind to carry the line along. From the HRRR at this evening's peak (or as far ahead as the latest run reaches).",
      "The HRRR doesn't carry downdraft CAPE, so it is worked out here: a parcel let down from the drier of 700 and 500 mb at its wet-bulb temperature to the ground. 2 and up favors derecho-producing systems once a line of storms gets going.",
      "DCP was built for places a storm complex already exists, so the map counts it in full only within about 125 miles of an organized line in the HRRR (40 dBZ, 60+ miles long, in the three hours before) and at a third elsewhere. The HRRR's own hourly peak gusts weigh it too (half at 30 mph or less, full at 58 mph and up). Each top spot says where a complex would race, from the Corfidi vectors (cloud-layer mean wind and the low-level jet).",
      "Spots are checked against wind damage reports only where the two HRRR runs before this one agree with it and the HRRR actually builds 45 dBZ storms nearby during the window, allowing 48 hours for late reports.",
    ],
  },
  ltg: {
    lead: "Good for the next few hours.",
    body: [
      "The HRRR forecasts lightning itself: flashes per square kilometer every five minutes, from the ice and graupel moving up and down inside its storms. This is the most each spot gets over the next three hours.",
      "The latest real strikes (the last two frames of NOAA's nowCOAST lightning density) are blended in, nudged 40 minutes along the steering wind so they sit where the storms are heading. Each region's model numbers are also scaled by how they have compared with real strikes lately, so a run that keeps over- or under-doing lightning gets corrected.",
      "Isolated means the odd strike; frequent and up means lightning every few seconds nearby. Any thunder you hear means you are close enough to be struck, so head indoors.",
    ],
  },
  first: {
    lead: "Placement within about 50 miles half the time; timing within 1–2 hours.",
    body: [
      "Where the first storms of the day break through the cap is one of the hardest things to forecast, and one of the most useful for chasing. This engine asks the last four HRRR runs together (a time-lagged ensemble): in each, a new storm is an echo of 35 dBZ or more with none within 25 miles the hour before. The RRFS ensemble's 14 members join them, through its chance of a 40 dBZ echo appearing where it had none within 25 miles the hour before. The chance is the share of all those members that start a storm within 25 miles of a spot in the next 6 hours.",
      "For the first hour, GOES satellite watches for towers growing now: cloud tops 6 K or more colder than any top nearby 15 minutes earlier, still between about −45 and 0 °C, away from storms radar already has. Where they are, the first hour is near-certain.",
      "The chances are then smoothed over about 40 km, the way SPC's own guidance is, and calibrated against how this engine's flagged chances have verified over the last 60 days.",
      "That share is weighed by the newest run's support: whether the cap (the inhibition, CIN) is weakening over the next three hours, and whether the surface winds are converging, which gives the air its push. Places without the instability to use (most-unstable CAPE under 100 J/kg) are left out, so winter rain bands don't count as storms.",
      "Switch to Timing to see when the first storms start, soonest on top. Each listed spot gives the time, how many runs agree and why.",
      "A spot of 35% or more is checked against radar (any storm NOAA's ProbSevere tracked within 25 miles) only where at least two of the last three HRRR runs start storms there within two hours of each other, and only in their agreed time with 90 minutes either side, which takes out most of the timing misses.",
    ],
  },
  rwrap: {
    lead: "Fair to good: storm type is forecast right about two times in three.",
    body: [
      "Some supercells drop their rain far from the tornado, so it stands out against clear sky (low-precipitation, LP). Others wrap it in curtains of heavy rain, where it can't be seen coming (heavy-precipitation, HP), the most dangerous kind for anyone on the road or chasing.",
      "Research by Rasmussen and Straka (1998) found the difference is mostly the wind at anvil level relative to the storm: weak flow (under about 18 m/s) lets the rain fall back around the updraft; strong flow (over about 28 m/s) carries it away. From this evening's HRRR (about 7 p.m. Central) the index weighs that wind 9 to 11 km above the ground (Thompson's layer, which separates rain-wrapped from classic supercells best) against the model's own storm motion (Bunkers right mover) for 60%, deep moisture (precipitable water) for 30% and a low cloud base for 10%, from 1 (visible) to 100 (rain-wrapped).",
      "It is shown only where supercells are possible (Supercell Composite 1 or more). Storms that merge or run into each other often turn HP whatever the forecast said.",
      "The live list scores the rotating storms ProbSevere is tracking right now the same way, from the 4–6 km storm-relative wind and moisture ProbSevere attaches to each (Brooks and others, 1994). For the two leading storms (or any you tap), your phone also reads the nearest radar's lowest scan and counts how many of 16 sides of the rotation have heavy rain (35 dBZ and up) 1 to 5 miles out: a classic storm's hook leaves its inflow side open, a rain-wrapped one is wet nearly all the way round. Once read, the score leans 60% on what radar sees.",
    ],
  },
  blizz: {
    lead: "Wind good, snowfall fair, visibility fair to poor.",
    body: [
      "The National Weather Service calls it a blizzard when gusts reach 35 mph with snow, falling or blowing, cutting visibility to a quarter mile or less for three hours or more.",
      "This counts the hours each place meets all three parts of that test together over the next two days: the newest HRRR run every 2 hours out to 18, then the newest 48-hour run (from 00, 06, 12 or 18Z) every 3 hours. Wind: gusts of 35 mph. Visibility: a quarter mile, from the model's falling snow or from blowing snow. Loose snow: falling now, or fresh (snowed within the last day) and at least 2 inches deep. Older and crusted snow are left out.",
      "Snow on the ground starts from NOAA NOHRSC's National Snow Analysis (observed depth from stations, aircraft and satellite) instead of the model's guess, plus whatever the model snows after it. Whether it blows follows Li and Pomeroy's research: dry snow starts drifting at a 10 m wind of about 19 mph at −5 °C and less in deeper cold; snow that fell in the last day blows at that, older snow needs about 4 mph more, and snow that has thawed above freezing since it fell is crusted and doesn't blow at all. Visibility drops to a quarter mile at about one and a half times the wind that starts it moving.",
      "The model's visibility in falling snow is its weakest part, so marginal places can still get false alarms. Interstates are drawn bright so you can see which ones cross the whiteout areas.",
      "Only places where the test holds for three hours in a row are flagged, and only where NOAA's National Blend of Models (bias corrected gusts and visibility) also brings 30 mph gusts with a mile or less at some point in the window. Each is checked while it happens against airport reports (near blizzard: half a mile or less with 30 kt winds) and afterwards against Weather Service blizzard reports, allowing 48 hours for late ones.",
    ],
  },
  mode: {
    lead: "New engine: storm mode is hard to forecast, so read it as odds, not a promise.",
    body: [
      "How storms organize decides what they do: discrete supercells bring the strong tornadoes and the biggest hail, squall lines (QLCS) bring long swaths of damaging wind and quick spin-up tornadoes, multicell clusters bring hail and bursts of wind, and pulse storms rise and collapse in an hour with brief downbursts and small hail.",
      "For this evening (about 4, 7 and 10 p.m. Central) this reads the newest HRRR run and weighs, at every 3 km point where storms can form, the ingredients forecasters use. Deep shear (0 to 6 km): weak shear gives pulse storms, moderate gives multicells, strong shear organizes supercells and lines. Its angle to the boundary: storms start along fronts, drylines and outflow (found here in the sharp edges of the surface dew point), and shear crossing the boundary lets each storm stand alone, while shear running along it lines them up. Instability (CAPE), low level spin (0 to 1 km helicity) and rotating updrafts in the model itself favor supercells; strong downdrafts (DCAPE, estimated here from how dry the air is a few miles up and how fast it cools with height) and storms filling a wide area favor cold pools that grow into lines.",
      "The first map shows the most likely mode and the second the chance of supercells if storms form. Each listed place gives all four odds and the ingredients behind them. Storms that merge or ride an outflow can change mode within an hour, so compare with radar as the evening goes.",
    ],
  },
  hodo: {
    lead: "New engine: the shape is read from six heights, so it is coarser than a full sounding.",
    body: [
      "A hodograph traces the tip of the wind arrow as you go up through the air. Its shape says how storms will behave: a short one means weak shear (pulse storms); a long straight one means storms split into right and left moving supercells, with large hail more likely than tornadoes, or line up when they move along it; one that curves clockwise favors right moving supercells, and strong clockwise curving in the lowest few kilometers with plenty of low level spin (0 to 1 km helicity of 150 m²/s² or more) is the classic tornado hodograph; curving counterclockwise favors left movers; and one that loops back over itself means slow, erratic storms.",
      "For this evening (about 7 p.m. Central) the newest HRRR's winds at 10 m, 80 m and the 925, 850, 700 and 500 mb levels, placed at their heights above the ground, are read at every point with enough storm fuel (most unstable CAPE of 250 J/kg or more). Levels below the ground in the mountains are skipped. The shape: how far the path bows away from a straight line, how much it turns and which way, and whether it crosses itself.",
      "The same classifier reads the full sounding on the 3D Soundings page (Hodograph view), where every 250 m of wind is used. Places in the list are where the tornado hodograph shows up, ranked by low level spin.",
    ],
  },
  ice: {
    lead: "New engine: road surface temperature is the model's weakest part, so read it as a heads up.",
    body: [
      "Black ice is a thin, clear glaze that looks like wet pavement. It forms when water meets a road surface at or below freezing, so this follows both: the HRRR's ground surface temperature (roads track it closely, and bridges and overpasses run a degree or two colder because they lose heat from below too) and every way water gets onto the road.",
      "From worst to mildest: freezing rain falling on a frozen road; rain, or snow melting on a road above freezing, that is still on the road when the surface drops below 32 °F within the next six hours (dry air and wind dry it first and lower the risk); freezing fog leaving a glaze; and frost where the dew point reaches the road surface on a calm, clear night.",
      "It reads the newest HRRR run every two hours out to 17 hours, plus the last six hours of analyses for roads already wet when the run starts, and keeps each place's worst hour with its cause. Where only bridges and overpasses get cold enough, the score is halved and the list says so. Snow falling at the time is left out: that is a snow covered road, not black ice.",
      "Treated roads, traffic and sun on pavement all change what actually happens, so slow down on bridges, ramps and shaded stretches whenever the map shows color near you.",
    ],
  },
  lake: {
    lead: "New engine: the bands are the HRRR's own, so they can be a county off.",
    body: [
      "When cold air crosses a much warmer lake, the lake heats and moistens it from below and it rises into narrow bands of heavy snow that come ashore on the downwind side: Buffalo off Lake Erie, Tug Hill off Lake Ontario, western Michigan off Lake Michigan, the Upper Peninsula off Lake Superior, and also off the Great Salt Lake and Lake Champlain.",
      "For every shore point within reach, this follows the wind about a mile up (850 mb) backward across the water. Lake effect is on where that path crosses at least 25 miles of open, ice free water (the fetch) and the lake is at least 13 °C warmer than the air a mile up, the classic threshold. There the HRRR's own snowfall, which draws the bands, is added up over the next 17 hours at 10 to 20 inches of snow per inch of water, fluffier in colder air.",
      "Each top spot says which lake feeds it, its heaviest hour and how strong the lake to air contrast is. A small shift in the wind moves a band a whole county, so check again before you travel.",
    ],
  },
  ml: {
    lead: "Experimental: a learned outlook, scored every day against SPC.",
    body: [
      "SPC's forecasters draw the official outlook. This one is drawn by a computer model we trained, the way Colorado State University's machine learning outlook works: gradient boosted decision trees (LightGBM) that learned from every day since March 2021 how the GFS model's forecast for an afternoon and evening compared with what SPC's storm reports showed.",
      "For each box of a one degree grid over the lower 48 it reads the GFS's instability (CAPE and lifted index), the convective inhibition, deep layer shear, low level winds, helicity, moisture, lapse rates and convective rain, the strongest of each nearby, and the place and time of year. One model per hazard per day turns those into the chance of a report within 25 miles, the same thing SPC's probabilities mean, and isotonic calibration on a held out year keeps a 15% meaning 15%.",
      "The chances are drawn with SPC's own colors and turned into the categorical risk with SPC's own rules. The bars show how much each ingredient pushed the odds up where they are highest (from the trees' own feature contributions). Every morning yesterday's Day 1 is scored against the reports, next to SPC's morning outlook, so you can see how it really does. It is not official: always follow SPC and your local Weather Service office.",
    ],
  },
  structure: {
    lead: "A guide for photographers; beauty is in the eye of the chaser.",
    body: [
      "Chasers and photographers want structure, not just danger: striated supercells, stacked plates, shelf clouds and the mothership look. Those need three things at once: storms that can rotate, air clear enough to see them and low sun to light them.",
      "At 21Z, 00Z and 03Z of the newest HRRR run this scores CAPE and 0–6 km shear (storms that build and rotate), cloud base height, precipitable water and wildfire smoke (how much of the storm you can actually see), and the sun's height where you are (golden hour is best, after sunset nothing). Dry air with strong instability, strong shear and high bases is the low precipitation supercell recipe, and it adds a bonus. The best hour is kept.",
      "Levels run Hazy, Visible, Photogenic and Mothership. Each spot says where to stand so the sun is behind you, the low precipitation supercell odds, the cloud base and whether rain or smoke may hide the view. It scores the look if storms form; it is not a storm forecast.",
    ],
  },
  sunset: {
    lead: "Right about two times in three on good vs. poor; less a day out.",
    body: [
      "A colorful sunset needs clouds to catch the light, but not in the way: high and middle clouds overhead (best near half cover), little low cloud, and a clear horizon toward the sun so its last light can get under them.",
      "At each place's own next sunset (and sunrise) this reads the HRRR's low, middle and high cloud there and along the line toward the sun 60 to 400 km out, the smoke over you and toward the sun (HRRR-Smoke's column of wildfire smoke, as an optical depth: a little deepens the reds, heavy smoke dims them), the humidity, and whether rain fell in the two hours before, which leaves the air clean.",
      "For sunsets in the next three hours, what GOES satellite sees now counts more the nearer sunset is: its infrared cloud tops split into high (colder than −28 °C), middle (−28 to −8 °C) and low cloud (warmer, but colder than the ground), there and along the sun line.",
      'The model is weakest at thin high clouds, which make the best sunsets, and "good" is a matter of taste. Right after the sun sets where you are, this page asks for a star rating: members\' stars are compared with the score and tune how much each part counts.',
    ],
  },
  rainbow: {
    lead: "About 50–70% right with live radar; poor more than an hour ahead.",
    body: [
      "The physics is exact: a rainbow forms 42° around the point straight opposite the sun, so you need the sun behind you and lower than 42°, rain in front of you, and sunlight reaching that rain.",
      "For each place this checks NOAA's national radar 5 to 20 km opposite the sun, GOES satellite for open sky toward the sun, and the sun's height. For +30 and +60 minutes the rain and cloud are carried forward on each shower's own tracked motion (NOAA's ProbSevere storms within 50 miles), or the HRRR's 700 mb wind away from them, and the sun moves on. Heavier showers (40 dBZ and up) count a little more and light ones a little less, since bigger drops make brighter bows. The list says which way to look and how high the top of the bow will stand.",
      "Showers are small and short-lived, and satellite can't always tell thin cloud from clear sky. Seen one? Tell us below (the page asks when a rainbow is likely near your saved place); members' sightings are how this engine is checked.",
    ],
  },
  deer: {
    lead: "Points the right way; the effects are modest.",
    body: [
      "Deer move most at dawn and dusk, more after a cold snap, more as pressure rises behind a front, and less in strong wind or heavy rain. Studies that GPS-collared deer find these effects are real but modest; a sharp drop below recent temperatures is the best supported. The moon matters little, so it is left out.",
      "Each window gets a score weighted the way the collar studies found: light 50%, colder than the two days before 20%, wind 14%, pressure change 8%, rain 8%. The rut lifts the whole day, from each state's own peak as its wildlife agency reports it (zones where a state's rut runs months apart: South Florida breeds in late summer, south Alabama and Mississippi in January, South Texas in December), and your own state's dates from admin; outside the rut the best hour tops out at 80.",
      "The opening days of each state's firearms season cut daylight movement (by a fifth for three days, a tenth to day ten), since hunting pressure pushes deer to move after dark. Openers follow each state's usual rule and can shift a few days by year or zone.",
      "The map is an outlook for the lower 48, Days 1 to 3, drawn like SPC's: every half degree is scored at its own dawn and dusk from the GFS model's 3-hourly forecast (recomputed with each new run), with Day 1's temperature and wind from the 3 km HRRR where its 48-hour run reaches, and the better window counts. Categories run Fair, Good, Very good, Excellent and Peak.",
      "Tap the map (or use your place) for that spot's next three days hour by hour from Open-Meteo, legal shooting hours, today's season and where to sit with the wind. Season dates are kept in admin; always check the state's regulations. Log deer you see: reports tune the weights.",
    ],
  },
  fish: {
    lead: "A conditions guide built on anglers' wisdom; reports make it better.",
    body: [
      "The science is thin: solunar theory has little evidence and the pressure effect is mostly anglers' rule of thumb. This scores what anglers swear by, hour by hour: low light at dawn and dusk (20%), the moon's major periods (overhead and underfoot) and minor ones (rise and set) (20%), pressure (25%: slowly falling ahead of a front is best, a fast rise behind one is worst), a light chop (10%) and clouds (10%) for the species that like them, and water in the species' comfortable range (15%).",
      "The map is an outlook for the lower 48, Days 1 to 3, drawn like SPC's: every half degree is scored at its own dawn and dusk from the GFS model's 3-hourly forecast (recomputed with each new run), using measured water wherever it exists: about 2,000 USGS stream and lake gauges reporting now, NOAA's Great Lakes buoys and the Great Lakes satellite analysis (GLSEA), blended with the five-day air temperature estimate farther than 15 miles from a measurement. Categories run Fair, Good, Very good, Excellent and Peak.",
      "Pick a species; tap the map or use your place for three days hour by hour, with water from the nearest gauge, buoy or lake satellite reading (or estimated from the past week's air), the best times and when the next front passes.",
      "On a river, the nearest USGS flow gauge within 10 miles is checked against its normal for the date: muddy high water (over 1.5 times normal, or in the top 5% for the date) cuts the score, more so while it is still rising.",
      "Log your catches: they are compared with the score and tune the weights over time.",
    ],
  },
  ri: {
    lead: "Honest odds for one of forecasting's hardest calls.",
    body: [
      "Rapid intensification, 35 mph or more of strengthening in a day, turns tropical storms into major hurricanes overnight and is behind many of the worst hurricane surprises.",
      "The recipe: deep warm water that won't churn up cold (ocean heat content, not just the surface temperature), low wind shear so the storm stays stacked, a moist middle atmosphere so dry air can't choke it, room left below the strongest a storm could get, and a tightly organized core.",
      "This reads NHC's own SHIPS guidance for each storm, which measures all of those along the forecast track from the GFS and ocean analyses, and shows the consensus of its three RI models (SHIPS-RII, logistic and Bayesian). The ring is the chance of 30 kt (35 mph) or more in 24 hours; the bars give each window SHIPS forecasts, and the map colors the track ahead by how favorable the water, shear and moisture are.",
      "Levels: Steady, Strengthening (10 kt or more in a day expected), Rapid (25% or more for 30 kt in 24 h) and Explosive (20% or more for 40 kt in 24 h). Even the best models miss many RI events, so these are odds, not a promise.",
    ],
  },
  coast: {
    lead: "Official NHC data in our design; only on when NHC issues advisories for a U.S. threat.",
    body: [
      "Storm surge kills more people in hurricanes than wind. When a hurricane or tropical storm threatens the U.S., the National Hurricane Center runs P-Surge: hundreds of storm tracks, sizes and strengths spread around its forecast, each pushed through its surge model, giving the chance that water rises more than 3, 6 or 9 feet above the ground on every stretch of coast within the next three days.",
      "It also publishes when tropical-storm-force winds (39 mph) are likely to arrive: the earliest reasonable time (a 1 in 10 chance they come sooner) and the most likely time. That arrival is the deadline to finish preparing, since outdoor work gets dangerous once those winds start.",
      "The map shows the surge odds for the height you pick as dots and the most likely arrival as shaded squares. Below are the coast's worst stretches (about 15 miles each, named for the nearest town) and every place you have saved.",
      "When nothing is threatening, an example from Hurricane Helene (2024) can be shown, clearly labeled as the past.",
    ],
  },
  tctor: {
    lead: "Good for the broad zone; band tornadoes are brief.",
    body: [
      "Landfalling tropical storms and hurricanes spawn quick tornadoes in their outer rain bands, mostly on the right side of the track and 50 to 400 miles from the center.",
      "This multiplies 0–1 km storm-relative helicity by 0–3 km CAPE from the HRRR, weighted by where around the storm tornadoes really happen. When no storm is close, the map stays empty.",
      "Shear-relative quadrant: the 0–6 km wind shear around each storm (200 to 500 miles out) points downshear. Research on tropical tornadoes (Edwards; Schenkel and others, 2020) puts most of them downshear right, then downshear left, so those sides weigh most. Where the shear is too weak to read, the side is set by how tornadoes have sat relative to storm motion in the past.",
      "Along the forecast track: the storm is moved along the National Hurricane Center's forecast points every 6 hours for the next 48 hours (the HRRR's long runs), and each spot keeps its worst time, listed with each top spot.",
      "Calibrated with history: how risk falls off with distance from the center comes from SPC's tropical tornado database (TCTOR, all 1,783 tropical cyclone tornadoes 1995–2023): it peaks 250 to 400 km (150 to 250 miles) out, half are within 303 km, and few are past 500 km.",
    ],
  },
};

/** The beam readout where someone taps, with radars that are down taken out. */
function beamAt(b: Blind, down: Set<number>, lat: number, lon: number) {
  const got = beamAtPixel(b, pixelAt(b, lat, lon), down);
  if (!got) return null;
  const dead = b.r1[pixelAt(b, lat, lon)];
  if (got.radar === NONE)
    return {
      ft: -1,
      id: "",
      kind: "",
      mi: 0,
      low: 0,
      lost: b.radars[dead]?.id ?? "",
    };
  const r = b.radars[got.radar];
  return {
    ft: got.step * b.stepFt,
    id: r.id,
    kind: r.kind,
    mi: milesTo(r, lat, lon),
    low: r.low,
    lost: got.lost ? (b.radars[dead]?.id ?? "") : "",
  };
}

/** Paints the blind-spot grid in the (editable) band colors; lost coverage is striped. */
function blindImage(b: Blind, down: Set<number>, colors: Colors) {
  const { width, height } = b;
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(width, height);
  const rgbOf = (hex: string, alpha: number) => {
    const h = hex.replace("#", "");
    const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, alpha];
  };
  const rgb = BLIND_BANDS.map((x, i) =>
    rgbOf(pick(colors, `engine:blind:${i}`, x.color), i === 0 ? 90 : 150),
  );
  const lost = rgbOf(pick(colors, "engine:blind:lost", BLIND_LOST.color), 200);
  for (let k = 0; k < width * height; k++) {
    const got = beamAtPixel(b, k, down);
    const band = got ? bandOf(b, got.step) : 0;
    const x = k % width;
    const y = (k / width) | 0;
    img.data.set(got?.lost && (x + y) % 6 < 2 ? lost : rgb[band], k * 4);
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL("image/png");
}

/** FIRMS satellite codes in plain words. */
const satName = (s: string) =>
  ({
    N: "Suomi NPP",
    N20: "NOAA-20",
    N21: "NOAA-21",
    "1": "NOAA-20",
    T: "Terra",
    A: "Aqua",
  })[s] ?? s;

/** What a listed spot's time means, by engine and view. */
/** One field engine's map, unpacked. */
async function fetchField(id: FieldId, v?: string): Promise<FieldData> {
  const r = await fetch(`/api/engines/field?e=${id}${v ? `&v=${v}` : ""}`);
  if (!r.ok) throw new Error(String(r.status));
  const d: FieldData = await r.json();
  return { ...d, areas: unpackAreas(d.areas), alt: unpackAreas(d.alt) };
}

const whenLabel = (e: Engine, view: number) =>
  e === "first"
    ? "First storms around"
    : e === "sunset"
      ? view === 1
        ? "Sunrise"
        : "Sunset"
      : "Best around";
const when = (t: number) =>
  new Date(t).toLocaleString("en-US", {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });

/** "Mon" for a YYYY-MM-DD date. */
const weekday = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    timeZone: "UTC",
  });

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });

// The forecast engines report card (F10) loads with the tab.
const ForecastCard = dynamic(
  () => import("./ForecastCard").then((m) => m.ForecastCard),
  { ssr: false },
);

export function EnginesTab({
  colors,
  items = {},
  only,
  confidence = DEFAULT_CONFIDENCE,
}: {
  colors: Colors;
  /** The owner's switches (admin → Extras): hidden engines are left out, off ones greyed. */
  items?: ExtrasStates;
  /** One engine on a page of its own, without the picker. */
  only?: string;
  /** Each engine's confidence level and the levels' colors (admin → Extras). */
  confidence?: Confidence;
}) {
  const shown = only
    ? ENGINES.filter((e) => e.id === only)
    : ENGINES.filter((e) => stateOf(items, e.id) !== "hidden");
  const usable = only
    ? shown
    : shown.filter((e) => stateOf(items, e.id) === "on");
  const [engine, setEngine] = useState<Engine>(usable[0]?.id ?? "tor");
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [surge, setSurge] = useState<SurgeData | "error" | null>(null);
  const [view, setView] = useState(0);
  const timing = engine === "first" && view === 1;
  const [rainbow, setRainbow] = useState<RainbowData | "error" | null>(null);
  const [species, setSpecies] = useState<SpeciesId>("bass");
  const [placeMaps, setPlaceMaps] = useState<
    Record<string, PlaceMap | "error">
  >({});
  const [spot, setSpot] = useState<{
    lat: number;
    lon: number;
    label: string;
  } | null>(() => {
    try {
      const p = readPlaces();
      const a = p.list.find((x) => x.id === p.active) ?? p.list[0];
      return a ? { lat: a.lat, lon: a.lon, label: a.label } : null;
    } catch {
      return null;
    }
  });
  const [detail, setDetail] = useState<Record<string, PlaceData | "error">>({});
  const [wraps, setWraps] = useState<
    { at: string; storms: WrapStorm[] } | "error" | null
  >(null);
  const [beam, setBeam] = useState<ReturnType<typeof beamAt> | "none" | null>(
    null,
  );
  const [map, setMap] = useState<MaplibreMap | null>(null);
  const [fields, setFields] = useState<
    Partial<Record<FieldId, FieldData | "error">>
  >({});
  const engineRef = useRef(engine);
  /** Radar Blind Spot's grid and the radars down now, loaded the first time it is opened. */
  const blindRef = useRef<{ data: Blind; down: Set<number> } | null>(null);
  const [blindState, setBlindState] = useState<
    { down: string[]; at: string } | "loading" | "error" | null
  >(null);
  useEffect(() => {
    engineRef.current = engine;
  });

  // Refresh keys (Fix list 2026-10-30 #1): each engine looks for newer data in the background
  // and lights its key's marker; what is on screen only changes when the key is pressed.
  const [fresh, setFresh] = useState<Partial<Record<Engine, boolean>>>({});
  const [pulling, setPulling] = useState(false);
  const waiting = useRef<
    Partial<Record<Engine, Record<string, () => unknown>>>
  >({});
  /** Newer data for `e` (from source `slot`) is in hand or one fetch away: hold it. */
  const hold = useCallback((e: Engine, slot: string, apply: () => unknown) => {
    waiting.current[e] = { ...waiting.current[e], [slot]: apply };
    setFresh((f) => (f[e] ? f : { ...f, [e]: true }));
  }, []);
  /** What each engine is showing (its scan time or model run), to compare news against. */
  const stamps = useRef<Partial<Record<string, string>>>({});

  const torColor = (i: number) =>
    pick(colors, `engine:tor:${i}`, TOR_BINS[i].color);
  const blindColor = (i: number) =>
    pick(colors, `engine:blind:${i}`, BLIND_BANDS[i].color);
  const fieldColor = (id: FieldId | OutdoorId, i: number) =>
    pick(colors, `engine:${id}:${i}`, bandsOf(id).colors[i]);
  const outColor = (i: number) =>
    pick(colors, `engine:outmap:${i}`, OUTMAP_BANDS.colors[i]);
  const bandColor = (id: FieldId | OutdoorId, v: number) =>
    fieldColor(
      id,
      Math.max(
        0,
        bandsOf(id).levels.findLastIndex((l) => v >= l),
      ),
    );
  const surgeColor = (i: number) =>
    pick(colors, `engine:surge:${i}`, SURGE_BANDS[i].color);
  const timeColor = (i: number) =>
    pick(colors, `engine:firstT:${i}`, FIRST_TIME_BANDS[i].color);
  const probColor = (i: number) =>
    pick(colors, `engine:prob:${i}`, PROB_BANDS.colors[i]);
  const pyroColor = (i: number) =>
    pick(colors, `engine:pyrocb:${i}`, PYRO_BINS[i].color);

  // A model engine's map is read once per visit (the server keeps it 30 minutes); `v` (a
  // refresh) reads the stored map past the server's own copy.
  const loadField = useCallback(
    (id: FieldId, v?: string) =>
      fetchField(id, v).then((d) => setFields((f) => ({ ...f, [id]: d }))),
    [],
  );
  const want = isField(engine) && !fields[engine] ? engine : null;
  useEffect(() => {
    if (!want) return;
    let live = true;
    fetchField(want)
      .then((d) => live && setFields((f) => ({ ...f, [want]: d })))
      .catch(() => live && setFields((f) => ({ ...f, [want]: "error" })));
    return () => {
      live = false;
    };
  }, [want]);

  // A newer model run stored for the open field engine lights its key (checked every 5 min).
  const fieldOpen = isField(engine) ? engine : null;
  useEffect(() => {
    if (!fieldOpen) return;
    const check = () =>
      document.visibilityState === "visible" &&
      fetch(`/api/engines/stamp?e=${fieldOpen}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { cycle: string | null } | null) => {
          const shown = stamps.current[fieldOpen];
          if (d?.cycle && shown && d.cycle !== shown)
            hold(fieldOpen, "field", () => loadField(fieldOpen, d.cycle!));
        })
        .catch(() => undefined);
    const t = setInterval(check, 300_000);
    return () => clearInterval(t);
  }, [fieldOpen, hold, loadField]);

  // Lightning surges every two minutes while that engine is open and the page is visible.
  useEffect(() => {
    if (engine !== "surge") return;
    let live = true;
    const load = (first: boolean) =>
      document.visibilityState === "visible" &&
      fetch("/api/engines/surge")
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d: SurgeData) => {
          if (!live) return;
          if (first || !stamps.current.surge) setSurge(d);
          else if (d.at !== stamps.current.surge)
            hold("surge", "live", () => setSurge(d));
        })
        .catch(() => live && setSurge((x) => x ?? "error"));
    load(true);
    const t = setInterval(() => load(false), 120_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [engine, hold]);

  // The rotating storms' rain-wrap, every two minutes while that engine is open.
  useEffect(() => {
    if (engine !== "rwrap") return;
    let live = true;
    const load = (first: boolean) =>
      document.visibilityState === "visible" &&
      fetch("/api/engines/rainwrap")
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d: { at: string; storms: WrapStorm[] }) => {
          if (!live) return;
          if (first || !stamps.current.wraps) setWraps(d);
          else if (d.at !== stamps.current.wraps)
            hold("rwrap", "live", () => setWraps(d));
        })
        .catch(() => live && setWraps((x) => x ?? "error"));
    load(true);
    const t = setInterval(() => load(false), 120_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [engine, hold]);

  // Rainbow chances every five minutes while that engine is open.
  useEffect(() => {
    if (engine !== "rainbow") return;
    let live = true;
    const load = (first: boolean) =>
      document.visibilityState === "visible" &&
      fetch("/api/engines/rainbow")
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d: RainbowData) => {
          if (!live) return;
          if (first || !stamps.current.rainbow) setRainbow(d);
          else if (d.at !== stamps.current.rainbow)
            hold("rainbow", "live", () => setRainbow(d));
        })
        .catch(() => live && setRainbow((x) => x ?? "error"));
    load(true);
    const t = setInterval(() => load(false), 300_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [engine, hold]);

  // Deer and fishing maps once per visit (per species), and the chosen place's three days.
  const mapKey =
    engine === "deer" ? "deer" : engine === "fish" ? `fish:${species}` : null;
  const needMap = mapKey && !placeMaps[mapKey] ? mapKey : null;
  /** Shows a Deer/Fishing outlook; a newer one also renews the picked place's days. */
  const showPlaceMap = (key: string, d: PlaceMap) => {
    setPlaceMaps((m) => ({
      ...m,
      [key]: {
        ...d,
        days: d.days.map((x) => ({ ...x, areas: unpackAreas(x.areas) })),
      },
    }));
    setDetail((m) =>
      Object.fromEntries(
        Object.entries(m).filter(([k]) => !k.startsWith(`${key}@`)),
      ),
    );
  };
  useEffect(() => {
    if (!needMap) return;
    let live = true;
    const [e, sp] = needMap.split(":");
    fetch(`/api/engines/place?e=${e}${sp ? `&sp=${sp}` : ""}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(
        (d: PlaceMap) =>
          live &&
          setPlaceMaps((m) => ({
            ...m,
            [needMap]: {
              ...d,
              days: d.days.map((x) => ({ ...x, areas: unpackAreas(x.areas) })),
            },
          })),
      )
      .catch(() => live && setPlaceMaps((m) => ({ ...m, [needMap]: "error" })));
    return () => {
      live = false;
    };
  }, [needMap]);
  const detailKey =
    mapKey && spot
      ? `${mapKey}@${spot.lat.toFixed(2)},${spot.lon.toFixed(2)}`
      : null;
  const needDetail = detailKey && !detail[detailKey] ? detailKey : null;
  useEffect(() => {
    if (!needDetail || !spot) return;
    let live = true;
    const [e, sp] = needDetail.split("@")[0].split(":");
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    fetch(
      `/api/engines/place?e=${e}${sp ? `&sp=${sp}` : ""}&lat=${spot.lat.toFixed(3)}&lon=${spot.lon.toFixed(3)}&tz=${encodeURIComponent(tz)}`,
    )
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(
        (d: PlaceData) => live && setDetail((m) => ({ ...m, [needDetail]: d })),
      )
      .catch(() => live && setDetail((m) => ({ ...m, [needDetail]: "error" })));
    return () => {
      live = false;
    };
  }, [needDetail, spot]);

  // ProbSevere every two minutes while ProbTor is open and the page is visible.
  useEffect(() => {
    if (engine !== "tor") return;
    let live = true;
    const load = (first: boolean) =>
      document.visibilityState === "visible" &&
      fetch("/api/engines/probsevere")
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d: Data) => {
          if (!live) return;
          setFailed(false);
          if (first || !stamps.current.tor) setData(d);
          else if (d.at !== stamps.current.tor)
            hold("tor", "live", () => setData(d));
        })
        .catch(() => live && first && setFailed(true));
    load(true);
    const t = setInterval(() => load(false), 120_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [engine, hold]);

  // The Deer/Fishing outlooks are looked at again every 30 minutes while open.
  const slowKey = mapKey;
  useEffect(() => {
    if (!slowKey) return;
    const [kind, part] = slowKey.split(":");
    const url = `/api/engines/place?e=${kind}${part ? `&sp=${part}` : ""}`;
    const check = () =>
      document.visibilityState === "visible" &&
      fetch(url)
        .then((r) => (r.ok ? r.json() : null))
        .then((d: PlaceMap | null) => {
          const shown = stamps.current[slowKey];
          const now = d?.at;
          if (!d || !shown || !now || now === shown) return;
          hold(engine, "slow", () => showPlaceMap(slowKey, d));
        })
        .catch(() => undefined);
    const t = setInterval(check, 1_800_000);
    return () => clearInterval(t);
  }, [slowKey, engine, hold]);

  // What is on screen, for the checks above.
  useEffect(() => {
    const at = <T extends { at: string }>(x: T | "error" | null) =>
      x && x !== "error" ? x.at : undefined;
    const st: Partial<Record<string, string>> = {
      tor: data?.at,
      surge: at(surge),
      wraps: at(wraps),
      rainbow: at(rainbow),
    };
    for (const [k, v] of Object.entries(fields))
      if (v && v !== "error") st[k] = v.cycle;
    for (const [k, v] of Object.entries(placeMaps))
      if (v && v !== "error") st[k] = v.at;
    stamps.current = st;
  });

  /** A refresh with nothing held: fetch the engine's newest data now, past the edge copies. */
  const pull = async (e: Engine) => {
    const r = `r=${Date.now()}`;
    const get = async <T,>(u: string): Promise<T> => {
      const x = await fetch(u);
      if (!x.ok) throw new Error(String(x.status));
      return x.json();
    };
    const jobs: Promise<unknown>[] = [];
    if (e === "tor")
      jobs.push(
        get<Data>(`/api/engines/probsevere?${r}`).then((d) => {
          setData(d);
          setFailed(false);
        }),
      );
    if (e === "surge")
      jobs.push(get<SurgeData>(`/api/engines/surge?${r}`).then(setSurge));
    if (e === "rwrap")
      jobs.push(
        get<{ at: string; storms: WrapStorm[] }>(
          `/api/engines/rainwrap?${r}`,
        ).then(setWraps),
      );
    if (e === "rainbow")
      jobs.push(get<RainbowData>(`/api/engines/rainbow?${r}`).then(setRainbow));
    if (isField(e)) jobs.push(loadField(e, String(Date.now())));
    if (mapKey && (e === "deer" || e === "fish")) {
      const [k, sp] = mapKey.split(":");
      jobs.push(
        get<PlaceMap>(
          `/api/engines/place?e=${k}${sp ? `&sp=${sp}` : ""}&${r}`,
        ).then((d) => showPlaceMap(mapKey, d)),
      );
    }
    await Promise.all(jobs);
  };
  const refresh = async () => {
    const e = engine;
    const held = waiting.current[e];
    delete waiting.current[e];
    setFresh((f) => ({ ...f, [e]: false }));
    setPulling(true);
    const start = Date.now();
    try {
      if (held) await Promise.all(Object.values(held).map((f) => f()));
      else await pull(e);
    } catch {
      // What is shown stays; the key can be pressed again.
    }
    // Long enough to see the key work.
    const rest = 650 - (Date.now() - start);
    if (rest > 0) await new Promise((ok) => setTimeout(ok, rest));
    setPulling(false);
  };

  const onReady = ({ map: any }: ReadyMap) => {
    const m = any as unknown as MaplibreMap;
    // SPC-style areas: nested, filled and outlined per band.
    const byBand = (color: (i: number) => string, n: number) =>
      [
        "match",
        ["get", "band"],
        ...Array.from({ length: n }, (_, i) => [i, color(i)]).flat(),
        color(0),
      ] as never;
    for (const [id, color, n] of [
      ["torA", torColor, TOR_BINS.length],
      ["fieldA", (i: number) => fieldColor("llj", i), 5],
    ] as const) {
      m.addSource(id, { type: "geojson", data: EMPTY });
      m.addLayer({
        id: `${id}-fill`,
        type: "fill",
        source: id,
        paint: { "fill-color": byBand(color, n), "fill-opacity": 0.45 },
      });
      m.addLayer({
        id: `${id}-line`,
        type: "line",
        source: id,
        paint: {
          "line-color": byBand(color, n),
          "line-width": 1.6,
          "line-opacity": 0.95,
        },
      });
    }
    m.addSource("surge", { type: "geojson", data: EMPTY });
    m.addLayer({
      id: "surge-fill",
      type: "fill",
      source: "surge",
      paint: {
        "fill-color": byBand(surgeColor, SURGE_BANDS.length),
        "fill-opacity": 0.4,
      },
    });
    m.addLayer({
      id: "surge-line",
      type: "line",
      source: "surge",
      paint: {
        "line-color": byBand(surgeColor, SURGE_BANDS.length),
        "line-width": 2,
      },
    });
    m.addSource("tor", { type: "geojson", data: EMPTY });
    m.addLayer({
      id: "tor-fill",
      minzoom: 6.5,
      type: "fill",
      source: "tor",
      paint: {
        "fill-color": [
          "step",
          ["get", "p"],
          torColor(0),
          10,
          torColor(1),
          30,
          torColor(2),
          60,
          torColor(3),
        ],
        "fill-opacity": ["match", ["get", "step"], 0, 0.5, 1, 0.3, 0.16],
      },
    });
    m.addLayer({
      id: "tor-line",
      minzoom: 6.5,
      type: "line",
      source: "tor",
      paint: {
        "line-color": "#ffffff",
        "line-opacity": 0.35,
        "line-width": 0.8,
      },
    });
    // Interstates over the Blizzard areas, from whichever base map loaded.
    const roads = m.getSource("composite")
      ? { source: "composite", "source-layer": "road" }
      : m.getSource("openmaptiles")
        ? { source: "openmaptiles", "source-layer": "transportation" }
        : null;
    if (roads)
      m.addLayer({
        id: "roads-hi",
        type: "line",
        ...roads,
        filter: ["==", ["get", "class"], "motorway"],
        layout: { visibility: "none" },
        paint: {
          "line-color": pick(colors, "engine:roads", "#e2e8f0"),
          "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.8, 9, 2.4],
          "line-opacity": 0.85,
        },
      });
    m.addSource("collide", { type: "geojson", data: EMPTY });
    m.addLayer({
      id: "collide",
      type: "circle",
      source: "collide",
      paint: {
        "circle-color": [
          "step",
          ["get", "score"],
          ...BOUND_POINTS.flatMap((b, i) =>
            i === 0
              ? [pick(colors, "engine:boundpt:0", b.color)]
              : [b.min, pick(colors, `engine:boundpt:${i}`, b.color)],
          ),
        ] as never,
        "circle-radius": 9,
        "circle-stroke-color": "#000000",
        "circle-stroke-width": 1.5,
      },
    });
    m.addSource("fires", { type: "geojson", data: EMPTY });
    m.addLayer({
      id: "fires",
      type: "circle",
      source: "fires",
      paint: {
        "circle-color": [
          "step",
          ["get", "chance"],
          pyroColor(0),
          PYRO_BINS[1].min,
          pyroColor(1),
          PYRO_BINS[2].min,
          pyroColor(2),
          PYRO_BINS[3].min,
          pyroColor(3),
        ],
        "circle-radius": 6,
        "circle-stroke-color": "#000000",
        "circle-stroke-width": 1.2,
      },
    });
    m.addSource("radars", { type: "geojson", data: EMPTY });
    m.addLayer({
      id: "radars",
      type: "circle",
      source: "radars",
      paint: {
        "circle-radius": ["case", ["get", "down"], 6, 3],
        "circle-color": [
          "case",
          ["get", "down"],
          pick(colors, "engine:blind:lost", BLIND_LOST.color),
          "#ffffff",
        ],
        "circle-stroke-color": "#000000",
        "circle-stroke-width": 1,
      },
    });
    m.on("click", (e: MapMouseEvent) => {
      if (engineRef.current === "blind") {
        const b = blindRef.current;
        if (b)
          setBeam(beamAt(b.data, b.down, e.lngLat.lat, e.lngLat.lng) ?? "none");
        return;
      }
      if (engineRef.current === "deer" || engineRef.current === "fish")
        setSpot({
          lat: e.lngLat.lat,
          lon: e.lngLat.lng,
          label: "the spot you tapped",
        });
    });
    show(m, engineRef.current);
    setMap(m);
  };

  const show = (m: MaplibreMap, e: Engine) => {
    const vis = (id: string, on: boolean) =>
      m.getLayer(id) &&
      m.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    vis("torA-fill", e === "tor");
    vis("torA-line", e === "tor");
    vis("fieldA-fill", isField(e) || isPlace(e));
    vis("fieldA-line", isField(e) || isPlace(e));
    vis("collide", e === "bound");
    vis("tor-fill", e === "tor");
    vis("tor-line", e === "tor");
    vis("surge-fill", e === "surge");
    vis("surge-line", e === "surge");
    vis("blind", e === "blind");
    vis("radars", e === "blind");
    vis("fires", e === "pyro");
    vis("roads-hi", e === "blizz" || e === "ice");
  };

  // Radar Blind Spot: the grid (about 0.5 MB) and the radars down now load on first open.
  const blindStarted = useRef(false);
  useEffect(() => {
    if (!map || engine !== "blind" || blindStarted.current) return;
    blindStarted.current = true;
    let live = true;
    loadBlind()
      .then(async (data) => {
        const down = await radarsDown(data).catch(() => new Set<number>());
        if (!live) return;
        blindRef.current = { data, down };
        (map.getSource("radars") as GeoJSONSource | undefined)?.setData({
          type: "FeatureCollection",
          features: data.radars.map((r, i) => ({
            type: "Feature",
            properties: { id: r.id, down: down.has(i) },
            geometry: { type: "Point", coordinates: [r.lon, r.lat] },
          })),
        });
        const [W, S, E, N] = data.bounds;
        map.addSource("blind", {
          type: "image",
          url: blindImage(data, down, colors),
          coordinates: [
            [W, N],
            [E, N],
            [E, S],
            [W, S],
          ],
        });
        map.addLayer(
          { id: "blind", type: "raster", source: "blind" },
          "radars",
        );
        show(map, engineRef.current);
        setBlindState({
          down: [...down].map((i) => data.radars[i].id).sort(),
          at: new Date().toISOString(),
        });
      })
      .catch(() => {
        blindStarted.current = false;
        if (live) setBlindState("error");
      });
    return () => {
      live = false;
    };
  }, [map, engine]); // eslint-disable-line react-hooks/exhaustive-deps -- colors are read once

  // Deer and Fishing cover the lower 48: fit all of it on any screen.
  useEffect(() => {
    if (map && (engine === "deer" || engine === "fish"))
      map.fitBounds(
        [
          [-125, 24.5],
          [-66.5, 49.5],
        ],
        {
          padding: 8,
          duration: matchMedia("(prefers-reduced-motion: reduce)").matches
            ? 0
            : 800,
        },
      );
  }, [map, engine]);

  useEffect(() => {
    if (!map) return;
    const f = isField(engine) ? fields[engine] : undefined;
    const placeAreas =
      engine === "rainbow" && rainbow && rainbow !== "error"
        ? rainbow.maps[view]
        : null;
    const pm =
      mapKey && placeMaps[mapKey] && placeMaps[mapKey] !== "error"
        ? (placeMaps[mapKey] as PlaceMap)
        : null;
    if (engine === "deer" || engine === "fish") {
      (map.getSource("fieldA") as GeoJSONSource | undefined)?.setData(
        pm?.days[view]?.areas ?? EMPTY,
      );
      const expr = [
        "match",
        ["get", "band"],
        ...OUTMAP_BANDS.colors.map((_, i) => [i, outColor(i)]).flat(),
        outColor(0),
      ] as never;
      map.setPaintProperty("fieldA-fill", "fill-color", expr);
      map.setPaintProperty("fieldA-line", "line-color", expr);
    }
    if (isPlace(engine) && placeAreas) {
      (map.getSource("fieldA") as GeoJSONSource | undefined)?.setData(
        placeAreas,
      );
      const n = OUTDOOR_BANDS[engine].levels.length;
      const expr = [
        "match",
        ["get", "band"],
        ...Array.from({ length: n }, (_, i) => [
          i,
          fieldColor(engine, i),
        ]).flat(),
        fieldColor(engine, 0),
      ] as never;
      map.setPaintProperty("fieldA-fill", "fill-color", expr);
      map.setPaintProperty("fieldA-line", "line-color", expr);
    } else if (engine === "rainbow")
      (map.getSource("fieldA") as GeoJSONSource | undefined)?.setData(EMPTY);
    if (f && f !== "error" && engine === "bound")
      (map.getSource("collide") as GeoJSONSource | undefined)?.setData({
        type: "FeatureCollection",
        features: (f.points ?? []).map((p) => ({
          type: "Feature",
          properties: { score: p.chance ?? p.score },
          geometry: { type: "Point", coordinates: [p.lon, p.lat] },
        })),
      });
    if (f && f !== "error" && isField(engine)) {
      const alt = view === 1 && f.alt;
      const timeBands = engine === "first" && alt;
      const probBands =
        (engine === "stp" || engine === "scp" || engine === "mode") && alt;
      (map.getSource("fieldA") as GeoJSONSource | undefined)?.setData(
        alt ? f.alt! : f.areas,
      );
      const n = timeBands
        ? FIRST_TIME_BANDS.length
        : probBands
          ? PROB_BANDS.levels.length
          : FIELD_BANDS[engine].levels.length;
      const color = (i: number) =>
        timeBands
          ? timeColor(i)
          : probBands
            ? probColor(i)
            : fieldColor(engine, i);
      const expr = [
        "match",
        ["get", "band"],
        ...Array.from({ length: n }, (_, i) => [i, color(i)]).flat(),
        color(0),
      ] as never;
      map.setPaintProperty("fieldA-fill", "fill-color", expr);
      map.setPaintProperty("fieldA-line", "line-color", expr);
      (map.getSource("fires") as GeoJSONSource | undefined)?.setData({
        type: "FeatureCollection",
        features: (f.fires ?? []).map((x) => ({
          type: "Feature",
          properties: { chance: x.chance },
          geometry: { type: "Point", coordinates: [x.lon, x.lat] },
        })),
      });
    }
    show(map, engine);
    if (surge && surge !== "error")
      (map.getSource("surge") as GeoJSONSource | undefined)?.setData(
        surge.polys,
      );
    if (data) {
      (map.getSource("tor") as GeoJSONSource | undefined)?.setData(data.tor);
      (map.getSource("torA") as GeoJSONSource | undefined)?.setData(
        data.torAreas,
      );
    }
    // The color helpers derive from colors, which is listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    map,
    engine,
    data,
    surge,
    fields,
    view,
    rainbow,
    placeMaps,
    mapKey,
    colors,
  ]);

  const storms = data?.storms ?? [];
  const { reads, run: readRadar } = useRadarReads(
    engine === "tor" ? storms : [],
    data?.at,
  );
  const how = HOW[engine];
  const current = ENGINES.find((e) => e.id === engine)!;
  const legend: [string, string][] =
    engine === "tor"
      ? TOR_BINS.map((b, i) => [b.label, torColor(i)])
      : engine === "surge"
        ? SURGE_BANDS.map((b, i) => [b.label, surgeColor(i)])
        : engine === "first" && timing
          ? FIRST_TIME_BANDS.map((b, i) => [b.label, timeColor(i)])
          : (engine === "stp" || engine === "scp" || engine === "mode") &&
              view === 1
            ? PROB_BANDS.labels.map((l, i) => [l, probColor(i)])
            : engine === "blind"
              ? [
                  ...BLIND_BANDS.map(
                    (b, i) => [b.label, blindColor(i)] as [string, string],
                  ),
                  ...(blindState &&
                  blindState !== "error" &&
                  blindState !== "loading" &&
                  blindState.down.length
                    ? [
                        [
                          BLIND_LOST.label,
                          pick(colors, "engine:blind:lost", BLIND_LOST.color),
                        ] as [string, string],
                      ]
                    : []),
                ]
              : engine === "ri"
                ? RI_BANDS.map((b, i) => [
                    b.label,
                    pick(colors, `engine:ri:${i}`, b.color),
                  ])
                : engine === "outbreak"
                  ? OUTBREAK_BANDS.map((b, i) => [
                      b.label,
                      pick(colors, `engine:outbreak:${i}`, b.color),
                    ])
                  : engine === "coast"
                    ? COAST_BANDS.map((b, i) => [
                        b.label,
                        pick(colors, `engine:coast:${i}`, b.color),
                      ])
                    : engine === "deer" || engine === "fish"
                      ? OUTMAP_BANDS.labels.map((l, i) => [l, outColor(i)])
                      : engine === "ml"
                        ? []
                        : bandsOf(engine).labels.map((l, i) => [
                            l,
                            fieldColor(engine, i),
                          ]);
  const placeNow =
    mapKey && placeMaps[mapKey] && placeMaps[mapKey] !== "error"
      ? (placeMaps[mapKey] as PlaceMap)
      : null;
  const wrapRadar = useWrapReads(
    engine === "rwrap" && wraps && wraps !== "error" ? wraps.storms : [],
    wraps && wraps !== "error" ? wraps.at : undefined,
  );
  const comb = useDesign("engines") === "honeycomb";
  const choose = (id: Engine) => {
    setEngine(id);
    setView(0);
    setBeam(null);
  };
  const justSet = useJustSet();
  const bowHere = useRainbowHere(
    rainbow && rainbow !== "error" ? rainbow.spots[0] : [],
  );
  const field = isField(engine) ? fields[engine] : undefined;
  const fine = useFineLines(
    engine === "bound" && field && field !== "error"
      ? (field.points ?? [])
      : [],
  );
  const valid = (iso: string) =>
    new Date(iso).toLocaleString("en-US", {
      weekday: "short",
      hour: "numeric",
      minute: "2-digit",
    });
  const focus = (x: { lat: number; lon: number }) =>
    map?.flyTo({ center: [x.lon, x.lat], zoom: 8, duration: 1200 });

  if (!usable.length)
    return (
      <p className="text-sm text-muted">
        The Weather Engines are switched off for now. Check back soon.
      </p>
    );

  const sections = SECTIONS.map((sec) => ({
    name: sec.name,
    list: sec.ids
      .map((id) => shown.find((e) => e.id === id))
      .filter((e): e is (typeof shown)[number] => Boolean(e)),
  })).filter((x) => x.list.length);

  return (
    <div className="grid gap-3">
      {comb && !only && (
        <EngineComb
          sections={sections.map((x) => ({
            name: x.name,
            list: x.list.map((e) => ({
              ...e,
              off: stateOf(items, e.id) === "off",
            })),
          }))}
          engine={engine}
          onPick={(id) => choose(id as Engine)}
        />
      )}
      <div
        className={s.sections}
        role="tablist"
        aria-label="Weather engines"
        hidden={!!only || comb}
      >
        {sections.map((sec) => {
          return (
            <div key={sec.name} className="grid gap-1.5">
              <p className="eyebrow">{sec.name}</p>
              <div className={s.picker}>
                {sec.list.map((e) => {
                  const off = stateOf(items, e.id) === "off";
                  return (
                    <button
                      key={e.id}
                      type="button"
                      role="tab"
                      aria-selected={engine === e.id}
                      disabled={off}
                      onClick={() => choose(e.id)}
                    >
                      <span className={s.power} aria-hidden>
                        {e.icon}
                      </span>
                      <b>{e.name}</b>
                      <small>{off ? "Off for now" : e.sub}</small>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {engine === "ml" && <MlOutlook colors={colors} />}
      <div
        className={s.mapBox}
        style={engine === "ml" ? { display: "none" } : undefined}
      >
        <WeatherMap
          center={[-96, 38.5]}
          zoom={3.2}
          label="Weather engines map"
          className={s.map}
          onReady={onReady}
          file={`sswx-engine-${engine}`}
          card={async (shot, plain) =>
            (await import("@/features/share/liveCard")).liveCard(
              shot,
              {
                label: current.name,
                key: { items: legend },
                brand: {
                  name: current.name,
                  sub: current.sub,
                  how: [how.lead, how.body[0]],
                },
              },
              plain,
            )
          }
        />
        <span className={s.badge}>
          <FlaskConical aria-hidden /> Experimental
        </span>
        {engine !== "blind" &&
          engine !== "coast" &&
          engine !== "outbreak" &&
          engine !== "ri" && (
            <RefreshKey
              className={s.refresh}
              onPress={refresh}
              busy={pulling}
              fresh={!!fresh[engine]}
              label={`Refresh ${shown.find((x) => x.id === engine)?.name ?? "this engine"}`}
            />
          )}
      </div>
      <div
        className={s.legend}
        style={engine === "ml" ? { display: "none" } : undefined}
      >
        {legend.map(([label, color]) => (
          <span key={label}>
            <i style={{ background: color }} />
            {label}
          </span>
        ))}
      </div>
      {VIEWS[engine] && (
        <div className={s.windows} role="group" aria-label="Map shows">
          {VIEWS[engine]!.map((label, v) => (
            <button
              key={label}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
            >
              {label}
              {placeNow?.days[v] && ` · ${weekday(placeNow.days[v].date)}`}
            </button>
          ))}
        </div>
      )}
      {engine === "fish" && (
        <SpeciesPicker value={species} onChange={setSpecies} />
      )}
      {engine === "tor" && (
        <p className={s.small}>
          Areas: the chance within about 25 miles over the next hour. Zoomed in,
          each storm&apos;s cones show its next 20, 40 and 60 minutes.
        </p>
      )}

      {engine === "tor" && (
        <section className={s.card}>
          <header>
            <h3>Storms with tornado potential</h3>
            {data && <small>ProbSevere scan {time(data.at)}</small>}
          </header>
          {failed && !data && (
            <p className={s.small}>
              ProbSevere isn&apos;t answering right now. Trying again in two
              minutes.
            </p>
          )}
          {!data && !failed && (
            <p className={s.small}>Reading the latest scan…</p>
          )}
          {data?.stats !== undefined && (
            <HitCard stats={data.stats ?? null} what={HIT_MEANS.tor} />
          )}
          {data && storms.length === 0 && (
            <p className={s.small}>
              No storm is showing tornado potential right now. ProbSevere is
              tracking {data.total} storm{data.total === 1 ? "" : "s"} across
              the country.
            </p>
          )}
          <ul className={s.storms}>
            {storms.map((x) => {
              const r = reads[x.id];
              const o = withRadar(
                { ...x, now: x.tor, trend: x.trend as TorOutlook["trend"] },
                typeof r === "object" ? r : undefined,
              );
              return (
                <li key={x.id}>
                  <button type="button" onClick={() => focus(x)}>
                    <span className={s.where}>
                      <b>{x.place}</b>
                      <small>
                        <ArrowRight aria-hidden /> {x.toward} at {x.mph} mph
                      </small>
                    </span>
                    <span className={s.odds}>
                      {(
                        [
                          ["Now", o.now],
                          ["20 min", o.p20],
                          ["40", o.p40],
                          ["60", o.p60],
                        ] as const
                      ).map(([k, v]) => (
                        <span key={k}>
                          <i
                            style={{
                              background: torColor(torBin(v)),
                              transform: `scaleY(${Math.max(0.06, v / 100)})`,
                            }}
                          />
                          <b>{v}%</b>
                          <small>{k}</small>
                        </span>
                      ))}
                    </span>
                  </button>
                  <p className={s.flags}>
                    {x.trend === "rising" && (
                      <span data-k="up">
                        <ArrowUpRight aria-hidden /> Rotation tightening
                      </span>
                    )}
                    {x.trend === "falling" && (
                      <span>
                        <ArrowDownRight aria-hidden /> Rotation weakening
                      </span>
                    )}
                    {x.jump && (
                      <span data-k="up">
                        <Zap aria-hidden /> Lightning jump
                      </span>
                    )}
                    {x.line && (
                      <span data-k={x.line.boost > 1 ? "up" : undefined}>
                        <GitMerge aria-hidden /> Squall line: {x.line.met} of 3
                        ingredients ({x.line.across} kt shear across it
                        {x.line.surge ? ", surging" : ""})
                      </span>
                    )}
                    <RadarFlags x={x} read={r} run={readRadar} />
                  </p>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {engine === "surge" && (
        <section className={s.card}>
          <header>
            <h3>Storms with surging lightning</h3>
            {surge && surge !== "error" && (
              <small>ProbSevere scan {time(surge.at)}</small>
            )}
          </header>
          {surge === null && (
            <p className={s.small}>Reading the last 20 minutes of scans…</p>
          )}
          {surge === "error" && (
            <p className={s.small}>
              ProbSevere isn&apos;t answering right now. Trying again in two
              minutes.
            </p>
          )}
          {surge && surge !== "error" && surge.storms.length === 0 && (
            <p className={s.small}>
              No storm&apos;s lightning is rising or jumping right now.
              ProbSevere is tracking {surge.total} storm
              {surge.total === 1 ? "" : "s"}.
            </p>
          )}
          {surge && surge !== "error" && (
            <ul className={s.storms}>
              {surge.storms.map((x) => (
                <li key={x.id}>
                  <button type="button" onClick={() => focus(x)}>
                    <span className={s.where}>
                      <b>{x.place}</b>
                      <small>
                        <ArrowRight aria-hidden /> {x.toward} at {x.mph} mph
                        {x.severe ? ` · ${x.severe}% severe` : ""}
                      </small>
                    </span>
                    <span className={s.hail}>
                      <svg viewBox="0 0 60 20" className={s.spark} aria-hidden>
                        <polyline
                          points={x.rates
                            .map(
                              (v, i) =>
                                `${(i / Math.max(1, x.rates.length - 1)) * 60},${19 - (v / Math.max(10, ...x.rates)) * 17}`,
                            )
                            .join(" ")}
                          fill="none"
                          stroke={surgeColor(x.band)}
                          strokeWidth={1.8}
                          strokeLinejoin="round"
                        />
                      </svg>
                      <b>{x.rate}</b>
                      <small>flashes/min</small>
                    </span>
                  </button>
                  <p className={s.flags}>
                    {x.since != null && x.since <= 10 && (
                      <span data-k="up">
                        <Zap aria-hidden />{" "}
                        {x.band === 2 ? "Strong jump" : "Jump"}{" "}
                        {x.since === 0 ? "just now" : `${x.since} min ago`}
                        <em
                          className={s.sigma}
                          aria-label={`${x.peak} sigma, level ${x.level} of 4`}
                        >
                          {[2, 3, 4].map((l) => (
                            <i key={l} data-on={x.level >= l || undefined} />
                          ))}
                          {x.level >= 4 ? "4σ+" : `${x.level}σ`}
                        </em>
                      </span>
                    )}
                    {x.merged && (
                      <span>
                        <GitMerge aria-hidden /> Merger or split followed by
                        overlap
                      </span>
                    )}
                    {x.band === 0 && (
                      <span>
                        <ArrowUpRight aria-hidden /> Rising ({x.sigma}σ)
                      </span>
                    )}
                    {x.rotation && (
                      <span data-k="up">
                        <ArrowUpRight aria-hidden /> Rotation tightening
                      </span>
                    )}
                    {x.hail && (
                      <span data-k="up">
                        <ArrowUpRight aria-hidden /> Hail core growing
                      </span>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {surge && surge !== "error" && (
            <HitCard stats={surge.stats} what={HIT_MEANS.surge} />
          )}
        </section>
      )}

      {isField(engine) && (
        <section className={s.card}>
          <header>
            <h3>
              {engine === "pyro"
                ? "Large fires, blowup and PyroCb"
                : engine === "bound"
                  ? "Where boundaries meet"
                  : engine === "tctor" &&
                      field &&
                      field !== "error" &&
                      field.storms?.length
                    ? "Highest risk near the storm"
                    : "Strongest spots"}
            </h3>
            {field && field !== "error" && (
              <small>
                HRRR {field.cycle.slice(8)}Z run, valid {valid(field.valid)}
              </small>
            )}
          </header>
          {!field && <p className={s.small}>Running the engine…</p>}
          {field === "error" && (
            <p className={s.small}>
              The model data isn&apos;t answering right now. Try again in a few
              minutes.
            </p>
          )}
          {field && field !== "error" && field.note && (
            <p className={s.small}>{field.note}</p>
          )}
          {field && field !== "error" && engine === "bound" && (
            <>
              {!field.points?.length && (
                <p className={s.small}>
                  No two boundaries meet in the next three hours with enough
                  length to follow.
                </p>
              )}
              <ul className={s.storms}>
                {(field.points ?? []).map((p) => (
                  <li key={`${p.lat},${p.lon}`}>
                    <button type="button" onClick={() => focus(p)}>
                      <span className={s.where}>
                        <b>{p.place}</b>
                        <small>
                          {p.storms ?? "Meeting"} around {when(p.at)} (±
                          {p.spread} min): {p.kinds}
                        </small>
                      </span>
                      <span className={s.hail}>
                        <i
                          style={{
                            background: pick(
                              colors,
                              `engine:boundpt:${Math.max(
                                0,
                                BOUND_POINTS.findLastIndex(
                                  (b) => (p.chance ?? p.score) >= b.min,
                                ),
                              )}`,
                              BOUND_POINTS[
                                Math.max(
                                  0,
                                  BOUND_POINTS.findLastIndex(
                                    (b) => (p.chance ?? p.score) >= b.min,
                                  ),
                                )
                              ].color,
                            ),
                          }}
                        />
                        <b>
                          {p.chance ?? p.score}
                          {p.chance != null && "%"}
                        </b>
                        <small>{p.chance != null ? "storms" : "score"}</small>
                      </span>
                    </button>
                    <ul className={s.facts}>
                      {p.evidence.map((e) => (
                        <li key={e} className={s.fine}>
                          {e}
                        </li>
                      ))}
                      <FineLineFact
                        p={p}
                        read={fine.reads[`${p.lat},${p.lon}`]}
                        run={fine.run}
                        className={`${s.fine} ${s.flags}`}
                      />
                    </ul>
                  </li>
                ))}
              </ul>
            </>
          )}
          {field &&
            field !== "error" &&
            engine !== "pyro" &&
            engine !== "bound" &&
            !field.note &&
            field.spots.length === 0 && (
              <p className={s.small}>
                Nothing reaches the first band anywhere in the lower 48 right
                now.
              </p>
            )}
          {field && field !== "error" && engine !== "pyro" && (
            <ul className={s.storms}>
              {(view === 1 && field.altSpots
                ? field.altSpots
                : field.spots
              ).map((x) => (
                <li key={`${x.lat},${x.lon}`}>
                  <button
                    type="button"
                    onClick={() =>
                      map?.flyTo({
                        center: [x.lon, x.lat],
                        zoom: 6.5,
                        duration: 1200,
                      })
                    }
                  >
                    <span className={s.where}>
                      <b>{x.place}</b>
                      {engine === "nst" && (
                        <small>{x.water ? "Waterspout" : "Landspout"}</small>
                      )}
                      {x.at && (
                        <small>
                          {whenLabel(engine, view)} {when(x.at)}
                        </small>
                      )}
                      {x.note && <small>{x.note}</small>}
                    </span>
                    <span className={s.hail}>
                      <i style={{ background: bandColor(engine, x.value) }} />
                      <b>{x.value}</b>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {field && field !== "error" && engine === "pyro" && (
            <>
              {!field.fires?.length && (
                <p className={s.small}>
                  No large uncontained fire is burning right now.
                </p>
              )}
              <ul className={s.storms}>
                {(field.fires ?? []).map((f) => (
                  <li key={`${f.name}${f.lat}`}>
                    <button
                      type="button"
                      onClick={() =>
                        map?.flyTo({
                          center: [f.lon, f.lat],
                          zoom: 8,
                          duration: 1200,
                        })
                      }
                    >
                      <span className={s.where}>
                        <b>
                          {f.name}, {f.state}
                        </b>
                        <small>
                          {f.acres.toLocaleString("en-US")} acres
                          {f.contained !== null
                            ? ` · ${f.contained}% contained`
                            : ""}{" "}
                          · blowup {f.blowup.toLowerCase()} (HDWI {f.hdwi})
                        </small>
                        {(f.frp || f.pft) && (
                          <small>
                            {f.frp
                              ? `Fire power ${f.frp.now.toLocaleString("en-US")} MW (${satName(f.frp.sat)} ${time(new Date(f.frp.at).toISOString())}; day's peak ${f.frp.peak.toLocaleString("en-US")} MW)`
                              : "No satellite fire power in the last day"}
                            {f.pft
                              ? ` · PyroCb needs ~${f.pft.gw} GW${f.heatGw !== null && f.heatGw !== undefined ? `, fire gives ~${f.heatGw} GW` : ""}`
                              : ""}
                          </small>
                        )}
                      </span>
                      <span className={s.hail}>
                        <i
                          style={{ background: pyroColor(pyroBin(f.chance)) }}
                        />
                        <b>{f.chance}%</b>
                        <small>PyroCb</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {engine === "coast" && <CoastPanel map={map} colors={colors} />}
      {engine === "outbreak" && <OutbreakPanel map={map} colors={colors} />}
      {engine === "ri" && <RiPanel map={map} colors={colors} />}
      {engine === "structure" && <StructureExamples colors={colors} />}
      {engine === "night" && (
        <p className={s.wake}>
          <AlarmClock aria-hidden />
          <span>
            Have a way to wake up tonight: a{" "}
            <a
              href="https://www.weather.gov/nwr/"
              target="_blank"
              rel="noreferrer"
            >
              NOAA Weather Radio
            </a>{" "}
            with an alarm, or loud phone alerts. Mobile homes are not safe in a
            tornado; know where you will go before storms arrive.
          </span>
        </p>
      )}

      {engine === "llj" && spot && (
        <LljNight
          lat={spot.lat}
          lon={spot.lon}
          label={spot.label}
          color={(c) => fieldColor("llj", [0, 2, 3, 4][c])}
        />
      )}

      {isField(engine) && field && field !== "error" && field.stats && (
        <HitCard
          stats={field.stats}
          what={HIT_MEANS[engine] ?? "A hit is the weather following a flag."}
        />
      )}

      {engine === "sunset" && (
        <>
          <ReportBox
            kind="sunset"
            prompt={
              justSet
                ? "The sun just set where you are. How was it?"
                : undefined
            }
          />
          {field && field !== "error" && (
            <ReportSummary kind="sunset" sum={field.reports ?? null} />
          )}
        </>
      )}

      {engine === "rainbow" && (
        <section className={s.card}>
          <header>
            <h3>
              Best places to look {["now", "in 30 minutes", "in an hour"][view]}
            </h3>
            {rainbow && rainbow !== "error" && (
              <small>Radar and satellite {time(rainbow.at)}</small>
            )}
          </header>
          {rainbow === null && (
            <p className={s.small}>Reading radar and satellite…</p>
          )}
          {rainbow === "error" && (
            <p className={s.small}>
              Radar or satellite isn&apos;t answering right now. Trying again in
              five minutes.
            </p>
          )}
          {rainbow && rainbow !== "error" && !rainbow.lowSun[view] && (
            <p className={s.small}>
              The sun is down, or too high everywhere, for a rainbow. They come
              in the early morning and late afternoon.
            </p>
          )}
          {rainbow &&
            rainbow !== "error" &&
            rainbow.lowSun[view] &&
            rainbow.spots[view].length === 0 && (
              <p className={s.small}>
                No place has rain opposite a low, open sun right now.
              </p>
            )}
          {rainbow && rainbow !== "error" && (
            <ul className={s.storms}>
              {rainbow.spots[view].map((x) => (
                <li key={`${x.lat},${x.lon}`}>
                  <button type="button" onClick={() => focus(x)}>
                    <span className={s.where}>
                      <b>{x.place}</b>
                      <small>
                        Look {x.look}; the top of the bow about {x.top}° up
                      </small>
                    </span>
                    <span className={s.hail}>
                      <i
                        style={{ background: bandColor("rainbow", x.value) }}
                      />
                      <b>{x.value}%</b>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <ReportBox
            kind="rainbow"
            prompt={
              bowHere
                ? "A rainbow could be out near you now. Look away from the sun. See one?"
                : undefined
            }
          />
          {rainbow && rainbow !== "error" && (
            <ReportSummary kind="rainbow" sum={rainbow.reports} />
          )}
        </section>
      )}

      {(engine === "deer" || engine === "fish") && (
        <>
          <section className={s.card}>
            <header>
              <h3>
                {engine === "deer" ? "Where deer move most" : "Best bite"},{" "}
                {VIEWS[engine]![view]}
              </h3>
              {placeNow && <small>GFS {placeNow.cycle.slice(8)}Z run</small>}
            </header>
            <p className={s.small}>
              An outlook for the lower 48 drawn like SPC&apos;s: each place is
              scored at its own dawn and dusk from the GFS model&apos;s
              forecast.{" "}
              {engine === "deer"
                ? "Deer move most when it turns colder than the days before, as pressure rises behind a front, in light wind and little rain, and the rut lifts the whole map in season."
                : "Fish bite best as pressure falls slowly ahead of a front, with a light chop, some cloud and water in the comfortable range for the fish you picked, and near the moon's major and minor periods."}{" "}
              The brighter the area, the better that day. Tap anywhere, or a
              place here, for its next three days hour by hour.
            </p>
            {placeNow?.days[view] && (
              <p className={s.small}>
                Typical spot: <b>{placeNow.days[view].typical}</b> of 100 (
                {OUTMAP_BANDS.labels[
                  placeNow.levels.findLastIndex(
                    (l) => placeNow.days[view].typical >= l,
                  )
                ] ?? "Slow"}
                ).
              </p>
            )}
            {mapKey && !placeMaps[mapKey] && (
              <p className={s.small}>Reading the forecast…</p>
            )}
            {mapKey && placeMaps[mapKey] === "error" && (
              <p className={s.small}>
                The forecast isn&apos;t answering right now. Try again in a few
                minutes.
              </p>
            )}
            {mapKey && placeMaps[mapKey] && placeMaps[mapKey] !== "error" && (
              <ul className={s.storms}>
                {(placeMaps[mapKey] as PlaceMap).days[view]?.spots.map((x) => (
                  <li key={`${x.lat},${x.lon}`}>
                    <button
                      type="button"
                      onClick={() => {
                        focus(x);
                        setSpot({ lat: x.lat, lon: x.lon, label: x.place });
                      }}
                    >
                      <span className={s.where}>
                        <b>{x.place}</b>
                        {x.window && <small>Best at {x.window}</small>}
                        {x.note && <small>{x.note}</small>}
                      </span>
                      <span className={s.hail}>
                        <i
                          style={{
                            background: outColor(
                              Math.max(
                                0,
                                (
                                  placeMaps[mapKey] as PlaceMap
                                ).levels.findLastIndex((l) => x.value >= l),
                              ),
                            ),
                          }}
                        />
                        <b>{x.value}</b>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className={s.card}>
            <header>
              <h3>Your next three days</h3>
              {spot && <small>Near {spot.label}</small>}
            </header>
            {!spot && (
              <p className={s.small}>
                Tap the map, pick a place above, or save a place in the location
                menu.
              </p>
            )}
            {spot && detailKey && (
              <PlacePanel
                kind={engine}
                label={spot.label}
                data={detail[detailKey] ?? null}
                color={(v) => bandColor(engine, v)}
              />
            )}
          </section>
          <ReportBox
            kind={engine}
            species={engine === "fish" ? species : undefined}
          />
          {mapKey && placeMaps[mapKey] && placeMaps[mapKey] !== "error" && (
            <ReportSummary
              kind={engine}
              sum={(placeMaps[mapKey] as PlaceMap).reports}
            />
          )}
        </>
      )}

      {engine === "rwrap" && (
        <section className={s.card}>
          <header>
            <h3>Rotating storms now</h3>
            {wraps && wraps !== "error" && (
              <small>ProbSevere scan {time(wraps.at)}</small>
            )}
          </header>
          {wraps === null && (
            <p className={s.small}>Reading the latest scan…</p>
          )}
          {wraps === "error" && (
            <p className={s.small}>
              ProbSevere isn&apos;t answering right now. Trying again in two
              minutes.
            </p>
          )}
          {wraps && wraps !== "error" && wraps.storms.length === 0 && (
            <p className={s.small}>
              No storm is rotating right now, so there is nothing to score.
            </p>
          )}
          {wraps && wraps !== "error" && (
            <ul className={s.storms}>
              {wraps.storms.map((x) => {
                const r = wrapRadar.reads[x.id];
                const shown = wrapShown(x.wrap, r);
                const band = Math.max(
                  0,
                  FIELD_BANDS.rwrap.levels.findLastIndex((l) => shown >= l),
                );
                return (
                  <li key={x.id}>
                    <button type="button" onClick={() => focus(x)}>
                      <span className={s.where}>
                        <b>{x.place}</b>
                        <small>
                          {x.tor}% tornado · mid-level wind {x.srw} kt ·{" "}
                          {x.pwat}&quot; of water · base{" "}
                          {x.lcl.toLocaleString("en-US")} ft
                        </small>
                      </span>
                      <span className={s.hail}>
                        <i style={{ background: fieldColor("rwrap", band) }} />
                        <b>{shown}</b>
                        <small>{FIELD_BANDS.rwrap.labels[band]}</small>
                      </span>
                    </button>
                    <p className={s.flags}>
                      <WrapFlags x={x} read={r} run={wrapRadar.run} />
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {engine === "blind" && (
        <section className={s.card}>
          <header>
            <h3>Beam height where you tap</h3>
          </header>
          {beam === null && (
            <p className={s.small}>
              {blindState === "error"
                ? "The radar grid didn't load. Reopen the engine to try again."
                : blindState
                  ? "Tap anywhere on the map."
                  : "Loading the radar grid…"}
            </p>
          )}
          {beam === "none" && (
            <p className={s.small}>
              No radar reaches this spot with a beam that gets past the terrain.
            </p>
          )}
          {beam && beam !== "none" && beam.ft < 0 && (
            <p className={s.small}>
              {beam.lost} is down right now and no other radar reaches here.
            </p>
          )}
          {beam && beam !== "none" && beam.ft >= 0 && (
            <p className={s.readout}>
              <b>
                {beam.ft >= 1000
                  ? `${beam.ft.toLocaleString("en-US")} ft`
                  : `${beam.ft} ft`}
              </b>
              <span>
                above the ground, from{" "}
                {beam.kind === "TDWR"
                  ? "the airport radar "
                  : beam.kind === "CA"
                    ? "Canada's radar "
                    : ""}
                {beam.id}, {Math.round(beam.mi)} miles away (lowest tilt{" "}
                {beam.low}°)
                {beam.lost ? `; ${beam.lost} is down right now` : ""}
              </span>
            </p>
          )}
          {blindState && blindState !== "error" && blindState !== "loading" && (
            <p className={s.small}>
              {blindState.down.length
                ? `Down right now: ${blindState.down.join(", ")}. Striped areas lost their closest beam and show the next radar's.`
                : "Every NWS and FAA radar is up right now."}
            </p>
          )}
        </section>
      )}

      <Explainer
        name={current.name}
        lead={how.lead}
        steps={how.body}
        {...confidenceOf(confidence, engine)}
      />
      {!only && <ForecastCard />}
    </div>
  );
}
