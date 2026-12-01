/**
 * Power Outage Map (Fix list #43 spec §6): DOE ODIN areas colored by customers out. Not by the
 * share out: ODIN's "customers served" is each utility's whole service area (PacifiCorp's is
 * 1.9 million), not the county's, so a share would make every outage look tiny.
 */
export const OUT_BANDS: {
  key: string;
  min: number;
  label: string;
  def: string;
  /** Fill opacity. */
  a: number;
}[] = [
  { key: "1", min: 1, label: "1 to 99 out", def: "#7a5a14", a: 0.35 },
  { key: "100", min: 100, label: "100 to 999", def: "#d9a43a", a: 0.42 },
  { key: "1k", min: 1000, label: "1,000 to 9,999", def: "#ff7a3d", a: 0.5 },
  {
    key: "10k",
    min: 10000,
    label: "10,000 to 49,999",
    def: "#ff3b30",
    a: 0.56,
  },
  { key: "50k", min: 50000, label: "50,000 or more", def: "#ff4fa3", a: 0.62 },
];
export const bandOf = (out: number) =>
  [...OUT_BANDS].reverse().find((b) => out >= b.min) ?? OUT_BANDS[0];

export const OUT_SCALES = ["COUNTY", "H3_MEDIUM", "H3_HIGH"] as const;
export type OutScale = (typeof OUT_SCALES)[number];
/** Finer areas as the map zooms in (spec: H3 medium from zoom 7, high from 9). */
export const scaleFor = (zoom: number): OutScale =>
  zoom >= 9 ? "H3_HIGH" : zoom >= 7 ? "H3_MEDIUM" : "COUNTY";
