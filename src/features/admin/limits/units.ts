export type Unit = "mb" | "n" | "h";

const MB = 1024 ** 2;
const dec = (n: number, d: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: d });

/** "36.6 MB", "1 GB", "214,000", "0.8 hours". */
export function amount(v: number, u: Unit): string {
  if (u === "mb") {
    const m = v / MB;
    return m >= 1000
      ? `${dec(m / 1024, 1)} GB`
      : `${dec(m, m < 10 ? 1 : 0)} MB`;
  }
  if (u === "h") return `${dec(v, v < 10 ? 1 : 0)} hours`;
  return v >= 1e6
    ? `${dec(v / 1e6, 1)} million`
    : v >= 1e4
      ? `${dec(v / 1e3, 0)},000`
      : dec(v, 0);
}
/** A day's worth: small numbers keep more of their digits. */
export function daily(v: number, u: Unit): string {
  if (u === "mb") {
    const m = v / MB;
    return m >= 1 ? `${dec(m, 1)} MB` : `${dec(m * 1024, 0)} kB`;
  }
  if (u === "h")
    return v < 1 ? `${dec(v * 60, 1)} minutes` : `${dec(v, 1)} hours`;
  return dec(v, 0);
}
