/**
 * Lake Effect From Space (W4-14), the pure parts: the lakes, the daylight window for visible
 * satellite, the towns with the most snow and the lake to air temperature difference that
 * drives lake effect (about 13°C between the water and 850 mb is the classic threshold).
 */
export type LakeId = "superior" | "michigan" | "huron" | "erie" | "ontario";
export const LAKES: {
  id: LakeId;
  name: string;
  /** NOAA CO-OPS water level station with a water temperature sensor. */
  station: string;
  /** Mid lake point for the air a mile up. */
  at: [number, number];
  box: [number, number, number, number];
}[] = [
  {
    id: "superior",
    name: "Lake Superior",
    station: "9099064",
    at: [47.6, -87.5],
    box: [-92.6, 45.9, -83.8, 49.2],
  },
  {
    id: "michigan",
    name: "Lake Michigan",
    station: "9087031",
    at: [43.8, -87.0],
    box: [-88.4, 41.4, -84.4, 46.3],
  },
  {
    id: "huron",
    name: "Lake Huron",
    station: "9075014",
    at: [44.8, -82.4],
    box: [-84.9, 42.9, -79.4, 46.6],
  },
  {
    id: "erie",
    name: "Lake Erie",
    station: "9063020",
    at: [42.2, -81.2],
    box: [-83.8, 41.2, -78.5, 43.1],
  },
  {
    id: "ontario",
    name: "Lake Ontario",
    station: "9052000",
    at: [43.6, -77.8],
    box: [-80.2, 43.0, -75.6, 44.4],
  },
];
export const ALL_BOX: [number, number, number, number] = [
  -92.8, 40.6, -74.8, 49.3,
];

/** The classic lake effect threshold: water at least 13°C warmer than the air at 850 mb. */
export const THRESHOLD_C = 13;

export type LakeTemp = {
  id: LakeId;
  name: string;
  water: number | null;
  air: number | null;
};
export type SnowTown = {
  name: string;
  st: string;
  lat: number;
  lon: number;
  inch: number;
  at: string;
};

/**
 * The visible satellite window: 3.5 hours of good daylight over the lakes, ending by 21Z (4 PM
 * ET). Today's once it reaches 19Z (so the loop starts no earlier than 15:30Z, with the sun well
 * up and the cloud streets lit), otherwise yesterday's 17:30Z to 21Z.
 */
export function daylightWindow(now: number): { start: number; end: number } {
  const d = new Date(now);
  const day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const latest = now - 25 * 60_000;
  let end = Math.min(latest, day + 21 * 3600_000);
  if (end < day + 19 * 3600_000) end = day - 3 * 3600_000;
  end = Math.floor(end / 600_000) * 600_000;
  return { start: end - 3.5 * 3600_000, end };
}

/** One row per town (its biggest report), in the box, most snow first. */
export function topTowns(
  reports: {
    city?: string;
    st?: string;
    state?: string;
    lat: number;
    lon: number;
    magnitude?: string | number;
    magf?: number;
    typetext?: string;
    valid?: string;
  }[],
  box: [number, number, number, number],
  max = 8,
): SnowTown[] {
  const best = new Map<string, SnowTown>();
  for (const r of reports) {
    if (r.typetext !== "SNOW" && r.typetext !== "HEAVY SNOW") continue;
    const inch = Number(r.magf ?? r.magnitude);
    if (!Number.isFinite(inch) || inch <= 0) continue;
    if (r.lon < box[0] || r.lon > box[2] || r.lat < box[1] || r.lat > box[3])
      continue;
    const name = (r.city ?? "").trim();
    if (!name) continue;
    const st = r.st ?? r.state ?? "";
    const k = `${name}|${st}`;
    const old = best.get(k);
    if (!old || inch > old.inch)
      best.set(k, {
        name,
        st,
        lat: r.lat,
        lon: r.lon,
        inch,
        at: r.valid ?? "",
      });
  }
  return [...best.values()].sort((a, b) => b.inch - a.inch).slice(0, max);
}

export const cToF = (c: number) => (c * 9) / 5 + 32;
