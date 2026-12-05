/**
 * Model soundings offered (Fix list #44 B2: the NAM and NAM 3 km are gone; the RRFS that
 * replaces them, the ECMWF and the Canadian model are in). `bufkit`: Iowa Environmental
 * Mesonet's BUFKIT profiles at fixed model sites. `om`: Open-Meteo's pressure levels at the
 * exact point tapped.
 */
export const MODELS = [
  {
    id: "HRRR",
    label: "HRRR",
    from: "bufkit",
    desc: "3 km, hourly runs, 18 h (48 h at 00/06/12/18Z). The go-to for storm day timing and storm mode.",
  },
  {
    id: "RRFS",
    label: "RRFS",
    from: "bufkit",
    desc: "3 km, NOAA's new convection-allowing model that replaces the NAM, 4 runs a day, 84 h.",
  },
  {
    id: "RAP",
    label: "RAP",
    from: "bufkit",
    desc: "13 km, hourly runs, 21–51 h. SPC's mesoanalysis is built on it.",
  },
  {
    id: "ECMWF",
    label: "ECMWF",
    from: "om",
    om: "ecmwf_ifs025",
    hours: 120,
    step: 3,
    desc: "European global model (IFS, 25 km), 4 runs a day, 5 days at 3-hour steps. Best for the big setup days ahead.",
  },
  {
    id: "GFS",
    label: "GFS",
    from: "bufkit",
    desc: "American global model, 4 runs a day, 7.5 days.",
  },
  {
    id: "GEM",
    label: "Canadian",
    from: "om",
    om: "gem_regional",
    hours: 72,
    step: 1,
    desc: "Canadian regional model (GEM RDPS, 10 km), 4 runs a day, 3 days hourly. A second opinion on moisture return and fronts.",
  },
] as const;
export type ModelId = (typeof MODELS)[number]["id"];
export type ModelDef = (typeof MODELS)[number];
