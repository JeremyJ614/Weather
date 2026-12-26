import {
  FUTURE_SAT,
  GFS,
  HAIL_GROUND,
  HRRR,
  PRECIP_KIND,
  categoryOf,
  type Param,
} from "./params";

/**
 * The RRFS on its own (one run, not the ensemble): NOAA's newest high-resolution model, 3 km, a
 * run every 3 hours. It draws the HRRR's maps from its own files (upgrade 6.2), most of them under
 * the same record names; where the RRFS names one its own way, that name is here. The maps the
 * RRFS also publishes every 15 minutes for its first 18 hours are marked `fine`.
 */
const NAMES: Record<string, Partial<Param>> = {
  refc: { match: ":REFC:entire atmosphere" },
  mucape: { match: ":CAPE:255-0 mb above ground:" },
  retop: { match: ":RETOP:entire atmosphere" },
  tcdc: { match: ":TCDC:entire atmosphere" },
  smoke: {
    match: ":MASSDEN:8 m above ground:",
    also: "Particulate organic matter dry",
  },
  updraft: { match: ":MAXUVV:100-1000 mb:" },
  downdraft: { match: ":MAXDVV:100-1000 mb:" },
  stmmot: {
    match: ":USTM:6000-0 m above ground:",
    extra: [":VSTM:6000-0 m above ground:"],
  },
  lmmot: {
    match: ":USTM:6000-0 m above ground:",
    extra: [
      ":VSTM:6000-0 m above ground:",
      ":VUCSH:0-6000 m above ground:",
      ":VVCSH:0-6000 m above ground:",
    ],
  },
  vil: { match: ":VIL:entire atmosphere" },
  irsat: { match: ":SBTA1613:top of atmosphere:" },
  // GFS's own fields the RRFS has too.
  mslp: { match: ":MSLET:mean sea level:" },
  pwat: { match: ":PWAT:entire atmosphere" },
};
/** On the HRRR but not in the RRFS's surface file. */
const MISSING = new Set([
  "uphl02",
  "esp",
  "sweat",
  "frzr",
  "lapse75",
  "lfc",
  "wind850",
]);
const FROM_GFS = new Set([
  "mslp",
  "pwat",
  "pbl",
  "fzlvl",
  "cldbase",
  "vis",
  "prate",
  "lcdc",
  "refd4km",
]);
const FINE = new Set([
  "ptype",
  "refc",
  "refd1km",
  "refd4km",
  "retop",
  "vil",
  "gust",
  "tmp2m",
  "dpt2m",
  "thetae2m",
  "wchill",
  "mslp",
  "prate",
  "apcp",
  "asnow",
  "cpofp",
  "vis",
  "cldbase",
]);
/** Totals and hourly maximums: the RRFS's file for hour 0 doesn't have them (the HRRR's does). */
const LATE = new Set([
  "uphl",
  "uphl03",
  "vort02",
  "vort01",
  "ltng",
  "maxref",
  "updraft",
  "downdraft",
  "apcp",
  "asnow",
  "maxwind10",
  "hail",
]);
const named = (p: Param): Param => ({
  ...p,
  ...NAMES[p.key],
  ...(LATE.has(p.key) ? { late: true } : {}),
  ...(FINE.has(p.key) ? { fine: true } : {}),
});
export const RRFS: Param[] = [
  ...HRRR.filter((p) => !MISSING.has(p.key)).map(named),
  ...GFS.filter((p) => FROM_GFS.has(p.key)).map(named),
  {
    key: "dcape",
    label: "Downdraft CAPE",
    group: "",
    match: ":DCAPE:400-0 mb above ground:",
    unit: "J/kg",
    cmap: "cape",
    levels: [
      200, 400, 600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2250, 2500,
    ],
  },
];
for (const p of RRFS) p.group = categoryOf(p);
/** Checked by the tests: these three are the same maps on both 3 km models. */
export const SHARED = [PRECIP_KIND, FUTURE_SAT, HAIL_GROUND].map((p) => p.key);
