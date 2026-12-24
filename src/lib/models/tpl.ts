/**
 * A model file's address from its template ({d} date, {h} cycle hour, {f2}/{f3} hour, {file} the
 * ensemble product: chances unless the field names another).
 */
export const fill = (
  tpl: string,
  d: string,
  h: string,
  f: number,
  file = "prob",
) =>
  tpl
    .replaceAll("{d}", d)
    .replaceAll("{h}", h)
    .replaceAll("{f2}", String(f).padStart(2, "0"))
    .replaceAll("{f3}", String(f).padStart(3, "0"))
    .replaceAll("{file}", file);
