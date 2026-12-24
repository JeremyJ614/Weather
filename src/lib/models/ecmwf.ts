import {
  FEELS_LEVELS,
  GFS,
  KIND_MAPS,
  KINDS,
  categoryOf,
  type Param,
} from "./params";

/**
 * The Euro (ECMWF IFS, 25 km, four runs a day; upgrade 6.2), from ECMWF's open data (CC BY 4.0: the
 * credit under the map is part of the license). A record reads ":2t:sfc:" for a field at the
 * surface and ":t:850:" for one at a pressure level (lib/models/core.ts readIndex). Its units are
 * its own (rain and snow in meters, cloud as a share of 1), so each field says how to change them;
 * the levels and colors are the GFS maps', so the two read side by side.
 */
const M2IN = 39.3701;
const MS2KT = 1.943844;
const MS2MPH = 2.236936;
const K2F: [number, number] = [1.8, -459.67];
const K2C: [number, number] = [1, -273.15];
const PCT: [number, number] = [100, 0];
const like = (key: string) => {
  const p = GFS.find((x) => x.key === key)!;
  const { label, unit, cmap, levels, full, clearAbove } = p;
  return { key, group: "", label, unit, cmap, levels, full, clearAbove };
};
const sfc = (name: string) => `:${name}:sfc:`;
const at = (name: string, mb: number) => `:${name}:${mb}:`;
const wind = (mb: number) => ({
  match: at("u", mb),
  extra: [at("v", mb)],
  combine: "mag" as const,
  to: [MS2KT, 0] as [number, number],
});

export const ECMWF: Param[] = [
  {
    key: "ptype",
    label: "Rain, Snow or Ice",
    group: "",
    match: sfc("tprate"),
    extra: [sfc("ptype")],
    from: "codes",
    kinds: KINDS,
    cmaps: KIND_MAPS,
    to: [3600 / 25.4, 0],
    unit: "in/h",
    cmap: "type-rain",
    levels: [0.005, 0.01, 0.025, 0.05, 0.1, 0.2, 0.4, 0.8],
  },
  { ...like("tmp2m"), match: sfc("2t"), to: K2F },
  { ...like("dpt2m"), match: sfc("2d"), to: K2F },
  {
    ...like("feels"),
    match: sfc("2t"),
    extra: [sfc("2d"), sfc("10u"), sfc("10v")],
    combine: "feels",
    to: [1, 0],
    levels: FEELS_LEVELS,
  },
  {
    ...like("wchill"),
    match: sfc("2t"),
    extra: [sfc("10u"), sfc("10v")],
    combine: "wchill",
    to: [1, 0],
  },
  { ...like("pwat"), match: sfc("tcwv"), to: [1 / 25.4, 0] },
  {
    ...like("transport"),
    match: at("u", 850),
    extra: [at("v", 850), at("q", 850)],
    combine: "transport",
    to: [1, 0],
  },
  {
    ...like("gust"),
    label: "Wind Gusts (Strongest Since the Last Step)",
    match: sfc("10fg"),
    to: [MS2MPH, 0],
  },
  {
    ...like("gust"),
    key: "wind10",
    label: "10 m Wind Speed",
    match: sfc("10u"),
    extra: [sfc("10v")],
    combine: "mag",
    to: [MS2MPH, 0],
    levels: [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90],
  },
  {
    ...like("shearsfc500"),
    match: sfc("10u"),
    extra: [sfc("10v"), at("u", 500), at("v", 500)],
    combine: "vecdiff",
    to: [MS2KT, 0],
  },
  { ...like("wind850"), ...wind(850) },
  { ...like("mucape"), label: "Most-Unstable CAPE", match: sfc("mucape") },
  {
    ...like("lapse75"),
    match: at("t", 700),
    extra: [at("t", 500), at("gh", 700), at("gh", 500)],
    combine: "lapse",
  },
  {
    ...like("thetae850"),
    match: at("t", 850),
    extra: [at("r", 850)],
    combine: "thetae850",
  },
  {
    ...like("kindex"),
    match: at("t", 850),
    extra: [at("r", 850), at("t", 700), at("r", 700), at("t", 500)],
    combine: "kindex",
  },
  { ...like("apcp"), match: sfc("tp"), to: [M2IN, 0] },
  { ...like("convp"), match: sfc("cp"), to: [M2IN, 0] },
  {
    ...like("prate"),
    match: sfc("tprate"),
    to: [3600, 0],
  },
  {
    ...like("snod"),
    key: "asnow",
    label: "Total Snowfall (10:1)",
    match: sfc("sf"),
    to: [M2IN * 10, 0],
  },
  {
    ...like("snod"),
    match: sfc("sd"),
    extra: [sfc("rsn")],
    combine: "depth",
    to: [M2IN * 1000, 0],
  },
  { ...like("mslp"), match: sfc("msl"), to: [0.01, 0] },
  { ...like("hgt500"), match: at("gh", 500), to: [0.1, 0] },
  {
    ...like("hgt500"),
    key: "thick",
    label: "1000-500 mb Thickness (Rain or Snow Line)",
    match: at("gh", 500),
    extra: [at("gh", 1000)],
    combine: "less",
    to: [0.1, 0],
    levels: Array.from({ length: 16 }, (_, i) => 492 + i * 6),
  },
  {
    ...like("absv500"),
    key: "vort500",
    label: "500 mb Vorticity",
    match: at("vo", 500),
    to: [1e5, 0],
    levels: [4, 8, 12, 16, 20, 24, 28, 34],
  },
  { ...like("vvel700"), match: at("w", 700) },
  { ...like("tmp850"), match: at("t", 850), to: K2C },
  { ...like("tmp700"), match: at("t", 700), to: K2C },
  { ...like("tmp500"), match: at("t", 500), to: K2C },
  { ...like("rh850"), match: at("r", 850) },
  { ...like("rh700"), match: at("r", 700) },
  { ...like("wind700"), ...wind(700) },
  { ...like("wind500"), ...wind(500) },
  { ...like("wind250"), ...wind(250) },
  { ...like("tcdc"), match: sfc("tcc"), to: PCT },
  { ...like("lcdc"), match: sfc("lcc"), to: PCT },
  {
    ...like("lcdc"),
    key: "mcdc",
    label: "Middle Cloud Cover",
    match: sfc("mcc"),
    to: PCT,
  },
  {
    ...like("lcdc"),
    key: "hcdc",
    label: "High Cloud Cover",
    match: sfc("hcc"),
    to: PCT,
  },
];
for (const p of ECMWF) p.group = categoryOf(p);
