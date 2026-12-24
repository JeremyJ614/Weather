/**
 * A model file's address from its template ({d} date, {h} cycle hour, {f}/{f2}/{f3} hour, {file}
 * the ensemble product: chances unless the field names another). A step between hours is in the
 * file of the hour it leads up to.
 */
export const fill = (
  tpl: string,
  d: string,
  h: string,
  f: number,
  file = "prob",
) => {
  const at = String(Math.ceil(f));
  return tpl
    .replaceAll("{d}", d)
    .replaceAll("{h}", h)
    .replaceAll("{f}", at)
    .replaceAll("{f2}", at.padStart(2, "0"))
    .replaceAll("{f3}", at.padStart(3, "0"))
    .replaceAll("{file}", file);
};

/** Where a file's records are listed: beside it at NOAA, in place of its ending at ECMWF. */
export const indexUrl = (url: string) =>
  url.endsWith("-fc.grib2") ? url.replace(/\.grib2$/, ".index") : `${url}.idx`;

/** The 25 km models, which cover the globe. */
export const isGlobal = (model: string) => model === "gfs" || model === "ecmwf";

/**
 * How many dots across a frame is drawn. The global models' frames reach far past the view and
 * their cells are 25 km, so fewer dots show all there is.
 */
export const frameWidth = (model: string, wholeCountry: boolean) =>
  !wholeCountry ? 2000 : isGlobal(model) ? 1700 : 2400;
