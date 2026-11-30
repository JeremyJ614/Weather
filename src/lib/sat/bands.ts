/**
 * Satellite Studio (Fix list #43, docs/13 §3). The live map views come from NASA GIBS
 * (GOES-East tiles in Web Mercator, every 10 minutes, about 40 minutes behind); the "More bands"
 * stills are NOAA STAR's CONUS images, hot-linked (no bandwidth of ours).
 */
export type GibsLayer = {
  id: string;
  label: string;
  /** GIBS TileMatrixSet level (Air Mass and Clean IR stop at 6). */
  level: 6 | 7;
  what: string;
  /** A color composite: "Readable" dims it but keeps its colors. */
  rgb?: boolean;
  /** Shown when the sun is down over the lower 48. */
  night?: string;
};

export const GIBS_LAYERS: GibsLayer[] = [
  {
    id: "GOES-East_ABI_GeoColor",
    label: "GeoColor",
    level: 7,
    what: "True color by day; at night, clouds in blue-white over city lights.",
  },
  {
    id: "GOES-East_ABI_Band2_Red_Visible_1km",
    label: "Visible",
    level: 7,
    what: "Sunlight off cloud tops in fine detail; dark at night.",
    night:
      "It is night over the lower 48, so Visible is dark until sunrise. Infrared and GeoColor show clouds all night.",
  },
  {
    id: "GOES-East_ABI_Band13_Clean_Infrared",
    label: "Infrared",
    level: 6,
    what: "Cloud-top temperature, day and night: the coldest (highest) tops are the strongest storms.",
  },
  {
    id: "GOES-East_ABI_Air_Mass",
    label: "Air Mass",
    level: 6,
    rgb: true,
    what: "Warm, moist air in green, dry sinking air in red, cold polar air in blue; jet streaks and storm systems stand out.",
  },
  {
    id: "GOES-East_ABI_Dust",
    label: "Dust",
    level: 7,
    rgb: true,
    what: "Blowing dust shows pink and magenta against the cloud field.",
  },
  {
    id: "GOES-East_ABI_FireTemp",
    label: "Fire Temperature",
    level: 7,
    rgb: true,
    what: "Active fires glow red to yellow-white by how hot they burn.",
    night:
      "At night only the fires glow; the clouds and land stay dark until sunrise.",
  },
];

/** GOES raster paint; "Readable" dims and desaturates the clouds so data reads on top. */
export const goesPaint = (readable: boolean, rgb = false) =>
  readable
    ? {
        "raster-brightness-max": rgb ? 0.62 : 0.6,
        "raster-saturation": rgb ? -0.12 : -0.6,
        "raster-contrast": 0.1,
        "raster-fade-duration": 0,
      }
    : {
        "raster-brightness-max": 1,
        "raster-saturation": 0,
        "raster-contrast": 0,
        "raster-fade-duration": 0,
      };

export const gibsTiles = (layer: string, level: number, time: string) =>
  `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layer}/default/${time}/GoogleMapsCompatible_Level${level}/{z}/{y}/{x}.png`;

/** NOAA STAR GOES-19 CONUS still images (1250 × 750). */
export const starImage = (product: string) =>
  `https://cdn.star.nesdis.noaa.gov/GOES19/ABI/CONUS/${product}/1250x750.jpg`;

export const STAR_BANDS: { product: string; label: string; what: string }[] = [
  {
    product: "GEOCOLOR",
    label: "GeoColor",
    what: "The natural-color blend most broadcasts use.",
  },
  {
    product: "01",
    label: "Band 1 · Blue",
    what: "Haze, smoke and dust over land by day.",
  },
  {
    product: "02",
    label: "Band 2 · Red",
    what: "The sharpest view of clouds by day (0.5 km).",
  },
  {
    product: "03",
    label: "Band 3 · Veggie",
    what: "Healthy plants glow; burn scars and floods show dark.",
  },
  {
    product: "04",
    label: "Band 4 · Cirrus",
    what: "Thin high clouds that other bands miss.",
  },
  {
    product: "05",
    label: "Band 5 · Snow/Ice",
    what: "Tells snow and ice (dark) from water clouds (bright).",
  },
  {
    product: "06",
    label: "Band 6 · Cloud Particle Size",
    what: "Small droplets bright, big ice crystals dark.",
  },
  {
    product: "07",
    label: "Band 7 · Shortwave IR",
    what: "Fires, fog and low clouds at night.",
  },
  {
    product: "08",
    label: "Band 8 · Upper-level Water Vapor",
    what: "Moisture high up: the jet stream and big swirls.",
  },
  {
    product: "09",
    label: "Band 9 · Mid-level Water Vapor",
    what: "Moisture in the middle of the atmosphere.",
  },
  {
    product: "10",
    label: "Band 10 · Lower-level Water Vapor",
    what: "Low-level moisture and dry slots feeding storms.",
  },
  {
    product: "11",
    label: "Band 11 · Cloud-top Phase",
    what: "Ice versus liquid cloud tops.",
  },
  {
    product: "12",
    label: "Band 12 · Ozone",
    what: "Ozone in the upper atmosphere; dry stratospheric air dips.",
  },
  {
    product: "13",
    label: "Band 13 · Clean IR",
    what: "Cloud-top temperature: the go-to storm-watching band.",
  },
  {
    product: "14",
    label: "Band 14 · IR",
    what: "Cloud and surface temperature.",
  },
  {
    product: "15",
    label: "Band 15 · Dirty IR",
    what: "Volcanic ash and dust stand out.",
  },
  {
    product: "16",
    label: "Band 16 · CO₂",
    what: "Air temperature at cloud level; cloud heights.",
  },
  {
    product: "AirMass",
    label: "Air Mass RGB",
    what: "Air masses, jet streaks and dry intrusions in color.",
  },
  {
    product: "Sandwich",
    label: "Sandwich RGB",
    what: "Visible detail with IR color: overshooting storm tops pop.",
  },
  {
    product: "DayNightCloudMicroCombo",
    label: "Day/Night Cloud Micro",
    what: "Low clouds and fog, day or night.",
  },
  {
    product: "FireTemperature",
    label: "Fire Temperature RGB",
    what: "Fire hot spots by intensity.",
  },
  { product: "Dust", label: "Dust RGB", what: "Blowing dust in pink." },
];
