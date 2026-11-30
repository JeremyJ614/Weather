/** Power Outage Map (docs/13 §6): DOE ODIN, colored by customers out (served is often unreported). */
export const OUT_BANDS: {
  key: string;
  min: number;
  label: string;
  def: string;
}[] = [
  { key: "1", min: 1, label: "1–99 out", def: "#7a5a14" },
  { key: "100", min: 100, label: "100–999", def: "#d9a43a" },
  { key: "1k", min: 1000, label: "1,000–9,999", def: "#ff7a3d" },
  { key: "10k", min: 10000, label: "10,000–49,999", def: "#ff3b30" },
  { key: "50k", min: 50000, label: "50,000+", def: "#ff4fa3" },
];
export const bandOf = (n: number) =>
  [...OUT_BANDS].reverse().find((b) => n >= b.min) ?? OUT_BANDS[0];
